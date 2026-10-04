# Horizon 24 — extended app_info smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1, Address: emulator-5554, API level 36 (Android 16), already booted (not through `device_boot`).
Server build: `npm run build` at the working tree of horizon 24 (HEAD `a7685af` plus uncommitted horizon 23 and 24 changes).
Apps: `com.example.testapp` (default test apk), the system app `com.android.settings`, and the never-installed id `com.example.notinstalled`.

## Method

Server spawned as `node dist/interface/main.js` and driven over MCP stdio by an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Each row is one `app_info` call.

## Predictions (written before the recorded run)

Expected values come from the horizon 24 probe Captures and the test apk manifest, not from the Tool output.

| Scenario | Source of the expectation | Predicted result |
|---|---|---|
| 1 test apk | `dumpsys-package.testapp.stdout.txt` (`versionCode=0`, `versionName=null`); manifest declares neither | `installed:true`, `versionCode` 0, no `versionName` key |
| 2 Settings | `dumpsys-package.settings.stdout.txt` (`versionCode=36`, `versionName=16`) | `installed:true`, `versionCode` 36, `versionName` `"16"` |
| 3 absent app | `pm path` prints nothing for an unknown id | `ok:true`, `{ id, installed:false }`, no version keys |
| 4 unknown device | existing Tool behaviour | `DEVICE_NOT_FOUND` |
| 5 label | probe verdict: unsupported | no `label` and no `icon` key in any result; the manifest label `Test App` is not returned |

Honesty note: an identical dry run was done a minute earlier before these predictions were written to this file. It matched the predictions below; the recorded run is the second one.

## Results

Recorded run, 16:36:12 UTC. `tools/list` returned 21 Tools, `app_info` fifth.

| Scenario | Client time | Raw result |
|---|---|---|
| 1 test apk | 16:36:12.589 | `{"ok":true,"app":{"id":"com.example.testapp","installed":true,"versionCode":0}}` |
| 2 Settings | 16:36:12.726 | `{"ok":true,"app":{"id":"com.android.settings","installed":true,"versionCode":36,"versionName":"16"}}` |
| 3 absent app | 16:36:12.809 | `{"ok":true,"app":{"id":"com.example.notinstalled","installed":false}}` |
| 4 unknown device | 16:36:12.863 | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed emulator-9999","hint":"Call device_list to see available devices."}}` |

## Verdicts

- 1, 2, 3, 4: confirmed against the independent sources above.
- 5 label and icon: confirmed. No result carries `label` or `icon`; `grep -c 'label\|icon'` over the raw output is 0. The manifest label `Test App` is therefore not reachable through this Tool.
- The test apk has no `versionName`, so the key is omitted rather than null or empty.

## Limits

- Gaps recorded, with reasons in the probe doc: display name (text lives in resources.arsc; adb prints only a resource id for a non-literal label) and icon (only a resource id; the id-to-file mapping needs resources.arsc, and a guessed entry was binary AXML, not PNG).
- Icon delivery pipeline (artifact store, shrinker, adaptive-icon handling) is deferred: no adb-only icon route exists, so there is nothing to deliver.
- One run per scenario; two apps plus one absent id. Mid-boot is covered by the adapter tests on the probe Captures, not re-run here.
- Cleanup: nothing changed on the device; the emulator was left running, as found. The smoke client lives outside the repo.
