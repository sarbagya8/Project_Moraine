import { createServer } from "node:http";

import { fixture } from "./fixtures.mjs";

export function simulation() {
  const state = fixture();
  const id = state.trekker.id;
  const user = {
    id,
    email: "test@example.invalid",
    identities: [{ id: "test" }],
    role: "authenticated",
  };
  const locations = [],
    events = [],
    reports = [];
  const subscriptions = new Map();
  const pushReports = new Map();
  let grant;
  const db = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const object = req.headers.accept?.includes("vnd.pgrst.object");
    res.setHeader("Content-Type", "application/json");
    const json = (data, status = 200) => {
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };
    const rows = (data) => json(object ? (data[0] ?? null) : data);
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const where = (key, value) =>
      !url.searchParams.has(key) || url.searchParams.get(key) === "eq." + value;
    if (url.pathname === "/auth/v1/signup") return json(user);
    if (url.pathname === "/auth/v1/recover") return json({});
    if (url.pathname === "/auth/v1/token")
      return body.password === "test-123456"
        ? json({
            user,
            access_token: "test",
            refresh_token: "fake",
            token_type: "bearer",
            expires_in: 3600,
          })
        : json({ error: "invalid_grant" }, 400);
    const table = url.pathname.slice(9);
    if (table === "trekkers")
      return rows(
        where("id", id) ? [{ ...user, is_active: true, role: "user", name: "Mira Test" }] : [],
      );
    if (table === "devices")
      return rows(
        where("id", state.trekker.device.id)
          ? [{ id: state.trekker.device.id, trekker_id: id, is_active: true }]
          : [],
      );
    if (table === "rpc/create_sos_event_if_allowed") {
      const duplicate = events.length > 0;
      if (!duplicate)
        events.push({
          id: state.authority.emergencies[0].id,
          trekker_id: id,
          status: "new",
          sms_status: "pending",
          created_at: new Date().toISOString(),
        });
      return rows([{ event_id: events[0].id, is_duplicate: duplicate }]);
    }
    if (table === "rpc/sentinel_summary") return json({ accounts: 1, openCases: events.length });
    if (table === "sentinel_reports") {
      if (req.method === "POST") {
        if (reports.some((r) => r.run_id === body.run_id)) return json({ code: "23505" }, 409);
        reports.unshift({ ...body, created_at: new Date().toISOString() });
      }
      return rows(reports.filter((r) => where("run_id", r.run_id) && where("status", r.status)));
    }
    if (table === "responder_push_subscriptions") {
      if (req.method === "POST") subscriptions.set(body.id, body);
      const before = url.searchParams.get("expires_at")?.replace(/^lte\./, "");
      const matching = [...subscriptions.values()].filter(
        (row) =>
          where("audience", row.audience) &&
          where("id", row.id) &&
          (!before ||
            !url.searchParams.get("expires_at").startsWith("lte.") ||
            row.expires_at <= before) &&
          (!before ||
            !url.searchParams.get("expires_at").startsWith("gt.") ||
            Date.parse(row.expires_at) > Date.now()) &&
          (!before ||
            !url.searchParams.get("expires_at").startsWith("eq.") ||
            where("expires_at", row.expires_at)),
      );
      if (req.method === "DELETE") for (const row of matching) subscriptions.delete(row.id);
      return rows(matching);
    }
    if (table === "responder_push_reports") {
      if (req.method === "POST") {
        if (pushReports.has(body.sos_event_id)) return json({ code: "23505" }, 409);
        pushReports.set(body.sos_event_id, { ...body, created_at: new Date().toISOString() });
      }
      const matching = [...pushReports.values()].filter(
        (r) => where("sos_event_id", r.sos_event_id) && where("audience", r.audience),
      );
      if (req.method === "PATCH") for (const row of matching) Object.assign(row, body);
      return rows(matching);
    }
    if (table === "locations") {
      if (req.method === "POST") locations.unshift({ ...body, id: "location-" + locations.length });
      return rows(
        locations.filter((r) => where("trekker_id", r.trekker_id) && where("source", r.source)),
      );
    }
    if (table === "sos_events") {
      const matching = events.filter(
        (r) =>
          where("trekker_id", r.trekker_id) &&
          where("id", r.id) &&
          where("sms_status", r.sms_status),
      );
      if (req.method === "PATCH") for (const row of matching) Object.assign(row, body);
      return rows(matching);
    }
    if (table === "passport_grants") {
      if (req.method === "POST") grant = body;
      if (req.method === "PATCH") Object.assign(grant, body);
      return rows(
        grant && !grant.revoked_at && where("token_hash", grant.token_hash)
          ? [{ expires_at: grant.expires_at, sos_events: events[0] }]
          : [],
      );
    }
    if (["sensor_readings", "symptom_reports", "case_events", "sms_attempts"].includes(table))
      return rows([]);
    return json({ message: "Unsupported fixture operation" }, 400);
  });
  return { db, events, reports, locations, subscriptions, pushReports };
}
