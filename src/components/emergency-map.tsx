import SafetyMap from "./shared/safety-map";
import type { RoutePoint } from "@/lib/rescue-data";
export default function EmergencyMap({
  latitude,
  longitude,
  accuracyMeters,
  locations,
  sosTime,
  isStale,
  isDemo,
}: {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  locations?: RoutePoint[];
  sosTime?: string;
  isStale?: boolean;
  isDemo?: boolean;
}) {
  return (
    <SafetyMap
      route={locations}
      points={[
        {
          id: "snapshot",
          latitude,
          longitude,
          accuracyMeters,
          capturedAt: sosTime,
          label: isDemo ? "Demo case" : "Position at SOS",
          status: isStale ? "stale" : "active",
          detail: isStale ? "Historical position" : "Recent position",
        },
      ]}
    />
  );
}
