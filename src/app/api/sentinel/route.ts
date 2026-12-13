import { acceptsWorkflow, fromWorkflow } from "@/lib/monitor-identity";
import { z } from "zod";
import { authorityAccessError, isSecretEqual } from "@/lib/api-auth";
import { failure, success, readJson } from "@/lib/api-response";
import { checkRateLimit } from "@/lib/rate-limit";
import { withRequestContext } from "@/lib/request-context";
import { appOrigin } from "@/lib/app-origin";
import { checkNames, overall, runReview, safeOrigin, schedule } from "@/lib/sentinel";
import { databaseCheck, notificationCheck, saveReport } from "@/lib/sentinel-server";
import { getSupabaseServer } from "@/lib/supabase/server";

const status = z.enum(["healthy", "warning", "failed", "unconfigured", "unverified"]);
const reportSchema = z
  .object({
    run_id: z.string().regex(/^(scheduled|manual|daily)-[0-9-]{1,65}$/),
    kind: z.enum(["manual", "scheduled", "daily"]),
    duration_ms: z.number().int().min(0).max(600000),
    checks: z.record(z.enum(checkNames), status),
    status,
  })
  .strict();

async function monitor(request: Request) {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return false;
  const secret = process.env.MONITOR_TOKEN?.trim();
  if (secret && secret.length >= 32 && isSecretEqual(auth, "Bearer " + secret)) return true;
  return acceptsWorkflow() && fromWorkflow(auth.slice(7));
}

export const GET = withRequestContext("/api/sentinel", async (request) => {
  if (await monitor(request)) {
    const id = new URL(request.url).searchParams.get("run");
    if (id && /^(daily|scheduled|manual)-[0-9-]+$/.test(id)) {
      const { data, error } = await getSupabaseServer()
        .from("sentinel_reports")
        .select("status")
        .eq("run_id", id)
        .maybeSingle();
      if (error) return failure("HISTORY", "History unavailable.", 503);
      return success({ completed: !!data });
    }
    return success(await databaseCheck());
  }
  const denied = authorityAccessError(request);
  if (denied) return denied;
  const db = getSupabaseServer();
  const [history, last] = await Promise.all([
    db
      .from("sentinel_reports")
      .select("run_id,kind,created_at,status,duration_ms,checks")
      .order("created_at", { ascending: false })
      .limit(30),
    db
      .from("sentinel_reports")
      .select("created_at")
      .eq("status", "healthy")
      .neq("kind", "daily")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (history.error || last.error)
    return failure(
      "HISTORY_UNAVAILABLE",
      "Monitoring history unavailable. Check Supabase and migration 019.",
      503,
    );
  const alerts = await notificationCheck();
  return success({
    reports: history.data,
    lastSuccess: last.data?.created_at || null,
    next: schedule(Date.now()).next,
    notifications: alerts.status,
    notificationDetail: alerts.detail,
    configured: acceptsWorkflow() || (process.env.MONITOR_TOKEN?.length ?? 0) >= 32,
  });
});

export const POST = withRequestContext("/api/sentinel", async (request) => {
  if (await monitor(request)) {
    const parsed = await readJson(request);
    if (parsed.error) return parsed.error;
    const result = reportSchema.safeParse(parsed.data);
    if (!result.success || !result.data.run_id.startsWith(result.data.kind + "-"))
      return failure("INVALID_REPORT", "Invalid report.", 400);
    return success({
      stored: await saveReport({
        ...result.data,
        status: overall(result.data.checks, result.data.kind === "daily"),
      }),
    });
  }
  const denied = authorityAccessError(request);
  if (denied) return denied;
  if (!checkRateLimit(request, "sentinel", 2, 60000).allowed)
    return failure("RATE_LIMITED", "Please wait one minute.", 429);
  const target = process.env.MONITOR_BASE_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim();
  let url: string;
  try {
    url = safeOrigin(appOrigin(target ? safeOrigin(target) : undefined));
    if (!target && url === "http://localhost:3000") throw new Error("No monitor origin");
  } catch {
    return failure("NO_ORIGIN", "Set MONITOR_BASE_URL to the public site origin.", 503);
  }
  const report = await runReview({
    url,
    email: process.env.MONITOR_EMAIL,
    password: process.env.MONITOR_PASSWORD,
    kind: "manual",
    runId: "manual-" + Math.floor(Date.now() / 30000),
    probe: databaseCheck,
  });
  try {
    return success({ report, stored: await saveReport(report) });
  } catch {
    return success({ report, stored: false });
  }
});
