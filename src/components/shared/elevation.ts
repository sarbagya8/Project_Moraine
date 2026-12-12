import { side, terrainFrame, terrainHeight } from "@/lib/terrain";

export async function elevationTile(x: number, y: number, signal: AbortSignal) {
  const response = await fetch("/terrain/" + x + "/" + y, { signal });
  if (!response.ok) throw new Error("Elevation tile unavailable");
  const source =
    response.headers.get("X-Elevation-Source") === "SRTM" ? "NASA SRTM" : "Terrain Tiles";
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  try {
    if (!ctx || bitmap.width !== 256 || bitmap.height !== 256)
      throw new Error("Invalid terrain tile");
    ctx.drawImage(bitmap, 0, 0);
    return { source, ctx };
  } finally {
    bitmap.close();
  }
}

export async function terrainPatch(lat: number, lon: number, signal: AbortSignal) {
  const frame = terrainFrame(lat, lon);
  const { west, north } = frame;
  const heights = new Float32Array(side * side);
  const tasks: Promise<void>[] = [];
  let source = "NASA SRTM";
  async function fill(x: number, y: number) {
    const tile = await elevationTile(x, y, signal);
    if (tile.source !== "NASA SRTM") source = tile.source;
    const left = Math.max(west, x * 256),
      top = Math.max(north, y * 256);
    const width = Math.min(west + side, (x + 1) * 256) - left,
      height = Math.min(north + side, (y + 1) * 256) - top;
    const rgba = tile.ctx.getImageData(left - x * 256, top - y * 256, width, height).data;
    for (let r = 0; r < height; r++)
      for (let c = 0; c < width; c++) {
        const i = 4 * (r * width + c);
        const h = terrainHeight(rgba[i], rgba[i + 1], rgba[i + 2]);
        if (h == null || rgba[i + 3] !== 255) throw new Error("Elevation missing");
        heights[(top - north + r) * side + left - west + c] = h;
      }
  }
  for (let y = Math.floor(north / 256); y <= Math.floor((north + side - 1) / 256); y++)
    for (let x = Math.floor(west / 256); x <= Math.floor((west + side - 1) / 256); x++)
      tasks.push(fill(x, y));
  await Promise.all(tasks);
  return { frame, heights, source };
}
export type TerrainPatch = Awaited<ReturnType<typeof terrainPatch>>;
