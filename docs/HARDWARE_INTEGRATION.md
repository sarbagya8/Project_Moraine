# MORAINE wearable integration

ARGUS is the compatibility name used by the existing board and BLE service. The source files are [the firmware configuration](../esp32/TrekProof_ARGUS/argus_ble_config.h) and [the browser configuration](../src/lib/bluetooth/argus-ble-config.ts). The current sketch uses BLE from the Espressif Arduino core. Follow the [board guide](../esp32/README.md) for build instructions and the [bench checklist](HARDWARE_TESTING.md) for verification.

| GATT item | UUID | Use |
| --- | --- | --- |
| Primary service | `4fafc201-1fb5-459e-8fcc-c5c9c331914b` | Discovery |
| Combined characteristic | `beb5483e-36e1-4688-b7f5-ea07361b26a8` | Read and notify |

The firmware requests MTU 247. Notifications carry bounded chunks of UTF-8 JSON. The browser reassembles packets before parsing. A supported characteristic read returns `INFO|device-id|firmware-version`. Older devices can lack that read. The browser then checks the service and characteristic and verifies the signed-in trekker's assigned active device. An advertised name is display information. The fallback does not provide cryptographic device identity.

## Packet handling

The JSON keys include `hr`, `spo2`, `altitude`, `pressure`, `temperature`, `start_altitude`, `current_altitude`, `average_speed`, `distance`, `ams`, `fall`, `fall_type`, `sos_countdown` and `sos`. See the [BLE fixture tests](../tests/ble-bridge.test.mjs) for accepted and malformed samples. A physical SOS is a false-to-true edge. A short press changes the display page. The firmware's hold threshold is 800 ms. Repeated true packets share an event identity until release.

The optical states include valid, no finger, weak signal, invalid, unavailable and error. Unsupported readings remain null. The BMP280 value is ambient temperature. A zero pressure sentinel invalidates related altitude and temperature readings. Firmware flags can be recorded with their timestamps. They are experimental and cannot independently authorize a response.

## Phone and server

- The paired browser obtains phone GPS separately. The wearable has no independent GPS or server credentials. Missing coordinates and measurements do not prevent a button event.
- The phone uses `/api/trekker/device/verify`, `/readings`, `/location` and `/sos` under the same device prefix. The server verifies the session and active ownership on each route. It ignores any client claim of ownership.
- A bounded queue prioritizes SOS work. It holds up to 32 items in origin-local storage, with a memory fallback. It may contain sensitive readings and positions. Use a trusted device. Keep the tab open until server confirmation. Browser eviction, account changes, closing a memory-only tab and long outages can lose or delay data.
- The dashboard refreshes while visible. The command center and case detail target eight seconds between refreshes. The trekker dashboard targets thirteen seconds and also refreshes after writes. These are polling targets, with additional connection and server latency.
- The shared SOS service stores a case and attempts a notification only to the [configured server recipient](NOTIFICATION_SETUP.md). Verify receipt and responder actions separately.
