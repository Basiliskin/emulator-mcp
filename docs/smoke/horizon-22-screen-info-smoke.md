# Horizon 22 — screen_info smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1, Address: emulator-5554, API level 36 (Android 16), screen 1080x2400, booted by hand (not through `device_boot`).
Server build: `npm run build` at the working tree of horizon 22 (HEAD `37092fb` plus the uncommitted horizon-22 changes).
App: `com.example.testapp` (default test apk, already installed), plus the system Settings app.

## Method

Server spawned as `node dist/interface/main.js` and driven over MCP stdio by an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Each row is one `screen_info` call with `device: "emulator-5554"`, after the `adb shell` preparation named in the table.

## Predictions (written before the recorded run)

| Scenario | Preparation | Predicted result |
|---|---|---|
| 1 test apk, two calls | `am start -n com.example.testapp/com.example.testapp.MainActivity`, wait 2.5 s | `package` com.example.testapp, `activity` com.example.testapp.MainActivity, equal `screen_signal` in both calls |
| 2 Settings, two calls | `am start -a android.settings.SETTINGS`, wait 2.5 s | `package` com.android.settings, a Settings activity; `screen_signal` different from scenario 1, equal in both calls |
| 3 notification shade | `cmd statusbar expand-notifications` | `package` null, `activity` null, `ok:true`, `screen_signal` present (focus is NotificationShade) |
| 4 screen off | `input keyevent 26` | null/null with `ok:true` (mCurrentFocus=null) |
| 5 unknown device | `device: "emulator-9999"` | `DEVICE_NOT_FOUND` |

Honesty note: an identical first run was done minutes earlier as a dry run without written predictions (13:13:59 to 13:14:29 UTC); it showed the scenario 4 result below. Prediction 4 was therefore written after seeing it and is marked as a miss. The recorded run is the second one.

## Results

Recorded run, 13:14:37 to 13:15:09 UTC. `tools/list` returned 21 Tools, `screen_info` last:
`["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission","ui_type","screen_screenshot","ui_tap","ui_swipe","ui_dump","ui_tap_element","open_url","screen_wait_for_change","screen_info"]`

| Scenario | Client time | Raw result |
|---|---|---|
| 1 test apk a | 13:14:42.047 | `{"ok":true,"package":"com.example.testapp","activity":"com.example.testapp.MainActivity","screen_signal":"eb0d4a24c90708cdb7b9a6b2b02e4ba4980a937a09307fd488b3a8e1fd343d70"}` |
| 1 test apk b | 13:14:44.273 | same as above, `screen_signal` `eb0d4a24c90708cdb7b9a6b2b02e4ba4980a937a09307fd488b3a8e1fd343d70` |
| 2 Settings a | 13:14:49.200 | `{"ok":true,"package":"com.android.settings","activity":"com.android.settings.homepage.SettingsHomepageActivity","screen_signal":"ba6b53a3ee402c86304a55fffea8cce2c23cdf8de2fde50081d33732e15fa843"}` |
| 2 Settings b | 13:14:51.981 | same as above, `screen_signal` `ba6b53a3ee402c86304a55fffea8cce2c23cdf8de2fde50081d33732e15fa843` |
| 3 notification shade | 13:14:56.263 | `{"ok":true,"package":null,"activity":null,"screen_signal":"53369e7dbd25fc021a7cd91e1ca7af263fe53328e8ca98dd46b39dd11244adbc"}` |
| 4 screen off | 13:15:02.363 | `{"ok":false,"error":{"code":"UI_DUMP_FAILED","message":"The device did not return a UI tree","hint":"try again"}}` |
| 5 after wake (extra) | 13:15:07.687 | Settings package and activity again, `screen_signal` `ba6b53a3…15fa843` (equal to scenario 2) |
| 5 unknown device | 13:15:09.816 | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed emulator-9999","hint":"Call device_list to see available devices."}}` |

## Verdicts

- 1, 2, 3, 5 unknown device: confirmed. `screen_signal` is equal on an idle screen (both pairs) and differs across the test apk to Settings change.
- Null case: produced by the notification shade (null/null, `ok:true`, `screen_signal` present). The lock-screen Capture from the probe has the same NotificationShade shape.
- 4 screen off: miss. With the screen off, `ui_dump` fails, so `screen_info` returns `UI_DUMP_FAILED`, not null/null. The foreground read gives null there, but the tree read fails and the error propagates by design (success criterion 4). The agent should wake the device first.
- Waking the screen restores the previous screen with an equal `screen_signal`.

## Limits and device state left behind

- The app and the tree are two reads, app first; a screen change between them can make them disagree.
- One run per scenario; the idle check is two calls about 2 s apart.
- Screen off is reported as `UI_DUMP_FAILED`, not as a null result.
- Cleanup: HOME pressed, screen on. The emulator was left running, as found. The smoke client and logs live outside the repo.
