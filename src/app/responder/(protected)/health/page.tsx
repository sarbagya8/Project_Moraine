"use client";
import Link from "next/link";
import { useState } from "react";
import { usePortal } from "@/components/shared/use-portal";
import { portalRequest } from "@/lib/portal-api";
import { formatTime, LoadingState, PageHeading, StatusBadge } from "@/components/shared/portal-ui";
import type { Review, CheckStatus } from "@/lib/sentinel";
type Report = Review & { created_at: string };
type History = {
  reports: Report[];
  next: string;
  lastSuccess: string | null;
  configured: boolean;
  notifications: CheckStatus;
  notificationDetail: string;
};
function State({ value }: { value?: CheckStatus }) {
  return (
    <StatusBadge
      value={value || "unverified"}
      tone={
        value === "healthy"
          ? "green"
          : value === "failed"
            ? "red"
            : value === "warning"
              ? "amber"
              : "sage"
      }
    />
  );
}
export default function Health() {
  const { data, error, loading, load } = usePortal<History>(
    "/api/sentinel",
    60000,
    "/responder/login",
  );
  const [pending, busy] = useState(false);
  const [message, say] = useState("");
  const [temporary, save] = useState<Review | null>(null);
  async function run() {
    busy(true);
    try {
      const { report, stored } = await portalRequest<{ report: Review; stored: boolean }>(
        "/api/sentinel",
        { method: "POST" },
      );
      save(stored ? null : report);
      say(
        stored
          ? "Review recorded."
          : "Review complete. History could not be saved or this interval was already checked.",
      );
      await load();
    } catch (e) {
      say(e instanceof Error ? e.message : "Check failed.");
    } finally {
      busy(false);
    }
  }
  if (loading) return <LoadingState label="Loading Sentinel" />;
  const reports = data?.reports ?? [];
  const full = reports.find((r) => r.kind !== "daily");
  const review = temporary || full;
  const max = Math.max(1, ...reports.map((r) => r.duration_ms));
  return (
    <>
      <PageHeading
        eyebrow="System health"
        title="MORAINE Sentinel"
        description="Checks website availability, database integrity and test account access. No SOS or provider messages are sent."
        action={
          <button onClick={run} className="primary-button" disabled={pending}>
            {pending ? "Checking…" : "Run check now"}
          </button>
        }
      />
      {error && (
        <p className="inline-warning" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="form-message">
          {message}
        </p>
      )}
      <div className="content-grid">
        <section className="panel">
          <div className="section-heading">
            <h2>Latest full review</h2>
            <State value={review?.status} />
          </div>
          {Object.entries(
            review?.checks || { website: null, database: null, authentication: null },
          ).map(([name, value]) => (
            <div key={name} className="list-row capitalize">
              {name}
              <State value={value ?? undefined} />
            </div>
          ))}
        </section>
        <section className="panel">
          <h2>Maintenance schedule</h2>
          <dl className="detail-list">
            <div>
              <dt>Last successful review</dt>
              <dd>{formatTime(data?.lastSuccess)}</dd>
            </div>
            <div>
              <dt>Next target if enabled</dt>
              <dd>{formatTime(data?.next)}</dd>
            </div>
            <div>
              <dt>External access</dt>
              <dd>{data?.configured ? "Access configured" : "Unconfigured"}</dd>
            </div>
            <div>
              <dt>Responder alerts</dt>
              <dd>
                <State value={data?.notifications} />
              </dd>
            </div>
          </dl>
          {data && (
            <p className={data.notifications === "warning" ? "inline-warning" : "muted"}>
              {data.notificationDetail}{" "}
              <Link className="text-link" href="/responder/notifications">
                Manage and test alerts
              </Link>
            </p>
          )}
          <p className="muted">The check cannot confirm delivery to a device.</p>
          {review?.checks.authentication === "unconfigured" && (
            <p className="muted">The sign-in check needs a dedicated monitor account.</p>
          )}
        </section>
      </div>
      <section className="panel">
        <h2>Recent reports</h2>
        <p className="muted">
          Total check time in milliseconds. Expand a report for checks that need attention.
        </p>
        {reports.map((r) => (
          <details key={r.run_id}>
            <summary>
              <span className="list-row">
                <span>
                  {r.kind} · {formatTime(r.created_at)}
                  <small>{r.duration_ms} ms</small>
                </span>
                <State value={r.status} />
              </span>
              <progress
                max={max}
                value={r.duration_ms}
                aria-label="Check duration"
                className="w-full accent-teal-800"
              />
            </summary>
            {Object.entries(r.checks)
              .filter(([, v]) => v !== "healthy")
              .map(([key, value]) => (
                <div className="list-row" key={key}>
                  {key}
                  <State value={value} />
                </div>
              ))}
          </details>
        ))}
        {!reports.length && <p>No recorded checks.</p>}
      </section>
    </>
  );
}
