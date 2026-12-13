export type Place = [
  name: string,
  local: string,
  kind: string,
  lat: number,
  lon: number,
  height: number | null,
];
export type Trail = [west: number, south: number, east: number, north: number, line: string];

const coverage = { west: 80, east: 88.4, north: 30.6, south: 26.25 };

export function terrainTile(lat: number, lon: number) {
  if (!(
    lat >= coverage.south &&
    lat <= coverage.north &&
    lon >= coverage.west &&
    lon <= coverage.east
  ))
    return null;
  const [px, py] = worldPixel(lat, lon);
  const x = px / 256,
    y = py / 256;
  return {
    x: Math.floor(x),
    y: Math.floor(y),
    col: Math.floor((x % 1) * 256),
    row: Math.floor((y % 1) * 256),
  };
}

export function terrainHeight(red: number, green: number, blue: number) {
  const value = red * 256 + green + blue / 256 - 32768;
  return value >= 0 && value < 9000 ? Math.round(value) : null;
}

export function distanceKm(lat: number, lon: number, place: Place) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((place[3] - lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(place[3] * rad) * Math.sin(((place[4] - lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function decodeTrail(encoded: string) {
  let i = 0,
    lat = 0,
    lon = 0;
  const path: [number, number][] = [];
  function delta() {
    let n = 0,
      shift = 0,
      c;
    do {
      c = encoded.charCodeAt(i++) - 63;
      if (!Number.isInteger(c) || c < 0 || c > 63 || shift > 30) throw new Error("Invalid trail");
      n |= (c & 31) << shift;
      shift += 5;
    } while (c >= 32);
    return (n >>> 1) ^ -(n & 1);
  }
  while (i < encoded.length) {
    lat += delta();
    lon += delta();
    path.push([lat / 100000, lon / 100000]);
  }
  return path;
}

const world = 256 * 4096;
export function worldPixel(lat: number, lon: number) {
  return [
    ((lon + 180) / 360) * world,
    ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * world) / 2,
  ] as const;
}

export const side = 241;
export const radius = (side - 1) / 2;
export const backupZoom = 9;
export const backupStep = 2 ** (12 - backupZoom);

// Pixel centres, not corners, must line up between the two zoom levels.
export function gridPixel(pixel: number, step: number) {
  return (pixel + 0.5) / step - 0.5;
}

export function terrainTileBounds(step: number) {
  const nw = terrainFrame(coverage.north, coverage.west);
  const se = terrainFrame(coverage.south, coverage.east);
  const first = (p: number) => Math.floor(gridPixel(p, step) / 256);
  const last = (p: number) => Math.floor(Math.ceil(gridPixel(p + side - 1, step)) / 256);
  return {
    west: first(nw.west),
    north: first(nw.north),
    east: last(se.west),
    south: last(se.north),
  };
}

export function terrainFrame(lat: number, lon: number) {
  const [x, y] = worldPixel(lat, lon);
  const west = Math.floor(x) - radius,
    north = Math.floor(y) - radius;
  const scale = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / world;
  function pixel(latitude: number, longitude: number) {
    const [px, py] = worldPixel(latitude, longitude);
    return [px - west - 0.5, py - north - 0.5] as const;
  }
  return { west, north, scale, pixel };
}

export function groundAt(heights: Float32Array, x: number, z: number) {
  if (!(x >= 0 && x <= side - 1 && z >= 0 && z <= side - 1)) return null;
  const ix = Math.min(side - 2, Math.floor(x)),
    iz = Math.min(side - 2, Math.floor(z));
  const a = iz * side + ix,
    dx = x - ix,
    dz = z - iz;
  if (dx + dz <= 1)
    return heights[a] * (1 - dx - dz) + heights[a + 1] * dx + heights[a + side] * dz;
  return (
    heights[a + side + 1] * (dx + dz - 1) + heights[a + 1] * (1 - dz) + heights[a + side] * (1 - dx)
  );
}

export function groundCoordinates(x: number, y: number) {
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / world))) * 180) / Math.PI,
    longitude: (x / world) * 360 - 180,
  };
}
