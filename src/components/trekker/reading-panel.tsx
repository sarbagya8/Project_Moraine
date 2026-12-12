import { useState, useRef, useEffect } from "react";
import dynamic from "next/dynamic";
import type { TrekkerOverview } from "@/lib/portal-api";

import { formatTime, StatusBadge } from "../shared/portal-ui";

const SensorCharts = dynamic(() => import("../sensor-charts").then((m) => m.SensorCharts), {
  ssr: false,
});
function measure(v: number | null | undefined, unit: string) {
  return v == null ? "Unavailable" : v + unit;
}

export function ReadingPanel({ data, old }: { data: TrekkerOverview; old: boolean }) {
  const r = data.latestReading;

  const valid = r?.sensorState === "valid";
  const lastValid = [...data.readingHistory]
    .reverse()
    .find((sample) => sample.sensorState === "valid");
  const values = [
    ["Pulse", measure(valid ? r.heartRate : null, " bpm")],
    ["SpO₂", measure(valid ? r.spo2 : null, "%")],
    ["Altitude", measure(r?.altitude, " m")],
    ["Ambient", measure(r?.temperature, " °C")],
    ["Pressure", measure(r?.pressure, " hPa")],
    ["Distance", measure(r?.distance, " m")],
    ["Average speed", measure(r?.averageSpeed, " m/s")],
    [
      "Device flags",
      r?.fallDetected == null
        ? "Unavailable"
        : (r.fallDetected ? "Fall flag" : "No fall flag") +
          (r.amsStatus ? " · AMS " + r.amsStatus : ""),
    ],
  ];
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Wearable · Last saved</p>
          <h2>Sensor readings</h2>
        </div>
        <StatusBadge
          value={!r ? "Unavailable" : old ? "Historical" : "Recent"}
          tone={old ? "amber" : "green"}
        />
      </div>
      <p className="muted">
        {r
          ? formatTime(r.capturedAt) +
            " · " +
            (r.sensorState || "Signal unknown").replaceAll("_", " ")
          : "Connect the wearable to start collecting readings."}
      </p>
      <div className="instruments">
        {values.map(([name, value]) => (
          <div key={name}>
            {name}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {!valid && lastValid && (
        <p>
          Last valid sample · {formatTime(lastValid.capturedAt)} ·{" "}
          {measure(lastValid.heartRate, " bpm")} · {measure(lastValid.spo2, "%")}
        </p>
      )}
      <small>Prototype readings and flags are not a diagnosis.</small>
    </section>
  );
}

export function History({ data }: { data: TrekkerOverview }) {
  const panel = useRef<HTMLElement>(null);
  const [visible, show] = useState(false);
  useEffect(() => {
    if (!panel.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          show(true);
          observer.disconnect();
        }
      },
      { rootMargin: "450px" },
    );
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);
  return (
    <section ref={panel} className="panel">
      <div className="section-heading">
        <h2>Reading history</h2>
        <small>Saved wearable samples</small>
      </div>
      {!data.readingHistory.length ? (
        <p>No sensor history available.</p>
      ) : visible ? (
        <SensorCharts readings={data.readingHistory} />
      ) : (
        <p>Reading charts below</p>
      )}
      <details>
        <summary>Sample times and validity</summary>
        {data.readingHistory.map((r, i) => (
          <div key={i} className="list-row">
            <span>
              {formatTime(r.capturedAt)} · {(r.sensorState || "Unknown").replaceAll("_", " ")}
            </span>
            <strong>
              {measure(r.heartRate, " bpm")} · {measure(r.spo2, "%")}
            </strong>
          </div>
        ))}
      </details>
    </section>
  );
}
