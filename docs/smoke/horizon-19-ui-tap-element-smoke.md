# Horizon 19 — ui_tap_element smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1 (the only AVD on this machine), Address: emulator-5554, API level 36, screen 1080x2400. The emulator was started by hand before this run (not through `device_boot`), so the server's exit cleanup does not stop it.
Baseline ref: `refs/baselines/horizon-19` = `abfe33f00e644b0119d4d9bae30a40c128a74f89`
App for the text cases: `com.example.testapp.taptarget` (`tools/test-apk/build.sh --with-tap-target`, `build/test-app-tap-target.apk`), uninstalled and freshly installed, launched. Settings (`com.android.settings`) for the id cases.

Build: `npm run build`, server spawned as `node dist/interface/main.js`, every call made over MCP stdio with an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Selector values for the Settings cases are read from a `ui_dump` taken in the same run, not copied from fixtures. Effects are read back with `ui_dump`.

## Predictions (written before the first call)

| Call | Arguments | Predicted result |
|---|---|---|
| `tools/list` | — | 18 Tools, `ui_tap_element` 18th (last), after `ui_dump` |
| a. `ui_dump` on the tap-target app | `{ device }` | `Tap me` at `0,210,420,336`, label `taps: 0` |
| b. `ui_tap_element` by text | `{ device, text: "Tap me" }` | `ok: true`, `element.bounds` `0,210,420,336`, `screenPoint` `{x:210,y:273}` (floor centre); a second `ui_dump` reads `taps: 1` |
| c. `ui_tap_element` by id | Settings home; id `com.android.settings:id/search_bar_title` (unique, from a `ui_dump` at run time) | `ok: true`, `screenPoint` equal to the floor centre of that element's bounds in the dump; the screen changes (Settings search opens: the dump no longer shows the Settings home list) |
| d. `ui_tap_element` by text + id | back to Settings home; `text: "Notifications"`, `id: "android:id/title"` (both from the dump) | `ok: true`, `screenPoint` equal to the floor centre of its bounds; the screen changes to the Notifications page |
| e. `ui_tap_element` with a text that is not on screen | tap-target app in front, `text: "No such label 7f3"` | `ok: false`, `ELEMENT_NOT_FOUND`, hint naming `ui_dump`; a `ui_dump` after is identical to the one before (`taps: 1`) |
| f. `ui_tap_element` with a repeated id | Settings home, `id: "android:id/title"` | `ok: false`, `ELEMENT_NOT_UNIQUE`, message with the count (about 10) and at most 5 listed elements each with text, id and bounds; a `ui_dump` after still shows Settings home |
| g. unknown Device with an empty Selector | `{ device: "No_Such_Avd", text: "" }` | `ok: false`, `DEVICE_NOT_FOUND` (not `INVALID_ARGUMENT`, not a schema error) |
| h. known Device with an empty Selector | `{ device: "emulator-5554", text: "" }` | `ok: false`, `INVALID_ARGUMENT`, hint containing the Selector rule |

A mismatch on any row is recorded below as a mismatch, not corrected here.

## Results

Eight of eight rows held; no mismatch. Raw Tool Result text, copied from the client log (`ok:false` answers came back with `isError: true`). Each call took about 2.1 s (one `ui_dump` plus one `input tap`); the Device-lookup and Selector refusals took about 50 ms because they stop before any adb call.

| Call | Raw result |
|---|---|
| `tools/list` | 18 Tools, last three `ui_swipe`, `ui_dump`, `ui_tap_element`; `ui_tap_element` is 18th |
| a. `ui_dump` tap-target | 21 elements, `screenSize` 1080x2400; `Tap me` `{"left":0,"top":210,"right":420,"bottom":336}` type `android.widget.Button` id `""`; label `taps: 0` |
| b. `ui_tap_element` `{device, text:"Tap me"}` | `{"ok":true,"element":{"bounds":{"left":0,"top":210,"right":420,"bottom":336},"text":"Tap me","type":"android.widget.Button","id":""},"screenPoint":{"x":210,"y":273}}` |
| b'. `ui_dump` after | 21 elements, label now `taps: 1` |
| c. `ui_tap_element` `{device, id:"com.android.settings:id/search_bar_title"}` (Settings home, the only element with that id) | `{"ok":true,"element":{"bounds":{"left":189,"top":143,"right":578,"bottom":214},"text":"Search Settings","type":"android.widget.TextView","id":"com.android.settings:id/search_bar_title"},"screenPoint":{"x":383,"y":178}}` |
| c'. `ui_dump` after | 28 elements, first texts `Search settings`, `No recent search results` (the Settings home list with 78 elements is gone) |
| d. `ui_tap_element` `{device, text:"Notifications", id:"android:id/title"}` (both fields sent; the pair is unique on Settings home) | `{"ok":true,"element":{"bounds":{"left":221,"top":1214,"right":460,"bottom":1271},"text":"Notifications","type":"android.widget.TextView","id":"android:id/title"},"screenPoint":{"x":340,"y":1242}}` |
| d'. `ui_dump` after | 57 elements, first texts `Manage`, `App notifications`, `Notification history` (the Notifications page) |
| e. `ui_tap_element` `{device, text:"No such label 7f3"}` (tap-target app) | `{"ok":false,"error":{"code":"ELEMENT_NOT_FOUND","message":"No UI Element matches text \"No such label 7f3\"","hint":"Call ui_dump to see what is on screen; this Tool neither scrolls nor waits."}}` |
| e'. `ui_dump` before and after | both 21 elements, label `taps: 1` before and after; the two dumps are byte-identical (client compared the JSON) |
| f. `ui_tap_element` `{device, id:"android:id/title"}` (Settings home) | `{"ok":false,"error":{"code":"ELEMENT_NOT_UNIQUE","message":"10 UI Elements match id \"android:id/title\"; nothing was tapped. First 5: text \"Google\" id \"android:id/title\" [221,352][354,409]; text \"Network & internet\" id \"android:id/title\" [221,586][566,643]; text \"Connected devices\" id \"android:id/title\" [221,783][574,840]; text \"Apps\" id \"android:id/title\" [221,1017][318,1074]; text \"Notifications\" id \"android:id/title\" [221,1214][460,1271]","hint":"Give both text and id, or tap the centre of the wanted Bounds with ui_tap."}}` |
| f'. `ui_dump` before and after | both 78 elements, same first texts (`Search Settings`, `Google`, …); the two dumps are byte-identical |
| g. `ui_tap_element` `{device:"No_Such_Avd", text:""}` | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed No_Such_Avd","hint":"Call device_list to see available devices."}}` |
| g2. `ui_tap_element` `{device:"No_Such_Avd"}` (no Selector field at all) | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed No_Such_Avd","hint":"Call device_list to see available devices."}}` |
| h. `ui_tap_element` `{device:"emulator-5554", text:""}` | `{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"\"","hint":"Use give text, id, or both; each 1 to 500 characters; each must equal the UI Element's value exactly, case-sensitive; id is the full resource id as ui_dump returns it, for example android:id/title."}}` |

Screen Points against the dumps in the same run: `Tap me` `0,210,420,336` gives floor centre `(210, 273)`, the answer in b. `Search Settings` `189,143,578,214` gives `(383.5, 178.5)`, floored to `(383, 178)`, the answer in c. `Notifications` `221,1214,460,1271` gives `(340.5, 1242.5)`, floored to `(340, 1242)`, the answer in d. The tap counter went `taps: 0` to `taps: 1` in b' and stayed `taps: 1` across the refused call in e'.

Observation, not a mismatch: the INVALID_ARGUMENT hint in h reads "Use give text, id, or both; …" because the `SELECTOR_RULE` sentence starts with a verb and the hint prefixes `Use`. The text is still clear and the code and rule are correct; it is a wording nit in phase 1's rule string, left as is.

## Limits and device state left behind

- Rotation was not changed; every call was portrait, rotation 0. Off-screen centres and inverted Bounds are covered by unit tests only; the live screens used had none among the tapped elements.
- A tap's success means the device accepted the command; the effect was read back with a separate `ui_dump` each time.
- Cleanup: `adb uninstall com.example.testapp.taptarget`, `adb shell am force-stop com.android.settings`, then HOME pressed. The emulator was left running, as found.
- Repo: the smoke client and its log live in the session scratch folder outside the repo; `dist` is git-ignored.
