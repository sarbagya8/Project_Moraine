"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SensorReading } from "@/lib/rescue-data";

type SensorChartsProps = {
  readings: Pick<SensorReading, "capturedAt" | "heartRate" | "spo2" | "altitude">[];
};

const charts = [
  { key: "heartRate", label: "Heart rate", unit: " bpm", color: "#1a3b2b" },
  { key: "spo2", label: "SpO₂", unit: "%", color: "#527a61" },
  { key: "altitude", label: "Altitude", unit: " m", color: "#9a650d" },
] as const;

export function SensorCharts({ readings }: SensorChartsProps) {
  if (readings.length === 0) {
    return (
      <div className="sensor-empty rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-600">
        No sensor history available.
      </div>
    );
  }

  const sorted = [...readings]
    .sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt))
    .map((reading) => ({
      ...reading,
      time: new Date(reading.capturedAt).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    }));

  const data = sorted.flatMap((r, i) =>
    i > 0 && Date.parse(r.capturedAt) - Date.parse(sorted[i - 1].capturedAt) > 300000
      ? [{ ...r, time: "Gap", heartRate: null, spo2: null, altitude: null }, r]
      : [r],
  );
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {charts.map(({ key, label, unit, color }) => (
        <section
          key={key}
          className="sensor-chart rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <h3 className="font-bold text-slate-900">{label}</h3>
          {data.some((row) => row[key] != null) ? (
            <div className="mt-2 h-44" aria-label={`${label} trend chart`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="time" fontSize={10} minTickGap={20} />
                  <YAxis width={38} fontSize={10} domain={["auto", "auto"]} />
                  <Tooltip
                    formatter={(value) => [`${value}${unit}`, label]}
                    labelFormatter={(value) => `Time: ${value}`}
                  />
                  <Line
                    type="linear"
                    connectNulls={false}
                    isAnimationActive={false}
                    dataKey={key}
                    stroke={color}
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p>Unavailable</p>
          )}
        </section>
      ))}
    </div>
  );
}
