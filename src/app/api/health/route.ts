import { success, failure } from "@/lib/api-response";
import { SAFETY_DISCLAIMER } from "@/lib/disclaimer";
import { env } from "@/lib/env";
import { isHardwareMigrationError } from "@/lib/database-error";
import { checkRateLimit } from "@/lib/rate-limit";
import { withRequestContext } from "@/lib/request-context";
import { getSupabaseServer } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function databaseProbe() {
  if (!env.databaseConfigured) {
    return { status: "not_configured" as const, hardwareSchemaReady: false };
  }

  try {
    const db = getSupabaseServer();
    const signal = AbortSignal.timeout(7500);
    const baseline = await db
      .from("trekkers")
      .select("id", { head: true })
      .limit(1)
      .abortSignal(signal);
    if (baseline.error) {
      return { status: "unavailable" as const, hardwareSchemaReady: false };
    }

    const [hardware, pushDevices, pushReports] = await Promise.all([
      db.from("devices").select("firmware_version").limit(0).abortSignal(signal),
      db
        .from("responder_push_subscriptions")
        .select("id", { head: true })
        .limit(0)
        .abortSignal(signal),
      db
        .from("responder_push_reports")
        .select("sos_event_id", { head: true })
        .limit(0)
        .abortSignal(signal),
    ]);
    const pushReady = !pushDevices.error && !pushReports.error;
    if (!hardware.error) {
      return { status: "reachable" as const, hardwareSchemaReady: true, pushReady };
    }
    if (isHardwareMigrationError(hardware.error)) {
      return { status: "reachable" as const, hardwareSchemaReady: false };
    }
    return { status: "unavailable" as const, hardwareSchemaReady: false };
  } catch {
    return { status: "unavailable" as const, hardwareSchemaReady: false };
  }
}

export const GET = withRequestContext("/api/health", async (request) => {
  const rateLimit = checkRateLimit(request, "health", 60, 60_000);
  if (!rateLimit.allowed) return failure("RATE_LIMITED", "Retry shortly.", 429);
  const deep = new URL(request.url).searchParams.get("deep") === "true";
  const database = deep
    ? await databaseProbe()
    : { status: "not_checked" as const, hardwareSchemaReady: null };

  return success({
    service: "MORAINE API",
    status: "ok",
    databaseConfigured: env.databaseConfigured,
    databaseStatus: database.status,
    hardwareSchemaReady: database.hardwareSchemaReady,
    deviceAuthConfigured: env.deviceApiKeyConfigured,
    adminAuthConfigured: env.administrativeAuthConfigured,
    pushConfigured:
      env.portalAuthConfigured &&
      (deep ? "pushReady" in database && database.pushReady : env.databaseConfigured),
    whatsappEnabled: env.whatsappNotificationsEnabled,
    notificationConfigured: env.whatsappConfigured,
    providerStatus: env.demoMode
      ? "simulated"
      : env.whatsappConfigured
        ? "configured"
        : "not_configured",
    webhookConfigured: env.whatsappWebhookConfigured,
    mapping: "OpenStreetMap, OpenTopoMap and Terrain Tiles",
    demoMode: env.demoMode,
    rateLimitRemaining: rateLimit.remaining,
    timestamp: new Date().toISOString(),
    disclaimer: SAFETY_DISCLAIMER,
  });
});
