# Horizon 37 — Physical iPhone app_info smoke run

Date: 2026-10-08
Status: **ran** for cases 1–4; case 5 (locked phone) **not run**. Device "Sergey Phone" (iPhone 13 Pro), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build`) `node dist/interface/main.js` driven over MCP stdio. Cases 1 and 2 share one server process (the first call opens the Appium session); case 4 is a second process. Elapsed times are wall-clock around each call, measured by the driver script.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `app_info` `com.apple.Preferences` (first call, session opened) | installed true with a version | Ran. 2.14 s. `{"ok":true,"app":{"id":"com.apple.Preferences","installed":true,"versionName":"1"}}` |
| 2 | `app_info` `com.apple.Preferences` again, session cached | same answer | Ran. 0.73 s. `{"ok":true,"app":{"id":"com.apple.Preferences","installed":true,"versionName":"1"}}` |
| 3 | `app_info` `com.example.notinstalled` | installed false, not an error | Ran. 0.81 s. `{"ok":true,"app":{"id":"com.example.notinstalled","installed":false}}` |
| 4 | `app_info` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.18 s. isError true. `{"ok":false,"error":{"code":"APPIUM_UNAVAILABLE","message":"Appium did not answer at http://127.0.0.1:4799: fetch failed","hint":"Start Appium with \"appium --address 127.0.0.1 --port 4723\" and check APPIUM_URL (http://127.0.0.1:4799); see docs/physical-iphone-setup.md."}}` |
| 5 | `app_info` with the phone locked | `APP_CONTROL_FAILED` with the unlock hint | **Not run**: locking the phone from here would leave it locked (the probe's `mobile: lock` timed out, section H) and this server never types a passcode. Covered by `appium-session.test.ts` with a fake; the real reply of a locked phone is still unknown. |

Fields the phone did not return: `versionCode` (the Tool never returns it on the iPhone), display name, icon, size, install date, granted permissions. The Tool returns `versionName` from `CFBundleShortVersionString`; Settings reports `1`, which is what the phone says, not a value taken from its About screen. A system app such as Settings is found through the second `listApps` request (System), so a call for it costs two requests. An Android device was not part of this run; its answers are pinned by the unchanged `get-app-info` and `android-app-inspector` tests.
