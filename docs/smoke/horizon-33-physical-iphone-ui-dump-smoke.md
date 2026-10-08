# Horizon 33 — Physical iPhone ui_dump smoke run

Date: 2026-10-08
Status: **ran** — cases 1, 2 and 4; case 3 **not run**. Device "Sergey Phone" (iPhone 13 Pro, iOS 26.7.1), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build` first) `node dist/interface/main.js` driven over MCP stdio.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `ui_dump` with the UDID, phone unlocked on the home screen | `screenSize` in points and elements | Ran. 8.1 s. `screenSize` 320 x 693 (points), 178 elements; the first is `XCUIElementTypeApplication` with bounds 0,0,320,693, then a window and an element with `id` "Home screen icons". |
| 2 | `ui_tap_element` with the UDID | `DEVICE_NOT_FOUND` (the phone is only known to `ui_dump`) | Ran. 0.1 s. `DEVICE_NOT_FOUND`: "No device named or addressed 00008110-000C65C82132801E". |
| 3 | `ui_dump`, phone locked | `UI_DUMP_FAILED`, unlock message | **Not run**: locking the phone from here would leave it locked, and this server never types a passcode. The path is covered by `ios-ui-tree-reader.test.ts` with a fake; the same `isLocked` call returned the message for `screen_screenshot` in the horizon 32 smoke. |
| 4 | `ui_dump` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.2 s. `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4799: fetch failed". |
