import { generateKeyPair, SignJWT } from "jose";
import { fromWorkflow, production } from "../src/lib/monitor-identity.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { schedule, runReview, safeOrigin } from "../src/lib/sentinel.ts";
import { historical } from "../src/lib/freshness.ts";
import { deliveryMessage } from "../src/lib/delivery.ts";
import { appOrigin } from "../src/lib/app-origin.ts";

test("production checks use the platform domain when the app URL still points at development", (t) => {
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
  });
  process.env.VERCEL_ENV = "production";
  process.env.VERCEL_PROJECT_PRODUCTION_URL = "project-moraine.vercel.app";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  assert.equal(appOrigin(), production);
  assert.equal(appOrigin("http://127.0.0.1:3167"), production);
  assert.equal(appOrigin(""), production);
  assert.equal(appOrigin("https://custom.example.org/"), "https://custom.example.org");
  process.env.VERCEL_ENV = "development";
  assert.equal(appOrigin(), "http://localhost:3000");
  assert.equal(appOrigin("http://127.0.0.1:3167"), "http://127.0.0.1:3167");
});

const setup = {
  url: "https://moraine.invalid",
  kind: "scheduled",
  runId: "scheduled-1",
  probe: async () => ({
    database: "healthy",
    notifications: "healthy",
    integrity: "healthy",
    history: "healthy",
  }),
};
function mock(calls) {
  return async (url, init) => {
    const path = new URL(url).pathname;
    calls.push(path);
    if (path === "/api/auth/trekker/login")
      return Response.json(
        { success: true },
        { headers: { "Set-Cookie": "argus_session=fake; HttpOnly" } },
      );
    if (path === "/api/trekker/me") {
      assert.equal(init.headers.cookie, "argus_session=fake");
      assert.ok(url.endsWith("?scope=identity"));
      return Response.json({ data: { authorized: true } });
    }
    if (path === "/api/auth/logout")
      return Response.json(
        { data: { signedOut: true } },
        { headers: { "Set-Cookie": "argus_session=; Max-Age=0" } },
      );
    if (path === "/api/health")
      return Response.json({
        data: { service: "MORAINE API", databaseStatus: "reachable", hardwareSchemaReady: true },
      });
    if (path.endsWith(".jpg") || path.endsWith(".webp"))
      return new Response(new Uint8Array(6000), { headers: { "content-type": "image/webp" } });
    return new Response("MORAINE Follow the signal Trekker sign in Responder sign in");
  };
}
test("72 hour review slots cross month boundaries and leap day", () => {
  for (let i = 0; i < 1000; i++) {
    const now = Date.UTC(2026, 11, 16 + i, 4);
    const slot = schedule(now);
    if (slot.full)
      assert.equal(Date.parse(slot.next) - Date.UTC(2026, 11, 16 + i, 3, 17), 72 * 3600000);
    assert.equal(schedule(now + 259200000).full, slot.full);
  }
});
test("Sentinel uses the trekker flow, verifies sign-out and never calls emergency endpoints", async () => {
  const calls = [];
  const report = await runReview({
    ...setup,
    request: mock(calls),
    email: "test@example.invalid",
    password: "fixture",
  });
  assert.equal(report.status, "healthy");
  assert.deepEqual(
    calls.filter((p) => p.startsWith("/api/") && p !== "/api/health"),
    ["/api/auth/trekker/login", "/api/trekker/me", "/api/auth/logout"],
  );
  assert.doesNotMatch(JSON.stringify(report), /fixture|example|cookie|argus_session/);
});
test("missing credentials do not suppress other checks, failures survive database outages", async () => {
  const r = await runReview({ ...setup, request: mock([]) });
  assert.equal(r.checks.authentication, "unconfigured");
  assert.equal(r.checks.database, "healthy");
  const failed = await runReview({
    ...setup,
    request: async () => new Response("offline", { status: 503 }),
    probe: async () => {
      throw new Error("offline");
    },
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.checks.database, "failed");
  assert.equal(failed.checks.website, "failed");
  assert.throws(() => safeOrigin("http://untrusted.example"));
});
test("failed identity check still signs out and daily probes skip login", async () => {
  const calls = [];
  const r = await runReview({
    ...setup,
    email: "test@example.invalid",
    password: "fixture",
    request: (url, init) =>
      url.includes("identity")
        ? Response.json({ data: { authorized: false } })
        : mock(calls)(url, init),
  });
  assert.equal(r.checks.authentication, "failed");
  assert.ok(calls.includes("/api/auth/logout"));
  const daily = [];
  const result = await runReview({ ...setup, kind: "daily", request: mock(daily) });
  assert.equal(result.checks.database, "healthy");
  const outage = await runReview({
    ...setup,
    kind: "daily",
    request: (url, init) =>
      url.endsWith("?deep=true")
        ? Response.json({ data: { service: "MORAINE API", databaseStatus: "unavailable" } })
        : mock([])(url, init),
  });
  assert.equal(outage.status, "failed");
  assert.deepEqual(daily, ["/", "/api/health"]);
});
test("missing, invalid, expired and future timestamps cannot imply a current signal", () => {
  const now = Date.now();
  for (const v of [
    null,
    undefined,
    "invalid",
    new Date(now - 121000).toISOString(),
    new Date(now + 61000).toISOString(),
  ])
    assert.equal(historical(v, 120, now), true);
  assert.equal(historical(new Date(now - 2000).toISOString(), 120, now), false);
  assert.match(deliveryMessage("accepted"), /unconfirmed/);
  assert.match(deliveryMessage("simulated"), /No message/);
});

test("Only signed tokens for MORAINE's main workflow can write monitoring history", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const repository = "sarbagya8/Project_Moraine";
  const claims = {
    repository,
    repository_id: "1318964670",
    ref: "refs/heads/main",
    event_name: "schedule",
    workflow_ref: repository + "/.github/workflows/moraine-sentinel.yml@refs/heads/main",
  };
  const issue = (extra = {}) =>
    new SignJWT({
      iss: "https://token.actions.githubusercontent.com",
      aud: production + "/api/sentinel",
      ...claims,
      ...extra,
    })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  const key = async () => publicKey;
  assert.ok(await fromWorkflow(await issue(), key));
  for (const extra of [
    { repository: "another/project" },
    { repository_id: "0" },
    { workflow_ref: "other" },
    { aud: "other" },
    { iss: "other" },
    { ref: "refs/heads/test" },
    { event_name: "pull_request" },
  ])
    assert.equal(await fromWorkflow(await issue(extra), key), false);
  assert.equal(await fromWorkflow("invalid", key), false);
});
