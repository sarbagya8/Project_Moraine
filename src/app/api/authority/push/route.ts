import { type NextRequest } from "next/server";
import { z } from "zod";
import { failure, readJson, success } from "@/lib/api-response";
import { env } from "@/lib/env";
import { requestSession } from "@/lib/portal-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { withRequestContext } from "@/lib/request-context";
import {
  pushCookie,
  pushSettings,
  pushSubscription,
  registerPush,
  removePush,
  testPush,
} from "@/lib/responder-push";
import { getSupabaseServer } from "@/lib/supabase/server";

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enable"), subscription: pushSubscription }).strict(),
  z.object({ action: z.literal("disable") }).strict(),
  z.object({ action: z.literal("test") }).strict(),
]);

function responder(request: NextRequest) {
  const user = requestSession(request);
  return env.portalAuthConfigured &&
    user?.role === "authority" &&
    user.subject === env.authorityUsername
    ? user
    : null;
}

function unauthorized() {
  return failure("UNAUTHORIZED", "Sign in as a responder to manage alerts.", 401);
}

export const GET = withRequestContext("/api/authority/push", async (request) => {
  if (!responder(request)) return unauthorized();
  return success(await pushSettings(getSupabaseServer(), request.cookies.get(pushCookie)?.value));
});

export const POST = withRequestContext("/api/authority/push", async (request) => {
  const user = responder(request);
  if (!user) return unauthorized();
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.protocol + "//" + request.headers.get("host"))
    return failure("FORBIDDEN", "Open settings on this site to manage alerts.", 403);
  const parsed = await readJson(request);
  if (parsed.error) return parsed.error;
  const body = action.safeParse(parsed.data);
  if (!body.success)
    return failure(
      "INVALID_SUBSCRIPTION",
      "This subscription is unsupported. Try an updated browser.",
      400,
    );
  const db = getSupabaseServer();
  const current = request.cookies.get(pushCookie)?.value;
  if (body.data.action === "test") {
    if (!checkRateLimit(request, "push-test", 20, 60_000).allowed)
      return failure("RATE_LIMITED", "Wait a minute before testing again.", 429);
    const status = await testPush(db, current);
    if (status === "expired")
      return failure("EXPIRED", "Turn on alerts again to reconnect this browser.", 409);
    if (status === "failed")
      return failure("PUSH_FAILED", "The push service did not confirm the test. Try again.", 502);
    return success({ status });
  }
  let id = "";
  if (body.data.action === "enable") {
    if (!checkRateLimit(request, "push-register", 60, 60_000).allowed)
      return failure("RATE_LIMITED", "Wait a minute before enabling alerts again.", 429);
    id = await registerPush(db, body.data.subscription, user.expiresAt);
  }
  if (current && current !== id) await removePush(db, current);
  const response = success({ enabled: Boolean(id) });
  response.cookies.set(pushCookie, id, {
    httpOnly: true,
    sameSite: "strict",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    expires: new Date(id ? user.expiresAt * 1000 : 0),
  });
  return response;
});
