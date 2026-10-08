# Horizon 34 — Physical iPhone ui_tap, ui_tap_element and ui_swipe smoke run

Date: 2026-10-08
Status: **ran** — cases 1 to 5; cases 6 and 7 **not run**. Device "Sergey Phone" (iPhone 13 Pro, iOS 26.7.1), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build` first) `node dist/interface/main.js` driven over MCP stdio. What the screen did afterwards was read with `ui_dump` (texts on screen), not with a screenshot.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `ui_dump`, phone unlocked on the home screen | `screenSize` 320 x 693 points, the Settings icon with bounds | Ran. 9.4 s. `screenSize` 320 x 693; icon `Settings` with bounds 88,290,157,373, centre about (122, 331). |
| 2 | `ui_tap` x 122, y 331, image size = screen size = 320 x 693 (taken from `ui_dump`) | Settings opens | Ran. 3.8 s. Answer `imagePoint` and `screenPoint` both (122, 331). `ui_dump` afterwards showed the Settings app (a Developer page: "Developer Mode", "Privacy & Security"). |
| 3 | `ui_tap_element` text "Associated Domains Development" | One match tapped, screen changes | Ran. 9.8 s. Tapped the centre (153, 218) of the element's bounds. `ui_dump` afterwards showed the Developer page ("Paired Devices", "UI Automation", "Performance"). |
| 4 | `ui_swipe` from (160, 550) to (160, 200), 300 ms | The list scrolls | Ran. 5.4 s. Answer `durationMs` 300. `ui_dump` afterwards: the first rows after the title went from "Paired Devices" to "Networking", so the list moved. |
| 5 | `ui_tap`, `ui_swipe` and `ui_tap_element` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.1 to 0.2 s each. All three answered `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4799: fetch failed". |
| 6 | `ui_tap` with the phone locked | A refusal with the unlock message | **Not run**: locking the phone from here would leave it locked, and this server never types a passcode. Covered by `ios-screen-tapper.test.ts` and `appium-session.test.ts` with a fake. |
| 7 | `ui_tap` without a prior `ui_dump` size, i.e. screenshot pixels as the screen size | Lands in the wrong place | **Not run**: the descriptions forbid it and the setup doc measured about 2.46 pixels per point; no case was spent on a tap that is known to miss. |

The phone was left inside Settings > Developer.
