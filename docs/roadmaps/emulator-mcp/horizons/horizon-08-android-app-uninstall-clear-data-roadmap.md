# Horizon 8 — Capture uninstall and clear-data output, deliver the app clear data Tool

> A "horizon" is one small, reviewable slice of the emulator-mcp project; this file is its plan. The machine-readable twin is `horizon-08-android-app-uninstall-clear-data-roadmap.json`.

## Executive Summary

### 🎯 What are we trying to achieve?

Record what the real Android emulator prints for the two app teardown commands (`adb uninstall` and `adb shell pm clear`), then let an AI agent clear an installed app's stored data through a new ninth Tool, `app_clear_data`, proven on a real emulator. The app stays installed after clearing. The `app_uninstall` Tool is built in the next horizon on the output recorded here.

### 🧠 Why does this change need to happen?

The server can install, launch, stop and inspect an app, but it cannot reset one or remove one, so an agent cannot return an app to a clean state between test runs. Nobody has recorded what these two commands actually print when the app is missing, when the device is still booting or when it is not running, and this project never writes code that interprets command output before that output has been recorded.

### At a glance

- **Phases:** 5
- **Complexity:** Medium — every step copies an established pattern, but three steps branch on what the recorded output shows.
- **Main risk:** the recorded output may not look as assumed (a missing app indistinguishable from success, or an unfamiliar "still booting" shape), which changes what the parser and adapter must do.
- **Target:** nine Tools listed, the first eight unchanged; `npm run check` green with no emulator; a fourteen-call smoke run recorded line by line.
- **Testing focus:** tests driven by the recorded fixture files, strict matching of command output, exact adb argument arrays, error code + message + hint for every failure, complete real-emulator smoke evidence.

## Implementation plan

### Order of work

```
Phase 1 — Capture uninstall and clear data command output
        ↓  (Phase 2 does not need this phase, it is simply next in order)
Phase 2 — Add the Clear App Data use case
        ↓  (Phase 3 does not need this phase, it is simply next in order)
Phase 3 — Add the pm clear output parser
        ↓  (Phase 4 builds on this phase's result)
Phase 4 — Add the Android App Data Clearer adapter
        ↓  (Phase 5 builds on this phase's result)
Phase 5 — Add the app clear data Tool
```

```mermaid
graph TD
  P0["Capture uninstall and clear data command output (capture-uninstall-and-pm-clear-output)"]
  P1["Add the Clear App Data use case (clear-app-data-use-case)"]
  P2["Add the pm clear output parser (pm-clear-output-parser)"]
  P3["Add the Android App Data Clearer adapter (android-app-data-clearer-adapter)"]
  P4["Add the app clear data Tool (app-clear-data-tool)"]
  P0 --> P2
  P0 --> P3
  P1 --> P3
  P2 --> P3
  P1 --> P4
  P3 --> P4
```

### Phase 1 — Capture uninstall and clear data command output

Technical ID: `capture-uninstall-and-pm-clear-output` · Device Automation · infrastructure layer · small blast radius (how much of the code one phase touches)

**Goal** — Record, as committed Capture fixtures, what the real Medium_Phone_API_36.1 emulator prints and exits with for `adb -s <serial> uninstall <appId>` and `adb -s <serial> shell pm clear <appId>` in four situations each (app installed, app absent, Device still booting, Device not running), so every later parser, error mapping and timeout for the two teardown Tools rests on evidence instead of a guess.

**Why** — This project has a binding rule that no code interpreting a command's output is written before that command's real output has been recorded from the emulator. Nothing has been recorded yet for either command, and two open questions in the project's blocker list (what the commands print, and which 'Device is still booting' shape they show) can only be answered by running them.

**Changes**

- No TypeScript is written in this phase. Work by hand in a terminal, exactly as earlier captures were taken (no capture script exists in the repo and none is added).
- Build the disposable test app with `bash tools/test-apk/build.sh` (produces the git-ignored tools/test-apk/build/test-app.apk, package `com.example.testapp`). Only this package may be uninstalled or cleared; never target a preinstalled package such as com.android.settings.
- Boot the emulator with `emulator -avd Medium_Phone_API_36.1 -no-snapshot-load -no-snapshot-save`, wait until `adb shell getprop sys.boot_completed` prints 1, then `adb -s emulator-5554 install <apk>`.
- For every case below save three flat files in src/infrastructure/android/__fixtures__/ following the existing naming convention `<slug>.<case>.exitcode.txt`, `<slug>.<case>.stdout.txt`, `<slug>.<case>.stderr.txt` (one file per stream per case, never one combined file). Slugs: `pm-clear` and `adb-uninstall`. Cases: `success`, `not-installed`, `mid-boot`, `device-not-running`. That is 24 files.
- Capture order on the Booted Device: (1) `adb -s emulator-5554 shell pm clear com.example.testapp` -> pm-clear.success; (2) `adb -s emulator-5554 uninstall com.example.testapp` -> adb-uninstall.success; (3) the same pm clear again, app now absent -> pm-clear.not-installed; (4) the same uninstall again -> adb-uninstall.not-installed; (5) `adb -s emulator-5556 uninstall com.example.testapp` with the unconnected serial emulator-5556 (as the install capture did) -> adb-uninstall.device-not-running; (6) stop the emulator with `adb -s emulator-5554 emu kill`, wait until `adb devices -l` no longer lists it, then run `adb -s emulator-5554 shell pm clear com.example.testapp` (as the pm path and am force-stop captures did, so the stderr names the same serial the adapter tests use) -> pm-clear.device-not-running.
- Mid-boot cases: reinstall the test app, stop the emulator (`adb -s emulator-5554 emu kill`), cold boot it again with `-no-snapshot-load`, poll `adb devices -l` every 0.2 s until the serial shows state `device`, and while `adb shell getprop sys.boot_completed` is still empty run pm clear first and then uninstall, saving them as the two `mid-boot` cases. Confirm the getprop was still empty right after each command. If the window (about 9 s on this machine) is missed, repeat; a separate cold boot per command is allowed. Stop after 5 cold-boot attempts per command: for a command never caught mid-boot commit no mid-boot files for it and record the fallback wording from the existing decision, 'adb state device is accepted, mid-boot unproven' (then that command has 9 files instead of 12).
- Record wall-clock time of each run in two small files next to the fixtures, `pm-clear.timing.txt` and `adb-uninstall.timing.txt`, in the same tab-separated format as the existing adb-install.timing.txt (scenario, wall_clock_s, command).
- Probe whether data clearing can be proven on the test app, which stores nothing itself: on a Booted Device with the app installed run `adb -s emulator-5554 shell run-as com.example.testapp touch files/marker`, then `pm clear`, then `adb -s emulator-5554 shell run-as com.example.testapp ls files`. Record the three outputs as one discoveries.md line. Rule: if run-as is refused (app not debuggable), record 'data clearing cannot be observed on the test app' and do not change the test app.
- Append one line per finding to docs/roadmaps/emulator-mcp/discoveries.md with the exact command, the attempt count for mid-boot, and the observed exit code and text. State explicitly for each command: (a) is the absent-app output distinguishable from the success output by exit code or text; (b) does the mid-boot output match the device shell shape (exit 20, empty stdout, stderr exactly one line `cmd: Can't find service: <word>`), the install shape (exit 1, that text on stdout and at the end of an stderr line), or something else; (c) is the device-not-running stderr exactly `adb: device '<serial>' not found`.
- Timeout rule to apply and record in decisions.md: take the slowest observed run of each command, multiply by 3 and round up to a multiple of 5 s. If the result is 30 s or less, record 'the default 30 s Adb command timeout is kept'. If it is more, record the computed value as a decision so the later adapter phase adds a dedicated timeout set only in src/interface/main.ts.
- In docs/roadmaps/emulator-mcp/blockers.md edit in place (never delete) the two open horizon 7 entries about uninstall/pm clear output and about which readiness shape applies, appending `— resolved by capture <date> [<fixture file names>]`. If a mid-boot case stayed unproven, say so in the same line instead of marking it resolved.
- Run `npm run check` (type check, lint and unit tests) to confirm the added text files break nothing.

**Files / areas**

- `src/infrastructure/android/__fixtures__/`
- `docs/roadmaps/emulator-mcp/discoveries.md`
- `docs/roadmaps/emulator-mcp/blockers.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Fixture set is complete and follows the one-file-per-stream convention** — `ls src/infrastructure/android/__fixtures__/ | grep -E '^(pm-clear|adb-uninstall)\.'` lists, for each slug, the cases `success`, `not-installed`, `device-not-running`, each with `.exitcode.txt`, `.stdout.txt` and `.stderr.txt`.
- **Fixtures are raw, unedited real output from the stated commands** — Every `*.exitcode.txt` contains only an integer (optionally followed by a newline); `Number(text.trim())` yields the exit code quoted for that case in discoveries.md.
- **Mid-boot case is either proven mid-boot or explicitly recorded as unproven** — discoveries.md has a line for each command's mid-boot attempt stating the number of cold-boot attempts made (1 to 5).
- **Recorded findings state the three decision inputs per command and the run-as probe** — For both `pm clear` and `uninstall`, a discoveries.md line states in words whether the absent-app output differs from the success output and by what (exit code, text, or neither); diffing the two cases' fixture files gives the same answer.
- **Timing is recorded and the timeout rule is applied arithmetically** — `pm-clear.timing.txt` and `adb-uninstall.timing.txt` have the same column layout as `adb-install.timing.txt` (tab-separated: scenario, wall_clock_s, command), one row per captured case.
- **The two open blocker entries are resolved in place and truthfully** — `git diff docs/roadmaps/emulator-mcp/blockers.md` shows the two entries' original wording still present, with text only appended.

**Done when** — The Capture fixture set `pm-clear.*` and `adb-uninstall.*` (success, not-installed, mid-boot or its recorded fallback, device-not-running; three files per case plus one timing file per command) is committed under src/infrastructure/android/__fixtures__/, with each finding written as a line in discoveries.md. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: only .txt fixture files are added under src/infrastructure/android/__fixtures__/; no TypeScript file is added or changed, so no import from src/interface can be introduced.

<details><summary>Reference — full rubric (used when this phase is verified)</summary>

#### Fixture set is complete and follows the one-file-per-stream convention (`fixture-set-shape-and-naming`, minimum score 8)

Every captured case for slugs `pm-clear` and `adb-uninstall` exists as exactly three flat files (exitcode, stdout, stderr) in src/infrastructure/android/__fixtures__/, with no case half-recorded. Scale: 10 = full 24 files (or the fallback count) plus both timing files, zero stray files, names byte-consistent with the existing pm-path.* files; 8 = complete set with a cosmetic deviation that no test would trip over; below 7 = any case missing a stream file or using a combined file.

Pass criteria:

- `ls src/infrastructure/android/__fixtures__/ | grep -E '^(pm-clear|adb-uninstall)\.'` lists, for each slug, the cases `success`, `not-installed`, `device-not-running`, each with `.exitcode.txt`, `.stdout.txt` and `.stderr.txt`.
- For each slug, either all three `mid-boot` files exist, or none exist (never one or two of the three).
- Each slug has one `<slug>.timing.txt`; no other new file (script, .ts, combined .log, .json) is added under the fixtures directory.
- A stream that printed nothing is present as an empty file rather than omitted.
- `git status`/the phase diff shows no added or modified `.ts` file anywhere in the repo.

Failure examples:

- Plausible: the empty stderr of the success case was not saved because 'there was nothing to save', leaving 2 files for that case and breaking the later fixture loader.
- Plausible: mid-boot was caught for pm clear but the developer saved only stdout and exitcode for it after a rushed window, leaving a partial case.
- Files named `pm_clear.success.stdout.txt` or `pm-clear.absent.*` instead of the stated slug and case names.
- A helper capture script committed next to the fixtures.

#### Fixtures are raw, unedited real output from the stated commands (`raw-output-fidelity`, minimum score 8)

Each fixture holds exactly what the real emulator printed for the stated command, with nothing trimmed, re-wrapped, annotated or reconstructed from memory. Scale: 10 = every file is byte-plausible raw output (original trailing newlines kept, exit code file holds only the integer) and the discoveries lines quote text that is literally present in the files; 8 = raw throughout with one harmless normalisation such as a missing final newline in an exitcode file; below 7 = any file hand-edited, commented, or inconsistent with its recorded finding.

Pass criteria:

- Every `*.exitcode.txt` contains only an integer (optionally followed by a newline); `Number(text.trim())` yields the exit code quoted for that case in discoveries.md.
- No fixture contains a shell prompt, the command line itself, a comment, a timestamp or an explanatory note.
- The adb-uninstall `device-not-running` files mention serial `emulator-5556` and the pm-clear ones mention `emulator-5554`, and no fixture mentions any package other than `com.example.testapp`.
- Text quoted in discoveries.md for a case can be found verbatim with `grep -F` in that case's stdout or stderr file.
- stdout and stderr content are in separate files matching the stream they were printed on (not `2>&1` into one file).

Failure examples:

- Plausible: output was captured with `2>&1` and then split by hand, so text that was really on stderr sits in the stdout file.
- Plausible: the editor stripped the trailing newline or converted line endings on save, and the discoveries line says 'stdout exactly `Success\n`' while the file has no newline.
- Plausible: the exitcode file holds `exit=0` or `$? = 0` instead of a bare integer.
- The not-installed case was captured against a different package than the success case.

#### Mid-boot case is either proven mid-boot or explicitly recorded as unproven (`mid-boot-proof-or-recorded-fallback`, minimum score 8)

For each of the two commands separately, the deliverable either proves the capture was taken while the Device was in adb state `device` with `sys.boot_completed` still empty, or records the agreed fallback and commits no mid-boot files for that command. Scale: 10 = per command, attempt count, the getprop-still-empty check after the command, and the outcome are all stated and agree with which files exist; 8 = outcome and attempt count stated per command, getprop check stated for at least the caught ones; below 7 = mid-boot files exist with no evidence the window was hit, or files are absent with no fallback wording.

Pass criteria:

- discoveries.md has a line for each command's mid-boot attempt stating the number of cold-boot attempts made (1 to 5).
- If `<slug>.mid-boot.*` files exist, the matching line states that `adb shell getprop sys.boot_completed` was still empty immediately after the command ran.
- If `<slug>.mid-boot.*` files do not exist, the matching line contains the wording `adb state device is accepted, mid-boot unproven` and states that 5 attempts were made.
- The two commands are reported independently: one may be proven and the other fallback, and the text does not generalise one command's result to the other.

Failure examples:

- Plausible: mid-boot files are committed but their content is identical to the success fixture and no getprop check is recorded, meaning the window was most likely missed and a Booted result was filed as mid-boot.
- Plausible: a single line says 'mid-boot captured' for both commands although uninstall was run after boot had completed.
- Plausible: fallback applied after 3 attempts rather than the 5 required before giving up.
- No mid-boot files and no fallback sentence at all.

#### Recorded findings state the three decision inputs per command and the run-as probe (`findings-answer-the-three-questions`, minimum score 8)

discoveries.md gives, for each command, an explicit answer to (a) absent-app distinguishable from success, (b) which mid-boot shape applies, (c) whether device-not-running stderr is exactly `adb: device '<serial>' not found`, plus the run-as marker probe result, each consistent with the committed files. Scale: 10 = six explicit answers plus the probe, each naming the fixture it rests on and quoting exit code and text; 8 = all answers present and correct, some without fixture names; below 7 = an answer is missing, implied only, or contradicts a fixture.

Pass criteria:

- For both `pm clear` and `uninstall`, a discoveries.md line states in words whether the absent-app output differs from the success output and by what (exit code, text, or neither); diffing the two cases' fixture files gives the same answer.
- For both commands, a line classifies the mid-boot output as one of: device shell shape (exit 20, empty stdout, stderr one line `cmd: Can't find service: <word>`), install shape (exit 1, that text on stdout and at the end of an stderr line), something else (described), or unproven.
- For both commands, a line states whether the device-not-running stderr is exactly `adb: device '<serial>' not found` for the serial that command was run with (emulator-5554 for pm clear, emulator-5556 for uninstall), matching the stderr fixture.
- One line records the three run-as probe outputs (touch, pm clear, ls) or the sentence `data clearing cannot be observed on the test app`; tools/test-apk is unchanged in the diff.
- Each finding line includes the exact command that was run.

Failure examples:

- Plausible: the line says 'absent app prints Failed' but never states whether the exit code also differs, leaving the parser phase to re-derive it.
- Plausible: findings are written for pm clear in full and for uninstall as 'same as above' although the fixtures differ.
- Plausible: run-as was refused and the developer made the test app debuggable to get the probe working, changing tools/test-apk.
- Mid-boot shape described as 'not ready error' without exit code or stream.

#### Timing is recorded and the timeout rule is applied arithmetically (`timing-files-and-timeout-decision`, minimum score 7)

Both timing files exist in the established tab-separated format and decisions.md records the outcome of the rule (slowest run x 3, rounded up to a multiple of 5 s; 30 s or less keeps the default) for each command, reproducible from the timing files. Scale: 10 = a reader can recompute both results from the timing files and gets exactly what decisions.md says, with the slowest scenario named; 8 = correct result recorded, working not shown; below 7 = no decision line, or the recorded value does not follow from the timings.

Pass criteria:

- `pm-clear.timing.txt` and `adb-uninstall.timing.txt` have the same column layout as `adb-install.timing.txt` (tab-separated: scenario, wall_clock_s, command), one row per captured case.
- Taking the largest wall_clock_s per file, multiplying by 3 and rounding up to a multiple of 5 gives the value stated in decisions.md for that command.
- decisions.md contains, per command, either the sentence `the default 30 s Adb command timeout is kept` or a computed dedicated timeout value greater than 30 s.
- No timeout number is added to any source file in this phase.

Failure examples:

- Plausible: only the success run was timed, so the slowest case (often device-not-running or mid-boot) is missing and the rule was applied to the wrong maximum.
- Plausible: decisions.md says 'default kept' for both commands in one sentence without naming the observed maximum.
- Plausible: timing file uses spaces or commas, or a header row the existing file does not have.
- Rounding to nearest instead of up.

#### The two open blocker entries are resolved in place and truthfully (`blocker-entries-edited-in-place`, minimum score 7)

The two horizon 7 entries in blockers.md (uninstall/pm clear output; which readiness shape applies) are kept, with a resolution suffix naming the date and fixture files, and are not marked resolved for anything that stayed unproven. Scale: 10 = both entries retain their original text, carry `— resolved by capture <date> [<fixture names>]` with real file names, and any unproven mid-boot command is named explicitly; 8 = both suffixed correctly with fixture names slightly abbreviated; below 7 = an entry deleted, rewritten, or marked resolved while a mid-boot case is unproven.

Pass criteria:

- `git diff docs/roadmaps/emulator-mcp/blockers.md` shows the two entries' original wording still present, with text only appended.
- Each appended suffix contains a date and a bracketed list of fixture file names that exist in the fixtures directory.
- If either command's mid-boot case used the fallback, the readiness-shape entry says so for that command in the same line and is not described as fully resolved.
- No other blocker entry is changed.

Failure examples:

- Plausible: the readiness entry is marked resolved because pm clear was caught mid-boot, while uninstall fell back to unproven.
- Plausible: the entries were moved to a 'Resolved' section, which the diff shows as a deletion plus an addition.
- Plausible: the suffix lists `pm-clear.*` as a glob rather than the actual file names, or names a mid-boot file that was not committed.

Healer hint: Most likely failure is a discoveries.md line that omits one of the three per-command answers or contradicts the fixture bytes (or mid-boot filed without the getprop-still-empty note), so re-diff each success/not-installed pair and rewrite the finding lines by quoting the fixture files directly.

</details>

### Phase 2 — Add the Clear App Data use case

Technical ID: `clear-app-data-use-case` · Device Automation · application layer · small blast radius (how much of the code one phase touches)

**Goal** — Add the application step that an agent's 'clear this app's data' request runs through: find the Booted Device the agent named, validate the App Identifier, then ask a new single-purpose interface (the App Data Clearer) to clear the data.

**Why** — Every app operation in this server goes through one small class that enforces the same two safety rules in the same order: the Device must exist and be Booted, and the app name must be a valid package name before it can reach a command line. Adding this class first, with a fake in its test, fixes that behaviour without needing an emulator.

**Changes**

- Add a `**Clear App Data**` entry to GLOSSARY.md before the code (same format as the other entries: bold term, one sentence, an `_Avoid_:` line): wiping everything an installed app has stored on a Device while leaving the app installed. Avoid: reset app, wipe app.
- Create src/domain/app/app-data-clearer.ts modelled on the existing src/domain/app/app-terminator.ts: `export interface AppDataClearer { clearData(device: BootedDevice, app: AppId): Promise<void>; }`. It imports only `BootedDevice` from ../device/device.js and `AppId` from ./app-id.js. One interface, one file; do not add it to another port file and do not create a combined 'app manager' interface.
- Create src/application/clear-app-data.ts as a copy of src/application/terminate-app.ts with the port swapped: `export class ClearAppData { constructor(catalogs: readonly DeviceCatalog[], clearer: AppDataClearer) ... execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: { id: string } }> }`. Body order is fixed: `lookUpBootedDevice(this.catalogs, input.device)`, then `AppId.parse(input.appId)`, then `this.clearer.clearData(device, app)`, then return `{ app: { id: app } }`.
- The use case decides nothing about an absent app, a booting Device or timeouts: any DomainError (the project's coded error type) thrown by the port passes through unchanged. Do not add an 'is it installed' pre-check.
- Create src/application/clear-app-data.test.ts by copying the layout of src/application/terminate-app.test.ts, with an in-test fake AppDataClearer. Cases: Booted Device found by Name -> port called once with that Device and the parsed App Identifier, result `{ app: { id } }`; found by Address -> same; unknown Device -> DEVICE_NOT_FOUND and port not called; Device not Running -> DEVICE_NOT_BOOTED and port not called; invalid appId (for example `com.example;rm`) -> INVALID_ARGUMENT and port not called; unknown Device together with an invalid appId -> DEVICE_NOT_FOUND (proves Device lookup runs first); an error thrown by the port is rethrown unchanged.
- Run `npm run check`.

**Files / areas**

- `GLOSSARY.md`
- `src/domain/app/app-data-clearer.ts`
- `src/application/clear-app-data.ts`
- `src/application/clear-app-data.test.ts`

**How to verify**

- **Device lookup runs before App Identifier validation, and the test proves it** — src/application/clear-app-data.test.ts has a case passing an unknown device together with an invalid appId (for example `com.example;rm`) and asserting the error code is `DEVICE_NOT_FOUND`.
- **The port is called once with the resolved Device and the parsed App Identifier, by Name and by Address** — A by-Name case and a by-Address case each assert the fake recorded exactly one call.
- **Errors thrown by the port reach the caller as the same error** — clear-app-data.test.ts has a case where the fake clearer rejects with a coded error and the test asserts the rejection is that same instance (`toBe`) or at minimum the same code, message and hint.
- **The port and use case carry no technical concern beyond what the import rules already block** — src/domain/app/app-data-clearer.ts exports exactly one interface with exactly one method `clearData(device: BootedDevice, app: AppId): Promise<void>` and nothing else.
- **Clear App Data is a glossary term in the established format and the code uses that term** — GLOSSARY.md contains an entry starting `**Clear App Data**` followed by one sentence that says the app stays installed.

**Done when** — The `ClearAppData` use case in src/application/clear-app-data.ts, with its test file passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: app-data-clearer.ts is a type-only interface importing only ../device/device.js and ./app-id.js; it names no infrastructure type (the port returns Promise<void>, never the command output type) and imports no fs or child_process.
- g2: clear-app-data.ts imports only domain types, DeviceCatalog and ./device-lookup.js; it does not reference Adb, the infrastructure hint constant or any parser, and the test uses an in-file fake rather than an infrastructure class.

<details><summary>Reference — full rubric (used when this phase is verified)</summary>

#### Device lookup runs before App Identifier validation, and the test proves it (`lookup-then-validate-order-proven`, minimum score 8)

`ClearAppData.execute` performs Device lookup, then App Identifier parsing, then the port call, and the test file would fail if the first two were swapped. Scale: 10 = the combined unknown-Device-plus-invalid-appId case asserts DEVICE_NOT_FOUND and every rejecting case also asserts the fake was not called; 8 = the combined case exists and most rejecting cases assert no port call; below 7 = order only visible by reading the source, not pinned by a test.

Pass criteria:

- src/application/clear-app-data.test.ts has a case passing an unknown device together with an invalid appId (for example `com.example;rm`) and asserting the error code is `DEVICE_NOT_FOUND`.
- Separate cases assert `DEVICE_NOT_FOUND` (unknown Device), `DEVICE_NOT_BOOTED` (Device not Running) and `INVALID_ARGUMENT` (invalid appId on a Booted Device).
- Each of those four rejecting cases asserts the fake clearer recorded zero calls.
- Swapping the lookup and parse lines in clear-app-data.ts makes at least one test fail (check by reading: the combined case must assert the code, not just that something throws).

Failure examples:

- Plausible: the combined case asserts only `rejects.toThrow()` so it passes whichever check runs first.
- Plausible: invalid-appId case is run against an unknown Device by accident, so INVALID_ARGUMENT on a Booted Device is never exercised.
- Plausible: 'port not called' asserted for unknown Device but forgotten for invalid appId, which is the case that guards the command line.
- Device not Running case missing because the template's catalog fake only had Booted Devices.

#### The port is called once with the resolved Device and the parsed App Identifier, by Name and by Address (`port-receives-resolved-device-and-parsed-app`, minimum score 8)

On success the fake clearer is invoked exactly once with the Booted Device that lookup returned and the App Identifier value produced by parsing, and the result is exactly `{ app: { id } }`. Scale: 10 = both the by-Name and by-Address cases assert call count, both arguments and the full result with deep equality; 8 = both cases present, one asserts arguments loosely; below 7 = only one lookup route tested or arguments not asserted.

Pass criteria:

- A by-Name case and a by-Address case each assert the fake recorded exactly one call.
- Each asserts the first argument is the Device the catalog fake supplied (same Name and Address) and the second equals the appId given.
- Each asserts the resolved value with deep equality against `{ app: { id: '<appId>' } }` — no extra keys such as `ok`, `device` or `cleared`.
- The fake clearer is defined inside the test file and implements the `AppDataClearer` interface type.

Failure examples:

- Plausible: test asserts `toHaveBeenCalled()` without arguments, so passing the raw input string instead of the resolved Device would go unnoticed.
- Plausible: result asserted with `toMatchObject`, hiding an extra field that would change the Tool Result shape.
- Plausible: by-Address case copied from by-Name without changing the input, so both cases look up by Name.

#### Errors thrown by the port reach the caller as the same error (`port-error-passes-through-unchanged`, minimum score 7)

The use case neither catches, wraps nor re-codes an error from the port, and the test pins identity rather than similarity. Scale: 10 = test asserts the rejected value is the very same object the fake threw (for a coded error such as APP_NOT_INSTALLED) and the source has no try/catch; 8 = test asserts code and message equal; below 7 = no passthrough test, or the use case wraps the error.

Pass criteria:

- clear-app-data.test.ts has a case where the fake clearer rejects with a coded error and the test asserts the rejection is that same instance (`toBe`) or at minimum the same code, message and hint.
- clear-app-data.ts contains no `try`, `catch`, `.catch(` or construction of a new error.
- clear-app-data.ts contains no call that checks whether the app is installed before clearing.

Failure examples:

- Plausible: test asserts only `rejects.toThrow(DomainError)`, which would still pass if the use case re-wrapped the error as COMMAND_FAILED.
- Plausible: a defensive catch that adds the appId to the message, changing the wording the adapter owns.
- Plausible: an 'is it installed' pre-check through the App Inspector port added for a nicer error.

#### The port and use case carry no technical concern beyond what the import rules already block (`application-and-domain-stay-technology-free`, minimum score 8)

The new domain interface and application class express only the domain operation: one single-purpose interface in its own file returning `Promise<void>`, and a use case that decides nothing about absent apps, booting Devices or timeouts. Scale: 10 = interface is one method, own file, no technical vocabulary in either file, constructor takes exactly catalogs and the clearer; 8 = as above with a stray technical word in a comment; below 7 = port returns or accepts a technical type, is merged into another port file, or the use case takes a timeout or branches on an outcome.

Pass criteria:

- src/domain/app/app-data-clearer.ts exports exactly one interface with exactly one method `clearData(device: BootedDevice, app: AppId): Promise<void>` and nothing else.
- No existing port file under src/domain/app is modified, and no combined 'app manager' interface is introduced.
- Neither new source file contains the words `adb`, `pm`, `shell`, `stdout`, `exitCode` or `timeout` in code (identifiers, types or string literals).
- `ClearAppData`'s constructor takes exactly two parameters (the Device catalogs and the clearer) and `execute` contains no `if`/`switch` of its own.
- `npm run check` passes, showing the domain and application import rules hold for the new files.

Failure examples:

- Plausible: port typed as returning `Promise<{ cleared: boolean }>` 'so the Tool can report it', which pre-decides the absent-app question the adapter owns.
- Plausible: `clearData` added to app-terminator.ts because the two files looked alike.
- Plausible: an optional `timeoutMs` threaded through the use case input in anticipation of a slow command.
- Plausible: use case catches a not-installed error and returns success.

#### Clear App Data is a glossary term in the established format and the code uses that term (`glossary-term-defined-and-used`, minimum score 7)

GLOSSARY.md defines **Clear App Data** in the same shape as its neighbours and the new code's names follow it. Scale: 10 = bold term, one sentence stating data is wiped while the app stays installed, `_Avoid_:` line listing reset app and wipe app, and no avoided word appears in any new identifier, test title or comment; 8 = entry correct, one avoided word in a test title; below 7 = entry missing, differently formatted, or identifiers use an avoided term.

Pass criteria:

- GLOSSARY.md contains an entry starting `**Clear App Data**` followed by one sentence that says the app stays installed.
- The entry has an `_Avoid_:` line naming `reset app` and `wipe app`, formatted like the entries around it.
- `grep -riE 'reset|wipe' src/domain/app/app-data-clearer.ts src/application/clear-app-data*.ts` returns nothing.
- Class, interface and method names use Clear/Clearer (`ClearAppData`, `AppDataClearer`, `clearData`).

Failure examples:

- Plausible: definition says 'removes the app's data' without saying the app remains installed, which is the fact that separates it from uninstall.
- Plausible: test titles say 'wipes the app' although the glossary lists that as avoided.
- Plausible: entry added as a bullet or heading rather than the bold-term format used by the other entries.

Healer hint: Most likely failure is a rejecting test that asserts only that something throws (or omits the port-not-called check), so tighten each rejecting case to assert the exact error code and zero fake calls and make the passthrough case assert the same error instance.

</details>

### Phase 3 — Add the pm clear output parser

Technical ID: `pm-clear-output-parser` · Device Automation · infrastructure layer · small blast radius (how much of the code one phase touches)

**Goal** — Add a pure function that reads the exit code and output text of `adb shell pm clear <appId>` and names which outcome it is, using only the shapes present in the committed `pm-clear.*` Capture fixtures.

**Why** — The command's result has to be turned into a small set of named outcomes before anything can decide between success, 'app is not installed' and an unexpected failure. Keeping this as a separate function with no side effects lets every recorded real output be tested directly, byte for byte.

**Changes**

- Create src/infrastructure/android/pm-clear-parser.ts modelled on src/infrastructure/android/pm-path-parser.ts: `export function parsePmClear(output: CommandOutput): PmClearOutcome`, where CommandOutput is the existing { exitCode, stdout, stderr } type returned by Adb. No I/O, no thrown errors, no error codes: it only classifies.
- Outcome set, decided by reading the captures (do not presume the text): always `'cleared'` (matches exactly the pm-clear.success shape: its exit code and its trimmed stdout/stderr) and `'error'` (anything else).
- Rule for the absent app: compare pm-clear.not-installed.* with pm-clear.success.*. If they differ in exit code or text, add a third outcome `'not-installed'` that matches the not-installed capture's exact exit code and trimmed text. If they are identical (as `am force-stop` was), add no such outcome: an absent app then parses as `'cleared'`.
- Rule for the booting Device: look at pm-clear.mid-boot.*. If it is exit 20, empty stdout and stderr exactly one line `cmd: Can't find service: <word>`, add nothing, because Adb's shell method already turns that exact shape into DEVICE_NOT_BOOTED before a parser sees it. If it is any other shape, add a `'not-booted'` outcome matching that exact captured shape here (as the launch command's exit 137 is handled beside its own parser); do not loosen or edit Adb's exit-20 matcher. If mid-boot was recorded as unproven, add nothing.
- Match strictly: an output that is close to, but not exactly, a captured shape (extra line, different exit code with the success text, success text on the wrong stream) is `'error'`.
- Create src/infrastructure/android/pm-clear-parser.test.ts modelled on pm-path-parser.test.ts, loading fixtures with the same inline helper used elsewhere (`readFileSync(new URL('./__fixtures__/<file>', import.meta.url), 'utf8')`, exit code via `Number(text.trim())`). One test per committed fixture case asserting its outcome, plus hand-written near-miss cases asserting `'error'` (exit 0 with empty output, the success text with exit 1, an unseen Java exception text).
- Add a header comment in the parser naming the fixture each outcome rests on.
- Run `npm run check`.

**Files / areas**

- `src/infrastructure/android/pm-clear-parser.ts`
- `src/infrastructure/android/pm-clear-parser.test.ts`

**How to verify**

- **The outcome set is exactly what the committed pm-clear fixtures justify** — Diff `pm-clear.success.*` against `pm-clear.not-installed.*`: if any of the three files differ, the outcome type includes `'not-installed'`; if all three are identical, it does not.
- **Anything not exactly a captured shape is classified as error** — The test file has hand-written cases asserting `'error'` for: exit 0 with empty stdout and stderr; the success text with exit 1; an unseen Java exception text.
- **Every committed pm-clear case is asserted from its fixture files, not from retyped strings** — The number of fixture-driven tests equals the number of committed `pm-clear.<case>` triples (3 or 4).
- **The parser only classifies and stays inside its layer** — pm-clear-parser.ts contains no `throw`, no import of the project's coded error type and no error-code string such as `APP_NOT_INSTALLED` or `COMMAND_FAILED`.
- **A header comment names the fixture each outcome rests on** — The header comment of pm-clear-parser.ts lists each member of the outcome type with at least one fixture file name.

**Done when** — The `parsePmClear` function in src/infrastructure/android/pm-clear-parser.ts, with a test asserting the outcome of every committed pm-clear fixture passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Capture uninstall and clear data command output

**Guards**

- g3: the parser and its test import only the command output type from infrastructure and Node's fs/url in the test; nothing from src/interface.

<details><summary>Reference — full rubric (used when this phase is verified)</summary>

#### The outcome set is exactly what the committed pm-clear fixtures justify (`outcome-set-justified-by-fixtures`, minimum score 8)

`PmClearOutcome` contains `'cleared'` and `'error'`, plus `'not-installed'` only if the not-installed fixture differs from the success fixture, plus `'not-booted'` only if a mid-boot fixture exists and is not the exit-20 device shell shape; nothing else. Scale: 10 = every outcome present is traceable to a fixture difference a reviewer can reproduce with `diff`, and every absent outcome is absent for the stated reason; 8 = set is correct, justification only partly written down; below 7 = an outcome exists that no fixture supports, or a fixture-supported distinction is missing.

Pass criteria:

- Diff `pm-clear.success.*` against `pm-clear.not-installed.*`: if any of the three files differ, the outcome type includes `'not-installed'`; if all three are identical, it does not.
- If `pm-clear.mid-boot.*` files exist and show exit 20, empty stdout and stderr of exactly one line `cmd: Can't find service: <word>`, the outcome type has no `'not-booted'`; if they show any other shape, it has `'not-booted'`; if no mid-boot files exist, it has no `'not-booted'`.
- The outcome type has no members beyond `'cleared'`, `'error'` and the two conditional ones.
- The test file asserts, for the not-installed fixture, the outcome this rule yields (`'not-installed'` or `'cleared'`).

Failure examples:

- Plausible: a `'not-installed'` outcome added from knowledge of what pm usually prints, while the committed fixtures are identical to success.
- Plausible: `'not-booted'` added for the exit-20 shape 'for completeness', duplicating what Adb's shell method already handles.
- Plausible: an extra `'device-not-running'` outcome added because that fixture exists, although Adb handles it before the parser.
- Not-installed fixture differs only by exit code and the developer, comparing text only, treated it as identical.

#### Anything not exactly a captured shape is classified as error (`strict-shape-matching-near-misses`, minimum score 8)

Each non-error outcome is matched on exit code AND both streams together, so an output that resembles a captured shape on one axis only is `'error'`. Scale: 10 = near-miss tests cover wrong exit code with right text, right exit code with empty output, right text on the wrong stream, an extra line, and an unseen exception text; 8 = the three named near-misses (exit 0 with empty output, success text with exit 1, unseen Java exception) are tested and pass; below 7 = matching uses substring/`includes` or checks one axis only.

Pass criteria:

- The test file has hand-written cases asserting `'error'` for: exit 0 with empty stdout and stderr; the success text with exit 1; an unseen Java exception text.
- A case asserts `'error'` when the success text appears on the other stream than in the success fixture, or when an extra line follows it.
- In pm-clear-parser.ts each non-error outcome's condition checks the exit code and both stdout and stderr (reading the source: no outcome is decided by `includes`/`startsWith`/a loose regex on one stream alone).
- If `'not-installed'` exists, a near-miss for it (its text with the success exit code, or vice versa) is asserted as `'error'`.

Failure examples:

- Plausible: `stdout.includes('Success')` used, so `Success` followed by a warning line or a Java stack trace still counts as cleared.
- Plausible: parser checks stdout and exit code but ignores stderr, so success text with unexpected stderr noise is cleared.
- Plausible: near-miss tests exist for `'cleared'` but none for the `'not-installed'` shape.
- Trimming applied so aggressively (all whitespace collapsed) that a multi-line output matches a one-line shape.

#### Every committed pm-clear case is asserted from its fixture files, not from retyped strings (`tests-load-committed-fixtures`, minimum score 8)

The test reads each committed `pm-clear.<case>` triple from disk with the established inline helper and asserts its outcome, so a later change to a fixture changes the test result. Scale: 10 = one test per committed case (including device-not-running and, if present, mid-boot) with the exit code read via `Number(text.trim())` and no fixture text duplicated in the test; 8 = all cases loaded from disk, one case's expected outcome under-explained; below 7 = fixture text pasted into the test or a committed case not asserted.

Pass criteria:

- The number of fixture-driven tests equals the number of committed `pm-clear.<case>` triples (3 or 4).
- Each loads all three files with `readFileSync(new URL('./__fixtures__/<file>', import.meta.url), 'utf8')` and passes the untrimmed stdout/stderr to `parsePmClear`.
- The device-not-running fixture has a test stating what the parser returns for it (it is `'error'` unless a captured rule says otherwise).
- If mid-boot files are committed, a test asserts their outcome; if not, no test references a mid-boot file.

Failure examples:

- Plausible: the success test builds `{ exitCode: 0, stdout: 'Success\n', stderr: '' }` by hand, so it passes even if the real fixture has different bytes.
- Plausible: device-not-running fixture skipped because 'Adb handles it', leaving the parser's behaviour for it undefined by test.
- Plausible: fixtures trimmed in the test helper before being passed in, hiding that the parser mishandles the real trailing newline.
- A test references `pm-clear.mid-boot.*` that was never committed and is skipped with `it.skip`.

#### The parser only classifies and stays inside its layer (`classifier-only-no-policy`, minimum score 8)

`parsePmClear` is a total, side-effect-free function from command output to an outcome name: it throws nothing, knows no error codes or agent-facing wording, and leaves Adb's readiness matching untouched. Scale: 10 = function returns for every input, file imports only the command output type, no error code or message text appears, and adb.ts is unchanged in the diff; 8 = as above with an unnecessary helper export; below 7 = parser throws, imports the domain error type, or adb.ts was edited.

Pass criteria:

- pm-clear-parser.ts contains no `throw`, no import of the project's coded error type and no error-code string such as `APP_NOT_INSTALLED` or `COMMAND_FAILED`.
- It contains no file, process or clock access and no agent-facing message or hint text.
- The function has a final fallthrough returning `'error'` so every input yields an outcome.
- `git diff` for this phase shows no change to src/infrastructure/android/adb.ts.
- `npm run check` passes.

Failure examples:

- Plausible: parser throws the not-installed error directly 'to save a switch in the adapter', moving the absent-app decision into the wrong file.
- Plausible: Adb's exit-20 matcher loosened so the pm clear mid-boot shape is caught there instead of adding `'not-booted'` here.
- Plausible: outcome returned as an object carrying a human-readable message that the adapter is expected to forward.

#### A header comment names the fixture each outcome rests on (`outcome-fixture-traceability-comment`, minimum score 7)

The parser file opens with a comment mapping every outcome to the committed fixture(s) that justify it and stating why any conditional outcome is absent. Scale: 10 = each outcome names real fixture files and the absence of `'not-installed'`/`'not-booted'` is explained in one phrase each; 8 = every present outcome mapped to real file names; below 7 = no comment, or it names files that do not exist.

Pass criteria:

- The header comment of pm-clear-parser.ts lists each member of the outcome type with at least one fixture file name.
- Every fixture name in the comment exists in src/infrastructure/android/__fixtures__/.
- If `'not-installed'` or `'not-booted'` is absent, the comment says why (identical to success; handled by Adb's shell method; mid-boot unproven).

Failure examples:

- Plausible: comment copied from pm-path-parser.ts and still naming `pm-path.*` fixtures.
- Plausible: comment lists `pm-clear.mid-boot` although the fallback was recorded and no such files were committed.
- Plausible: `'error'` documented but the reason an absent app parses as `'cleared'` is left unstated.

Healer hint: Most likely failure is loose matching (substring or one-stream checks) or an outcome not backed by the committed fixtures, so re-diff success versus not-installed, match on exit code plus both trimmed streams, and add the wrong-stream and extra-line near-miss tests.

</details>

### Phase 4 — Add the Android App Data Clearer adapter

Technical ID: `android-app-data-clearer-adapter` · Device Automation · infrastructure layer · small blast radius (how much of the code one phase touches)

**Goal** — Add the Android implementation of the App Data Clearer interface: it runs `pm clear <appId>` on the Booted Device through Adb (the project's single wrapper around the adb program) and turns the parsed outcome into either success or a coded error an agent can act on.

**Why** — The use case knows what to ask for and the parser knows how to read the answer; this class connects them to the real adb command. It is the one place that decides which error code an agent sees for each outcome of this command.

**Changes**

- Create src/infrastructure/android/android-app-data-clearer.ts modelled on src/infrastructure/android/android-app-inspector.ts: `export class AndroidAppDataClearer implements AppDataClearer { constructor(private readonly adb: Adb) {} async clearData(device: BootedDevice, app: AppId): Promise<void> }`.
- Body: `const output = await this.adb.shell(device.address, ['pm', 'clear', app])`, then switch on `parsePmClear(output)`. The app name reaches adb only as the already validated AppId type; the command words `pm` and `clear` are literals; no string concatenation and no escaping. No change to src/infrastructure/android/adb.ts is needed or allowed in this phase.
- Mapping: `'cleared'` -> return. `'error'` -> `throw this.adb.commandFailed('adb shell pm clear', output)` (Adb's existing builder for COMMAND_FAILED).
- If the parser has a `'not-installed'` outcome (the capture distinguishes an absent app): throw DomainError with the existing code APP_NOT_INSTALLED, message `App <appId> is not installed on <device.address>` (same wording as the launch adapter) and hint `Install it with app_install, or check with app_info.` This is the rule the user fixed at the plan preview: an absent app is an error only when the command's own output shows it. If the parser has no such outcome (output identical to success), an absent app is an idempotent success, as it is for app terminate. Append whichever rule applied to docs/roadmaps/emulator-mcp/decisions.md with the fixture name it rests on.
- If the parser has a `'not-booted'` outcome: throw DomainError DEVICE_NOT_BOOTED, message `Device <address> has not finished booting`, hint imported as `NOT_READY_HINT` from ./adb.js (do not copy the literal text).
- Do not add any new error code: every code used here already exists in src/domain/shared/errors.ts. Do not add a timeout parameter unless the capture phase recorded a decision that the default 30 s is too short; in that case take `{ clearTimeoutMs }` as a second constructor argument (as AndroidAppInstaller takes installTimeoutMs) and leave the number itself to main.ts.
- Create src/infrastructure/android/android-app-data-clearer.test.ts modelled on android-app-terminator.test.ts: build `new Adb(new FakeCommandRunner(), { adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 })` (the Fake Command Runner is the scripted stand-in for running programs; Adb itself is never faked) and script responses from the committed fixtures. Cases: success fixture -> resolves; not-installed fixture -> the outcome the rule above selected; mid-boot fixture (if captured) -> DEVICE_NOT_BOOTED 'has not finished booting'; device-not-running fixture -> DEVICE_NOT_BOOTED 'is not running'; an unseen non-zero exit -> COMMAND_FAILED; runner timeout -> COMMAND_TIMEOUT passes through; exact call assertion `runner.calls` equals one entry `{ command: adbPath, args: ['-s', 'emulator-5554', 'shell', 'pm', 'clear', 'com.example.testapp'], timeoutMs: 7_321 }`.
- Run `npm run check`.

**Files / areas**

- `src/infrastructure/android/android-app-data-clearer.ts`
- `src/infrastructure/android/android-app-data-clearer.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **The adapter issues exactly one adb call with the exact argument array and the injected timeout** — android-app-data-clearer.test.ts asserts the whole `runner.calls` array equals one entry with command `/opt/sdk/platform-tools/adb`, the six-element args array above and `timeoutMs: 7_321`.
- **Each parser outcome maps to the agreed result, code, message and hint** — Success fixture -> the promise resolves with no value.
- **The absent-app rule is recorded in decisions.md and matches code and test** — docs/roadmaps/emulator-mcp/decisions.md has a new appended entry for horizon 8 stating whether an absent app gives `APP_NOT_INSTALLED` or success for clear data.
- **Not-running, mid-boot and timeout paths are exercised with the committed fixtures** — A test scripts `pm-clear.device-not-running.*` from disk for a Device at address `emulator-5554` (the serial that fixture names) and asserts `DEVICE_NOT_BOOTED` with a message containing `is not running`.
- **The adapter changes nothing outside its own seam** — `git diff --stat` for this phase lists only android-app-data-clearer.ts, its test file and docs/roadmaps/emulator-mcp/decisions.md.

**Done when** — The `AndroidAppDataClearer` class in src/infrastructure/android/android-app-data-clearer.ts, with its fixture-driven test passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Capture uninstall and clear data command output; Add the Clear App Data use case; Add the pm clear output parser

**Guards**

- g3: the adapter imports the domain port and value types, ./adb.js and ./pm-clear-parser.js only; nothing from src/interface, and agent-facing wording stays in this file rather than being imported from Tool descriptions.

<details><summary>Reference — full rubric (used when this phase is verified)</summary>

#### The adapter issues exactly one adb call with the exact argument array and the injected timeout (`exact-adb-invocation-pinned`, minimum score 8)

Clearing data results in a single Command Runner call whose command, argument array and timeout are asserted in full, with the app name passed only as the validated App Identifier. Scale: 10 = test asserts `runner.calls` deep-equals one entry `{ command: adbPath, args: ['-s','emulator-5554','shell','pm','clear','com.example.testapp'], timeoutMs: 7_321 }` and the source builds the arguments as an array of literals plus the AppId; 8 = full args asserted, timeout asserted separately; below 7 = args asserted partially or built by string concatenation.

Pass criteria:

- android-app-data-clearer.test.ts asserts the whole `runner.calls` array equals one entry with command `/opt/sdk/platform-tools/adb`, the six-element args array above and `timeoutMs: 7_321`.
- The test constructs the real `Adb` over a `FakeCommandRunner`; no fake or mock of `Adb` appears.
- In android-app-data-clearer.ts the call is `this.adb.shell(device.address, ['pm', 'clear', app])` — no template string, `join`, quoting or escaping.
- `clearData`'s `app` parameter is typed `AppId`, not `string`.

Failure examples:

- Plausible: test asserts `calls[0].args` contains `'clear'` rather than the whole array, so an extra flag such as `--user 0` would pass.
- Plausible: timeout not asserted, so a hard-coded 30_000 in the adapter would go unnoticed against the 7_321 configured.
- Plausible: argument passed as one string `'pm clear ' + app`.
- Adb replaced by a hand-written stub exposing only `shell`.

#### Each parser outcome maps to the agreed result, code, message and hint (`every-outcome-mapped-with-agreed-wording`, minimum score 8)

The adapter's switch covers every member of the parser's outcome type and produces for each the result this phase's rule prescribes, using only existing error codes. Scale: 10 = every outcome that exists has a fixture-driven test asserting code, full message and hint, and an unseen non-zero exit is asserted as COMMAND_FAILED built by Adb's own builder; 8 = every outcome tested for code and message, hint asserted for most; below 7 = an outcome falls through untested or a message deviates from the stated wording.

Pass criteria:

- Success fixture -> the promise resolves with no value.
- Unseen non-zero exit -> error code `COMMAND_FAILED`, produced via `this.adb.commandFailed('adb shell pm clear', output)` (no hand-built COMMAND_FAILED).
- If the parser has `'not-installed'`: not-installed fixture -> code `APP_NOT_INSTALLED`, message `App com.example.testapp is not installed on emulator-5554`, hint `Install it with app_install, or check with app_info.`; if it has no such outcome: not-installed fixture -> resolves.
- If the parser has `'not-booted'`: that fixture -> code `DEVICE_NOT_BOOTED`, message `Device emulator-5554 has not finished booting`.
- The switch has no `default` that silently returns success; a parser outcome with no case would be a type error.
- `git diff` shows src/domain/shared/errors.ts unchanged.

Failure examples:

- Plausible: tests assert only the error code, so a message naming the Device Name instead of the Address, or a missing hint, passes.
- Plausible: `default: return;` in the switch, so a future parser outcome becomes silent success.
- Plausible: COMMAND_FAILED thrown with a locally written message instead of Adb's builder, dropping the captured output from the error.
- Plausible: a new code such as APP_CLEAR_FAILED added for the error outcome.

#### The absent-app rule is recorded in decisions.md and matches code and test (`absent-app-rule-recorded-and-consistent`, minimum score 8)

decisions.md states which absent-app rule applies to app clear data (APP_NOT_INSTALLED, or idempotent success) and names the fixture it rests on, and that statement agrees with what the adapter does and what its test asserts. Scale: 10 = one appended decision naming the rule, the reason (output differs from / is identical to success) and the exact fixture file names, with code and test in agreement; 8 = rule and fixture recorded, reason terse; below 7 = no decision entry, or it contradicts the code.

Pass criteria:

- docs/roadmaps/emulator-mcp/decisions.md has a new appended entry for horizon 8 stating whether an absent app gives `APP_NOT_INSTALLED` or success for clear data.
- The entry names `pm-clear.not-installed` (and `pm-clear.success`) fixture files that exist.
- The adapter test's not-installed case asserts the same result the entry states.
- No earlier decision entry is edited or removed in the diff.

Failure examples:

- Plausible: the decision is written only in a code comment and decisions.md is untouched, leaving the Tool phase with nothing to quote.
- Plausible: entry says 'absent app is an error' without naming the fixture, so it reads as a preference rather than a capture-backed rule.
- Plausible: decision recorded as idempotent success while the test asserts APP_NOT_INSTALLED after a late parser change.

#### Not-running, mid-boot and timeout paths are exercised with the committed fixtures (`readiness-and-timeout-paths-from-fixtures`, minimum score 8)

The adapter test scripts the real device-not-running fixture, the mid-boot fixture if one was committed, and a runner timeout, and asserts the distinct agent-facing result for each without duplicating Adb's hint text. Scale: 10 = each available path asserts code plus the distinguishing message phrase, the mid-boot test is present exactly when the fixture is, and any hint is the imported `NOT_READY_HINT`; 8 = all available paths tested for code and phrase; below 7 = a path is tested with hand-typed output or the two DEVICE_NOT_BOOTED meanings are not told apart.

Pass criteria:

- A test scripts `pm-clear.device-not-running.*` from disk for a Device at address `emulator-5554` (the serial that fixture names) and asserts `DEVICE_NOT_BOOTED` with a message containing `is not running`.
- If `pm-clear.mid-boot.*` is committed, a test scripts it from disk and asserts `DEVICE_NOT_BOOTED` with a message containing `has not finished booting`; if not committed, no mid-boot test exists and no mid-boot output is hand-typed.
- A test makes the Fake Command Runner time out and asserts the error code `COMMAND_TIMEOUT` reaches the caller unchanged.
- If the adapter throws DEVICE_NOT_BOOTED itself, its hint is `NOT_READY_HINT` imported from `./adb.js`; the hint's literal text does not appear in android-app-data-clearer.ts.
- The constructor takes a second `{ clearTimeoutMs }` argument only if decisions.md records a dedicated timeout above 30 s; otherwise it takes `adb` alone.

Failure examples:

- Plausible: both not-ready tests assert only the code `DEVICE_NOT_BOOTED`, so the 'is not running' and 'has not finished booting' paths could be swapped unnoticed.
- Plausible: mid-boot was recorded as unproven but the developer wrote a mid-boot test with a guessed exit-20 output anyway.
- Plausible: the not-ready hint sentence copied into the adapter as a string literal.
- Plausible: a `clearTimeoutMs` option added 'for symmetry with the installer' with no recorded decision.

#### The adapter changes nothing outside its own seam (`adapter-confined-to-its-seam`, minimum score 7)

The phase adds one adapter class behind the existing port and leaves Adb, the parser's contract and the error catalogue as they were. Scale: 10 = diff touches only the adapter, its test and decisions.md, the class declares `implements AppDataClearer`, and holds no state beyond the injected Adb; 8 = as above with a trivial unrelated formatting change; below 7 = adb.ts or the port edited, or agent-facing wording imported from another layer.

Pass criteria:

- `git diff --stat` for this phase lists only android-app-data-clearer.ts, its test file and docs/roadmaps/emulator-mcp/decisions.md.
- The class is declared `implements AppDataClearer` and its only dependency is the injected `Adb`.
- The adapter imports from the domain (port, Device and App Identifier types, coded error type), `./adb.js` and `./pm-clear-parser.js` only.
- `npm run check` passes.

Failure examples:

- Plausible: a small `clear()` convenience method added to adb.ts although the phase forbids touching it.
- Plausible: the port's return type changed to carry a flag because the adapter 'knows' whether the app was absent.
- Plausible: the 'is not installed' wording extracted into a shared helper file, pulling the launch adapter into this diff.

Healer hint: Most likely failure is the absent-app rule missing from decisions.md or tests asserting only error codes, so append the decision with the fixture names and extend each error test to assert the full message and hint.

</details>

### Phase 5 — Add the app clear data Tool

Technical ID: `app-clear-data-tool` · Device Automation · interface layer · medium blast radius (how much of the code one phase touches)

**Goal** — Make `app_clear_data` callable by an agent over MCP (the protocol agents use to call this server's Tools): register the Tool, connect it to the Clear App Data use case and the Android adapter, and prove it on the real emulator with a recorded smoke run.

**Why** — Until the Tool is registered and wired in the server's start-up file, none of the earlier work is reachable by an agent. Unit tests use a scripted stand-in for adb, so only a run against the real emulator shows the command actually works, which is why the smoke run is part of this phase.

**Changes**

- Before editing any file: run `npm run build` on the current commit, start the built server with a throwaway MCP SDK stdio client kept outside the repo, and save its tools/list output outside the repo. This is the baseline the first eight Tools are compared against in the smoke run.
- In src/interface/mcp/app-tools.ts add `APP_CLEAR_DATA_DESCRIPTION`. It must say in plain words: clears all stored data of an installed app on a Booted Device and leaves the app installed; arguments `device` (Name or Address) and `appId` (Android package name); what happens when the app is not installed (APP_NOT_INSTALLED or success, exactly as the adapter phase recorded in decisions.md); and that a Device that is not booted gives DEVICE_NOT_BOOTED.
- In the same file add `clearAppData: Pick<ClearAppData, 'execute'>` to `interface AppToolUseCases` and append one `defineTool({ name: 'app_clear_data', description: APP_CLEAR_DATA_DESCRIPTION, inputShape: appInputShape, run: (input) => useCases.clearAppData.execute(input) })` entry AFTER app_install in the array `appTools` returns, so the existing eight Tools keep their order. Reuse the existing shared `appInputShape` ({ device: z.string(), appId: z.string() }); do not change any existing description or definition.
- In src/interface/main.ts construct `new AndroidAppDataClearer(adb)` from the one existing Adb instance and `new ClearAppData(catalogs, clearer)`, and pass it as `clearAppData` into `appTools({...})`. Add a timeout literal here only if the capture phase recorded that one is needed.
- In src/interface/mcp/tool-definitions.test.ts: add `clearAppData` to `realDefinitions()`; change the pinned list test to nine names with `app_clear_data` last (rename the test title from 'eight'); add `app_clear_data` to the loop that checks `device` and `appId` are required; add a key-phrase row for the new description (for example 'leaves the app installed' and the absent-app wording).
- Run `npm run check`, then `npm run build` (the smoke client runs the compiled dist/interface/main.js, which is git-ignored).
- Smoke run on the real emulator, using a throwaway MCP SDK stdio client kept outside the repo (as in earlier horizons; do not commit it). Append one line per call to docs/roadmaps/emulator-mcp/discoveries.md in the existing format `- [landed] <date> | horizon 8 | app_clear_data smoke <case> | <call> -> <full observed Tool Result JSON> -> as expected / differs: ...`.
- Required smoke calls, in order: (1) tools/list -> record the nine names as a JSON array and confirm the first eight Tools' name, description and input schema are identical to the previous build's tools/list output (take that output from the commit before this phase); (2) device_boot Medium_Phone_API_36.1; (3) app_install of the test .apk; (4) if the capture phase found `run-as` works, plant the marker file with adb directly; (5) app_clear_data by Name with com.example.testapp -> `{ ok:true, app:{ id } }`; (6) if a marker was planted, list it with adb and record that it is gone, otherwise record 'data clearing not observable on the test app'; (7) app_info com.example.testapp -> installed:true; (8) app_clear_data by Address (emulator-5554) -> success; (9) app_clear_data with the never-installed id com.example.absent -> the absent-app result recorded in decisions.md; (10) app_clear_data with appId `not a package` -> INVALID_ARGUMENT; (11) app_clear_data with an unknown device and a valid appId -> DEVICE_NOT_FOUND; (12) unknown device and invalid appId together -> DEVICE_NOT_FOUND (Device lookup runs first); (13) device_shutdown, then app_clear_data by Name -> DEVICE_NOT_BOOTED; (14) app_clear_data by the now stale Address emulator-5554 -> record what is observed (earlier horizons observed DEVICE_NOT_FOUND). No call may return a raw stack trace.
- If any observed result differs from what the fixtures predicted, record it as a discovery and fix the parser or adapter test first using a newly saved fixture, never by guessing.
- Close out project memory inside this phase: copy the 'Agreed work not yet delivered' (Boot port and Ownership) section of docs/roadmaps/emulator-mcp/next-horizon-brief.md forward unchanged, and add the remaining app uninstall work to that brief.

**Files / areas**

- `src/interface/mcp/app-tools.ts`
- `src/interface/main.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `docs/roadmaps/emulator-mcp/discoveries.md`
- `docs/roadmaps/emulator-mcp/next-horizon-brief.md`

**How to verify**

- **The eight existing Tools are identical to the previous build and app_clear_data is ninth** — src/interface/mcp/tool-definitions.test.ts pins a list of nine names with `app_clear_data` last and its title no longer says 'eight'.
- **The Tool description tells an agent what actually happens, including the absent-app case** — The description says the app remains installed, names `device` (Name or Address) and `appId` (Android package name), and mentions `DEVICE_NOT_BOOTED` for a Device that is not booted.
- **Wiring lives in main.ts and the Tool definition holds no logic** — The `app_clear_data` entry is built with `defineTool` and its `run` is `(input) => useCases.clearAppData.execute(input)` with no extra validation, mapping or try/catch.
- **The real-emulator smoke run records every required call, in order, with full observed results** — discoveries.md has lines of the form `- [landed] <date> | horizon 8 | app_clear_data smoke <case> | <call> -> <JSON> -> as expected / differs: ...` for: tools/list; device_boot; app_install; clear by Name; app_info after clear; clear by Address; never-installed app; invalid appId; unknown Device; unknown Device with invalid appId; clear after device_shutdown by Name; clear by the stale Address — plus the marker plant and marker check lines (or the sentence `data clearing not observable on the test app`).
- **Conditional and surprising smoke observations are recorded as observed, not as expected** — If the capture phase recorded that `run-as` works: a line shows the marker being planted with adb and a later line shows the adb listing with the marker gone. If it recorded run-as as refused: a line states `data clearing not observable on the test app` and no marker lines appear.
- **The next-horizon brief keeps the agreed backlog verbatim and adds the uninstall work** — `git diff docs/roadmaps/emulator-mcp/next-horizon-brief.md` shows no removed or changed line inside the 'Agreed work not yet delivered' section (including its deadline wording).

**Done when** — `app_clear_data` is listed as the ninth Tool by the built server and its real-emulator smoke run (the fourteen listed calls, or thirteen plus the recorded not-observable sentence when no marker file can be planted) is recorded line by line in docs/roadmaps/emulator-mcp/discoveries.md. Every check under *How to verify* passes its bar.

**Depends on** — Add the Clear App Data use case; Add the Android App Data Clearer adapter

**Rollback** — The Tool is additive: to undo it remove the `app_clear_data` entry, its description and the `clearAppData` wiring from app-tools.ts and main.ts and restore the eight-name list in tool-definitions.test.ts; the eight existing Tools are untouched. Data cleared on the emulator during the smoke concerns only the disposable test app.

<details><summary>Reference — full rubric (used when this phase is verified)</summary>

#### The eight existing Tools are identical to the previous build and app_clear_data is ninth (`existing-eight-tools-unchanged`, minimum score 8)

Adding the Tool changes nothing an agent can observe about the first eight Tools: same order, names, descriptions and input schemas. Scale: 10 = the smoke's tools/list line records the nine names as a JSON array AND states that the first eight entries were compared field by field with the previous commit's tools/list output and found identical; 8 = pinned nine-name test passes and the smoke line lists nine names with the comparison stated briefly; below 7 = comparison not done, or an existing description/definition changed in the diff.

Pass criteria:

- src/interface/mcp/tool-definitions.test.ts pins a list of nine names with `app_clear_data` last and its title no longer says 'eight'.
- `git diff src/interface/mcp/app-tools.ts` shows only additions (new description constant, new `clearAppData` member, new array entry after app_install); no existing line is modified.
- discoveries.md has a smoke line for tools/list containing the nine names as a JSON array and a statement that the first eight Tools' name, description and input schema match the previous build's output.
- The new entry uses the shared `appInputShape`; the test's required-arguments loop includes `app_clear_data` for both `device` and `appId`.

Failure examples:

- Plausible: the nine names are recorded but the comparison against the previous build was skipped because 'the diff is additive', so no evidence the served schemas are identical.
- Plausible: the new entry inserted next to app_terminate for readability, shifting the order of existing Tools.
- Plausible: a shared description fragment reworded while adding the new one, changing an existing Tool's description by a word.
- Test title still reads 'eight' with nine names inside.

#### The Tool description tells an agent what actually happens, including the absent-app case (`description-matches-recorded-behaviour`, minimum score 8)

`APP_CLEAR_DATA_DESCRIPTION` states in plain words what is cleared, that the app stays installed, the two arguments, the not-booted result, and the absent-app result exactly as decisions.md records it. Scale: 10 = all five points present, the absent-app sentence agrees with decisions.md and with smoke call 9, and a key-phrase test pins both 'leaves the app installed' and the absent-app wording; 8 = all five points present with the key-phrase test covering at least the two named phrases; below 7 = the absent-app behaviour is missing or contradicts the recorded decision.

Pass criteria:

- The description says the app remains installed, names `device` (Name or Address) and `appId` (Android package name), and mentions `DEVICE_NOT_BOOTED` for a Device that is not booted.
- The description's statement about an app that is not installed (`APP_NOT_INSTALLED`, or success) is the same as the horizon 8 absent-app entry in decisions.md.
- tool-definitions.test.ts has a key-phrase row for the new description that includes the absent-app wording.
- The observed result of smoke call 9 (never-installed `com.example.absent`) in discoveries.md agrees with what the description says.

Failure examples:

- Plausible: description written before the adapter decision and still says 'returns APP_NOT_INSTALLED' although the recorded rule is idempotent success.
- Plausible: the key-phrase test checks only 'leaves the app installed', so the absent-app sentence can drift.
- Plausible: description says 'resets the app', using a term the glossary lists as avoided.
- Description omits that the Device must be booted.

#### Wiring lives in main.ts and the Tool definition holds no logic (`composition-only-in-start-up-file`, minimum score 8)

The interface layer only registers and connects: the Tool's `run` delegates straight to the use case, and construction of the adapter and use case happens once in src/interface/main.ts from the single existing Adb instance. Scale: 10 = `run` is a one-line delegation through `defineTool`, main.ts constructs `AndroidAppDataClearer(adb)` and `ClearAppData(catalogs, clearer)` reusing the existing `adb` and `catalogs`, and a timeout literal appears only if decisions.md records one; 8 = as above with a redundant local variable; below 7 = a second Adb is created, logic sits in the Tool entry, or app-tools.ts imports the adapter.

Pass criteria:

- The `app_clear_data` entry is built with `defineTool` and its `run` is `(input) => useCases.clearAppData.execute(input)` with no extra validation, mapping or try/catch.
- src/interface/main.ts contains exactly one `new Adb(` (unchanged count) and passes that instance to `new AndroidAppDataClearer(`.
- src/interface/mcp/app-tools.ts imports the `ClearAppData` type only; it does not import `AndroidAppDataClearer` or anything from src/infrastructure for this Tool.
- main.ts gains a timeout number for this Tool only if decisions.md records a dedicated clear-data timeout above 30 s.
- `realDefinitions()` in tool-definitions.test.ts includes `clearAppData`; `npm run check` and `npm run build` pass.

Failure examples:

- Plausible: the Tool entry re-validates `appId` with a regex in the zod shape, duplicating the App Identifier rule and changing the error an agent sees for a bad id.
- Plausible: `run` wraps the result as `{ ok: true, ...result }` by hand instead of leaving that to the shared runner.
- Plausible: a second `new Adb(...)` created for the clearer with a different timeout.
- Plausible: `npm run build` not re-run, so the smoke exercised a stale dist without the new Tool.

#### The real-emulator smoke run records every required call, in order, with full observed results (`smoke-run-fourteen-calls-recorded`, minimum score 8)

discoveries.md holds one line per required smoke call (14, in the stated order) in the established format, each with the call made and the full observed Tool Result JSON, taken from one run against the built server. Scale: 10 = all 14 lines present in order with complete JSON and an explicit `as expected` / `differs: ...` verdict each, all dated the same run; 8 = all 14 present with full JSON, one verdict terse; below 7 = any required call missing, summarised instead of quoted, or results paraphrased.

Pass criteria:

- discoveries.md has lines of the form `- [landed] <date> | horizon 8 | app_clear_data smoke <case> | <call> -> <JSON> -> as expected / differs: ...` for: tools/list; device_boot; app_install; clear by Name; app_info after clear; clear by Address; never-installed app; invalid appId; unknown Device; unknown Device with invalid appId; clear after device_shutdown by Name; clear by the stale Address — plus the marker plant and marker check lines (or the sentence `data clearing not observable on the test app`).
- Each Tool call line contains the complete Tool Result JSON (for errors: code, message and hint), not a summary such as 'returned error'.
- Clear by Name shows `ok:true` with `app.id` `com.example.testapp`; the following app_info line shows `installed:true`.
- Invalid appId shows `INVALID_ARGUMENT`; unknown Device shows `DEVICE_NOT_FOUND`; unknown Device plus invalid appId shows `DEVICE_NOT_FOUND`; after device_shutdown by Name shows `DEVICE_NOT_BOOTED`.
- The smoke client itself is not committed (no new client file in the diff).

Failure examples:

- Plausible: 12 of 14 lines recorded — the combined unknown-Device-plus-invalid-appId call and the stale-Address call were skipped as 'covered by unit tests'.
- Plausible: error results recorded as `-> DEVICE_NOT_BOOTED` with the message and hint left out.
- Plausible: the app_info-after-clear call omitted, so nothing shows the app survived clearing.
- Plausible: lines pasted from two different runs with different dates after a mid-run fix, with the early lines not re-run.

#### Conditional and surprising smoke observations are recorded as observed, not as expected (`smoke-evidence-honesty`, minimum score 8)

Where the smoke depends on earlier findings or produces something unpredicted, the record says what was actually seen: the data-clearing proof follows the run-as finding, the stale-Address result is whatever was observed, and any deviation is marked `differs` with a fixture-backed fix rather than smoothed over. Scale: 10 = marker lines (or the not-observable sentence) agree with the capture phase's run-as finding, the stale-Address line states the observed code without presuming it, no result contains a stack trace, and any `differs` line is followed by a new fixture and test change; 8 = all of that with the stale-Address line lightly worded; below 7 = a conditional step silently dropped or a result reworded to match expectation.

Pass criteria:

- If the capture phase recorded that `run-as` works: a line shows the marker being planted with adb and a later line shows the adb listing with the marker gone. If it recorded run-as as refused: a line states `data clearing not observable on the test app` and no marker lines appear.
- The stale-Address line (clear by `emulator-5554` after shutdown) records the observed code and message verbatim, whatever it was.
- The never-installed line's result equals the absent-app rule in decisions.md, or is marked `differs:` with the difference described.
- No recorded Tool Result contains `at ` stack frames, `Error:` traces or a raw unclassified exception.
- For every line marked `differs`, the diff also contains a newly saved fixture file and a changed parser or adapter test.

Failure examples:

- Plausible: run-as was found to work but the marker step was skipped during the smoke and the line says only 'cleared ok', leaving clearing unproven.
- Plausible: the stale-Address line written as 'DEVICE_NOT_FOUND as in earlier horizons' without the observed JSON.
- Plausible: a result differed from the fixture prediction and the adapter was patched by guesswork with no new fixture saved.
- Plausible: the never-installed call used `com.example.testapp` after uninstalling it rather than the never-installed id, which may behave differently.

#### The next-horizon brief keeps the agreed backlog verbatim and adds the uninstall work (`next-brief-carries-backlog-forward`, minimum score 7)

docs/roadmaps/emulator-mcp/next-horizon-brief.md still contains the 'Agreed work not yet delivered' (Boot port and Ownership) section unchanged and now also describes the remaining app uninstall work with pointers to this horizon's captures. Scale: 10 = the carried section is byte-identical in the diff, and the uninstall item names the `adb-uninstall.*` fixtures and the open questions they answered or left unproven; 8 = section unchanged and uninstall work added in a sentence or two; below 7 = section reworded, shortened or dropped, or uninstall not mentioned.

Pass criteria:

- `git diff docs/roadmaps/emulator-mcp/next-horizon-brief.md` shows no removed or changed line inside the 'Agreed work not yet delivered' section (including its deadline wording).
- The brief contains a new item for the `app_uninstall` Tool as remaining work.
- That item refers to the committed `adb-uninstall.*` fixtures, and mentions the mid-boot fallback if uninstall's mid-boot case was unproven.

Failure examples:

- Plausible: the section was 'tidied' while editing the brief, changing its wording although it was to be carried forward unchanged.
- Plausible: uninstall listed as next work with no mention that its captures already exist, inviting a repeat capture phase.
- Plausible: the brief regenerated from scratch and the Boot port and Ownership section lost.

Healer hint: Most likely failure is an incomplete or paraphrased smoke record (a missing call among the fourteen, results without full JSON, or the marker/not-observable line absent), so rebuild, re-run the whole sequence in one session and paste each observed Tool Result verbatim in the established line format.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Adb public surface | Adb (class, ctor `(runner: CommandRunner, config: AdbConfig{adbPath, commandTimeoutMs})`) exposes exactly: `listEmulators()`, `shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>`, `install(serial, file: AppPackageFile, timeoutMs: number)`, `console(serial, args)` (runs `-s <serial> emu ...`), `commandFailed(what, output): DomainError`. There is no uninstall method and no generic host-command method. | `src/infrastructure/android/adb.ts` | `pm clear` needs no Adb change (`adb.shell(address, ['pm','clear',app])`). `adb uninstall` needs one new public method, e.g. `uninstall(serial: DeviceId, app: AppId)`, plus tests in adb.test.ts; plan it as its own Adb-entry step. |
| Adb timeout and not-running rule | `private run(args, timeoutMs = this.config.commandTimeoutMs)` already takes a per-call timeout; only `install` exposes it publicly. `private throwIfNotRunning(serial, output)` matches `output.stderr.trim() === "adb: device '<serial>' not found"` and raises DEVICE_NOT_BOOTED `Device <serial> is not running` with NOT_READY_HINT; it is called by `shell` and `install`, not by `console`. | `src/infrastructure/android/adb.ts` | A new `uninstall` method should call the existing private `throwIfNotRunning` (if its device-not-running capture shows the same stderr line) and can use the default 30 s timeout without a timeout parameter unless capture timings say otherwise. This amends the horizon 7 decision 'shell and install' to include uninstall; record it. |
| Adb readiness matcher | `export const NOT_READY_HINT = 'call device_boot and wait for it to return'` is exported. The strict matcher is module-private `const SERVICE_MISSING = /^cmd: Can't find service: \S+$/`, applied inline in `shell()` only: `exitCode === 20 && stdout.trim() === '' && SERVICE_MISSING.test(stderr.trim())` -> DEVICE_NOT_BOOTED `Device <serial> has not finished booting`. Install's mid-boot rule lives separately in adb-install-parser.ts. | `src/infrastructure/android/adb.ts` | `pm clear` mid-boot is covered by shell() for free if its capture is exit 20 with one stderr line (as pm-path.mid-boot is: `cmd: Can't find service: package`). `adb uninstall` mid-boot must get its own rule in an uninstall parser/adapter, as install did; do not touch SERVICE_MISSING. |
| domain ports to copy | Each port is a 6-line single-method interface in its own file taking `BootedDevice`: `AppTerminator.terminate(device: BootedDevice, app: AppId): Promise<void>`, `AppLauncher.launch(device, app): Promise<void>`, `AppInstaller.install(device, file: AppPackageFile): Promise<void>`, `AppInspector.isInstalled(device, app): Promise<boolean>`. `AppId` is a branded string with `AppId.parse(raw)` raising INVALID_ARGUMENT (regex `^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$`, max 255). | `src/domain/app/app-terminator.ts` | Add two new port files (e.g. src/domain/app/app-uninstaller.ts, app-data-clearer.ts) of the same shape returning Promise<void>; no new value object is needed, AppId is reused unchanged. Ports have no test files of their own. |
| use case shape | TerminateApp/LaunchApp are identical 18-line classes: ctor `(catalogs: readonly DeviceCatalog[], port)`, `execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: { id: string } }>` doing `lookUpBootedDevice(this.catalogs, input.device)` then `AppId.parse(input.appId)` then the port call. They return plain data, not a ToolResult; `runTool` in server.ts adds `{ ok: true, ... }`. | `src/application/terminate-app.ts` | UninstallApp and ClearAppData are copies of terminate-app.ts with a different port; each has a sibling `*.test.ts` (terminate-app.test.ts is 78 lines) to copy. Device lookup before appId validation is already the order in the template. |
| device lookup and tool result | `lookUpBootedDevice(catalogs, rawDevice): Promise<BootedDevice>` raises DEVICE_NOT_FOUND (`No device named or addressed <id>`, hint `Call device_list to see available devices.`) or DEVICE_NOT_BOOTED (`Device <name> is not running`, hint `call device_boot first`). tool-result.ts exports `ok`, `fail`, `toFailure`, `runTool`; non-DomainError throwables become COMMAND_FAILED. | `src/application/device-lookup.ts` | No application-layer change beyond the two new use case files. Note two different DEVICE_NOT_BOOTED hints exist by layer ('call device_boot first' vs NOT_READY_HINT); the smoke after device_shutdown by Name will show the lookup one, by stale Address shows DEVICE_NOT_FOUND (horizon 4 smoke). |
| adapters and parsers to copy | Shell-style adapters: AndroidAppTerminator (14 lines, no parser; non-zero exit -> `adb.commandFailed('adb shell am force-stop', output)`), AndroidAppInspector + `parsePmPath(output): 'installed'\|'not-installed'\|'error'`, AndroidAppLauncher + `parseMonkeyLaunch`. Host-style: AndroidAppInstaller (ctor `(adb, { installTimeoutMs })`) + `parseAdbInstall(output): AdbInstallOutcome` (kinds installed/rejected/missing-file/not-booted/error; `REJECTION = /Failure \[(.+)\]$/` on stderr). | `src/infrastructure/android/android-app-installer.ts` | Model the clear-data adapter on the inspector/terminator (adb.shell + small parser) and the uninstall adapter on the installer (new Adb method + parser with a not-booted kind). Parsers are pure functions over CommandOutput with their own test file each; write them only after the captures. |
| test conventions | Adapter tests build `new Adb(new FakeCommandRunner(), { adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 })`, script with `runner.respondWith(ADB, ARGS, {...})` / `respondWithSequence` / `failTimeout` / `failNotFound`, and assert `runner.calls` equals `[{ command, args, timeoutMs }]`. Fixtures load via an inline helper per test file: `readFileSync(new URL('./__fixtures__/<file>', import.meta.url), 'utf8')`, exit code via `Number(...trim())`. There is no shared fixture helper module. | `src/infrastructure/android/android-app-terminator.test.ts` | New adapter/parser tests repeat the inline `fixture()` helper and the 7-case layout (success, absent, mid-boot, device-not-running, unseen non-zero exit, timeout pass-through, exact argv). Unscripted commands reject, so each test proves exactly one adb call. |
| ErrorCode union | ErrorCode is exactly `'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND' \| 'DEVICE_NOT_BOOTED' \| 'APP_NOT_INSTALLED' \| 'APP_INSTALL_FAILED'`. The file comment says each tool adds the codes it first emits and that INVALID_ARGUMENT, COMMAND_FAILED and APP_INSTALL_FAILED are not in spec section 25. errors.test.ts exists. | `src/domain/shared/errors.ts` | Every code the success definition names already exists, so no errors.ts change is needed unless a capture-backed decision adds something like APP_UNINSTALL_FAILED; in that case the header comment and errors.test.ts are updated in the phase that emits it. |
| Tool definition and wiring | `defineTool({ name, description, inputShape, run(input, context) })` returns a ToolDefinition; `createServer(definitions)` registers each and wraps run in `runTool`. app-tools.ts holds one `*_DESCRIPTION` const per Tool, `interface AppToolUseCases { getAppInfo; launchApp; terminateApp; installApp }` (each `Pick<UseCase,'execute'>`), shared `const appInputShape = { device: z.string(), appId: z.string() }`, and `appTools(useCases): ToolDefinition[]`. main.ts builds adapters and passes use cases into `appTools({...})`. | `src/interface/mcp/app-tools.ts` | Each Tool touches three interface files: app-tools.ts (description const, AppToolUseCases field, defineTool entry appended after app_install to keep the first eight in order), main.ts (adapter + use case wiring), tool-definitions.test.ts. server.ts and tool-definition.ts need no change. |
| tests pinned to the Tool list | tool-definitions.test.ts has `it('lists the eight Tools in the order agents see them')` with a pinned 8-name array, a required-arguments test looping `['app_info','app_launch','app_terminate']` for `['device','appId']`, an `it.each` of key phrases per Tool description, and `realDefinitions()` which constructs `appTools({ getAppInfo, launchApp, terminateApp, installApp })` (a missing field is a tsc error). Descriptions are checked by phrases, not byte-identity; server.test.ts uses fake definitions only. | `src/interface/mcp/tool-definitions.test.ts` | Whichever phase adds a Tool must in the same phase extend realDefinitions(), the pinned name list (rename 'eight'), the appId loop and the key-phrase table, or `npm run check` fails. 'Existing eight byte-identical' is not enforced by any unit test; it must be checked in the smoke (tools/list diff against the previous build), as horizon 6 did. |
| fixtures inventory and convention | __fixtures__ slugs present: adb-devices-l, adb-emu-avd-name, adb-emu-kill, adb-install (corrupt-file, device-not-running, first-install, mid-boot, missing-file, no-launcher, reinstall, plus adb-install.timing.txt), am-force-stop, monkey-launch, pm-path (each: success, not-installed, mid-boot, device-not-running), getprop-boot-completed, emulator-*, adb-version, adb-shell-quoting-probe.json. Nothing for uninstall or pm clear. Convention is flat `<slug>.<case>.{exitcode,stdout,stderr}.txt`. | `src/infrastructure/android/__fixtures__` | The capture phase adds e.g. `adb-uninstall.{success,not-installed,mid-boot,device-not-running}.*` and `pm-clear.{...}.*` (24 files) and optionally a `<slug>.timing.txt` like adb-install.timing.txt (tab-separated scenario, wall_clock_s, command) to justify keeping the 30 s default timeout. |
| capture method and tooling | No capture script, scripts/ directory, README, CLAUDE.md, .claude/, CI config, or git hook is committed (.git/hooks has only samples). Captures were taken by hand; the method is recorded as one-line discoveries.md entries and in the horizon 4 roadmap: cold boot `emulator -avd Medium_Phone_API_36.1 -no-snapshot-load`, poll `adb devices -l` every 0.2 s until `device` (seen at 18 s, boot done at 27 s, hit on attempt 1), run the command while `getprop sys.boot_completed` is empty. Device-not-running used a non-connected serial (emulator-5556 for install; emulator-5554 after emu kill for shell). | `docs/roadmaps/emulator-mcp/horizons/horizon-04-android-app-management-tools-roadmap.md` | The capture phase must spell out the same manual procedure and record exact commands and attempt count in discoveries.md; the roughly 9 s mid-boot window must fit both commands, and the uninstall mid-boot case needs the app installed beforehand in a prior boot (installing mid-boot fails per adb-install.mid-boot). |
| reference capture shapes | Existing evidence: pm-path.mid-boot = exit 20, empty stdout, stderr `cmd: Can't find service: package`; pm-path.not-installed = exit 1, both streams empty; am-force-stop not-installed = exit 0 silent; adb-install.mid-boot = exit 1 with `cmd: Can't find service: package` as a stdout line and as the tail of a stderr `adb: failed to install <path>: ...` line; every device-not-running case = exit 1, stderr `adb: device '<serial>' not found`. | `src/infrastructure/android/__fixtures__/adb-install.mid-boot.stderr.txt` | These are the two candidate shapes for the new commands; the plan should name both and let the capture choose, since blockers.md still lists 'same text on uninstall/clear-data as on shell (exit 20) or as on install (exit 1, both streams)?' as open. |
| test apk | `bash tools/test-apk/build.sh` builds git-ignored `tools/test-apk/build/test-app.apk` (package `com.example.testapp`, with launcher, ~8.6 KB); `--no-launcher` builds `test-app-no-launcher.apk` (package `com.example.testapp.nolauncher`). It needs build-tools 36.1.0, platforms/android-36 and the Android Studio JBR (override `TEST_APK_JAVA_HOME`). MainActivity only shows a TextView; the manifest requests no permissions and the app writes no files, prefs or databases. | `tools/test-apk/src/MainActivity.java` | The Tool Result alone cannot prove `pm clear` cleared anything. Either plant data device-side during capture/smoke (e.g. `adb shell run-as com.example.testapp` to create a file, if the debug-signed apk is debuggable, which the manifest does not declare) or change the test app to write a file, or record data clearing as unproven; this is a preview-time decision. |
| spec sections 6 and 25 | Section 6 gives only the commands: `## app_uninstall` -> `adb -s emulator-5554 uninstall com.example.app`; `## app_clear_data` -> `adb -s emulator-5554 shell pm clear com.example.app`, and for iOS an `UNSUPPORTED_ON_IOS_SIMCTL` envelope. No arguments, result shapes or error codes are specified for either Android Tool. Section 25 lists DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, DEVICE_BUSY, APP_NOT_INSTALLED, APP_LAUNCH_FAILED, ..., ADB_NOT_FOUND, COMMAND_TIMEOUT; it has no uninstall- or clear-specific code. | `docs/emulator_mcp.md` | Input `{ device, appId }` and result `{ app: { id } }` come from the repo's own horizon 5 decision, not the spec. Any failure code beyond APP_NOT_INSTALLED / COMMAND_FAILED would be a non-section-25 name and needs a capture plus a user decision. |
| glossary | GLOSSARY.md defines Device, Name, Address, Running, Booted, Device lookup, Tool, Tool Result, Emulator Process, Ownership, Adb, App Package File (format: bold term, one sentence, `_Avoid_:` line). It does NOT define App Identifier, App Install, Capture, or any uninstall / clear-data term, although the analysis' ubiquitous language uses App Identifier and Capture. | `GLOSSARY.md` | If the plan uses App Identifier, Capture, or new terms (e.g. App Uninstall, Clear App Data) as domain language, add them to GLOSSARY.md in the phase before the code that uses them; the next-horizon brief lists the App Identifier / App Install terms as a deferred ride-along needing user acceptance. |
| smoke run records | Smoke runs are recorded only as one-line `- [landed] <date> \| horizon N \| <tool> smoke <case> \| <call> -> <observed Tool Result> -> as expected` entries in docs/roadmaps/emulator-mcp/discoveries.md (horizon 7's are lines ~212-222, including tools/list as a JSON name array). The client is an ad hoc MCP SDK stdio Client against `node dist/interface/main.js`; no smoke script is committed anywhere and `dist/` is git-ignored (needs `npm run build` first). | `docs/roadmaps/emulator-mcp/discoveries.md` | The smoke phase must state: run `npm run build`, write a throwaway client outside the repo, and append one line per call to discoveries.md with the full observed JSON. Committing the script is out of scope per the analysis. Horizons 5 and 6 failed smoke-evidence grading, so list every required call explicitly. |
| duplication of hint and message wording | The not-ready hint text exists three ways: exported `NOT_READY_HINT` in adb.ts (used by Adb and AndroidAppInstaller), a duplicated literal `'call device_boot and wait for it to return'` in android-app-launcher.ts line 36, and a different `'call device_boot first'` in device-lookup.ts. The only 'is not installed' message is in android-app-launcher.ts: `App ${app} is not installed on ${device.address}` with hint `The app is not installed or has no launcher activity; check with app_info.` | `src/infrastructure/android/android-app-launcher.ts` | New adapters must import NOT_READY_HINT rather than copy the literal. If APP_NOT_INSTALLED is chosen for uninstall/clear, reuse the message form `App <id> is not installed on <address>` but with a hint that fits (no launcher clause); a shared helper would be the second/third use, to be offered at the preview, not assumed. |
| project memory state | blockers.md holds two open horizon 7 entries this horizon must resolve: 'What do `adb uninstall <pkg>` and `pm clear <pkg>` print and exit with on API 36.1 ...? No capture exists.' and 'Does a mid-boot or vanished Device show the same text on uninstall/clear-data as on shell (exit 20) or as on install (exit 1, both streams)?'. next-horizon-brief.md carries the 'Agreed work not yet delivered' section (Boot port and Ownership). git status shows uncommitted edits to blockers.md, decisions.md, discoveries.md. | `docs/roadmaps/emulator-mcp/blockers.md` | The closing phase edits those two blocker lines in place (`— resolved by capture <date> [fixture]`), appends decisions, and copies the backlog section verbatim into the next brief. Blockers are never deleted. |
| guard g1: domain imports | src/domain may not import application/infrastructure/interface or child_process/fs. The existing app ports import only `../device/device.js` (BootedDevice) and `./app-id.js`. | `eslint.config.js` | New port files must be type-only interfaces over BootedDevice and AppId; CommandOutput (an infrastructure type) must not appear in a port signature, so ports return Promise<void> and adapters translate outcomes into DomainError. |
| guard g2: application imports | src/application may not import infrastructure or interface. Existing use cases depend only on domain ports, DeviceCatalog and `./device-lookup.js`. | `eslint.config.js` | UninstallApp / ClearAppData take the port by constructor injection and must not reference Adb, NOT_READY_HINT (it lives in infrastructure/android/adb.ts) or any parser; wiring to Android adapters happens only in src/interface/main.ts. |
| guard g3: infrastructure imports | src/infrastructure may not import src/interface. Adb already imports a domain type (`AppPackageFile`) for install's signature, so importing `AppId` from domain into adb.ts for an `uninstall(serial, app: AppId)` signature is consistent with the shipped code and allowed. | `src/infrastructure/android/adb.ts` | Type the new Adb.uninstall parameter as AppId (not string) so the 'appId reaches adb only as a validated App Identifier' invariant is compiler-enforced; error text for agents stays in adapters, not in interface descriptions imported downward. |
| guards missing from the guards file | Beyond eslint there is no enforcement: no git hooks (only .git/hooks samples), no .husky, no .github CI, no .claude/ settings, no CLAUDE.md. The only gate is the manual `npm run check` = `tsc --noEmit && eslint . && vitest run`. tools/ is outside tsc/eslint/vitest per a horizon 6 decision. Written rules live in docs/roadmaps/emulator-mcp/decisions.md (capture-before-mechanism, first-emitter ErrorCode, timeouts only in main.ts). | `package.json` | Each phase's done-check must name `npm run check` explicitly since nothing runs it automatically, and the decisions.md rules are honoured only by plan wording and review, not by tooling. |

## Repo guards this plan works under

| What it enforces | When it fires | Where defined | Phases touched and how they comply |
|---|---|---|---|
| g1: Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process / fs / fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | `eslint.config.js` | Phase 2: app-data-clearer.ts is a type-only interface importing only ../device/device.js and ./app-id.js; it names no infrastructure type (the port returns Promise<void>, never the command output type) and imports no fs or child_process. |
| g2: Files under src/application may not import from src/infrastructure or src/interface, nor child_process / fs / fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | `eslint.config.js` | Phase 2: clear-app-data.ts imports only domain types, DeviceCatalog and ./device-lookup.js; it does not reference Adb, the infrastructure hint constant or any parser, and the test uses an in-file fake rather than an infrastructure class. |
| g3: Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | `eslint.config.js` | Phase 1: only .txt fixture files are added under src/infrastructure/android/__fixtures__/; no TypeScript file is added or changed, so no import from src/interface can be introduced. / Phase 3: the parser and its test import only the command output type from infrastructure and Node's fs/url in the test; nothing from src/interface. / Phase 4: the adapter imports the domain port and value types, ./adb.js and ./pm-clear-parser.js only; nothing from src/interface, and agent-facing wording stays in this file rather than being imported from Tool descriptions. |
| g4: console.* is an error everywhere except console.error (stdout carries the MCP protocol), and type-aware typescript-eslint recommended rules apply to all TypeScript files. | on lint (npm run lint, part of npm run check) | `eslint.config.js` | Repo-wide; applies to every phase and is run by `npm run check` |

## Out of Scope

- The `app_uninstall` Tool itself (Uninstall App use case, Adb uninstall command, uninstall output parser, Android App Uninstaller adapter, Tool registration and smoke) — the user accepted at the plan preview that it is planned in the next horizon; only its Capture fixtures are recorded now.
- iOS `app_uninstall` (simctl) and iOS `app_clear_data` returning UNSUPPORTED_ON_IOS_SIMCTL — no iOS adapter exists yet and that error code may only be added by the Tool that first emits it.
- The `adb shell` quoting probe for `input text`, `am start -d` and `pm grant`, and the Tools that need it (ui_type, ui_press_key, open_url, set_permission) — the user chose the teardown group over this one; the blocker stays open.
- screen_screenshot / screen_record, the artifacts directory setting, path confinement and the binary-stdout question for the Command Runner — the user did not choose this group and this scope writes no file.
- The 'Boot port and Ownership' backlog refactoring — this scope touches no device lifecycle; it is carried forward verbatim in the next brief with its before-first-iOS-Booter deadline, not reopened.
- An App Inspector (pm path) pre-check before uninstall or clear-data to detect an absent app — the horizon 5 decision says APP_NOT_INSTALLED comes from each command's own output.
- Uninstall options such as keep-data (`-k`), per-user uninstall, or uninstalling system/preinstalled packages — the spec gives only the plain command and no capture or request calls for variants.
- The open install blockers (large-.apk timing against the 35 s timeout, uncaptured install rejection shapes, state after an install COMMAND_TIMEOUT, directory or unreadable *.apk output) — they belong to app_install, already delivered; they stay open with their reasons.
- More evidence on monkey exit 137 on a Booted Device — a launch question; note it only if the smoke happens to observe it.
- Changes to the eight existing Tools' behaviour, arguments or output, including retro-fitting a shared not-ready hint or fixing the imprecise app_launch 'is not installed' message — a ride-along cleanup is included only if the user accepts it at the preview.
- A shared abstraction over the app adapters or a generic 'app command' port — the decisions require segregated ports created by the consuming phase and no speculative abstraction.
- Turning the per-horizon smoke into a committed script, an async/progress mode, a unified clock, the `--check` self-diagnostic and the section 29 login-flow smoke — later vision items none of which this Tool group needs.
- Regenerating the stale MAP.md or committing the pending roadmap bookkeeping changes — housekeeping outside the delivery of these two Tools.
- Add the Uninstall App use case (The `UninstallApp` use case in src/application/uninstall-app.ts, with its test file passing under `npm run check`.) — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- Add an uninstall command to Adb (The `Adb.uninstall(serial, app)` method in src/infrastructure/android/adb.ts, covered by new cases in adb.test.ts passing under `npm run check`.) — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- Add the adb uninstall output parser (src/infrastructure/android/adb-uninstall-parser.ts + test; outcomes per the adb-uninstall.* captures, including the mid-boot rule kept beside the parser as for install) — exceeds the 7-phase ceiling; depends on the capture and waits for the next horizon.
- Add the Android App Uninstaller adapter (src/infrastructure/android/android-app-uninstaller.ts + test; Adb.uninstall + parser; absent-app rule decided from the capture: APP_NOT_INSTALLED if distinguishable, else idempotent success) — exceeds the ceiling; a port and its adapter are separate phases.
- Add the app uninstall Tool with its smoke run (app-tools.ts, main.ts, tool-definitions.test.ts to ten names; smoke: install -> app_clear_data -> app_info -> app_uninstall -> app_info installed:false -> repeat uninstall and clear on the absent app -> invalid appId -> after device_shutdown, by Name and by Address) — exceeds the ceiling; the full ten-Tool chain is only reachable then.
- A new error code such as APP_UNINSTALL_FAILED or an app-data-clear failure code — fails 'asked for / not speculative': no capture shows a device refusal (system or protected package) and such packages are not targeted; stays COMMAND_FAILED until a capture and a user decision exist (first-emitter rule).
- A dedicated timeout for pm clear or uninstall in main.ts — fails 'needed now' unless the capture timing rule (slowest x3 rounded up to 5 s) exceeds the default 30 s; the phases above carry the conditional.
- Changing the test app (tools/test-apk) to write a file so data clearing can always be observed — fails 'needed now': the capture first probes `run-as`; only if that is refused and the user wants proof is this worth a phase.
- A shared helper for the 'App <id> is not installed on <address>' message or the not-ready hint, and fixing the duplicated hint literal in android-app-launcher.ts — fails 'not speculative abstraction' for now and changes an existing Tool's code; offer at the plan preview as a ride-along, not assumed.
- A shared fixture-loading helper module or a generic 'app command' port/base adapter over the app adapters — fails gates 3 and 4 (speculative abstraction, ceremony); decisions require one port per capability.
- An App Inspector (pm path) pre-check before clear or uninstall — excluded by the existing decision that 'not installed' comes from each command's own output.
- Uninstall variants (`-k` keep data, per-user, system packages), iOS app uninstall / UNSUPPORTED_ON_IOS_SIMCTL for clear data — not asked for; no iOS adapter exists.
- Committing the smoke client as a script, and glossary entries for App Identifier / Capture / App Install — fail 'asked for' in this scope; the brief lists the glossary ride-along as needing user acceptance, the smoke script is a later vision item.
- The Boot port and Ownership refactoring — not touched by this scope; carried forward verbatim in the next-horizon brief (done as a step inside the Tool phase).

## Required Materials

| Name | Kind | Why needed | How to get it |
|---|---|---|---|
| Android SDK with the Medium_Phone_API_36.1 AVD and the test .apk toolchain | tool | The capture phase and the Tool phase smoke run both need a real emulator and the disposable test app (build-tools 36.1.0, platforms/android-36, Android Studio JBR for tools/test-apk/build.sh). | Already installed on this machine and used by horizons 1-7; confirm before the capture phase with `emulator -list-avds` and `bash tools/test-apk/build.sh`. |
| Throwaway MCP stdio smoke client and the previous build's tools/list output | tool | The Tool phase proves app_clear_data on the real emulator and compares the first eight Tools against the build before the change. | Write the client outside the repo with the MCP SDK (as in earlier horizons); before editing app-tools.ts run `npm run build` on the current commit and save its tools/list output outside the repo as the baseline. |

## Success Criteria

- All of the following are observable. (1) Captures first: three-file fixtures (`<slug>.<case>.exitcode.txt` / `.stdout.txt` / `.stderr.txt`) are committed under src/infrastructure/android/__fixtures__/ for both `adb -s <serial> uninstall <pkg>` and `adb -s <serial> shell pm clear <pkg>`, each covering at least success, absent package, mid-boot (adb state `device`, sys.boot_completed empty; or the recorded 'not hit in 5 cold-boot attempts, mid-boot unproven' fallback per the horizon 4 decision) and Device not running; the exact commands and findings are recorded in discoveries.md, and no parser, error mapping or timeout for either Tool is written before its capture exists. (2) An MCP client over stdio sees nine Tools in tools/list: the existing eight byte-identical, plus `app_clear_data`, taking `{ device, appId }` as z.string() and defined through defineTool so every result passes through runTool. (3) On a Booted Device, `app_clear_data` clears an installed app's data (a following app_info still returns installed:true), returning a success Tool Result shaped like the other app Tools (`{ ok:true, app:{ id } }` unless the captures force otherwise). (4) Every failure is a classified Tool Result with code, message and hint: invalid App Identifier -> INVALID_ARGUMENT; unknown Device -> DEVICE_NOT_FOUND; Device not Running or still booting -> DEVICE_NOT_BOOTED; absent package -> APP_NOT_INSTALLED if the captured output for an absent app differs from the success output, otherwise success (rule fixed by the user at the plan preview), written to decisions.md with the fixture it rests on; any other unexpected output -> COMMAND_FAILED; no raw stack trace reaches the agent. Any new ErrorCode is added only by the Tool that first emits it. (5) Safety invariants hold and are tested: the appId reaches adb only as a validated App Identifier, Device lookup runs before appId validation, every command goes through Adb and the Command Runner as an argument array with a timeout, and Adb's strict exit-20 shell matcher is not loosened. (6) `npm run check` (tsc --noEmit, eslint incl. the import-boundary rules, vitest) passes with no emulator running; new tests script the Fake Command Runner under the real Adb using the committed fixtures and cover command construction, each parser outcome, error mapping and timeout. (7) A real-emulator smoke run through the MCP SDK stdio client against dist/interface/main.js is recorded as one-line observed Tool Results in discoveries.md, covering at least: install test .apk -> app_clear_data -> app_info (still installed) -> app_clear_data on a never-installed app -> invalid appId -> after device_shutdown (DEVICE_NOT_BOOTED), by Name and by Address. (8) Project memory is closed out: the two horizon 7 blockers on uninstall/pm clear output and on which readiness matcher applies are marked resolved with their fixtures; new decisions are appended; GLOSSARY.md gains any new term before the code that uses it; the next-horizon brief carries the 'Boot port and Ownership' section forward verbatim.
- Capture uninstall and clear data command output: The Capture fixture set `pm-clear.*` and `adb-uninstall.*` (success, not-installed, mid-boot or its recorded fallback, device-not-running; three files per case plus one timing file per command) is committed under src/infrastructure/android/__fixtures__/, with each finding written as a line in discoveries.md.
- Add the Clear App Data use case: The `ClearAppData` use case in src/application/clear-app-data.ts, with its test file passing under `npm run check`.
- Add the pm clear output parser: The `parsePmClear` function in src/infrastructure/android/pm-clear-parser.ts, with a test asserting the outcome of every committed pm-clear fixture passing under `npm run check`.
- Add the Android App Data Clearer adapter: The `AndroidAppDataClearer` class in src/infrastructure/android/android-app-data-clearer.ts, with its fixture-driven test passing under `npm run check`.
- Add the app clear data Tool: `app_clear_data` is listed as the ninth Tool by the built server and its real-emulator smoke run (the fourteen listed calls, or thirteen plus the recorded not-observable sentence when no marker file can be planted) is recorded line by line in docs/roadmaps/emulator-mcp/discoveries.md.

## Alignment Preview

The plan preview was shown once and accepted with no redirect (0 redirect rounds). Four concerns were raised first:

- You asked for both app_uninstall and app_clear_data, but this plan ships only app_clear_data (nine Tools, not ten) and pushes all five uninstall steps to the next roadmap, so the plan's own success definition (ten Tools, clear -> uninstall -> app_info installed:false smoke chain) cannot be met by it. — cheapest fix offered: Either accept out loud that this roadmap delivers only app_clear_data and restate its success definition as nine Tools, or have both Tools fit in one roadmap by compacting each Tool's slice (see next concern).
- The single delivered Tool is spread over four phases (an 18-line use case copied from app_terminate, a tiny output classifier, a roughly 15-line adapter, then the wiring), which is what uses up the phase budget and forces uninstall out. — cheapest fix offered: Each Tool becomes two phases (use case + parser + adapter with their tests; then Tool wiring + smoke), giving capture + clear-data + uninstall in about five phases with both Tools delivered.
- The Tool chosen to go first is the one whose effect cannot be seen: the test app stores no data and is probably not debuggable, so the planned 'plant a marker file' probe is likely to be refused and the smoke run would only prove the command ran, not that data was cleared, whereas uninstall is directly checkable with app_info. — cheapest fix offered: Decide now one of: the test app is built so that data can be planted and checked (for example a debuggable build), or 'clearing unproven' is accepted as the recorded outcome, or app_uninstall goes first if only one Tool fits.
- The adapter phase says to follow 'whatever the user chose at the plan preview' for an app that is not installed, but the preview happens before the real command output is captured, so there is nothing to choose from yet and a developer would not know which behaviour to build. — cheapest fix offered: One rule is fixed now with no preview-time branch: if the captured output for an absent app differs from success, return APP_NOT_INSTALLED; if it is identical, treat it as success (or the work pauses for your decision right after the capture phase).

The user's answers: build from the 5-phase plan (app_clear_data now, app_uninstall in the next horizon); prove data clearing with a marker file if the device allows it, otherwise record it as not observable; a missing app returns APP_NOT_INSTALLED only when the recorded output differs from success. The success definition was restated as nine Tools and the adapter phase's "whatever the user chose" wording was replaced by that fixed rule.

## Quality Gate

Full path, one critic pass. Blockers: 0 raised, 0 discarded on evidence, 0 downgraded, 0 confirmed. No verification call ran. No healer call ran: both major issues had exact fixes and were applied directly, then the mechanical checks were re-run.

**Healed (major):**

- `resources-gathered` (score 5) — requiredMaterials is an empty array, yet phases 0 and 4 list external inputs that must be present or acquired before work starts: the locally installed Android SDK with the Medium_Phone_API_36.1 AVD and the test-apk toolchain (build-tools 36.1.0, android-36 platform, Android Studio JBR, which analysis.risks itself names as able to block the capture phase), the previous build's tools/list output used as the byte-identity baseline (it has to be produced from the commit before phase 4 edits anything), and a throwaway MCP SDK stdio client that lives outside the repo. Discovery describes how these were used before; it does not establish that the baseline output or the client exist now. Fix applied: two required materials were added (SDK + AVD + test .apk toolchain; throwaway smoke client + baseline tools/list output) and the Tool phase now saves the baseline before editing.
- `grounded-in-discovery` (score 5) — The capture phase records the device-not-running case of both commands with serial emulator-5556. Discovery states the precedent differs by command kind ("emulator-5556 for install; emulator-5554 after emu kill for shell") and that Adb's not-running rule matches the stderr line against the serial of the call. I confirmed in src/infrastructure/android/adb.ts line 63 that the match is `adb: device '${serial}' not found`, and that pm-path and am-force-stop device-not-running fixtures say emulator-5554. The adapter phase pins all calls on emulator-5554 and expects the pm-clear.device-not-running fixture to give DEVICE_NOT_BOOTED 'is not running'; with a 5556 fixture and a 5554 Device the matcher does not fire and the result is COMMAND_FAILED, so the planned test fails or the executor is pushed to edit the fixture or loosen Adb. All other findings with implications are reflected in phases or deferred. Fix applied: the capture phase now records pm-clear.device-not-running with serial emulator-5554 after `emu kill` and keeps emulator-5556 for uninstall; the affected checks name the serial.

**Also fixed (minor):** the Tool glossary meaning now names only app_clear_data; the Tool phase's done-statement allows the thirteen-call branch; a stale "success criterion 7" reference in the deferred list was reworded.

**Accepted debt (minor, not fixed):**

- `phase-blast-radius` — Optional: mention the port file in phases[1].expectedResult ("the ClearAppData use case and its AppDataClearer port") so the verifier checks both; keep the memory close-out in phases[4] to one bullet as it is.
- `yagni-scope` — De-duplicate the deferred entries and replace the remaining 'two Tools' / 'both Tools' wording in analysis.assumptions and analysis.outOfScope with the single-Tool scope.
- `respects-repo-guards` — Add a g4 note to phases 1-4 (no console.* added; exhaustive switch and typed fakes satisfy the type-aware rules), in particular to phases[4].guardNotes.
- `ddd-boundaries` — Clear App Data / App Data Clearer are not in the analysis term list (the list is at its 8-term cap; phase 2 adds Clear App Data to GLOSSARY.md).

Verdict: passed after healing; the healed roadmap was not re-scored (the gate runs once).

## Cost

Subagent calls: 7 (analysis, discovery, decomposition, preview concerns, next-horizon brief, rubrics, critic) against a stated budget of 8–10. No patch call, no verification call, no healer call. No stage overran.

## Full analysis

**Domain shape:** business (mostly rules a domain expert would name, so phases follow DDD layers) — decisions.md (horizon 1, reaffirmed horizon 6) and vision.md fix the project as business-shaped with one bounded context, Device Automation, and this horizon adds two agent-facing app operations with real domain rules (Booted requirement, App Identifier validity, what uninstalling or clearing an absent app means). The single bounded context is named Device Automation.

| Term | Meaning |
|---|---|
| Device | An emulator or simulator an agent can act on, known by its Name and, while Running, its Address. |
| Booted | A Running Device that is ready to take app commands, which both teardown Tools require. |
| Device lookup | Finding the one Device an agent referred to by Name or Address, here always requiring it to be Booted and raising DEVICE_NOT_BOOTED otherwise. |
| App Identifier | The validated Android package name (strict dot-separated whitelist) naming the app to uninstall or clear, passed by agents as `appId`. |
| Tool | One operation this server offers to an agent; this horizon adds `app_clear_data`. |
| Tool Result | The answer a Tool gives an agent: either the data asked for, or an error with a code, a message and an optional hint. |
| Adb | The single point of contact with the Android Debug Bridge, owning which emulators are listed and when a Device is not ready to take a command. |
| Capture | Real stdout, stderr and exit code of a command recorded from the emulator as committed fixtures before any parser, error code or timeout for it is planned. |

**Assumptions**

- Horizon 7 landed as recorded: eight Android Tools exist and the files install-app.ts, app-package-file.ts, adb-install-parser.ts and android-app-installer.ts are present in src (confirmed by directory listing), so horizon 8 builds on the shipped app_install slice.
- No capture exists for either command: __fixtures__ holds only adb-devices-l, adb-emu-*, adb-install, am-force-stop, monkey-launch, pm-path, getprop and the quoting probe, so the horizon must open with a capture phase (binding horizon 3 capture-before-mechanism decision).
- The Android commands are the spec's: `adb -s <serial> uninstall <appId>` (a host-side adb command, like install) and `adb -s <serial> shell pm clear <appId>` (a device shell command, like pm path / am force-stop). They therefore probably hit different readiness paths in Adb, to be confirmed by capture rather than assumed.
- Both Tools follow the binding app Tool convention `{ device, appId }` and reuse the existing App Identifier value object and Device lookup's find-a-Booted-Device unchanged; the 'value object' step of the pattern is expected to be reuse, not a new type. A new value object is created only if the captures show a need.
- The App Identifier's strict positive whitelist is already sufficient protection for the `pm clear` argument the device shell re-parses, so the long-open `adb shell` quoting probe is not a prerequisite for this scope.
- Both Tools require a Booted Device (horizon 5 decision: app Tools require Booted), with the per-command readiness evidence coming from this horizon's mid-boot captures.
- New capability ports (for example an app uninstaller and an app data clearer) are created one per file in src/domain/app by the phase that first consumes them, per the split-ports decision; no shared 'app manager' port.
- The default 30 s Adb command timeout is assumed adequate for both commands unless capture timings say otherwise; if a dedicated timeout is needed it is derived by the recorded rule (slowest observed x3, rounded up to a multiple of 5 s) and set only in main.ts.
- The test app com.example.testapp built on demand by tools/test-apk/build.sh, installed through the existing app_install Tool, is the disposable target for captures and smoke; preinstalled system packages (e.g. com.android.settings) are not uninstalled.
- How an absent package is coded (APP_NOT_INSTALLED vs idempotent success, as app_terminate chose) cannot be fixed before the captures; it is a preview-time user decision informed by whether each command's own output distinguishes the case, with no App Inspector pre-check added (horizon 5 decision).
- Scope is Android only, one bounded context (Device Automation), four layers, domainShape business, as fixed by decisions.md.
- The horizon fits the 7-phase ceiling as one horizon (roughly: captures, then the two slices, then smoke); if it does not, the cut is offered to the user at the plan preview, as in horizons 2 and 6.
- The uncommitted working-tree changes (blockers.md, decisions.md, discoveries.md, the moved horizon-07 last_good.json, docs/roadmaps/.tmp/) are roadmap bookkeeping from this planning run's memory compaction and do not affect source code.
- User decisions at the plan preview (2026-10-02): this horizon delivers the captures for both commands plus the app_clear_data Tool only, app_uninstall follows in horizon 9; data clearing is proven with a run-as marker file if the device allows it, otherwise recorded as not observable on the test app; an absent app returns APP_NOT_INSTALLED only when the captured output differs from success.

**Risks**

- Capture surprises invalidate the assumed mapping: `adb uninstall` of an absent package or `pm clear` of an absent package may report failure only as text with exit 0, or use shapes not seen before (`Failure [DELETE_FAILED_INTERNAL_ERROR]`, `Failed`, a Java exception), forcing a different parser or error-code decision than planned.
- Readiness split: `adb uninstall` is host-side, so mid-boot it may look like install (exit 1, service-missing text on both streams) rather than like shell (exit 20, strict one-line stderr). Reusing the wrong matcher, or loosening Adb's pinned exit-20 matcher to cover it, would break a binding horizon 5 decision; Adb's 'is not running' rule may also need extending to uninstall as horizon 7 did for install.
- The mid-boot window may not be hit for these commands within 5 cold-boot attempts; the recorded fallback then leaves DEVICE_NOT_BOOTED-while-booting unproven for one or both Tools.
- Error-code pressure: a device refusal to uninstall or clear (system or protected package, device-admin app) has no existing code; adding e.g. APP_UNINSTALL_FAILED is allowed only if a capture shows the failure and the Tool emits it, otherwise it must stay COMMAND_FAILED. Planning a code without a capture would violate the first-emitter decision.
- Destructive captures: uninstalling or clearing the wrong package (a system app) could damage the AVD's saved state; captures and smoke must target only the test app, and the emulator runs with -no-snapshot-save.
- Capture order dependency: each success capture consumes the installed app (uninstall) so the test .apk must be rebuilt and reinstalled between cases; build.sh depends on the Android Studio JBR JAVA_HOME and is git-ignored output, so a toolchain change would block the capture phase.
- Two Tools plus a capture phase and a smoke may exceed the 7-phase ceiling if each slice needs its own Adb entry, parser and adapter phases; cramming them risks oversized phases, splitting risks deferring one Tool.
- Duplication risk: two near-identical slices (and four existing app adapters) invite a premature shared abstraction; conversely copying the not-ready hint and 'is not installed' wording a fifth and sixth time deepens a known deferred cleanup.
- Inconsistency risk for the agent: app_terminate treats an absent app as idempotent success while app_launch returns APP_NOT_INSTALLED; whichever rule uninstall and clear-data take, the Tool descriptions must state it or agents will mis-handle it.
- `pm clear` on a running app also kills its process; if the smoke asserts only the Tool Result it proves the command ran, not that data was cleared. The test app writes no data today, so real evidence of clearing may need a device-side check or be recorded as unproven.
- The real-emulator smoke is still an ad hoc client outside the repo; with ten Tools in the chain it is easy to record an incomplete or stale run (horizons 5 and 6 each had smoke-evidence grade failures).
