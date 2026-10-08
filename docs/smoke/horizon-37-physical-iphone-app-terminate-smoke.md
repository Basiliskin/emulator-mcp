# Horizon 37 — Physical iPhone app_terminate smoke run

Date: 2026-10-08
Status: **ran** for cases 1–4; cases 5 (locked phone) and 6 (app in the background) **not run**. Device "Sergey Phone" (iPhone 13 Pro), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build`) `node dist/interface/main.js` driven over MCP stdio from one client process (one Appium session for cases 1–4). Elapsed times are wall-clock around each call, measured by the driver script. "Foreground afterwards" is the `package` of a `screen_info` call made right after.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `app_terminate` `com.apple.Preferences`, Settings running in the foreground (`app_launch` 2.8 s, `screen_info` before: `com.apple.Preferences`) | Settings stops | Ran. 1.3 s. `{ok:true, app:{id:"com.apple.Preferences"}}`. Foreground afterwards: `com.apple.springboard` (`screen_info` 12.8 s). |
| 2 | `app_terminate` `com.apple.Preferences` again, app already stopped | Quiet success | Ran. 0.3 s. `{ok:true, app:{id:"com.apple.Preferences"}}`. Foreground afterwards: `com.apple.springboard` (`screen_info` 12.3 s), unchanged. |
| 3 | `app_terminate` `com.example.notinstalled` | Quiet success (Appium answers `false`, as for a stopped app) | Ran. 0.2 s. `{ok:true, app:{id:"com.example.notinstalled"}}`. Foreground afterwards: `com.apple.springboard` (`screen_info` 12.6 s), unchanged. |
| 4 | `app_terminate` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.2 s. `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4799: fetch failed", hint names the Appium start command. Nothing was sent to the phone; foreground not read. |
| 5 | `app_terminate` with the phone locked | `APP_CONTROL_FAILED` with the unlock hint | **Not run**: locking the phone from here would leave it locked (the probe's `mobile: lock` timed out, section H) and this server never types a passcode. Covered by `appium-session.test.ts` with a fake; the real reply of a locked phone is still unknown. |
| 6 | `app_terminate` on an app in the background | Stops it | **Not run**: the home button does not background an app on this phone (probe section B) and the only other route is a second app; case 1 covers a foreground app, and the probe (D1, 1.16 s) covers the same command. |

Not-installed ids cannot be told from stopped apps by `terminateApp` (the probe's E3), so case 3 succeeds by design. Foreground reads through `screen_info` took 12–13 s here, within the 30 s client limit. The phone was left on the home screen.
