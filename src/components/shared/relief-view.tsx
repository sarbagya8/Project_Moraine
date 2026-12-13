import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, RotateCcw, RotateCw, Minus, Plus, Navigation2 } from "lucide-react";
import type { SafetyMapPoint } from "./safety-map";
import type { Trail } from "@/lib/terrain";
import { terrainPatch } from "./elevation";
import { makeScene, type CameraAction } from "./mountain-scene";
import { formatTime } from "./portal-ui";
import "./relief.css";

type Props = {
  center: SafetyMapPoint;
  points: SafetyMapPoint[];
  reference: boolean;
  tracks: [number, number][][];
  trails: Trail[];
  onSelect?: (id: string) => void;
  exit: () => void;
};
const controls = [
  ["in", "Zoom in", Plus],
  ["out", "Zoom out", Minus],
  ["left", "Rotate left", RotateCcw],
  ["right", "Rotate right", RotateCw],
  ["up", "Look down", ArrowDown],
  ["tilt", "Tilt up", ArrowUp],
] as const;

export default function ReliefView({
  center,
  points,
  reference,
  tracks,
  trails,
  onSelect,
  exit,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof makeScene> | null>(null);
  const [error, fail] = useState("");
  const [ready, setReady] = useState("");
  const { latitude, longitude } = center;
  const [origin] = useState({ latitude, longitude });
  const [retry, reload] = useState(0);
  const visible = useMemo(
    () => [center, ...points.filter((p) => p.id !== center.id)],
    [center, points],
  );
  useEffect(() => {
    const controller = new AbortController();
    const lost = () => {
      if (!controller.signal.aborted)
        fail("This browser couldn’t draw the terrain. Try reopening the map.");
    };
    terrainPatch(origin.latitude, origin.longitude, controller.signal)
      .then((patch) => {
        if (controller.signal.aborted || !host.current || !labels.current) return;
        try {
          scene.current = makeScene(host.current, labels.current, patch, lost);
          setReady(patch.source + " · " + ((patch.frame.scale * 240) / 1000).toFixed(1) + " km");
        } catch {
          lost();
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail("Couldn’t load elevation data. Check your connection and try again.");
      });
    return () => {
      controller.abort();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [origin, retry]);
  useEffect(() => {
    if (ready && !error) scene.current?.plot(visible, trails, tracks);
  }, [ready, error, visible, trails, tracks]);
  function turn(kind: CameraAction) {
    scene.current?.action(kind);
  }
  return (
    <section className="relief" aria-label="3D terrain">
      <div
        className="relief-canvas"
        ref={host}
        role="application"
        tabIndex={0}
        aria-label="Drag to orbit. Scroll or pinch to zoom. Arrow keys rotate and tilt. Press Home to reset."
        onKeyDown={(e) => {
          const key: Record<string, CameraAction> = {
            ArrowUp: "up",
            ArrowDown: "tilt",
            ArrowLeft: "left",
            ArrowRight: "right",
            Home: "reset",
            "+": "in",
            "=": "in",
            "-": "out",
          };
          if (key[e.key]) {
            e.preventDefault();
            turn(key[e.key]);
          }
        }}
      />
      <div className="terrain-sample" hidden />
      <div className="relief-markers" ref={labels}>
        {visible.map((point, i) => (
          <button
            key={point.id}
            hidden={!!error || !ready}
            aria-label={point.label}
            className={"relief-pin " + (point.status || "normal") + (i === 0 ? " primary" : "")}
            onClick={() => (i === 0 ? turn("reset") : onSelect?.(point.id))}
          >
            <span>{point.label}</span>
          </button>
        ))}
      </div>
      {error ? (
        <div className="relief-status" role="alert">
          <b>3D terrain unavailable</b>
          <span>{error}</span>
          <div>
            <button
              onClick={() => {
                fail("");
                setReady("");
                reload((i) => i + 1);
              }}
            >
              Try again
            </button>
            <button onClick={exit}>Return to 2D</button>
          </div>
        </div>
      ) : !ready ? (
        <div className="relief-status" role="status">
          Building terrain…
        </div>
      ) : (
        <>
          <button
            className="relief-compass"
            aria-label="Reset camera"
            title="Reset camera"
            onClick={() => turn("reset")}
          >
            <b>N</b>
            <Navigation2 className="north-pointer" size={20} />
          </button>
          <div className="camera-controls">
            {controls.map(([action, title, Icon]) => (
              <button key={action} aria-label={title} title={title} onClick={() => turn(action)}>
                <Icon size={17} />
              </button>
            ))}
          </div>
          <div className="relief-details">
            <b>
              {reference
                ? "Map reference"
                : center.status === "stale"
                  ? "Historical GPS"
                  : "Last GPS fix"}
            </b>
            {!reference && <span> · {formatTime(center.capturedAt)}</span>}
            <div>
              {latitude.toFixed(5)}, {longitude.toFixed(5)}
              {!reference &&
                (center.accuracyMeters != null
                  ? " · ±" + Math.ceil(center.accuracyMeters) + " m"
                  : " · Accuracy unknown")}
            </div>
            <a
              href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
              target="_blank"
              rel="noreferrer"
            >
              {ready}
            </a>
            {trails.length > 0 && (
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                {" "}
                · © OSM
              </a>
            )}
          </div>
          <div className="relief-hint">Drag to orbit · Tap for terrain height</div>
        </>
      )}
    </section>
  );
}
