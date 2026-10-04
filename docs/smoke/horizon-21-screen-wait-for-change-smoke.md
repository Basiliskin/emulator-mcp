# Horizon 21 — screen_wait_for_change smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1 (the only AVD on this machine), Address: emulator-5554, API level 36 (Android 16), screen 1080x2400, booted. The emulator was started by hand before this run (not through `device_boot`).
Server build: `npm run build` at the working tree of horizon 21 (HEAD `a711706` plus the uncommitted horizon-21 changes), rebuilt immediately before the run.
App: `com.example.testapp.delayedchange` (`bash tools/test-apk/build.sh --with-delayed-change`, `tools/test-apk/build/test-app-delayed-change.apk`). It shows `before change` and 5000 ms after `onCreate` replaces it with `after change`.

## Method

Server spawned as `node dist/interface/main.js` and driven over MCP stdio by an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Every scenario is one `screen_wait_for_change` call with `device: "emulator-5554"`; the client prints wall-clock start and end times. Reproducing without the script: send the same JSON-RPC `tools/call` by any MCP client.

Setup once: `adb install -r tools/test-apk/build/test-app-delayed-change.apk`.

| Scenario | Preparation | Call arguments | Delay before the call |
|---|---|---|---|
| 1 static screen | `adb shell am start -n com.example.testapp.delayedchange/com.example.testapp.MainActivity`, then wait 8 s so the change has happened | `timeout_ms: 3000`, `poll_interval_ms: 1000` | 8 s after launch |
| 2 delayed change | `adb shell am force-stop com.example.testapp.delayedchange`, then the same `am start` | `timeout_ms: 15000`, `poll_interval_ms: 1000` | called immediately after `am start` returns |
| 3 idle across a minute | app already showing `after change` (scenario 1 state) | `timeout_ms: 25000`, `poll_interval_ms: 2500` | started at wall-clock second 40 to 50 of a minute, so the window crosses the next minute boundary |

Timing model used for the predictions: a screen read (`uiautomator dump`) takes about 2.1 s; the baseline is read when the call starts; the loop then sleeps `min(poll, remaining)`, reads, compares, and returns when the deadline has passed, so the call can overshoot by one read.

## Predictions (written before the first call)

| Scenario | Predicted `changed` | Predicted `waited_ms` |
|---|---|---|
| 1 static screen | `false` | about 5100 (baseline ends 2.1 s, sleep to 3.0 s, last read ends 5.1 s); must be at most 6100 |
| 2 delayed change | `true` | about 8300 (the poll read ending at 5.2 s still shows `before change`; the read ending at 8.3 s shows `after change`); between 6000 and 9500, below the 15000 timeout |
| 3 idle across a minute | `false` (no false positive from a status-bar clock) | about 25100; between 25000 and 29600 |

A mismatch on any row is recorded below as a miss, not corrected here.

## Results

Raw Tool Result text from the client log. Client wall-clock times are UTC. `tools/list` returned 20 Tools with `screen_wait_for_change` last.

| Scenario | Client start → end | Call arguments | Raw result |
|---|---|---|---|
| 1 static screen | 12:42:41.740 → 12:42:46.854 | `timeout_ms: 3000`, `poll_interval_ms: 1000` | `{"ok":true,"changed":false,"waited_ms":5025}` |
| 2 delayed change | 12:42:47.468 → 12:42:55.736 | `timeout_ms: 15000`, `poll_interval_ms: 1000` | `{"ok":true,"changed":true,"waited_ms":8209}` |
| 3 idle across a minute | 12:43:42.909 → 12:44:10.007 | `timeout_ms: 25000`, `poll_interval_ms: 2500` | `{"ok":true,"changed":false,"waited_ms":27039}` |

Scenario 3 started at 12:43:42 and ended at 12:44:10, so the minute changed from 12:43 to 12:44 during the wait.

## Verdicts

- Scenario 1: predicted `changed` false, `waited_ms` about 5100 (at most 6100). Actual `changed` false, `waited_ms` 5025. Confirmed. It overshoots the 3000 ms timeout by 2025 ms, one read, as the description says.
- Scenario 2: predicted `changed` true, `waited_ms` about 8300 (6000 to 9500, below 15000). Actual `changed` true, `waited_ms` 8209. Confirmed: the first poll read (ending near 5.2 s) still showed `before change`, the second saw `after change`, so the detection waited one extra poll cycle after the 5 s delay.
- Scenario 3: predicted `changed` false, `waited_ms` about 25100 (25000 to 29600). Actual `changed` false, `waited_ms` 27039. Outcome confirmed, no false positive across the minute boundary; the number is a miss against the point estimate by 1939 ms (about one read longer than the timing model assumed; per-read durations were not logged), but inside the stated range.

No recorded default changed, so `decisions.md` is untouched.

## Limits and device state left behind

- Every `waited_ms` includes the baseline read plus the last read: the wait overshoots its timeout by up to one read (2 to 3 s here).
- Detection of a change is quantised to the poll cycle: the 5 s change was seen at 8.2 s with a 1 s poll interval.
- One run per scenario; the idle check covered a single minute boundary and the app's own screen, not a home screen or app with a clock.
- Cleanup: `adb uninstall com.example.testapp.delayedchange`, HOME pressed. The emulator was left running, as found.
- Repo: the smoke client and its log live in the session scratch folder outside the repo; `dist` is git-ignored.
