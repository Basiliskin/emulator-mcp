# Horizon 36 — Physical iPhone screen_info smoke run

Date: 2026-10-08
Status: **ran** for cases 1–3; cases 4, 5 and 6 **not run on the phone**. Device "Sergey Phone" (iPhone 13 Pro), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build`) `node dist/interface/main.js` driven over MCP stdio.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `screen_info` with the phone on Settings | `package` is the bundle id, `activity` null | Ran. 10.0 s, then 7.6 s on a second call. `{package:"com.apple.Preferences", activity:null, screen_signal:"e8182a14…c88e2"}`, identical on both calls. |
| 2 | `screen_info` at 10:53:44 and again at 10:54:59 (clock minute changed in between), same screen | Equal `screen_signal` | Ran. 7.9 s and 9.5 s. Both `com.apple.Preferences`, null activity, `screen_signal` `e8182a14…c88e2` on both. |
| 3 | `screen_info` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.2 s. `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4799: fetch failed", hint names the Appium start command. |
| 4 | `screen_info` on the home screen (SpringBoard, `com.apple.springboard`) | `package` springboard | **Not run**: after `ui_press_key` home, `ui_dump` and `screen_info` both still reported `Settings` / `com.apple.Preferences` (2.3 s key press, read 3 s later), so the SpringBoard answer was not observed on the phone. The bundle id for the home screen is covered by `ios-foreground-app-reader.test.ts` with the recorded fixture. |
| 5 | `screen_info` with the phone locked | `UI_DUMP_FAILED` with the unlock hint | **Not run**: locking the phone from here would leave it locked, and this server never types a passcode. Covered by `ios-foreground-app-reader.test.ts` with a fake. |
| 6 | Android answers | Unchanged | Not run on a device; pinned by the Android digest test in `screen-signal.test.ts` and the routing test in `platform-foreground-app-reader.test.ts`. |

Finding for later horizons: on this phone the Appium page source kept reporting the Settings app after the home key was accepted, so `package` reflects the app the Appium session sees, which may lag the real foreground.
