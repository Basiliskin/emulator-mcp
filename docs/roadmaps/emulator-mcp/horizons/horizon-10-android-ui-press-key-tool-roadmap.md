# Horizon 10 — Android key recordings and the ui_press_key Tool

*A "horizon" is one bounded roadmap in a longer project; a "phase" is one reviewable step with a single deliverable.*

## Executive Summary

### 🎯 What are we trying to achieve?

Give an AI agent a way to press a hardware or navigation key (back, home, enter, delete, app_switch, power, volume_up, volume_down) on a running Android emulator, as the eleventh Tool `ui_press_key`. Before any code is written, record on a real emulator how the four commands of the "typing, keys, URLs, permissions" group actually behave, so this Tool and the three later ones (`ui_type`, `open_url`, `set_permission`) are built on evidence. Done means: the Tool works over MCP stdio in a recorded real-emulator run, `npm run check` is green without an emulator, and no existing Tool's code changed.

### 🧠 Why does this change need to happen?

The server has ten Tools for listing/booting devices and managing apps, but nothing that sends input to a device. The commands behind the next group pass text through the device's own shell, and an earlier probe showed characters such as `;`, `&`, `$` and backticks are executed there. Nobody has recorded what these commands print or how they fail, and the project rule is that no failure rule or escaping mechanism is built before a real recording shows it is needed. Key presses are the safe first step: the agent picks from eight fixed names and only a server-chosen number reaches the device.

### At a glance

- **Phases:** 5
- **Complexity:** Medium
- **Main risk:** `input keyevent` may be silent and exit 0 for everything (including an unknown code) and may be accepted mid-boot without doing anything, so success may not be distinguishable from a no-op; the Tool would then report ok:true on a press that had no effect. This must be captured and stated in the Tool description rather than papered over.
- **Quality target:** `npm run check` green with no emulator; every outcome maps to an existing error code; no existing Tool file changes (checked against a baseline snapshot).
- **Testing focus:** exact command lines pinned in tests, failure mapping replayed from real recordings, honest smoke evidence (predictions written first, device-side observation or "not observable").

## Implementation plan

### Order of work

```
Phase 1 — Record key event behaviour on a real emulator
        ↓  (the use case is only built once the recordings say the Tool is buildable)
Phase 2 — Add the Key and Press Key use case
        ↓  (the adapter implements the capability the use case declares)
Phase 3 — Add the Android key press adapter
        ↓  (the Tool can only be registered once use case and adapter exist)
Phase 4 — Add the ui_press_key Tool with smoke run
        ↓  (the large recording job for the three deferred Tools runs after the Tool has shipped)
Phase 5 — Record text, URL and permission command behaviour
```

```mermaid
graph TD
  capture_key_events["Record key event behaviour on a real emulator (capture-key-events)"]
  press_key_use_case["Add the Key and Press Key use case (press-key-use-case)"]
  android_key_presser["Add the Android key press adapter (android-key-presser)"]
  ui_press_key_tool["Add the ui_press_key Tool with smoke run (ui-press-key-tool)"]
  capture_text_url_permission["Record text, URL and permission command behaviour (capture-text-url-permission)"]
  capture_key_events --> press_key_use_case
  press_key_use_case --> android_key_presser
  capture_key_events --> android_key_presser
  android_key_presser --> ui_press_key_tool
  press_key_use_case --> ui_press_key_tool
  capture_key_events --> capture_text_url_permission
```

### Phase 1 — Record key event behaviour on a real emulator

Technical ID: `capture-key-events` · Device Automation · cross-cutting · small blast radius

**Goal** — Take a baseline snapshot of the repo, then record on the real API 36.1 emulator exactly what `adb -s <serial> shell input keyevent <code>` prints and which exit code it returns when it succeeds, when it is given a key the device rejects, while the Device is still booting, and when the Device is not running. Each recording is a Capture: committed fixture files holding the command's stdout, stderr and exit code, with the exact command line and wall-clock time in a timing file. The phase ends by writing down whether the ui_press_key Tool can be built on this evidence.

**Why** — The ui_press_key Tool will decide between success and failure only from what this command returns, and nobody has recorded that yet. The project rule is that no failure rule, parser or timeout is written until a real recording shows what is needed, so the recording comes first.

**Changes**

- FIRST STEP, before any edit: create the baseline snapshot ref from the repo root with `export GIT_INDEX_FILE="$(mktemp -u)" && git read-tree HEAD && git add -A && git update-ref refs/baselines/horizon-10 "$(git commit-tree "$(git write-tree)" -p HEAD -m 'horizon 10 baseline')" && rm -f "$GIT_INDEX_FILE" && unset GIT_INDEX_FILE`. It stores the whole working tree (including the already-modified roadmap files and untracked files) under that ref using a throwaway index, so it touches no branch, no real index and no working file. If `git rev-parse --verify -q refs/baselines/horizon-10` already prints a hash, do not recreate it. If any step fails, run `unset GIT_INDEX_FILE` first. Never use stash, reset or clean.
- Run `npm run check` once with no emulator involved and confirm it is green, so the horizon starts from a known-good state; paste its last lines into the phase evidence.
- Boot AVD Medium_Phone_API_36.1 (expected serial emulator-5554) and wait until `adb -s emulator-5554 shell getprop sys.boot_completed` prints 1.
- Capture success: run `adb -s emulator-5554 shell input keyevent <code>` once for each of the eight codes the Tool will send (4 back, 3 home, 66 enter, 67 delete, 187 app_switch, 26 power, 24 volume_up, 25 volume_down). Save the home (3) run as input-keyevent.success.{stdout,stderr,exitcode}.txt; add one row per code to input-keyevent.timing.txt (TSV, header `scenario\twall_clock_s\tcommand`, the command column holding the exact command line). If any of the eight codes returns output or an exit code different from the home run, save it as its own triple named input-keyevent.success-<name>.* and say so in discoveries.md. After the power press, wake the emulator again with `adb shell input keyevent 224` and `adb shell wm dismiss-keyguard` before continuing (these two are capture housekeeping, not captures).
- Capture rejection: run the command with a numeric code Android does not define (99999) -> input-keyevent.unknown-code.*, and with a made-up name (NOT_A_KEY) -> input-keyevent.unknown-name.*; add both rows to the timing file. Record plainly whether the device reports an error or stays silent with exit 0.
- Capture mid-boot: cold-boot the emulator and run `input keyevent 3` repeatedly while `adb devices` shows state `device` and `sys.boot_completed` is still empty; save the first such result as input-keyevent.mid-boot.*. If the window is not hit in 5 cold-boot attempts, do not invent files: write the row `mid-boot\tnot hit in 5 cold-boot attempts` in the timing file and the same sentence in discoveries.md.
- Capture Device not running: `adb -s emulator-5554 emu kill`, wait for the emulator to disappear from `adb devices`, run `adb -s emulator-5554 shell input keyevent 3`, save as input-keyevent.device-not-running.*, add the timing row.
- Every .txt file holds the raw bytes as returned (an empty file when the stream was empty; exitcode file holds the number only), in the same three-file convention as the existing am-force-stop.* and pm-clear.* fixtures, so the existing test loader reads them unchanged.
- Write one line in discoveries.md (under 240 characters, with the fixture stem in square brackets) stating whether mid-boot shows the shape the shared Adb helper already recognises (exit code 20, empty stdout, stderr `cmd: Can't find service: <word>`) or a different one, and what the different one is.
- Write the ui_press_key evidence verdict as one line in decisions.md (under 240 characters): 'ui_press_key: supported now — <reason>' or 'ui_press_key: deferred because <missing evidence or mechanism>'.
- Compute the timeout by the project rule: slowest observed time x3, rounded up to a multiple of 5 s; record the figures in decisions.md. If the result is 30 s or less, the existing 30 s Adb default is kept and nothing is built for it.
- Add the glossary term **Capture** to GLOSSARY.md in the existing three-line form (`**Capture**:` / one-sentence definition / `_Avoid_: …`): a committed fixture holding the exact command line, stdout, stderr and exit code of a command run on the real emulator. Do not reword any existing term.
- Resolve in place (never delete) the two open horizon-9 blocker lines asking whether horizon 9 landed and whether its smoke had a mismatch: point them at docs/smoke/horizon-09-app-uninstall-smoke.md.
- STOP AND REPLAN (do not start a build phase) if any of these is observed: the success run fails or hangs; the timeout rule gives more than 30 s (Adb.shell has no per-call timeout and adb.ts may not change); or supporting the Tool would need an edit to src/infrastructure/android/adb.ts or to any existing Tool's file. A mid-boot shape different from exit 20 is NOT a stop: it is handled later inside the new adapter file.
- Run `npm run check` again at the end (fixtures and docs only; it must stay green).

**Files / areas**

- refs/baselines/horizon-10 (git ref, not a file)
- src/infrastructure/android/__fixtures__/input-keyevent.success.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/input-keyevent.unknown-code.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/input-keyevent.unknown-name.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/input-keyevent.mid-boot.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/input-keyevent.device-not-running.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/input-keyevent.timing.txt
- GLOSSARY.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/blockers.md

**Inputs**

- EXTERNAL: a real Android emulator — AVD Medium_Phone_API_36.1 (API 36.1) with adb on this machine, bootable, cold-bootable and killable by the person running the phase
- Existing fixture naming convention in src/infrastructure/android/__fixtures__/ (three files per scenario plus a <stem>.timing.txt TSV)
- Baseline snapshot recipe from docs/roadmaps/emulator-mcp/horizons/horizon-09-android-app-uninstall-tool-roadmap.md (lines 59 and 143)
- The eight key names and Android key codes from docs/emulator_mcp.md (ui_press_key section)

**How to verify**

- **input-keyevent fixtures hold the raw, unedited output** — Each input-keyevent.*.exitcode.txt contains one integer and nothing else (`grep -Lx '[0-9]*' src/infrastructure/android/__fixtures__/input-keyevent.*.exitcode.txt` prints no file name).
- **All key event scenarios recorded, or the fallback written honestly** — Triples exist for the stems input-keyevent.success, .unknown-code, .unknown-name and .device-not-running.
- **Timing file lists every run with its exact command line** — The first line is exactly `scenario<TAB>wall_clock_s<TAB>command` and every later line has three tab-separated fields (the mid-boot fallback row is the one allowed exception).
- **Verdict, timeout figure and memory lines follow from the fixtures** — decisions.md has one line starting `ui_press_key: supported now` or `ui_press_key: deferred because`, and one line showing the timeout figures: the slowest wall_clock_s in the timing file, that value times 3, and the result rounded up to a multiple of 5 s.
- **Baseline snapshot taken first, and only fixtures and docs changed** — `git rev-parse --verify -q refs/baselines/horizon-10` prints a hash, and `git ls-tree -r --name-only refs/baselines/horizon-10 | grep input-keyevent` prints nothing.

**Done when** — The committed `input-keyevent` Capture set under src/infrastructure/android/__fixtures__/ (success, unknown-code, unknown-name, mid-boot or its recorded 'not hit in 5 cold-boot attempts' fallback, device-not-running, each as stdout/stderr/exitcode files, plus input-keyevent.timing.txt with one row per run). Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: only plain-text fixture files are added under src/infrastructure/android/__fixtures__/; no .ts file is added or edited there, so no import from src/interface can appear.

**Rollback** — Delete the input-keyevent.* fixture files, remove the Capture glossary entry and the added memory lines, and delete the ref with `git update-ref -d refs/baselines/horizon-10`. The emulator itself needs no undo beyond booting it again.

<details><summary>Reference — full rubric</summary>

**input-keyevent fixtures hold the raw, unedited output** (`keyevent-fixture-fidelity`, minScore 8)

Every input-keyevent.<scenario> triple must hold exactly the bytes adb returned, with stdout and stderr kept apart and the exit code being adb's own. Scale: 8 = all triples raw and loadable by the existing fixture loader; 10 = additionally the capture method (how the three streams were separated) is stated in the timing file or discoveries.md so a reader can repeat it byte for byte.

Pass criteria:
- Each input-keyevent.*.exitcode.txt contains one integer and nothing else (`grep -Lx '[0-9]*' src/infrastructure/android/__fixtures__/input-keyevent.*.exitcode.txt` prints no file name).
- A stream that was empty is a zero-byte file, not a file holding a blank line, the word 'empty' or a comment.
- No input-keyevent.*.stdout.txt contains text that belongs to stderr (for example `adb: device 'emulator-5554' not found` appears only in the device-not-running stderr file).
- No fixture file contains a shell prompt, a pasted command line, an ellipsis or an explanatory note.

Failure examples:
- The run was captured with `2>&1 | tee`, so the exitcode file holds tee's 0 instead of adb's code and stderr text sits in the stdout file.
- The stderr file was pasted from the terminal and lost its trailing newline or gained Windows line ends, so a later exact-match test passes against a shape the device never produced.
- The exitcode file reads `exit code: 20` instead of `20`.

**All key event scenarios recorded, or the fallback written honestly** (`keyevent-scenario-coverage`, minScore 8)

The Capture set must cover success, unknown-code, unknown-name, device-not-running and mid-boot, where mid-boot is either a real capture taken while the Device was still booting or the recorded fallback, never both and never an invented file. Scale: 8 = all five scenarios present in one of the allowed forms; 10 = additionally every one of the eight codes that behaved differently from home has its own success-<name> triple and the mid-boot row shows the boot state seen at capture time.

Pass criteria:
- Triples exist for the stems input-keyevent.success, .unknown-code, .unknown-name and .device-not-running.
- Either input-keyevent.mid-boot.* files exist, or the timing file has the row `mid-boot<TAB>not hit in 5 cold-boot attempts` and discoveries.md has the same sentence, and then no mid-boot.* file exists.
- discoveries.md says in plain words whether the unknown code and the unknown name produced an error or stayed silent with exit 0, and that statement matches the two exitcode and stderr files.
- If any of the eight codes returned something different from the home run, a triple input-keyevent.success-<name>.* exists and discoveries.md names it.

Failure examples:
- The mid-boot triple was taken after `sys.boot_completed` already printed 1, so it is a second success capture under the wrong name.
- The mid-boot window was missed, and a triple was written by hand from the known exit-20 shape of another command.
- The power press printed a different result from home, but only the home run was saved because 'they all looked the same'.

**Timing file lists every run with its exact command line** (`keyevent-timing-exact-commands`, minScore 8)

input-keyevent.timing.txt must let a reader re-run each capture by copying its command column. Scale: 8 = correct header and one complete row per run; 10 = additionally row order follows the order the runs were made and no row is rounded to a whole second.

Pass criteria:
- The first line is exactly `scenario<TAB>wall_clock_s<TAB>command` and every later line has three tab-separated fields (the mid-boot fallback row is the one allowed exception).
- There are eight success rows, one per code 4, 3, 66, 67, 187, 26, 24, 25, plus rows for unknown-code, unknown-name, device-not-running and mid-boot.
- Each command field is the full line as typed, starting with `adb -s emulator-5554 shell input keyevent` and ending with the code or name sent.
- The housekeeping commands (`input keyevent 224`, `wm dismiss-keyguard`) do not appear as capture rows.

Failure examples:
- The command column holds `input keyevent 3` without `adb -s emulator-5554 shell`, so the row is not the exact command line.
- One row says `success (x8)` with a single averaged time instead of eight rows.
- The wake-up keyevent 224 is listed as a ninth success row and later taken for a ninth supported key.

**Verdict, timeout figure and memory lines follow from the fixtures** (`keyevent-verdict-traceable`, minScore 7)

Each sentence this phase adds to project memory must be derivable from a named fixture, and a recorded stop trigger must end in a 'deferred' verdict rather than a build. Scale: 8 = verdict, timeout arithmetic and mid-boot line are all correct and point at fixtures; 10 = additionally the verdict's reason names the specific observation (for example 'exit 0, empty output for all eight codes') rather than a general phrase.

Pass criteria:
- decisions.md has one line starting `ui_press_key: supported now` or `ui_press_key: deferred because`, and one line showing the timeout figures: the slowest wall_clock_s in the timing file, that value times 3, and the result rounded up to a multiple of 5 s.
- The slowest figure quoted in decisions.md equals the largest wall_clock_s value in input-keyevent.timing.txt.
- discoveries.md has one line carrying `[input-keyevent.mid-boot]` (or the fallback sentence) that says 'exit 20 shape' or describes the different shape, and it agrees with the mid-boot exitcode and stderr files.
- Every line added to decisions.md, discoveries.md and blockers.md in this phase is 240 characters or shorter; the two horizon-9 blocker lines are still present and now point at docs/smoke/horizon-09-app-uninstall-smoke.md.
- If the success run failed, the timeout rule gave more than 30 s, or the evidence needs an adb.ts change, the verdict line says 'deferred' and no later phase file exists.

Failure examples:
- The timeout line uses the slowest success run and ignores a slower device-not-running row, so the figure does not match the timing file.
- The verdict says 'supported now' while the mid-boot line reports a hang, which is a stop trigger.
- A 320-character discoveries line holds the whole analysis and is cut off by the 240-character cap.

**Baseline snapshot taken first, and only fixtures and docs changed** (`baseline-ref-before-first-edit`, minScore 8)

The baseline ref must describe the repo as it was before this horizon's first edit, and this phase may add only plain-text fixtures, one glossary term and memory lines. Scale: 8 = ref valid and the diff is limited to the allowed files; 10 = additionally the phase evidence shows the `npm run check` tail from before the first capture and the glossary entry uses the exact three-line form.

Pass criteria:
- `git rev-parse --verify -q refs/baselines/horizon-10` prints a hash, and `git ls-tree -r --name-only refs/baselines/horizon-10 | grep input-keyevent` prints nothing.
- `git diff --quiet HEAD refs/baselines/horizon-10 -- docs/roadmaps/emulator-mcp/blockers.md` exits non-zero (the snapshot includes the uncommitted roadmap edits that existed before the phase started, not just HEAD).
- `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --name-only refs/baselines/horizon-10 "$(git write-tree)"; rm -f "$GIT_INDEX_FILE" )` lists only input-keyevent.* fixtures, GLOSSARY.md and files under docs/roadmaps; no .ts file.
- The GLOSSARY.md diff against the baseline shows only added lines: a `**Capture**:` entry with a one-sentence definition and an `_Avoid_:` line.

Failure examples:
- The ref was created after the first fixture was saved, so the baseline already contains input-keyevent files and later 'nothing changed' checks compare against a moved starting point.
- The ref was made with plain `git commit-tree HEAD^{tree}`, so it lacks the uncommitted roadmap files and every later diff shows them as horizon-10 changes.
- An existing glossary term was reworded while adding Capture.

**Healer hint:** Most likely failure is a timing file whose command column is shortened or missing rows; rebuild it from the shell history so every run has one row with the full `adb -s emulator-5554 shell input keyevent <x>` line, then recompute the timeout figure from its largest value.

</details>

### Phase 2 — Add the Key and Press Key use case

Technical ID: `press-key-use-case` · Device Automation · application · small blast radius

**Goal** — Add a small domain type, Key, that turns the raw text an agent sends into one of exactly eight accepted key names — back, home, enter, delete, app_switch, power, volume_up, volume_down — and rejects everything else before any command is built. A Key is the only thing later code is allowed to press on a Device. Then add the application step called Press Key: given the text an agent sent for a Device and a key, find the Device and require it to be Booted (ready for input), validate the key into a Key, ask a key-pressing capability to press it, and return `{ key: <name> }`. The capability is declared here as a small interface (a port) because this use case is its first consumer; the Android implementation comes in the next phase.

**Why** — An agent can send any string as a key. Checking it against a fixed list in one place guarantees that no agent text ever reaches the device shell and gives the agent a clear error listing the valid names. The order of checks and the error an agent sees for each wrong input must be decided once, independent of Android, so it can be tested without an emulator; the Key type has no other consumer, so it is delivered together with the use case that needs it.

**Changes**

- Create the new directory src/domain/input/ with key.ts, following the pattern of src/domain/app/app-id.ts: export `KEY_NAMES` as a readonly tuple of the eight names in the order above; export the type `Key` as the plain union of those eight literal names, `(typeof KEY_NAMES)[number]`, with no brand (a closed literal union cannot be forged from an arbitrary string, and an object literal typed `Record<Key, string>` in the adapter is then checked for completeness by the compiler without a cast); export a same-named const `Key = { parse(raw: string): Key }`.
- `Key.parse` accepts only an exact match with one of the eight names — no trimming, no case folding, no numeric codes, no Android names like KEYCODE_BACK. Anything else throws `new DomainError('INVALID_ARGUMENT', `Invalid key: ${JSON.stringify(raw.slice(0, 80))}`, 'Use one of: back, home, enter, delete, app_switch, power, volume_up, volume_down.')`, the hint text built from KEY_NAMES.
- Do NOT put Android key code numbers in this file: they are Android-specific and belong to the Android adapter phase.
- Add key.test.ts: `it.each` over the eight names (parse returns the same string); rejections for empty string, 'HOME', ' home', 'home ', '3', 'KEYCODE_HOME', 'menu', 'home;reboot', a 200-character string (message shows only the first 80 characters, JSON-quoted); the error code is INVALID_ARGUMENT and the hint lists all eight names; KEY_NAMES has exactly eight entries in the pinned order.
- Add the glossary term **Key** to GLOSSARY.md in the three-line form (`**Key**:` / 'A validated hardware or navigation key an agent may press on a Device, one of eight fixed names.' / `_Avoid_: key code, keyevent, button`). Do not reword existing terms.
- If the key-event Captures showed that one of the eight codes does not work on the emulator, STOP AND REPLAN rather than shortening the list here: the list is fixed by the spec.
- Create src/domain/input/key-presser.ts: `export interface KeyPresser { press(device: BootedDevice, key: Key): Promise<void> }`, importing BootedDevice from `../device/device.js` and Key from `./key.js` — the same shape as src/domain/app/app-terminator.ts. It is created in this phase, not earlier, because project rule says a port is created only by the phase that consumes it; it is the use case's contract, not a separate deliverable.
- Create src/application/press-key.ts copying src/application/terminate-app.ts: `class PressKey { constructor(private readonly catalogs: readonly DeviceCatalog[], private readonly presser: KeyPresser) {}; async execute(input: { readonly device: string; readonly key: string }): Promise<{ key: string }> }`. Body in this exact order: `lookUpBootedDevice(this.catalogs, input.device)` FIRST, then `Key.parse(input.key)`, then `await this.presser.press(device, key)`, then `return { key }`.
- Do not edit src/application/device-lookup.ts; call it unchanged.
- Add press-key.test.ts with a hand-written fake KeyPresser and an inline DeviceCatalog (same style as terminate-app.test.ts): Device found by Name and by Address -> port called once with the BootedDevice and the Key, result `{ key: 'home' }`; `it.each` over all eight names; shut-down Device -> DEVICE_NOT_BOOTED with hint 'call device_boot first' and port not called; DEVICE_NOT_BOOTED wins over an invalid key on a shut-down Device; invalid key on a Booted Device -> INVALID_ARGUMENT and port not called; invalid Device text -> INVALID_ARGUMENT; unknown Device -> DEVICE_NOT_FOUND; a DomainError thrown by the port (DEVICE_NOT_BOOTED, COMMAND_TIMEOUT, COMMAND_FAILED) passes through unchanged; an unexpected Error passes through unchanged.
- Add the glossary term **Press Key** to GLOSSARY.md in the three-line form ('Sending one Key to a Booted Device.' / `_Avoid_: send keyevent, key input`).
- The use case does not depend on what the Captures show about command output; if the Captures made ui_press_key 'deferred', this phase is not started (stop and replan).
- Gate: `npm run check` green with no emulator; baseline comparison against refs/baselines/horizon-10 (same command as the previous phase, paths `src GLOSSARY.md`) shows no existing use case, port, device-lookup.ts or errors.ts changed — only new files plus GLOSSARY.md.

**Files / areas**

- GLOSSARY.md
- src/application/press-key.test.ts
- src/application/press-key.ts
- src/domain/input/key-presser.ts
- src/domain/input/key.test.ts
- src/domain/input/key.ts

**Inputs**

- The ui_press_key verdict line in decisions.md and the input-keyevent Capture set (confirming all eight keys are sendable)
- src/domain/app/app-id.ts and src/domain/shared/errors.ts (branded-type + parse pattern; DomainError and the existing INVALID_ARGUMENT code, no new code)
- lookUpBootedDevice from src/application/device-lookup.ts (used unchanged)
- src/application/terminate-app.ts and terminate-app.test.ts (structure and test matrix to copy)

**How to verify**

- **Key accepts exactly eight names and nothing close to them** — key.ts contains no `trim`, `toLowerCase`, `toUpperCase`, regular expression or number parsing on the raw input.
- **Device is looked up before the key is validated, and the port is called only on full success** — In press-key.ts the call to lookUpBootedDevice appears before the call to Key.parse, and the port call comes after both.
- **Key, the port and the use case know nothing about Android** — `grep -niE 'keyevent|keycode|adb|shell|[^a-z_]input ' src/domain/input/key.ts src/domain/input/key-presser.ts src/application/press-key.ts` finds no match outside the directory name in import paths.
- **Only new files and two new glossary terms were added** — `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-10 "$(git write-tree)" -- src/domain src/application GLOSSARY.md; rm -f "$GIT_INDEX_FILE" )` lists only src/domain/input/key.ts, key.test.ts, key-presser.ts, src/application/press-key.ts, press-key.test.ts and GLOSSARY.md.

**Done when** — src/application/press-key.ts exporting the PressKey use case, built on the Key value object (src/domain/input/key.ts) and the KeyPresser port (src/domain/input/key-presser.ts) it consumes, proven by src/domain/input/key.test.ts and src/application/press-key.test.ts passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Record key event behaviour on a real emulator

**Guards**

- g1: key.ts and key.test.ts import only `../shared/errors.js` (and vitest in the test); no import from src/application, src/infrastructure or src/interface, no fs or child_process, and the test reads no fixture file.
- g1: key-presser.ts imports only `../device/device.js` and `./key.js` (type-only imports); nothing from outer layers, no fs or child_process.
- g2: press-key.ts and press-key.test.ts import only from src/domain and `./device-lookup.js`; the test uses an inline fake port and inline DeviceCatalog, with no FakeCommandRunner, no fixture reading, no fs.

<details><summary>Reference — full rubric</summary>

**Key accepts exactly eight names and nothing close to them** (`key-closed-set`, minScore 8)

Key.parse must return a Key only for a byte-exact match with one of the eight names and throw INVALID_ARGUMENT for everything else, with a bounded, quoted echo of the input. Scale: 8 = exact matching, all listed rejections tested, hint lists the eight names; 10 = additionally the hint text is generated from KEY_NAMES and a test would fail if a ninth name were added without updating the pinned list.

Pass criteria:
- key.ts contains no `trim`, `toLowerCase`, `toUpperCase`, regular expression or number parsing on the raw input.
- key.test.ts rejects each of: empty string, 'HOME', ' home', 'home ', '3', 'KEYCODE_HOME', 'menu', 'home;reboot', and asserts code INVALID_ARGUMENT for them.
- A test with a 200-character input asserts the message shows only the first 80 characters inside JSON quotes.
- A test asserts KEY_NAMES equals the eight names in the order back, home, enter, delete, app_switch, power, volume_up, volume_down, and that the hint contains all eight.

Failure examples:
- The input is trimmed before matching 'to be helpful', so ' home' is accepted and the closed-set promise is no longer exact.
- The message is built as `JSON.stringify(raw).slice(0, 80)`, which cuts the closing quote and can split an escape sequence.
- The hint is a hand-typed literal next to KEY_NAMES, so the two can drift apart without any test failing.

**Device is looked up before the key is validated, and the port is called only on full success** (`press-key-check-order`, minScore 8)

PressKey.execute must run Device lookup (requiring Booted) first, then Key.parse, then the port, and the tests must prove the order rather than just the outcomes. Scale: 8 = order correct and the 'DEVICE_NOT_BOOTED wins' case is tested; 10 = additionally every rejecting test asserts the fake port was not called, and port errors are asserted to be the same error object.

Pass criteria:
- In press-key.ts the call to lookUpBootedDevice appears before the call to Key.parse, and the port call comes after both.
- press-key.test.ts has a case with a shut-down Device AND an invalid key that expects DEVICE_NOT_BOOTED with hint 'call device_boot first'.
- The cases for shut-down Device, unknown Device, invalid Device text and invalid key each assert the fake KeyPresser recorded zero calls.
- Cases where the port throws DEVICE_NOT_BOOTED, COMMAND_TIMEOUT, COMMAND_FAILED and a plain Error expect the same code and message to come out unchanged.

Failure examples:
- Key.parse runs first because it is 'cheap'; every single-fault test still passes, and only the combined shut-down-plus-invalid-key case would show INVALID_ARGUMENT instead of DEVICE_NOT_BOOTED.
- The invalid-key test checks the error code but not that the port stayed uncalled.
- The use case wraps port errors in a new COMMAND_FAILED, hiding a DEVICE_NOT_BOOTED raised by the adapter.

**Key, the port and the use case know nothing about Android** (`domain-free-of-android`, minScore 8)

The domain and application files of this phase must describe pressing a Key on a Booted Device without any Android vocabulary or technical detail; the lint rule already blocks outer-layer imports, so this dimension checks what lint cannot see. Scale: 8 = no Android terms or codes anywhere in the four source files; 10 = additionally the port signature and use-case result use only domain types and the Key type is a branded union the compiler can check for completeness.

Pass criteria:
- `grep -niE 'keyevent|keycode|adb|shell|[^a-z_]input ' src/domain/input/key.ts src/domain/input/key-presser.ts src/application/press-key.ts` finds no match outside the directory name in import paths.
- key.ts contains none of the numbers 3, 4, 24, 25, 26, 66, 67, 187 as key codes.
- key-presser.ts declares exactly `press(device: BootedDevice, key: Key): Promise<void>` and nothing else.
- press-key.ts returns `{ key }` only, and its test uses an inline fake port and inline DeviceCatalog (no FakeCommandRunner, no fixture file).

Failure examples:
- Key carries a `code` field 'so the adapter does not need its own map', putting Android key codes in the domain.
- The port takes `key: string`, so an unvalidated string can be passed to an adapter by a future caller.
- The port takes a Device instead of a BootedDevice, letting a caller skip the Booted requirement.

**Only new files and two new glossary terms were added** (`press-key-additive-only`, minScore 7)

This phase adds five source files and two glossary entries and changes no existing use case, port, device-lookup.ts or errors.ts. Scale: 8 = baseline comparison shows only the planned additions; 10 = additionally both glossary entries use the three-line form with the planned definitions and `_Avoid_` lists, placed consistently with neighbouring entries.

Pass criteria:
- `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-10 "$(git write-tree)" -- src/domain src/application GLOSSARY.md; rm -f "$GIT_INDEX_FILE" )` lists only src/domain/input/key.ts, key.test.ts, key-presser.ts, src/application/press-key.ts, press-key.test.ts and GLOSSARY.md.
- The GLOSSARY.md diff against the baseline has no removed or changed line; it adds `**Key**:` and `**Press Key**:` entries (plus Capture from the earlier phase).
- No new ErrorCode appears in src/domain/shared/errors.ts (the file is absent from the diff).

Failure examples:
- device-lookup.ts gained an exported helper or a reworded hint to suit the new use case, changing a file all ten existing Tools run through.
- The check was run with `git diff HEAD`, which also shows the pre-existing uncommitted roadmap edits and hides nothing useful about the baseline.
- The Key glossary entry is one long line instead of the term / definition / `_Avoid_` form.

**Healer hint:** Most likely failure is the check order being unproven; add the shut-down-Device-plus-invalid-key test expecting DEVICE_NOT_BOOTED and 'port not called' assertions to every rejecting case, and move lookUpBootedDevice above Key.parse if that test fails.

</details>

### Phase 3 — Add the Android key press adapter

Technical ID: `android-key-presser` · Device Automation · infrastructure · small blast radius

**Goal** — Add the Android implementation of the key-pressing capability: it maps each Key to its Android key code and sends `input keyevent <code>` to the Device through the project's existing Adb helper (the single class that talks to the Android Debug Bridge), turning the outcome into success or one of the project's existing error codes exactly as the recorded Captures show.

**Why** — The use case knows nothing about Android. This is the one place that knows the eight key codes and how the real command reports failure, and it is tested by replaying the recordings so no emulator is needed for the automated checks.

**Changes**

- Create android-key-presser.ts copying android-app-terminator.ts: `class AndroidKeyPresser implements KeyPresser { constructor(private readonly adb: Adb) {} }` with a private `const KEY_CODES: Record<Key, string> = { back: '4', home: '3', enter: '66', delete: '67', app_switch: '187', power: '26', volume_up: '24', volume_down: '25' }` (codes fixed by docs/emulator_mcp.md).
- `press(device, key)`: `const output = await this.adb.shell(device.address, ['input', 'keyevent', KEY_CODES[key]]); if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell input keyevent', output);`. Only a server-chosen integer ever reaches the device shell. No parser file is added in the expected case (silent output, exit 0).
- Rely on Adb.shell unchanged for: Device not running (`adb: device '<serial>' not found` -> DEVICE_NOT_BOOTED 'Device emulator-5554 is not running'), mid-boot in the exit-20 shape (-> DEVICE_NOT_BOOTED 'Device emulator-5554 has not finished booting', hint 'call device_boot and wait for it to return'), and COMMAND_TIMEOUT at the 30 s default.
- IF THE CAPTURES DIFFER from the expected shape, apply exactly these rules and nothing else: (a) mid-boot is a different shape (other exit code or other stderr): add a check for that exact captured shape inside android-key-presser.ts that throws DEVICE_NOT_BOOTED with the same message and hint literals as Adb uses — the way android-app-launcher.ts handles monkey's exit 137 — never in adb.ts; (b) mid-boot is silent with exit 0 (indistinguishable from success): add no rule, and record it for the Tool description; (c) mid-boot was not hit in 5 attempts: add no rule and no test for an uncaptured shape; (d) a real failure arrives with exit 0 and text on stderr or stdout: add one private function in this file that matches the exact captured text and throws COMMAND_FAILED, tested against that fixture; (e) anything that needs a change to adb.ts, a per-call timeout, a new ErrorCode, or more than one private function of output interpretation: STOP AND REPLAN.
- Add android-key-presser.test.ts copying android-app-terminator.test.ts: real `new Adb(new FakeCommandRunner(), { adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 })`, fixtures loaded with `readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')`. Cases: `it.each` over all eight Keys pinning `runner.calls` toEqual `[{ command: ADB, args: ['-s','emulator-5554','shell','input','keyevent','<code>'], timeoutMs: 7_321 }]` with the input-keyevent.success fixture; input-keyevent.mid-boot -> DEVICE_NOT_BOOTED 'has not finished booting' when the Capture shows a not-ready shape, press() resolves when the Capture is silent with exit 0 (rule b), and no mid-boot test at all when the Capture is the recorded fallback (rule c); input-keyevent.device-not-running -> DEVICE_NOT_BOOTED 'is not running'; an uncaptured non-zero exit -> COMMAND_FAILED with message 'adb shell input keyevent exited with code <n>: <stderr>'; exit 0 with unexpected stdout -> resolves (exit-code-only rule) unless rule (d) applies; runner.failTimeout -> COMMAND_TIMEOUT passed through unchanged.
- Do not replay input-keyevent.unknown-code / unknown-name in a test of press(): the adapter cannot send them. They are evidence only.
- Gate: `npm run check` green with no emulator. Baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-10 "$(git write-tree)" -- src/infrastructure; rm -f "$GIT_INDEX_FILE" )` lists only the two new files and the fixtures added by the capture phases; adb.ts, adb.test.ts and every existing adapter are absent from the output.

**Files / areas**

- src/infrastructure/android/android-key-presser.ts
- src/infrastructure/android/android-key-presser.test.ts

**Inputs**

- KeyPresser port (src/domain/input/key-presser.ts) and Key (src/domain/input/key.ts)
- The input-keyevent Capture set and its mid-boot shape line in discoveries.md
- Adb.shell and Adb.commandFailed from src/infrastructure/android/adb.ts (used unchanged)
- src/infrastructure/android/android-app-terminator.ts and its test (structure to copy)

**How to verify**

- **The exact adb command is pinned for all eight Keys** — android-key-presser.test.ts has an `it.each` with eight rows pairing back-4, home-3, enter-66, delete-67, app_switch-187, power-26, volume_up-24, volume_down-25.
- **Failure mapping is tested against the committed Captures, not retyped text** — The test loads fixtures with `readFileSync(new URL('./__fixtures__/...', import.meta.url), 'utf8')`; the stderr text of device-not-running and mid-boot does not appear as a string literal in the test.
- **Nothing but a number from the adapter's own map is sent to the device shell** — In android-key-presser.ts the shell argument list is `['input', 'keyevent', KEY_CODES[key]]` with no template string, no concatenation and no `??` or `||` fallback to the key name.
- **Capture-driven rules live in the new adapter only, within the allowed limits** — `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-10 "$(git write-tree)" -- src/infrastructure; rm -f "$GIT_INDEX_FILE" )` lists android-key-presser.ts, android-key-presser.test.ts and fixture files only; adb.ts, adb.test.ts and every other adapter are absent.

**Done when** — src/infrastructure/android/android-key-presser.ts exporting AndroidKeyPresser, proven by src/infrastructure/android/android-key-presser.test.ts replaying the input-keyevent Captures under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Add the Key and Press Key use case, Record key event behaviour on a real emulator

**Guards**

- g3: android-key-presser.ts and its test import only from src/domain, `./adb.js`, `../command/fake-command-runner.js`, node:fs (test only) and vitest; nothing from src/interface — the key name list comes from the domain, not from the Tool file.

<details><summary>Reference — full rubric</summary>

**The exact adb command is pinned for all eight Keys** (`keyevent-argv-pinned`, minScore 8)

For each of the eight Keys the adapter must send exactly one command whose full argument list and timeout are asserted by a test, with the spec's key code. Scale: 8 = `it.each` over all eight Keys asserting the whole recorded call; 10 = additionally the code map is typed so a missing Key is a compile error and the test table is keyed by KEY_NAMES so a new Key cannot be left untested.

Pass criteria:
- android-key-presser.test.ts has an `it.each` with eight rows pairing back-4, home-3, enter-66, delete-67, app_switch-187, power-26, volume_up-24, volume_down-25.
- Each row asserts `runner.calls` with `toEqual` against one whole entry: the adb path, args `['-s','emulator-5554','shell','input','keyevent','<code>']` and `timeoutMs: 7_321`.
- In android-key-presser.ts the map is declared `Record<Key, string>` (not `Record<string, string>` and without an `as` cast).

Failure examples:
- The test asserts `expect(args).toContain('3')`, which still passes if an extra argument or a second command is sent.
- volume_up and volume_down are swapped (25 and 24) in both the map and the test because the test table was copied from the map.
- The timeout is not asserted, so a hard-coded timeout in the adapter would go unnoticed.

**Failure mapping is tested against the committed Captures, not retyped text** (`failure-mapping-replays-captures`, minScore 8)

Every failure the adapter maps must be proven by replaying the committed input-keyevent fixture files through the real Adb, and no test may assert a shape that was never captured. Scale: 8 = not-running and (if captured) mid-boot replayed from files, plus COMMAND_FAILED and timeout cases; 10 = additionally each assertion checks code, full message and hint, and the test names say which fixture stem they replay.

Pass criteria:
- The test loads fixtures with `readFileSync(new URL('./__fixtures__/...', import.meta.url), 'utf8')`; the stderr text of device-not-running and mid-boot does not appear as a string literal in the test.
- device-not-running replay expects DEVICE_NOT_BOOTED with a message containing 'is not running'.
- If input-keyevent.mid-boot.* shows a not-ready shape (a non-zero exit or the exit-20 `cmd: Can't find service` stderr), a replay of it expects DEVICE_NOT_BOOTED 'has not finished booting'; if it is silent with exit 0, a replay asserts press() resolves; if the Capture is the recorded 'not hit in 5 cold-boot attempts' fallback, no mid-boot test exists.
- A non-zero exit that was not captured expects COMMAND_FAILED with message `adb shell input keyevent exited with code <n>: <stderr>`, and a runner timeout expects COMMAND_TIMEOUT unchanged.
- No test replays input-keyevent.unknown-code or unknown-name through press().

Failure examples:
- The mid-boot test uses an inline `cmd: Can't find service: input` string although the Capture was the 'not hit in 5 attempts' fallback, so it pins a shape nobody observed.
- The fixture is read but passed with the wrong exit code typed by hand instead of the exitcode file's value.
- The exit-0-with-unexpected-stdout case is missing, so nobody notices the adapter starts parsing stdout.

**Nothing but a number from the adapter's own map is sent to the device shell** (`only-server-chosen-code-reaches-shell`, minScore 8)

The last argument of the shell command must come only from the adapter's fixed code map, and the adapter must stay inside the infrastructure layer by taking its Key from the domain. Scale: 8 = the argument is a plain map lookup with no fallback; 10 = additionally there is no string building around it at all and the file imports nothing but the domain types and `./adb.js`.

Pass criteria:
- In android-key-presser.ts the shell argument list is `['input', 'keyevent', KEY_CODES[key]]` with no template string, no concatenation and no `??` or `||` fallback to the key name.
- The file does not re-declare the eight key names as its own list or call Key.parse; it imports Key and KeyPresser from src/domain/input.
- The file imports only from src/domain and `./adb.js`; the test additionally imports only the fake command runner, node:fs and vitest.

Failure examples:
- `KEY_CODES[key] ?? key` is written as a 'safe default', which would pass raw text to the shell if the map ever missed an entry.
- The adapter accepts `key: string` and looks it up, so a caller bypassing the use case can reach the shell with unvalidated text.
- The command is built as one string `input keyevent ${code}` and passed as a single shell argument.

**Capture-driven rules live in the new adapter only, within the allowed limits** (`adapter-stays-in-its-file`, minScore 8)

Any behaviour the Captures require beyond 'non-zero exit is COMMAND_FAILED' must be one of the planned rules (a) to (d), live inside android-key-presser.ts, and match exact captured text; anything larger is a stop, not an edit. Scale: 8 = two new files only, adb.ts untouched, at most one private interpreting function; 10 = additionally any added rule carries a comment naming the fixture stem it was built from and reuses Adb's message and hint wording exactly.

Pass criteria:
- `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-10 "$(git write-tree)" -- src/infrastructure; rm -f "$GIT_INDEX_FILE" )` lists android-key-presser.ts, android-key-presser.test.ts and fixture files only; adb.ts, adb.test.ts and every other adapter are absent.
- No new parser file exists under src/infrastructure/android, and android-key-presser.ts has at most one private function that reads stdout or stderr.
- If a mid-boot rule exists in the adapter, its condition matches the captured exit code and stderr exactly and it throws DEVICE_NOT_BOOTED with 'has not finished booting' and hint 'call device_boot and wait for it to return'.
- If the mid-boot Capture was silent with exit 0 or the fallback, the adapter contains no mid-boot rule at all.

Failure examples:
- A loose `stderr.includes('service')` check is added for mid-boot instead of the exact captured shape, turning unrelated failures into DEVICE_NOT_BOOTED.
- The DEVICE_NOT_BOOTED hint is reworded in the adapter, so the same condition gives agents two different hints depending on the Tool.
- A small 'harmless' export is added to adb.ts to share the exit-20 check.

**Healer hint:** Most likely failure is a test asserting an uncaptured or retyped mid-boot shape; delete that test (and any rule behind it) when the Capture is the fallback, or switch it to load the input-keyevent.mid-boot files when they exist.

</details>

### Phase 4 — Add the ui_press_key Tool with smoke run

Technical ID: `ui-press-key-tool` · Device Automation · interface · medium blast radius

**Goal** — Offer Press Key to agents as the eleventh Tool, `ui_press_key` with input `{ device, key }`, by adding its Tool definition in a new group file and connecting it in the server's start-up file; then prove it on the real emulator by running the built server over MCP stdio (the protocol agents use) and writing every call, its predicted result, its observed result and what was seen on the device into a smoke record.

**Why** — Until the Tool is registered, nothing an agent can call exists. Automated tests use a fake command runner, which proves the command line is built correctly but not that a key press actually does something on a device, so a recorded real run is the delivered proof.

**Changes**

- Create src/interface/mcp/ui-tools.ts exporting `uiTools(useCases: { pressKey: Pick<PressKey, 'execute'> }): ToolDefinition[]`, modelled on app-tools.ts: one `defineTool({ name: 'ui_press_key', description, inputShape: { device: z.string(), key: z.string() }, run: (input) => useCases.pressKey.execute({ device: input.device, key: input.key }) })`. The description constant names the eight keys (built from KEY_NAMES), says the Device must be Booted, and states honestly what the Captures showed about success: the Tool reports that the device accepted the key press, not that the press had a visible effect.
- Edit src/interface/main.ts by additions only: import AndroidKeyPresser, PressKey and uiTools; build `new AndroidKeyPresser(adb)` with the existing Adb instance and `new PressKey(catalogs, keyPresser)`; append `...uiTools({ pressKey })` LAST in the `createServer([...])` list. No timeout literal is added (the 30 s Adb default applies).
- Edit src/interface/mcp/tool-definitions.test.ts: add a vi.fn fake pressKey and the `...uiTools(...)` spread in `realDefinitions()`; rename the list test to 'lists the eleven Tools in the order agents see them' with 'ui_press_key' as the eleventh name; add the required-arguments row ['device','key']; add a description key-phrase row (the eight names, 'Booted'); add a test 'hands ui_press_key its device and key' asserting the fake was called with `{ device, key }` and its result is returned. Existing rows for the ten Tools stay as they are.
- Do not edit app-tools.ts, device-tools.ts, server.ts, server.test.ts, tool-definition.ts or errors.ts.
- Gate before the smoke: `npm run check` green with no emulator. Baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-10 "$(git write-tree)" -- src; rm -f "$GIT_INDEX_FILE" )` lists, among pre-existing files, only src/interface/main.ts and src/interface/mcp/tool-definitions.test.ts; `git diff refs/baselines/horizon-10 <tree> -- src/interface/main.ts` shows added lines only (plus the one changed createServer list line).
- Smoke: write docs/smoke/horizon-10-ui-press-key-smoke.md in the form of docs/smoke/horizon-09-app-uninstall-smoke.md — H1, header lines (Date, AVD Name Medium_Phone_API_36.1, Address emulator-5554, APK, App), a paragraph saying every call went over MCP stdio against dist/interface/main.js with an ad hoc client kept outside the repo, then one `## S<n> — <tool> <json args>` section per step with 'Predicted:' and 'Observed:' fenced blocks holding the exact JSON Tool Result. Write every prediction BEFORE running its step.
- New in this record: each key step also has a 'Device-side observation' block with the exact adb command run before and after the press and its raw output, or the words 'not observable' with the reason. Observations: back / home / app_switch -> `adb shell dumpsys window | grep mCurrentFocus`; volume_up / volume_down -> the music stream volume index from `adb shell dumpsys audio`; power -> `adb shell dumpsys power | grep mWakefulness`; enter / delete -> only if a system app text field can be focused and read back with `uiautomator dump`, otherwise 'not observable' — never claim an effect that was not seen.
- Smoke step order (planned so no step breaks a later one): S0 `npm run build`; S1 tools/list shows eleven names with ui_press_key last; app_launch of com.example.testapp (existing Tool) as the foreground target; back (focus leaves the test app); app_launch again; home (focus moves to the launcher); app_switch (focus moves to recents); home again to leave recents; volume_up; volume_down; enter; delete; one press addressed by Device Name and one by Address; invalid key ('menu') -> INVALID_ARGUMENT with the eight-name hint; unknown Device -> DEVICE_NOT_FOUND; then power LAST among the presses (display goes to sleep), followed by the housekeeping commands `adb shell input keyevent 224` and `adb shell wm dismiss-keyguard`, written in the record as housekeeping and not as Tool calls; then `emu kill` and a call on the shut-down Device -> DEVICE_NOT_BOOTED with hint 'call device_boot first', and the same with an invalid key to show DEVICE_NOT_BOOTED wins; finally, if reachable, a call during a cold boot (mid-boot).
- Close the record with a '## Not reproducible in the smoke' section (mid-boot if not hit, COMMAND_TIMEOUT, COMMAND_FAILED) and a one-line verdict counting matches and mismatches. Every prediction mismatch is written as a finding in the record; a mismatch that needs a code change outside this phase's files is a stop-and-replan, not an in-place fix to adb.ts or another Tool.
- Add to discoveries.md only short pointer lines (each under 240 characters) to the smoke record and its findings; the evidence itself lives in the smoke file.

**Files / areas**

- src/interface/mcp/ui-tools.ts
- src/interface/main.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/smoke/horizon-10-ui-press-key-smoke.md
- docs/roadmaps/emulator-mcp/discoveries.md

**Inputs**

- EXTERNAL: a real Android emulator — AVD Medium_Phone_API_36.1 (API 36.1) with adb on this machine, plus the test app built from tools/test-apk, for the smoke run
- PressKey use case (src/application/press-key.ts) and AndroidKeyPresser (src/infrastructure/android/android-key-presser.ts)
- src/interface/mcp/app-tools.ts, main.ts and tool-definitions.test.ts (group-file, wiring and pinned-list conventions)
- docs/smoke/horizon-09-app-uninstall-smoke.md (S-step record format)

**How to verify**

- **ui_press_key is registered last, holds no logic, and no existing Tool changed** — ui-tools.ts declares `inputShape: { device: z.string(), key: z.string() }` (no `z.enum`, no key list check, no try/catch) and its `run` only calls `useCases.pressKey.execute({ device, key })`.
- **The Tool description tells an agent the truth about a successful result** — The ui_press_key description text contains all eight key names and the word 'Booted'.
- **Every smoke step has a prediction written beforehand and mismatches are kept as findings** — Every `## S<n>` section that calls a Tool has a 'Predicted:' fenced block and an 'Observed:' fenced block, each holding a complete JSON Tool Result.
- **Each claimed key effect is backed by raw before/after device output, or marked 'not observable'** — Each of the eight key steps has a 'Device-side observation' block containing either the exact adb command with its raw output before and after, or the words 'not observable' plus a reason.
- **The smoke run covers every planned case, in full, in an order that does not break later steps** — The file has the header lines (Date, AVD Name, Address, APK, App), a sentence that all calls went over MCP stdio against dist/interface/main.js, a build step, and a tools/list step whose observed result shows eleven names with ui_press_key last.

**Done when** — docs/smoke/horizon-10-ui-press-key-smoke.md — the full record of a real-emulator run over MCP stdio in which tools/list shows ui_press_key as the eleventh Tool and every one of the eight Keys plus the invalid-key, unknown-Device and shut-down-Device cases has a prediction, an observed Tool Result and a device-side observation (or an honest 'not observable'). Every check under *How to verify* passes its bar.

**Depends on** — Add the Android key press adapter, Add the Key and Press Key use case

**Rollback** — Remove the `...uiTools({ pressKey })` entry and its three imports/constructions from main.ts, delete ui-tools.ts, and restore tool-definitions.test.ts from refs/baselines/horizon-10; the server is then back to ten Tools. The smoke record is kept as evidence of what was observed. On the emulator, wake it and dismiss the keyguard if a power press left it asleep.

<details><summary>Reference — full rubric</summary>

**ui_press_key is registered last, holds no logic, and no existing Tool changed** (`eleventh-tool-thin-and-additive`, minScore 8)

The interface layer must only describe the Tool and pass `{ device, key }` to the use case; all validation stays in the domain, and existing Tools' files are untouched. Scale: 8 = thin definition, eleven-name list pinned, main.ts changed by additions only; 10 = additionally the test proves the use-case result is returned unchanged and the ten existing rows in the pinned tests are textually identical to the baseline.

Pass criteria:
- ui-tools.ts declares `inputShape: { device: z.string(), key: z.string() }` (no `z.enum`, no key list check, no try/catch) and its `run` only calls `useCases.pressKey.execute({ device, key })`.
- tool-definitions.test.ts pins eleven names with 'ui_press_key' last, has a required-arguments row ['device','key'], and a test asserting the fake pressKey was called with `{ device, key }` and its result returned.
- `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-10 "$(git write-tree)" -- src; rm -f "$GIT_INDEX_FILE" )` shows, among files that existed at the baseline, only src/interface/main.ts and src/interface/mcp/tool-definitions.test.ts.
- The main.ts diff against the baseline has no removed line other than the one createServer list line, and `...uiTools({ pressKey })` is the last entry of that list.

Failure examples:
- The key field is declared `z.enum(KEY_NAMES)`, so an invalid key is rejected by the schema with a protocol error instead of the INVALID_ARGUMENT Tool Result with the eight-name hint, and it is checked before Device lookup.
- uiTools is inserted in the middle of the createServer list, changing the order agents see for existing Tools.
- The comparison was made against HEAD, which cannot tell this phase's edits from the earlier uncommitted roadmap changes.

**The Tool description tells an agent the truth about a successful result** (`description-states-what-success-means`, minScore 7)

The description an agent reads must name the eight keys, the Booted requirement, and state that success means the device accepted the key press, not that anything visibly changed, in line with what the Captures showed. Scale: 8 = all three statements present and tested by key phrases; 10 = additionally the key list is generated from KEY_NAMES and any captured silent case (unknown code or mid-boot returning exit 0) is reflected in the wording.

Pass criteria:
- The ui_press_key description text contains all eight key names and the word 'Booted'.
- The description contains a sentence saying the Tool reports that the press was accepted (or sent), not that it had a visible effect.
- tool-definitions.test.ts has a key-phrase row for ui_press_key covering the eight names and 'Booted'.
- The description does not promise anything the smoke record marks 'not observable' (for example that enter submits a form).

Failure examples:
- The description says 'Presses the key and returns when the device has reacted', which the Captures cannot support.
- The eight names are typed by hand in the description and one is spelled `app-switch`.
- The honest sentence is in a code comment, not in the description string agents receive.

**Every smoke step has a prediction written beforehand and mismatches are kept as findings** (`smoke-predictions-and-mismatches`, minScore 8)

The smoke record must show, for each step, a prediction that could have been written before the run and the exact observed Tool Result, with every difference between them recorded as a finding and counted. Scale: 8 = every step has both blocks and the closing count is right; 10 = additionally the record states when predictions were written and each finding says whether it needs a code change or a replan.

Pass criteria:
- Every `## S<n>` section that calls a Tool has a 'Predicted:' fenced block and an 'Observed:' fenced block, each holding a complete JSON Tool Result.
- The closing verdict line's matches plus mismatches equals the number of Tool-call sections in the file.
- Wherever the Predicted and Observed blocks of a step differ in any field, a finding for that step is written in the record and the verdict counts it as a mismatch.
- No Predicted block contains a value that could only be known after the run (a measured time, a process id, device-generated text).

Failure examples:
- A prediction was quietly edited to the observed hint wording after the run, so the record shows zero mismatches; the give-away is a predicted block identical to the observed one down to run-specific values.
- The verdict says '18 of 18 matched' while the file has 21 Tool-call sections.
- A hint differs by one word between Predicted and Observed and the step is still counted as a match.

**Each claimed key effect is backed by raw before/after device output, or marked 'not observable'** (`smoke-device-side-evidence`, minScore 8)

A key step may claim an effect only if the record shows the exact adb command and its raw output before and after the press and the two outputs differ in the claimed way; otherwise it must say 'not observable' with the reason. Scale: 8 = every key step has a complete observation block or an honest 'not observable'; 10 = additionally a step whose before and after output turned out identical is reported as 'no change observed' and raised as a finding rather than explained away.

Pass criteria:
- Each of the eight key steps has a 'Device-side observation' block containing either the exact adb command with its raw output before and after, or the words 'not observable' plus a reason.
- For back, home and app_switch the before and after `mCurrentFocus` lines are both shown and name different windows; for volume steps the stream index before and after is shown; for power the `mWakefulness` value before and after is shown.
- No observation output is shortened with an ellipsis, 'same as above', or a paraphrase in place of the raw line.
- enter and delete claim an effect only if a `uiautomator dump` excerpt shows the text field's content before and after; otherwise they read 'not observable'.

Failure examples:
- The volume_up step says 'volume increased' but the emulator was already at maximum and the shown index is the same before and after.
- The enter step says 'accepted and processed' on the strength of `ok: true` alone, with no device output.
- Only the after-state is shown for home, so the reader cannot tell the launcher was not already in front.

**The smoke run covers every planned case, in full, in an order that does not break later steps** (`smoke-coverage-and-order`, minScore 8)

The record must contain the complete planned run over MCP stdio with nothing summarised away, and must say plainly what could not be reproduced. Scale: 8 = all planned cases present with full results and the closing section; 10 = additionally the mid-boot step is either shown or listed with the number of attempts, and housekeeping commands are visibly separated from Tool calls throughout.

Pass criteria:
- The file has the header lines (Date, AVD Name, Address, APK, App), a sentence that all calls went over MCP stdio against dist/interface/main.js, a build step, and a tools/list step whose observed result shows eleven names with ui_press_key last.
- There is at least one ui_press_key call for each of the eight keys, one addressed by Device Name and one by Address, an invalid key ('menu') returning INVALID_ARGUMENT with the eight-name hint, an unknown Device returning DEVICE_NOT_FOUND, and a shut-down Device returning DEVICE_NOT_BOOTED both with a valid and with an invalid key.
- The power press is the last key press before `emu kill`, and the wake and dismiss-keyguard commands after it are labelled housekeeping, not written as Tool calls.
- A '## Not reproducible in the smoke' section lists mid-boot (if not hit), COMMAND_TIMEOUT and COMMAND_FAILED, and discoveries.md has only pointer lines of 240 characters or fewer to this file.

Failure examples:
- The eight key presses are collapsed into one table row 'all eight keys: ok', losing the per-step results.
- The shut-down Device step is run with a valid key only, so the record never shows DEVICE_NOT_BOOTED winning over an invalid key.
- The tools/list result is abbreviated to 'eleven tools, as expected' instead of the observed name list.

**Healer hint:** Most likely failure is a key step claiming an effect without a before/after device output that shows it; re-run that step capturing the stated adb command before and after, or change the claim to 'not observable' with the reason.

</details>

### Phase 5 — Record text, URL and permission command behaviour

Technical ID: `capture-text-url-permission` · Device Automation · cross-cutting · medium blast radius

**Goal** — Record on the same real emulator how the three remaining commands of this Tool group behave — `input text <text>`, `am start -a android.intent.action.VIEW -d <url>` and `pm grant|revoke <package> <permission>` — in the same four situations (success, rejected by the command, Device still booting, Device not running), and probe which characters in the agent-supplied argument survive, get mangled, or are executed by the device shell. From that evidence write, for each of the three Tools ui_type, open_url and set_permission, whether it can be built or what is still missing. No Tool is built from these recordings in this horizon.

**Why** — These three commands take free text from an agent, and an earlier probe showed that characters such as `;`, `&`, `$` and backticks are executed as commands by the device shell. The later horizons that build these Tools need recorded facts, not guesses, to decide between rejecting and escaping such characters.

**Changes**

- Run this phase only after the ui_press_key Tool phase is done (decided at the plan preview: the Tool ships first). If time runs out, finish the outcome captures for all four stems before the character probes, and record an unfinished probe as still unprobed in its blocker line and verdict line.
- Outcome captures for `input text`: success = type a plain word into a focused text field of a preinstalled system app (for example the Settings search field), confirming the text arrived with `adb shell uiautomator dump` (the dump is a check, not a fixture); rejected = the command with no text argument; mid-boot and device-not-running as in the key event recording phase (cold boot with sys.boot_completed empty, 5 attempts then the recorded fallback; emulator-5554 after `emu kill`). Save each as input-text.<scenario>.{stdout,stderr,exitcode}.txt with rows in input-text.timing.txt.
- Outcome captures for `am start -a android.intent.action.VIEW -d <url>`: success = `https://example.com` handled by the preinstalled browser; no-handler = a URL with a scheme nothing handles (for example `nosuchscheme://x`); mid-boot; device-not-running. Save as am-start-view.<scenario>.* with am-start-view.timing.txt. Record explicitly whether the no-handler case exits 0 while printing an error (this command is known to do that).
- Outcome captures for `pm grant` and `pm revoke`: success on a preinstalled app that declares a runtime permission (find one with `dumpsys package <pkg>`; confirm the change with the same command and revoke/grant back to the original state afterwards); unknown-package; unknown-permission; not-declared (com.example.testapp from tools/test-apk, which declares no permission); mid-boot; device-not-running. Save as pm-grant.<scenario>.* and pm-revoke.<scenario>.* with their timing files.
- Character probes: for each of the three commands create one JSON file in exactly the schema of the existing adb-shell-quoting-probe.json (`{ command, apiLevel, capturedAt, cases: [{ case, character, argv, stdout, stderr, exitCode, result: 'survives'|'mangled'|'executes', note }] }`) covering the same 23 character cases (space, quotes, backslash, dollar forms, backtick, semicolon, ampersand, pipe, redirects, parentheses, asterisk, question mark, hash, exclamation, percent, newline, backslash-n, non-ASCII). For `input text` add cases for its own `%s` handling (a literal `%s`, a space sent as `%s`, a `%` followed by other letters). For `am start -d` use URL-shaped values (`?a=1&b=2`, `;`, `#frag`). For `pm grant` put the character in the permission argument. Use only harmless payloads for characters that execute (for example `;echo PROBE`), never anything that changes the device.
- Leave adb-shell-quoting-probe.json byte-identical; the three probes are new files.
- For each of the four commands' mid-boot capture, add one discoveries.md line (under 240 characters, fixture stem in square brackets) saying whether it shows the exit-20 `cmd: Can't find service: <word>` shape Adb already recognises or a different one.
- Write three evidence verdict lines in decisions.md (each under 240 characters): 'ui_type: deferred because …', 'open_url: deferred because …', 'set_permission: deferred because …' — or 'supported now' where the evidence is complete — and one line naming ui_press_key as the only Tool this horizon builds. A Tool found 'supported now' here is still not built in this horizon; it is listed for horizon 11.
- Resolve or narrow IN PLACE (never delete) the open blocker lines in blockers.md about which characters survive `adb shell` for `input text`, `am start -d` and `pm grant` (the horizon 1, 3, 7 and 9 lines): each gets a pointer to the probe file in square brackets, or is reworded to exactly what is still unprobed; each line stays under 240 characters.
- If a success capture cannot be obtained with preinstalled apps (no reachable text field, no browser, no app with a grantable permission), do not build a new test app: record the gap in the verdict line as the missing evidence and write 'needs a test-apk variant' in discoveries.md.
- Leave the emulator booted and unlocked at the end. Run `npm run check` (fixtures and docs only; must stay green).

**Files / areas**

- src/infrastructure/android/__fixtures__/input-text.{success,rejected,mid-boot,device-not-running}.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/input-text.timing.txt
- src/infrastructure/android/__fixtures__/am-start-view.{success,no-handler,mid-boot,device-not-running}.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/am-start-view.timing.txt
- src/infrastructure/android/__fixtures__/pm-grant.{success,unknown-package,unknown-permission,not-declared,mid-boot,device-not-running}.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/pm-grant.timing.txt
- src/infrastructure/android/__fixtures__/pm-revoke.{success,unknown-package,mid-boot,device-not-running}.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/pm-revoke.timing.txt
- src/infrastructure/android/__fixtures__/input-text-quoting-probe.json
- src/infrastructure/android/__fixtures__/am-start-view-quoting-probe.json
- src/infrastructure/android/__fixtures__/pm-grant-quoting-probe.json
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/blockers.md

**Inputs**

- EXTERNAL: a real Android emulator — AVD Medium_Phone_API_36.1 (API 36.1) with adb on this machine, with its preinstalled system apps (Settings, a browser, an app declaring a runtime permission)
- src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json (case list and JSON schema to copy)
- The open shell-character blocker lines in docs/roadmaps/emulator-mcp/blockers.md
- tools/test-apk (com.example.testapp, used only for the pm grant 'not declared' capture)

**How to verify**

- **Each command has its outcome scenarios captured, or the gap is written down** — Triples exist for input-text.{success,rejected,device-not-running}, am-start-view.{success,no-handler,device-not-running}, pm-grant.{success,unknown-package,unknown-permission,not-declared,device-not-running} and pm-revoke.{success,unknown-package,device-not-running}; any missing one is named in discoveries.md with 'needs a test-apk variant' or the reason.
- **The three character probes match the existing schema and classify each case from its own output** — `jq -e '.command and .apiLevel and .capturedAt and (.cases|length>=23) and all(.cases[]; has("case") and has("character") and has("argv") and has("stdout") and has("stderr") and has("exitCode") and has("result") and has("note"))'` succeeds on input-text-, am-start-view- and pm-grant-quoting-probe.json.
- **Verdict lines and blocker updates say exactly what the fixtures support** — decisions.md has one line each starting `ui_type:`, `open_url:` and `set_permission:` followed by 'supported now' or 'deferred because', and one line naming ui_press_key as the only Tool built in this horizon.
- **Nothing was built from these recordings and the emulator was left as found** — `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --name-only refs/baselines/horizon-10 "$(git write-tree)" -- src tools; rm -f "$GIT_INDEX_FILE" )` shows no file under tools/ and no .ts file other than those added by the three build phases.

**Done when** — The committed Capture set for the three deferred commands under src/infrastructure/android/__fixtures__/ — outcome triples and timing files for the stems input-text, am-start-view, pm-grant and pm-revoke together with their three *-quoting-probe.json character probes — from which the three verdict lines in decisions.md are written. Every check under *How to verify* passes its bar.

**Depends on** — Record key event behaviour on a real emulator

**Guards**

- g3: only .txt and .json fixture files are added under src/infrastructure/android/__fixtures__/; no .ts file is added or edited, so no import boundary is touched.

**Rollback** — Delete the input-text.*, am-start-view.*, pm-grant.*, pm-revoke.* fixtures and the three *-quoting-probe.json files, and restore the edited memory lines from refs/baselines/horizon-10. On the device, re-run `pm grant` or `pm revoke` to put the probed app's permission back if the capture left it changed.

<details><summary>Reference — full rubric</summary>

**Each command has its outcome scenarios captured, or the gap is written down** (`outcome-captures-or-recorded-gap`, minScore 8)

For input-text, am-start-view, pm-grant and pm-revoke every listed scenario must exist as a raw stdout/stderr/exitcode triple with a timing row holding the exact command line, or be honestly recorded as not obtained; a success capture counts only if the effect was confirmed on the device. Scale: 8 = all scenarios present or recorded as gaps, with timing rows complete; 10 = additionally each success row is accompanied by a note of the independent check used (uiautomator dump, dumpsys package) and its result.

Pass criteria:
- Triples exist for input-text.{success,rejected,device-not-running}, am-start-view.{success,no-handler,device-not-running}, pm-grant.{success,unknown-package,unknown-permission,not-declared,device-not-running} and pm-revoke.{success,unknown-package,device-not-running}; any missing one is named in discoveries.md with 'needs a test-apk variant' or the reason.
- For each of the four stems, mid-boot is either a triple or the timing row `mid-boot<TAB>not hit in 5 cold-boot attempts`, never both.
- Each <stem>.timing.txt has the header `scenario<TAB>wall_clock_s<TAB>command` and one row per captured scenario whose command field is the full `adb -s emulator-5554 shell ...` line including the exact text, URL, package and permission sent.
- Every exitcode file holds one integer only, and discoveries.md states whether am-start-view.no-handler exited 0 while printing an error, in agreement with that fixture.

Failure examples:
- input-text.success was saved with exit 0 while no text field had focus, so it records a command that typed nothing as a success.
- The am-start-view timing row shows the URL without the quotes used on the host, so re-running it gives a different result than the fixture.
- pm-grant.success was taken on a permission that was already granted, so the capture shows a no-op.

**The three character probes match the existing schema and classify each case from its own output** (`quoting-probe-complete-and-classified`, minScore 8)

Each of the three new probe files must follow the existing adb-shell-quoting-probe.json schema, cover its 23 cases plus the command-specific ones, and label each case 'survives', 'mangled' or 'executes' in a way its recorded stdout, stderr and exit code support. Scale: 8 = schema, case list and classifications all correct; 10 = additionally every 'mangled' note states what the device actually received and every 'executes' case shows the harmless marker in its recorded output.

Pass criteria:
- `jq -e '.command and .apiLevel and .capturedAt and (.cases|length>=23) and all(.cases[]; has("case") and has("character") and has("argv") and has("stdout") and has("stderr") and has("exitCode") and has("result") and has("note"))'` succeeds on input-text-, am-start-view- and pm-grant-quoting-probe.json.
- Every `result` is one of survives, mangled, executes; every case listed in adb-shell-quoting-probe.json's `case` values also appears in each new file.
- input-text's probe has cases for a literal `%s`, a space sent as `%s`, and `%` followed by other letters; am-start-view's has `?a=1&b=2`, `;` and `#frag` in a URL; pm-grant's cases put the character in the permission argument.
- Cases marked 'executes' use a harmless payload such as `;echo PROBE` and their stdout shows the marker; `git diff refs/baselines/horizon-10 -- src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json` is empty.

Failure examples:
- A case is marked 'survives' because the exit code was 0, without checking on the device that the character arrived unchanged.
- The classifications were copied from the horizon-3 probe instead of observed for this command, so `input text`'s own `%s` handling is missing.
- The `argv` field shows the intended argument, not the array actually passed to adb, hiding a layer of host-shell quoting.

**Verdict lines and blocker updates say exactly what the fixtures support** (`group-verdicts-follow-evidence`, minScore 8)

Each of the three Tools gets one verdict line whose claim can be checked against the fixtures, and the open shell-character blocker lines are resolved or narrowed in place with pointers. Scale: 8 = three verdicts, the build-scope line, four mid-boot lines and the blocker updates are all present, short and consistent with the files; 10 = additionally each 'deferred because' names the concrete missing piece (a specific scenario, character class or mechanism) that horizon 11 can act on.

Pass criteria:
- decisions.md has one line each starting `ui_type:`, `open_url:` and `set_permission:` followed by 'supported now' or 'deferred because', and one line naming ui_press_key as the only Tool built in this horizon.
- A 'supported now' verdict appears only where that command's success, rejection and device-not-running triples and its probe file all exist; a missing success capture is named in that Tool's verdict line.
- discoveries.md has one mid-boot line per stem (input-text, am-start-view, pm-grant, pm-revoke) with the fixture stem in square brackets, saying 'exit 20 shape', a described different shape, or the fallback sentence.
- The horizon 1, 3, 7 and 9 shell-character lines are still present in blockers.md, each now with a probe file name in square brackets or reworded to what is still unprobed; every line added or changed in this phase is 240 characters or shorter.

Failure examples:
- set_permission is marked 'supported now' although pm-grant.success could not be captured on any preinstalled app.
- A blocker line is deleted as 'done' instead of being resolved in place with a pointer.
- 'open_url: deferred because more investigation is needed' names no missing evidence or mechanism.

**Nothing was built from these recordings and the emulator was left as found** (`capture-only-and-device-restored`, minScore 7)

This phase adds fixtures and memory lines only: no code, no new test app, no Tool; and the probed app's permission state and the emulator are returned to their starting condition. Scale: 8 = no source or test-apk change and the permission restore is recorded; 10 = additionally the record shows the permission state before the first grant/revoke and after the last one, read with `dumpsys package`.

Pass criteria:
- `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --name-only refs/baselines/horizon-10 "$(git write-tree)" -- src tools; rm -f "$GIT_INDEX_FILE" )` shows no file under tools/ and no .ts file other than those added by the three build phases.
- No file named after ui_type, open_url or set_permission (use case, adapter, parser or Tool definition) exists under src.
- The pm-grant and pm-revoke timing files or a discoveries.md line name the app and permission used and state that it was put back to its original granted or revoked state.
- All new files under __fixtures__ from this phase end in .txt or .json.

Failure examples:
- A URL or permission value object was added 'while the evidence is fresh', starting a Tool this horizon does not build.
- The system app used for the grant capture was left with the permission revoked, changing how the emulator behaves for the next horizon's captures.
- A new test-apk variant with a text field was created instead of recording 'needs a test-apk variant'.

**Healer hint:** Most likely failure is a probe case labelled from its exit code alone; re-run the doubtful cases, read back what the device actually received, and correct `result` and `note` so they agree with the recorded stdout and stderr.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Horizon 9 landed (and is committed) | All horizon-9 artifacts exist and are tracked: src/domain/app/app-uninstaller.ts, src/application/uninstall-app.ts (+test), src/infrastructure/android/adb-uninstall-parser.ts (+test), android-app-uninstaller.ts (+test), Adb.uninstall in adb.ts, app_uninstall as the sixth entry of appTools(), and a ten-name pinned list in tool-definitions.test.ts (test title 'lists the ten Tools in the order agents see them'). docs/smoke/horizon-09-app-uninstall-smoke.md (239 lines) ends with 'All 16 calls (S0–S15) matched their predictions; no mismatch.' state.md records 'horizon 9 \| completed \| 5 phases; 0 amendments, 0 overrides'. `npm run check` was not run during discovery. | docs/smoke/horizon-09-app-uninstall-smoke.md | No 'finish horizon 9 first' phase is needed. The two 'did horizon 9 land / any mismatch' unknowns can be resolved in place by the first phase. The first phase should still run `npm run check` once to confirm a green starting point. |
| git state and baseline ref | HEAD is 4049225, titled 'Horizon 8 — …', but that commit also contains all the horizon-9 work. `git status --short` shows only roadmap memory files modified (blockers.md, discoveries.md), a moved horizon-09 last_good.json, and untracked docs/roadmaps/.tmp/. No src file is dirty. refs/baselines/horizon-09 exists (9740af6, not an ancestor of HEAD). No refs/baselines/horizon-10 exists. Horizon 9's roadmap created its ref with `export GIT_INDEX_FILE="$(mktemp -u)" && git read-tree HEAD && git add -A && git update-ref refs/baselines/horizon-09 …` and compared with `git diff refs/baselines/horizon-09 "$(git write-tree)"` under the same temp index. | docs/roadmaps/emulator-mcp/horizons/horizon-09-android-app-uninstall-tool-roadmap.md | The very first step of phase 1 must create refs/baselines/horizon-10 with the same temp-index recipe (horizon-09 roadmap.md lines 59 and 143). Do not rely on commit titles, and do not plan stash/reset/clean. All 'existing Tool unchanged' checks diff against refs/baselines/horizon-10, not HEAD. |
| Closest existing Tool: app_terminate (file list and shapes) | Files: src/domain/app/app-terminator.ts (`interface AppTerminator { terminate(device: BootedDevice, app: AppId): Promise<void> }`), src/application/terminate-app.ts (+ .test.ts), src/infrastructure/android/android-app-terminator.ts (+ .test.ts), entry in src/interface/mcp/app-tools.ts, wiring in src/interface/main.ts. Use case: `class TerminateApp { constructor(private readonly catalogs: readonly DeviceCatalog[], private readonly terminator: AppTerminator); async execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: { id: string } }> }` — body is `lookUpBootedDevice(this.catalogs, input.device)` FIRST, then `AppId.parse(input.appId)`, then the port call, then return the DTO. Adapter: `constructor(private readonly adb: Adb)`; `const output = await this.adb.shell(device.address, ['am','force-stop',app]); if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell am force-stop', output);` — no parser, no not-booted branch (Adb.shell covers it). | src/application/terminate-app.ts | ui_press_key copies this exactly: port `press(device: BootedDevice, key: Key): Promise<void>`, use case `PressKey` with `execute(input: { device: string; key: string })` doing Device lookup before `Key.parse`, adapter `this.adb.shell(device.address, ['input','keyevent', <code>])` with exit-code-only interpretation unless captures show otherwise. The success DTO (e.g. `{ key: <name> }`) is a plan decision; no precedent exists besides `{ device }` and `{ app: {...} }`. |
| Test structure to copy | Adapter tests (android-app-terminator.test.ts) build `new Adb(new FakeCommandRunner(), { adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 })`, load fixtures with `readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')` into `{ exitCode, stdout, stderr }`, script with `runner.respondWith(ADB, ARGV, output)`, and assert `runner.calls` toEqual `[{ command, args, timeoutMs }]`. Cases: success, mid-boot -> DEVICE_NOT_BOOTED 'Device emulator-5554 has not finished booting' / hint 'call device_boot and wait for it to return', device-not-running -> 'Device emulator-5554 is not running', uncaptured non-zero -> COMMAND_FAILED, zero exit with unexpected stdout, COMMAND_TIMEOUT passed through unchanged. Use-case tests (terminate-app.test.ts) use a hand-written fake port and an inline DeviceCatalog; they pin: found by Name and by Address, shutdown -> DEVICE_NOT_BOOTED hint 'call device_boot first', DEVICE_NOT_BOOTED wins over an invalid second argument, INVALID_ARGUMENT on booted device, DEVICE_NOT_FOUND, DomainError passthrough, unexpected error passthrough. | src/infrastructure/android/android-app-terminator.test.ts | Plan the same test matrix for PressKey / the Android key adapter, plus an `it.each` over all eight Keys pinning the exact argv. FakeCommandRunner rejects any unscripted argv, so argv pinning is automatic. Fixture names for keyevent must follow the `<stem>.<case>.{stdout,stderr,exitcode}.txt` triple so the same loader works. |
| Adb public surface | `class Adb { constructor(runner: CommandRunner, config: AdbConfig{adbPath, commandTimeoutMs}) }`. Methods: listEmulators(); `shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>`; install(serial, file, timeoutMs); uninstall(serial, app); console(serial, args); `commandFailed(what: string, output): DomainError` -> COMMAND_FAILED with message `${what} exited with code ${exitCode}: ${stderr.trim()}` (stderr only). shell() runs argv `['-s', serial, 'shell', ...args]` — args are separate argv entries with no joining or quoting; adb joins them with spaces and the device shell re-parses. shell() has NO per-call timeout; it always uses config.commandTimeoutMs (30_000 in main.ts). It raises DEVICE_NOT_BOOTED itself for stderr `adb: device '<serial>' not found` ('Device X is not running') and for exit 20 + empty stdout + stderr matching /^cmd: Can't find service: \S+$/ ('Device X has not finished booting'), both with hint 'call device_boot and wait for it to return'. | src/infrastructure/android/adb.ts | `input keyevent <code>` goes through shell() unchanged with args ['input','keyevent','4']. A key-press timeout other than 30 s would require changing Adb (shared code) — keep the 30 s default unless the x3 rule exceeds it, and treat a longer timeout as a replan trigger. If mid-boot `input` output is not the exit-20 shape, the new rule goes in the new adapter (as monkey's exit 137 does in android-app-launcher.ts), not in Adb. |
| Domain layout and value-object style | src/domain has only app/, device/, shared/ — no ui, input or key directory. Value objects are branded strings with a same-named const holding `parse`: `export type AppId = string & { readonly [appIdBrand]: true }; export const AppId = { parse(raw: string): AppId {…} }`, throwing `new DomainError('INVALID_ARGUMENT', `Invalid app id: ${JSON.stringify(raw.slice(0, 80))}`, '<hint describing accepted form>')`. ErrorCode is exactly: 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND' \| 'DEVICE_NOT_BOOTED' \| 'APP_NOT_INSTALLED' \| 'APP_INSTALL_FAILED'. Ports sit beside their value objects (app-terminator.ts next to app-id.ts). | src/domain/app/app-id.ts | The plan must name a NEW domain directory (e.g. src/domain/input/ with key.ts, key.test.ts, key-presser.ts). Key follows the branded-type + `Key.parse(raw)` pattern, echoes the bad value truncated with JSON.stringify, and lists the eight names in the hint. The name->keycode map (4, 3, 66, 67, 187, 26, 24, 25) is Android-specific and belongs in the Android adapter, not the domain Key. No new ErrorCode is needed for ui_press_key by default. |
| Device lookup API | src/application/device-lookup.ts exports two functions: `lookUpDevice(catalogs, rawDevice): Promise<Device>` (INVALID_ARGUMENT; DEVICE_NOT_FOUND 'No device named or addressed <id>', hint 'Call device_list to see available devices.') and `lookUpBootedDevice(catalogs, rawDevice): Promise<BootedDevice>` (adds DEVICE_NOT_BOOTED 'Device <nameOrAddress> is not running', hint 'call device_boot first' when state !== 'booted'). BootedDevice = RunningDevice & { state: 'booted' } with `address: DeviceId`. | src/application/device-lookup.ts | PressKey calls `lookUpBootedDevice` unchanged. Two different DEVICE_NOT_BOOTED hints exist (use-case 'call device_boot first' vs Adb 'call device_boot and wait for it to return'); smoke predictions must use the right one per step. |
| Tool definition and wiring conventions | `defineTool({ name, description, inputShape, run(input, context) => Promise<object> }): ToolDefinition` in src/interface/mcp/tool-definition.ts. Tools are grouped one file per group: device-tools.ts exports `deviceTools(useCases)`, app-tools.ts exports `appTools(useCases)`, each with an interface of `Pick<UseCase, 'execute'>` members and description constants. `createServer(definitions)` (server.ts) wraps each with runTool. main.ts builds one Adb, one adapter per port, and passes `createServer([...deviceTools({...}), ...appTools({...})])`. There is no tool-definitions.ts; only tool-definitions.test.ts, whose `realDefinitions()` assembles the list with vi.fn fakes and pins names, required arguments and description key phrases via it.each. | src/interface/mcp/app-tools.ts | ui_press_key gets a NEW group file (src/interface/mcp/ui-tools.ts exporting `uiTools(useCases)`), so app-tools.ts and device-tools.ts stay byte-identical. Shared files that must change: main.ts (import, adapter, `...uiTools({ pressKey })` appended last) and tool-definitions.test.ts (add fake + spread, rename test to 'eleven Tools', add 'ui_press_key' as eleventh name, required args ['device','key'], a key-phrase row, a 'hands ui_press_key its device and key' test). server.ts and server.test.ts need no change. |
| Fixture naming, timing files, probe shape, capture method | src/infrastructure/android/__fixtures__/ holds 119 files. Convention: three plain-text files per scenario `<command-stem>.<scenario>.stdout.txt`, `.stderr.txt`, `.exitcode.txt` (e.g. pm-clear.success.*, am-force-stop.mid-boot.*, pm-path.device-not-running.*). There are NO argv files — the exact command line is recorded only in `<stem>.timing.txt`, a TSV with header `scenario\twall_clock_s\tcommand`. Mid-boot captures for shell commands show stderr `cmd: Can't find service: package\|activity`, exit 20. adb-shell-quoting-probe.json is the only JSON fixture: { command, apiLevel: '36.1', capturedAt, cases: [{ case, character, argv, stdout, stderr, exitCode, result: 'survives'\|'mangled'\|'executes', note }] }, 23 cases (space, quotes, backslash, dollar forms, backtick, semicolon, ampersand, pipe, redirects, parentheses, asterisk, question-mark, hash, exclamation, percent, newline, backslash-n, non-ascii). No capture script exists in the repo; captures were taken by hand. | src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json | Phase 1 names its outputs in this convention: input-keyevent.{success,unknown-key,mid-boot,device-not-running}.{stdout,stderr,exitcode}.txt + input-keyevent.timing.txt, likewise input-text.*, am-start-view.*, pm-grant.* / pm-revoke.*. Argv lives in the timing TSV's command column. Character probes for input text / am start -d / pm grant are NEW JSON files in the same case schema, leaving adb-shell-quoting-probe.json intact. Device-not-running captures use emulator-5554 after `emu kill`. A committed capture script is out of scope. |
| Spec for ui_press_key / ui_type / open_url / set_permission | docs/emulator_mcp.md `ui_press_key` (line 1082): input `{ device_id, key }`; supported keys back, home, enter, delete, app_switch, power, volume_up, volume_down; Android mapping { back: 4, home: 3, enter: 66, delete: 67, app_switch: 187, power: 26, volume_up: 24, volume_down: 25 }; command `adb -s emulator-5554 shell input keyevent 4`. No result shape given. ui_type (line 987): `{ device_id, text }` plus optional selector, `input text`, spaces as `%s`. open_url (line 1191): `am start -a android.intent.action.VIEW -d "https://example.com"`. set_permission (line 1211): `pm grant\|revoke com.example.app android.permission.CAMERA`. Section 25 codes include TEXT_INPUT_FAILED, UNSUPPORTED_ON_ANDROID and others; none is key- or permission-specific. | docs/emulator_mcp.md | The eight names and numeric codes are fixed by the spec and pinned in tests verbatim; the adapter sends the integer as a string argv entry. The success DTO is a plan decision. ui_press_key adds no ErrorCode. The argument is `device`, not the spec's `device_id` (project convention). |
| GLOSSARY.md | Terms present: Device, Name, Address, Running, Booted, Device lookup, Tool, Tool Result, Emulator Process, Ownership, Adb, Clear App Data, Uninstall App, App Package File. Each is a three-line entry: `**Term**:` / one-sentence definition / `_Avoid_: …`. There is no Key, Press Key, text, URL, permission or Capture term. Booted is defined as 'A Running Device that is ready to take app commands.' | GLOSSARY.md | The phase that introduces the Key value object adds **Key** and **Press Key** in the three-line form. 'Capture' is not in the glossary — decide whether phase 1 adds it. Do not silently rewrite Booted's wording. |
| Smoke record format and how the server is driven | docs/smoke/ holds exactly one file, horizon-09-app-uninstall-smoke.md: H1; header lines Date, AVD Name (Medium_Phone_API_36.1), Address (emulator-5554), APK, App; a paragraph saying every call was made over MCP stdio against dist/interface/main.js with an ad hoc client kept outside the repo; then one `## S<n> — <tool> <json args>` section per step with 'Predicted:' and 'Observed:' fenced blocks holding the exact JSON Tool Result; S0 is the build step, S1 is tools/list; a closing '## Not reproducible in the smoke' section and a one-line mismatch verdict. No smoke script or MCP client is committed. | docs/smoke/horizon-09-app-uninstall-smoke.md | The horizon-10 record is docs/smoke/horizon-10-ui-press-key-smoke.md in the same S-step form, plus a per-step 'device-side observation' block (e.g. focused window before/after) with the exact adb command used — the plan must define that block. The smoke needs `npm run build` first and an ad hoc stdio client outside the repo. |
| tools/test-apk | Package com.example.testapp (variant com.example.testapp.nolauncher via `build.sh --no-launcher`). MainActivity is a plain Activity showing one TextView. The manifest has only the MAIN/LAUNCHER intent filter, no uses-permission, no VIEW/URL filter, no text field; not debuggable. Output is git-ignored under tools/test-apk/build/. | tools/test-apk/AndroidManifest.xml | The test app serves key-press smoke only as a foreground target (launch it, press back/home, observe focus change). enter and delete have no observable effect in it — record 'not observable' or use a system app's text field. Success captures for `input text`, `am start -d` and `pm grant` must use system apps; `pm grant` on com.example.testapp can only produce the 'not declared' failure. A new test-apk variant stays out of scope unless system apps prove unworkable. |
| Architecture backlog | docs/architecture-backlog.md contains exactly one entry: 'Boot port and Ownership (agreed 2026-10-02)', due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. next-horizon-brief.md carries an 'Agreed work not yet delivered (read before planning)' section referencing it. | docs/architecture-backlog.md | This horizon does not touch device lifecycle, so the entry is carried forward unscheduled; the 'Agreed work not yet delivered' section is copied verbatim into the horizon-11 brief. |
| FakeCommandRunner and server tests | FakeCommandRunner (src/infrastructure/command/fake-command-runner.ts): respondWith, respondWithSequence, failNotFound, failTimeout, public `calls` ({command, args, timeoutMs}); matching by exact JSON of [command, args]; an unscripted call rejects. CommandOutput is `{ exitCode, stdout, stderr }` (text only). server.test.ts uses ad hoc definitions and does not enumerate real Tools; tool-definitions.test.ts is the only place the real Tool list is pinned. `npm run check` = `tsc --noEmit && eslint . && vitest run`. No CLAUDE.md, no CI, no hooks. | src/infrastructure/command/fake-command-runner.ts | No test infrastructure needs to be built. server.test.ts stays untouched. Each build phase's gate is `npm run check` run by hand; require pasting its tail into the phase evidence. |
| guard g1: domain purity for Key and the port | eslint.config.js forbids src/domain/**/*.ts from importing application, infrastructure or interface and child_process/fs/fs/promises. Existing domain ports import only from `../device/device.js` and sibling domain files. | eslint.config.js | Key and the key-press port must import only domain modules (`../device/device.js`, `../shared/errors.js`). The Android keycode numbers stay in the adapter. A domain test must not read fixtures via node:fs. |
| guard g2: use case may not import the adapter or read fixtures | src/application/**/*.ts (tests included) may not import infrastructure or interface, nor fs/child_process. Existing use-case tests use hand-written fake ports and never touch FakeCommandRunner or fixtures. | eslint.config.js | press-key.test.ts must use an inline fake port and inline DeviceCatalog, like terminate-app.test.ts. Fixture-replay tests belong only in the src/infrastructure/android adapter test. |
| guard g3 / g4: adapter and Tool file boundaries | src/infrastructure may not import src/interface (g3); console.* other than console.error is an error everywhere and type-aware typescript-eslint rules apply to all .ts including tests (g4). No guard is missing from the inventory; `eslint .` ignores only dist and node_modules, so tools/ is linted too. | eslint.config.js | The list of accepted key names for the Tool description comes from the domain (or is restated in the interface file), never imported by the adapter from ui-tools.ts. Any helper script added under tools/ would have to pass lint — another reason not to add one. No debug console.log in new code. |
| Open shell-quoting blockers to resolve in place | blockers.md still carries open lines this horizon's captures address: horizon 1 'Which exact characters survive, get mangled or execute when passed through `adb shell`…', horizon 3 'Device shell re-parses one `adb shell` argument […]; still open: `input text`, `am start -d`, `pm grant` shapes unprobed', horizon 3 'How do `input text` (with its own `%s` handling), `am start … -d <url>` and `pm grant\|revoke` treat an argument…', and the horizon 7 and 9 restatements. Blockers are resolved in place, never deleted; memory lines are capped at 240 characters. | docs/roadmaps/emulator-mcp/blockers.md | Phase 1 lists these blocker lines to resolve or narrow, with a fixture pointer in square brackets, each under 240 characters. The baseline ref must be taken before phase 1 edits them. |

## Repo guards this plan works under

| Enforces | Fires | Defined in | Phases and how they comply |
|---|---|---|---|
| g1: Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor from child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Key and Press Key use case: key.ts and key.test.ts import only `../shared/errors.js` (and vitest in the test); no import from src/application, src/infrastructure or src/interface, no fs or child_process, and the test reads no fixture file.; Add the Key and Press Key use case: key-presser.ts imports only `../device/device.js` and `./key.js` (type-only imports); nothing from outer layers, no fs or child_process. |
| g2: Files under src/application may not import from src/infrastructure or src/interface, nor from child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Key and Press Key use case: press-key.ts and press-key.test.ts import only from src/domain and `./device-lookup.js`; the test uses an inline fake port and inline DeviceCatalog, with no FakeCommandRunner, no fixture reading, no fs. |
| g3: Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Record key event behaviour on a real emulator: only plain-text fixture files are added under src/infrastructure/android/__fixtures__/; no .ts file is added or edited there, so no import from src/interface can appear.; Add the Android key press adapter: android-key-presser.ts and its test import only from src/domain, `./adb.js`, `../command/fake-command-runner.js`, node:fs (test only) and vitest; nothing from src/interface — the key name list comes from the domain, not from the Tool file.; Record text, URL and permission command behaviour: only .txt and .json fixture files are added under src/infrastructure/android/__fixtures__/; no .ts file is added or edited, so no import boundary is touched. |
| g4: console.* calls are an error everywhere except console.error (stdout carries the MCP protocol); type-aware typescript-eslint recommended rules apply to every .ts file. | on lint (npm run lint, part of npm run check) | eslint.config.js | repo-wide; applies to every phase, checked by `npm run check` |

## Out of Scope

- ui_type — its text contains spaces, quotes and shell metacharacters that the horizon-3 probe showed are mangled or executed, so it needs an escape-or-reject decision made from this horizon's probe, and a text field to prove it; only its captures are taken now.
- open_url — a URL legitimately contains & ? ; = # which execute or split on the device shell, so it needs a URL value object and quoting rule decided from evidence; captures only, Tool deferred.
- set_permission — deferred by default (built only as the optional second Tool if evidence and the phase ceiling allow); its success path needs an app that declares a runtime permission, which the test app does not.
- The optional selector on ui_type (focus a field first) — depends on ui_dump, the UI tree and selector types, which belong to a different Tool group.
- Building an escaping or quoting mechanism for agent text sent to `adb shell` — binding horizon-3 rule: built only after a capture shows it is needed, and only by the Tool that needs it.
- A new test-apk variant (text field, URL intent filter, declared runtime permission) as a deliverable — only considered if the capture phase cannot proceed with system apps; otherwise recorded as a need for the horizon that builds ui_type / open_url / set_permission.
- Any change to the ten existing Tools' code, messages or hints (shared not-installed message, shared not-ready hint, extracting Adb's exit-20 check, stdout in Adb.commandFailed) — no ride-alongs were accepted; binding horizon-9 decision stands.
- 'Boot port and Ownership' refactoring — agreed but due only when a horizon touches device lifecycle or before the first iOS Booter; this group touches neither.
- iOS in any form (simctl openurl, simctl privacy, UNSUPPORTED_ON_IOS_SIMCTL for ui_type / ui_press_key) — no iOS driver exists yet and ports are created only by the phase that consumes them.
- Other Tool groups: screen_screenshot / recording, ui_tap / ui_swipe / ui_dump / ui_wait_for / ui_assert, log_read / log_clear — not chosen by the user; their captures (uiautomator dump, input tap, logcat, binary stdout) are not taken here.
- Keys beyond the spec's eight normalized names, raw numeric key codes, long-press or key combinations — the spec fixes the set; a wider set is unvalidated agent input reaching the shell.
- Resolving the still-open install, uninstall-refusal and monkey-exit-137 questions — they stay open with their reasons; nothing in this group produces evidence for them.
- The artifacts directory, binary stdout in the Command Runner, and configuration beyond main.ts literals — only needed by screenshots and logs.
- The section-29 Android login smoke flow and the `--check` self-diagnostic — whole-project success items that need Tools this horizon does not build.
- CI, git hooks or a committed smoke script — the repo has none and adding them is tooling work nobody asked for in this horizon.
- ui_type Tool (text value object, use case, adapter over `input text`, Tool definition) — fails YAGNI 'needed now with evidence': agent text contains spaces, quotes and shell metacharacters the horizon-3 probe showed are mangled or executed; an escape-or-reject rule must be decided from this horizon's input-text probe and needs a text field to prove. Only its Captures are taken now; horizon 11 candidate.
- open_url Tool (URL value object, use case, adapter over `am start -a android.intent.action.VIEW -d`, Tool definition) — deferred: URLs legitimately contain & ? ; = # which execute or split on the device shell, and `am start` may exit 0 on failure (parser likely). Needs a quoting rule decided from the am-start-view probe; Captures only this horizon.
- set_permission Tool (permission-name value object, use case, adapter over `pm grant|revoke`, Tool definition) — deferred even if its verdict is 'supported now': building it would need four more phases, past the 7-phase ceiling, and its success path needs an app that declares a runtime permission, which the test app does not. Listed first for horizon 11.
- Escaping / quoting mechanism for agent text sent through `adb shell` — fails the binding rule 'built only after a Capture shows it is needed, and only by the Tool that needs it'; ui_press_key sends only server-chosen integers, so no consumer exists in this horizon.
- New tools/test-apk variant (text field, VIEW/URL intent filter, declared runtime permission) — not asked for; considered only if system apps prove unworkable for the deferred Tools' success Captures, in which case the gap is recorded as a need for the horizon that builds those Tools.
- Optional `selector` argument on ui_type and the spec's `device_id` argument name — depends on ui_dump / UI tree / selector types from another Tool group; the project's `{ device, ... }` argument convention is a binding decision.
- Keys beyond the eight spec names, raw numeric key codes, long press, key combinations — not asked for and would let unvalidated agent input reach the device shell.
- A per-call timeout on Adb.shell, a new mid-boot rule inside adb.ts, stdout in Adb.commandFailed, a shared not-ready hint helper, extraction of Adb's exit-20 check — all change shared code that the ten existing Tools run through; binding decision 'no existing Tool's code changes'. If a Capture makes one of them necessary it is a stop-and-replan trigger, not a phase here.
- A new ErrorCode (e.g. the spec's TEXT_INPUT_FAILED or a key-specific code) — no Capture is expected to show a distinct failure that ui_press_key is first to emit; the five existing codes cover every outcome.
- A separate parser file for `input keyevent` output — speculative: expected output is silent with exit 0; a single private function inside the adapter is allowed only if a Capture shows text that must be interpreted, anything larger is a replan.
- Committed capture script, committed smoke script / MCP stdio client, CI or git hooks — tooling nobody asked for; captures and smoke are taken by hand as in earlier horizons, and anything under tools/ would also have to pass lint.
- iOS in any form (simctl openurl, simctl privacy, UNSUPPORTED_ON_IOS_SIMCTL for ui_press_key / ui_type) — no iOS driver exists and ports are created only by the phase that consumes them.
- 'Boot port and Ownership' refactoring (docs/architecture-backlog.md) — due only when a horizon touches device lifecycle or before the first iOS Booter; this horizon touches neither, so it is carried forward verbatim in the horizon-11 brief's 'Agreed work not yet delivered' section.
- Other Tool groups (screen_screenshot / recording, ui_tap / ui_swipe / ui_dump / ui_wait_for / ui_assert, log_read / log_clear) and their Captures — not chosen by the user for this horizon.
- Writing next-horizon-brief.md for horizon 11, state.md updates and the horizon close — bookkeeping done at horizon close, never a phase.
- A standalone smoke phase separate from the Tool-definition phase — considered and folded into the Tool phase: the smoke record is that phase's single deliverable (it can only exist once the Tool is registered), which keeps the horizon at five phases, matching how horizon 9 delivered app_uninstall.

## Required Materials

| Name | Kind | Why needed | How to get it |
|---|---|---|---|
| Real Android emulator (AVD Medium_Phone_API_36.1, API 36.1) with adb on this machine | tool | The two recording phases and the ui_press_key smoke run execute commands against a real device; automated gates do not need it. | Already installed on the developer machine and used by horizons 1–9; must be bootable, cold-bootable and killable by the person running the phase, with its preinstalled system apps and the test app from tools/test-apk. |

## Success Criteria

- All of the following are observable. (1) Captures: committed fixtures under src/infrastructure/android/__fixtures__/ hold the exact argv, stdout, stderr and exit code, taken on the real emulator, for each of the four commands in four situations — success, a failure the command itself rejects (unknown key code or name, URL nothing handles, unknown package / unknown or not-declared permission), mid-boot (adb state `device`, sys.boot_completed empty, or the recorded 'not hit in 5 cold-boot attempts' fallback), and Device not running (emulator-5554 after `emu kill`) — plus a character probe that extends adb-shell-quoting-probe.json's cases to `input text` (including its own `%s` handling), `am start -d` and `pm grant`, and a timing file per command. Each capture states whether mid-boot shows Adb's existing strict exit-20 shape or a different one. (2) A recorded evidence verdict: for each of the four Tools one line in decisions.md says 'supported now' or 'deferred because <missing evidence or missing mechanism>', and names which Tool(s) this horizon builds; the horizon-1/3/7/9 `adb shell` character blocker lines are resolved in place with a pointer to the fixtures, or narrowed to what is still unprobed. (3) For the one built Tool, ui_press_key: a domain value object that validates the agent's input before any command is built (for ui_press_key a Key accepting exactly the spec's eight names back, home, enter, delete, app_switch, power, volume_up, volume_down, anything else -> INVALID_ARGUMENT with a hint listing them), a capability port in src/domain created by the phase that consumes it, a use case in src/application that runs Device lookup requiring a Booted Device before validating the other argument, an Android adapter that sends the command through the existing Adb (a parser only if the captures show output that must be interpreted), and a ToolDefinition made with defineTool and registered in main.ts; input is `{ device, key }` with z.string() fields and success returns a small object through the normal Tool Result. (4) Every outcome maps to an ErrorCode: unknown Device -> DEVICE_NOT_FOUND, shut-down / offline / mid-boot Device -> DEVICE_NOT_BOOTED, bad argument -> INVALID_ARGUMENT, timeout -> COMMAND_TIMEOUT, anything else -> COMMAND_FAILED; a new ErrorCode is added only if a capture shows a distinct failure the new Tool is first to emit. (5) Unit tests, with the Fake Command Runner under the real Adb and replaying the committed fixtures, pin the exact argv for every accepted value, every rejection, and each failure mapping; the pinned Tool-name list in tool-definitions.test.ts grows from ten to eleven. (6) `npm run check` (tsc --noEmit + eslint including the import-boundary rule + vitest) is green with no emulator running. (7) No file of the ten existing Tools changes, checked against a baseline snapshot ref refs/baselines/horizon-10 taken before the first edit; the only shared files edited are those a new Tool must touch (errors.ts only if a new code is justified, the interface tool-definition file(s) and their pinned-list test, main.ts wiring, GLOSSARY.md for the new terms); adb.ts is not edited — a Capture that would need it is a stop-and-replan. (8) docs/smoke/horizon-10-*.md records, in full, a real-emulator run over MCP stdio with prediction and observed result per step: every accepted value at least once with an effect observed independently on the device where one is observable (e.g. focused window before/after home and back) and 'not observable' written honestly where it is not, plus invalid argument, unknown Device, shut-down Device and, if reachable, mid-boot; every prediction mismatch is recorded as a finding; discoveries.md gets only short pointer lines (under 240 characters). (9) The timeout for each built Tool is derived by the slowest-observed x3 rounded-up-to-5-s rule and recorded, keeping the 30 s Adb default if the rule gives 30 s or less.
- Record key event behaviour on a real emulator: The committed `input-keyevent` Capture set under src/infrastructure/android/__fixtures__/ (success, unknown-code, unknown-name, mid-boot or its recorded 'not hit in 5 cold-boot attempts' fallback, device-not-running, each as stdout/stderr/exitcode files, plus input-keyevent.timing.txt with one row per run).
- Add the Key and Press Key use case: src/application/press-key.ts exporting the PressKey use case, built on the Key value object (src/domain/input/key.ts) and the KeyPresser port (src/domain/input/key-presser.ts) it consumes, proven by src/domain/input/key.test.ts and src/application/press-key.test.ts passing under `npm run check`.
- Add the Android key press adapter: src/infrastructure/android/android-key-presser.ts exporting AndroidKeyPresser, proven by src/infrastructure/android/android-key-presser.test.ts replaying the input-keyevent Captures under `npm run check`.
- Add the ui_press_key Tool with smoke run: docs/smoke/horizon-10-ui-press-key-smoke.md — the full record of a real-emulator run over MCP stdio in which tools/list shows ui_press_key as the eleventh Tool and every one of the eight Keys plus the invalid-key, unknown-Device and shut-down-Device cases has a prediction, an observed Tool Result and a device-side observation (or an honest 'not observable').
- Record text, URL and permission command behaviour: The committed Capture set for the three deferred commands under src/infrastructure/android/__fixtures__/ — outcome triples and timing files for the stems input-text, am-start-view, pm-grant and pm-revoke together with their three *-quoting-probe.json character probes — from which the three verdict lines in decisions.md are written.

## Alignment Preview

Three concerns were raised before the plan preview:

- (phase-count) The plan has six phases, although the task analysis itself expected about four for one Tool; the eight-name key list, the Press Key step and the Android adapter are three separate phases for what is a near copy of the existing app_terminate Tool. *Cheapest fix:* Merge the Key value object and the Press Key use case into one phase (or fold the adapter in too), bringing the horizon to four or five phases.
- (acceptance-conflict) You asked for the first one or two tools, but the plan builds only ui_press_key and states that a second Tool (set_permission) will not be built this horizon even if the recordings show it is fully supported, mainly because the phase budget is already used up. *Cheapest fix:* Either confirm that exactly one Tool is what you want, or merge the three build phases so that set_permission can be built as a second Tool if its evidence comes back complete.
- (acceptance-conflict) You asked for one recording phase, but there are two, and the second is a large hand-run job (four commands in up to six situations each, plus three character probes of 23 or more cases each) that nothing built this horizon uses, yet it is scheduled before the ui_press_key build and could delay or crowd it out. *Cheapest fix:* Move the text/URL/permission recording phase to the end of the horizon so the Tool ships first, or cut it down to the outcome recordings and leave the three character probes to the horizon that builds those Tools.

The user redirected once (1 of 2 rounds): the Key value object and the Press Key use case were merged into one phase, and the text/URL/permission recording phase was moved to the end so the Tool ships first. Exactly one Tool is built. The redirect was applied as a direct merge and reorder of the existing phases, not a full re-decomposition.

## Quality Gate

Full path, one gate iteration. Blockers: 0 raised, 0 discarded, 0 downgraded, 0 confirmed; no verification call. Two major issues were healed by direct field edits (no healer call):

- **testable-rubrics (6/7):** the adapter phase required a mid-boot replay expecting DEVICE_NOT_BOOTED whenever mid-boot files exist, contradicting its own rule for a silent exit-0 mid-boot. Healed: the criterion and the test-plan bullet now branch on what the recording shows. The baseline-ref check no longer depends on the planning scratch directory.
- **success-coverage (6/7):** the success definition predated the preview redirect. Healed: it no longer requires the next-horizon brief as a phase output, no longer allows a second Tool, and treats any `adb.ts` edit as a stop-and-replan.
- Also fixed on the critic's unverified warning: `Key` is a plain union of the eight literal names (not branded), so `Record<Key, string>` in the adapter type-checks without a cast.

Accepted debt (minor, not healed):

- **phase-blast-radius (7)** — All phases are small or medium with at most 4 inputs; press-key-use-case names three source artifacts in expectedResult but that merge is a recorded user decision and the port is the use case's contract. capture-text-url-permission is the heaviest phase: four command stems of outcome captures plus three hand-taken probes of 23+ cases each, the sprawl analysis.risks itself warns about.
- **valid-dependencies (8)** — All dependencies are load-bearing, but capture-text-url-permission depends on capture-key-events only for refs/baselines/horizon-10 and the capture conventions, and neither appears in its inputs. Because it depends only on phase 0, nothing but the order field keeps it after the Tool phase the user asked to ship first.
- **ddd-boundaries (8)** — Every phase sits in Device Automation with a declared layer, the KeyPresser port lands with its first consumer and the adapter in a later outer phase, Android key codes stay out of the domain, and names use Key, Press Key, Booted, Device lookup and Capture. The only wrinkle is press-key-use-case labelled 'application' while creating two domain files, which is the user's merge and is covered by its g1 notes.
- **yagni-scope (8)** — Each phase traces to the objective (key Tool end to end, plus recordings for the three deferred commands), no speculative abstraction is built, and deferred is non-empty with reasons. deferred lists the same items twice in different wording, and deferred[2] still says set_permission may be built as an optional second Tool, which contradicts the one-Tool decision and deferred[17].
- **resources-gathered (7)** — The emulator material is consumed by three phases and duplicates no discovery finding. The smoke run also needs an ad hoc MCP stdio client that is kept outside the repo, which phases[3].changes relies on but requiredMaterials does not list.
- **respects-repo-guards (8)** — Phases touching src/domain, src/application and src/infrastructure carry g1, g2 and g3 notes consistent with their changes, fixture reads stay in the infrastructure test, and no phase bypasses lint or edits eslint.config.js. ui-press-key-tool has no guardNotes at all although g4 (no console.* except console.error, type-aware rules on every .ts file) applies to its three interface files and to the new test files in phases 1 and 2.

Final verdict: passed after healing; the healed roadmap was not re-scored (by design).

## Cost

Budget stated: 8–10 Agent calls plus at most 2 patch calls. Made: 7 (analysis, discovery, decomposition, preview concerns, rubrics, next-horizon brief, critic). No patch, verification or healer call.

## Full analysis

**Domain shape:** business — Fixed by vision.md and the binding horizon-1 and horizon-6 decisions: one bounded context, Device Automation, whose nouns (Device, app, Key, permission, Tool) a QA engineer would name, even though this horizon's first phase is capture work.

| Term | Meaning |
|---|---|
| Tool | One operation this server offers to an agent; this horizon adds ui_press_key (and possibly one more) to the existing ten. |
| Tool Result | The answer a Tool gives an agent: the data asked for, or an error with a code, a message and an optional hint. |
| Booted | A Running Device that is ready to take app and input commands; the new Tools require it and otherwise return DEVICE_NOT_BOOTED. |
| Device lookup | Finding the one Device an agent referred to by Name or Address, here always requiring it to be Booted, before any other argument is validated. |
| Adb | The single point of contact with the Android Debug Bridge, which sends the new shell commands and already knows when a Device is not ready. |
| Key | A validated hardware or navigation key an agent may press, one of the spec's eight names (back, home, enter, delete, app_switch, power, volume_up, volume_down); new term to add to GLOSSARY.md. |
| Press Key | Sending one Key to a Booted Device; the use case behind the ui_press_key Tool; new term to add to GLOSSARY.md. |
| Capture | A committed fixture holding the exact argv, stdout, stderr and exit code of a command run on the real emulator, which is the only evidence a parser, mapping or escaping rule may be built on. |

**Assumptions**

- Horizon 9 landed as recorded: state.md shows it completed, docs/smoke/horizon-09-app-uninstall-smoke.md exists, and app-uninstaller.ts / uninstall-app.ts / adb-uninstall-parser.ts / android-app-uninstaller.ts and Adb.uninstall are present in src; so nothing from horizon 9 has to be finished first (the two horizon-9 'did it land' blocker lines can be resolved in place).
- Default first Tool is ui_press_key, because its agent input is a closed set of eight names mapped to integer key codes by the server, so no agent-supplied text ever reaches the device shell and no escaping rule has to be designed; the choice is confirmed, not made, by the capture phase.
- Default expectation is ONE Tool built this horizon (capture phase + roughly three build phases = 4 phases). A second Tool is built only if the capture evidence fully supports it AND it fits inside the 7-phase ceiling; the default second candidate is set_permission (both arguments are strict whitelists: the existing App Identifier plus a permission name of the form dot-separated identifier segments), ahead of open_url and ui_type, whose inputs contain characters the horizon-3 probe showed execute or get mangled (& ; ? $ space quotes).
- Orchestrator assumption, recorded as given: no ride-along refactorings were requested, so 'existing Tools' code is not changed' and 'keep per-adapter literals' stand — no shared not-ready hint helper, no extraction of Adb's exit-20 check, no stdout in Adb.commandFailed.
- The chosen group does not touch device lifecycle, so 'Boot port and Ownership' (docs/architecture-backlog.md) is carried forward again unscheduled and the 'Agreed work not yet delivered' section is copied verbatim into the next brief.
- The new Tools follow the project's existing argument convention `{ device, ... }` with z.string() fields (horizon 2 and 4 decisions), not the spec's `device_id`; the spec fixes the command line and the eight key names, the decisions fix the argument naming.
- All four commands run through the existing Adb.shell unchanged; Adb.shell already raises DEVICE_NOT_BOOTED for `adb: device '<serial>' not found` and for the strict exit-20 `cmd: Can't find service: <word>` shape. Whether `input`, `am` and `pm grant` actually show that shape mid-boot is unknown until captured.
- The capture and smoke runs use the same API 36.1 AVD and the existing 8 KB test app (tools/test-apk) plus preinstalled system apps; capture conventions from horizon 8 apply (shell-command not-running captures on emulator-5554 after `emu kill`; mid-boot fallback after 5 cold-boot attempts).
- Capture and smoke phases need a human-available real emulator and adb on this machine; automated gates do not.
- Vision success items for the whole project (iOS, the section-29 login flow, UNSUPPORTED_ON_IOS_SIMCTL) are not this horizon's bar; horizon 10 is measured only by the slice above.
- New glossary terms for this group (at least Key and Press Key) are added to GLOSSARY.md by the phase that introduces them, since none exist yet for text input, key, URL or permission.

**Risks**

- Shell-injection invariant: the horizon-3 probe showed $ ` ; & | < > newline and a bare * EXECUTE on the device shell. If the captures tempt a 'just escape it' rule for ui_type or open_url and the rule is wrong, agent text runs as a device shell command. Mitigation: build only Tools whose input is a strict positive whitelist this horizon; an escaping rule is a decision for a later horizon made from the probe fixture.
- `input keyevent` may be silent and exit 0 for everything (including an unknown code) and may be accepted mid-boot without doing anything, so success may not be distinguishable from a no-op; the Tool would then report ok:true on a press that had no effect. This must be captured and stated in the Tool description rather than papered over.
- Mid-boot may not show Adb's strict exit-20 shape for `input` (the service word or the whole shape may differ, or the command may hang), which would need a new rule; adding it inside Adb touches shared code that existing Tools run through, in tension with 'existing Tools' code is not changed'. Default: put any new rule in the new adapter, as monkey's exit 137 was.
- Smoke evidence for key presses is weakly observable: home/back/app_switch can be seen through the focused window, power through the display state, volume through an audio dump, but enter and delete need a focused text field the test app does not have. Risk of an over-claimed smoke record (horizon 8's grade failure was smoke-evidence honesty).
- Pressing power turns the emulator display off and may lock the device, and home/app_switch change the foreground; a smoke step can leave the emulator in a state that breaks the next step or later captures unless the order and a wake step are planned.
- The test app has one TextView activity, no text field, no URL intent filter, no declared runtime permission and is not debuggable. Success captures for `input text`, `am start -d` and `pm grant` therefore need a system app or a new test-apk variant; if neither is workable in the capture phase, those three Tools' evidence stays partial and only ui_press_key can be built.
- Capture-phase sprawl: four commands x four situations x a character probe is large for one phase; if it overruns, the horizon becomes capture-only. Mitigation: character probes only for the three commands that take agent text; `input keyevent` needs only outcome captures.
- `am start` is known to print warnings/errors yet exit 0 in some failure cases, and `pm grant` failures arrive as Java exception text; if a second Tool is attempted, a parser may be needed and its failure shapes may be only partly captured, repeating the open-install-rejection pattern.
- Spec vs binding decisions: the spec's ui_type has an optional selector and uses `device_id`; a reader may expect both. Decisions (horizon 2/4 argument convention; no ui_dump/selector types exist) win, so the spec is deliberately not followed on these points.
- The working tree already has uncommitted and untracked roadmap files (blockers.md, discoveries.md, docs/roadmaps/.tmp/, a moved last_good.json); any 'unchanged file' check against HEAD, or any stash/reset/clean step, would give false results or destroy work. Use the baseline snapshot ref only.
- No CI and no git hooks: `npm run check` is the only automated gate and is run by hand, so a phase can be marked done on a stale run.
- The 240-character line cap in project memory truncates long discoveries/decisions lines; capture verdicts written as long lines lose their reasons, so full evidence must live in fixtures and the docs/smoke file.
