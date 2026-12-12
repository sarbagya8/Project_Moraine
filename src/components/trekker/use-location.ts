import { useCallback, useEffect, useRef, useState } from "react";
import { idempotencyHeaders, portalRequest } from "@/lib/portal-api";

const denied = "Location permission was denied or no GPS fix was available.";

function currentPosition() {
  return new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 5000,
    }),
  );
}

export function useLocation(trekkerId: string, refresh: () => Promise<void>) {
  const [tracking, setTracking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, notify] = useState("");
  const request = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    request.current?.abort();
    request.current = null;
  }, []);
  function stop() {
    cancel();
    setTracking(false);
    setBusy(false);
    notify("Tracking stopped. The last shared position remains on file.");
  }

  const share = useCallback(
    async (repeating: boolean) => {
      if (request.current || document.hidden) return;
      if (!navigator.geolocation) {
        setTracking(false);
        notify("Location sharing is unavailable in this browser.");
        return;
      }
      const task = new AbortController();
      request.current = task;
      setBusy(true);
      notify("Getting your location…");
      try {
        const { coords, timestamp } = await currentPosition();
        if (task.signal.aborted || document.hidden) return;
        const capturedAt = new Date(timestamp).toISOString();
        await portalRequest("/api/location", {
          method: "POST",
          headers: idempotencyHeaders(),
          signal: AbortSignal.any([task.signal, AbortSignal.timeout(12000)]),
          body: JSON.stringify({
            trekkerId,
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracyMeters: coords.accuracy,
            altitude: coords.altitude ?? undefined,
            source: "browser",
            capturedAt,
          }),
        });
        if (task.signal.aborted) return;
        notify(
          repeating
            ? "Tracking on · Last sent " + new Date(timestamp).toLocaleTimeString()
            : "Your latest location was shared with MORAINE.",
        );
        void refresh();
      } catch (error) {
        if (task.signal.aborted) return;
        if (
          typeof error === "object" &&
          error &&
          "code" in error &&
          typeof error.code === "number"
        ) {
          if (error.code === 1) setTracking(false);
          notify(denied + (repeating && error.code !== 1 ? " Retrying shortly." : ""));
        } else
          notify("Location upload failed." + (repeating ? " Retrying shortly." : " Try again."));
      } finally {
        if (request.current === task) {
          request.current = null;
          setBusy(false);
        }
      }
    },
    [trekkerId, refresh],
  );

  useEffect(() => {
    function visibility() {
      if (document.hidden) {
        if (request.current || tracking) notify("Sharing paused while this tab is hidden.");
        cancel();
        setBusy(false);
      } else if (tracking) void share(true);
    }
    const first = tracking ? setTimeout(() => void share(true), 0) : undefined;
    const timer = tracking ? setInterval(() => void share(true), 30000) : undefined;
    document.addEventListener("visibilitychange", visibility);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      cancel();
    };
  }, [cancel, tracking, share]);

  return {
    tracking,
    busy,
    status,
    stop,
    once: () => void share(false),
    start: () => setTracking(true),
  };
}
