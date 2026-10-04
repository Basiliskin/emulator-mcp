# Horizon 23 — wait focus pre-filter and volatile part smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1, Address: emulator-5554, API level 36 (Android 16), screen 1080x2400, booted by hand.
Server builds: **after** = `npm run build` at the working tree of horizon 23 (HEAD `a7685af` plus the uncommitted horizon-23 changes); **before** = `git archive HEAD` of `a7685af` built with `tsc` into a scratch folder outside the repo (the dump-only wait of horizon 21/22).
Apps: `com.example.testapp`, `com.example.testapp.textfield` (one full-screen EditText), and the system Settings app.

## Method

Each build is spawned as `node dist/interface/main.js` and driven over MCP stdio by an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Every scenario is one `screen_wait_for_change` call with `device: "emulator-5554"`; a trigger fires at a fixed delay after the call is sent. The same scenarios run against both builds on the same emulator and screen, several samples each, alternating build per sample. Raw Tool Result texts are in `src/infrastructure/android/__fixtures__/wait-prefilter-smoke.*`.

| Scenario | Screen before the call | Trigger | Call arguments |
|---|---|---|---|
| idle | text field app, field focused, settled 3 s | none | `timeout_ms: 5000`, `poll_interval_ms: 1000` |
| app switch | text field app, settled 3 s | `am start -a android.settings.SETTINGS` 2.2 s after the call is sent | `timeout_ms: 15000`, `poll_interval_ms: 1000` |
| in-screen change | text field app, field focused, settled 3 s | `input text a` 2.5 s after the call is sent (same focus) | `timeout_ms: 15000`, `poll_interval_ms: 1000` |
| screen_info | text field app, settled | none | one `screen_info` call, compared with the signal of a tree read by the server's own reader and signal function |

Timing model used for the predictions (measured in the probe: focus read 0.046 s, dump 2.07 s): the baseline is a focus read plus a dump, about 2.15 s; the loop then sleeps the poll interval and reads focus; if focus is unchanged it dumps (2.1 s) and compares.

## Predictions (written before the first call, 2026-10-04T15:55:02Z)

| Scenario | Build | Predicted `changed` | Predicted `waited_ms` |
|---|---|---|---|
| idle | after and before | `false` for the full timeout | about 5300 for both (baseline 2.15 s, sleep to 3.15 s, dump ends 5.3 s); between 5000 and 6500 |
| app switch | after | `true` | about 3200: the Settings launch is visible by the first poll at 3.15 s and the focus read alone detects it; if the launch lands after that poll the dump finds it instead and the result is about 5300. Range 3100 to 5500 |
| app switch | before | `true` | about 5300 (the first poll dump starting at 3.1 s sees Settings); range 5100 to 8500 |
| in-screen change | after and before | `true` | about 5300 for both (focus is the same, so the dump runs; no gain). Range 5100 to 8500 |
| screen_info | after | `ok:true` | `screen_signal` equal to the signal of a tree read by the server's reader and signal function on the same idle screen |

Expected saving for the app switch: about 2 s, which is one dump, not 40x. Same-focus changes, the notification shade and the lock screen (focus reads null/null) get no saving. A mismatch on any row is recorded below as a miss, not corrected here.

## Results

Run 15:55 to 16:04 UTC, one server per build, samples alternating after/before. Raw Tool Result texts with client times and trigger delays: `wait-prefilter-smoke.{idle,app-switch,in-screen-change}.{after,before}.jsonl` and `wait-prefilter-smoke.screen-info.jsonl` in `src/infrastructure/android/__fixtures__/`.

| Scenario | Build | Raw `waited_ms` per sample | Every `changed` |
|---|---|---|---|
| idle (5000 ms timeout) | after | 5199, 5181, 5202 | `false` |
| idle (5000 ms timeout) | before | 5139, 5074, 5090 | `false` |
| app switch | after | 3125, 3103, 3122, 3169, 3101 | `true` |
| app switch | before | 5120, 5122, 5051, 5100, 5113 | `true` |
| in-screen change | after | 5130, 5260, 5145 | `true` |
| in-screen change | before | 5130, 5172, 5135 | `true` |

screen_info against the baseline signal (three samples, idle text field app): the signal of a tree read by the server's own `AndroidUiTreeReader` and `screenSignalOf` was `756a1c3915570e77a9f658142dc475c7b9f219188aee0bc172591550f7436f8b` each time, and `screen_info` returned the same `screen_signal` each time, for package `com.example.testapp.textfield`.

## Before and after for app-switch detection

| | before (dump-only wait) | after (focus pre-filter) |
|---|---|---|
| `waited_ms`, 5 samples | 5051 to 5122, mean 5101 | 3101 to 3169, mean 3124 |

Saving: about 1980 ms per detection, roughly 39 percent of the old wait. It is a latency saving, not a 40x one. The focus read is about 45 times cheaper than a dump, but the wait still pays a baseline dump and one poll interval, so the call dropped from baseline + sleep + dump to baseline + sleep + focus read. Both sides were measured here on the same emulator, screen and trigger delay; neither is quoted from the plan.

## Where the speed-up does not apply

- Same-focus changes: the in-screen change scenario is 5130 to 5260 ms after and 5130 to 5172 ms before. Focus is unchanged, so the pre-filter falls through to the dump and gains nothing.
- Notification shade and lock screen read `null/null` focus, which counts as unchanged, so a change on those screens still costs a dump (the shade and lock were not re-run here; they are covered by the probe).
- Idle: the extra focus read each poll costs about 60 to 120 ms (after 5181 to 5202, before 5074 to 5139) and finds nothing. That is a small, real cost on screens that never change.
- The `waited_ms` includes the up-front baseline read, so a very short `timeout_ms` is dominated by it on both builds.

## Prediction check

One range missed, narrowly: app switch before measured 5051 to 5122 against a predicted range of 5100 to 8500, so the 5051 sample (and 5100 and 5113 are inside) sits 49 ms under the lower bound; the behaviour matched, the range was drawn too tight. All other rows held: app switch after 3101 to 3169 (predicted about 3200, range 3100 to 5500; the first poll caught the Settings launch every time), idle and in-screen change inside their ranges, screen_info signal equal to the baseline signal.

## Limits and device state left behind

- 3 to 5 samples per cell on one emulator; the volatile-part rule (clock and time ids in the shade) was not exercised here, only that a settled app screen gives a stable signal.
- The trigger was an `adb shell am start` / `input text` fired at a fixed delay; real agent actions land at other points in the poll cycle, so a launch that lands just after a poll waits for the next one (up to one more interval).
- The shade, lock and transient-null cases were not re-run.
- Cleanup: HOME pressed, Settings force-stopped, the text field app still has the letters typed by the run. The emulator was left running as found. The client script and logs live outside the repo.
