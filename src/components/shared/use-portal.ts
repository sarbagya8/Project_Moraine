"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { portalRequest, PortalApiError } from "@/lib/portal-api";

export function usePortal<T>(path: string, interval: number, login: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const request = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    request.current?.abort();
    const current = new AbortController();
    request.current = current;
    try {
      const next = await portalRequest<T>(path, {
        signal: AbortSignal.any([current.signal, AbortSignal.timeout(18000)]),
      });
      if (current.signal.aborted) return;
      setData(next);
      setError("");
    } catch (e) {
      if (current.signal.aborted) return;
      if (e instanceof PortalApiError && [401, 403].includes(e.status)) {
        setData(null);
        window.location.replace(login);
        return;
      }
      setError(e instanceof Error ? e.message : "Refresh failed.");
    } finally {
      if (request.current === current) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [path, login]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !request.current) void load();
    };
    const immediate = setTimeout(refresh, 0);
    const timer = setInterval(refresh, interval);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(immediate);
      clearInterval(timer);
      request.current?.abort();
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, interval]);
  return { data, setData, loading, load, error };
}
