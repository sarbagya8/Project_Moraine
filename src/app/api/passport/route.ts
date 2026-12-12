import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { failure, success, readJson } from "@/lib/api-response";
import { requestSession } from "@/lib/portal-auth";
import { getSupabaseServer } from "@/lib/supabase/server";
import { withRequestContext } from "@/lib/request-context";
import { checkRateLimit } from "@/lib/rate-limit";

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), token: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal("grant"), id: z.uuid() }).strict(),
  z.object({ action: z.literal("revoke"), id: z.uuid() }).strict(),
]);
function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export const POST = withRequestContext("/api/passport", async (request) => {
  if (!checkRateLimit(request, "passport", 30, 60000).allowed)
    return failure("RATE_LIMITED", "Try again shortly.", 429);
  const parsed = await readJson(request);
  if (parsed.error) return parsed.error;
  const input = action.safeParse(parsed.data);
  if (!input.success) return failure("INVALID", "Invalid request.", 400);
  const db = getSupabaseServer();
  const body = input.data;
  const unavailable = () =>
    failure("UNAVAILABLE", "This link is invalid, expired or revoked.", 404);
  if (body.action === "read") {
    const { data, error } = await db
      .from("passport_grants")
      .select("expires_at,sos_events!inner(status,created_at)")
      .eq("token_hash", digest(body.token))
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle<{ expires_at: string; sos_events: { status: string; created_at: string } }>();
    if (error) throw error;
    if (!data) return unavailable();
    return success({
      status: data.sos_events.status,
      createdAt: data.sos_events.created_at,
      expiresAt: data.expires_at,
    });
  }
  const session = requestSession(request);
  if (!session) return failure("UNAUTHENTICATED", "Sign in required.", 401);
  const lookup = db.from("sos_events").select("id,trekkers!inner(is_active)").eq("id", body.id);
  if (session.role === "trekker")
    lookup.eq("trekker_id", session.subject).eq("trekkers.is_active", true);
  const { data, error } = await lookup.maybeSingle();
  if (error) throw error;
  if (!data) return unavailable();
  if (body.action === "revoke") {
    const revoked = await db
      .from("passport_grants")
      .update({ revoked_at: new Date().toISOString() })
      .eq("sos_event_id", body.id);
    if (revoked.error) throw revoked.error;
    return success({ revoked: true });
  }
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 3600000).toISOString();
  const grant = await db.from("passport_grants").upsert({
    sos_event_id: body.id,
    token_hash: digest(token),
    expires_at: expiresAt,
    revoked_at: null,
  });
  if (grant.error) throw grant.error;
  return success({ token, expiresAt });
});
