"use client";
import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { portalRequest } from "@/lib/portal-api";
export function PassportShare({ id }: { id: string }) {
  const [url, set] = useState("");
  const [pending, busy] = useState(false);
  const [message, say] = useState("");
  async function act(action: "grant" | "revoke") {
    busy(true);
    try {
      const result = await portalRequest<{ token?: string; expiresAt?: string }>("/api/passport", {
        method: "POST",
        body: JSON.stringify({ action, id }),
      });
      set(result.token ? location.origin + "/status#" + result.token : "");
      say(
        result.expiresAt
          ? "Expires " + new Date(result.expiresAt).toLocaleString()
          : "Sharing revoked.",
      );
    } catch {
      say("Could not update sharing. Check your connection and try again.");
    } finally {
      busy(false);
    }
  }
  return (
    <details className="panel">
      <summary>Share a temporary case update</summary>
      <p>
        Anyone with the link can see only the SOS time and case status for one hour. Creating a link
        replaces the previous one.
      </p>
      <div className="button-row">
        <button disabled={pending} className="primary-button" onClick={() => act("grant")}>
          Create status link
        </button>
        <button className="secondary-button" disabled={pending} onClick={() => act("revoke")}>
          Revoke link
        </button>
      </div>
      <p role="status">{message}</p>
      {url && (
        <>
          <QRCodeSVG value={url} title="Temporary case status" />
          <input aria-label="Status link" readOnly value={url} onFocus={(e) => e.target.select()} />
        </>
      )}
    </details>
  );
}
