import { checkRateLimit } from "@/lib/rate-limit";
import { terrainTileBounds } from "@/lib/terrain";

type Context = { params: Promise<{ x: string; y: string }> };
const bounds = terrainTileBounds(1);

export async function GET(request: Request, { params }: Context) {
  const { x, y } = await params;
  if (
    !/^\d{4}$/.test(x) ||
    !/^\d{4}$/.test(y) ||
    +x < bounds.west ||
    +x > bounds.east ||
    +y < bounds.north ||
    +y > bounds.south
  )
    return new Response(null, { status: 404 });
  if (!checkRateLimit(request, "terrain", 60, 60000).allowed)
    return new Response(null, { status: 429 });
  try {
    const response = await fetch(
      "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/" + x + "/" + y + ".png",
      {
        signal: AbortSignal.timeout(6500),
        redirect: "error",
        next: { revalidate: 604800 },
      },
    );
    if (!response.ok || !response.headers.get("content-type")?.includes("image/png"))
      throw new Error();
    const sources = response.headers.get("x-amz-meta-x-imagery-sources")?.split(",");
    const srtm = sources?.every((path) => path.trim().startsWith("srtm/"));
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > 524288 || new DataView(bytes).getUint32(0) !== 0x89504e47)
      throw new Error();
    return new Response(bytes, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
        "X-Elevation-Source": srtm ? "SRTM" : "Terrain Tiles",
      },
    });
  } catch {
    return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
