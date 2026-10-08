# Horizon 35 — Physical iPhone ui_type and ui_press_key smoke run

Date: 2026-10-08
Status: **ran** — every case except the two listed as not run. Device "Sergey Phone" (iPhone 13 Pro, iOS 26.7.1), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build`) `node dist/interface/main.js` driven over MCP stdio. Only the Settings search field was typed into. What the screen did afterwards was read with `ui_dump` (texts on screen). `ui_dump` shows the search field's label (`Search`), not its contents, so typed text was observed through the "No Results for …" line Settings prints.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `ui_type` "Ab1 @" with nothing focused (Settings open, keyboard down) | A refusal | Ran. 0.3 s. `INPUT_FAILED`: "Appium could not answer the request: no such element…", hint "Unlock the phone, tap into a text field and try again." `ui_dump` afterwards unchanged, no keyboard. |
| 2 | `ui_tap_element` text "Search", id "Search", then `ui_dump` | Field focused, keyboard up | Ran. 5.3 s. `ui_dump` afterwards showed a `Keyboard` element. (Text "Search" alone matched two elements: `ELEMENT_NOT_UNIQUE`.) |
| 3 | `ui_type` "Ab1 @" | Typed | Ran. 1.2 s. Answer `{text:"Ab1 @"}`. |
| 4 | `ui_type` "é日本 ✓" (accented, CJK, symbol) | Typed, none dropped | Ran. 1.1 s. After the next steps `ui_dump` read `No Results for “Ab1 @é日本 ✓x”`, so cases 3 and 4 arrived complete. |
| 5 | `ui_type` "x\ny" (a newline) | Unknown (open question in blockers) | Ran. 1.1 s. The newline acted as Return: the keyboard disappeared and the query stopped at `x` (`No Results for “Ab1 @é日本 ✓x”`). The `y` was not seen in the query. |
| 6 | Tap the field again, `ui_type` "Wi-Fi" | Appended | Ran. 1.1 s. The text was **inserted at the cursor** the tap placed, not at the end: `No Results for “Ab1 @éWi-Fi日本 ✓x”`. The `ui_type` description now says so. |
| 7 | `ui_type` 41 characters | Rejected | Ran. 0.2 s. `INVALID_ARGUMENT`, hint "Use 1 to 40 characters of any kind." Nothing sent. |
| 8 | `ui_type` "" | Rejected | Ran. 0.2 s. `INVALID_ARGUMENT`, same hint. |
| 9 | `ui_press_key` volume_up | Accepted | Ran. 1.7 s. `{key:"volume_up"}`. No visible change on screen (no volume HUD in `ui_dump`). |
| 10 | `ui_press_key` volume_down | Accepted | Ran. 0.4 s. `{key:"volume_down"}`. No visible change in `ui_dump`. |
| 11 | `ui_press_key` back | Refused | Ran. 0.2 s. `UNSUPPORTED_ON_PHYSICAL_DEVICE`, hint names home, volume_up, volume_down. `power` refused the same way (0.1 s). |
| 12 | `ui_press_key` home, then `ui_dump` | Leaves Settings | Ran. 0.7 s. `ui_dump` afterwards: the application element's text was blank (SpringBoard) instead of `Settings`, with no Settings rows. |
| 13 | `ui_type` and `ui_press_key` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.2 s and 0.1 s. Both answered `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4799: fetch failed". |
| 14 | `ui_type` with the phone locked | A refusal with the unlock message | **Not run**: locking the phone from here would leave it locked, and this server never types a passcode. Covered by `appium-session.test.ts` with a fake. |
| 15 | Audible or haptic effect of volume_up / volume_down | n/a | **Not run**: only an on-screen effect can be read from here; none was seen. |

The field was left holding `Ab1 @éWi-Fi日本 ✓x` text in Settings search; the phone was left on the home screen.
