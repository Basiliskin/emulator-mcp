# Horizon 37 — Physical iPhone app_launch smoke run

Date: 2026-10-08
Status: **ran** for cases 1–6 and 8; cases 7 (stopped app) and 9 (locked phone) **not run**. Device "Sergey Phone" (iPhone 13 Pro), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build`) `node dist/interface/main.js` driven over MCP stdio from one client process (one Appium session shared by all cases except 8). Elapsed times are wall-clock around each call, measured by the driver script. "Foreground afterwards" is the `package` of a `screen_info` call made right after (not taken for cases 6 and 8, where nothing was sent to the phone).

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `app_launch` `com.apple.Preferences`, phone on the home screen (`screen_info` before: `com.apple.springboard`) | Settings opens | Ran. 1.6 s (includes opening the session). `{ok:true, app:{id:"com.apple.Preferences"}}`. Foreground afterwards: `com.apple.Preferences` (`screen_info` 3.6 s). |
| 2 | `app_launch` `com.apple.Preferences` again, already foreground | Succeeds, no restart | Ran. 0.2 s. `{ok:true, app:{id:"com.apple.Preferences"}}`. Foreground afterwards: `com.apple.Preferences`. |
| 3 | `app_launch` `com.apple.mobilesafari` | Safari opens | Ran. 0.3 s. `{ok:true, app:{id:"com.apple.mobilesafari"}}`. Foreground afterwards: `screen_info` answered `com.apple.Preferences` after **72.1 s**, so the page source Appium returned still belonged to Settings; Safari being in front was **not confirmed by this tool** (the probe document confirmed it with `mobile: activeAppInfo`). |
| 4 | `app_launch` `com.apple.Preferences` with Settings in the background | Settings comes forward | Ran. 0.3 s. `{ok:true, app:{id:"com.apple.Preferences"}}`. Foreground afterwards: `com.apple.Preferences`. Because case 3's reading was stale, this case does not by itself prove the app was in the background beforehand. |
| 5 | `app_launch` `com.example.notinstalled` | `APP_NOT_INSTALLED` | Ran. 0.2 s. `APP_NOT_INSTALLED`: "com.example.notinstalled is not installed on the iPhone", hint "Check the id with app_info." Foreground afterwards: `com.apple.Preferences`, unchanged. |
| 6 | `app_launch` `il.co.mizrahi-tefahot.mobilebank` (hyphen) | Refused before any request | Ran. 0.2 s. `INVALID_ARGUMENT` from `AppId.parse` (hyphens are not accepted yet); nothing was sent to the phone. |
| 7 | `app_launch` of an app that is stopped (not running) | Starts it | **Not run**: there is no way to stop an app from the MCP tools yet (`app_terminate` is the next phase) and a second Appium session was not opened by hand. The probe document records `launchApp` on a stopped app (D4, 1.24 s). |
| 8 | `app_launch` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.2 s. `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4799: fetch failed", hint names the Appium start command. |
| 9 | `app_launch` with the phone locked | `APP_CONTROL_FAILED` with the unlock hint | **Not run**: locking the phone from here would leave it locked, and this server never types a passcode. Covered by `appium-session.test.ts` with a fake; the real reply of a locked phone is still unknown (probe section H). |

Foreground reads through `screen_info` can lag the real foreground app on this phone (case 3; also the H36 finding). The phone was left on Settings.
