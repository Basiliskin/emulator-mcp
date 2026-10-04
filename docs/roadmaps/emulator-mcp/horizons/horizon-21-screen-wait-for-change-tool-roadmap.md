# Horizon 21 — screen_wait_for_change

## Summary

**🎯 What are we trying to achieve?** Add screen_wait_for_change as the twentieth MCP Tool: for a booted Android Device it takes a baseline Screen Signal, polls until the signal differs or a timeout passes, and reports which of the two happened. The probe that fixes the signal and a new test-apk variant that changes its own screen ship in the same horizon.

**🧠 Why does this change need to happen?** An agent that taps, types or opens a URL needs to know when the screen has reacted. Today it can only guess with a fixed pause, or read the whole screen again and compare by eye. This Tool lets the agent ask "tell me when something changed, or give up after N seconds".

**At a glance**
- Phases: 5
- Complexity: Medium (new polling behaviour; two phases need a real emulator operated by hand)
- Main risk: an idle screen can look "changed" because of the status-bar clock or a blinking cursor, so the wait would fire for nothing; the probe phase measures this before any code depends on it.
- Testing focus: fake clock and fake readers for the wait loop; a real-emulator probe and smoke with predictions written first

Planned with the full pipeline (analysis, repo discovery, decomposition, one rubric call, one critic pass). Sibling horizons: 19 (`ui_tap_element`), 20 (`open_url`).

## Implementation plan

### Order of work

```
Phase 1 — Add Delayed-Change App test variant
        ↓
Phase 2 — Measure Screen Signal stability on idle screen
        ↓
Phase 3 — Add Wait For Screen Change use case
        ↓
Phase 4 — Register screen_wait_for_change Tool
        ↓
Phase 5 — Test screen_wait_for_change on real emulator
```

```mermaid
graph TD
  add_delayed_change_test_app["Add Delayed-Change App test variant (add-delayed-change-test-app)"] --> measure_idle_screen_signal_probe["Measure Screen Signal stability on idle screen (measure-idle-screen-signal-probe)"]
  measure_idle_screen_signal_probe["Measure Screen Signal stability on idle screen (measure-idle-screen-signal-probe)"] --> add_wait_for_screen_change_use_case["Add Wait For Screen Change use case (add-wait-for-screen-change-use-case)"]
  add_wait_for_screen_change_use_case["Add Wait For Screen Change use case (add-wait-for-screen-change-use-case)"] --> register_screen_wait_for_change_tool["Register screen_wait_for_change Tool (register-screen-wait-for-change-tool)"]
  register_screen_wait_for_change_tool["Register screen_wait_for_change Tool (register-screen-wait-for-change-tool)"] --> smoke_screen_wait_for_change_on_emulator["Test screen_wait_for_change on real emulator (smoke-screen-wait-for-change-on-emulator)"]
  add_delayed_change_test_app["Add Delayed-Change App test variant (add-delayed-change-test-app)"] --> smoke_screen_wait_for_change_on_emulator["Test screen_wait_for_change on real emulator (smoke-screen-wait-for-change-on-emulator)"]
```

### Phase 1 — Add Delayed-Change App test variant

Technical ID: `add-delayed-change-test-app` · Test Fixtures · cross-cutting · blast radius small

**Goal** — Add a new tools/test-apk variant, the Delayed-Change App, that changes what its own screen shows a fixed few seconds after launch, so a wait that times out and a wait that succeeds can both be proven on a real emulator.

**Why** — A wait-for-change Tool can only be proven with a screen that is static for a known time and then changes by itself. The existing test-apk variants never change on their own, so a new one is needed before the probe or the smoke can show both outcomes.

**Changes**
- Add a --with-delayed-change case to the variant switch in build.sh: package com.example.testapp.delayedchange, output test-app-delayed-change.apk, java_src_dir src-delayed-change.
- Write src-delayed-change/MainActivity.java: show a single TextView with an initial label, then use Handler.postDelayed to replace the text with a different label after a fixed delay of a few seconds (a named constant). The new text must be visible in a uiautomator dump, which is the tree that ui_dump reads.
- Extend the usage string in build.sh and add one line to the README variant list that states the delay and both labels.
- Build the APK once locally with build.sh (explicit JAVA_HOME or TEST_APK_JAVA_HOME) and confirm the .apk file exists; the build output stays gitignored and is not committed.

**Files / areas**
- `tools/test-apk/build.sh`
- `tools/test-apk/src-delayed-change/MainActivity.java`
- `tools/test-apk/README.md`

**How to verify**
- Variant builds a valid signed APK: Run `tools/test-apk/build.sh --with-delayed-change` with JAVA_HOME set: exit code 0 and `ls tools/test-apk/test-app-delayed-change.apk` succeeds
- Screen text changes after a fixed delay: `grep -n postDelayed tools/test-apk/src-delayed-change/MainActivity.java` matches, and the delay is a named constant (e.g. `grep -nE 'static final .*DELAY'`) between roughly 2000 and 10000 ms
- README states delay and labels: `grep -n 'delayed-change' tools/test-apk/README.md` returns a line for the variant

**Done when** — build.sh --with-delayed-change produces test-app-delayed-change.apk from a committed src-delayed-change/MainActivity.java. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g5: tools/ is outside tsc, ESLint and Vitest, so npm run check is unaffected and still passes with no emulator; the .apk stays gitignored.

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Variant builds a valid signed APK | build.sh --with-delayed-change builds test-app-delayed-change.apk with package com.example.testapp.delayedchange from src-delayed-change. Scale: 10 = builds clean first try, package verified, usage updated; 8 = builds and package is right; below 6 = flag missing or APK not produced. | Run `tools/test-apk/build.sh --with-delayed-change` with JAVA_HOME set: exit code 0 and `ls tools/test-apk/test-app-delayed-change.apk` succeeds; `aapt2 dump badging tools/test-apk/test-app-delayed-change.apk \| grep package:` shows name='com.example.testapp.delayedchange'; `build.sh` with no or wrong flag prints a usage string that lists --with-delayed-change; `git status --short` shows the .apk is not tracked (gitignored) | Flag case added but java_src_dir still points at src-url-view, so the old activity is packaged; Package name copied from the url-view variant, so the APK collides with it when both are installed; Usage string not updated so the new flag is undiscoverable; APK committed to git | 7 |
| Screen text changes after a fixed delay | MainActivity shows one initial label, then replaces it with a different label after a named-constant delay of a few seconds using Handler.postDelayed. Scale: 10 = observed on emulator and delay constant named; 8 = source clearly does this; below 6 = change is not visible to uiautomator or delay is hard-coded inline. | `grep -n postDelayed tools/test-apk/src-delayed-change/MainActivity.java` matches, and the delay is a named constant (e.g. `grep -nE 'static final .*DELAY'`) between roughly 2000 and 10000 ms; The file defines two distinct label strings (initial and after-change); Install the APK on an emulator, launch it, run `adb exec-out uiautomator dump /dev/stdout`: initial label appears before the delay and the second label appears after it, and the first no longer does; The change is made on the main thread inside the Handler callback (no Thread.sleep) | The label is set in a background thread and crashes with CalledFromWrongThreadException; The new text is drawn on a Canvas or ImageView so it never shows in the uiautomator dump; The initial label is the same string as the changed one so no change occurs; Delay is 500 ms, too short to start a wait before it elapses | 7 |
| README states delay and labels | tools/test-apk/README.md lists the new variant with its delay and both labels matching the source. Scale: 10 = values exactly match the Java constants; 8 = line present and consistent; below 6 = absent or contradicting the source. | `grep -n 'delayed-change' tools/test-apk/README.md` returns a line for the variant; The initial label, changed label and delay number in that line each appear verbatim in src-delayed-change/MainActivity.java (`grep -F` each value) | README says 3 s but the constant is 5000 ms; README line lists the flag but no labels, so a smoke author cannot know what to look for | 6 |

Healer hint: If the APK builds but the text never changes in a uiautomator dump, check the Handler is created on the main Looper and the text is set on a real TextView rather than drawn custom.

</details>

### Phase 2 — Measure Screen Signal stability on idle screen

Technical ID: `measure-idle-screen-signal-probe` · Screen Observation · cross-cutting · blast radius small

**Goal** — Run the Idle Screen Probe on a real emulator, a control then the candidate Screen Signals (a digest of the ui_dump UI Tree, a digest of the screenshot pixels, both), and record in decisions.md which signal the wait uses and which Volatile Parts it must exclude.

**Why** — A Screen Signal that flips on an idle screen, for example because of the status-bar clock, makes the wait report a change that never happened. The discovery showed that ui_dump contains no system-UI nodes while screencap always includes the clock, so the signal is not assumed: this probe fixes it before any code depends on it.

**Changes**
- Write predictions (which signal will be stable, whether the pixel digest will flip across a minute boundary) into the probe JSON plannedBeforeRun block and the docs/smoke note before the first read.
- Run a scratch script kept OUTSIDE the repo against the hand-started emulator: take consecutive reads of an idle launcher screen and an idle settings screen, spanning at least one wall-clock minute boundary. For each read compute a digest of the ui_dump tree (via the existing ui_dump path), a whole-PNG digest (via screencap, not the file-writing screenshot tool) and both, plus a control that repeats the same read.
- Use the Delayed-Change App to confirm the chosen candidate does differ after the delay, so a stable signal that is blind to real change is rejected.
- Save results as screen-signal-idle-probe.json (same metadata and plannedBeforeRun shape as earlier probe fixtures) and a TSV timing file with one-read latency per signal.
- Append decisions.md lines in the format '- date | horizon 21 | decision — because evidence [fixture]' for: the chosen signal (or combination), the Volatile Part exclusion, and whether the UiElement type needs a change (only if the probe shows node dropping is required).
- Save the method of the scratch script in the docs/smoke note so the measurement can be repeated: the exact adb/Tool commands, the digest function (e.g. sha256 of the dump text or of the PNG bytes), the read count and spacing, and the minute boundary it spans.
- Also append decisions.md lines for the values the use case will implement, from the measured latencies: default and maximum timeout_ms and poll_interval_ms (maximum leaves room for one worst-case read under the 60 s client limit), and whether UI_DUMP_FAILED / SCREENSHOT_FAILED during a wait is retried within the deadline or fatal.

**Files / areas**
- `src/infrastructure/android/__fixtures__/screen-signal-idle-probe.json`
- `src/infrastructure/android/__fixtures__/screen-signal-idle-probe.timing.txt`
- `docs/smoke/horizon-21-screen-signal-idle-probe.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**
- Probe fixture parses and covers every candidate: `jq . src/infrastructure/android/__fixtures__/screen-signal-idle-probe.json` exits 0
- Chosen signal detects the real change: The fixture has a delayed-change section where the chosen signal's digest before the delay differs from the digest after it (compare the two values with jq)
- Timing file backs timeout and poll defaults: `test -s src/infrastructure/android/__fixtures__/screen-signal-idle-probe.timing.txt` and it has a header plus at least one row per signal (`awk -F'\t' 'NF>=2' <file> | wc -l` is at least 4) with numeric millisecond values
- Method is repeatable and scratch code stays out of src: `test -s docs/smoke/horizon-21-screen-signal-idle-probe.md` and it contains the digest function (`grep -nE 'sha256|createHash|shasum'`) and at least one adb or Tool command line in a code block

**Done when** — A committed screen-signal-idle-probe.json fixture and decisions.md lines that name the one Screen Signal the wait uses, its Volatile Part exclusion, the timeout and poll-interval defaults and ceiling, and the read-failure rule. Every check under *How to verify* passes its bar.

**Depends on** — Add Delayed-Change App test variant

**Guards**
- g4: the scratch script lives outside the repo and no console.log is added to src.
- g5: only fixtures, docs and decisions.md change; npm run check runs with no emulator.

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Probe fixture parses and covers every candidate | screen-signal-idle-probe.json is valid JSON with metadata, a plannedBeforeRun block, and per-read results for control, ui-tree digest, pixel digest and combined, on both launcher and settings screens. Scale: 10 = all signals, both screens, minute boundary spanned, control present; 8 = all present and parsable; below 6 = a candidate or screen missing. | `jq . src/infrastructure/android/__fixtures__/screen-signal-idle-probe.json` exits 0; `jq 'keys' <fixture>` includes plannedBeforeRun and the same metadata keys as an earlier probe fixture in the same directory (compare with `jq 'keys'` on that file); The fixture contains reads for a control plus ui-tree, pixel and both signals, for an idle launcher and an idle settings screen (check with jq or grep for each label); Timestamps in the reads span at least one wall-clock minute boundary (the HH:MM value changes between the first and last read); Each signal has at least 3 reads per screen so flipping can be observed | Only one idle screen measured, so a launcher widget clock flip is missed; All reads fall inside the same minute so the status-bar clock never changes and the pixel digest looks stable; Control repeat missing, so noise in the measurement itself is unquantified; The fixture contains a single read per signal | 7 |
| Chosen signal detects the real change | The fixture records that the Delayed-Change App was used and the chosen signal differs before versus after the delay while staying identical on idle reads. Scale: 10 = both facts shown with digests; 8 = both facts present; below 6 = no evidence of sensitivity. | The fixture has a delayed-change section where the chosen signal's digest before the delay differs from the digest after it (compare the two values with jq); For the signal named in the decisions.md horizon 21 line, all idle reads of the same screen carry one identical digest (`jq` unique count equals 1) or the Volatile Part exclusion that makes them identical is described and its digests are identical; A signal that was stable but showed no difference across the delay is marked rejected in the fixture | Chosen signal is stable on idle but never tested against the Delayed-Change App, so it may be blind to real change; Chosen signal is the pixel digest but its idle reads differ across the minute boundary, with no exclusion recorded; Predictions were written after the data (plannedBeforeRun timestamp later than the first read) | 7 |
| Timing file backs timeout and poll defaults | The timing TSV holds one-read latency per signal, and the default and maximum timeout_ms and poll_interval_ms lines in decisions.md are consistent with it, with the maximum leaving room for a worst-case read under the 60 s client limit. Scale: 10 = numbers derivable from the file with margin shown; 8 = consistent; below 6 = numbers contradict the timings. | `test -s src/infrastructure/android/__fixtures__/screen-signal-idle-probe.timing.txt` and it has a header plus at least one row per signal (`awk -F'\t' 'NF>=2' <file> \| wc -l` is at least 4) with numeric millisecond values; Run `grep 'horizon 21' docs/roadmaps/emulator-mcp/decisions.md`: lines name a default and a maximum for timeout_ms and for poll_interval_ms and a UI_DUMP_FAILED / SCREENSHOT_FAILED rule; Stated maximum timeout_ms plus the largest worst-case read in the TSV is under 60000; Default poll_interval_ms is not smaller than the median read latency in the TSV (so reads never overlap or pile up) | Max timeout_ms set to 60000, so one slow read after the deadline exceeds the client limit; Poll interval 100 ms while a ui_dump read takes about 900 ms; Read-failure rule line is absent so the use-case phase has nothing to implement | 7 |
| Method is repeatable and scratch code stays out of src | The smoke note contains the exact commands and digest function so another operator can repeat the measurement, and no probe script lands in the repo. Scale: 10 = copy-paste runnable; 8 = every step and function named; below 6 = prose only. | `test -s docs/smoke/horizon-21-screen-signal-idle-probe.md` and it contains the digest function (`grep -nE 'sha256\|createHash\|shasum'`) and at least one adb or Tool command line in a code block; The note states read count, spacing and the minute boundary spanned (`grep -niE 'minute\|spacing\|reads'`); `git diff --name-only HEAD` lists no scratch script (no new .ts/.js/.sh outside the four named files) and `git grep -n 'console.log' -- src` returns nothing new | Note says the digest is a hash of the dump but not which bytes (raw text vs trimmed JSON), so results are not reproducible; Scratch script committed under src/ or scripts/; Screenshots taken via the file-writing screenshot Tool so files were left on the device or host | 6 |

Healer hint: If the pixel digest flipped across the minute boundary, record the status-bar clock as a Volatile Part or pick the UI-tree digest, and confirm with the Delayed-Change App that the chosen signal still changes.

</details>

### Phase 3 — Add Wait For Screen Change use case

Technical ID: `add-wait-for-screen-change-use-case` · Screen Observation · cross-cutting · blast radius medium

**Goal** — Add the Wait For Screen Change slice: a pure rule that decides whether two Screen Signals differ, plus a use case that takes a Baseline when called, polls until a Screen Change or until the Wait Timeout, and returns a Wait Outcome.

**Why** — This is the behaviour of the Tool, kept free of adb and of the MCP layer so it can be tested with fakes. It is one small slice across layers, with a domain rule, a use case, and no new adapter because it reuses the existing UI-tree and screen-capture readers; no other phase here consumes the pieces separately.

**Changes**
- Add a pure domain function and type for Screen Signal comparison and for validating timeout_ms and poll_interval_ms (INVALID_ARGUMENT with a named rule constant, like the existing MAX_WIDTH_RULE style). Default signal: a digest of the UI Tree (UiTreeReader) with Volatile Parts excluded as the probe recorded; if the probe's decisions.md line names a different signal (pixels or both), implement that one instead. Do not hard-code the signal choice anywhere else.
- Add the use case: take the DeviceCatalog list first, then the UiTreeReader (or the ScreenCapturer, if the probe chose pixels), plus injected sleep and now functions (same function-injection pattern as the emulator booter; no Clock port) and an optional AbortSignal. Do not call the screenshot use case, which writes files.
- Implement the loop: read a Baseline at call start, then sleep a Poll Interval and read again, sequentially, checking the deadline and the AbortSignal between reads (an aborted wait stops polling and rejects by throwing the AbortSignal's own reason via signal.throwIfAborted(); no new ErrorCode is added). Return changed true with waited_ms on the first differing signal, or changed false with waited_ms when the Wait Timeout passes. A timeout is a normal Wait Outcome, not an error.
- Let DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED and COMMAND_TIMEOUT propagate unchanged. Implement and test the read-failure rule for UI_DUMP_FAILED and SCREENSHOT_FAILED mid-wait exactly as the probe phase recorded it in decisions.md.
- Write unit tests with a hand-written fake clock (sleep advances a counter) and fake readers: identical reads give unchanged, a differing poll gives changed, timeout at exactly the deadline, never polls forever, an aborted signal stops polling, device errors surface unchanged, volatile parts are ignored.
- Add the Screen Signal and Wait For Screen Change terms to GLOSSARY.md, and implement the timeout result shape and own-Baseline-at-call-start behaviour (record them as decisions.md lines here: they are design choices of this use case, not measurements). Also record one decisions.md line that an aborted wait rejects with the AbortSignal's reason and adds no ErrorCode, because cancellation is the MCP request's concern and the SDK does not answer a cancelled request.

**Files / areas**
- `src/domain/screen/screen-signal.ts`
- `src/domain/screen/screen-signal.test.ts`
- `src/application/wait-for-screen-change.ts`
- `src/application/wait-for-screen-change.test.ts`
- `GLOSSARY.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**
- Code follows the signal the probe chose: Read the horizon 21 signal line in decisions.md; if it says ui-tree the use case's constructor takes UiTreeReader and not ScreenCapturer, if pixels the reverse, if both then both (check `grep -n 'UiTreeReader\|ScreenCapturer' src/application/wait-for-screen-change.ts`)
- Polling loop outcome and timing semantics: Unit test: identical reads until the deadline return `{changed:false, waited_ms}` (resolves, not rejects) and the fake clock never exceeds deadline plus one poll interval
- Error propagation and input validation: Tests assert DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED and COMMAND_TIMEOUT surface with the same code and same error instance/message as thrown by the fake (use `rejects.toMatchObject({code})`)
- Layer purity and non-vacuous tests: `grep -n 'import' src/domain/screen/screen-signal.ts` shows no infrastructure, application, interface, fs or child_process; the compare function is deterministic with no Date.now or setTimeout (`grep -nE 'Date\.now|setTimeout'` returns nothing)

**Done when** — A WaitForScreenChange use case with a pure Screen Signal comparison rule, covered by passing unit tests that use a fake clock and fake readers. Every check under *How to verify* passes its bar.

**Depends on** — Measure Screen Signal stability on idle screen

**Guards**
- g1: the domain rule imports nothing from application, infrastructure or interface and uses no fs or child_process; any hashing is pure or node:crypto only.
- g2: the use case depends only on domain ports and injected functions and imports nothing from infrastructure.
- g4: the loop uses no console output.
- g5: tests use fakes only, so npm run check passes with no emulator.

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Code follows the signal the probe chose | The signal read and compared by the use case, and the Volatile Part exclusion, match the choice in screen-signal-idle-probe.json and its horizon 21 decisions.md line, defined in exactly one place. Scale: 10 = single point of definition and a test that pins it; 8 = matches the probe; below 6 = different signal or choice spread over several files. | Read the horizon 21 signal line in decisions.md; if it says ui-tree the use case's constructor takes UiTreeReader and not ScreenCapturer, if pixels the reverse, if both then both (check `grep -n 'UiTreeReader\\|ScreenCapturer' src/application/wait-for-screen-change.ts`); `grep -rn 'sha256\\|createHash' src` finds the digest computation in one module only; Volatile Part exclusion matches the probe's recorded list; a unit test feeds two reads that differ only in a volatile part and asserts the result is unchanged; Default timeout_ms, poll_interval_ms and their maximums in code equal the values in the decisions.md lines (`grep -n` each constant against the line); The use case does not call the screenshot use case (`grep -n 'screenshot' src/application/wait-for-screen-change.ts` has no import of it) | Implements the pixel digest because it is easier, though the probe chose the UI tree; Default timeout is 30000 in code while decisions.md says 20000; Volatile node filter duplicated in the use case and in the domain rule with different lists; Reuses the screenshot use case and leaves PNG files on disk on every poll | 7 |
| Polling loop outcome and timing semantics | The use case takes the Baseline at call start, sleeps then reads sequentially, and returns changed true or false with waited_ms; timeout is a normal outcome. Scale: 10 = every boundary tested; 8 = main paths and deadline boundary correct; below 6 = loop can run forever or timeout throws. | Unit test: identical reads until the deadline return `{changed:false, waited_ms}` (resolves, not rejects) and the fake clock never exceeds deadline plus one poll interval; Unit test: first differing read returns changed true with waited_ms equal to the fake clock elapsed at that read; Unit test: the Baseline read happens before the first sleep (assert read order from the fake reader call log); Reads are sequential: no Promise.all or overlapping reads (fake reader asserts at most one in flight); Pre-aborted and mid-wait aborted AbortSignal reject as cancelled and the fake reader call count stops growing | Loop condition uses `<` vs `<=` wrongly so a change landing exactly at the deadline is dropped, untested; Timeout throws an error instead of returning changed false; Abort checked only before the loop so a cancelled wait keeps polling to the deadline; Baseline taken after the first sleep, missing a change that happens quickly | 7 |
| Error propagation and input validation | Device errors pass through unchanged, read failures follow the probe's recorded rule, and invalid timeout_ms and poll_interval_ms raise INVALID_ARGUMENT with a named rule constant. Scale: 10 = each code asserted by code and rule name; 8 = each asserted; below 6 = any error path untested. | Tests assert DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED and COMMAND_TIMEOUT surface with the same code and same error instance/message as thrown by the fake (use `rejects.toMatchObject({code})`); UI_DUMP_FAILED (or SCREENSHOT_FAILED per the probe) mid-wait behaves as decisions.md says: if retried, a test shows a later good read still yields an outcome and that retries stop at the deadline; if fatal, a test shows rejection; Domain tests assert INVALID_ARGUMENT for zero, negative, non-integer, NaN, over-maximum timeout_ms, and poll_interval_ms greater than timeout_ms or below the minimum, naming the rule constant in the message; Boundary values (exactly the minimum and the maximum) are tested as accepted | Wraps DEVICE_NOT_BOOTED into a generic error so the agent loses the code; Only the happy invalid value (negative) is tested, so NaN or 0 slips through; Read-failure rule implemented as retry forever with no deadline check; poll_interval_ms larger than timeout_ms accepted, giving a single read and a misleading unchanged | 7 |
| Layer purity and non-vacuous tests | Domain rule is pure, application depends only on domain ports and injected functions, and tests assert results rather than only run. Scale: 10 = pure, fakes hand-written, every assertion on a value; 8 = pure and each failure path asserted; below 6 = tests that only check no throw. | `grep -n 'import' src/domain/screen/screen-signal.ts` shows no infrastructure, application, interface, fs or child_process; the compare function is deterministic with no Date.now or setTimeout (`grep -nE 'Date\.now\|setTimeout'` returns nothing); `grep -n 'import' src/application/wait-for-screen-change.ts` lists only domain modules and types; Every `it(` in the two test files contains an `expect` on a returned value, thrown code or fake call count (`grep -c 'it(' ` is at most `grep -c 'expect'` per file); Mutation spot check: change `!==` to `===` in the signal comparison, then `npx vitest run src/domain/screen` fails; GLOSSARY.md contains Screen Signal and Wait For Screen Change terms (`grep -n 'Screen Signal' GLOSSARY.md`) | Test calls execute and only asserts it resolves, never the changed flag; Fake clock sleep does not advance time, so the timeout test passes by throwing on a real timer; Domain rule imports node:child_process to run adb; Fake readers return the same object each call so a differing-poll test is vacuous | 7 |

Healer hint: If a timeout test hangs or passes vacuously, make the hand-written fake sleep advance the same counter that the injected now reads, and assert the returned waited_ms.

</details>

### Phase 4 — Register screen_wait_for_change Tool

Technical ID: `register-screen-wait-for-change-tool` · Screen Observation · interface · blast radius small

**Goal** — Register screen_wait_for_change as the twentieth MCP Tool, with a validated input schema, wired to the Wait For Screen Change use case, and update the tool-definitions test to twenty Tools.

**Why** — The use case is only reachable by agents once it is exposed as an MCP Tool. This is the same registration step every earlier Tool went through, and it is Android only because no iOS code exists.

**Changes**
- Add src/interface/mcp/wait-tools.ts: a factory taking Pick<WaitForScreenChange,'execute'> and returning defineTool with name screen_wait_for_change, snake_case zod inputs (device, optional timeout_ms, optional poll_interval_ms) and a description that states the timeout is a normal result with changed false.
- State in the description the two honest limits: the wait can overshoot its deadline by one read, and open_url followed by this wait can miss a change that already happened before the Baseline.
- Pass the request's cancellation signal from the Tool context into the use case so a cancelled request stops polling, and note that an adb command already running is not killed.
- Construct WaitForScreenChange in main.ts with the existing sleep and now functions and spread the new factory into createServer after the open_url tools.
- In tool-definitions.test.ts add the stub use case, rename the list test to twenty Tools, append screen_wait_for_change in order, and add a requiredArguments row (device) and a description-keyword row.
- Add src/interface/mcp/wait-tools.test.ts: the handler passes the exact device, timeout_ms and poll_interval_ms to execute, rejects a missing device and a non-numeric timeout through the zod schema, passes the request's abort signal through, and returns a changed:false outcome in the normal {ok:true,...} envelope.

**Files / areas**
- `src/interface/mcp/wait-tools.ts`
- `src/interface/mcp/wait-tools.test.ts`
- `src/interface/main.ts`
- `src/interface/mcp/tool-definitions.test.ts`

**How to verify**
- Tool listed twentieth with correct schema: `npx vitest run src/interface/mcp/tool-definitions.test.ts` passes and the test asserts length 20 with screen_wait_for_change last
- Description states result shape and limits: tool-definitions.test.ts has a description-keyword row for screen_wait_for_change and it passes
- Cancellation wired and no rule in the interface: wait-tools.ts passes the Tool context's signal into the use case execute call (`grep -n 'signal' src/interface/mcp/wait-tools.ts`)
- Handler tests assert delegation and errors: A test asserts the stub received `{device, timeout_ms, poll_interval_ms}` exactly as supplied (`toHaveBeenCalledWith`)

**Done when** — screen_wait_for_change appears as the twentieth Tool in the server's tool list, asserted by an updated tool-definitions.test.ts that passes. Every check under *How to verify* passes its bar.

**Depends on** — Add Wait For Screen Change use case

**Guards**
- g2: the interface layer imports the use case, never the reverse.
- g4: no console.log in the Tool or in main.ts wiring.
- g5: npm run check (strict tsc, eslint, vitest) passes with no emulator.

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Tool listed twentieth with correct schema | screen_wait_for_change is the twentieth Tool, appended after the open_url tools, with snake_case inputs device (required), timeout_ms and poll_interval_ms (optional). Scale: 10 = list, order, schema and wiring all asserted; 8 = count and order correct, schema validated; below 6 = not in the list or wrong input names. | `npx vitest run src/interface/mcp/tool-definitions.test.ts` passes and the test asserts length 20 with screen_wait_for_change last; The test's requiredArguments row for it equals ['device'] only; `grep -n 'screen_wait_for_change' src/interface/mcp/wait-tools.ts` shows defineTool and zod keys device, timeout_ms, poll_interval_ms, with the last two optional; src/interface/main.ts constructs WaitForScreenChange with the existing sleep and now functions and spreads the factory into createServer after the open_url tools | Count test renamed to twenty but the ordering list lacks the new name, so the test is out of sync; Input named timeoutMs (camelCase) while every other Tool uses snake_case; timeout_ms marked required so a plain wait with defaults fails validation; Factory exported but never spread into createServer so the server lists nineteen Tools | 7 |
| Description states result shape and limits | The Tool description tells an agent that a timeout is a normal result with changed false, that the wait can overshoot by one read, and that open_url followed by the wait can miss an earlier change. Scale: 10 = all three plus cancellation note, asserted by test; 8 = all three present; below 6 = any missing. | tool-definitions.test.ts has a description-keyword row for screen_wait_for_change and it passes; The description string in wait-tools.ts contains `changed` with false, a word about overshoot, and `open_url` (check with `grep -nE 'overshoot\|open_url\|changed' src/interface/mcp/wait-tools.ts`); Description does not claim an iOS Device is supported | Description says the Tool errors on timeout, contradicting the real result; Keyword row checks only the word 'screen' so dropping the limits would not fail the test; No mention of the open_url race so agents trust a wait started after open_url | 7 |
| Cancellation wired and no rule in the interface | The request's cancellation signal reaches the use case, and the interface holds no wait logic, only schema and delegation. Scale: 10 = signal pass-through asserted by a test; 8 = pass-through present and no logic; below 6 = signal dropped or polling logic in the Tool. | wait-tools.ts passes the Tool context's signal into the use case execute call (`grep -n 'signal' src/interface/mcp/wait-tools.ts`); A test (in tool-definitions.test.ts or a wait-tools test) calls the handler with an AbortSignal and asserts the stub use case received that same signal; wait-tools.ts contains no loop, sleep, digest or timeout comparison (`grep -nE 'while\|setTimeout\|createHash\|Date\.now' src/interface/mcp/wait-tools.ts` returns nothing); The interface imports the use case; `grep -rn 'interface' src/application/wait-for-screen-change.ts` has no import of it | Handler calls execute({device, timeout_ms}) and ignores the context signal, so a cancelled request keeps polling; Stub use case in the test ignores its arguments, so a handler that passes wrong args still passes; Defaults for timeout_ms applied in the Tool instead of in the use case | 7 |
| Handler tests assert delegation and errors | Tests prove the handler forwards parsed arguments, returns the use case's outcome unchanged, and rejects invalid input; they assert values, not just execution. Scale: 10 = args, result, invalid and error mapping asserted; 8 = args and result asserted; below 6 = only a smoke call. | A test asserts the stub received `{device, timeout_ms, poll_interval_ms}` exactly as supplied (`toHaveBeenCalledWith`); A test asserts the Tool result contains changed and waited_ms from the stub outcome; A test asserts a missing device or a non-number timeout_ms is rejected by the schema (`safeParse` success false or handler rejects); A stub throwing a domain error code is surfaced with that code, asserted by value | Stub returns an empty object and the test only checks no throw; Schema rejection tested with a value zod would accept, so it never fails; Optional args omitted case untested, so undefined is forwarded as null | 6 |

Healer hint: If the tool-definitions test fails on count or order, append screen_wait_for_change after the open_url tools in both the createServer spread and the expected-names list.

</details>

### Phase 5 — Test screen_wait_for_change on real emulator

Technical ID: `smoke-screen-wait-for-change-on-emulator` · Screen Observation · cross-cutting · blast radius small

**Goal** — Run screen_wait_for_change against a real emulator and the Delayed-Change App, and save the dated result with predictions written first, showing both a timed-out wait and a successful wait.

**Why** — Unit tests use fakes, so only a real run proves the Tool times out on a static screen, detects the delayed change, and does not fire on an idle screen. The smoke is a documented manual run in the same style as earlier horizons.

**Changes**
- Write predictions in the smoke doc before the first call: expected outcome and approximate waited_ms for each scenario.
- Build the server and drive it with an ad hoc MCP client script kept OUTSIDE the repo against the Delayed-Change App on a hand-started emulator.
- Scenario 1: wait on a static screen with a short timeout and expect changed false with waited_ms close to the timeout. Scenario 2: start the wait just before the app's delay elapses and expect changed true. Scenario 3: wait on an idle screen across a minute boundary to check for false positives.
- Record each result and the actual waited_ms, verdicts against predictions, and device state in the horizon-20 smoke doc shape (header, Method, Predictions, Results, Verdicts, Limits). Add a decisions.md line only if a result changes a recorded default.
- Record in the smoke doc the method of the scratch client script (the exact MCP calls, arguments and timings used per scenario) so the run can be repeated without the script.

**Files / areas**
- `docs/smoke/horizon-21-screen-wait-for-change-smoke.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**
- Three scenarios with real durations recorded: `test -s docs/smoke/horizon-21-screen-wait-for-change-smoke.md` and it has headings Method, Predictions, Results, Verdicts, Limits (`grep -nE '^#+ (Method|Predictions|Results|Verdicts|Limits)'` returns 5 lines)
- Predictions precede results and verdicts compare to them: The Predictions section lists three scenarios, each with an expected changed value and an approximate waited_ms
- Method repeatable and only docs changed: Method gives the tool name screen_wait_for_change with explicit device, timeout_ms and poll_interval_ms for every scenario, the APK install and launch commands, and the delay before each call

**Done when** — A committed docs/smoke/horizon-21-screen-wait-for-change-smoke.md that shows a timed-out wait, a successful wait and an idle-screen check with recorded durations. Every check under *How to verify* passes its bar.

**Depends on** — Register screen_wait_for_change Tool, Add Delayed-Change App test variant

**Guards**
- g4: the client script is outside the repo, so no console.log enters src.
- g5: only docs change; npm run check still passes with no emulator.

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Three scenarios with real durations recorded | The smoke doc records a timed-out wait, a successful wait and an idle-screen check, each with the call arguments and actual waited_ms. Scale: 10 = all three with exact calls and timings; 8 = all three with outcome and waited_ms; below 6 = a scenario missing or no numbers. | `test -s docs/smoke/horizon-21-screen-wait-for-change-smoke.md` and it has headings Method, Predictions, Results, Verdicts, Limits (`grep -nE '^#+ (Method\|Predictions\|Results\|Verdicts\|Limits)'` returns 5 lines); Results contain `changed: false` with a waited_ms within one poll interval plus one read of the requested timeout for the static-screen scenario; Results contain `changed: true` with a waited_ms smaller than the timeout for the delayed-change scenario; Results contain an idle-screen run spanning a minute boundary (start and end times show the minute changing) with the actual outcome stated; Each result has a numeric waited_ms (`grep -cE 'waited_ms[^0-9]*[0-9]+'` at least 3) | Success scenario started long before the app's delay elapsed, so changed true came from a timeout-length wait, not a timely detection; Idle scenario run for 20 seconds, never crossing a minute boundary, so a status-bar clock false positive is not tested; Results say 'worked' without any waited_ms values; Timed-out scenario used the Delayed-Change App after its change had already happened | 7 |
| Predictions precede results and verdicts compare to them | Each scenario has a numeric prediction (outcome and approximate waited_ms) and a verdict that compares the actual to it. Scale: 10 = every verdict cites both numbers and explains any miss; 8 = every scenario has prediction and verdict with numbers; below 6 = verdict without prediction. | The Predictions section lists three scenarios, each with an expected changed value and an approximate waited_ms; The Verdicts section has one line per scenario that includes both the predicted and the actual number or value; `git log --diff-filter=A --format=%H -- docs/smoke/horizon-21-screen-wait-for-change-smoke.md` returns a commit and the file's Predictions section is not empty; Any scenario whose actual outcome differs from the prediction is marked as a miss, not as confirmed | Prediction reads 'should work', with no numbers to compare; Idle-screen result showed changed true (false positive) yet the verdict says confirmed; Verdict lists only the actual values so a reader cannot check against the prediction | 7 |
| Method repeatable and only docs changed | The Method section lets another operator redo each scenario without the scratch client, and only the smoke doc (and a decisions.md line if a default changed) is committed. Scale: 10 = exact MCP calls, arguments and timings per scenario plus emulator state; 8 = calls and arguments per scenario; below 6 = prose only. | Method gives the tool name screen_wait_for_change with explicit device, timeout_ms and poll_interval_ms for every scenario, the APK install and launch commands, and the delay before each call; Doc records device state (emulator name, Android version, booted) in the header; `git diff --name-only <phase base>..HEAD` lists only docs/smoke/horizon-21-screen-wait-for-change-smoke.md and optionally docs/roadmaps/emulator-mcp/decisions.md; no client script and no change under src; `npm run check` still passes (guard) with no emulator running | Method says 'ran the client script' without listing the calls, so the run cannot be repeated; The MCP client script committed under scripts/ or src/; Run was done against a different build than HEAD (server not rebuilt after registration) and the doc does not state which; Limits section omits the one-read overshoot seen in the results | 6 |

Healer hint: If the successful-wait scenario reports changed false, start the wait a second or two before the app's delay elapses on a freshly launched app and use a timeout that comfortably exceeds the remaining delay.

</details>

## Discovery findings

| Area | Finding | File | Implication |
|---|---|---|---|
| guard g1/g2/g3: layer boundaries for the new slice | eslint.config.js blocks domain->application/infrastructure/interface and node child_process/fs, and application->infrastructure/interface/fs/child_process. Slice pattern: domain port in src/domain/<x>/ (src/domain/ui/ui-tree-reader.ts `UiTreeReader.read(device: BootedDevice): Promise<UiTree>`, src/domain/screen/screen-capturer.ts `ScreenCapturer.capture(device): Promise<Uint8Array>`), use case in src/application/ taking `catalogs: readonly DeviceCatalog[]` first, adapter in src/infrastructure/android/. | eslint.config.js | The Screen Signal comparison rule goes in src/domain (pure). The wait use case goes in src/application and depends only on domain ports (UiTreeReader and/or ScreenCapturer) plus injected sleep/now functions. Check whether g2 bans node:crypto in application (it names only child_process and fs); hashing is done in a pure domain function or an infrastructure adapter. PNG decoding or XML stays in infrastructure. |
| guard g4: no console.* in the loop or smoke code | no-console is an error except console.error, because stdout carries the MCP protocol. |  | The wait loop must not log with console.log. |
| guard g5: gate must pass with no emulator | `npm run check` (strict tsc --noEmit, eslint, vitest run) is the gate. tools/ is not checked by tsc, ESLint or Vitest. tools/test-apk/build is gitignored, so APKs are not committed; only build.sh, the Java source dir and README are. |  | Unit tests for the wait use case use a fake clock and fake readers and never touch adb. 'Built and committed' for the APK variant means committing the new src-<name>/MainActivity.java, the build.sh case and the README line, not the .apk. |
| Clock and timing abstractions | There is no Clock class and no fake clock. The pattern is plain function injection: main.ts defines `const sleep = (ms) => new Promise(r => setTimeout(r, ms))` and `const now = () => Date.now()` and passes `{sleep, now, pollIntervalMs, ...Timeout}` to AndroidEmulatorBooter and AndroidEmulatorStopper (tested in android-emulator-booter.test.ts). FileScreenshotStore also takes `now`. | src/interface/main.ts | The wait use case takes `sleep` and `now` as injected functions; the test fake clock is a hand-written pair (a counter that sleep advances). main.ts already has both in scope. No new Clock port (YAGNI). |
| Reusable ports for the two candidate signals | UiTreeReader.read returns UiTree {screenSize, elements: UiElement[]}; AndroidUiTreeReader runs `rm -f`, `uiautomator dump /sdcard/emulator-mcp-ui-dump.xml`, then `exec-out cat`. UiElement is only {bounds, text, type, id}; src/infrastructure/android/ui-tree-xml-parser.ts (~lines 40-41) maps only class and resource-id and DROPS the `package` attribute. No node dropping exists: ui_dump returns every node. ScreenCapturer.capture returns raw PNG bytes via `adb.execOut(['screencap','-p'])`. src/application/take-screenshot.ts also saves a file via ScreenshotStore, which a wait loop must NOT do on every poll. | src/infrastructure/android/ui-tree-xml-parser.ts | Dropping systemui nodes by package is impossible without adding `package` to UiElement (changes ui_dump output and horizon 18 tests); alternatives: exclude by resource id prefix or top bounds. The probe decides. For pixels call ScreenCapturer.capture directly (not TakeScreenshot) and hash with node:crypto; prefer the tree or a whole-PNG hash over cropping (needs a decoder). |
| Measured read latency | uiautomator-dump.timing.txt: dump step about 2.0-2.15 s on heavy and settings screens; cat step 0.03-0.04 s. screencap.timing.txt: exec-out screencap -p 0.66-0.77 s. Timing-file format: TSV `scenario wall_clock_s command` with a `Limits:` footer. Horizon 18 kept the 30 s Adb default for ui_dump. |  | One tree poll is about 2.1 s, one pixel poll about 0.7 s, so effective poll period is latency plus sleep; a wait can overshoot its deadline by one read (about 2-3 s typical, worst case 30 s if adb hangs). The probe adds a timing file in the same TSV shape. |
| Adb timeout handling | src/infrastructure/android/adb.ts: `config.commandTimeoutMs` is 30_000 set in main.ts. `Adb.run(args, timeoutMs = commandTimeoutMs)` has a per-call override only for install. `runBytes` (execOut: screencap and cat) has NO override. CommandRunner rejects with DomainError COMMAND_TIMEOUT. DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, COMMAND_TIMEOUT, ADB_NOT_FOUND are DomainErrors that already propagate through runTool unchanged; the dump-fail path throws UI_DUMP_FAILED with hint 'try again'. | src/infrastructure/android/adb.ts | Per-poll timeouts cannot be shortened without changing Adb; state worst-case overshoot in the contract. The loop must not swallow device errors; decide explicitly whether UI_DUMP_FAILED / SCREENSHOT_FAILED mid-wait are transient (retry) or fatal. |
| Error taxonomy and iOS handling | src/domain/shared/errors.ts ErrorCode union: ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, APP_INSTALL_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED, ELEMENT_NOT_FOUND, ELEMENT_NOT_UNIQUE, URL_NOT_HANDLED. UNSUPPORTED_ON_IOS_SIMCTL is NOT in the code; it appears only in docs/emulator_mcp.md. No iOS code exists in src/: the only DeviceCatalog is Android, and no existing UI tool returns an iOS-unsupported error. | src/domain/shared/errors.ts | The analysis criterion 'iOS returns UNSUPPORTED_ON_IOS_SIMCTL' has no mechanism to reuse and iOS is out of scope: drop it. Do not invent an iOS adapter or error code. |
| Tool definition, registration and count test | Tools are built by `defineTool({name, description, inputShape: zod raw shape, run(input, {signal})})` in src/interface/mcp/*-tools.ts, one factory per file taking `Pick<UseCase,'execute'>` (dump-tools.ts, url-tools.ts). main.ts spreads each factory into createServer([...]) (last: `...urlTools({ openUrl: new OpenUrl([catalog], urlOpener) })`). src/interface/mcp/tool-definitions.test.ts has realDefinitions() with vi.fn use cases, `it('lists the nineteen Tools in the order agents see them')` with an ordered array ending 'open_url', a requiredArguments test, and an it.each of description keyword assertions. Zod inputs are snake_case (max_width, duration_ms). | src/interface/mcp/tool-definitions.test.ts | New <wait>-tools.ts, a new application use case, main.ts wiring; in tool-definitions.test.ts add the stub, rename to 'twenty', append 'screen_wait_for_change', add requiredArguments ['device'] and a description-keyword row. Optional timeout_ms / poll_interval_ms use zod .optional() and are validated in a domain value object (INVALID_ARGUMENT with a rule constant like MAX_WIDTH_RULE / URL_RULE). |
| Long-running calls and MCP client timeout | createServer passes `extra.signal` (request cancellation AbortSignal) to definition.run as context.signal; server.test.ts tests it. No existing Tool consumes the signal. No progress notifications. Decisions cite 'the 60 s MCP client limit' (install timeout 35_000 under 60 s) and say no progress mode is needed. | src/interface/mcp/server.ts | The Tool can pass context.signal into the use case so a cancelled request stops polling, but the in-flight adb child is not killed (CommandRunner has no signal option); document that. Hard ceiling stays under 60 s including one worst-case read. |
| Spec text for screen_wait_for_change | docs/emulator_mcp.md has NO mention of screen_wait_for_change; only ui_wait_for (~line 184, ~1817, ~1958) and config `timeouts: { boot_ms: 120000, command_ms: 30000, ui_wait_ms: 10000 }` (~1676). | docs/emulator_mcp.md | There is no spec to conflict with; the design is new and recorded in decisions.md. ui_wait_ms 10 s is the nearest default-timeout precedent. Keep scope away from ui_wait_for. |
| Horizon 20 smoke: does open_url return before the app draws | docs/smoke/horizon-20-open-url-smoke.md records open_url calls taking 60-110 ms (device accepted the intent); read-back was a separate ui_dump (about 2.1 s) and always showed the new URL. Returns-before-draw is inference, not an observed fact. | docs/smoke/horizon-20-open-url-smoke.md | With a baseline taken when the wait starts, open_url then wait can miss a change that already happened; document in the Tool description, optionally measure in the smoke using the url-view variant. |
| tools/test-apk variant layout and build.sh | tools/test-apk/build.sh has a `case "$variant"` with default, --no-launcher, --with-permission, --with-text-field, --with-tap-target, --with-url-view. Each sets package (com.example.testapp.<suffix>), out_name, strip_launcher, add_permission, java_src_dir (src-<x>). Java is compiled `javac --release 8` and d8 reads classes/com/example/testapp/*.class, so every variant's class is in package com.example.testapp. Toolchain build-tools 36.1.0, platform android-36, JAVA_HOME defaults to Android Studio JBR (override TEST_APK_JAVA_HOME). javac stderr goes to /dev/null so compile errors are silent. Existing url-view MainActivity is a single TextView. | tools/test-apk/build.sh | New variant needs a case line (e.g. --with-delayed-change, package com.example.testapp.delayedchange, out_name test-app-delayed-change.apk, java_src_dir src-delayed-change), src-delayed-change/MainActivity.java using Handler.postDelayed to change a TextView's text after a fixed delay, an updated usage string and a README line. The smoke verifies the APK exists. |
| Probe and smoke-doc conventions | Probe fixtures live in src/infrastructure/android/__fixtures__/ as `<tool>-<topic>-probe.json`, `*.timing.txt` TSV and raw Captures. The probe JSON starts with metadata (capturedAt, apiLevel, avd 'Medium_Phone_API_36.1', address 'emulator-5554', command, readBack) and a `plannedBeforeRun` block with `writtenBeforeAnyRowAt`, then per-row results with a rule.basis field. Human-readable probes live in docs/smoke/ (header: Date, Host, Baseline ref refs/baselines/horizon-N, Input, Scratch folder kept OUTSIDE the repo). Smoke docs docs/smoke/horizon-NN-<tool>-smoke.md: header, Method (build, `node dist/interface/main.js` driven by an ad hoc MCP SDK StdioClientTransport client in the scratch folder), Predictions before the first call, Results, Verdicts, Limits and device state. The emulator is hand-started. | src/infrastructure/android/__fixtures__ | The probe is saved as screen-signal-idle-probe.json plus a timing file in __fixtures__ and a short docs/smoke doc; the smoke doc copies the horizon-20 shape with predictions first. Probe/smoke client scripts stay out of the repo. |
| Idle volatility evidence | Committed Captures show no systemui nodes: success-settings.stdout.txt has 78 nodes, all package="com.android.settings", zero com.android.systemui hits. uiautomator dump of the active window apparently excludes the status bar on this device; a screencap always includes the status bar and clock. | src/infrastructure/android/__fixtures__/uiautomator-cat.success-settings.stdout.txt | Strong prior that the ui_dump tree is already stable against the clock and a whole-PNG pixel hash would flip every minute; the probe must verify across a minute boundary and on a launcher screen. Possibly no node dropping is needed, which removes the UiElement change. Do not hard-code the signal before the probe. |
| Memory files and glossary | GLOSSARY.md (repo root) has Capture (~line 63) but no Screen Signal term. decisions.md and discoveries.md are modified but uncommitted (compaction); blockers.md ~lines 112/114 hold this horizon's open questions. | GLOSSARY.md | Append decisions, never rewrite; add Screen Signal and Wait For Screen Change to GLOSSARY.md; decision line format `- YYYY-MM-DD \| horizon 21 \| <decision> — because <evidence> [fixture-name]`. |

## Repo guards this plan works under

| Id | Enforces | Where |
|---|---|---|
| g1 | Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | eslint.config.js |
| g2 | Files under src/application may not import from src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | eslint.config.js |
| g3 | Files under src/infrastructure may not import from src/interface (no-restricted-imports). | eslint.config.js |
| g4 | console.* is an error everywhere except console.error, because stdout carries the MCP protocol (no-console); type-aware typescript-eslint recommended rules also apply. | eslint.config.js |
| g5 | npm run check (strict tsc --noEmit, eslint, vitest run) must pass with no emulator running. | package.json (scripts.check) + docs/roadmaps/emulator-mcp/decisions.md |

## Out of scope

- iOS support: iOS UI tools return UNSUPPORTED_ON_IOS_SIMCTL until an iOS UI backend exists.
- ui_wait_for (selector-based) and ui_assert: different Tools with different semantics.
- screen_info and device_demo_mode: each has its own horizon in the agreed build order.
- Returning the new screen or a diff of what changed: the agent follows up with screen_screenshot or ui_dump.
- An agent-supplied baseline or hash token: adds API surface before there is demand.
- Pixel-exact visual diffing, ignore-region arguments, similarity thresholds: speculative (YAGNI).
- Server progress notifications, a cancellation protocol or streaming results: horizon 2 decided no progress mode is needed.
- Boot port and Ownership refactoring: opens when a horizon touches device lifecycle; carried in the brief.
- A new eslint rule forbidding image/XML/zlib imports outside src/infrastructure: separate decision.
- Older open questions (ui_type clipboard paste, uninstall refusal text, real .apk install timing, monkey exit 137, logcat output, configurable artifacts_dir, partial .png, root bounds under rotation, client Inline Image rescaling).
- Changing open_url, ui_dump or screen_screenshot contracts: may be reused, not altered.
- A new third-party dependency for hashing or image comparison (node:crypto is acceptable).
- iOS error code and adapter for screen_wait_for_change — iOS is out of scope; the error code does not exist and no iOS code exists
- Adding the package attribute to UiElement — changes ui_dump output; only needed if the probe shows the tree is volatile (later horizon)
- A new Adb per-command timeout override — changes Adb; worst-case overshoot is documented instead
- An agent-supplied baseline token or a diff of what changed — adds API surface without demand
- Pixel cropping or ignore-region arguments — needs an image decoder; speculative
- ui_wait_for, screen_info, device_demo_mode — separate Tools with their own horizons
- A Clock port — sleep/now function injection is the existing pattern
- An eslint rule banning image/XML imports outside src/infrastructure — separate decision
- Server progress notifications and killing the in-flight adb child on cancel — CommandRunner has no signal option; documented only

## Success criteria

- Done and correct means all of the following are observable. (1) A committed idle-screen probe, with a control and then the candidate signals (ui_dump tree, screenshot pixels, both), records how stable each is across consecutive reads of an idle screen, plus one-read latency. A decisions.md entry fixes the signal and the exclusion of clock and cursor blink from that evidence. (2) decisions.md records the timeout result shape, baseline policy, and default and maximum timeout and poll interval, each backed by evidence or an explicit assumption; the ceiling sits below the MCP client request timeout (about 60 s) and leaves room for per-read adb timeouts. (3) A pure Screen Signal comparison rule has unit tests with faked reads (identical = unchanged, differing = changed, volatile parts excluded). A Wait For Screen Change use case has unit tests with a fake clock and fake screen readers: returns changed on the first differing poll, times out exactly at the deadline, never polls forever, surfaces device errors (DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, COMMAND_TIMEOUT) unchanged, and reuses existing screenshot and/or ui_dump ports without duplicating command building. (4) screen_wait_for_change is registered as the twentieth Tool with a validated input schema and the normalized envelope; the count in tool-definitions.test.ts is updated; The Tool is Android only (no iOS code or error code exists). (5) A new tools/test-apk variant changes its own screen after a fixed delay, builds via build.sh, and is committed. (6) A real-emulator smoke saved under docs/smoke/horizon-21-screen-wait-for-change-smoke.md with predictions written before the run shows a timed-out wait on a static screen, a wait started just before the delay that returns changed, an idle-screen false-positive check, and recorded wait durations. (7) Gates pass with no emulator running: strict tsc, eslint including layer boundaries, unit tests.
- Add Delayed-Change App test variant: build.sh --with-delayed-change produces test-app-delayed-change.apk from a committed src-delayed-change/MainActivity.java.
- Measure Screen Signal stability on idle screen: A committed screen-signal-idle-probe.json fixture and decisions.md lines that name the one Screen Signal the wait uses, its Volatile Part exclusion, the timeout and poll-interval defaults and ceiling, and the read-failure rule.
- Add Wait For Screen Change use case: A WaitForScreenChange use case with a pure Screen Signal comparison rule, covered by passing unit tests that use a fake clock and fake readers.
- Register screen_wait_for_change Tool: screen_wait_for_change appears as the twentieth Tool in the server's tool list, asserted by an updated tool-definitions.test.ts that passes.
- Test screen_wait_for_change on real emulator: A committed docs/smoke/horizon-21-screen-wait-for-change-smoke.md that shows a timed-out wait, a successful wait and an idle-screen check with recorded durations.

## Alignment preview

The user chose: probe first to fix the signal; build a self-changing test app variant. At the preview they asked for three fixes, applied before rubrics: an abort signal checked between polls, the UI tree as the stated default signal with a fallback to the probe's decision, and the scratch-script methods written into the smoke notes.

## Quality gate

Full path, one critic pass. 0 blockers. 1 major (an aborted wait had no defined rejection shape; healed: it rejects with the AbortSignal's own reason, no new ErrorCode). 1 minor fixed (Tool phase now plans its handler tests). Remaining minor items accepted as debt: optional separate validation file in the domain; `requiredMaterials` left empty (emulator and JDK toolchain are operator prerequisites listed in phase inputs). Healed by direct edit, not re-scored.

## Cost

Agent calls: 6 in the full pipeline (Stage 1 analysis, Discovery, Stage 3 decomposition, preview concerns, Stage 4 rubrics, critic), against the stated budget of 8–10; no verify or heal call (the one major was patched directly). One earlier `plan --like 19` attempt (1 call) returned that the template does not fit.

## Full analysis

Domain shape: business — The objective is about the mobile-test-automation domain's concept of an agent waiting for a Screen to change, with its own rules (baseline, volatile parts, timeout outcome) over existing domain ports and use cases; the vision classed the project business.

**Ubiquitous language**

- **Screen Signal** — The value read from a Device's screen (a UI Tree digest, a screenshot pixel digest, or both) compared between reads to decide whether the screen changed; fixed from the probe.
- **Baseline** — The Screen Signal captured when the wait call starts, against which every later poll is compared.
- **Screen Change** — A poll whose Screen Signal differs from the Baseline after Volatile Parts are excluded; ends the wait with changed true.
- **Volatile Part** — A part of the screen that changes without the app doing anything, such as the status-bar clock or a blinking cursor, and which the Screen Signal must exclude.
- **Wait Timeout** — The caller-chosen maximum time the wait may last, bounded by a default and a hard ceiling; passing it without a Screen Change ends the wait with changed false.
- **Poll Interval** — The pause between two sequential screen reads during a wait.
- **Wait Outcome** — The Tool's result: changed true or false plus elapsed time; a timeout is a normal Wait Outcome, not an error.
- **Idle Screen Probe** — The short real-emulator experiment, a control then the candidate signals, that measures Screen Signal stability on an idle screen and fixes the signal and Volatile Part exclusion.
- **Delayed-Change App** — The new tools/test-apk variant that changes its own screen after a fixed delay, so both a timed-out and a successful wait are provable on a real emulator.

**Assumptions**

- Horizon 20 completed, so the Tool count becomes twenty.
- Tool name is exactly screen_wait_for_change; Android only; one Tool per horizon.
- The tree-versus-pixels choice is NOT pre-decided: the probe decides. Default hypothesis (to be tested, not hard-coded): the ui_dump tree with status-bar/clock nodes dropped is the cheapest stable signal.
- The wait takes its own baseline when the call starts; an agent-supplied baseline is out unless the probe shows it is cheap and necessary.
- Timeout is a normal result {ok:true, changed:false, waited_ms}; COMMAND_TIMEOUT stays reserved for a single adb command overrunning. Recorded in decisions.md as an assumption.
- The Tool returns only changed, waited_ms and a small signal summary, not the new screen.
- Timeout and poll interval are Tool arguments with fixed defaults and a hard ceiling below the 60 s client timeout (likely about 30 s); poll interval is chosen from measured read latency.
- Polling is sequential, deadline checked between reads.
- Polling reuses existing ports, use cases and adapters; no new image or XML library; image-library and XML imports stay in src/infrastructure.
- The test-apk variant follows the existing tools/test-apk pattern and changes its UI via a handler delay of a few seconds with a visible element change ui_dump can see.
- Boot port and Ownership refactoring does not open this horizon.
- User choices at planning: the probe fixes the signal before any code depends on it; a new self-changing test-apk variant is built; the wait accepts an abort signal checked between polls.
- The UI tree is the default signal if the probe agrees (discovery: ui_dump shows no status-bar nodes); the probe's recorded decision overrides.

**Risks**

- Idle-screen volatility: status-bar clock, cursor blink or system UI can make a naive signal always differ; mitigated by the probe and exclusion of systemui nodes.
- A signal too coarse to see a real change makes the wait time out when the screen did change; the smoke must prove a real change is detected.
- Each poll costs a ui_dump (about 2 s on heavy screens) or a screencap plus decode; total wait can overshoot the requested timeout by one read, so the contract must say so.
- Timeout ceiling versus Adb.shell's 30 s per-command default and the MCP client's timeout; client disconnect mid-wait may leave a poll loop or adb child running; check how the server handles a long call.
- Missed-change window with a server-side baseline: open_url then screen_wait_for_change may return unchanged on a screen that already changed; document honestly.
- uiautomator dump can fail or return a node-dropped tree during animation; a failed read mid-wait must be classified as transient or as an error, decided and tested.
- The probe's results may contradict the default hypothesis; phases written before the probe must not hard-code the signal.
- A new test-apk variant needs the Java/aapt2/d8/apksigner toolchain with explicit JAVA_HOME; build failures could stall the smoke.
- Real-emulator evidence is manual and can be incomplete (horizon 15).
- The spec text for screen_wait_for_change in docs/emulator_mcp.md may differ from the agreed design (e.g. an error on timeout); a mismatch is surfaced as a decision, not silently overridden.
- Scope creep into ui_wait_for or screen_info.
- decisions.md and discoveries.md have uncommitted edits (compaction); do not clobber them.
