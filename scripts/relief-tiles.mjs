// Refresh the small, lower-resolution backup shipped with the app. No build-time network access.
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { decode } from "fast-png";
import { backupStep, backupZoom, terrainTileBounds } from "../src/lib/terrain.ts";

const bounds = terrainTileBounds(backupStep);

async function save(x, y) {
  const path = `${backupZoom}/${x}/${y}.png`;
  const res = await fetch("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" + path, {
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  const sources = res.headers.get("x-amz-meta-x-imagery-sources");
  if (!sources || !sources.split(",").every((s) => /^(srtm|gmted)\//.test(s.trim())))
    throw new Error(`Review attribution for ${path} before updating the tiles: ${sources}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const tile = decode(bytes, { checkCrc: true });
  if (tile.width !== 256 || tile.height !== 256 || tile.depth !== 8 || tile.channels !== 3)
    throw new Error("Unexpected format for " + path);
  await writeFile("public/relief/" + path, bytes);
}

for (let x = bounds.west; x <= bounds.east; x++) {
  await mkdir(`public/relief/${backupZoom}/${x}`, { recursive: true });
  const jobs = [];
  for (let y = bounds.north; y <= bounds.south; y++) {
    jobs.push(
      save(x, y).catch(async () => {
        await wait(1500);
        await save(x, y);
      }),
    );
  }
  await Promise.all(jobs);
  console.log("Saved column", x);
}
