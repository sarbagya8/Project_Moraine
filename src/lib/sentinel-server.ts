import "server-only";
import { getSupabaseServer } from "./supabase/server";
import { pushSettings } from "./responder-push";
import { env } from "./env";
import type { Probe, Review } from "./sentinel";

export async function notificationCheck(): Promise<Probe["notifications"]> {
  if (env.demoMode) return "unverified";
  if (
    env.whatsappNotificationsEnabled &&
    (!env.whatsappConfigured || !env.whatsappWebhookConfigured)
  )
    return "warning";
  if (!env.portalAuthConfigured) return "unconfigured";
  try {
    const { devices, recent } = await pushSettings(getSupabaseServer());
    const missed = recent.some(
      (row) =>
        Date.parse(row.created_at) > Date.now() - 72 * 3600_000 &&
        (!row.attempted || row.accepted !== row.attempted),
    );
    if (missed) return "warning";
    return devices ? "healthy" : "unverified";
  } catch {
    return "warning";
  }
}

export async function databaseCheck(): Promise<Probe> {
  const result: Probe = {
    database: "failed",
    integrity: "unverified",
    history: "unverified",
    notifications: await notificationCheck(),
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
