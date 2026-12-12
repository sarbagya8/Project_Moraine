import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import updateIncident from "../scripts/sentinel-incident.cjs";

test("A site-wide outage produces an external failure signal even when history is unreachable", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "moraine-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const server = createServer((req, res) => {
    res.writeHead(503);
    res.end("private error detail");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const output = join(temp, "output");
  const env = {
    ...process.env,
    MONITOR_TOKEN: "fixture".repeat(7),
    MONITOR_EMAIL: "",
    MONITOR_PASSWORD: "",
    MONITOR_BASE_URL: "http://127.0.0.1:" + server.address().port,
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_OUTPUT: output,
    GITHUB_STEP_SUMMARY: join(temp, "summary"),
  };
  const result = await new Promise((resolve) =>
    execFile(
      process.execPath,
      ["scripts/sentinel.mjs"],
      { env, windowsHide: true },
      (error, stdout) => resolve({ error, stdout }),
    ),
  );
  assert.equal(result.error?.code, 1);
  assert.match(result.stdout, /history unavailable/);
  assert.doesNotMatch(result.stdout, /private error detail|fixture/);
  assert.match(await readFile(output, "utf8"), /state=failed/);
});

test("Repeated failures create one issue and only a healthy check closes it", async () => {
  const opened = [],
    updates = [];
  const github = {
    paginate: async () => opened,
    rest: {
      issues: {
        listForRepo() {},
        create: async (values) => opened.push({ ...values, number: 42 }),
        update: async (values) => updates.push(values),
        createComment: async (values) => updates.push(values),
      },
    },
  };
  const run = (STATE) =>
    updateIncident({
      github,
      context: { repo: { owner: "test", repo: "moraine" }, runId: 10 },
      env: { GITHUB_SERVER_URL: "https://example.invalid", KIND: "scheduled", STATE },
    });
  await run("failed");
  await run("failed");
  await run("unverified");
  assert.equal(opened.length, 1);
  assert.equal(updates.length, 0);
  await run("healthy");
  assert.equal(updates[0].issue_number, 42);
  assert.equal(updates[1].state, "closed");
});
