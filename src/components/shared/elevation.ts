import { decode } from "fast-png";
import {
  backupStep,
  backupZoom,
  gridPixel,
  side,
  terrainFrame,
  terrainHeight,
} from "@/lib/terrain";

async function loadTile(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Elevation tile unavailable");
  // These are packed measurements. Canvas colour conversion and privacy noise can
  // change even a valid tile by hundreds of metres or invalidate its alpha channel.
  const bytes = await response.arrayBuffer();
  const header = new DataView(bytes);
  if (bytes.byteLength > 524288 || header.getUint32(16) !== 256 || header.getUint32(20) !== 256)
    throw new Error("Invalid terrain dimensions");
  const { data, channels, depth } = decode(bytes, { checkCrc: true });
  if (depth !== 8 || (channels !== 3 && channels !== 4))
    throw new Error("Invalid terrain encoding");
  const heights = new Float32Array(256 * 256);
  for (let i = 0, p = 0; i < heights.length; i++, p += channels) {
    heights[i] =
      channels === 4 && data[p + 3] !== 255
        ? NaN
        : (terrainHeight(data[p], data[p + 1], data[p + 2]) ?? NaN);
  }
  return { heights, srtm: response.headers.get("X-Elevation-Source") === "SRTM" };
}

// Share in-flight requests between the 2D readout and 3D view. Each request has
// its own deadline so unmounting one consumer cannot cancel the other's data.
const recent = new Map<string, ReturnType<typeof loadTile>>();
function tile(url: string) {
  const existing = recent.get(url);
  if (existing) return existing;
  const task = loadTile(url).catch((error) => {
    if (recent.get(url) === task) recent.delete(url);
    throw error;
  });
  if (recent.size >= 16) recent.delete(recent.keys().next().value!);
  recent.set(url, task);
  return task;
}

// Ignore isolated no-data pixels when interpolating the coarser grid.
function blend(a: number, b: number, t: number) {
  if (!Number.isFinite(a)) return b;
  if (!Number.isFinite(b)) return a;
  return a + (b - a) * t;
}

export async function elevationGrid(
  west: number,
  north: number,
  width: number,
  height: number,
  signal: AbortSignal,
) {
  async function read(step: number) {
    signal.throwIfAborted();
    const left = gridPixel(west, step),
      top = gridPixel(north, step);
    const x0 = Math.floor(left / 256),
      y0 = Math.floor(top / 256);
    const x1 = Math.floor(Math.ceil(gridPixel(west + width - 1, step)) / 256);
    const y1 = Math.floor(Math.ceil(gridPixel(north + height - 1, step)) / 256);
    const columns = x1 - x0 + 1;
    const requests = [];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        requests.push(
          tile(step === 1 ? `/terrain/${x}/${y}` : `/relief/${backupZoom}/${x}/${y}.png`),
        );
    const tiles = await Promise.all(requests);
    signal.throwIfAborted();
    function at(x: number, y: number) {
      const index = (Math.floor(y / 256) - y0) * columns + Math.floor(x / 256) - x0;
      return tiles[index].heights[(y % 256) * 256 + (x % 256)];
    }
    const heights = new Float32Array(width * height);
    for (let row = 0; row < height; row++)
      for (let col = 0; col < width; col++) {
        const px = left + col / step,
          py = top + row / step;
        const x = Math.floor(px),
          y = Math.floor(py);
        const h =
          step === 1
            ? at(x, y)
            : blend(
                blend(at(x, y), at(x + 1, y), px - x),
                blend(at(x, y + 1), at(x + 1, y + 1), px - x),
                py - y,
              );
        if (!Number.isFinite(h)) throw new Error("Elevation missing");
        heights[row * width + col] = h;
      }
    const source =
      step !== 1
        ? "USGS · coarse grid (~270 m)"
        : tiles.every((t) => t.srtm)
          ? "NASA SRTM"
          : "Terrain Tiles";
    return { heights, source };
  }
  try {
    return await read(1);
  } catch {
    // Use one resolution across the whole view to avoid seams along failed tiles.
    return read(backupStep);
  }
}

export async function terrainPatch(lat: number, lon: number, signal: AbortSignal) {
  const frame = terrainFrame(lat, lon);
  return { frame, ...(await elevationGrid(frame.west, frame.north, side, side, signal)) };
}
export type TerrainPatch = Awaited<ReturnType<typeof terrainPatch>>;
