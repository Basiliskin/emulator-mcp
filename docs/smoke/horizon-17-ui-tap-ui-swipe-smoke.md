# Horizon 17 — ui_tap and ui_swipe smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1 (the only AVD on this machine), Address: emulator-5554, screen 1080x2400 (`adb shell wm size`)
Baseline ref: `refs/baselines/horizon-17` = `d0f099bd3abb7e8080abf04da161896c0fa81b8b`
App in front: `com.example.testapp.taptarget` (`tools/test-apk/build.sh --with-tap-target`), freshly installed and launched. Before the run the uiautomator dump shows `Tap me` at bounds `[0,210][420,336]`, label `taps: 0`, `Row 1` first at `[0,407][1080,617]`.

Build: `npm run build`, server spawned as `node dist/interface/main.js`, every call made over MCP stdio with an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Read-back after each call: `adb shell uiautomator dump` plus `adb exec-out cat`.

## Predictions (written before the first call)

| Call | Arguments | Predicted result | Predicted read-back |
|---|---|---|---|
| `tools/list` | — | 16 Tools, `ui_tap` 15th and `ui_swipe` 16th, after `screen_screenshot` | — |
| 1. `ui_tap` from a full-size screenshot | `screen_screenshot` with no `max_width` (shownSize = screenSize = 1080x2400); tap x=210 y=273 (centre of the button) with image 1080x2400, screen 1080x2400 | `ok: true`, `imagePoint {210,273}`, `screenPoint {210,273}` | label `taps: 1` |
| 2. `ui_tap` from a shrunk screenshot | `screen_screenshot` with `max_width: 540` (shownSize 540x1200); tap x=105 y=137 with image 540x1200, screen 1080x2400 | `ok: true`, `imagePoint {105,137}`, `screenPoint {210,274}` (137 x 2 = 274, inside the button's y range 210 to 336) | label `taps: 2` |
| 3. `ui_swipe` | start 500,1800 to end 500,800, image and screen both 1080x2400, `duration_ms` omitted | `ok: true`, `from {500,1800}`, `to {500,800}`, `durationMs 300` | first visible row moves from `Row 1` to about `Row 9` (the README says about 8) |
| 4. `ui_tap` outside the image | x=600 y=100 with image 540x1200 | `ok: false`, `INVALID_ARGUMENT`, hint naming the 0 to 539 range | label unchanged (`taps: 2`) |
| 5. `ui_tap` on a shut-down Device | after `device_shutdown`, same arguments as call 1 | `ok: false`, `DEVICE_NOT_BOOTED` | none; the emulator is booted again with `device_boot` afterwards |

Every call is expected well under 5 s except `device_shutdown` and `device_boot`. A mismatch on any row is recorded below as a mismatch, not corrected here.

## Results

All six predictions held; no mismatch. Raw output of the run is below (ANSI colour codes removed).

| Call | Raw result | Read-back | Elapsed |
|---|---|---|---|
| `tools/list` | 16 Tools, last three `screen_screenshot`, `ui_tap`, `ui_swipe` | — | — |
| `screen_screenshot` (no `max_width`) | `shownSize` 1080x2400, `screenSize` 1080x2400 | — | 268 ms |
| 1. `ui_tap` x=210 y=273, image 1080x2400 | `{"ok":true,"imagePoint":{"x":210,"y":273},"screenPoint":{"x":210,"y":273}}` | `taps: 0` to `taps: 1` | 85 ms |
| `screen_screenshot` (`max_width: 540`) | `shownSize` 540x1200, `screenSize` 1080x2400 | — | 237 ms |
| 2. `ui_tap` x=105 y=137, image 540x1200, screen 1080x2400 | `{"ok":true,"imagePoint":{"x":105,"y":137},"screenPoint":{"x":210,"y":274}}` | `taps: 1` to `taps: 2` | 96 ms |
| 3. `ui_swipe` 500,1800 to 500,800, `duration_ms` omitted | `{"ok":true,"from":{"x":500,"y":1800},"to":{"x":500,"y":800},"durationMs":300}` | first rows `Row 1`, `Row 2` to `Row 9`, `Row 10`; label still `taps: 2` | 387 ms |
| 4. `ui_tap` x=600, image width 540 | `isError: true`, `INVALID_ARGUMENT`, message `Invalid x: 600`, hint `x must be a whole number from 0 to image_width - 1 (539); pass points as …` | `taps: 2`, rows unchanged | 52 ms |
| `device_shutdown` | `state: shutdown` | — | 4,190 ms |
| 5. `ui_tap` on the shut-down Device | `isError: true`, `DEVICE_NOT_BOOTED`, message `Device Medium_Phone_API_36.1 is not running`, hint `call device_boot first` | — | 44 ms |
| `device_boot` | `state: booted`, Address `emulator-5554` | — | 22,734 ms |

The shrunk tap landed on the same button as the full-size tap: image point (105,137) became screen point (210,274), inside the button's bounds `[0,210][420,336]`, and the counter went up by one each time. The swipe shifted the list by 8 rows, as the test-app README says.

## Limits and device state left behind

- The tap and swipe points were computed by a script from the known sizes. Whether an MCP client rescales the Inline Image before a model sees it is not shown by this run and stays an open question.
- The swipe was tried once, with the default duration and with equal image and screen sizes; `duration_ms` given, and a swipe from a shrunk screenshot, were not run here (the unit tests cover the `duration_ms` argument reaching the use case).
- State changed: the emulator was shut down with `device_shutdown` and booted again with `device_boot` for call 5. When the ad hoc client closed, the server's exit cleanup stopped the emulator it had just booted, so it was left off; I started it again by hand with `emulator -avd Medium_Phone_API_36.1`, detached, after the run. `com.example.testapp.taptarget` is left installed; the app's counter and scroll position after the restart were not re-read.
- Screenshots folder `/tmp/emulator-mcp/screenshots`: 7 files before the run, 9 after (the two screenshots the run took).
