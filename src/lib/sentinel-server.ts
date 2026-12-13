import "server-only";
import { getSupabaseServer } from "./supabase/server";
import { pushSettings } from "./responder-push";
import { env } from "./env";
import type { Probe, Review } from "./sentinel";

type AlertHealth = { status: Probe["notifications"]; detail: string };

export async function notificationCheck(): Promise<AlertHealth> {
  if (env.demoMode) return { status: "unverified", detail: "Demo mode simulates notifications." };
  if (
    env.whatsappNotificationsEnabled &&
    (!env.whatsappConfigured || !env.whatsappWebhookConfigured)
  )
    return {
      status: "warning",
      detail: "WhatsApp is enabled but its sender or receipt settings are incomplete.",
    };
  if (!env.portalAuthConfigured)
    return {
      status: "unconfigured",
      detail: "Responder sign-in must be configured before browsers can enroll.",
    };
  try {
    const { devices, recent } = await pushSettings(getSupabaseServer());
    const missed = recent.find(
      (row) =>
        Date.parse(row.created_at) > Date.now() - 72 * 3600_000 &&
        (!row.attempted || row.accepted !== row.attempted),
    );
    const current =
      devices === 0
        ? "No browser is enrolled to receive SOS alerts. Turn on alerts on a responder device."
        : devices === 1
          ? "One browser is enrolled."
          : `${devices} browsers are enrolled.`;
    if (missed) {
      const reason = !missed.attempted
        ? "A recent SOS had no enrolled browser to notify."
        : "A push service did not confirm all requests for a recent SOS.";
      return {
        status: "warning",
        detail: current + " " + reason + " This warning covers the last 72 hours.",
      };
    }
    return { status: devices ? "healthy" : "unverified", detail: current };
  } catch {
    return { status: "warning", detail: "Couldn’t read browser enrollments or alert history." };
  }
}

export async function databaseCheck(): Promise<Probe> {
  const result: Probe = {
    database: "failed",
    integrity: "unverified",
    history: "unverified",
    notifications: (await notificationCheck()).status,
  };
  try {
    const { data, error } = await getSupabaseServer()
      .rpc("sentinel_summary", { p_test_device: process.env.MONITOR_TEST_DEVICE || null })
      .abortSignal(AbortSignal.timeout(7500));
    if (error || !data || typeof data.accounts !== "number") return result;
    result.database = "healthy";
    result.history = data.invalidReports ? "failed" : "healthy";
    result.integrity =
      data.missingOwners || data.incompleteCases
        ? "failed"
        : data.staleTestDevice || data.delayedSamples || data.delayedFixes
          ? "warning"
          : "healthy";
    if (env.whatsappNotificationsEnabled && (data.pendingAlerts || data.failedAlerts))
      result.notifications = "warning";
  } catch {
    return result;
  }
  return result;
}

export async function saveReport(report: Review) {
  const { error } = await getSupabaseServer().from("sentinel_reports").insert(report);
  if (error && error.code !== "23505") throw error;
  return !error;
}
