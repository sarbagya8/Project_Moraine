import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once, EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import https from "node:https";
import { resolve } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { createClient } from "@supabase/supabase-js";
import { createJiti } from "jiti";
import { generateVAPIDKeys } from "web-push";
import { simulation } from "../scripts/local-backend.mjs";
import { qaEnv } from "../scripts/qa-env.mjs";

const jiti = createJiti(import.meta.url, {
  alias: { "server-only": resolve("node_modules/server-only/empty.js") },
});
const { registerPush, notifyResponders, testPush, pushSettings, removePush, pushSubscription } =
  jiti("../src/lib/responder-push.ts");
const { notificationCheck } = jiti("../src/lib/sentinel-server.ts");

function subscription(index) {
  return {
    endpoint: "https://fcm.googleapis.com/fcm/send/isolated-" + index,
    keys: { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString("base64url") },
  };
}

test("alert health distinguishes an empty roster, a missed SOS, and a current enrollment", async (t) => {
  const prior = { ...process.env };
  const { db, pushReports } = simulation();
  db.listen(0, "127.0.0.1");
  await once(db, "listening");
  t.after(() => {
    process.env = prior;
    db.closeAllConnections();
    db.close();
  });
  const url = "http://127.0.0.1:" + db.address().port;
  Object.assign(process.env, qaEnv, { DEMO_MODE: "false", NEXT_PUBLIC_SUPABASE_URL: url });
  const supabase = createClient(url, "fixture");
  const empty = await notificationCheck();
  assert.equal(empty.status, "unverified");
  assert.match(empty.detail, /No browser is enrolled/);
  const event = randomUUID();
  await notifyResponders(supabase, event);
  const missed = await notificationCheck();
  assert.equal(missed.status, "warning");
  assert.match(missed.detail, /no enrolled browser/);
  await registerPush(supabase, subscription(1), Math.floor(Date.now() / 1000) + 3600);
  const enrolled = await notificationCheck();
  assert.equal(enrolled.status, "warning");
  assert.match(enrolled.detail, /One browser is enrolled/);
  pushReports.get(event).created_at = new Date(Date.now() - 73 * 3600000).toISOString();
  assert.equal((await notificationCheck()).status, "healthy");
});

test("Push accepts browser services and rejects arbitrary endpoints and invalid P-256 keys", () => {
  const sub = subscription(1);
  assert.ok(pushSubscription.safeParse(sub).success);
  for (const endpoint of [
    "https://localhost/api",
    "http://fcm.googleapis.com/send",
    "https://fcm.googleapis.com.example.invalid/send",
    "https://fcm.googleapis.com@127.0.0.1/send",
    "https://fcm.googleapis.com:9999/send",
    "https://attacker.invalid/send",
  ])
    assert.equal(pushSubscription.safeParse({ ...sub, endpoint }).success, false);
  assert.equal(
    pushSubscription.safeParse({ ...sub, keys: { ...sub.keys, p256dh: "a".repeat(87) } }).success,
    false,
  );
});

test("Twelve browsers get one encrypted push each. Duplicates, tests, expiry and provider failures stay isolated", async (t) => {
  const prior = { ...process.env };
  Object.assign(process.env, qaEnv, { DEMO_MODE: "false" });
  const { db, subscriptions, pushReports } = simulation();
  db.listen(0, "127.0.0.1");
  await once(db, "listening");
  t.after(() => {
    process.env = prior;
    db.closeAllConnections();
    db.close();
  });
  const supabase = createClient("http://127.0.0.1:" + db.address().port, "fixture");
  const sent = [];
  let statuses = [];
  t.mock.method(https, "request", (options, respond) => {
    const request = new EventEmitter();
    request.write = (body) => sent.push({ options, body });
    request.end = () => {
      const response = new EventEmitter();
      response.headers = {};
      response.statusCode = statuses.shift() ?? 201;
      respond(response);
      response.emit("end");
    };
    return request;
  });
  const end = Math.floor(Date.now() / 1000) + 3600;
  const input = Array.from({ length: 12 }, (_, i) => subscription(i));
  const ids = await Promise.all(input.map((s) => registerPush(supabase, s, end)));
  assert.equal(subscriptions.size, 12);
  assert.doesNotMatch(JSON.stringify([...subscriptions.values()]), /https:|p256dh|keys/);
  const state = await pushSettings(supabase, ids[0]);
  assert.equal(state.devices, 12);
  assert.equal(state.expiresAt, new Date(end * 1000).toISOString());
  assert.equal(state.publicKey.length, 87);
  assert.equal((await pushSettings(supabase)).expiresAt, null);
  const id = randomUUID();
  await Promise.all([notifyResponders(supabase, id), notifyResponders(supabase, id)]);
  assert.equal(sent.length, 12);
  assert.equal(new Set(sent.map((s) => s.options.path)).size, 12);
  assert.equal(pushReports.get(id).accepted, 12);
  for (const { options, body } of sent) {
    assert.equal(options.hostname, "fcm.googleapis.com");
    assert.equal(options.headers["Content-Encoding"], "aes128gcm");
    assert.match(options.headers.Authorization, /^vapid /);
    assert.equal(Number(options.headers.TTL), 90);
    assert.ok(body.length > 90);
    assert.equal(body.includes(id), false);
  }
  assert.equal(await testPush(supabase, ids[0]), "accepted");
  assert.equal(sent.length, 13);
  assert.equal(sent.at(-1).options.path, "/fcm/send/isolated-0");
  assert.equal(Number(sent.at(-1).options.headers.TTL), 30);
  statuses = [410, 503];
  const second = randomUUID();
  await notifyResponders(supabase, second);
  assert.equal(pushReports.get(second).accepted, 10);
  assert.equal(subscriptions.size, 11);
  await removePush(supabase, ids[10]);
  assert.equal(await testPush(supabase, ids[10]), "expired");
  assert.equal(subscriptions.size, 10);
  subscriptions.get(ids[11]).expires_at = new Date(0).toISOString();
  assert.equal(await testPush(supabase, ids[11]), "expired");
  const before = sent.length;
  process.env.DEMO_MODE = "true";
  await notifyResponders(supabase, randomUUID());
  assert.equal(sent.length, before);
  assert.equal((await pushSettings(supabase)).devices, 0);
  process.env.DEMO_MODE = "false";
  process.env.SESSION_SECRET = randomBytes(32).toString("hex");
  assert.equal((await pushSettings(supabase)).devices, 0);
});

test("Lock screen content is fixed and clicks stay inside the responder portal", async () => {
  const listeners = {},
    displayed = [],
    opened = [];
  const self = {
    location: { origin: "https://example.invalid" },
    clients: { matchAll: async () => [], openWindow: async (url) => opened.push(url) },
    registration: {
      showNotification: async (title, options) => displayed.push({ title, ...options }),
    },
    addEventListener: (name, handler) => (listeners[name] = handler),
  };
  runInNewContext(readFileSync("public/responder-alerts.js", "utf8"), { self, URL });
  const waitUntil = (promise) => promise;
  for (const kind of ["sos", "test", "external"]) {
    listeners.push({ data: { text: () => kind }, waitUntil });
  }
  assert.equal(displayed.length, 2);
  for (const notification of displayed) {
    notification.data.url = "https://attacker.invalid/";
    listeners.notificationclick({ notification: { ...notification, close() {} }, waitUntil });
  }
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(opened, [
    "https://example.invalid/responder/dashboard",
    "https://example.invalid/responder/settings",
  ]);
});
