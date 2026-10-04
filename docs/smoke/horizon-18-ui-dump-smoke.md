# Horizon 18 — ui_dump smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1 (the only AVD on this machine), Address: emulator-5554, screen 1080x2400 (`adb shell wm size`)
Baseline ref: `refs/baselines/horizon-18` = `46002dde14478ef3542fed256e644ee4d0eeb3e3`
App in front: `com.example.testapp.taptarget` (`tools/test-apk/build.sh --with-tap-target`, `build/test-app-tap-target.apk`), uninstalled and freshly installed, launched. Before the run the uiautomator dump shows `Tap me` at bounds `[0,210][420,336]`, label `taps: 0`, `Row 1` first at `[0,407][1080,617]`.
Heavy screen: Settings home scrolled once (the screen recorded as "heavy" in `uiautomator-dump-probe.json`: 90 nodes, 34,733 bytes of XML, 12,737 bytes of compact JSON all kept per `horizon-18-xml-parsing-probe.md`). No heavier screen exists on this image without sign-in or a new install, so it is the largest tree measured, not a third-party stress case.

Build: `npm run build`, server spawned as `node dist/interface/main.js`, every call made over MCP stdio with an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Read-back where a state change is checked: a second `ui_dump` call.

## Predictions (written before the first call)

| Call | Arguments | Predicted result |
|---|---|---|
| `tools/list` | — | 17 Tools, `ui_dump` 17th (last), after `ui_swipe` |
| 1. `ui_dump` on the tap-target app | `{ device }` | `screenSize` `{1080,2400}` (equals `wm size`); `Tap me` (type `android.widget.Button`) at bounds `0,210,420,336`; `Row 1` at `0,407,1080,617`; `taps: 0` label; 21 elements; JSON about 2,542 bytes (probe record, all kept) |
| 2. `ui_dump` on Settings home | after `monkey -p com.android.settings` | at least one element with a non-empty `id` (a `com.android.settings:id/...` resource id); about 78 elements |
| 3. `ui_tap` from a dumped bound | centre of `Tap me` = x 210, y 273, `image_width`/`screen_width` 1080 and `image_height`/`screen_height` 2400 (the returned `screenSize`), then a second `ui_dump` | `ok: true`; second dump shows the label `taps: 1` |
| 4. `ui_dump` on the heavy screen | Settings home scrolled once (`input swipe`), one call | `ok: true`; about 90 elements (the probe record's Decision number; the live screen may differ by a few nodes because the scroll position differs between runs); JSON about 12.7 KB; elapsed about 2.3 s (dump step 2.0–2.3 s in `uiautomator-dump.timing.txt`, cat 0.03 s, `rm` and process start small) — well under the 30 s step limit and the 60 s client limit |
| 5. `ui_dump` on an unknown Device | `device: "No_Such_Avd"` | `ok: false`, `DEVICE_NOT_FOUND` |
| 6. `ui_dump` on a shut-down Device | after `device_shutdown` | `ok: false`, `DEVICE_NOT_BOOTED`, hint `call device_boot first` |

Every `ui_dump` call is expected under 4 s; the fast ones are the unknown-Device and shut-down calls (under 100 ms). A mismatch on any row is recorded below as a mismatch, not corrected here.

## Results

Five of the six rows held. Two differences from the predictions, both explained: the JSON byte counts include the `{"ok":true,` wrapper the server adds (about 10 bytes), and the heavy screen had 93 elements, not 90. Raw output of the run (ANSI colour codes removed); the client printed the parsed Tool Result text, `json_bytes` is the byte length of that text.

| Call | Raw result | Elapsed | JSON bytes |
|---|---|---|---|
| `tools/list` | 17 Tools, last three `ui_tap`, `ui_swipe`, `ui_dump` — `ui_dump` is 17th | — | — |
| 1. `ui_dump` tap-target | `ok`, `screenSize {1080,2400}`, 21 elements; `Tap me` `{"left":0,"top":210,"right":420,"bottom":336}` type `android.widget.Button` id `""`; `taps: 0` `0,336,1080,407`; `Row 1` `0,407,1080,617` | 2,174 ms | 2,552 (predicted about 2,542) |
| 3. `ui_tap` x=210 y=273, image and screen both 1080x2400 (the returned `screenSize`) | `{"ok":true,"imagePoint":{"x":210,"y":273},"screenPoint":{"x":210,"y":273}}` | 94 ms | 74 |
| 3b. `ui_dump` after the tap | 21 elements, the label element now reads `taps: 1` (`0,336,1080,407`), `Tap me` and `Row 1` unchanged | 2,292 ms | 2,552 |
| 2. `ui_dump` Settings home | `ok`, 78 elements, 64 with a non-empty `id`; first one `android:id/content` (`0,0,1080,2400`), others are `com.android.settings:id/…` resource ids | 2,179 ms | 11,022 (probe record: 11,012 for the Capture) |
| 4. `ui_dump` heavy (Settings scrolled once with `input swipe 500 1800 500 800 300`) | `ok`, `screenSize {1080,2400}`, 93 elements, 77 with a non-empty `id` | 2,214 ms | 13,189 |
| 5. `ui_dump` `No_Such_Avd` | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed No_Such_Avd","hint":"Call device_list to see available devices."}}`, `isError: true` | 59 ms | 153 |
| `device_shutdown` | `state: shutdown` | 2,159 ms | 140 |
| 6. `ui_dump` shut-down Device | `{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}`, `isError: true` | 47 ms | 137 |

Heavy-screen row against its prediction: predicted about 90 elements, about 12.7 KB, about 2.3 s; observed 93 elements, 13,189 bytes, 2,214 ms, `ok: true`. The element count differs from the probe record's Decision number (90) because the scroll position after one `input swipe` is not the same as in the Capture (the probe record notes the first count of the same screen varied between runs: 90 against 92); the JSON size grew in step (3 more nodes, about 450 bytes). The elapsed time of 2.2 s is about one dump step (the slowest recorded 2.152 s warm, 2.319 s on the recording run) plus `rm` and `cat`, far under the 30 s step limit and the 60 s client limit (the three adb calls together take about 2.2 s, 3.7% of 60 s).

The `ui_tap` at the centre of `Tap me` changed the label from `taps: 0` to `taps: 1`, shown by a second `ui_dump`, not a screenshot. `ui_dump` returned `id` `""` for the tap-target elements the app gives no id and `android:id/decor_content_parent`-style ids for the framework containers, so a non-empty id was proven on both the tap-target app (4 elements) and Settings (64).

Could not be reproduced / not run: nothing predicted was left unrun. The mid-boot shapes are covered by unit tests on the Captures, not run live here.

## Limits and device state left behind

- Rotation was not changed; every call was portrait, rotation 0, `screenSize` equal to `wm size`. Rotated screens are unproven.
- Very large third-party screens are unproven: the heaviest screen on this image without sign-in is Settings scrolled once, 93 elements and 13 KB of JSON.
- The `ui_dump` of a screen the device cannot read (a secure window) was not run; the description says it returns few or no elements.
- Cleanup, each followed by its check on the booted emulator:
  - dump file: `adb shell rm -f /sdcard/emulator-mcp-ui-dump.xml`, then `adb shell ls /sdcard/emulator-mcp-ui-dump.xml` printed `No such file or directory`.
  - variant app: `adb uninstall com.example.testapp.taptarget` printed `Success`, then `adb shell pm list packages | grep taptarget` printed nothing. (The variant was installed before this phase, from an earlier horizon, and is gone now because the phase contract says to uninstall it; `app_install` of `tools/test-apk/build/test-app-tap-target.apk` brings it back.)
  - Settings: `adb shell am force-stop com.android.settings`, then `adb shell pidof com.android.settings` printed nothing (exit 1). The HOME key was pressed afterwards.
- Emulator: the run ended with `device_shutdown` for call 6, and the repo gate `npm run check` was run in that state (no emulator running, as the guard asks) and exited 0. The emulator was then started again by hand with `emulator -avd Medium_Phone_API_36.1`, detached, because the server's exit cleanup stops an emulator it booted and none was booted by the server here; it was booted (`sys.boot_completed` 1, `wm size` 1080x2400) when the cleanup ran, as it was found at the start.
- Repo: the smoke client (`smoke18.mjs`), the `dist` folder (git-ignored) and all logs live outside the repo or in an ignored folder; `git status --porcelain` shows only the files this phase names plus the earlier phases' changes.
