"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  idempotencyHeaders,
  submissionId,
  portalRequest,
  type TrekkerEmergency,
  type TrekkerOverview,
} from "@/lib/portal-api";
import {
  ErrorState,
  formatTime,
  LoadingState,
  relativeAge,
  StatusBadge,
} from "@/components/shared/portal-ui";
import { DeviceConnectionPanel } from "@/components/trekker/device-connection-panel";
import { historical } from "@/lib/freshness";
import { deliveryMessage } from "@/lib/delivery";
import { useLocation } from "./use-location";
import { usePortal } from "../shared/use-portal";
import {
  Bluetooth,
  ClipboardPlus,
  UserRound,
  LogOut,
  MapPin,
  RefreshCw,
  Siren,
} from "lucide-react";
import { ReadingPanel, History } from "./reading-panel";
import { NearbyCarePanel } from "@/components/shared/nearby-care-panel";
import { BrandLogo } from "@/components/shared/brand-logo";

const SafetyMap = dynamic(() => import("@/components/shared/safety-map"), {
  ssr: false,
  loading: () => <div className="map-loading">Loading map…</div>,
});

const symptomOptions = [
  "Headache",
  "Dizziness",
  "Nausea",
  "Shortness of breath",
  "Fever or feeling feverish",
  "Weakness",
  "Chest discomfort",
  "Injury",
  "Other",
  "No symptoms",
];

function recentCase(event: TrekkerEmergency, overview: TrekkerOverview) {
  const elapsed = Date.parse(overview.generatedAt) - Date.parse(event.createdAt);
  return (
    !Number.isFinite(elapsed) || elapsed < (overview.freshness.sosCooldownSeconds ?? 30) * 1000
  );
}

export function TrekkerPortal({ trekkerId }: { trekkerId: string }) {
  const sosRequestId = useRef<string | null>(null);
  const sosSubmissionInFlight = useRef(false);
  const router = useRouter();
  const { data, setData, error, loading, load } = usePortal<TrekkerOverview>(
    "/api/trekker/me",
    13000,
    "/user/login",
  );
  const [bluetooth, setBluetooth] = useState("ready");
  const [message, setMessage] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [reportingSymptom, setReportingSymptom] = useState(false);
  const gps = useLocation(trekkerId, load);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isActivatingSos, setIsActivatingSos] = useState(false);
  const [activeSos, setActiveSos] = useState<TrekkerEmergency | null>(null);
  const [sosError, setSosError] = useState("");

  const coolingDown = !!activeSos && (!data || recentCase(activeSos, data));
  useEffect(() => {
    if (!data) return;
    const event = data.emergencies.find((e) => !["resolved", "cancelled"].includes(e.status));
    const task = setTimeout(() => {
      setActiveSos(event ?? null);
      if (event && recentCase(event, data)) setIsConfirmModalOpen(false);
    }, 0);
    return () => clearTimeout(task);
  }, [data]);
  async function logout() {
    if (loggingOut) return;
    gps.stop();
    setLoggingOut(true);
    try {
      await portalRequest("/api/auth/logout", { method: "POST" });
      router.replace("/user/login");
      router.refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Logout could not be completed.");
      setLoggingOut(false);
    }
  }

  async function reportSymptom(formData: FormData) {
    if (!data || reportingSymptom) return;
    setReportingSymptom(true);
    setMessage("Sending your report…");
    try {
      await portalRequest("/api/symptoms", {
        method: "POST",
        headers: idempotencyHeaders(),
        body: JSON.stringify({
          trekkerId: data.trekker.id,
          symptom: formData.get("symptom"),
          severity: formData.get("severity"),
          duration: formData.get("duration"),
          notes: formData.get("notes"),
        }),
      });
      setMessage("Your symptom report was recorded.");
      await load();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Your report could not be sent.");
    } finally {
      setReportingSymptom(false);
    }
  }

  function openSosConfirmation() {
    if (coolingDown || isActivatingSos || sosSubmissionInFlight.current) return;
    sosRequestId.current = submissionId();
    setSosError("");
    setIsConfirmModalOpen(true);
  }

  function closeSosConfirmation() {
    if (isActivatingSos || sosSubmissionInFlight.current) return;
    sosRequestId.current = null;
    setSosError("");
    setIsConfirmModalOpen(false);
  }

  async function activateSos() {
    if (coolingDown || isActivatingSos || sosSubmissionInFlight.current) return;
    sosSubmissionInFlight.current = true;
    setIsActivatingSos(true);
    setSosError("");
    setMessage("");
    try {
      if (!navigator.onLine) throw new Error("Offline. SOS has not reached the server.");
      sosRequestId.current ??= submissionId();
      const result = await portalRequest<{
        created: boolean;
        sos: TrekkerEmergency;
        notificationStatus: string;
      }>("/api/sos", {
        method: "POST",
        headers: idempotencyHeaders(sosRequestId.current),
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          trekkerId,
          source: "web_button",
        }),
      });
      const confirmedSos = {
        ...result.sos,
        notificationStatus: result.notificationStatus,
      };
      if (!confirmedSos.id) throw new Error("The response lacked a case ID.");
      setActiveSos(confirmedSos);
      setData((current) =>
        current
          ? {
              ...current,
              emergencies: [
                confirmedSos,
                ...current.emergencies.filter((event) => event.id !== confirmedSos.id),
              ],
            }
          : current,
      );
      sosRequestId.current = null;
      setIsConfirmModalOpen(false);
      void load();
    } catch (reason) {
      setSosError(reason instanceof Error ? reason.message : "The SOS could not be activated.");
    } finally {
      sosSubmissionInFlight.current = false;
      setIsActivatingSos(false);
    }
  }

  const readingStale =
    !!error || historical(data?.latestReading?.capturedAt, data?.freshness.readingSeconds ?? 0);
  const fix = data?.latestLocation;
  const locationStale =
    !!error || historical(fix?.capturedAt, data?.freshness.locationSeconds ?? 0);
  const locationState = !fix ? "Unavailable" : locationStale ? "Historical" : "Recent";
  return (
    <main className="trail">
      <nav className="trail-head">
        <BrandLogo size="sm" subtitle="Trekker" />
        <div>
          <Link href="/user/profile">
            <UserRound size={18} /> Profile
          </Link>
          <button onClick={logout} disabled={loggingOut} aria-label="Sign out">
            <LogOut size={18} />
          </button>
        </div>
      </nav>
      {data && (
        <header className="ops-heading">
          <div>
            <p className="eyebrow">{data.trekker.route || "Trekker Portal"}</p>
            <h1>{data.trekker.name}</h1>
          </div>
          <button className="sync" onClick={load}>
            <RefreshCw size={16} />
            {error ? "Sync delayed" : "Synced"} · {relativeAge(data.generatedAt)}
          </button>
        </header>
      )}
      {error && data && (
        <div role="alert" className="inline-warning">
          {error} Showing saved data. Check your connection.
        </div>
      )}
      <section className="sos-panel" aria-live="polite">
        {activeSos ? (
          <div>
            <h2>SOS received by server</h2>
            <p>
              {formatTime(activeSos.createdAt)} · Case <StatusBadge value={activeSos.status} /> ·
              WhatsApp <StatusBadge value={activeSos.notificationStatus || "unknown"} />
            </p>
            <p>
              {deliveryMessage(activeSos.notificationStatus)} Rescue is not confirmed. Use another
              emergency channel if possible.
            </p>
            <Link className="text-link" href={"/rescue/" + activeSos.id}>
              Rescue Passport · {activeSos.id} ↗
            </Link>
            {!coolingDown && (
              <button className="sos-button mt-4" type="button" onClick={openSosConfirmation}>
                <Siren /> Report a new emergency
              </button>
            )}
          </div>
        ) : (
          <>
            <div>
              <h2>Emergency SOS</h2>
              <p>Send available information. GPS and readings are optional.</p>
            </div>
            <button className="sos-button" type="button" onClick={openSosConfirmation}>
              <Siren /> Trigger SOS
            </button>
          </>
        )}
      </section>
      {loading && <LoadingState label="Loading Trekker Portal" />}
      {error && !data && <ErrorState message={error} retry={() => void load()} />}
      {data && (
        <>
          {" "}
          <div className="quick">
            <a href="#device">
              <Bluetooth />
              <span>
                Wearable
                <strong>
                  {!data.device?.isActive
                    ? "Pairing required"
                    : bluetooth === "ready"
                      ? "Not connected"
                      : bluetooth.replaceAll("_", " ")}
                </strong>
              </span>
            </a>
            <a href="#location">
              <MapPin />
              <span>
                Phone GPS
                <strong>
                  {locationState}
                  {fix?.accuracyMeters != null
                    ? " · ±" + Math.round(fix.accuracyMeters) + " m"
                    : ""}
                </strong>
              </span>
            </a>
            <a href="#checkin">
              <ClipboardPlus />
              <span>
                Check-in<strong>Report symptoms</strong>
              </span>
            </a>
          </div>
          {message && (
            <p role="status" className="trail-message">
              {message}
            </p>
          )}
          <div className="trail-columns">
            <div>
              <section className="panel" id="location">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">Phone GPS</p>
                    <h2>Last shared position</h2>
                  </div>
                  <button
                    className="primary-button"
                    disabled={gps.busy || gps.tracking}
                    onClick={gps.once}
                  >
                    {gps.busy ? "Locating…" : "Share location"}
                  </button>
                </div>
                <p className="muted">
                  {fix ? formatTime(fix.capturedAt) + " · " + locationState : "No fix yet"}
                </p>
                <div className="gps-track">
                  <p>Send GPS to responders every 30 seconds while this tab is visible.</p>
                  <button
                    type="button"
                    disabled={gps.busy && !gps.tracking}
                    aria-pressed={gps.tracking}
                    onClick={gps.tracking ? gps.stop : gps.start}
                  >
                    {gps.tracking ? "Stop tracking" : "Start tracking"}
                  </button>
                </div>
                {gps.status && (
                  <p role="status" className="gps-notice">
                    {gps.status}
                  </p>
                )}
                <SafetyMap
                  points={
                    data.latestLocation
                      ? [
                          {
                            id: data.trekker.id,
                            latitude: data.latestLocation.latitude,
                            longitude: data.latestLocation.longitude,
                            accuracyMeters: data.latestLocation.accuracyMeters,
                            capturedAt: data.latestLocation.capturedAt,
                            label: data.trekker.name,
                            detail: locationStale
                              ? "Last known location"
                              : "Recent shared position",
                            status: locationStale ? "stale" : activeSos ? "active" : "normal",
                          },
                        ]
                      : []
                  }
                  route={data.routeCoordinates}
                  height="21rem"
                />

                <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#576b5d] pt-2 border-t border-[#d8ded4]">
                  <div>
                    Coordinates:{" "}
                    {data.latestLocation
                      ? `${data.latestLocation.latitude.toFixed(5)}, ${data.latestLocation.longitude.toFixed(5)}`
                      : "Unavailable"}
                    {data.latestLocation?.accuracyMeters
                      ? ` (±${Math.round(data.latestLocation.accuracyMeters)}m)`
                      : ""}
                  </div>
                  {data.latestLocation ? (
                    <a
                      className="text-link"
                      href={`https://www.google.com/maps?q=${data.latestLocation.latitude},${data.latestLocation.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open Google Maps &rarr;
                    </a>
                  ) : null}
                </div>

                <NearbyCarePanel
                  latitude={data.latestLocation?.latitude}
                  longitude={data.latestLocation?.longitude}
                  userLabel={data.trekker.name}
                />
              </section>

              <section id="device">
                <DeviceConnectionPanel
                  key={data.device?.id}
                  deviceId={data.device?.isActive ? data.device.id : null}
                  onStatus={setBluetooth}
                  displayName={data.device?.displayName}
                  locationStaleSeconds={data.freshness.locationSeconds}
                  onStoredData={load}
                />
              </section>
            </div>
            <div>
              <ReadingPanel data={data} old={readingStale} />
              <section id="checkin" className="panel">
                <p className="eyebrow">Check-in</p>
                <h2>Report symptoms</h2>
                {data.symptoms[0] ? (
                  <div className="bg-[#f4efe6] border border-[#d5cebf] rounded-xl p-4 flex items-start justify-between">
                    <div>
                      <strong className="text-sm font-bold text-[#0a2e1c]">
                        {data.symptoms[0].symptom}
                      </strong>
                      <p className="text-xs text-[#576b5d] mt-0.5">
                        {data.symptoms[0].notes || "No additional note"}
                      </p>
                      <small className="text-[11px] text-[#718276] mt-1 block">
                        Recorded: {formatTime(data.symptoms[0].createdAt)}
                      </small>
                    </div>
                    <StatusBadge value={data.symptoms[0].severity} />
                  </div>
                ) : null}

                <form
                  className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void reportSymptom(new FormData(e.currentTarget));
                  }}
                >
                  <label>
                    Symptom
                    <select name="symptom" required>
                      {symptomOptions.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Severity
                    <select name="severity" required defaultValue="unspecified">
                      <option value="mild">Mild</option>
                      <option value="moderate">Moderate</option>
                      <option value="severe">Severe</option>
                      <option value="unspecified">Not sure</option>
                    </select>
                  </label>
                  <label className="sm:col-span-2">
                    Duration
                    <input name="duration" maxLength={100} placeholder="e.g. 2 hours" />
                  </label>
                  <label className="sm:col-span-2">
                    Note for Response Team
                    <textarea
                      name="notes"
                      maxLength={500}
                      rows={2}
                      placeholder="Add useful field context..."
                    />
                  </label>
                  <div className="sm:col-span-2">
                    <button className="primary-button" type="submit" disabled={reportingSymptom}>
                      {reportingSymptom ? "Sending Report…" : "Send check-in"}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          </div>
          <History data={data} />
          <section className="panel">
            <h2>Rescue Passports</h2>
            {!data.emergencies.length && <p className="muted">No emergency records.</p>}
            {data.emergencies.map((e) => (
              <Link className="list-row" key={e.id} href={"/rescue/" + e.id}>
                <span>
                  {formatTime(e.createdAt)} ↗<small>WhatsApp · {e.notificationStatus}</small>
                </span>
                <StatusBadge value={e.status} />
              </Link>
            ))}
          </section>
        </>
      )}
      {isConfirmModalOpen ? (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            closeSosConfirmation();
          }}
          className="confirm-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-sos-title"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <p className="eyebrow text-[#b91c1c]">Emergency Confirmation</p>
          <h2 id="confirm-sos-title" className="text-2xl font-black text-[#991b1b]">
            {activeSos ? "Start a separate emergency case?" : "Activate Emergency SOS?"}
          </h2>
          <p className="text-sm text-[#576b5d] my-3 leading-relaxed">
            This sends an emergency record to MORAINE and can alert enrolled responders.
            Internet is required. Use another emergency channel if possible.
          </p>
          {isActivatingSos && <p role="status">Awaiting server confirmation…</p>}
          {sosError ? (
            <div className="bg-[#fee2e2] text-[#b91c1c] p-3 rounded-lg text-xs mb-3" role="alert">
              {sosError} No confirmation received. Check your connection and retry.
            </div>
          ) : null}
          <div className="flex justify-end gap-3 mt-5">
            <button
              className="secondary-button"
              type="button"
              disabled={isActivatingSos}
              onClick={closeSosConfirmation}
            >
              Cancel
            </button>
            <button
              className="danger-button"
              type="button"
              disabled={isActivatingSos || coolingDown}
              onClick={() => void activateSos()}
            >
              {isActivatingSos ? "Activating SOS…" : "Confirm and activate SOS"}
            </button>
          </div>
        </dialog>
      ) : null}
    </main>
  );
}
