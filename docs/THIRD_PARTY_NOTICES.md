# Credits and usage notes

## Visuals

- The project supplied the prototype photograph, now `public/prototype.jpg`. It shows the bench hardware. The MORAINE mark and interactive signal illustration are project artwork.
- `public/field.webp` and `public/assembly.webp` are generated concept illustrations informed by the prototype. `public/moraine.jpg` uses the field concept for social previews. They do not document manufactured enclosures, field trials or rescue operations.
- `public/khumjung.webp` is an optimized local derivative of [Polina Kneis's photograph of trekkers in Khumjung, Nepal](https://unsplash.com/photos/two-people-hiking-rocky-terrain-with-a-large-snow-mountain-IC6dc0Awhzg), used under the [Unsplash License](https://unsplash.com/license). The subjects do not endorse MORAINE.
- Reference product photography, marks and product interfaces remain with their respective owners. Research references are linked in [the design review](DESIGN_REVIEW.md).

## Geographic data

[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide map data under the Open Database License. The street layer uses the standard OSM tiles. Follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) and preserve on-map attribution. Requests are for visible views only. Do not bulk-download, prefetch routes or use these servers for an offline map pack.

`public/nepal.json` and `public/trails.json` are [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) extracts of [Geofabrik Nepal](https://download.geofabrik.de/asia/nepal.html) dated 11 December 2026. They contain 3,636 named features and 3,457 way segments from hiking and foot routes. The regional extract includes some border features. The coverage is selective. Heights come from mapped elevation tags and can be missing. Paths are simplified to about 3 m and stored as encoded polylines. Route fragments do not establish access or present conditions.

To rebuild, download and verify the Nepal PBF against the provider checksum. Run `uv run --python 3.12 --with osmium --with shapely python scripts/nepal.py nepal.osm.pbf public` and rerun the terrain tests. Keep the source file outside Git. Update the extract date, feature counts and source credits with each release.

The elevation reader uses [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) and the [Terrarium encoding](https://github.com/tilezen/joerd/blob/master/docs/formats.md). The app reads the [source metadata](https://github.com/tilezen/joerd/blob/master/docs/data-sources.md) and labels tiles derived entirely from [NASA SRTM](https://www.jpl.nasa.gov/missions/shuttle-radar-topography-mission-srtm/). Other sources use the generic Terrain Tiles label. See [attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The server requests a zoom 12 tile by column and row. The browser samples the elevation grid at approximately 34 m spacing in Nepal. The cross-section follows a latitude or longitude through the selected pixel. Resolution, interpolation and steep terrain can produce considerable differences from summit or instrument readings.

The [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) backup in `public/relief/9` was retrieved on 13 December 2026. SRTM and GMTED2010 data courtesy of the U.S. Geological Survey. These zoom 9 Terrarium PNGs cover the supported area and the edges of the 3D view. If detailed data fails, the browser interpolates adjacent valid samples from this coarser grid at about 270 m spacing. It labels that estimate separately. To refresh the backup, run `node scripts/relief-tiles.mjs`, review the source credits and run the terrain tests.

The 3D view uses [Three.js](https://threejs.org/docs/) and [OrbitControls](https://threejs.org/docs/pages/OrbitControls.html). The mesh uses 241 × 241 vertices with local metric spacing and no vertical exaggeration. Colors indicate relief. They do not represent measured vegetation, current snow cover or trail conditions. WebGL and software rendering share the same triangles, camera and marker positions. The model requests up to four elevation tiles per resolution. Elevation requests omit raw coordinates, user identifiers and readings.

The terrain layer uses [OpenTopoMap](https://services.opentopomap.org/about). Map data © OpenStreetMap contributors, SRTM and Sonny. Map rendering © OpenTopoMap under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Preserve those credits when displaying screenshots or video containing the layer. Map and photo rights are separate from the application code.

Public tiles have limited capacity and can fail. Review the provider terms before increasing traffic. Tile providers receive the browser's network address and requested map area. The optional nearby-care lookup sends the search area to the configured [Overpass service](https://overpass-api.de/). Opening a Google Maps link sends the selected coordinates to that service. Do not use personal data in public demonstrations.

## Software

The [bundled notices](THIRD_PARTY_LICENSES.txt) retain license text from installed direct packages and selected supporting tools. Refer to `package-lock.json` for exact versions and the installed packages for additional transitive notices.

| Package | Distributed license |
| --- | --- |
| Next.js, React, React DOM, Supabase JS, Tailwind CSS, Zod, Recharts, jose, Three.js, fast-png, fflate, iobuffer | MIT |
| web-push | Mozilla Public License 2.0, server-side Web Push |
| server-only | MIT, React project |
| Leaflet | BSD 2-Clause |
| React Leaflet and @react-leaflet/core | Hippocratic License 2.1. Review its conditions before redistribution |
| Supercluster and KDBush | ISC |
| Lucide React and qrcode.react | ISC, including upstream notices in their license files |
| Manrope Variable and IBM Plex Mono via Fontsource | SIL Open Font License 1.1 |
| Sharp | Apache 2.0, image optimization |
| Playwright and PGlite | Apache 2.0, test tooling |

No external design template, tracking pixel, paid map SDK or browser-side Meta credential is required.
