# Horizon 22 — screen_info Tool

## Summary

**🎯 What are we trying to achieve?** Add `screen_info`, the 21st Tool: for an Android emulator it names the app package and activity in the foreground and returns `screen_signal`, the same hash `screen_wait_for_change` uses as its Baseline, so an agent can tell whether it is on a new screen.

**🧠 Why?** The Mobbin-style dataset walk needs to know which app and screen it is on. Nothing today reads the foreground app, and the repo holds no full `dumpsys` Capture, so the format is recorded from the real emulator before any parser exists.

**At a glance:** 3 phases · complexity Low–Medium · main risk: `dumpsys` text is version-dependent and the lock screen may print a plausible-looking window, so the null rule comes from real Captures · testing focus: parser tested against every Capture, null instead of a guess, offline mapping, 21-name Tool list · naming: the result field is `screen_signal` (GLOSSARY.md avoids "fingerprint"); the repo already has 20 Tools so this is the 21st.

## Implementation plan

Order of work
```
Phase 1 — Measure dumpsys foreground window with Captures
        ↓  (the parser is written from these Captures)
Phase 2 — Add GetScreenInfo use case with dumpsys parser
        ↓  (the Tool wraps the finished use case)
Phase 3 — Register screen_info Tool and record smoke
```

### Phase 1 — Measure dumpsys foreground window with Captures

Technical ID: `probe-foreground-window-captures` · Screen Info · cross-cutting · blast radius small

**Goal** — Record real-emulator Captures of dumpsys foreground-window output for a normal app, a dialog or notification shade, the lock screen, no focus and mid-boot, with predictions written first, and decide the dumpsys source, the parse rule and the null rule (what counts as No Usable Foreground Window).

**Why** — dumpsys text is an unstable, version-dependent format, and the repo has no full Capture of it, only grep-filtered lines in a smoke doc. Following horizons 18, 20 and 21, evidence is recorded before any parser exists so the parser is written from real shapes and not from memory.

**Changes**
- Write predictions (timestamped) into foreground-app-probe.json plannedBeforeRun before the first adb call.
- Capture full dumpsys window output (and the activity-manager candidate for comparison) for normal test-apk screen, Settings dialog or notification shade, lock screen, no-focus state and mid-boot, using the existing Capture file naming.
- Time dumpsys on a heavy screen and record it in the .timing.txt file.
- Compare predictions with observed shapes in the probe JSON, including whether mCurrentFocus=null or a keyguard/StatusBar/NotificationShade window appears for the lock screen.
- Record the decision on the dumpsys source, the parse rule, the null rule, and mid-boot classification (device offline, Can't find service) as one decisions.md entry; if the real shapes contradict null package and activity with ok:true, stop and surface the conflict to the user.

**Files / areas**
- src/infrastructure/android/__fixtures__/dumpsys-window.<scenario>.{stdout,stderr,exitcode}.txt (new, one set per scenario)
- src/infrastructure/android/__fixtures__/foreground-app-probe.json (new)
- src/infrastructure/android/__fixtures__/foreground-app-probe.timing.txt (new)
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**
- Captures exist for every required scenario: ls src/infrastructure/android/__fixtures__/dumpsys-window.* shows a .stdout.txt, .stderr.txt and .exitcode.txt for each of the five scenarios
- Probe JSON is a valid prediction-vs-observation record: node -e 'JSON.parse(...)' on foreground-app-probe.json succeeds
- Source, parse rule, null rule and mid-boot classification are decided in the probe JSON: foreground-app-probe.json has a decision object naming the dumpsys source (command and which line/field yields package and activity)
- Heavy-screen timing is a real measurement: foreground-app-probe.timing.txt exists and contains multiple numeric millisecond samples from repeated dumpsys runs, not one value

**Done when** — foreground-app-probe.json committed with predictions written before the run, observed results per scenario and the decision on source, parse rule and null rule, backed by the dumpsys-window Captures. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g5: only fixture and doc files are added, nothing enters tsc, eslint or vitest, so npm run check stays green with no emulator.

<details><summary>Reference: full rubric</summary>

- **Captures exist for every required scenario** (min 7) — Each of normal app, dialog/notification shade, lock screen, no-focus and mid-boot has a full raw Capture set.
  - pass: ls src/infrastructure/android/__fixtures__/dumpsys-window.* shows a .stdout.txt, .stderr.txt and .exitcode.txt for each of the five scenarios
  - pass: The normal-app stdout contains the test apk package (com.* from tools/test-apk) in a window line and is multi-line raw dumpsys output, not a grep-filtered line
  - pass: The mid-boot set has a non-zero .exitcode.txt or non-empty .stderr.txt showing the real failure text (device offline / Can't find service)
  - pass: The activity-manager comparison candidate output is also captured for at least the normal and lock-screen scenarios
  - pass: Naming follows the existing screen-signal-idle-probe / Capture pattern (stdout/stderr/exitcode triple)
  - fail: Only the normal-app scenario captured, the others described in prose
  - fail: Capture hand-edited or trimmed to the one mCurrentFocus line
  - fail: Mid-boot set missing .exitcode.txt so the offline mapping cannot be tested later
  - fail: Lock-screen Capture taken while a dialog was still showing, so it is really a dialog Capture
- **Probe JSON is a valid prediction-vs-observation record** (min 7) — foreground-app-probe.json contains timestamped predictions that precede the run, plus observed shape per scenario and a comparison.
  - pass: node -e 'JSON.parse(...)' on foreground-app-probe.json succeeds
  - pass: plannedBeforeRun timestamp is earlier than the mtime/first timestamp of every dumpsys-window.* Capture and than any observed-result timestamp inside the JSON
  - pass: Every scenario key has predicted, observed and match/mismatch fields; the lock-screen entry states explicitly whether mCurrentFocus=null or a keyguard/StatusBar/NotificationShade window was seen
  - pass: Each observed field is traceable to a named Capture file that exists
  - fail: Predictions written after the run (timestamp later than Captures)
  - fail: Observed block says 'as expected' without naming the actual window line
  - fail: JSON references Capture files that were never committed
- **Source, parse rule, null rule and mid-boot classification are decided in the probe JSON** (min 7) — The probe JSON holds a decision block a parser author can implement without guessing.
  - pass: foreground-app-probe.json has a decision object naming the dumpsys source (command and which line/field yields package and activity)
  - pass: It states the null rule: which observed scenarios (lock screen, no focus, and any others) yield package=null and activity=null together with ok:true
  - pass: It states how mid-boot (device offline, Can't find service) is classified (error vs null)
  - pass: Each rule cites the scenario Capture(s) it derives from; a rule with no Capture is explicitly marked unknown-shape-returns-null
  - pass: If a real shape contradicts the null-with-ok:true assumption, the JSON records the conflict rather than silently adopting a different rule
  - fail: Null rule says 'no focus' but the lock-screen Capture shows a StatusBar window that would parse to a package
  - fail: Decision names mCurrentFocus while the normal Capture only has the needed data in mFocusedApp
  - fail: Package and activity decided independently so one could be null alone
- **Heavy-screen timing is a real measurement** (min 6) — The .timing.txt file records measured dumpsys duration on a heavy screen.
  - pass: foreground-app-probe.timing.txt exists and contains multiple numeric millisecond samples from repeated dumpsys runs, not one value
  - pass: The file states which screen was used and why it counts as heavy
  - pass: Format matches screen-signal-idle-probe.timing.txt
  - pass: npm run check still passes with no emulator (only fixture/doc files added)
  - fail: A single timing sample with no screen named
  - fail: Timing taken on an empty home screen
  - fail: Fixture file placed under src with a .ts extension so it enters tsc

Healer hint: Most likely failure is a thin or reordered probe (missing lock-screen or mid-boot Capture, or predictions timestamped after the run), so re-run the missing scenario on the emulator and rewrite plannedBeforeRun before the first adb call.

</details>

### Phase 2 — Add GetScreenInfo use case with dumpsys parser

Technical ID: `add-screen-info-slice` · Screen Info · cross-cutting · blast radius medium

**Goal** — Add the Foreground App value and port, a dumpsys parser written from the Captures, the Android adapter, and the GetScreenInfo use case returning package, activity and screen_signal, with the No Usable Foreground Window rule applied.

**Why** — This is one small slice across layers (domain value and port, parser and adapter, use case) not consumed by another phase except the Tool registration, so it stays one phase. It reuses screenSignalOf and lookUpBootedDevice unchanged and implements the null rule decided by the probe.

**Changes**
- Add ForegroundApp (package and activity, both null together) and the ForegroundAppReader port in src/domain/screen, with no imports from outer layers.
- Write the pure dumpsys parser from the Captures, citing each Capture in a bracketed source comment, and apply the decided null rule so lock screen, no focus and unknown shapes give nulls, never a guess.
- Add the Android adapter over Adb with a local rule mapping exit 1 'adb: device offline' to DEVICE_NOT_BOOTED, as AndroidUiTreeReader does.
- Add GetScreenInfo(catalogs, uiTreeReader, foregroundAppReader) whose execute({device}) calls lookUpBootedDevice, reads the foreground app, then returns { package, activity, screen_signal: screenSignalOf(tree) }, propagating DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED and UI_DUMP_FAILED.
- Test the use case with fakes for the normal, No Usable Foreground Window and error cases, and test the adapter against fixtures.
- Add Screen Info and Foreground App entries to GLOSSARY.md, noting that the field is screen_signal and not fingerprint, and add No Usable Foreground Window.

**Files / areas**
- src/domain/screen/foreground-app-reader.ts (new: ForegroundApp value and ForegroundAppReader port)
- src/infrastructure/android/dumpsys-focus-parser.ts (new)
- src/infrastructure/android/dumpsys-focus-parser.test.ts (new, one test per Capture)
- src/infrastructure/android/android-foreground-app-reader.ts (new)
- src/infrastructure/android/android-foreground-app-reader.test.ts (new)
- src/application/get-screen-info.ts (new)
- src/application/get-screen-info.test.ts (new)
- GLOSSARY.md

**How to verify**
- Parser returns nulls for every unseen or unusable shape: dumpsys-focus-parser.test.ts reads each committed dumpsys-window.* stdout Capture from disk (readFileSync of the fixture) and asserts the exact package and activity strings or both null, one test per Capture
- Android adapter maps failures to typed errors: android-foreground-app-reader.test.ts feeds the mid-boot fixture (exit 1, stderr 'adb: device offline') and asserts the thrown/returned error code is DEVICE_NOT_BOOTED
- GetScreenInfo returns the agreed result and propagates errors: get-screen-info.test.ts asserts screen_signal toBe screenSignalOf(<same fake tree>) imported from src/domain/screen/screen-signal, and git grep shows no second hashing implementation (no createHash) in the new files
- Slice respects its layers: src/domain/screen/foreground-app-reader.ts contains only types/interfaces and imports nothing outside src/domain
- GLOSSARY.md carries the new domain terms: grep GLOSSARY.md finds entries for Screen Info, Foreground App and No Usable Foreground Window, each defining the term concretely (null package and activity, ok result)

**Done when** — GetScreenInfo with its ForegroundApp port, dumpsys parser and Android adapter, with unit tests passing against every Capture and fakes, and npm run check green. Every check under *How to verify* passes its bar.

**Depends on** — probe-foreground-window-captures

**Guards**
- g1: ForegroundApp and its port are pure and import only from the domain.
- g2: GetScreenInfo imports only domain ports, screenSignalOf and device lookup, not infrastructure.
- g3: parser and adapter sit in infrastructure and import nothing from interface.
- g4: no console calls; errors use the existing typed errors.
- g5: parser tests read committed fixtures and use cases use fakes, so npm run check is green with no emulator.

<details><summary>Reference: full rubric</summary>

- **Parser returns nulls for every unseen or unusable shape** (min 8) — parseDumpsysFocus returns the exact package/activity for each Captured foreground shape and nulls (not a guess) for lock screen, no focus and unknown text.
  - pass: dumpsys-focus-parser.test.ts reads each committed dumpsys-window.* stdout Capture from disk (readFileSync of the fixture) and asserts the exact package and activity strings or both null, one test per Capture
  - pass: Lock-screen, no-focus and a garbage/empty-string input each assert package===null AND activity===null with toEqual, not toBeFalsy
  - pass: A window name with no slash, or a 'Window{... u0 StatusBar}' line, returns both nulls (never package-only)
  - pass: Each parsing rule has a bracketed source comment naming the Capture file it came from
  - pass: Package and activity are null together: a test or type makes half-null impossible
  - fail: Parser falls back to the first package-like token on an unknown shape and returns a wrong app
  - fail: Returns package without activity for a dialog window
  - fail: Tests inline hand-written dumpsys strings instead of the committed Captures so real format drift is not caught
  - fail: Regex matches 'mCurrentFocus=null' as package 'null'
- **Android adapter maps failures to typed errors** (min 8) — AndroidForegroundAppReader maps Adb results itself, because Adb.shell does not map exit-1 'adb: device offline'.
  - pass: android-foreground-app-reader.test.ts feeds the mid-boot fixture (exit 1, stderr 'adb: device offline') and asserts the thrown/returned error code is DEVICE_NOT_BOOTED
  - pass: A non-zero exit that is not device-offline (e.g. Can't find service) asserts the error the probe decided, with exact code
  - pass: A successful normal-app fixture asserts the exact ForegroundApp; a lock-screen fixture asserts the null ForegroundApp with no error
  - pass: The adapter issues the dumpsys command recorded in the probe decision (assert the args passed to the fake Adb)
  - pass: Offline mapping is local to the adapter (git diff shows no change to the Adb class)
  - fail: Device offline falls through as a generic error because the dev assumed Adb.shell maps it
  - fail: Only the stdout is faked and exitcode/stderr fixtures are ignored
  - fail: Test asserts rejects.toThrow() with no code check
- **GetScreenInfo returns the agreed result and propagates errors** (min 8) — execute({device}) returns { package, activity, screen_signal } with screen_signal exactly screenSignalOf(tree).
  - pass: get-screen-info.test.ts asserts screen_signal toBe screenSignalOf(<same fake tree>) imported from src/domain/screen/screen-signal, and git grep shows no second hashing implementation (no createHash) in the new files
  - pass: No Usable Foreground Window case asserts package null, activity null, screen_signal still a non-empty string, and that no error is thrown
  - pass: DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED and UI_DUMP_FAILED each have a test asserting the exact error code propagated, and that the foreground reader is not called after DEVICE_NOT_FOUND/NOT_BOOTED
  - pass: Device lookup goes through lookUpBootedDevice (reused unchanged; git diff on it is empty)
  - pass: Result keys are exactly package, activity, screen_signal (toEqual on whole object); no 'fingerprint' key anywhere in src
  - fail: Re-implements the sha256 in the use case
  - fail: Returns screen_signal: null when foreground is null
  - fail: Error tests only check a rejection occurs, so UI_DUMP_FAILED vs DEVICE_NOT_BOOTED are indistinguishable
  - fail: Result includes an extra key such as fingerprint
- **Slice respects its layers** (min 7) — Domain value and port are pure; application depends only on domain ports; infrastructure holds parser and adapter.
  - pass: src/domain/screen/foreground-app-reader.ts contains only types/interfaces and imports nothing outside src/domain
  - pass: ForegroundApp makes package and activity null together (single nullable shape or paired type), not two independent optionals
  - pass: get-screen-info.ts imports ForegroundAppReader and UiTreeReader as ports, not AndroidForegroundAppReader
  - pass: dumpsys-focus-parser.ts is a pure function with no Adb or fs import
  - pass: Use-case test uses in-memory fakes only; npm run check passes with no emulator
  - fail: Use case imports the Android adapter class for convenience
  - fail: Port file exports a class that shells out
  - fail: Parser calls Adb directly
- **GLOSSARY.md carries the new domain terms** (min 6) — GLOSSARY.md defines Screen Info, Foreground App and No Usable Foreground Window and avoids fingerprint.
  - pass: grep GLOSSARY.md finds entries for Screen Info, Foreground App and No Usable Foreground Window, each defining the term concretely (null package and activity, ok result)
  - pass: The Screen Info entry names the field screen_signal and lists 'fingerprint' under _Avoid_
  - pass: The existing Screen Signal entry is unchanged in meaning
  - pass: No code identifier or Tool field in src is named fingerprint
  - fail: Entry added for Foreground App but No Usable Foreground Window missing
  - fail: Glossary says screen_signal but the result type field is screenSignalHash

Healer hint: Most likely failure is the adapter not mapping exit-1 'adb: device offline' to DEVICE_NOT_BOOTED (Adb.shell does not do it), so add the local mapping and assert it with the mid-boot fixture.

</details>

### Phase 3 — Register screen_info Tool and record smoke

Technical ID: `register-screen-info-tool-with-smoke` · Screen Info · interface · blast radius small

**Goal** — Expose screen_info { device } as the 21st Tool in its own group file appended last in main.ts, update the Tool-count test to 21 names, and record a real-emulator smoke.

**Why** — Registration is thin interface wiring and the smoke proves the Tool end to end against a real Device, which unit tests cannot. It follows the pattern of earlier horizons: a new group file, no existing Tool files edited.

**Changes**
- Add screenInfoTools in screen-info-tools.ts via defineTool with name screen_info, zod inputShape { device }, a description ending 'Android only. Errors: ...', and a result of { package, activity, screen_signal }.
- Construct AndroidForegroundAppReader and GetScreenInfo in main.ts (reusing the shared uiTreeReader) and append the screenInfoTools spread after waitTools.
- Update tool-definitions.test.ts with a fake for the new use case and expect twenty-one names.
- Write docs/smoke/horizon-22-screen-info-smoke.md in the horizon-21 shape: predictions first, package and activity for the test apk and Settings, screen_signal changing across a screen change and equal on an idle screen, the null case where producible, tools/list count of 21, and limits.
- Append horizon-level state.md, decisions.md and discoveries.md entries as a step of this phase.

**Files / areas**
- src/interface/mcp/screen-info-tools.ts (new)
- src/interface/main.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/smoke/horizon-22-screen-info-smoke.md (new)
- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**
- screen_info is registered correctly as the 21st Tool: screen-info-tools.ts exports screenInfoTools with name 'screen_info' and zod inputShape containing only device
- Tool-count test expects exactly 21 names: npx vitest run src/interface/mcp/tool-definitions.test.ts passes
- Interface wiring respects layering and the gate: screen-info-tools.ts imports only application types, zod, and the defineTool helper; no import from src/infrastructure other than via main.ts wiring
- Smoke doc is a real emulator run, not a mock: File exists and shows a tools/list result with 21 names including screen_info (real JSON-RPC output, not prose)

**Done when** — docs/smoke/horizon-22-screen-info-smoke.md recording the 21-Tool screen_info results from a booted emulator, with screen-info-tools.ts registered and npm run check green. Every check under *How to verify* passes its bar.

**Depends on** — add-screen-info-slice

**Guards**
- g3: the interface layer imports application and infrastructure inward only; nothing imports the new file except main.ts and the test.
- g4: no console calls in the group file or main.ts changes.
- g5: the Tool-count test uses fakes, so npm run check is green with no emulator; the smoke client lives outside the repo.

<details><summary>Reference: full rubric</summary>

- **screen_info is registered correctly as the 21st Tool** (min 8) — screen-info-tools.ts defines screen_info via defineTool with device-only input and snake_case output, wired last in main.ts.
  - pass: screen-info-tools.ts exports screenInfoTools with name 'screen_info' and zod inputShape containing only device
  - pass: Description ends with 'Android only. Errors: ' listing DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED and UI_DUMP_FAILED
  - pass: Handler output is exactly { package, activity, screen_signal } with no camelCase leak or fingerprint key; a test asserts the mapping from the use case result including a null/null result
  - pass: main.ts constructs AndroidForegroundAppReader with the shared uiTreeReader (no second reader instance) and spreads screenInfoTools after waitTools
  - pass: git diff shows no edit to any existing *-tools.ts file
  - fail: Use case input passed as the wrong key so device is ignored
  - fail: Handler drops null package/activity and returns undefined fields
  - fail: screenInfoTools spread placed before waitTools so tools/list order changes for older Tools
  - fail: Description omits the Errors list
- **Tool-count test expects exactly 21 names** (min 8) — tool-definitions.test.ts adds a fake for GetScreenInfo and asserts the full 21-name list including screen_info.
  - pass: npx vitest run src/interface/mcp/tool-definitions.test.ts passes
  - pass: The test asserts the list of names (toEqual on all 21), not just length 21, and screen_info appears in it
  - pass: The fake use case is the one passed to the Tool deps in the test; removing screen_info from main.ts's registration list would fail the test
  - pass: Test file is in src/interface/mcp/tool-definitions.test.ts, not a new duplicate
  - fail: Only the count was bumped to 21 while the names array still lists 20 and a placeholder
  - fail: Test updated to 21 but screen_info not in the asserted names
  - fail: Expected count changed in a different test file
- **Interface wiring respects layering and the gate** (min 7) — The group file only wires; no domain logic or console output.
  - pass: screen-info-tools.ts imports only application types, zod, and the defineTool helper; no import from src/infrastructure other than via main.ts wiring
  - pass: grep -rn 'console\.' on the new file and main.ts diff finds only console.error if any
  - pass: Only main.ts and tool-definitions.test.ts import screen-info-tools.ts
  - pass: npm run check passes with no emulator
  - fail: Handler parses dumpsys itself
  - fail: Group file instantiates the Android adapter
  - fail: console.log used for debugging stdout corrupts MCP protocol
- **Smoke doc is a real emulator run, not a mock** (min 7) — docs/smoke/horizon-22-screen-info-smoke.md records real tools/list and screen_info call output.
  - pass: File exists and shows a tools/list result with 21 names including screen_info (real JSON-RPC output, not prose)
  - pass: Contains predictions placed before observed results, and observed package/activity for the test apk and Settings matching the actual values from the Captures' format
  - pass: Shows two screen_info calls on an idle screen with equal screen_signal and a call after a screen change with a different screen_signal (hex strings shown)
  - pass: Records the null case output (package null, activity null, screen_signal present) or states precisely why it could not be produced
  - pass: Has a limits section; no secrets or absolute personal paths; the client script is not committed in the repo
  - fail: screen_signal values elided as '...' so equality cannot be checked
  - fail: Idle screen compared over a clock-ticking status bar and shown 'equal' only once
  - fail: Package for Settings shows com.android.settings but activity copied from a different run
  - fail: Smoke written from unit-test fakes rather than a booted emulator

Healer hint: Most likely failure is the tool-definitions test only bumping the count to 21 without adding screen_info and a fake use case to the asserted name list, so update the names array and the fake deps.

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

- App display name and version (the later app_info extension): the user bound this horizon to package, activity and fingerprint only.
- iOS screen_info and any iOS error code: Android only, matching screen_wait_for_change; iOS UI tools stay UNSUPPORTED_ON_IOS_SIMCTL until an iOS UI backend exists.
- A new ErrorCode for 'no foreground window': the user chose a normal result with null app and activity, to be confirmed against the probe's real shapes.
- Changing screen_wait_for_change, ui_dump, ScreenSignal, UiElement or the Volatile Part decision: the fingerprint reuses the existing function unchanged.
- A baseline-argument form (e.g. passing a prior fingerprint to get changed:true/false) or any comparison logic in the Tool: the agent compares fingerprints itself; screen_wait_for_change already owns waiting.
- Multi-window, split-screen, PiP, secondary display or multi-user foreground resolution: a single focused foreground app is reported; other shapes are recorded as Capture limitations.
- Returning the UI tree, screenshot, current text, orientation or Screen Size: ui_dump and screen_screenshot already provide them.
- Boot port and Ownership refactoring (docs/architecture-backlog.md): screen_info reads a booted Device and does not touch device lifecycle, so it neither opens nor blocks that refactoring, which remains due at the horizon that next touches device lifecycle and before the first iOS Booter adapter.
- device_demo_mode (next in build order), the remaining build-order Tools and the other open older questions (ui_type clipboard paste, adb uninstall refusal text, real .apk install timing, monkey exit 137, logcat, configurable artifacts_dir, partial .png cleanup): one Tool per horizon.
- A new test-apk variant, unless the probe needs a dialog or no-focus screen that no existing variant or system screen can produce: Settings and existing variants are the default proof surface.
- Add app display name and version to screen_info — fails YAGNI: bound out of scope, belongs to the later app_info Tool
- Add a new test-apk variant for dialog or no-focus screens — fails YAGNI: system UI (lock screen, notification shade, Settings dialogs) can produce those Captures
- Add a new ErrorCode for no foreground window — fails YAGNI: user chose a normal ok:true result with null package and activity
- Add baseline argument or changed:true/false comparison to screen_info — fails YAGNI: agent compares screen_signal itself and screen_wait_for_change owns waiting
- Resolve multi-window, split-screen, PiP or multi-display foreground — fails YAGNI: recorded as a Capture limitation only
- iOS screen_info and iOS error code — fails YAGNI: Android only, as for screen_wait_for_change
- Separate phase for memory files, glossary and ledger updates — bookkeeping is a step inside phases, not a phase

## Success criteria

- (1) Real-emulator Captures of dumpsys foreground-window output (normal app, dialog, lock screen, no-focus, mid-boot) are committed as fixtures under src/infrastructure/android/__fixtures__/ with a probe JSON, before any parser code depends on them, and a decision records the chosen dumpsys source and parse rule. (2) screen_info { device } is registered as the twenty-first Tool in its own group file, appended last in main.ts, and returns { ok:true, package, activity, screen_signal } on the normal-app Capture, where screen_signal is exactly screenSignalOf(tree) from src/domain/screen/screen-signal.ts (reused, not re-implemented) and equals the digest screen_wait_for_change would take as its Baseline for the same screen. (3) When no usable foreground window exists (lock screen, mid-transition, no focus) the result is a normal ok:true with package and activity null and screen_signal still present, no new ErrorCode, unless the probe shows a shape that contradicts this, in which case the conflict is surfaced to the user before code. (4) Unknown Device returns DEVICE_NOT_FOUND, a not-running or mid-boot Device returns DEVICE_NOT_BOOTED, a failed tree read propagates UI_DUMP_FAILED, and iOS is not offered (Android only, no iOS error code, as for screen_wait_for_change). (5) Unit tests pass for the parser against every Capture and for the use case with fakes; `npm run check` (strict tsc, eslint with layer boundaries, vitest) is green with no emulator; the Tool-count test is updated. (6) A smoke record in docs/smoke/ from a booted emulator shows the package and activity of at least a test-apk screen and Settings, screen_signal changing across a screen change and staying equal on an idle screen, and the null case where producible; state.md, decisions.md, discoveries.md and GLOSSARY.md are updated.
- Measure dumpsys foreground window with Captures: foreground-app-probe.json committed with predictions written before the run, observed results per scenario and the decision on source, parse rule and null rule, backed by the dumpsys-window Captures.
- Add GetScreenInfo use case with dumpsys parser: GetScreenInfo with its ForegroundApp port, dumpsys parser and Android adapter, with unit tests passing against every Capture and fakes, and npm run check green.
- Register screen_info Tool and record smoke: docs/smoke/horizon-22-screen-info-smoke.md recording the 21-Tool screen_info results from a booted emulator, with screen-info-tools.ts registered and npm run check green.

## Alignment Preview

Shown to the user in chat; planning continued (lite path, non-blocking). The user answered three scoping questions first: result = package + activity + screen signal, probe dumpsys first, null app instead of a new error code when no usable foreground window.

## Quality Gate

Lite path, one critic pass. Critic: 10 of 11 dimensions passed; 1 major (`success-coverage`: success text said `fingerprint` while the phases use `screen_signal`) fixed by rewording the success definition and criteria and renaming the language term; 1 cosmetic note fixed (memory files listed in phase 3 files). Residual accepted debt: earlier `assumptions`/`risks`/`outOfScope` text still says "fingerprint" descriptively. No second critic pass ran; no blockers. Verdict: passed after healing.

## Cost

Agent calls: 7 (Stage 1, Discovery, Stage 3, Stage 4, critic; plus 2 for the abandoned `--like` attempt, which found the template did not fit). Lite-path budget 5–7: within it for this planning run.

## Full analysis

Domain shape: business — The project models Device, Screen Signal, UI Element, Capture and Tool concepts in a layered DDD codebase with a glossary, and screen_info is a use case (foreground app and screen identity for an agent) over ports with a domain rule for the no-foreground-window case, so it is classified by what it is about, not the adb/dumpsys machinery it touches.

**Ubiquitous language**

- **Screen Info** — The result of screen_info for one Device: the Foreground App's package and activity (each nullable) plus the screen_signal.
- **Foreground App** — The app package and activity name of the window that currently has focus on the Device, as read from dumpsys; both are null when there is no usable foreground window.
- **Screen Signal (result field screen_signal)** — The existing sha256 Screen Signal of the ui_dump tree elements, returned by screen_info as the field screen_signal (not 'fingerprint', which GLOSSARY.md avoids); equals the Baseline screen_wait_for_change would take.
- **Capture** — A committed fixture of real command output from the emulator (here dumpsys foreground-window text for normal app, dialog, lock screen, no-focus, mid-boot) that any parser must be written from.
- **No Usable Foreground Window** — A state (lock screen, mid-transition, no focus) in which no app window can be named; reported as a normal result with null package and activity and the fingerprint still present, not as an error.
- **Device** — A running Android emulator addressed by serial, which must be Booted for screen_info; an unknown Device is DEVICE_NOT_FOUND and a not-booted one DEVICE_NOT_BOOTED.

**Assumptions**

- The foreground app package and activity are read from dumpsys (window or activity output, source chosen by the probe), not from the ui_dump tree, because the tree carries no activity name; which dumpsys section is most stable on API 36.1 is a probe finding, not an assumption.
- The fingerprint is computed by reusing screenSignalOf over the tree from the existing UiTreeReader port, so it costs one uiautomator dump (about 2 s) plus one dumpsys call per screen_info call; the two reads are not atomic and a screen change between them is accepted and documented.
- Input is { device } only, mirroring ui_dump; result field names follow the project snake_case/camelCase convention already used by ui_dump and screen_wait_for_change (chosen by the planner at the preview, not an open question).
- The package/activity parser is an infrastructure/android adapter (dumpsys text is an adb detail) behind a small port; the result and null rule live in the application layer; the domain adds at most a ForegroundApp value (package + activity, both nullable together) if the glossary earns it.
- Timeouts: the Adb 30 s default fits a dumpsys call; the worst case is the dump (about 2.2 s) plus dumpsys, well under the 60 s MCP client limit; the probe times dumpsys on a heavy screen to confirm.
- Dumpsys output is large and may include other displays, split-screen or PiP windows; the rule picks the focused/resumed one, and a multi-window or multi-display case is recorded as a Capture limitation, not solved.
- A fresh planning gate is used for the horizon (phases roughly: probe+captures; domain/application/adapter slice; Tool registration + real-emulator smoke), and per the user the slice is small enough to be one cross-cutting phase if under about 250 lines and 10 files.
- The repo already has 20 Tools (screen_wait_for_change is the 20th), so screen_info is the 21st; tool-definitions.test.ts expects 21 names after this horizon.
- The result field for the Screen Signal is named screen_signal, because GLOSSARY.md lists 'fingerprint' under Screen Signal's _Avoid_; the user's word 'fingerprint' is a description, not a field name (flagged at the preview).

**Risks**

- dumpsys output is an unstable, version-dependent text format (mCurrentFocus vs mResumedActivity vs topResumedActivity); a parser written from memory instead of real Captures would silently return wrong or null values on other API levels. Mitigation: probe first, parse only shapes Captured, return null (not a guess) for anything else.
- The focused window can be a dialog, IME, notification shade or system overlay rather than the app (the probe's dialog case); the rule must say which one wins (app window vs. the focused window) and the smoke must show it.
- Tension with the user's null-result choice: a lock screen or no-focus state may still print a plausible-looking window (keyguard, StatusBar, NotificationShade), so 'null' may need a defined rule such as 'package not an app window' rather than 'no match'; to be confirmed against the probe and surfaced to the user if the real shape forces a choice.
- The fingerprint and the package/activity come from two non-atomic reads (uiautomator dump about 2 s, then dumpsys), so on a changing screen they can disagree; reading dumpsys first vs last changes which side is stale.
- Mid-boot: dumpsys on a not-yet-booted Device may print partial text with exit 0 rather than failing; must be classified DEVICE_NOT_BOOTED consistently with horizons 17-21 (exit 20 'Can't find service', 'adb: device offline'), not parsed as a null result.
- Screen Signal is the digest of a UiElement list with no Volatile Part exclusion (decision, horizon 21); a screen with a blinking cursor or clock could change the fingerprint without a real screen change. Probed idle stability held for Settings and the heavy screen, but is not re-opened here; if the lock screen shows a clock the null case will expose it.
- Binding decisions that must not be re-opened: no new Tool files edited (new group file, spread last in main.ts), Screen Signal definition, ErrorCode taxonomy additions only by user choice, probe-before-code (horizons 18/20/21), one Tool per horizon, and the Android-only no-iOS-code rule.
- docs/emulator_mcp.md has no screen_info text (and none for screen_wait_for_change), so the Tool name, input and result field names are not spec-fixed and come from this plan; the app_info tool in the spec (display name/version) must not be pre-empted or conflated.
- Uncommitted memory files noted in horizon 21 discoveries (decisions.md, discoveries.md modified at compaction) and the untracked docs/roadmaps/.tmp/ mean the working tree is not clean; baseline refs (refs/baselines) should be checked before executing.
