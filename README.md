# MORAINE

Trekking safety prototype by Sarbagya, Ayush, Michael and Raunak.

A wearable button and a web SOS start the same emergency workflow. A connected phone can add a GPS fix and the latest usable wearable readings. Authorized responders can see the age of each signal, review symptoms and record their actions. Responders can enable free browser alerts in **Settings** and test their own device. [Web Push](docs/NOTIFICATION_SETUP.md) keeps personal details inside the portal. WhatsApp is optional and off by default.

**Carry an independent means of calling for help.** The wearable has no satellite or independent internet connection. Browser access, Bluetooth, GPS and networks can fail. An event ID confirms server receipt. Message acceptance, delivery and case acknowledgment do not establish that anyone has been dispatched. Sensor readings and priority indicators are experimental.

## Explore

| Route | Use |
| --- | --- |
| `/` | Public introduction, actual prototype photograph, labeled concepts and an interactive demonstration that sends no requests to the SOS API |
| `/map` | Search the Nepal Himalaya and explore hiking trails, 3D terrain and estimated elevations. This map only uses public data. |
| `/user/login` | Registration, password recovery, email sign-in and legacy pairing |
| `/user/dashboard` and `/user/profile` | SOS, assigned wearable, browser location, sensor history, symptoms and personal information |
| `/responder/login` and `/responder/dashboard` | Staff sign-in, synchronized case queue, map, alerts and case review |
| `/responder/map` and `/responder/health` | Field map and MORAINE Sentinel |
| `/rescue/[id]` | Private Rescue Passport for the owner or an authorized responder |
| `/status#…` | Revocable, one-hour link showing the incident time and status only |
| `/setup` | Configuration help. The notification test can send a real message when enabled |

On a computer, use the wheel over a map to zoom. On touch screens, swipe past an embedded map, pinch or use the zoom buttons, and open fullscreen to pan. The queue and coordinates remain usable when tiles fail.

## Location and terrain

**Share location** sends one fix. **Start tracking** asks the phone for GPS every 30 seconds while the Trekker Portal is visible. It pauses when hidden. Stopping or signing out ends further tracking. Existing fixes remain available to authorized responders. The SOS button works without starting tracking or waiting for GPS.

Use **3D** for a Nepal position or public landmark. Drag to orbit, pinch or scroll to zoom and tap the surface to inspect an estimated height. Use the arrows to rotate or tilt, the compass to reset and **2D** to return. The view covers about 8 km across. The orange lines are mapped trails, cyan lines join recorded fixes up to five minutes apart and the yellow ring represents reported horizontal accuracy when available. A small ring may be hidden beneath the marker at low zoom.

3D pins project the reported coordinates onto the model. A pin can remain visible over an intervening ridge. Check the capture time, reported accuracy and surrounding terrain in 2D. These positions are estimates. The public map never receives personal fixes.

If WebGL 2 is unavailable or stops working, 3D switches to software rendering. If a detailed tile fails, the app loads a **coarse grid** with about 270 m between samples. Small features and summit heights may differ considerably. The backup still requires access to the app or previously loaded data.

## Local development

Use Node 24 and npm. The browser and monitoring tools run TypeScript directly in Node.

1. Run `npm ci`. Copy `.env.example` to `.env.local` only if a local configuration does not already exist.
2. Configure a separate development Supabase project. Follow [Database migrations](docs/DATABASE_MIGRATIONS.md). Supply its public URL, anonymous key and server-only service role key.
3. Set `NEXT_PUBLIC_APP_URL` to the exact application origin. Set a unique random `SESSION_SECRET` of at least 32 characters. Generate the responder hash with `npm run auth:hash-password` and set `AUTHORITY_USERNAME` and `AUTHORITY_PASSWORD_HASH`. Keep device and admin keys distinct.
4. For a local drill use `DEMO_MODE=true` and keep `ALLOW_BILLABLE_MESSAGES=false` and `WHATSAPP_NOTIFICATIONS_ENABLED=false`. Demo mode still permits database writes. Use synthetic profiles and the isolated tests below for demonstrations.
5. Run `npm run dev` and open [localhost](http://localhost:3000). A phone needs a secure context and a browser with Web Bluetooth support for pairing. Configure the Supabase email redirect allowlist for the origin and `/user/reset-password`.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run verify
```

`verify` runs the four previous commands in order. The test suite includes an isolated PostgreSQL-compatible migration run, lifecycle conflicts, provider mocks and monitoring failures.

```sh
npx playwright install chromium
npm run build:qa
npm run test:browser
```

Browser tests use a separate production build in `.next-review` and loopback ports 3158 and 3167. The local fixture substitutes for Supabase Auth and PostgREST. No database credentials or Meta access are needed. `CHECK_TILES=true` permits public map tiles and Terrain Tiles for synthetic test positions. `RECORD=true` adds a short walkthrough. The local `docs/review` folder is excluded from Git.

`npm run db:check` runs 34 schema probes including the case, status link and monitoring tables. Use [the migration guide](docs/DATABASE_MIGRATIONS.md) for data and permission checks. `npm run db:audit-demo` reports counts by default. These commands use the configured database. The legacy route smoke test uses locally signed sessions. It does not exercise password sign-in. The seed and reset utilities change data and are outside normal verification.

## Implementation

- Next.js App Router, React, TypeScript, Zod, Supabase Auth and PostgreSQL. Data access runs through server handlers. Signed, HTTP-only application sessions distinguish staff and trekker roles.
- ESP32-C3 notifications are reassembled in `src/lib/trekker-ble.ts`. The backend checks the active device assignment against the session. GPS and sensor values are optional.
- `src/lib/sos-service.ts` calls the database duplicate guard, records a snapshot and persists a notification attempt before a provider request. Receipt callbacks and responder changes have independent histories.
- Leaflet and Supercluster load with the maps. Three.js loads when a user opens 3D. The [Nepal data guide](docs/THIRD_PARTY_NOTICES.md#geographic-data) covers attribution, coverage and rebuilding the public layers. Recharts loads near the reading history. The public journey uses local component state. Fonts and photographs are hosted with the application.
- Compatibility names include `argus_session`, `argus-ble-bridge-v3`, firmware identifiers, the default Meta template and existing API paths. Changing those independently would invalidate sessions, queued packets or hardware integrations.

## Guides

[Deployment](docs/DEPLOYMENT_CHECKLIST.md) · [Database](docs/DATABASE_MIGRATIONS.md) · [Hardware and phone tests](docs/HARDWARE_TESTING.md) · [BLE contract](docs/HARDWARE_INTEGRATION.md) · [Notifications](docs/NOTIFICATION_SETUP.md) · [Sentinel](docs/MONITORING_SETUP.md) · [Design and verification](docs/DESIGN_REVIEW.md) · [Credits and licenses](docs/THIRD_PARTY_NOTICES.md)
