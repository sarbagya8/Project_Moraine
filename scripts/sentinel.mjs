import { appendFileSync } from "node:fs";
import { runReview, safeOrigin, schedule } from "../src/lib/sentinel.ts";

const env = process.env;
const now = Date.now();
const { full, runId } = schedule(now);
const manual = env.GITHUB_EVENT_NAME !== "schedule";
const kind = manual ? "manual" : full ? "scheduled" : "daily";
if (kind === "daily" && env.MONITOR_DAILY === "false") {
  console.log("No comprehensive review due.");
  process.exit(0);
}
const url = env.MONITOR_BASE_URL || "";
const token = env.MONITOR_TOKEN;
const id = manual ? "manual-" + (env.GITHUB_RUN_ID || now) : runId;

async function api(path, report) {
  if (!token || token.length < 32) throw new Error("Monitoring token missing");
  const r = await fetch(safeOrigin(url) + "/api/sentinel" + path, {
    method: report ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: report ? JSON.stringify(report) : undefined,
  });
  if (!r.ok) throw new Error("Sentinel API unavailable");
  return (await r.json()).data;
}
if ((await api("?run=" + id).catch(() => null))?.completed) {
  console.log("Review already recorded.");
  process.exit(0);
}
const result = await runReview({
  url,
  kind,
  runId: id,
  email: env.MONITOR_EMAIL,
  password: env.MONITOR_PASSWORD,
  probe: async () => {
    if (!token) return { database: "unconfigured", history: "unconfigured" };
    return api("");
  },
});
const stored = await api("", result)
  .then((r) => r.stored)
  .catch(() => false);
const summary = [
  "MORAINE Sentinel",
  kind,
  result.status,
  result.duration_ms + " ms",
  stored ? "stored" : "history unavailable",
  ...Object.entries(result.checks).map(([k, v]) => k + " — " + v),
].join("\n\n");
console.log(summary);
if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary + "\n");
if (env.GITHUB_OUTPUT)
  appendFileSync(
    env.GITHUB_OUTPUT,
    "review=" + kind + "\nstate=" + (stored ? result.status : "failed") + "\n",
  );
if (result.status === "failed" || !stored) process.exitCode = 1;
