"use client";

import { Bell, BellRing, Smartphone } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { pushSummary } from "@/lib/delivery";
import { portalRequest, PortalApiError } from "@/lib/portal-api";
import { formatTime } from "../shared/portal-ui";

type Settings = {
  publicKey: string;
  expiresAt: string | null;
  devices: number;
  demo: boolean;
  whatsapp: boolean;
  recent: {
    sos_event_id: string;
    attempted: number;
    accepted: number | null;
    created_at: string;
  }[];
};

const endpoint = "/api/authority/push";
const scope = "/responder/";

function limitation() {
  if (!window.isSecureContext) return "Open MORAINE over HTTPS to turn on notifications.";
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (apple && !window.matchMedia("(display-mode: standalone)").matches)
    return "On iPhone or iPad, use Share → Add to Home Screen in Safari. Open MORAINE from its icon and return to Settings.";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window))
    return "This browser does not support push notifications. Try an updated browser.";
  if (Notification.permission === "denied")
    return "Notifications are blocked. Allow them in site settings, then refresh.";
  return "";
}

async function existingSubscription() {
  if (!("serviceWorker" in navigator)) return null;
  const worker = await navigator.serviceWorker.getRegistration(scope);
  if (worker?.scope !== new URL(scope, location.origin).href) return null;
  return worker.pushManager?.getSubscription();
}

export async function unsubscribeBrowser() {
  const existing = await existingSubscription();
  await existing?.unsubscribe();
}

function withDeadline<T>(task: Promise<T>, ms: number) {
  let timer: number | undefined;
  return Promise.race([
    task,
    new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error("Alert service timed out")), ms);
    }),
  ]).finally(() => window.clearTimeout(timer));
}

async function prepareWorker() {
  const registration = await navigator.serviceWorker.register("/responder-alerts.js", {
    scope,
    updateViaCache: "none",
  });
  if (registration.scope !== new URL(scope, location.origin).href || !registration.pushManager)
    throw new Error("Responder worker unavailable");
  // A client-side navigation can start outside /responder/. Wait for this
  // registration, not the worker that happens to control the current document.
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (!worker) throw new Error("Missing responder worker");
  if (worker.state !== "activated") {
    await new Promise<void>((resolve, reject) => {
      const changed = () => {
        if (worker.state === "activated") resolve();
        else if (worker.state === "redundant") reject(new Error("Worker installation failed"));
        else return;
        worker.removeEventListener("statechange", changed);
      };
      worker.addEventListener("statechange", changed);
      changed();
    });
  }
  return registration;
}

function applicationKey(publicKey: string) {
  return Uint8Array.from(atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
}

function matchesKey(subscription: PushSubscription, key: Uint8Array) {
  const current = subscription.options.applicationServerKey;
  if (!current) return true;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((v, i) => v === key[i]);
}

async function subscribe(worker: ServiceWorkerRegistration, publicKey: string) {
  if (
    Notification.permission !== "granted" &&
    (await Notification.requestPermission()) !== "granted"
  )
    return null;
  const key = applicationKey(publicKey);
  const options = { userVisibleOnly: true, applicationServerKey: key };
  try {
    // A matching subscription is returned unchanged. Keep this call in the click gesture.
    return await withDeadline(worker.pushManager.subscribe(options), 20000);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "InvalidStateError")) throw error;
    const previous = await withDeadline(worker.pushManager.getSubscription(), 10000);
    if (!previous || matchesKey(previous, key)) throw error;
    await withDeadline(previous.unsubscribe(), 10000);
    return withDeadline(worker.pushManager.subscribe(options), 20000);
  }
}

function enrollmentError(error: unknown) {
  if (error instanceof PortalApiError) return error.message;
  if (limitation()) return "";
  if (Notification.permission !== "granted")
    return "Allow notifications for this site and try again in a regular browser window.";
  if ("brave" in navigator)
    return "Brave allowed notifications but could not register for push. In Brave settings, turn on Use Google services for push messaging, relaunch Brave and try again.";
  if (error instanceof DOMException && error.name === "InvalidStateError")
    return "The alert service is not ready. Reload this page and try again.";
  return "Notifications are allowed, but push registration failed. Use a regular browser window, check your connection and try again.";
}

export function PushSettings({ history = false }: { history?: boolean }) {
  const [settings, setSettings] = useState<Settings>();
  const worker = useRef<ServiceWorkerRegistration | null>(null);
  const [workerFailed, setWorkerFailed] = useState(false);
  const [blocked, setBlocked] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++revision.current;
    const reason = limitation();
    setBlocked(reason);
    try {
      const info = await portalRequest<Settings>(endpoint);
      if (request !== revision.current) return;
      if (!reason && worker.current?.active?.state !== "activated") {
        try {
          const activeWorker = await withDeadline(prepareWorker(), 10000);
          if (request !== revision.current) return;
          worker.current = activeWorker;
          setWorkerFailed(false);
        } catch {
          if (request !== revision.current) return;
          setWorkerFailed(true);
          setSettings(info);
          setFailed(true);
          return;
        }
      }
      const active =
        info.expiresAt &&
        !reason &&
        Notification.permission === "granted" &&
        (await withDeadline(existingSubscription(), 10000));
      if (request !== revision.current) return;
      setEnabled(!!active && matchesKey(active, applicationKey(info.publicKey)));
      setSettings(info);
      setFailed(false);
    } catch {
      if (request === revision.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(refresh, 0);
    return () => clearTimeout(first);
  }, [refresh]);

  useEffect(() => {
    if (busy) return;
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh, busy]);

  useEffect(() => {
    if (!settings?.expiresAt) return;
    const end = window.setTimeout(
      () => {
        setEnabled(false);
        setFailed(true);
        setMessage("This subscription ended. Sign in again to turn alerts back on.");
      },
      Math.max(0, Date.parse(settings.expiresAt) - Date.now()),
    );
    return () => clearTimeout(end);
  }, [settings]);

  async function change(action: "enable" | "disable" | "test") {
    const registration = worker.current;
    if (!settings || busy) return;
    revision.current++;
    setBusy(true);
    setMessage("");
    try {
      const subscription =
        action === "enable"
          ? registration
            ? await subscribe(registration, settings.publicKey)
            : null
          : undefined;
      if (subscription === null) {
        setBlocked(limitation());
        setMessage("Notifications stayed off. You can allow them later.");
        return;
      }
      const result = await portalRequest<{ status?: string }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ action, subscription }),
      });
      if (action === "disable") await withDeadline(unsubscribeBrowser(), 10000).catch(() => {});
      if (action === "test")
        setMessage(
          result.status === "simulated"
            ? "Demo mode simulated this test. No notification was sent."
            : "The push service accepted the test. Check this device for a MORAINE notification.",
        );
    } catch (error) {
      setMessage(enrollmentError(error));
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  const active = enabled && !failed;
  return (
    <>
      <section className="panel push-settings" aria-label="SOS notifications">
        <div className="push-title">
          <span className="push-icon">{active ? <BellRing /> : <Bell />}</span>
          <div>
            <p className="eyebrow">Web Push</p>
            <h2>SOS alerts on this device</h2>
          </div>
          <strong data-active={active}>
            {failed
              ? "Unavailable"
              : !settings
                ? "Checking…"
                : settings.demo
                  ? "Demo"
                  : active
                    ? "On"
                    : "Off"}
          </strong>
        </div>
        <p>
          Get a notification when a new SOS is recorded, even with this tab closed. Names, health
          readings and coordinates stay inside the portal.
        </p>
        <p className="muted">
          Internet is required.{" "}
          {active && settings?.expiresAt
            ? "Alerts end at " + formatTime(settings.expiresAt) + " or when you sign out."
            : "Alerts last until sign-out or session expiry."}
        </p>
        {settings?.demo && (
          <p className="inline-warning">Demo mode is on. All alerts are simulated.</p>
        )}
        {blocked && <p className="inline-warning">{blocked}</p>}
        {failed ? (
          <p role="alert">
            {workerFailed && !blocked
              ? "Could not start the alert service. Allow site data and service workers, then retry."
              : "Could not verify alerts. Check your connection and sign in again if needed."}
          </p>
        ) : null}
        <div className="push-actions">
          {failed ? (
            <button className="secondary-button" onClick={refresh}>
              Retry
            </button>
          ) : (
            settings &&
            !blocked &&
            (active ? (
              <button className="primary-button" disabled={busy} onClick={() => change("test")}>
                Send test to this device
              </button>
            ) : (
              <button className="primary-button" disabled={busy} onClick={() => change("enable")}>
                Turn on alerts
              </button>
            ))
          )}
          {settings?.expiresAt && (
            <button className="secondary-button" disabled={busy} onClick={() => change("disable")}>
              Turn off alerts
            </button>
          )}
        </div>
        {(busy || message) && <p role="status">{busy ? "Updating…" : message}</p>}
        {settings && !failed && (
          <div className="push-count">
            <Smartphone size={17} />
            {settings.devices} {settings.devices === 1 ? "device" : "devices"} enrolled · WhatsApp{" "}
            {settings.whatsapp ? "enabled" : "off"}
          </div>
        )}
      </section>
      {history && (
        <section className="panel push-settings">
          <div className="section-heading">
            <h2>Recent SOS alerts</h2>
            <button className="text-link" onClick={refresh}>
              Refresh
            </button>
          </div>
          <p className="muted">
            Acceptance by a push service does not confirm delivery or a rescue response.
          </p>
          {settings &&
            !failed &&
            (settings.recent.length ? (
              settings.recent.map((row) => (
                <div className="list-row" key={row.sos_event_id}>
                  <Link className="text-link" href={"/responder/cases/" + row.sos_event_id}>
                    Case {row.sos_event_id.slice(0, 8)}
                  </Link>
                  <span>{pushSummary(row)}</span>
                  <small>{formatTime(row.created_at)}</small>
                </div>
              ))
            ) : (
              <p>No Web Push attempts yet.</p>
            ))}
        </section>
      )}
    </>
  );
}
