import { elevationTile } from "./elevation";
import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import { Marker, Polyline, useMap, useMapEvents } from "react-leaflet";
import { ArrowUpRight, Check, Copy, Mountain, Route, Search, X } from "lucide-react";
import {
  decodeTrail,
  distanceKm,
  terrainHeight,
  terrainTile,
  type Place,
  type Trail,
} from "@/lib/terrain";
import "./nepal-map.css";

const ranges = [
  ["Everest", "Mount Everest"],
  ["Annapurna", "Annapurna I"],
  ["Langtang", "Langtang Lirung"],
  ["Manaslu", "Manaslu"],
  ["Dhaulagiri", "Dhaulagiri"],
  ["Kanchenjunga", "Kangchenjunga"],
];
const initial: Place[] = [];
export const khumbu: L.LatLngTuple = [27.988061, 86.92521];
function numbers(value: number) {
  return value.toLocaleString("en-US");
}
function position(p: Place): L.LatLngTuple {
  return [p[3], p[4]];
}
function coordinates(p: Place) {
  return p[3].toFixed(5) + ", " + p[4].toFixed(5);
}
function matches(place: Place, query: string) {
  const aliases: Record<string, string> = {
    "Mount Everest": "sagarmatha chomolungma qomolangma",
    "Everest Base Camp": "ebc",
    "Annapurna Base Camp": "abc",
    Kangchenjunga: "kanchenjunga",
    Machapuchare: "machhapuchhre machhapuchhare fishtail",
  };
  return [place[0], place[1], aliases[place[0]] || ""].some((t) => t.toLowerCase().includes(query));
}

export function useAtlas(enabled: boolean, start: boolean, selection?: string) {
  const [places, setPlaces] = useState<Place[]>(initial);
  const [paths, setPaths] = useState<Trail[]>([]);
  const [landmarksFailed, fail] = useState(false);
  const [pathsFailed, trailError] = useState(false);
  const [trails, showTrails] = useState(true);
  const [picked, pick] = useState<{ place: Place; selection?: string } | null>(null);
  const focus = picked && picked.selection === selection ? picked.place : null;
  if (picked && picked.selection !== selection) pick(null);
  function choose(place: Place | null) {
    pick(place ? { place, selection } : null);
  }
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    async function load(name: string) {
      const r = await fetch("/" + name + ".json", { signal: controller.signal });
      if (!r.ok) throw new Error();
      return r.json();
    }
    load("nepal")
      .then(setPlaces)
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    load("trails")
      .then(setPaths)
      .catch(() => {
        if (!controller.signal.aborted) trailError(true);
      });
    return () => controller.abort();
  }, [enabled]);
  const current = focus || (start ? places.find((p) => p[0] === "Mount Everest") : null);
  return {
    places,
    paths,
    landmarksFailed,
    pathsFailed,
    current,
    focus,
    choose,
    trails,
    showTrails,
  };
}
type Atlas = ReturnType<typeof useAtlas>;

function SearchPlaces({ atlas }: { atlas: Atlas }) {
  const [input, update] = useState("");
  const query = input.trim().toLowerCase();
  const items = query
    ? atlas.places
        .filter((p) => matches(p, query))
        .sort((a, b) => Number(b[0].toLowerCase() === query) - Number(a[0].toLowerCase() === query))
        .slice(0, 7)
    : [];
  function select(p: Place) {
    atlas.choose(p.slice() as Place);
    update("");
  }
  return (
    <div className="place-controls">
      <div
        className="place-search"
        onKeyDown={(e) => {
          if (e.key === "Escape") update("");
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) update("");
        }}
      >
        <Search size={18} />
        <input
          type="search"
          placeholder="Peak, pass or village"
          aria-label="Search Nepal"
          autoComplete="off"
          value={input}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && items.length) select(items[0]);
          }}
        />
        {query && (
          <div className="place-options">
            {items.map((p) => (
              <button key={coordinates(p) + p[0]} type="button" onClick={() => select(p)}>
                <span>
                  {p[0]}
                  {p[1] && <small>{p[1]}</small>}
                </span>
                <small>
                  {p[2]}
                  {p[5] ? " · " + numbers(p[5]) + " m" : ""}
                </small>
              </button>
            ))}
            {!items.length && (
              <p role="status">
                {atlas.landmarksFailed
                  ? "Search unavailable"
                  : atlas.places.length
                    ? "No matching place"
                    : "Loading places…"}
              </p>
            )}
          </div>
        )}
      </div>
      <div className="range-picks" aria-label="Mountain regions">
        {ranges.map(([label, name]) => {
          const target = atlas.places.find((p) => p[0] === name);
          return (
            <button
              key={name}
              disabled={!target}
              aria-pressed={atlas.current?.[0] === name}
              onClick={() => target && select(target)}
            >
              {label}
            </button>
          );
        })}
      </div>
      {atlas.landmarksFailed && (
        <p role="status">Place names unavailable. Tap the map for elevation.</p>
      )}
    </div>
  );
}

type Sample = {
  height: number;
  source: string;
  profile: number[];
  span: number;
  vertical: boolean;
};
async function sample(lat: number, lon: number, signal: AbortSignal): Promise<Sample> {
  const tile = terrainTile(lat, lon);
  if (!tile) throw new Error();
  const { source, ctx } = await elevationTile(tile.x, tile.y, signal);
  const across = Math.min(30, tile.col, 255 - tile.col);
  const along = Math.min(30, tile.row, 255 - tile.row);
  const vertical = along > across;
  const span = Math.max(across, along);
  const row = vertical
    ? ctx.getImageData(tile.col, tile.row - span, 1, 2 * span + 1).data
    : ctx.getImageData(tile.col - span, tile.row, 2 * span + 1, 1).data;
  const profile = [];
  for (let i = 0; i < row.length; i += 4) {
    const h = terrainHeight(row[i], row[i + 1], row[i + 2]);
    if (h == null || row[i + 3] !== 255) throw new Error();
    profile.push(h);
  }
  return {
    height: profile[span],
    source,
    profile,
    vertical,
    span: Math.round((2 * span * 40075017 * Math.cos((lat * Math.PI) / 180)) / 1048576),
  };
}

function Ground({ place, chart }: { place: Place; chart: boolean }) {
  const [data, setData] = useState<Sample | null | undefined>();
  const [, , , lat, lon] = place;
  useEffect(() => {
    const cancel = new AbortController();
    sample(lat, lon, cancel.signal)
      .then(setData)
      .catch(() => {
        if (!cancel.signal.aborted) setData(null);
      });
    return () => cancel.abort();
  }, [lat, lon]);
  if (!data)
    return (
      <div className="height-pair">
        <span>Terrain estimate</span>
        <b>{data === null ? "Unavailable" : "Measuring…"}</b>
      </div>
    );
  const { profile } = data;
  const low = Math.min(...profile);
  const scale = Math.max(100, Math.max(...profile) - low);
  const points = profile.map((h, i) => [
    (i / Math.max(1, profile.length - 1)) * 280,
    60 - (51 * (h - low)) / scale,
  ]);
  return (
    <>
      <div className="height-pair">
        <span>{data.source} estimate</span>
        <b>≈ {numbers(data.height)} m</b>
      </div>
      {chart && profile.length > 10 && (
        <figure className="terrain-cut">
          <svg viewBox="0 0 280 68" aria-hidden="true">
            <path d={"M0 68L" + points.join(" ") + "L280 68Z"} fill="#dfede6" />
            <polyline points={points.join(" ")} fill="none" stroke="#0e6558" strokeWidth="2" />
            <path d="M140 0V68" stroke="#173b30" strokeDasharray="2 3" />
            <circle
              cx={140}
              cy={points[(points.length - 1) / 2][1]}
              r={4}
              stroke="white"
              strokeWidth="1.5"
              fill="#e65e2a"
            />
          </svg>
          <figcaption>
            {data.vertical ? "N" : "W"} <span>{numbers(data.span)} m across the terrain</span>{" "}
            {data.vertical ? "S" : "E"}
          </figcaption>
        </figure>
      )}
    </>
  );
}

function Readout({ place, chart }: { place: Place; chart: boolean }) {
  const [copied, copy] = useState(false);
  return (
    <div className="place-info">
      <span className="place-type">
        <Mountain size={15} />
        {place[2]}
      </span>
      <h2>{place[0]}</h2>
      {place[1] && <p className="local-name">{place[1]}</p>}
      <button
        className="copy-location"
        title="Copy coordinates"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(coordinates(place));
            copy(true);
            setTimeout(() => copy(false), 1600);
          } catch {
            window.prompt("Coordinates", coordinates(place));
          }
        }}
      >
        {coordinates(place)} {copied ? <Check size={15} /> : <Copy size={14} />}
      </button>
      <div className="height-list">
        {place[5] != null && (
          <div className="height-pair">
            <span>Mapped elevation</span>
            <b>{numbers(place[5])} m</b>
          </div>
        )}
        <Ground place={place} chart={chart} />
      </div>
    </div>
  );
}

export function AtlasPanel({ atlas, standalone }: { atlas: Atlas; standalone: boolean }) {
  const { current, places, choose, showTrails, trails, pathsFailed } = atlas;
  const nearby = useMemo(
    () =>
      current && standalone
        ? places
            .map((p) => ({ p, d: distanceKm(current[3], current[4], p) }))
            .filter(({ d }) => d > 0.05 && d < 25)
            .sort((a, b) => a.d - b.d)
            .slice(0, 4)
        : [],
    [current, places, standalone],
  );
  return (
    <>
      <div className="atlas-head">
        {standalone && <h1>Nepal Himalaya</h1>}
        <SearchPlaces atlas={atlas} />
      </div>
      <div className="atlas-details">
        <div className="atlas-tools">
          <button
            aria-pressed={trails && !pathsFailed}
            disabled={pathsFailed}
            onClick={() => showTrails(!trails)}
          >
            <Route size={17} />
            {pathsFailed ? "Trails unavailable" : "Hiking trails"}
          </button>
          <span>Tap map for height</span>
        </div>
        {standalone && current && <Readout key={coordinates(current)} place={current} chart />}
        {!!nearby.length && (
          <section className="nearby-places">
            <h3>
              Nearby <span>Straight line</span>
            </h3>
            {nearby.map(({ p, d }) => (
              <button key={coordinates(p) + p[0]} onClick={() => choose(p)}>
                <span>{p[0]}</span>
                <small>{d.toFixed(1)} km</small>
                <ArrowUpRight size={15} />
              </button>
            ))}
          </section>
        )}
        <p className="atlas-note">
          Use fullscreen to pan on a phone. Zoom in for trails. Terrain is estimated from a grid and
          can differ from summit heights. Trails may be incomplete. Confirm conditions locally.{" "}
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> ·{" "}
          <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">
            Terrain Tiles
          </a>
        </p>
      </div>
    </>
  );
}

export function NepalLayer({
  atlas,
  expanded,
  standalone,
  occupied,
}: {
  atlas: Atlas;
  expanded: boolean;
  standalone: boolean;
  occupied: L.LatLngTuple[];
}) {
  const { places, current, focus, choose, trails, paths } = atlas;
  const map = useMap();
  const [view, refresh] = useState(() => ({ bounds: map.getBounds(), zoom: map.getZoom() }));
  useMapEvents({
    moveend: () => refresh({ bounds: map.getBounds(), zoom: map.getZoom() }),
    click: ({ latlng }) => {
      if (terrainTile(latlng.lat, latlng.lng))
        choose(["Selected point", "", "Terrain", latlng.lat, latlng.lng, null]);
    },
  });
  useEffect(() => {
    if (focus && focus[2] !== "Terrain")
      map.setView(position(focus), focus[2] === "Peak" ? 12 : 14, { animate: false });
  }, [focus, map]);
  const lines = useMemo(() => {
    if (!trails || view.zoom < 10) return [];
    const box = view.bounds.pad(0.15);
    return paths
      .filter(
        ([w, s, e, n]) =>
          e >= box.getWest() && w <= box.getEast() && s <= box.getNorth() && n >= box.getSouth(),
      )
      .map((t) => decodeTrail(t[4]));
  }, [paths, trails, view]);
  const labels: Place[] = [];
  const size = map.getSize();
  const limit = Math.min(10, Math.max(2, Math.floor((size.x * size.y) / 79000)));
  const blocked = occupied.map((p) => map.latLngToContainerPoint(p));
  if (current) blocked.push(map.latLngToContainerPoint(position(current)));
  if (view.zoom >= 8)
    for (const p of places) {
      if (
        !view.bounds.contains(position(p)) ||
        (view.zoom < 11 && (p[2] !== "Peak" || (p[5] || 0) < 6000))
      )
        continue;
      const pt = map.latLngToContainerPoint(position(p));
      if (pt.x < 68 || pt.x > size.x - 68 || pt.y < 108 || pt.y > size.y - 52) continue;
      if (blocked.some((b) => Math.abs(b.x - pt.x) < 168 && Math.abs(b.y - pt.y) < 102)) continue;
      blocked.push(pt);
      labels.push(p);
      if (labels.length >= limit) break;
    }
  function label(p: Place, selected: boolean) {
    const content = document.createElement("span");
    content.textContent = p[0];
    const height = document.createElement("small");
    height.textContent = p[5] ? numbers(p[5]) + " m" : p[2];
    content.appendChild(height);
    const icon = L.divIcon({
      html: content,
      className: "atlas-label" + (selected ? " chosen" : ""),
      iconSize: [0, 0],
    });
    const text = p[0] + " · " + height.textContent;
    return (
      <Marker
        key={coordinates(p) + p[0]}
        title={text}
        alt={text}
        icon={icon}
        position={position(p)}
        zIndexOffset={selected ? -1000 : -2000}
        eventHandlers={{
          click: () => choose([...p]),
          add: (e) => e.target.getElement()?.setAttribute("aria-label", text),
        }}
      />
    );
  }
  return (
    <>
      {!!lines.length && (
        <Polyline
          positions={lines}
          interactive={false}
          pathOptions={{ color: "#a53c21", weight: 2.8, dashArray: "6 5", opacity: 0.92 }}
        />
      )}
      {labels.map((p) => label(p, false))}
      {current && label(current, true)}
      {(expanded || !standalone) && current && (
        <div
          className="atlas-overlay"
          ref={(node) => {
            if (node) L.DomEvent.disableClickPropagation(node);
          }}
        >
          <Readout key={coordinates(current)} place={current} chart={false} />
          {!standalone && (
            <button aria-label="Close elevation" onClick={() => choose(null)}>
              <X size={16} />
            </button>
          )}
        </div>
      )}
    </>
  );
}
