"use client";

import { Bell, BellRing, Smartphone } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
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

async function subscribe(publicKey: string) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return null;
  await navigator.serviceWorker.register("/responder-alerts.js", { scope, updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(publicKey.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
  const previous = await registration.pushManager.getSubscription();
  if (previous) {
    const previousKey = new Uint8Array(previous.options.applicationServerKey ?? new ArrayBuffer(0));
    if (previousKey.length === key.length && previousKey.every((v, i) => v === key[i]))
      return previous;
    await previous.unsubscribe();
  }
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

export function PushSettings({ history = false }: { history?: boolean }) {
  const [settings, setSettings] = useState<Settings>();
  const [blocked, setBlocked] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    const reason = limitation();
    setBlocked(reason);
    try {
      const info = await portalRequest<Settings>(endpoint);
      const active =
        info.expiresAt &&
        !reason &&
        Notification.permission === "granted" &&
        (await existingSubscription());
      setEnabled(Boolean(active));
      setSettings(info);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(refresh, 0);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(first);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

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
    if (!settings || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const subscription = action === "enable" ? await subscribe(settings.publicKey) : undefined;
      if (subscription === null) {
        setBlocked(limitation());
        setMessage("Notifications stayed off. You can allow them later.");
        return;
      }
      const result = await portalRequest<{ status?: string }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ action, subscription }),
      });
      if (action === "disable") await unsubscribeBrowser().catch(() => {});
      if (action === "test")
        setMessage(
          result.status === "simulated"
            ? "Demo mode simulated this test. No notification was sent."
            : "The push service accepted the test. Check this device for a MORAINE notification.",
        );
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof PortalApiError
          ? error.message
          : "Could not connect this browser. Check notification permissions and try again.",
      );
      await refresh();
    } finally {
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
            Could not verify alerts. Check your connection and sign in again if needed.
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
