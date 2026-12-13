# Hardware and phone verification

The automated tests use packets shaped like those in the repository and a local API fixture. Real optical contact, button timing, BLE range, battery endurance, location accuracy, reconnect behavior and sensor calibration still require a physical test. No firmware changes are required for this release.

## Equipment

Use a development board or the existing wristband, a test phone, a compatible browser, a dedicated test trekker and an isolated database. Set demo mode on and external notifications off. Use a secure test origin. Check [Web Bluetooth support and permissions](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) on that phone. Keep the page open and the screen awake. Background execution and a persistent connection are not guaranteed.

The checked-in sketch targets an ESP32-C3 with a MAX30102 and code for BMP280, MPU6050 and SSD1306. A driver in the sketch does not establish the components fitted to a particular board. Consult [the firmware guide](../esp32/README.md) before connecting hardware. Never reflash a working unit solely to perform these checks.

## Bench sequence

1. Record the board, firmware version, phone OS and browser build. Check the actual device ID using the board's supported identity read or serial output. Store no personal readings in the test report.
2. In the responder's Safety devices view, verify the test device is active and assigned to the test trekker. Confirm a different user cannot use it. Sign in as the intended trekker and open the device panel.
3. Test unsupported Bluetooth, radio off, chooser cancellation, permission denial and wrong service. The diagnostic chooser must still require the expected service, characteristic and server assignment.
4. Pair in the browser. Confirm a stable identity read for current firmware. For a legacy build without identity data, check the assignment fallback and unavailable firmware label. Verify a fresh sensor packet reaches only the intended account.
5. Check the no-contact, weak and valid paths. Compare the time and values against the actual packet. Missing optical data must remain unavailable. Zero pressure from a missing barometer must not create a false altitude or temperature. Compare any flags with raw observations. Do not treat firmware flags as diagnoses or automatic dispatch.
6. Deny GPS, then allow it and repeat outdoors. Check the browser timestamp and horizontal accuracy against the display. Confirm the pin ages into a historical state. Do not assume reception indoors or underground.
7. **Only in the isolated drill**, try a short press, then hold for the firmware's 800 ms threshold and release. Confirm one case across repeated active packets, with no external delivery. Release must reset the edge detector. Check another press while the case is open reuses it. Confirm a new press after resolution has a new identity.
8. Disconnect the radio, restore it and watch the limited automatic reconnect attempts. Retry manually. Repeat with the network disconnected. Verify the pending state, reconnect in the same authenticated session, and check for one server event. Test blocked browser storage and a full queue. Memory-only data can disappear when the tab closes.
9. Test the manual web SOS independently with no device, no fix, no reading, and a failed dashboard refresh. Verify cancellation, explicit confirmation, timeout and retry. The web button requires a server confirmation. The server cannot receive an offline request until connectivity returns.
10. In a test responder session, verify the correct case, historical labels, independent notification and acknowledgment statuses, and note persistence. Record actual results and unusual conditions separately from the simulated suite.

## Acceptance record

Record date, test unit, OS/browser, network condition, scenario, expected and actual behavior, result and reviewer. Redact coordinates, measurements, recipient numbers and identifiers from shared evidence. A lab pass does not establish medical accuracy, emergency availability or readiness for unsupervised field use.

## Position and terrain drill

Use a separate test project with outbound notifications disabled. At a known point in Nepal, send one fix, enable tracking and confirm its timestamp advances. Hide the tab and check that sharing pauses. Return, stop tracking and confirm the last fix stays visible without further uploads. Test permission denial, poor accuracy, network loss and a new fix after a simulated SOS.

Compare the captured coordinates, accuracy and time across the phone and responder portal. In an open case, switch between the SOS snapshot and a newer fix. Verify 2D and 3D center on the same selected location and historical fixes stay labeled. Check the two-finger gesture on a phone and wheel containment on desktop. Disable WebGL and confirm that rotation and height sampling still work. Block detailed elevation tiles and check for the coarse grid label. Block the backup tiles too in a fresh browser and verify retry and return to 2D. A terrain height can differ from instrument altitude.
