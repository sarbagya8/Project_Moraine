import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createJiti } from "jiti";
import { decode, encode } from "fast-png";
import {
  backupStep,
  backupZoom,
  gridPixel,
  terrainTileBounds,
  terrainFrame,
  worldPixel,
  groundCoordinates,
  groundAt,
  side,
  radius,
  terrainTile,
  terrainHeight,
  decodeTrail,
  distanceKm,
} from "../src/lib/terrain.ts";

const jiti = createJiti(import.meta.url, { alias: { "@": resolve("src") } });
const { terrainPatch, elevationGrid } = jiti("../src/components/shared/elevation.ts");

test("every Nepal frame has server and bundled tile coverage, including its outer edges", () => {
  const bounds = terrainTileBounds(1);
  assert.deepEqual(bounds, { west: 2957, east: 3054, north: 1681, south: 1738 });
  const { west, east, north, south } = terrainTileBounds(backupStep);
  for (let x = west; x <= east; x++)
    for (let y = north; y <= south; y++) {
      const bytes = readFileSync(`public/relief/${backupZoom}/${x}/${y}.png`);
      const tile = decode(bytes, { checkCrc: true });
      assert.deepEqual([tile.width, tile.height, tile.channels, tile.depth], [256, 256, 3, 8]);
    }
  assert.equal(gridPixel(3.5, backupStep), 0);
});

test("one lost neighbour falls back to a continuous measured grid, then retries full detail", async (t) => {
  const calls = [];
  const rgb = new Uint8Array(256 * 256 * 3);
  for (let i = 0; i < rgb.length; i += 3) rgb.set([162, 18, 192], i);
  const png = encode({ width: 256, height: 256, channels: 3, data: rgb });
  let failed = true;
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    if (url.startsWith("/relief/")) return new Response(readFileSync("public" + url));
    if (failed && url === "/terrain/3036/1715") return new Response(null, { status: 502 });
    return new Response(png, { headers: { "X-Elevation-Source": "SRTM" } });
  });
  const signal = new AbortController().signal;
  const everest = () => terrainPatch(27.988061, 86.92521, signal);
  const low = await everest();
  assert.match(low.source, /coarse grid/);
  assert.ok(low.heights.every(Number.isFinite));
  const peak = low.heights[radius * side + radius];
  assert.ok(peak > 8400 && peak < 8800);
  assert.ok(Math.min(...low.heights) < peak - 1000);
  failed = false;
  const [full, readout] = await Promise.all([
    everest(),
    elevationGrid(3037 * 256 + 4, 1716 * 256 + 20, 1, 1, signal),
  ]);
  assert.equal(full.source, "NASA SRTM");
  assert.ok(full.heights.every((h) => h === 8723));
  assert.equal(readout.heights[0], 8723);
  assert.equal(calls.filter((url) => url.startsWith("/terrain/")).length, 5);
});

test("a corrupt response uses bundled data across seams and corners, cancellation never starts a fallback", async (t) => {
  const calls = t.mock.method(
    globalThis,
    "fetch",
    async (url) =>
      new Response(url.startsWith("/relief/") ? readFileSync("public" + url) : "broken png"),
  );
  await assert.rejects(terrainPatch(28, 85, AbortSignal.abort()), { name: "AbortError" });
  assert.equal(calls.mock.callCount(), 0);
  for (const coords of [
    [26.25, 80],
    [30.6, 88.4],
    [26.25, 88.4],
    [30.6, 80],
    [28, 86.484375],
  ]) {
    const patch = await terrainPatch(...coords, new AbortController().signal);
    assert.match(patch.source, /coarse grid/);
    assert.ok(patch.heights.every(Number.isFinite));
  }
});

test("Everest uses the Nepal SRTM tile and rejects points outside the coverage box", () => {
  assert.deepEqual(terrainTile(27.988061, 86.92521), { x: 3037, y: 1716, col: 4, row: 20 });
  for (const coords of [
    [21, 84],
    [90, 0],
    [27, 90],
    [28, NaN],
    [28, -87],
  ])
    assert.equal(terrainTile(...coords), null);
  assert.equal(terrainHeight(162, 18, 192), 8723);
  assert.equal(terrainHeight(0, 0, 0), null);
  assert.equal(terrainHeight(255, 255, 255), null);
});

test("Nepal landmarks preserve mapped heights, local names and unknown elevations", () => {
  const places = JSON.parse(readFileSync("public/nepal.json", "utf8"));
  const summit = places.find((p) => p[0] === "Mount Everest");
  const camp = places.find((p) => p[0] === "Everest Base Camp");
  assert.match(summit[1], /सगरमाथा/);
  assert.equal(summit[5], 8848.86);
  assert.ok(
    distanceKm(summit[3], summit[4], camp) > 7 && distanceKm(summit[3], summit[4], camp) < 8,
  );
  for (const [name, , kind, lat, lon, height] of places) {
    assert.ok(name && kind && Number.isFinite(lat) && Number.isFinite(lon));
    assert.ok(height === null || (height > 0 && height <= 8849));
  }
});
test("Decoded trails fit their map bounds and malformed lines fail closed", () => {
  const trails = JSON.parse(readFileSync("public/trails.json", "utf8"));
  assert.ok(trails.length > 1000);
  for (const [w, s, e, n, line] of trails) {
    const path = decodeTrail(line);
    assert.ok(path.length >= 2);
    for (const [lat, lon] of path) assert.ok(lat >= s && lat <= n && lon >= w && lon <= e);
  }
  assert.throws(() => decodeTrail("a"));
});

test("3D pins share the elevation grid at fractional pixels, including tile seams", () => {
  for (const [lat, lon] of [
    [27.988061, 86.92521],
    [27.805, 86.71],
    [28.530734, 83.877805],
    [27, 86.923828125],
  ]) {
    const frame = terrainFrame(lat, lon);
    const [x, z] = frame.pixel(lat, lon);
    assert.ok(Math.abs(x - radius) <= 0.5 && Math.abs(z - radius) <= 0.5);
    const point = groundCoordinates(...worldPixel(lat, lon));
    assert.ok(Math.abs(point.latitude - lat) < 1e-8 && Math.abs(point.longitude - lon) < 1e-8);
    assert.ok(frame.scale > 32 && frame.scale < 36);
  }
  const heights = new Float32Array(side * side);
  heights[0] = 10;
  heights[1] = 20;
  heights[side] = 30;
  heights[side + 1] = 60;
  assert.equal(groundAt(heights, 0.25, 0.25), 17.5);
  assert.equal(groundAt(heights, 0.75, 0.75), 42.5);
  assert.equal(groundAt(heights, -1, 12), null);
});
