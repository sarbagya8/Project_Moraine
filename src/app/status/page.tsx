"use client";
import { useState, useEffect } from "react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { portalRequest } from "@/lib/portal-api";
export default function Status() {
  const [state, set] = useState("Checking link…");
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const token = location.hash.slice(1);
    async function check() {
      try {
        const result = await portalRequest<{
          createdAt: string;
          status: string;
          expiresAt: string;
        }>("/api/passport", { method: "POST", body: JSON.stringify({ action: "read", token }) });
        if (!active) return;
        set(
          "SOS recorded " +
            new Date(result.createdAt).toLocaleString() +
            " · " +
            result.status.replaceAll("_", " "),
        );
        timer = setTimeout(
          check,
          Math.min(30000, Math.max(1000, Date.parse(result.expiresAt) - Date.now())),
        );
      } catch {
        if (active) set("Status unavailable. The link may be expired or revoked.");
      }
    }
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <main className="login-page">
      <section className="login-card">
        <BrandLogo />
        <h1>Shared case status</h1>
        <p role="status">{state}</p>
        <p>This status does not confirm dispatch.</p>
      </section>
    </main>
  );
}
