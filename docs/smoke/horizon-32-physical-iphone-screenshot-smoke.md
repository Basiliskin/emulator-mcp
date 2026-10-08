# Horizon 32 — Physical iPhone screenshot smoke run

Date: 2026-10-08
Status: **ran** — all four cases, on "Sergey Phone" (iPhone 13 Pro, iOS 26.7.1), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server `node dist/interface/main.js` driven over MCP stdio.

Setup note: right after plugging in, `devicectl list devices` said `available (paired)` but its JSON had `connection.state: disconnected`, so `device_list` omitted the phone. Running `xcrun devicectl device info details --device <udid>` brought the connection to `connected`.

| # | Call | Expected | Result | Saved image path |
|---|---|---|---|---|
| 1 | `device_list` | Lists the phone | Ran. Listed `{ id: 00008110-000C65C82132801E, platform: ios, name: Sergey Phone, state: booted, type: physical }` beside the Android emulator. | n/a |
| 2 | `screen_screenshot` with the UDID, phone unlocked | JSON plus inline PNG | Ran. Took 22.7 s (first call, helper app starting). `sizeBytes` 2388500, `shownSize` = `screenSize` = 960 x 2078; image showed the home screen. | `/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/00008110-000C65C82132801E-20261008-055823.png` (exists, 2388500 bytes) |
| 3 | `screen_screenshot`, phone locked | `SCREENSHOT_FAILED`, phone locked | Ran. 1.7 s. `SCREENSHOT_FAILED`: "The iPhone 00008110-000C65C82132801E is locked", hint "unlock it by hand. This server never types a passcode." So `mobile: isLocked` works on this driver. | n/a |
| 4 | `screen_screenshot`, Appium stopped | `APPIUM_UNAVAILABLE` | Ran. 0.2 s. `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4723: fetch failed", hint says how to start Appium. With `APPIUM_URL` unset: `APPIUM_UNAVAILABLE`, "APPIUM_URL is not set". | n/a |

Findings:
- The image is 960 x 2078 for a 390 x 844 point screen: about 2.46 pixels per point, not 3. The description and setup doc were corrected.
- Not measured: the speed of a second screenshot once the helper app is running.
