import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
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
