"use client";
import { pushSummary } from "@/lib/delivery";
import { useState, useRef } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  RefreshCw,
  ArrowUpRight,
  MapPin,
  Inbox,
  Radio,
  Clock,
  Bell,
  MapPinOff,
} from "lucide-react";
import type { AuthorityOverview, PortalEmergency, PortalTrekker } from "@/lib/portal-api";
import type { SafetyMapPoint } from "../shared/safety-map";
import { formatTime, relativeAge, StatusBadge, EmptyState } from "../shared/portal-ui";
import { historical } from "@/lib/freshness";
const SafetyMap = dynamic(() => import("../shared/safety-map"), {
  ssr: false,
  loading: () => <div className="map-loading">Loading map…</div>,
});

function position(event?: PortalEmergency, person?: PortalTrekker) {
  const fix = person?.latestLocation;
  if (
    !event ||
    event.latitude == null ||
    event.longitude == null ||
    (fix &&
      (!event.locationCapturedAt ||
        Date.parse(fix.capturedAt) >= Date.parse(event.locationCapturedAt)))
  )
    return fix;
  return {
    latitude: event.latitude,
    longitude: event.longitude,
    capturedAt: event.locationCapturedAt ?? undefined,
    accuracyMeters: event.locationAccuracy,
  };
}

export function Command({
  data,
  full,
  refresh,
  delayed,
}: {
  data: AuthorityOverview;
  full: boolean;
  refresh: () => void;
  delayed: boolean;
}) {
  const field = useRef<HTMLElement>(null);
  const [selection, select] = useState("");
  const [filter, set] = useState(full ? "all" : "open");
  const [query, search] = useState("");
  const cases = data.emergencies.filter((e) => !["resolved", "cancelled"].includes(e.status));
  const pending = cases.filter((e) => ["active", "new"].includes(e.status));
  const members = new Map(data.trekkers.map((p) => [p.id, p]));
  const involved = new Set(cases.map((c) => c.trekkerId));
  const awaiting = new Set(pending.map((c) => c.id));
  const rows = cases.map(
    (event) =>
      ({ id: event.id, person: members.get(event.trekkerId), event, name: event.trekkerName }) as {
        id: string;
        person?: PortalTrekker;
        event?: PortalEmergency;
        name: string;
      },
  );
  if (filter === "all")
    for (const person of members.values()) {
      if (!involved.has(person.id)) rows.push({ person, id: person.id, name: person.name });
    }
  const visible = rows.filter(
    ({ event, id, name, person }) =>
      (filter !== "new" || (event && awaiting.has(event.id))) &&
      [name, id, person?.id, person?.route].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  const current = visible.find((r) => r.id === selection) ?? visible[0];
  const points: SafetyMapPoint[] = [];
  for (const { id, event, name, person } of visible) {
    const fix = position(event, person);
    if (!fix) continue;
    const old = delayed || historical(fix.capturedAt, data.freshness.locationSeconds);
    points.push({
      ...fix,
      id,
      label: name,
      status: old
        ? "stale"
        : event
          ? awaiting.has(event.id)
            ? "active"
            : "acknowledged"
          : "normal",
      detail: (old ? "Historical" : "Recent") + " · " + (event?.status || "No open case"),
      href: event ? "/responder/cases/" + id : "/responder/users/" + id,
    });
  }
  const locations = new Map(points.map((p) => [p.id, p]));
  const fix = current ? locations.get(current.id) : undefined;
  const record = current?.event;
  const signal = current?.person?.latestReading;
  const stats = [
    { name: "Open cases", count: cases.length, Icon: Inbox },
    { name: "Awaiting review", count: pending.length, Icon: Clock },
    {
      name: delayed ? "Device sync delayed" : "Recent devices",
      count: delayed
        ? "—"
        : data.devices.filter(
            (d) => d.isActive && !historical(d.lastSeenAt, data.freshness.deviceOnlineSeconds),
          ).length,
      Icon: Radio,
    },
    {
      name: "Cases without GPS",
      count: cases.filter((c) => c.latitude == null || c.longitude == null).length,
      Icon: MapPinOff,
    },
  ];
  return (
    <>
      <header className="ops-heading">
        <h1>{full ? "Field map" : "Command center"}</h1>
        {!full && (
          <Link href="/responder/settings" className="sync push-link">
            <Bell size={16} /> SOS alerts
          </Link>
        )}
        <button className="sync" onClick={refresh}>
          <RefreshCw size={16} />
          {delayed ? "Sync delayed" : "Synced"} · {relativeAge(data.generatedAt)}
        </button>
      </header>
      {!full && (
        <div className="metric-row">
          {stats.map(({ name, count, Icon }) => (
            <div key={name}>
              <Icon size={21} />
              <strong>{count}</strong>
              {name}
            </div>
          ))}
        </div>
      )}
      <div className={full ? "board field-first" : "board"}>
        <section className="queue" id="trekker-list">
          <div>
            <h2>
              {filter === "all" ? "All trekkers" : "Active cases"} <small>{visible.length}</small>
            </h2>
            <input
              aria-label="Search cases"
              type="search"
              placeholder="Search name, route or ID"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="switch">
              {[
                ["open", "Open"],
                ["new", "New"],
                ["all", "Everyone"],
              ].map(([id, title]) => (
                <button key={id} aria-pressed={filter === id} onClick={() => set(id)}>
                  {title}
                </button>
              ))}
            </div>
          </div>
          <div className="queue-list">
            {visible.map(({ event, id, name, person }) => {
              const pin = locations.get(id);
              return (
                <button
                  key={id}
                  aria-pressed={id === current.id}
                  onClick={() => {
                    select(id);
                    if (matchMedia("(max-width:900px)").matches) {
                      field.current?.scrollIntoView({ block: "start" });
                      field.current?.focus({ preventScroll: true });
                    }
                  }}
                >
                  <span>
                    <b>{name}</b>
                    <StatusBadge value={event?.status || "No case"} />
                  </span>
                  <small>{person?.route || event?.route || "Route unavailable"}</small>
                  <small>
                    <MapPin size={14} />
                    {pin
                      ? (pin.status === "stale" ? "Historical · " : "GPS · ") +
                        relativeAge(pin.capturedAt)
                      : "GPS unavailable"}
                  </small>
                </button>
              );
            })}
            {!visible.length && (
              <EmptyState
                title={query ? "No matches" : "No cases in this view"}
                detail="Choose Everyone to see other trekkers."
              />
            )}
          </div>
        </section>
        <section className="field-view" ref={field} tabIndex={-1} aria-label="Selected position">
          <div className="map-title">
            <h2>Last known positions</h2>
            <span>
              {points.length} of {visible.length} mapped{" "}
              {full && (
                <a className="jump-list" href="#trekker-list">
                  List ↓
                </a>
              )}
            </span>
          </div>
          <SafetyMap
            explore={full ? "responder" : undefined}
            points={points}
            selectedId={current?.id}
            onSelect={select}
            height={full ? "66vh" : "clamp(340px, 45vh, 660px)"}
          />
          {!!points.length && (
            <ul className="pin-key" aria-label="Map legend">
              <li>
                <span>!</span>New
              </li>
              <li>
                <span>✓</span>Acknowledged
              </li>
              <li>
                <span>◷</span>Historical
              </li>
              {filter === "all" && (
                <li>
                  <span>•</span>No case
                </li>
              )}
            </ul>
          )}
          {current && (
            <div className="selection">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">
                    {record
                      ? "Case " + record.id.slice(0, 8) + " · " + relativeAge(record.createdAt)
                      : "Trekker"}
                  </p>
                  <h2>{current.name}</h2>
                </div>
                <Link
                  className="primary-button"
                  href={"/responder/" + (record ? "cases/" : "users/") + current.id}
                >
                  Open {record ? "case" : "profile"} <ArrowUpRight size={16} />
                </Link>
              </div>
              <div className="signal-grid">
                <div>
                  Phone location
                  <strong>
                    {fix
                      ? fix.latitude.toFixed(5) + ", " + fix.longitude.toFixed(5)
                      : "Unavailable"}
                  </strong>
                  {fix && (
                    <small>
                      {fix.status === "stale" ? "Historical" : "Recent"} ·{" "}
                      {formatTime(fix.capturedAt)}{" "}
                      {fix.accuracyMeters != null
                        ? "±" + Math.round(fix.accuracyMeters) + " m"
                        : ""}
                    </small>
                  )}
                </div>
                <div>
                  Last device signal
                  <strong>{relativeAge(current.person?.device?.lastSeenAt)}</strong>
                  <small>
                    {signal
                      ? "Sensor · " +
                        (signal.sensorState || "unknown") +
                        " · " +
                        relativeAge(signal.capturedAt)
                      : "No reading"}
                  </small>
                </div>
                {record && (
                  <div>
                    Web Push
                    <strong>{pushSummary(record.push)}</strong>
                    <small>{record.symptom || "No symptom in snapshot"}</small>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
      {!full && (
        <section className="panel">
          <div className="section-heading">
            <h2>Latest alert attempts</h2>
            <Link className="text-link" href="/responder/notifications">
              View all ↗
            </Link>
          </div>
          {data.notificationAttempts.slice(0, 4).map((a) => (
            <Link className="list-row" key={a.id} href={"/responder/cases/" + a.sosEventId}>
              <div>
                <strong>Case {a.sosEventId.slice(0, 8)}</strong>
                <small>
                  {a.provider} · {formatTime(a.createdAt)}
                </small>
              </div>
              <StatusBadge value={a.status} />
            </Link>
          ))}
          {!data.notificationAttempts.length && <EmptyState title="No alerts recorded" />}
        </section>
      )}
    </>
  );
}
