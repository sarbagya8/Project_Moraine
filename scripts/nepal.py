from pathlib import Path
import json
import re
import sys
import osmium
from shapely.geometry import LineString

source = Path(sys.argv[1])
output = Path(sys.argv[2])
flt = osmium.filter
osm = osmium.osm


def entities(kind, *tags):
    return osmium.FileProcessor(source, kind).with_filter(flt.TagFilter(*tags))


def save(name, rows):
    print(name, len(rows), flush=True)
    (output / name).write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
    )


places = []
villages = []
for point in entities(
    osm.NODE,
    ("natural", "peak"),
    ("natural", "saddle"),
    ("mountain_pass", "yes"),
    ("tourism", "alpine_hut"),
    ("tourism", "wilderness_hut"),
    ("tourism", "camp_site"),
    ("tourism", "viewpoint"),
    ("place", "suburb"),
    ("place", "locality"),
    ("place", "village"),
    ("place", "hamlet"),
    ("place", "town"),
    ("place", "city"),
):
    tags = point.tags
    name = tags.get("name:en") or tags.get("name")
    if not name:
        continue
    local = tags.get("name:ne") or tags.get("name")
    ele = (tags.get("ele") or "").strip().lower().removesuffix("m").strip()
    height = (
        float(ele)
        if re.fullmatch(r"[0-9]{1,4}(\.\d+)?", ele) and float(ele) <= 8849
        else None
    )
    if tags.get("natural") == "peak":
        kind = "Peak"
    elif tags.get("natural") == "saddle" or tags.get("mountain_pass") == "yes":
        kind = "Pass"
    elif tags.get("tourism") == "viewpoint":
        if not height and not ("ABC" in name or "Base Camp" in name):
            continue
        kind = "Viewpoint"
    elif (
        tags.get("tourism") or "base camp" in name.lower() or "basecamp" in name.lower()
    ):
        kind = (
            "Camp"
            if "camp" in name.lower() or tags.get("tourism") == "camp_site"
            else "Hut"
        )
    elif tags.get("place") in ("city", "town") or (height and height >= 1800):
        kind = "Town" if tags.get("place") in ("city", "town") else "Village"
    elif tags.get("place") in ("village", "hamlet"):
        kind = "Village"
    else:
        continue
    table = villages if kind == "Village" and height is None else places
    table.append(
        [
            name,
            local if local and local != name and local != "नेपाल" else "",
            kind,
            round(point.location.lat, 6),
            round(point.location.lon, 6),
            height,
        ]
    )

ways = set()
for route in entities(osm.RELATION, ("route", "hiking"), ("route", "foot")):
    ways.update(m.ref for m in route.members if m.type == "w")
print("route ways", len(ways), flush=True)


def encode(points):
    result = []
    last = [0, 0]
    for point in points:
        for i, v in enumerate(reversed(point)):
            n = round(v * 100000)
            delta = n - last[i]
            last[i] = n
            d = (delta << 1) ^ (delta >> 31)
            while d >= 32:
                result.append(chr(95 + (d & 31)))
                d >>= 5
            result.append(chr(63 + d))
    return "".join(result)


paths = []
cells = set()
processor = osmium.FileProcessor(source).with_locations("sparse_mem_array")
for way in processor.with_filter(flt.EntityFilter(osm.WAY)).with_filter(
    flt.KeyFilter("highway", "place", "tourism")
):
    if way.id not in ways:
        tags = way.tags
        name = tags.get("name:en") or tags.get("name")
        if (
            name
            and any(label in name.lower() for label in ("base camp", "basecamp"))
            and way.is_closed()
        ):
            points = [(n.lon, n.lat) for n in way.nodes if n.location.valid()]
            if len(points) > 2:
                center = LineString(points).centroid
                places.append(
                    [
                        name,
                        tags.get("name:ne") or "",
                        "Camp",
                        round(center.y, 6),
                        round(center.x, 6),
                        None,
                    ]
                )
        continue
    if (
        way.tags.get("access") in ("private", "no")
        or way.tags.get("foot") == "no"
        or way.tags.get("highway") is None
    ):
        continue
    points = [(n.lon, n.lat) for n in way.nodes if n.location.valid()]
    if len(points) < 2 or len(points) != len(way.nodes):
        continue
    cells.update((round(lat * 100), round(lon * 100)) for lon, lat in points)
    line = LineString(points).simplify(0.000025, preserve_topology=False)
    if line.length:
        paths.append(
            [*[round(x * 100000) / 100000 for x in line.bounds], encode(line.coords)]
        )
for village in villages:
    if (round(village[3] * 100), round(village[4] * 100)) in cells:
        places.append(village)
save("nepal.json", sorted(places, key=lambda p: -(p[-1] or 0)))
save("trails.json", paths)
