"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import dynamic from "next/dynamic";
import { terrainTile } from "@/lib/terrain";
import Supercluster from "supercluster";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  ScaleControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { LocateFixed, Expand, Minimize, Scan, Mountain, Map as MapIcon } from "lucide-react";
import { AtlasPanel, NepalLayer, useAtlas, khumbu } from "./nepal-map";
import { formatTime } from "./portal-ui";

const ReliefView = dynamic(() => import("./relief-view"), {
  ssr: false,
  loading: () => <div className="map-msg">Loading 3D…</div>,
});

type Position = { latitude: number; longitude: number };
export type SafetyMapPoint = Position & {
  id: string;
  label: string;
  detail?: string;
  capturedAt?: string;
  accuracyMeters?: number | null;
  status?: "normal" | "stale" | "active" | "acknowledged";
  href?: string;
};
type Props = {
  points: SafetyMapPoint[];
  route?: (Position & { capturedAt?: string })[];
  height?: string;
  explore?: "public" | "responder";
  selectedId?: string;
  onSelect?: (id: string) => void;
};
const credit = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';
const layers = [
  { url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", credit, zoom: 19 },
  {
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    credit:
      credit +
      ' · SRTM, Sonny · <a href="https://opentopomap.org/about">OpenTopoMap</a> <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA</a>',
    zoom: 17,
  },
];
function valid(p: Position) {
  return (
    Number.isFinite(p.latitude) &&
    Math.abs(p.latitude) <= 90 &&
    Number.isFinite(p.longitude) &&
    Math.abs(p.longitude) <= 180
  );
}
function coords(p: Position): [number, number] {
  return [p.latitude, p.longitude];
}
function fit(map: L.Map, points: Position[]) {
  if (!points.length) map.setView(khumbu, 12, { animate: false });
  if (points.length)
    map.fitBounds(points.map(coords), { maxZoom: 15, padding: [45, 45], animate: false });
}
function MapView({
  points,
  selectedId,
  onSelect,
  fitCount,
  expanded,
}: Props & { fitCount: number; expanded: boolean }) {
  const map = useMap();
  const [zoom, updateZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => updateZoom(map.getZoom()) });
  useEffect(() => {
    const touch = window.matchMedia("(pointer:coarse)");
    const update = () => {
      if (expanded || !touch.matches) map.dragging.enable();
      else map.dragging.disable();
    };
    update();
    touch.addEventListener("change", update);
    return () => touch.removeEventListener("change", update);
  }, [map, expanded]);
  const previous = useRef<{ fitCount: number; id?: string } | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(() =>
      map.invalidateSize({ pan: true, debounceMoveend: true }),
    );
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  useEffect(() => {
    const before = previous.current;
    const chosen = points.find((p) => p.id === selectedId);
    if (!before || before.fitCount !== fitCount) fit(map, points);
    else if (chosen && before.id !== chosen.id)
      map.setView(coords(chosen), Math.max(map.getZoom(), 15), { animate: false });
    previous.current = { fitCount, id: chosen?.id };
  }, [points, selectedId, map, fitCount]);

  const index = useMemo(
    () =>
      new Supercluster<{ point: SafetyMapPoint }>({ radius: 54, maxZoom: 16 }).load(
        points
          .filter((p) => p.id !== selectedId)
          .map((point) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [point.longitude, point.latitude] },
            properties: { point },
          })),
      ),
    [points, selectedId],
  );
  const clusters = index.getClusters([-180, -90, 180, 90], Math.floor(zoom));
  const selected = points.find((p) => p.id === selectedId);
  function pin(p: SafetyMapPoint) {
    const highlight = p.id === selectedId;
    const symbol =
      p.status === "stale"
        ? "◷"
        : p.status === "active"
          ? "!"
          : p.status === "acknowledged"
            ? "✓"
            : "•";
    const label = p.label + " · " + (p.detail || "Last position");
    const icon = L.divIcon({
      className: "pin " + (p.status || "normal") + (highlight ? " selected" : ""),
      html: symbol,
      iconSize: [34, 34],
      popupAnchor: [0, -18],
    });
    return (
      <Marker
        key={p.id}
        position={coords(p)}
        title={label}
        alt={label}
        icon={icon}
        zIndexOffset={highlight ? 1000 : 0}
        eventHandlers={{
          click: () => onSelect?.(p.id),
          add: (e) => e.target.getElement()?.setAttribute("aria-label", label),
        }}
      >
        <Popup>
          <strong>{p.label}</strong>
          <br />
          {p.detail}
          <br />
          {formatTime(p.capturedAt)}
          <br />
          {p.accuracyMeters != null && "±" + Math.round(p.accuracyMeters) + " m "}
          {p.href && <a href={p.href}>Open details</a>}
        </Popup>
      </Marker>
    );
  }
  return (
    <>
      {(selected ? [selected] : points.length <= 10 ? points : []).map((p) =>
        p.accuracyMeters != null && p.accuracyMeters > 0 ? (
          <Circle
            key={p.id}
            center={coords(p)}
            radius={p.accuracyMeters}
            interactive={false}
            pathOptions={{ color: "#0a7084", weight: 2, dashArray: "4 4", fillOpacity: 0.11 }}
          />
        ) : null,
      )}
      {clusters.map(({ properties, geometry }) => {
        if ("point" in properties) return pin(properties.point);
        const { cluster_id, point_count } = properties;
        const [lon, lat] = geometry.coordinates;
        return (
          <Marker
            key={"group" + cluster_id}
            position={[lat, lon]}
            title={point_count + " locations. Zoom in"}
            icon={L.divIcon({
              className: "pin cluster",
              html: String(point_count),
              iconSize: [42, 42],
            })}
            eventHandlers={{
              click: () => map.setView([lat, lon], index.getClusterExpansionZoom(cluster_id)),
              add: (e) =>
                e.target
                  .getElement()
                  ?.setAttribute("aria-label", point_count + " locations. Zoom in"),
            }}
          />
        );
      })}
      {selected && pin(selected)}
    </>
  );
}

export default function SafetyMap({
  points,
  route = [],
  height = "24rem",
  selectedId,
  onSelect,
  explore,
}: Props) {
  const standalone = explore === "public";
  const atlas = useAtlas(!!explore, standalone, selectedId);
  const safe = useMemo(() => points.filter(valid), [points]);
  const [topo, setTopo] = useState(!!explore);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fitCount, refit] = useState(0);
  const [expanded, expand] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const available = safe.length > 0 || !!explore;
  const [relief, showRelief] = useState(false);
  const selected = selectedId ? safe.find((p) => p.id === selectedId) : safe[0];
  const feature = explore ? atlas.current : null;
  const center = feature
    ? {
        id: "place-" + feature[3] + "-" + feature[4],
        latitude: feature[3],
        longitude: feature[4],
        label: feature[0],
      }
    : selected;
  const inNepal = center && terrainTile(center.latitude, center.longitude);
  const model = !!inNepal && relief;
  const fullscreen = expanded && available;
  const layer = layers[Number(topo)];
  useEffect(() => {
    if (!fullscreen) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") expand(false);
    };
    document.addEventListener("keydown", escape);
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", escape);
      document.body.style.overflow = old;
    };
  }, [fullscreen]);
  useEffect(() => {
    const wrapper = frame.current;
    if (!wrapper) return;
    const contain = (event: WheelEvent) => {
      if (event.target instanceof Element && !event.target.closest(".map-index"))
        event.preventDefault();
    };
    wrapper.addEventListener("wheel", contain, { passive: false });
    return () => wrapper.removeEventListener("wheel", contain);
  }, [available]);
  const tracks: [number, number][][] = [];
  route.forEach((p, i) => {
    if (!valid(p)) return;
    const prev = route[i - 1];
    if (
      !prev ||
      !valid(prev) ||
      !p.capturedAt ||
      !prev.capturedAt ||
      Math.abs(Date.parse(p.capturedAt) - Date.parse(prev.capturedAt)) > 300000
    )
      tracks.push([]);
    tracks.at(-1)?.push(coords(p));
  });
  if (!available)
    return (
      <div className="map-unavailable">
        <strong>No shared position</strong>
        <p>A valid GPS fix is needed to place a marker.</p>
      </div>
    );
  const content = (
    <div
      ref={frame}
      role="region"
      aria-label="Location map. Scroll to zoom. On touch screens, use fullscreen to pan."
      className={expanded ? "geo expanded" : "geo"}
      style={{ height: expanded ? "100dvh" : height }}
    >
      <div className="map-controls">
        {inNepal && (
          <button
            type="button"
            className="dimension"
            title={model ? "Return to 2D" : "Explore 3D terrain"}
            aria-label={model ? "Return to 2D" : "Explore 3D terrain"}
            onClick={() => showRelief(!model)}
          >
            {model ? "2D" : "3D"}
          </button>
        )}
        {model && feature && selected && (
          <button
            title="Return to trekker"
            aria-label="Return to trekker"
            onClick={() => atlas.choose(null)}
          >
            <LocateFixed />
          </button>
        )}
        {!model && (
          <>
            <button
              aria-label={topo ? "Street" : "Terrain"}
              aria-pressed={topo}
              onClick={() => {
                setFailed(false);
                setLoading(true);
                setTopo(!topo);
              }}
            >
              {topo ? <MapIcon /> : <Mountain />}
              <span>{topo ? "Street" : "Terrain"}</span>
            </button>
            <button
              title={standalone ? "Return to Everest" : "Fit all positions"}
              aria-label={standalone ? "Return to Everest" : "Fit all positions"}
              onClick={() => {
                atlas.choose(null);
                refit((i) => i + 1);
              }}
            >
              <Scan />
            </button>
          </>
        )}
        <button
          title="Fullscreen"
          aria-label={expanded ? "Exit fullscreen" : "Fullscreen map"}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Minimize /> : <Expand />}
        </button>
      </div>
      {model && center && (
        <ReliefView
          key={
            center.id +
            ":" +
            Math.round(center.latitude * 100) +
            ":" +
            Math.round(center.longitude * 100)
          }
          center={center}
          points={safe}
          reference={!!feature}
          tracks={tracks}
          trails={atlas.trails ? atlas.paths : []}
          onSelect={(id) => {
            atlas.choose(null);
            onSelect?.(id);
          }}
          exit={() => showRelief(false)}
        />
      )}
      <div
        className="h-full w-full"
        inert={model}
        style={{ visibility: model ? "hidden" : undefined }}
      >
        <MapContainer
          center={safe.length ? coords(safe[0]) : khumbu}
          zoom={safe.length ? 14 : 12}
          minZoom={standalone ? 6 : 1}
          maxBounds={
            standalone
              ? [
                  [24.5, 77],
                  [32.5, 91],
                ]
              : undefined
          }
          preferCanvas
          maxZoom={19}
          className="h-full w-full"
          scrollWheelZoom
          wheelPxPerZoomLevel={95}
          attributionControl
        >
          <TileLayer
            key={layer.url}
            url={layer.url}
            attribution={layer.credit}
            maxNativeZoom={layer.zoom}
            maxZoom={19}
            eventHandlers={{
              loading: () => {
                setLoading(true);
                setFailed(false);
              },
              tileerror: () => setFailed(true),
              load: () => setLoading(false),
            }}
          />
          <ScaleControl imperial={false} maxWidth={80} />
          <MapView
            points={safe}
            selectedId={selectedId}
            onSelect={(id) => {
              atlas.choose(null);
              onSelect?.(id);
            }}
            fitCount={fitCount}
            expanded={expanded}
          />
          {explore && (
            <NepalLayer
              atlas={atlas}
              standalone={standalone}
              expanded={expanded}
              occupied={safe.map(coords)}
            />
          )}
          {tracks.some((line) => line.length > 1) && (
            <Polyline
              positions={tracks.filter((line) => line.length > 1)}
              pathOptions={{ color: "#086459", weight: 4 }}
            />
          )}
        </MapContainer>
      </div>
      {!model && (failed || loading) && (
        <div className="map-msg" role="status">
          {failed ? "Map tiles unavailable. Try switching layers." : "Loading map…"}
        </div>
      )}
      {!model && safe.length > 0 && (failed || expanded) && (
        <details className="map-index">
          <summary>Locations ({safe.length})</summary>
          {safe.map((p) => (
            <div key={p.id}>
              {p.label} · {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)} ·{" "}
              {formatTime(p.capturedAt)}
            </div>
          ))}
        </details>
      )}
    </div>
  );
  if (!explore) return content;
  return (
    <div className={standalone ? "atlas-shell" : "atlas-inline"}>
      <AtlasPanel atlas={atlas} standalone={standalone} />
      {content}
    </div>
  );
}
