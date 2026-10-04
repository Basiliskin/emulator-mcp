# Horizon 23 — faster, quieter screen_wait_for_change
## 🎯 What are we trying to achieve?
Make `screen_wait_for_change` answer sooner when the app on screen changes, and stop it reporting changes that did not happen. It first checks which app window has focus (a cheap read, about 0.045 s) and only runs the slow full screen dump (about 2 s) when focus is unchanged. It also stops self-changing parts of the screen (if the probe finds any) from altering the Screen Signal, the digest that `screen_info` also returns.
## 🧠 Why does this need to happen?
Every poll costs a ~2 s screen dump, so detecting an app switch is slow. Horizon 21 chose not to exclude noisy parts because it saw none; this horizon measures first and ships only what the measurements justify.
## At a glance
- Phases: 4
- Complexity: Medium
- Main risk: the dump may contain no real noise, so the exclusion may end as a recorded no-op
- Testing focus: fake-based wait tests (focus change, null/null, failures), signal sensitivity, a predictions-first emulator smoke
- Path: full; no new Tool (count stays 21)
## Order of work
Phase 1 — Measure focus read cost and screen noise
        ↓
Phase 2 — Add focus pre-filter to screen_wait_for_change
        ↓
Phase 3 — Exclude volatile parts from the screen signal
        ↓
Phase 4 — Test wait pre-filter and signal on emulator

### Phase 1 — Measure focus read cost and screen noise
Technical ID: measure-focus-and-noise-probe · Screen Observation · cross-cutting · small

**Goal** — Record, on a real emulator and before any code, how much cheaper a foreground-window read is than a full screen dump, how the foreground window changes on app switch, notification shade and lock, and which parts of the screen dump really change on their own on an idle screen.

**Why** — The plan assumes a foreground-window read (about 0.045 s) is much cheaper than a screen dump (about 2 s) and that clocks and cursors pollute the dump. Earlier work found no clock in the dump of the test app, so both claims need measured evidence before code depends on them. This follows the probe-first convention of horizons 18, 20, 21 and 22.

**Changes**
- Write the predictions first in the probe json under plannedBeforeRun (writtenBeforeAnyRowAt plus predictions: focus read cost, dump cost, which screens show noise, which transitions give a null focus), before running any measurement.
- Time the foreground-window read (adb shell dumpsys window) against the full UI dump on the same screen, several repetitions each, and record them in the .timing.txt file as scenario<TAB>wall_clock_s<TAB>command.
- Capture a failing focus read (device offline / no service, reusing the horizon 22 mid-boot Captures where they apply, plus a timeout case if one can be produced) and record which error code each surfaces as, so the pre-filter's swallow list is evidence-based.
- Capture the foreground-window output repeatedly across an app switch, pulling down the notification shade, and locking and unlocking the screen, to measure focus churn (transient different pairs, null/null readings, flapping during animations).
- Hunt for noise: take several UI dumps spaced across a minute boundary on the launcher home screen, Settings, the open notification shade, a focused text field and a screen with a progress bar or spinner. Diff the dumps node by node and record exactly which nodes (class, resource-id, text) vary on an idle screen. Use existing system screens; adding a new test-app variant is scope growth and must be named explicitly if wanted.
- Write the probe doc with raw results and a clear decision: either 'Volatile Part = these concrete nodes/classes' or 'no real noise found in the dump, exclusion is a no-op', plus what focus equality rules the data supports (null/null treated as unchanged, transient focus handling).
- Append the measured findings to discoveries.md and move state.md to horizon 23, probe done.

**Files / areas**
- docs/smoke/horizon-23-focus-prefilter-noise-probe.md
- src/infrastructure/android/__fixtures__/focus-prefilter-noise-probe.json
- src/infrastructure/android/__fixtures__/focus-prefilter-noise-probe.timing.txt
- src/infrastructure/android/__fixtures__/ (raw dumpsys window and uiautomator dump captures)
- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**
- Predictions committed before any Capture: `jq '.plannedBeforeRun.writtenBeforeAnyRowAt' src/infrastructure/android/__fixtures__/focus-prefilter-noise-probe.json` prints an ISO timestamp.
- Focus read vs dump timing measured with repetitions: `awk -F'\t' 'NF==3' src/infrastructure/android/__fixtures__/focus-prefilter-noise-probe.timing.txt | wc -l` is at least 6.
- Raw focus churn and node-level noise evidence: `ls src/infrastructure/android/__fixtures__/` shows raw dumpsys window captures for app switch, shade and lock transitions, and several uiautomator dump captures per screen.
- Decision block names the Volatile Part or says no noise: `grep -nE 'Volatile Part|no real noise found' docs/smoke/horizon-23-focus-prefilter-noise-probe.md` returns a decision line.
- Probe changes only docs and fixtures: `git diff --name-only <phase-base>..HEAD -- src | grep -v __fixtures__` prints nothing.

**Done when** — A committed probe doc (docs/smoke/horizon-23-focus-prefilter-noise-probe.md) with its fixtures and timing file, stating measured read costs, focus churn findings and the noise findings that decide the Volatile Part. Every check under How to verify passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g4: probe is run with shell scripts or by hand and kept outside src, so no console.* is added.
- g5: only docs and fixture files are added; npm run check is re-run to confirm nothing else changed.

<details><summary>Reference: rubric</summary>

- **predictions-before-observations** (min 7): The probe json holds a plannedBeforeRun block whose timestamp precedes every Capture, so predictions cannot be fitted to results. 10 = every prediction is specific and falsifiable and the order is provable from file data; 8 = complete and ordered; below minScore = predictions absent, vague, or timestamped after a Capture.
- **measured-timing-multi-sample** (min 7): The timing file holds several wall-clock samples for BOTH the foreground-window read and the full UI dump on the same screen, in the stated format. 10 = at least 5 samples each, same screen, plus the min, median and max reported in the doc; 8 = at least 3 samples each; below minScore = a single sample or only one command timed.
- **focus-churn-and-noise-evidence** (min 7): Raw captures exist for focus across app switch, notification shade and lock/unlock, and for repeated UI dumps spaced across a minute boundary on the named screens, with a node-by-node diff. 10 = each of the 5 screens (launcher home, Settings, shade, focused text field, progress/spinner screen) has at least 2 spaced dumps and a recorded diff; 8 = all screens covered with a diff; below minScore = missing screens or no diff.
- **decision-block** (min 7): The probe doc ends with a decision the next phases can act on, backed by the diff data. 10 = the decision names concrete nodes (class, id, or text pattern) traceable to the diffs, and states the focus equality rules (null/null, transient focus) the data supports; 8 = clear decision with evidence; below minScore = no decision, or a decision that the data does not support.
- **probe-only-additions** (min 7): The probe phase must not change source code. 10 = diff limited to docs/smoke and the __fixtures__ folder and `npm run check` is unchanged green; below minScore = any src/*.ts change.

Healer hint: Most likely failure is timestamp order or single-sample timing, so rerun the missing timings and rewrite plannedBeforeRun with a timestamp earlier than every capture only if it was truly written first, otherwise record honestly that it was not.
</details>

### Phase 2 — Add focus pre-filter to screen_wait_for_change
Technical ID: add-focus-prefilter-to-wait · Screen Observation · cross-cutting · medium

**Goal** — Make screen_wait_for_change read the foreground app (the package/activity pair of the focused window) at the start of every poll cycle. A different pair returns {changed:true, waited_ms} immediately without running the slow full dump. An unchanged pair runs the full dump and compares screen signals as it does today.

**Why** — A full dump costs about 2 s per poll, while the foreground-window read costs a few hundredths of a second. When the user opens another app the wait can answer one poll interval later instead of after a dump. This is one small feature across a pure comparison rule, the use case and its wiring, so it is a single slice.

**Changes**
- Add a pure foreground-app equality helper in the domain screen folder: compares the whole {package, activity} pair, and null equals null.
- Give WaitForScreenChange a ForegroundAppReader dependency in its constructor. At call start read focus first, then take the dump signal, and keep both as the baseline.
- In each poll cycle, after the sleep and abort check, read focus. If the pair differs from the baseline (including null to pair and pair to null), return {changed:true, waited_ms} without dumping. If it is the same (including null/null), run the existing full dump and signal comparison. Keep the timeout result, defaults (timeout 10000, max 25000, poll 2500, min 500), schema and result shape unchanged.
- Handle a failed focus read mid-wait like the failed-dump retry: a focus read that fails with COMMAND_FAILED or COMMAND_TIMEOUT falls through to the full dump; DEVICE_NOT_BOOTED and every other error propagate unchanged; a failure on the baseline read propagates. The probe's captured failing focus read confirms or corrects this code list before the code is written.
- Update the existing wait tests for the new read order (focus read before dump) and add fake-based tests for: focus change returns immediately, focus same then tree change, focus same until timeout, null/null falls through to the dump, null to pair and pair to null count as changed, focus read failure mid-wait, abort, and UI_DUMP_FAILED retry.
- Pass the shared foregroundAppReader instance into WaitForScreenChange in src/interface/main.ts; tool count stays 21.
- Add the Focus Pre-filter entry to GLOSSARY.md and update the Wait For Screen Change entry; append a horizon 23 line to decisions.md about focus equality and focus-read failure handling; update state.md.

**Files / areas**
- src/domain/screen/ (small pure helper that compares two foreground apps, null-safe)
- src/application/wait-for-screen-change.ts
- src/application/wait-for-screen-change.test.ts
- src/interface/main.ts
- GLOSSARY.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/state.md

**How to verify**
- Every listed pre-filter case has a passing fake-based test: `npx vitest run src/application/wait-for-screen-change.test.ts` passes.
- Focus read failure and baseline ordering follow the probe-backed rule: A test makes the fake focus reader throw COMMAND_FAILED (and a second case COMMAND_TIMEOUT) mid-wait and expects the dump to run and a result to return.
- Layer boundaries and wiring respected: `npm run lint` passes (no-restricted-imports for domain and application).
- Tool contract unchanged: `git diff -- src/interface/` shows no change to the zod schema for screen_wait_for_change, only the constructor wiring.

**Done when** — WaitForScreenChange with the focus pre-filter and its passing unit tests (src/application/wait-for-screen-change.test.ts) with npm run check green. Every check under How to verify passes its bar.

**Depends on** — Measure focus read cost and screen noise

**Guards**
- g1: the foreground-app comparison helper is pure domain code with no imports from application, infrastructure or interface, no fs or child_process.
- g2: the use case imports only the ForegroundAppReader port, never the Android adapter; the adapter is wired only in src/interface/main.ts.
- g4: no console.* added.
- g5: npm run check (strict tsc, eslint, vitest) runs with fakes and no emulator.

**Rollback** — Revert the WaitForScreenChange constructor change, the main.ts wiring line and the helper; the schema and result shape never changed, so no caller is affected.

<details><summary>Reference: rubric</summary>

- **prefilter-behaviour-tests** (min 7): The wait test file contains a separate test for each required case and all pass. 10 = each case asserts both the result and the number of dump and focus calls; 8 = each case present with the result asserted; below minScore = any case missing.
- **focus-failure-and-baseline-rules** (min 7): A transient focus failure mid-wait falls through to the full dump, other errors propagate, a baseline focus failure propagates, and the baseline reads focus before the dump. 10 = all four paths tested and the code branch is narrow (only the transient error code is caught); 8 = all paths behave right; below minScore = any failure swallowed or propagated wrongly.
- **layer-boundary** (min 7): The equality helper is pure domain code, the use case depends only on the ForegroundAppReader port, and the adapter is wired only in main.ts. 10 = also no new exports beyond what is used; 8 = boundaries clean; below minScore = any inward import from an outer layer.
- **contract-unchanged** (min 7): The tool count, input schema and output shape of screen_wait_for_change are unchanged. 10 = a test or grep confirms tool count 21 and no new output field; below minScore = any schema or shape change.

Healer hint: The usual miss is a pre-filter test that passes because the tree also changed, so make each fake dump reader return an identical tree and assert its call count.
</details>

### Phase 3 — Exclude volatile parts from the screen signal
Technical ID: add-volatile-part-to-screen-signal · Screen Observation · domain · small

**Goal** — Make screenSignalOf leave out exactly the self-changing parts of the UI tree that the probe found (and nothing more), so idle noise no longer changes the screen signal, while screen_info's screen_signal and the wait baseline stay equal because both call the same function.

**Why** — A screen signal that changes on its own makes screen_wait_for_change report changes that did not happen. Horizon 21 decided not to exclude anything because it saw no noise; the probe now provides the evidence to either ship a precise exclusion or record that none is needed.

**Changes**
- Following the probe decision, add a Volatile Part rule inside the domain screen signal that filters only the node classes or ids the probe showed varying on an idle screen. Do not add a package field to UiElement and do not change the UI tree parser or ui_dump output; the rule uses only existing fields (bounds, text, type, id).
- If the probe found no real noise in the dump, add no exclusion code: record the decision in decisions.md (superseding the horizon 21 line, no-op with evidence) and add only the sensitivity and shared-signal tests below as regression guards; the rule, its glossary entry and its volatile-shape test are then not added.
- Add unit tests: two trees differing only in a volatile part give the same signal; trees differing in a non-volatile part, including one next to and one inside a similar-looking region, give different signals; screen_info's signal equals screenSignalOf of the same tree (the wait baseline uses the same call).
- Add the Volatile Part entry to GLOSSARY.md and update the Screen Signal entry with what is ignored.
- In decisions.md add a horizon 23 line stating what the exclusion covers (or that it is a no-op) with the probe evidence, and mark the horizon 21 line 'No Volatile Part exclusion and no UiElement change' as superseded by it, keeping the 'no UiElement change' part explicitly still in force. Update state.md and discoveries.md.

**Files / areas**
- src/domain/screen/screen-signal.ts
- src/domain/screen/screen-signal.test.ts
- src/application/get-screen-info.test.ts
- GLOSSARY.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**
- Exclusion covers exactly what the probe decided: Every class, id or type literal in src/domain/screen/screen-signal.ts appears in docs/smoke/horizon-23-focus-prefilter-noise-probe.md (check with grep for each literal), or the exclusion list is empty and the doc says 'no real noise found'.
- Real changes next to and inside the excluded region still change the signal: screen-signal.test.ts has a test where a non-volatile text differs and the signals are different.
- screen_info and wait share screenSignalOf and the UI model is untouched: `grep -rn 'screenSignalOf' src --include=*.ts | grep -v test` shows calls from both the get-screen-info use case and the wait-for-screen-change use case, and no other sha256 digest of a tree (`grep -rn "createHash" src` shows a single location).
- Rule is pure domain code: `npm run lint` passes.

**Done when** — Either screenSignalOf with the probe-chosen Volatile Part rule and passing unit tests (src/domain/screen/screen-signal.test.ts), or, when the probe found no noise, a recorded no-op decision plus passing sensitivity tests; in both cases the horizon 21 decision is marked superseded in decisions.md. Every check under How to verify passes its bar.

**Depends on** — Measure focus read cost and screen noise

**Guards**
- g1: the rule is pure domain code, no application, infrastructure, interface, fs or child_process imports.
- g5: npm run check passes with no emulator; no committed test asserts a literal digest, so the changed digest breaks nothing.

**Rollback** — Revert the filter in screenSignalOf; the signal is opaque and not persisted, so no stored data needs migration.

<details><summary>Reference: rubric</summary>

- **volatile-rule-matches-probe** (min 7): The Volatile Part rule in screenSignalOf filters only the nodes named in the probe decision, or is an empty list when the probe said no real noise found. 10 = each excluded class or id maps to a named node in the probe doc and the test fixture uses a real captured shape; 8 = rule matches the decision; below minScore = broader or different exclusion than the probe decided.
- **sensitivity-next-to-and-inside** (min 7): Tests prove the exclusion does not hide real changes. 10 = tests cover a change in a sibling, a change in a similar-looking non-volatile node and a change in a child of a volatile node, with the intended result stated; 8 = sibling and look-alike cases covered; below minScore = only the stable-case test exists.
- **shared-signal-and-untouched-model** (min 7): Both callers go through the one screenSignalOf function and UiElement, the parser and ui_dump are not modified. 10 = a test asserts equality and git diff on the protected files is empty; below minScore = a second hashing path or any change to those files.
- **domain-purity** (min 7): The rule has no outer-layer imports and no I/O. 10 = the rule is a small pure function with a named constant list; 8 = purity holds; below minScore = any lint boundary failure.

Healer hint: The common miss is a filter that is wider than the probe evidence or lacks a sensitivity test, so cut the matcher down to the exact probe-listed nodes and add a sibling-change test.
</details>

### Phase 4 — Test wait pre-filter and signal on emulator
Technical ID: smoke-wait-prefilter-and-signal · Screen Observation · cross-cutting · small

**Goal** — Show on a real emulator, with predictions written before the run, that the focus pre-filter and the volatile-part rule behave as designed, and report measured before and after numbers.

**Why** — Unit tests use fakes and cannot prove real timings or real dump noise. A written-first smoke confirms the speed-up honestly and that nothing real was hidden, as in horizons 18-22.

**Changes**
- Write the predictions section of the smoke doc before running anything: idle screen returns changed:false for the full timeout; an app switch returns changed:true in about one poll interval plus a focus read, far less than a dump; a real in-screen change is still detected; screen_info screen_signal equals the wait baseline on the same screen.
- Run the built server against emulator-5554: an idle wait, an app switch wait, a wait with a real in-screen change (tap that changes the test app screen), and a screen_info call on the same screen; record raw results and waited_ms for each.
- Record before and after numbers for app-switch detection (pre-filter versus the old dump-only wait) and state honestly where the speed-up does not apply (shade and lock read null/null, same-focus changes still cost a dump).
- Record limits and any prediction that missed; update state.md and discoveries.md and mark the horizon done.

**Files / areas**
- docs/smoke/horizon-23-wait-prefilter-smoke.md
- src/infrastructure/android/__fixtures__/ (smoke timing and raw result files)
- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**
- Predictions recorded before the run: `grep -n -iE 'predictions|results' docs/smoke/horizon-23-wait-prefilter-smoke.md` shows the predictions heading on a lower line number than the results heading.
- Raw results with waited_ms for every scenario: `ls src/infrastructure/android/__fixtures__/` shows smoke result files for idle, app switch, in-screen change and screen_info.
- Honest before and after comparison with limits: The doc has a table or list with a 'before' waited_ms and an 'after' waited_ms for app switch, and both values appear in raw files (grep them in __fixtures__).
- Smoke adds only docs and fixtures and keeps the gate green: `git diff --name-only <phase-base>..HEAD -- src | grep -v __fixtures__` prints nothing.

**Done when** — A committed smoke doc (docs/smoke/horizon-23-wait-prefilter-smoke.md) with predictions written first, raw results and before/after timings. Every check under How to verify passes its bar.

**Depends on** — Add focus pre-filter to screen_wait_for_change, Exclude volatile parts from the screen signal

**Guards**
- g5: the smoke needs an emulator but npm run check stays emulator-free; only docs and fixtures are added.
- g4: smoke commands are run by hand or shell, no console.* added to src.

<details><summary>Reference: rubric</summary>

- **predictions-before-results** (min 7): The smoke doc has a predictions section that precedes all results and covers the four designed behaviours. 10 = predictions carry numbers and a timestamp earlier than the first raw result file; 8 = all four predicted in order; below minScore = predictions missing, after the results, or generic.
- **raw-waited-ms-evidence** (min 7): Raw outputs exist for an idle wait, an app switch wait, an in-screen change wait and a screen_info call, each with its waited_ms or signal. 10 = several runs per wait scenario with waited_ms listed raw; 8 = one raw result per scenario; below minScore = a scenario has only a summary.
- **honest-before-after** (min 7): The doc compares the app-switch detection time with the pre-filter against the old dump-only wait, using measured numbers and states where the speed-up does not apply. 10 = both sides measured on the same emulator and screen with several samples and the saving explained as latency; 8 = both sides measured; below minScore = the before side is quoted from the plan or the gain is overstated.
- **smoke-leaves-code-unchanged** (min 7): The phase changes no source and the emulator-free gate stays green. 10 = diff limited to docs/smoke and __fixtures__; below minScore = any src change outside fixtures.

Healer hint: The likeliest failure is a before number copied from the plan, so rerun the old dump-only wait for the app-switch scenario on the same emulator and store its raw waited_ms beside the new one.
</details>

## Repo guards this plan works under
| Guard | Enforces |
|---|---|
| g1 | Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). |
| g2 | Files under src/application may not import from src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). |
| g3 | Files under src/infrastructure may not import from src/interface (no-restricted-imports). |
| g4 | console.* is an error everywhere except console.error, because stdout carries the MCP protocol (no-console); type-aware typescript-eslint recommended rules also apply. |
| g5 | npm run check (strict tsc --noEmit, eslint, vitest run) must pass with no emulator running. |

## Out of scope
- A shorter default poll interval or lower minimum than 500 ms — the user rejected it because reads dominate the cost.
- The shrunk-screenshot / pixel-based signal idea — the user did not choose it for this horizon and horizon 21 rejected pixels.
- A new Tool or any Tool registration/count change (stays 21).
- Changes to the screen_wait_for_change input schema, defaults, limits or output shape (for example a 'reason: focus' field).
- Changing UiElement, the ui_dump output or the UI Tree parser — the exclusion lives in the Screen Signal computation only.
- Reopening any other recorded decision (timeout defaults, abort handling, UI_DUMP_FAILED retry rule, baseline at call start).
- iOS support for the wait or the pre-filter.
- Making screen_info return null/null instead of UI_DUMP_FAILED when the screen is off.
- Speeding up the uiautomator dump itself (replacing it, caching, parallelising adb calls).
- Using next-horizon-brief.md — it is stale (written for horizon 21).
- Shorter default poll interval or lower minimum than 500 ms — rejected by the user because reads dominate cost
- Shrunk-screenshot or pixel-based signal — not chosen for this horizon
- Adding a package field to UiElement or changing the UI tree parser or ui_dump output — not approved
- A new test-apk variant with a clock or progress bar — scope growth, only if the probe finds no noise on system screens and the user asks
- A reason field on the screen_wait_for_change result — the tool contract stays unchanged
- Separate phase for memory files, glossary and ledger updates — bookkeeping is a step inside phases

## Success criteria
- Done and correct when all hold. (a) Probe first: real-emulator Captures and a probe doc/fixture (docs/smoke/horizon-23-*-probe.md plus __fixtures__ timing and probe json, per horizon 18/20/21/22 conventions) are committed BEFORE any code, measuring: dumpsys window focus read cost (about 0.045 s expected) versus the 2.0-2.15 s uiautomator dump step, which nodes actually vary on an idle screen (status-bar clock, blinking cursor, progress bars, systemui nodes) and so what counts as Volatile Part, and focus behaviour across app switch, shade and lock. (b) The probe-chosen Volatile Part exclusion lives in the domain Screen Signal (screenSignalOf over the UiTree); WaitForScreenChange and GetScreenInfo both call that one function, so the digest is identical for the same screen. When the probe found volatile parts, unit tests prove two trees differing only in them give the same signal; in all cases tests prove trees differing in a non-volatile part give different signals. Existing digests are knowingly allowed to change (the signal is opaque and not persisted). (c) The wait takes its baseline at call start (focus read plus tree signal). Each poll cycle reads focus first: a different Foreground App returns {changed:true, waited_ms} immediately without a dump; an unchanged focus runs the full dump and compares signals as today. Timeout still returns {changed:false, waited_ms}. Unit tests with fakes cover focus-change-immediate, focus-same-then-tree-change, focus-same-no-change-timeout, null/null both reads (treated as unchanged and falls through to the dump), null to pair and pair to null (changed), a focus read that fails mid-wait, abort, and unchanged UI_DUMP_FAILED retry behaviour. (d) No new Tool: tool count stays 21, the schema and the result shape of screen_wait_for_change are unchanged, defaults stay (timeout 10000, max 25000, poll 2500, min 500). (e) A real-emulator smoke doc with predictions written before the run shows: an idle screen returns changed:false for the full timeout (including any self-changing node the probe found; if the probe found none, the signal is shown stable and still sensitive and the no-op decision is recorded), an app switch returns changed:true in far less time than a dump (about one poll interval plus a focus read), a real in-screen change is still detected, and screen_info screen_signal equals the wait baseline on the same screen. Measured before/after numbers are reported. (f) npm run check (strict tsc, eslint with import-boundary rules, vitest) passes with no emulator; the horizon 21 decision 'No Volatile Part exclusion and no UiElement change' is marked as superseded in decisions.md with the new probe evidence; state/discoveries/GLOSSARY updated (Volatile Part, Focus Pre-filter terms).
- Measure focus read cost and screen noise: A committed probe doc (docs/smoke/horizon-23-focus-prefilter-noise-probe.md) with its fixtures and timing file, stating measured read costs, focus churn findings and the noise findings that decide the Volatile Part.
- Add focus pre-filter to screen_wait_for_change: WaitForScreenChange with the focus pre-filter and its passing unit tests (src/application/wait-for-screen-change.test.ts) with npm run check green.
- Exclude volatile parts from the screen signal: Either screenSignalOf with the probe-chosen Volatile Part rule and passing unit tests (src/domain/screen/screen-signal.test.ts), or, when the probe found no noise, a recorded no-op decision plus passing sensitivity tests; in both cases the horizon 21 decision is marked superseded in decisions.md.
- Test wait pre-filter and signal on emulator: A committed smoke doc (docs/smoke/horizon-23-wait-prefilter-smoke.md) with predictions written first, raw results and before/after timings.

## Alignment preview
User accepted the first preview (4 phases); chose "probe decides, ship what it finds" for the Volatile Part. The preview concerns call was skipped to save cost.

## Quality gate
Path: full (4 phases exceeded the lite cap of 3). Critic: 0 blockers, 3 major (yagni-scope, testable-rubrics, success-coverage), all healed by a mechanical patch: phase 3 conditional on probe finding noise (else a recorded no-op plus sensitivity tests); focus-failure swallow list named (COMMAND_FAILED, COMMAND_TIMEOUT; DEVICE_NOT_BOOTED propagates) and a failing-focus-read Capture added to the probe; success criteria given a no-noise path; protected file path corrected; `deferred` deduplicated. The critic was not re-run on the patch, per the one-iteration rule. Accepted debt: none beyond minor items.

## Cost
6 Agent calls (analysis, discovery, decomposition, rubrics, critic, plus one resumed call to file the rubrics) against a full-path budget of 8–10. Healing was done by the orchestrator, not a healer call. Stage 3.5 skipped (nothing size-cut).
