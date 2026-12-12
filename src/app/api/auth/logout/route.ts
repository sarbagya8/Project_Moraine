import { success } from "@/lib/api-response";
import { getSupabaseServer } from "@/lib/supabase/server";
import { pushCookie, removePush } from "@/lib/responder-push";
import { SESSION_COOKIE, requestSession } from "@/lib/portal-auth";
import { logWarning, withRequestContext } from "@/lib/request-context";

export const POST = withRequestContext(
  "/api/auth/logout",
  async (request, _routeContext, context) => {
    const response = success({ signedOut: true });
    const id = request.cookies.get(pushCookie)?.value;
    if (id && requestSession(request)?.role === "authority") {
      try {
        await removePush(getSupabaseServer(), id);
      } catch {
        logWarning(context, "push.logout_revoke_failed");
      }
    }
    response.cookies.delete(pushCookie);
    response.cookies.set({
      name: SESSION_COOKIE,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  },
);
