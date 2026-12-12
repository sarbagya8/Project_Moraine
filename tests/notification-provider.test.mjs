import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";
import { resolve } from "node:path";

const jiti = createJiti(import.meta.url, {
  alias: { "server-only": resolve("node_modules/server-only/empty.js") },
});
const { sendWhatsAppSosAlert, sendWhatsAppSmokeTest, configuredWhatsAppRecipient } =
  jiti("../src/lib/whatsapp.ts");

test("A provider ID is acceptance only. Rejected and unconfigured requests never report success", async (t) => {
  const to = "9779800000000";
  const original = { ...process.env };
  t.after(() => {
    process.env = original;
  });
  Object.assign(process.env, {
    DEMO_MODE: "false",
    WHATSAPP_NOTIFICATIONS_ENABLED: "true",
    WHATSAPP_ACCESS_TOKEN: "mock",
    WHATSAPP_PHONE_NUMBER_ID: "mock",
    WHATSAPP_BUSINESS_ACCOUNT_ID: "mock",
    WHATSAPP_TEMPLATE_NAME: "argus_sos_alert",
    WHATSAPP_RECIPIENT_NUMBER: to,
  });
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ messages: [{ id: "mock-provider-id" }] }),
  );
  const send = () =>
    sendWhatsAppSosAlert(to, {
      name: "Tester",
      trekkerId: "TEST",
      severityLabel: "low",
      mapUrl: "unavailable",
      rescueUrl: "https://example.invalid",
    });
  delete process.env.ALLOW_BILLABLE_MESSAGES;
  assert.equal(configuredWhatsAppRecipient(), null);
  assert.equal((await send()).success, false);
  assert.equal((await sendWhatsAppSmokeTest(to)).success, false);
  assert.equal(mock.mock.callCount(), 0);
  process.env.ALLOW_BILLABLE_MESSAGES = "true";
  const result = await send();
  assert.equal(result.status, "accepted");
  assert.equal(result.providerMessageId, "mock-provider-id");
  const body = JSON.parse(mock.mock.calls[0].arguments[1].body);
  assert.equal(body.to, to);
  assert.equal(body.template.components[0].parameters.length, 5);
  mock.mock.mockImplementation(async () =>
    Response.json({ error: { code: 400, message: "Rejected" } }, { status: 400 }),
  );
  assert.equal((await send()).status, "failed");
  mock.mock.mockImplementation(async () => Response.json({ messages: [] }));
  assert.equal((await send()).status, "failed");
  process.env.WHATSAPP_ACCESS_TOKEN = "";
  assert.equal((await send()).success, false);
  assert.equal(mock.mock.callCount(), 3);
});
