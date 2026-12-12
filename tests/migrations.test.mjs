import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

test("Isolated migrations, duplicate requests, case concurrency, webhook order and Sentinel access", async (t) => {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  t.after(() => db.close());
  const run = async (sql, values = []) => (await db.query(sql, values)).rows;
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);",
  );
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    try {
      await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    } catch (e) {
      assert.fail(file + " " + e.message);
    }
  }
  await run("insert into trekkers(id,name) values('TEST-A','Tester'),('TEST-B','Other')");
  const submit = (key, owner = "TEST-A") =>
    run("select * from create_sos_event_if_allowed($1,'web_button',30,$2)", [owner, key]);
  const events = (
    await Promise.all(Array.from({ length: 8 }, (_, i) => submit("isolated-" + (i % 2))))
  ).flat();
  assert.equal(events.filter((r) => !r.is_duplicate).length, 1);
  const id = events[0].event_id;
  assert.ok(events.every((r) => r.event_id === id));
  await assert.rejects(submit("isolated-0", "TEST-B"));
  const change = (expected, next, note = null) =>
    run("select * from change_case($1,$2,$3,$4,'test responder')", [id, expected, next, note]);
  await assert.rejects(change("new", "acknowledged", "a".repeat(1001)));
  const result = await Promise.all([change("new", "acknowledged"), change("new", "acknowledged")]);
  assert.equal(result.flat().length, 1);
  const [note] = await change("acknowledged", "acknowledged", "Reviewed");
  assert.equal(+note.acknowledged_at, +result.flat()[0].acknowledged_at);
  assert.equal(
    (await run("select count(*)::int n from case_events where actor='test responder'"))[0].n,
    2,
  );
  await run(
    "insert into sms_attempts(sos_event_id,phone_number,provider,status,provider_reference,message) values($1,'test','whatsapp','accepted','mock-1','test')",
    [id],
  );
  const receipt = (s) => run("select record_whatsapp_status('mock-1',$1,now(),null) applied", [s]);
  for (const s of ["sent", "delivered", "failed", "read", "read", "sent"]) await receipt(s);
  assert.equal((await run("select sms_status from sos_events"))[0].sms_status, "read");
  assert.equal((await run("select sentinel_summary(null) as stats"))[0].stats.openCases, 1);
  await change("acknowledged", "in_progress");
  await change("in_progress", "resolved");
  assert.equal((await submit("isolated-0"))[0].event_id, id);
  assert.equal((await submit("isolated-1"))[0].event_id, id);
  assert.equal((await submit("new-incident"))[0].is_duplicate, false);
  await run(
    "update sos_events set created_at=now()-interval '8 days' where request_id='new-incident'",
  );
  assert.equal((await submit("new-incident"))[0].is_duplicate, true);
  assert.equal((await submit("later-incident"))[0].is_duplicate, false);
  const history = readFileSync("supabase/migrations/020_case_history.sql", "utf8");
  await run(
    "delete from case_events where sos_event_id = (select id from sos_events where request_id='new-incident')",
  );
  await db.exec(history);
  await db.exec(history);
  const restored = await run(
    "select e.created_at=s.created_at as same_time,e.status,s.status as original from case_events e join sos_events s on e.sos_event_id=s.id where s.request_id='new-incident'",
  );
  assert.deepEqual(restored, [{ same_time: true, status: null, original: "new" }]);
  await run("set role anon");
  for (const table of [
    "responder_push_subscriptions",
    "responder_push_reports",
    "sentinel_reports",
    "passport_grants",
    "sos_receipts",
    "case_events",
    "sos_events",
  ])
    await assert.rejects(run("select * from " + table), /permission denied/);
  await assert.rejects(run("select sentinel_summary(null)"), /permission denied/);
});
