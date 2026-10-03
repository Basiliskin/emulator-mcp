# Horizon 13 — Android screen capture groundwork for the screenshot Tool

## Executive Summary

### 🎯 What are we trying to achieve?

Build the first half of the Android `screen_screenshot` Tool: record what the real emulator returns for a screen capture, let the server run a command and get its output back as untouched bytes, and add the code that asks a Booted Device (a running emulator that is ready for commands) for its screen and returns it only when it really is a PNG image. Done means all five phases pass their checks, `npm run check` is green with no emulator running, and the thirteen existing Tools are unchanged. Saving the image to a file and exposing the Tool to agents is the next horizon.

### 🧠 Why does this change need to happen?

The server cannot take a screenshot today for two concrete reasons. Its Command Runner (the one place that starts external programs) turns every program's output into text, which corrupts a PNG. And nobody has recorded how `adb exec-out screencap -p` behaves when it fails, while the project's rule is that no code may interpret a command before its real output is committed as evidence. This horizon removes both obstacles without touching the code paths the existing Tools use.

### At a glance

- **Phases:** 5 (3 more held for horizon 14: file name rule, file store, Tool + smoke run)
- **Complexity:** Medium — two shared infrastructure classes gain a method, strictly by addition
- **Main risk:** a change to the shared Command Runner or Adb that alters behaviour for the thirteen existing Tools; every phase therefore proves "additions only" against a frozen git baseline
- **Quality target:** `npm run check` green with no emulator; bytes round-trip byte for byte through a real child process; never a success result for non-PNG output
- **Testing focus:** evidence honesty (what was and was not observed), additions-only diffs, rules traceable to committed Captures, exact command lines, errors that carry no raw bytes

## Implementation plan

### Order of work

```
Phase 1 — Capture real screencap output from the emulator
        ↓  (the baseline and Captures must exist before any code is added)
Phase 2 — Add raw bytes output to the Command Runner
        ↓  (the Adb method calls the new bytes method and reads the Captures)
Phase 3 — Add an exec out method to Adb
        ↓  (its checks compare against the baseline the Capture phase froze)
Phase 4 — Add the Take Screenshot use case
        ↓  (the capturer implements the port from Phase 4 and calls the Adb method from Phase 3)
Phase 5 — Add the Android screen capturer
```

```mermaid
graph TD
  capture_screencap_output["Capture real screencap output from the emulator (capture-screencap-output)"]
  add_command_runner_bytes["Add raw bytes output to the Command Runner (add-command-runner-bytes)"]
  add_adb_exec_out["Add an exec out method to Adb (add-adb-exec-out)"]
  add_take_screenshot_use_case["Add the Take Screenshot use case (add-take-screenshot-use-case)"]
  add_android_screen_capturer["Add the Android screen capturer (add-android-screen-capturer)"]
  capture_screencap_output --> add_command_runner_bytes
  capture_screencap_output --> add_adb_exec_out
  add_command_runner_bytes --> add_adb_exec_out
  capture_screencap_output --> add_take_screenshot_use_case
  add_adb_exec_out --> add_android_screen_capturer
  add_take_screenshot_use_case --> add_android_screen_capturer
```

### Phase 1 — Capture real screencap output from the emulator

Technical ID: `capture-screencap-output` · Device Automation · cross-cutting layer · small blast radius (how much of the system the change can affect)

**Goal** — Record, from the real API 36.1 Android emulator, exactly what `adb -s <serial> exec-out screencap -p` returns (exit code, stderr, facts about the binary stdout) for a Booted Device, a Device that is not running and, best effort, a Device in the middle of booting, plus how long it takes. These committed evidence files are called Captures. Also freeze a git baseline reference so later phases can prove they only added code.

**Why** — No one has ever recorded how `exec-out screencap` fails, and it may differ from `adb shell` (errors may land on stdout, exit code may be 0 with an empty body). Project rules forbid writing any code that interprets a command before its real output is committed, so every later Screenshot phase reads these files instead of guessing.

**Changes**

- Before any edit: confirm horizon 12 is closed (`git for-each-ref refs/baselines` shows horizon-09..12 and no horizon-13; `git status -- src tools` is clean). Create refs/baselines/horizon-13 with the same recipe as horizon 12: `git add -N .`, build a tree in a temporary index (GIT_INDEX_FILE) covering only `src` and `tools`, `git commit-tree`, `git update-ref refs/baselines/horizon-13 <commit>`. Do NOT use stash, reset or clean.
- Record the emulator's start state (AVD Name, Address emulator-5554, booted or not, `adb shell wm size`) so it can be restored.
- Run the command with a throwaway host script kept OUTSIDE the repo (Node `spawnSync('adb', [...])` with no encoding, so stdout is a Buffer). Do not commit the script.
- Success case (Booted Device emulator-5554, launcher or any app on screen): write `screencap.success.summary.json` with capturedAt, apiLevel, avd, address, argv array, exitCode, stderr (string), stdoutByteLength, stdoutSha256, stdoutFirst32BytesHex (PNG signature 89 50 4E 47 0D 0A 1A 0A followed by the IHDR header chunk), ihdrWidth, ihdrHeight and the `wm size` value. Confirmed by the user at the plan preview: NO PNG file is committed (it would be the repo's first binary, several hundred KB, and may show personal data); the JSON summary with hash is the evidence.
- Device-not-running case: run against unconnected `emulator-5556` (no emulator needs killing). Write `screencap.device-not-running.summary.json` with the same fields plus stdoutBase64 when stdout is under 1 KB (failure text may arrive on stdout).
- Mid-boot case, best effort: cold-boot the emulator and run the command in a loop during boot, at most 5 cold-boot attempts. If a failing shape is hit, write `screencap.mid-boot.summary.json`; if not, write the same file with `"observed": false` and the attempts made, and record 'mid-boot unproven' — do not invent a shape.
- Timing: run the success command 5 times and write `screencap.timing.txt` in the existing tab-separated format (header `scenario\twall_clock_s\tcommand`). Apply the standing rule (slowest run x3, rounded up to the next 5 s) and write the resulting number into the file's last line as a comment.
- Steps, not separate work: add a blockers.md resolution line for the screenshot part of the timeout question (does the 30 s Adb default fit, by the rule above); add discoveries.md pointers to the new fixture files and state plainly which cases were and were not observed.
- Check: `git add -N . && git diff --stat refs/baselines/horizon-13 -- src tools` lists only the new `screencap.*` fixture files; `npm run check` is green with no emulator needed.

**Files / areas**

- `src/infrastructure/android/__fixtures__/screencap.success.summary.json`
- `src/infrastructure/android/__fixtures__/screencap.device-not-running.summary.json`
- `src/infrastructure/android/__fixtures__/screencap.mid-boot.summary.json`
- `src/infrastructure/android/__fixtures__/screencap.timing.txt`
- `docs/roadmaps/emulator-mcp/blockers.md`
- `docs/roadmaps/emulator-mcp/discoveries.md`

**How to verify**

- **Only evidence files were added, after the baseline was frozen** — `git add -N . && git diff --stat refs/baselines/horizon-13 -- src tools` lists only files named `src/infrastructure/android/__fixtures__/screencap.*` with extension .json or .txt; no .ts file appears
- **The success Capture's numbers agree with each other** — `screencap.success.summary.json` has capturedAt, apiLevel, avd, address, argv, exitCode, stderr, stdoutByteLength, stdoutSha256, stdoutFirst32BytesHex, ihdrWidth, ihdrHeight and the `wm size` value
- **Failure Captures show what was really seen, including 'not seen'** — `screencap.device-not-running.summary.json` targets `emulator-5556`, has exitCode, stderr and stdoutByteLength, and includes stdoutBase64 whenever stdoutByteLength is under 1024 (including when it is 0)
- **Timing file and the timeout decision follow the standing rule** — `screencap.timing.txt` first line is `scenario<TAB>wall_clock_s<TAB>command` and it has 5 data rows for the success command
- **Emulator end state is proven by readings** — discoveries.md or a summary file records end-of-phase readings: output of `adb devices` (emulator-5554 listed as `device` if it was booted at the start), `adb -s emulator-5554 shell getprop sys.boot_completed` and `adb shell wm size`

**Done when** — A committed set of `screencap.*` Capture files under src/infrastructure/android/__fixtures__/ (success, device-not-running, mid-boot observed-or-not, timing) with refs/baselines/horizon-13 created before them. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: only .json and .txt evidence files are added under src/infrastructure; no .ts file is created or edited, so no import can break the rule.

**Rollback** — Leave the emulator as found: if it was booted at the start, it is booted on emulator-5554 at the end with the same `wm size`; any emulator started only for the mid-boot attempts and not running at the start is shut down. Delete the throwaway script and any temporary PNG files from the host.

<details><summary>Reference — full rubric (used by verification)</summary>

**Only evidence files were added, after the baseline was frozen** (`evidence-files-only`, minScore 8)

This cross-cutting phase adds evidence, not code: against refs/baselines/horizon-13 the only changes under src and tools are new screencap.* fixture files, and the baseline itself does not already contain them. 8 = diff is exactly the four fixture files and the baseline predates them; 10 = additionally the roadmap notes state how the baseline was built (temp index, no stash/reset/clean) so a reviewer can re-derive it.

Pass criteria:

- `git add -N . && git diff --stat refs/baselines/horizon-13 -- src tools` lists only files named `src/infrastructure/android/__fixtures__/screencap.*` with extension .json or .txt; no .ts file appears
- `git ls-tree -r --name-only refs/baselines/horizon-13 | grep screencap` prints nothing, and every path it lists starts with `src/` or `tools/`
- `git status --porcelain` shows no .png file and no capture script (.js, .mjs, .sh, .ts) anywhere in the repo

Failure examples:

- The baseline ref was created after the fixtures were written, so the fixtures sit inside the baseline tree and the diff is empty
- The throwaway capture script or a leftover screen.png is left in tools/ or the repo root 'for next time'
- A test helper or a .ts fixture loader was added alongside the JSON files

**The success Capture's numbers agree with each other** (`success-summary-self-consistent`, minScore 7)

The success summary must be internally provable from its own fields, since no PNG is committed. 8 = all listed fields present and the hex, IHDR and `wm size` values agree; 10 = the file also records which screen content was showing and the exact adb version, so the run could be repeated.

Pass criteria:

- `screencap.success.summary.json` has capturedAt, apiLevel, avd, address, argv, exitCode, stderr, stdoutByteLength, stdoutSha256, stdoutFirst32BytesHex, ihdrWidth, ihdrHeight and the `wm size` value
- argv is an array equal to `adb -s emulator-5554 exec-out screencap -p` split into words (the adb entry may be a path); exitCode is 0
- stdoutFirst32BytesHex is 64 hex digits starting `89504e470d0a1a0a`; decoding hex bytes 16-19 and 20-23 as big-endian integers gives exactly ihdrWidth and ihdrHeight
- ihdrWidth x ihdrHeight equals the recorded `wm size` value (or the file states why they differ, e.g. an override size), and stdoutSha256 is 64 hex digits

Failure examples:

- ihdrWidth/ihdrHeight were typed in from `wm size` rather than decoded, and do not match the bytes in stdoutFirst32BytesHex
- argv is stored as one joined string, or omits `-s emulator-5554`, so the exact command line is not recoverable
- The hex field holds 32 hex digits (16 bytes) instead of 32 bytes, cutting off the IHDR width and height

**Failure Captures show what was really seen, including 'not seen'** (`failure-cases-honest`, minScore 7)

Every failure case records the observed shape or says plainly it was not observed; nothing is invented. A mid-boot file with `observed: false` and the attempts listed is a full pass for this dimension. 8 = not-running case fully recorded and mid-boot honestly marked; 10 = each mid-boot attempt lists when in the boot the command ran and what it returned.

Pass criteria:

- `screencap.device-not-running.summary.json` targets `emulator-5556`, has exitCode, stderr and stdoutByteLength, and includes stdoutBase64 whenever stdoutByteLength is under 1024 (including when it is 0)
- `screencap.mid-boot.summary.json` either has `observed: true` with exitCode, stderr and stdout facts from a real run, or `observed: false` with a list of at most 5 cold-boot attempts
- discoveries.md names each of the three cases as observed or not observed, and its wording matches the `observed` value in the mid-boot file

Failure examples:

- Mid-boot was not hit, so the file was filled with the known `adb shell` exit-20 line as the 'expected' shape
- stderr was recorded but stdout was dropped as 'empty' without stdoutByteLength/stdoutBase64, so text arriving on stdout would be invisible
- discoveries.md says 'all three cases captured' while the mid-boot file says `observed: false`

**Timing file and the timeout decision follow the standing rule** (`timing-rule-applied`, minScore 7)

The timing Capture must let a reader recompute the timeout verdict. 8 = five real runs, correct arithmetic, blockers.md consistent; 10 = the runs were taken with visibly different screen content or load so the slowest value is not a best case.

Pass criteria:

- `screencap.timing.txt` first line is `scenario<TAB>wall_clock_s<TAB>command` and it has 5 data rows for the success command
- The last line is a comment stating a number equal to the largest wall_clock_s times 3, rounded up to the next multiple of 5 seconds (recompute it by hand)
- blockers.md has a resolution line for the screenshot timeout question whose yes/no on 'the 30 s Adb default fits' agrees with that number

Failure examples:

- The rule was applied to the average or the first run instead of the slowest
- Rounded to the nearest 5 s instead of up (e.g. 6.3 s recorded as 5)
- Columns are separated by spaces, breaking the format the existing timing files use

**Emulator end state is proven by readings** (`emulator-end-state-recorded`, minScore 7)

Leaving the emulator as found must be shown by readings taken at the end and a start state that is named honestly. 8 = end readings present and start state named; 10 = the readings include the command lines used so they can be re-run.

Pass criteria:

- discoveries.md or a summary file records end-of-phase readings: output of `adb devices` (emulator-5554 listed as `device` if it was booted at the start), `adb -s emulator-5554 shell getprop sys.boot_completed` and `adb shell wm size`
- The start state is named in the same place (AVD Name, booted or not, `wm size`); if any start reading was not taken before the run, it says so rather than back-filling a value
- The end `wm size` equals the value in `screencap.success.summary.json`, and no emulator other than the one named at the start is reported running

Failure examples:

- A sentence 'emulator left as found' with no readings behind it
- After the last cold-boot attempt the emulator was still booting when the phase ended, and no boot_completed reading was taken
- Start state values copied from the end readings and presented as if read before the run

Healer hint: Most likely the mid-boot or end-state evidence is claimed rather than shown — re-run the end readings (`adb devices`, boot_completed, `wm size`), paste them into discoveries.md and set the mid-boot file to `observed: false` with the attempts listed instead of a guessed shape.

</details>

### Phase 2 — Add raw bytes output to the Command Runner

Technical ID: `add-command-runner-bytes` · Device Automation · infrastructure layer · medium blast radius (how much of the system the change can affect)

**Goal** — Give the Command Runner (the only code that starts external programs: argument array, no shell, mandatory timeout) a second method that returns a program's stdout as unmodified bytes, so a PNG is not corrupted. The existing text method stays exactly as it is.

**Why** — Today the runner converts stdout to a UTF-8 string, which destroys binary data such as a PNG. Every one of the thirteen existing Tools uses the text method, so the new method is written beside it rather than by reshaping it.

**Changes**

- In command-runner.ts add `export interface CommandBytesOutput { readonly exitCode: number; readonly stdout: Uint8Array; readonly stderr: string }` and add to `interface CommandRunner` the method `runBytes(command: string, args: readonly string[], options: { readonly timeoutMs: number }): Promise<CommandBytesOutput>`. Do not touch `run`, `CommandOutput` or `CommandNotFoundError`.
- In NodeCommandRunner add `runBytes` as a full copy of the body of `run` (about 35 duplicated lines: spawn with shell:false, SIGKILL on timeout with DomainError COMMAND_TIMEOUT and the same message, ENOENT -> CommandNotFoundError), differing only in resolving `stdout: Buffer.concat(stdout)` without `.toString`. Do NOT extract a shared helper — sharing would edit the path all existing Tools use.
- In FakeCommandRunner (the scripted test double used by 16 test files) add `respondWithBytes(command, args, output: Partial<CommandBytesOutput>)` backed by a NEW private map, and `runBytes`, which records into the existing `calls` list, honours scripts made with the existing `failNotFound` / `failTimeout`, and rejects with `Unscripted command: ...` otherwise. Existing members are not edited.
- Add tests to node-command-runner.test.ts using the real `process.execPath -e` style already there: (a) a child that writes the PNG signature 89 50 4E 47 0D 0A 1A 0A plus bytes FF FE 00 80 (invalid UTF-8) comes back byte for byte equal; (b) stderr and non-zero exit code are reported; (c) timeout rejects with COMMAND_TIMEOUT; (d) unknown program rejects with CommandNotFoundError.
- Add tests to fake-command-runner.test.ts: scripted bytes are returned and the call recorded; unscripted `runBytes` rejects; failNotFound and failTimeout apply to `runBytes`.
- Additions-only check: `git add -N . && git diff refs/baselines/horizon-13 -- src/infrastructure/command` shows only added lines (no `-` lines) in all five files.
- Step: write the resolution of the open question 'Can the Command Runner return binary stdout unmodified?' in blockers.md (answer was NO at node-command-runner.ts `toString('utf8')`; now YES through `runBytes`, with the test name as evidence) and one line in decisions.md that duplication was chosen over a shared helper.
- `npm run check` is green.

**Files / areas**

- `src/infrastructure/command/command-runner.ts`
- `src/infrastructure/command/node-command-runner.ts`
- `src/infrastructure/command/node-command-runner.test.ts`
- `src/infrastructure/command/fake-command-runner.ts`
- `src/infrastructure/command/fake-command-runner.test.ts`
- `docs/roadmaps/emulator-mcp/blockers.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Bytes survive a real child process unchanged** — A test in `node-command-runner.test.ts` spawns `process.execPath -e ...` whose script writes a Buffer made from the 12 bytes 89 50 4E 47 0D 0A 1A 0A FF FE 00 80 to stdout
- **The existing text path is untouched** — `git add -N . && git diff refs/baselines/horizon-13 -- src/infrastructure/command` shows no line starting with a single `-` (the `---` file headers aside)
- **runBytes keeps every safety rule of run** — `node-command-runner.test.ts` has `runBytes` tests for: non-zero exit code with stderr text reported (stderr is a string), timeout rejecting with code COMMAND_TIMEOUT, and an unknown program rejecting with CommandNotFoundError
- **The scripted test double behaves like the real runner for bytes** — `fake-command-runner.ts` stores `respondWithBytes` scripts in a newly declared private field, not in the map the text scripts use
- **The runner interface file exposes plain bytes, and the open question is closed with proof** — `command-runner.ts` declares `CommandBytesOutput.stdout` as `Uint8Array` and contains no `Buffer` type and no `node:` import

**Done when** — `CommandRunner.runBytes` exists and a NodeCommandRunner test proves an invalid-UTF-8 byte sequence including the PNG signature round-trips unchanged through a real child process. Every check under *How to verify* passes its bar.

**Depends on** — Capture real screencap output from the emulator

**Guards**

- g3: the three edited source files import only node built-ins, each other and src/domain/shared/errors; nothing from src/interface.

<details><summary>Reference — full rubric (used by verification)</summary>

**Bytes survive a real child process unchanged** (`real-process-byte-round-trip`, minScore 8)

A NodeCommandRunner test must prove byte-for-byte equality through a real spawned process, not through the fake. 8 = signature plus FF FE 00 80 compared byte by byte from a real child; 10 = a second case sends output large enough to arrive in several chunks (e.g. over 100 KB) and it is still equal.

Pass criteria:

- A test in `node-command-runner.test.ts` spawns `process.execPath -e ...` whose script writes a Buffer made from the 12 bytes 89 50 4E 47 0D 0A 1A 0A FF FE 00 80 to stdout
- The assertion compares the full returned byte content to the expected 12 bytes (e.g. `Array.from(result.stdout)` or Buffer equality), not just the length and not after converting to a string
- In `node-command-runner.ts` the `runBytes` body resolves stdout from the collected chunks with no `.toString(` and no `setEncoding(` on stdout

Failure examples:

- The child writes the bytes with `console.log` or a string, so Node re-encodes them and the test only passes because the assertion was loosened to a length check
- The test compares `result.stdout.toString('utf8')` on both sides, which is equal even when bytes were replaced by U+FFFD
- Round-trip is proven only in fake-command-runner.test.ts, which never touches spawn

**The existing text path is untouched** (`text-path-additions-only`, minScore 8)

All thirteen Tools use `run`; this phase may only add beside it. 8 = zero removed lines in the five files and no shared helper; 10 = also no reordering or reformatting noise, so the diff reads as pure insertions in one block per file.

Pass criteria:

- `git add -N . && git diff refs/baselines/horizon-13 -- src/infrastructure/command` shows no line starting with a single `-` (the `---` file headers aside)
- In `node-command-runner.ts` the body of `run` neither calls `runBytes` nor a newly added helper, and `runBytes` does not call `run`
- `git diff --stat refs/baselines/horizon-13 -- src` lists no file outside `src/infrastructure/command` and the phase-0 fixtures (no caller was migrated)

Failure examples:

- A private `spawnAndCollect` helper was extracted and `run` now calls it — tidy, but it rewrites the path every Tool uses
- `CommandOutput` was turned into a generic `CommandOutput<T>` to avoid a second interface
- An existing test was edited to add a `runBytes` stub to an inline object typed as CommandRunner

**runBytes keeps every safety rule of run** (`safety-rules-carried-over`, minScore 7)

The bytes method must fail the same way the text method does. 8 = timeout, missing program, non-zero exit and stderr each have a real-process test; 10 = the timeout test also shows the child was killed (promise settles close to the timeout, not after the child's own sleep).

Pass criteria:

- `node-command-runner.test.ts` has `runBytes` tests for: non-zero exit code with stderr text reported (stderr is a string), timeout rejecting with code COMMAND_TIMEOUT, and an unknown program rejecting with CommandNotFoundError
- In `runBytes` the spawn options contain `shell: false` and the timeout path sends SIGKILL, same as in `run`
- The COMMAND_TIMEOUT message text produced by `runBytes` is character-for-character the one `run` produces (compare the two string templates)

Failure examples:

- `runBytes` was written with `execFile`/`maxBuffer` instead of copying the spawn body, so a large PNG fails with a buffer-exceeded error that `run` never gives
- Timeout rejects with the right code but the timer is not cleared or the child is not killed, leaving the process running
- stderr is also returned as bytes, so callers must decode it differently from `run`

**The scripted test double behaves like the real runner for bytes** (`fake-runner-does-not-lie`, minScore 7)

FakeCommandRunner is shared by 16 test files; its bytes side must be strict and separate. 8 = separate map, call recorded, existing failure scripts honoured, unscripted rejects, each with a test; 10 = a test also shows a text script made with the existing respond method does NOT answer a `runBytes` call.

Pass criteria:

- `fake-command-runner.ts` stores `respondWithBytes` scripts in a newly declared private field, not in the map the text scripts use
- `fake-command-runner.test.ts` shows: scripted bytes come back and the call appears in `calls`; an unscripted `runBytes` rejects with a message starting `Unscripted command:`; `failNotFound` and `failTimeout` scripts make `runBytes` reject
- A `runBytes` call that rejects is still recorded in `calls` if the existing text method records rejected calls (same behaviour for both)

Failure examples:

- `runBytes` falls back to the text script and encodes it to bytes 'for convenience', so an adapter test can pass while calling the wrong method
- Partial output defaults differ from the text side (e.g. exitCode defaults to undefined instead of 0)
- The fake returns the same Uint8Array object that was scripted and a later test mutates it, with no test noticing

**The runner interface file exposes plain bytes, and the open question is closed with proof** (`port-stays-platform-neutral`, minScore 7)

The interface file is the contract inner code will see: it must speak Uint8Array, not Node types, and the blocker must be closed by pointing at the test. 8 = Uint8Array in the interface, no Node import there, blocker closed naming the test; 10 = decisions.md line on duplication-over-helper also names the risk it avoids.

Pass criteria:

- `command-runner.ts` declares `CommandBytesOutput.stdout` as `Uint8Array` and contains no `Buffer` type and no `node:` import
- `child_process` is imported only in `node-command-runner.ts` (grep `child_process` under src/infrastructure/command)
- blockers.md marks 'Can the Command Runner return binary stdout unmodified?' resolved, stating the earlier NO, the new YES via `runBytes`, and the exact name of the round-trip test; decisions.md has one line that duplication was chosen over a shared helper

Failure examples:

- `stdout: Buffer` in the interface, which compiles and passes lint but pushes a Node type toward the domain ports of the later phases
- The blocker is marked resolved with 'implemented' and no test name
- package.json gained a dependency (e.g. a spawn wrapper) to implement the method

Healer hint: Most likely the additions-only diff shows removed lines because `run` was refactored to share code with `runBytes` — restore `run` from refs/baselines/horizon-13 and make `runBytes` a full duplicate body.

</details>

### Phase 3 — Add an exec out method to Adb

Technical ID: `add-adb-exec-out` · Device Automation · infrastructure layer · small blast radius (how much of the system the change can affect)

**Goal** — Give Adb (the class that wraps every `adb` command line) one new method that runs `adb -s <serial> exec-out <words>` and returns the raw bytes, applying the Device-not-running rule exactly as the committed Captures show it.

**Why** — `exec-out` is the adb mode that streams a command's output without altering it; it is what `screencap -p` needs and Adb has no method for it. Putting it in Adb keeps all adb command lines and the 'adb not installed' handling in one place.

**Changes**

- Add `async execOut(serial: DeviceId, args: readonly string[]): Promise<Uint8Array>` to Adb. `args` are words written literally by the calling adapter, never agent input. It calls `runner.runBytes(adbPath, ['-s', serial, 'exec-out', ...args], { timeoutMs: commandTimeoutMs })`.
- Add a second private method `runBytes(args)` that duplicates the existing private `run`'s mapping of CommandNotFoundError to DomainError ADB_NOT_FOUND (same message and hint). Do not edit the existing private `run`.
- Not-running rule: use the stderr/exit shape recorded in `screencap.device-not-running.summary.json`. If it is the already known line `adb: device '<serial>' not found`, call the existing private `throwIfNotRunning` (calling it is additive; do not edit it). If the Capture shows a different shape (for example the text on stdout), add a new matcher beside it, built from the Capture.
- Mid-boot rule: only if `screencap.mid-boot.summary.json` has `observed: true`, map that exact shape to DEVICE_NOT_BOOTED with the exported NOT_READY_HINT. If unobserved, add no rule. Do NOT reuse the `cmd: Can't find service` exit-20 rule — screencap is not such a call.
- Any other non-zero exit: throw DomainError COMMAND_FAILED built by a new private message builder (command words, exit code, trimmed stderr, stdout byte LENGTH only — never the bytes). Do not change `commandFailed`, which takes text output.
- Timeout: confirmed by the user at the plan preview — no timeout parameter, the 30 s Adb default is used, PROVIDED the number in `screencap.timing.txt` is 30 s or less. If it is higher, add a required `timeoutMs` third parameter exactly as `install` has, and say so in decisions.md.
- Add tests to adb.test.ts with FakeCommandRunner: exact argument array and timeout sent; bytes returned unchanged on exit 0; not-running Capture -> same error as `shell` gives; mid-boot Capture (if observed); other non-zero exit -> COMMAND_FAILED whose message has no raw bytes; missing adb -> ADB_NOT_FOUND. Build scripted outputs from the committed summary JSON files.
- Additions-only check: `git add -N . && git diff refs/baselines/horizon-13 -- src/infrastructure/android/adb.ts src/infrastructure/android/adb.test.ts` shows no removed lines. `npm run check` is green.
- Step: one decisions.md line recording the rules chosen and the Capture file each came from.

**Files / areas**

- `src/infrastructure/android/adb.ts`
- `src/infrastructure/android/adb.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Every exec-out error rule is traceable to a committed Capture** — The not-running test in `adb.test.ts` takes exitCode, stderr and stdout from `screencap.device-not-running.summary.json` (read from the file, or copied with the file name cited beside it) and expects the same error code that `Adb.shell` gives for a not-running Device
- **The command line and timeout sent are exactly as decided** — A test asserts the recorded FakeCommandRunner call equals the adb path with `['-s', <serial>, 'exec-out', ...args]` and the expected `timeoutMs`
- **Failures are classified and never dump binary output** — A test with a non-zero exit and non-empty stdout expects DomainError code COMMAND_FAILED whose message contains the exit code and the stdout byte count, and does not contain the stdout content
- **Existing Adb code and tests are unedited** — `git add -N . && git diff refs/baselines/horizon-13 -- src/infrastructure/android/adb.ts src/infrastructure/android/adb.test.ts` shows no line starting with a single `-`
- **Adb knows adb command lines, not screenshots** — `adb.ts` contains no `screencap`, no PNG signature bytes and no SCREENSHOT_FAILED (grep for `screencap`, `PNG`, `0x89`)

**Done when** — `Adb.execOut(serial, args)` returning a Uint8Array, with adb.test.ts cases driven by the committed screencap Captures passing. Every check under *How to verify* passes its bar.

**Depends on** — Capture real screencap output from the emulator, Add raw bytes output to the Command Runner

**Guards**

- g3: adb.ts keeps importing only src/domain and src/infrastructure/command; nothing from src/interface.

<details><summary>Reference — full rubric (used by verification)</summary>

**Every exec-out error rule is traceable to a committed Capture** (`rules-come-from-captures`, minScore 7)

No rule may be guessed. 8 = each rule in `execOut` has a matching Capture and the tests build their scripted output from the summary JSON; 10 = each rule has a code comment naming its Capture file, and decisions.md lists rule-to-file pairs.

Pass criteria:

- The not-running test in `adb.test.ts` takes exitCode, stderr and stdout from `screencap.device-not-running.summary.json` (read from the file, or copied with the file name cited beside it) and expects the same error code that `Adb.shell` gives for a not-running Device
- If `screencap.mid-boot.summary.json` has `observed: false`, `execOut` contains no DEVICE_NOT_BOOTED mapping and no test for one; if `observed: true`, the mapping matches that recorded shape and uses the exported NOT_READY_HINT
- decisions.md has a line listing the rules chosen for `execOut` and the Capture file each came from

Failure examples:

- The existing `cmd: Can't find service` exit-20 rule is reused for exec-out 'to be safe' although no screencap Capture shows it
- The test hand-types `adb: device 'emulator-5556' not found` with exit 1 while the Capture recorded a different exit code or the text on stdout
- A mid-boot rule is added from memory of how adb behaves, with the mid-boot file saying `observed: false`

**The command line and timeout sent are exactly as decided** (`exact-command-line-and-timeout`, minScore 7)

8 = a test pins the full argument array and timeout, and the timeout choice agrees with the timing Capture; 10 = a test also shows multi-word args are passed as separate array items in order, never joined.

Pass criteria:

- A test asserts the recorded FakeCommandRunner call equals the adb path with `['-s', <serial>, 'exec-out', ...args]` and the expected `timeoutMs`
- The first parameter of `execOut` is typed `DeviceId` (not `string`) and the return type is `Promise<Uint8Array>`
- If the comment number in `screencap.timing.txt` is 30 or less, `execOut` has no timeout parameter and uses the Adb default; if higher, it has a required `timeoutMs` third parameter and decisions.md says so
- On exit 0 a test shows the returned bytes equal the scripted bytes, including a byte sequence that is not valid UTF-8

Failure examples:

- The args are joined into one string (`'screencap -p'`) as `shell` does, which still works on a device but is not the planned array form
- An optional `timeoutMs?` parameter is added 'just in case' although the timing Capture fits the default
- The test only checks that `runBytes` was called, not what with

**Failures are classified and never dump binary output** (`failure-message-carries-no-bytes`, minScore 7)

8 = other non-zero exits give COMMAND_FAILED with words, exit code, trimmed stderr and stdout byte length only, with a test; 10 = the test uses stdout containing a recognisable marker and asserts the marker is absent from message and hint.

Pass criteria:

- A test with a non-zero exit and non-empty stdout expects DomainError code COMMAND_FAILED whose message contains the exit code and the stdout byte count, and does not contain the stdout content
- A test where the runner reports the program missing expects ADB_NOT_FOUND with the same message and hint text the existing Adb methods give (compare the string literals in `adb.ts`)
- The new message builder is a separate private member; the existing `commandFailed` is not called with decoded bytes

Failure examples:

- stdout is decoded with TextDecoder and passed to the existing `commandFailed`, putting kilobytes of mangled PNG into the Tool Result
- ADB_NOT_FOUND is thrown with a re-typed message that differs by a word from the existing one
- Not-running check runs only when exit is non-zero, although the Capture shows exit 0 with the error text on stdout

**Existing Adb code and tests are unedited** (`adb-existing-code-untouched`, minScore 8)

8 = zero removed lines in adb.ts and adb.test.ts; 10 = additions sit in one contiguous block per file with no import reshuffle.

Pass criteria:

- `git add -N . && git diff refs/baselines/horizon-13 -- src/infrastructure/android/adb.ts src/infrastructure/android/adb.test.ts` shows no line starting with a single `-`
- The existing private `run`, `throwIfNotRunning`, `commandFailed` and `AdbConfig` appear nowhere in the diff as changed lines (they may be called by new code)
- `git diff --stat refs/baselines/horizon-13 -- src/infrastructure/android` lists only adb.ts, adb.test.ts and the screencap fixtures

Failure examples:

- Private `run` was given a `bytes` flag so both paths share the ADB_NOT_FOUND mapping
- `throwIfNotRunning` was widened to accept stdout text because the Capture put the message there
- An existing import line was rewritten to add a name, showing as one removed and one added line (acceptable only if unavoidable; a new import line is the clean form)

**Adb knows adb command lines, not screenshots** (`adb-stays-a-generic-wrapper`, minScore 7)

This infrastructure class must stay a wrapper for adb modes; screenshot knowledge belongs to the capturer phase. 8 = no screenshot-specific word or check in adb.ts and bytes typed Uint8Array; 10 = the method's doc comment states that args are adapter literals, never agent input.

Pass criteria:

- `adb.ts` contains no `screencap`, no PNG signature bytes and no SCREENSHOT_FAILED (grep for `screencap`, `PNG`, `0x89`)
- The public signature of `execOut` uses `Uint8Array` and `readonly string[]`; `Buffer` does not appear in it
- `adb.ts` gained no import of `fs`, `path` or `child_process`

Failure examples:

- A convenience `screencap(serial)` method was added to Adb instead of the generic `execOut`
- PNG signature validation was put in Adb 'so every caller benefits', making exec-out unusable for non-PNG output later
- Empty stdout on exit 0 is rejected inside `execOut`, a rule no Capture supports for exec-out in general

Healer hint: Most likely a rule or test value was typed from memory instead of the Capture — rebuild each scripted output in adb.test.ts from the screencap summary JSON files, delete any rule with no Capture behind it, and cite the file in a comment.

</details>

### Phase 4 — Add the Take Screenshot use case

Technical ID: `add-take-screenshot-use-case` · Device Automation · application layer · small blast radius (how much of the system the change can affect)

**Goal** — Add Take Screenshot, the application step behind the future Tool: find the Device and require it to be a Booted Device, ask a capture port for the Screenshot's PNG bytes, hand them to a store port, and return where the Screenshot was saved. A port is a small interface the use case calls without knowing who implements it; here both are faked in tests.

**Why** — This fixes the behaviour an agent will see (which error for which situation, what the answer contains) before any adb or file code exists, and it can be fully tested without an emulator or a disk. Two separate ports are used so a later iOS capturer or another kind of saved file can reuse one without the other. It comes after the Capture phase only because that phase freezes the git baseline this phase's checks compare against; the two domain port files ride with their only consumer, as in earlier horizons.

**Changes**

- Create folder src/domain/screen/. Add `screen-capturer.ts`: `export interface ScreenCapturer { capture(device: BootedDevice): Promise<Uint8Array> }` (resolves with PNG bytes).
- Add `screenshot-store.ts`: `export interface SavedScreenshot { readonly path: string; readonly sizeBytes: number }` and `export interface ScreenshotStore { save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot> }`. The store, not the caller, chooses the file name and location; `path` is absolute.
- Add `src/application/take-screenshot.ts` mirroring type-text.ts: `class TakeScreenshot { constructor(catalogs: readonly DeviceCatalog[], capturer: ScreenCapturer, store: ScreenshotStore); execute(input: { device: string }): Promise<{ screenshot: { path: string; sizeBytes: number } }> }`. It calls the existing `lookUpBootedDevice(catalogs, input.device)` unchanged, then `capturer.capture(device)`, then `store.save(device, png)`. It returns plain data and does not catch errors.
- Result shape confirmed by the user at the plan preview: camelCase nested object `{ screenshot: { path, sizeBytes } }` (matches existing Tools; the spec's snake_case `artifacts` map is not followed). Record this in decisions.md as the precedent for later file-producing Tools.
- Add take-screenshot.test.ts with hand-written fakes for both ports: invalid identifier -> INVALID_ARGUMENT and neither port called; unknown Device -> DEVICE_NOT_FOUND; Device not booted -> DEVICE_NOT_BOOTED and capturer not called; success -> the store receives the very same bytes and Device, result equals the store's answer; capturer rejects -> the error passes through and the store is not called; store rejects -> the error passes through.
- Step: add GLOSSARY.md entries `**Screenshot**` and `**Take Screenshot**` using the wording in the task analysis.
- Only new files are added under src (GLOSSARY.md is outside src). `npm run check` is green.

**Files / areas**

- `src/domain/screen/screen-capturer.ts`
- `src/domain/screen/screenshot-store.ts`
- `src/application/take-screenshot.ts`
- `src/application/take-screenshot.test.ts`
- `GLOSSARY.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **The two ports and the use case contain no technical detail** — `src/domain/screen/screen-capturer.ts` and `screenshot-store.ts` use `Uint8Array` for bytes; the word `Buffer` and imports of `node:path` / `node:os` do not appear in them or in `take-screenshot.ts`
- **Tests prove which port is NOT called in each failure** — `take-screenshot.test.ts` has six cases: invalid identifier, unknown Device, Device not booted, success, capturer rejects, store rejects
- **Errors are the real ones and reach the caller unwrapped** — The tests drive lookup through real `DeviceCatalog` fakes and the real `lookUpBootedDevice`; that function is not mocked or stubbed
- **The returned data has exactly the agreed shape** — The success test expects the result to equal exactly `{ screenshot: { path: <store path>, sizeBytes: <store size> } }` using strict equality that rejects extra keys
- **New terms are in the glossary and nothing from horizon 14 slipped in** — GLOSSARY.md has entries `**Screenshot**` and `**Take Screenshot**` whose meaning matches the task analysis wording

**Done when** — `TakeScreenshot.execute` in src/application/take-screenshot.ts with its six-case unit test file passing against faked ports. Every check under *How to verify* passes its bar.

**Depends on** — Capture real screencap output from the emulator

**Guards**

- g1: the two port files import only src/domain/device types; bytes are typed Uint8Array (not Node Buffer) and there is no fs, child_process or path import.
- g2: take-screenshot.ts imports only src/domain and src/application/device-lookup; fakes in the test are written inline, not imported from src/infrastructure; no fs or child_process.

<details><summary>Reference — full rubric (used by verification)</summary>

**The two ports and the use case contain no technical detail** (`ports-free-of-platform-and-storage-detail`, minScore 7)

Domain ports must describe what is needed in the project's language, with nothing about Android, Node or file naming. (Imports of fs/child_process and of outer layers are already blocked by lint and are not re-checked here.) 8 = ports are two small interfaces over BootedDevice and Uint8Array, use case has no naming or path logic; 10 = each port has a one-line comment stating its promise (PNG bytes; absolute path chosen by the store).

Pass criteria:

- `src/domain/screen/screen-capturer.ts` and `screenshot-store.ts` use `Uint8Array` for bytes; the word `Buffer` and imports of `node:path` / `node:os` do not appear in them or in `take-screenshot.ts`
- Neither port file nor `take-screenshot.ts` contains `adb`, `android`, `screencap`, a file extension literal such as `.png`, or a timestamp/file-name expression
- `ScreenshotStore.save` takes only the Device and the bytes — no path, directory or file-name parameter

Failure examples:

- The use case builds a file name (`${device.name}-${Date.now()}.png`) and passes it to the store, moving the confinement decision out of the store
- `capture()` is typed to return `Buffer` because the adapter will have one
- The capturer port takes a serial string instead of a BootedDevice, tying it to Android addressing

**Tests prove which port is NOT called in each failure** (`calls-in-order-and-not-at-all`, minScore 7)

The value of this use case is its ordering guarantees. 8 = all six cases present with explicit not-called assertions; 10 = the success test also asserts capture happened before save and each port was called exactly once.

Pass criteria:

- `take-screenshot.test.ts` has six cases: invalid identifier, unknown Device, Device not booted, success, capturer rejects, store rejects
- The invalid-identifier and not-booted cases assert the capturer fake recorded zero calls; the capturer-rejects case asserts the store fake recorded zero calls
- The success case asserts the store received the same bytes object the capturer returned (identity, e.g. `toBe`) and the same Device the lookup produced

Failure examples:

- Failure cases assert only the error code; a version that captures first and looks the Device up second would still pass
- Success compares bytes with deep equality on a fresh copy, so a use case that re-wraps or slices the bytes passes
- Fakes are `vi.fn()` with no recorded-argument assertions

**Errors are the real ones and reach the caller unwrapped** (`errors-pass-through-real-lookup`, minScore 7)

8 = lookup errors come from the real unchanged `lookUpBootedDevice` and port errors are rethrown as the same object; 10 = tests assert error code and message for lookup errors, and instance identity for port errors.

Pass criteria:

- The tests drive lookup through real `DeviceCatalog` fakes and the real `lookUpBootedDevice`; that function is not mocked or stubbed
- `git add -N . && git diff refs/baselines/horizon-13 -- src/application/device-lookup.ts` is empty
- `take-screenshot.ts` contains no `try`/`catch`; the capturer-rejects and store-rejects tests expect the very error the fake threw
- Expected codes are INVALID_ARGUMENT, DEVICE_NOT_FOUND and DEVICE_NOT_BOOTED respectively

Failure examples:

- Store failures are caught and rethrown as a new DomainError 'screenshot could not be saved', inventing an error rule this horizon did not decide
- `device-lookup` is module-mocked, so the test would pass even if the wrong lookup function were called
- `lookUpDevice` (no booted requirement) is used and the not-booted case is produced by a hand-rolled check

**The returned data has exactly the agreed shape** (`result-shape-is-the-precedent`, minScore 7)

This shape becomes the precedent for later file-producing Tools. 8 = exactly `{ screenshot: { path, sizeBytes } }` taken from the store's answer, with the decision recorded; 10 = the test uses a store answer whose sizeBytes differs from the fake PNG's length, proving nothing is recomputed.

Pass criteria:

- The success test expects the result to equal exactly `{ screenshot: { path: <store path>, sizeBytes: <store size> } }` using strict equality that rejects extra keys
- `take-screenshot.ts` takes `path` and `sizeBytes` from the value `store.save` returned; `png.length` / `byteLength` is not used to build the result
- decisions.md records the camelCase nested shape as the precedent and that the spec's snake_case `artifacts` map is not followed

Failure examples:

- sizeBytes is computed from the captured bytes instead of the store's answer, which will disagree if the store ever reports the on-disk size
- The store's object is returned as-is under `screenshot`, so any extra field a later store adds leaks into the Tool Result
- Extra fields such as `device` or `durationMs` are added to be helpful

**New terms are in the glossary and nothing from horizon 14 slipped in** (`scope-held-and-terms-defined`, minScore 7)

8 = both glossary entries present with the analysis wording, and src changes are only the four new files; 10 = the glossary entry does not claim the Tool is callable yet.

Pass criteria:

- GLOSSARY.md has entries `**Screenshot**` and `**Take Screenshot**` whose meaning matches the task analysis wording
- `git add -N . && git diff --stat refs/baselines/horizon-13 -- src/domain src/application src/interface` lists only the two files under `src/domain/screen/` and `take-screenshot.ts` plus its test
- No class implementing `ScreenshotStore` exists outside the test file, and `main.ts` is unchanged

Failure examples:

- A small fs-backed store was added 'to try it end to end' — file saving was held for horizon 14
- An in-memory store was added under src/infrastructure for reuse by tests
- The glossary uses 'Snapshot' or 'Screen Capture' in one place and 'Screenshot' in another

Healer hint: Most likely the tests check error codes but not that the capturer/store were left uncalled or that the same bytes object was passed on — add recorded-call counts and `toBe` identity assertions to the hand-written fakes.

</details>

### Phase 5 — Add the Android screen capturer

Technical ID: `add-android-screen-capturer` · Device Automation · infrastructure layer · small blast radius (how much of the system the change can affect)

**Goal** — Add the Android implementation of the capture port: run `screencap -p` through `Adb.execOut` on a Booted Device and return the bytes only if they really are a PNG. Empty or non-PNG output becomes a classified error, never a silent success.

**Why** — screencap can exit 0 while returning nothing or a text error, and saving that as a `.png` would give the agent a corrupt file marked as success. A reviewer can point at this phase's tests: fed the committed real-emulator Captures, the capturer yields validated PNG bytes or a named error.

**Changes**

- Add `class AndroidScreenCapturer implements ScreenCapturer { constructor(adb: Adb) }`. `capture(device)` calls `adb.execOut(device.address, ['screencap', '-p'])` — both words are literals in this file.
- Validate the result: it must be longer than 8 bytes and start with the PNG signature 89 50 4E 47 0D 0A 1A 0A. Otherwise throw DomainError with code SCREENSHOT_FAILED, a message stating the byte length received (never the bytes), and hint 'try again' (plain retry hint, chosen by the user at the plan preview).
- Error code confirmed by the user at the plan preview: add `'SCREENSHOT_FAILED'` (listed in spec section 25) to the ErrorCode union in src/domain/shared/errors.ts as a one-line addition, because this phase is its first emitter and the defined check above is its trigger. If errors.test.ts pins the list of codes, add the new code there (addition only).
- Errors already raised by `Adb.execOut` (Device not running, mid-boot if captured, COMMAND_FAILED, ADB_NOT_FOUND, COMMAND_TIMEOUT) pass through unchanged.
- If the Adb phase had to add a `timeoutMs` parameter, add `AndroidScreenCapturerConfig { screencapTimeoutMs }` exactly like `AndroidAppInstallerConfig`; otherwise add no config.
- Add android-screen-capturer.test.ts using the real Adb over FakeCommandRunner: success — bytes built in the test from `stdoutFirst32BytesHex` of `screencap.success.summary.json` plus filler are returned unchanged and the recorded call is exactly `adb -s emulator-5554 exec-out screencap -p`; exit 0 with empty stdout -> SCREENSHOT_FAILED; exit 0 with text stdout -> SCREENSHOT_FAILED; device-not-running Capture -> the Adb error; mid-boot Capture if observed.
- State in a code comment and in decisions.md the known limit: an all-black or secure-window image is a valid PNG and cannot be detected.
- Check: `git add -N . && git diff refs/baselines/horizon-13 -- src/domain/shared` shows only added lines. `npm run check` is green.

**Files / areas**

- `src/infrastructure/android/android-screen-capturer.ts`
- `src/infrastructure/android/android-screen-capturer.test.ts`
- `src/domain/shared/errors.ts`
- `src/domain/shared/errors.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Only real PNG output is returned as success** — `android-screen-capturer.test.ts` has cases where the runner exits 0 with (a) zero bytes and (b) plain text bytes, each expecting DomainError code SCREENSHOT_FAILED
- **The SCREENSHOT_FAILED error is useful and leaks nothing** — A test asserts the SCREENSHOT_FAILED message contains the number of bytes received (e.g. `0` for the empty case)
- **Errors from Adb reach the caller with their own code** — A test scripts the runner from `screencap.device-not-running.summary.json` and expects the same error code `Adb.execOut` gives for that Capture, not SCREENSHOT_FAILED
- **Tests go through the real Adb and the committed success Capture** — The success test builds its bytes from `stdoutFirst32BytesHex` in `screencap.success.summary.json` (plus filler) rather than a hand-typed signature
- **The only inward change is one added error code, and nothing is saved or wired** — `git add -N . && git diff refs/baselines/horizon-13 -- src/domain/shared` shows no line starting with a single `-`, and the only non-test addition is the `'SCREENSHOT_FAILED'` member of ErrorCode

**Done when** — `AndroidScreenCapturer` in src/infrastructure/android/android-screen-capturer.ts whose tests, fed the committed Captures, return PNG bytes or a SCREENSHOT_FAILED error. Every check under *How to verify* passes its bar.

**Depends on** — Add an exec out method to Adb, Add the Take Screenshot use case

**Guards**

- g3: the capturer imports only src/domain and src/infrastructure/android/adb; nothing from src/interface.
- g1: the only domain edit is one added string literal in the ErrorCode union in errors.ts; no import is added.

<details><summary>Reference — full rubric (used by verification)</summary>

**Only real PNG output is returned as success** (`never-success-with-non-png`, minScore 8)

Exit 0 is not proof of a Screenshot. 8 = empty output and text output each fail with SCREENSHOT_FAILED and all 8 signature bytes are checked at offset 0; 10 = boundary tests exist for exactly-8-bytes (signature only) and for a correct first 4 bytes followed by wrong bytes, both failing.

Pass criteria:

- `android-screen-capturer.test.ts` has cases where the runner exits 0 with (a) zero bytes and (b) plain text bytes, each expecting DomainError code SCREENSHOT_FAILED
- The check in `android-screen-capturer.ts` compares all eight bytes 89 50 4E 47 0D 0A 1A 0A against positions 0-7 of the raw bytes and requires the length to be greater than 8
- The comparison is done on the bytes themselves, not on a decoded string

Failure examples:

- The length test is `>= 8`, so a bare 8-byte signature with no image data is returned as a Screenshot
- Only the first four bytes (`89 50 4E 47`) are compared
- The bytes are decoded to a string and tested with `startsWith('\x89PNG')`, which fails or passes unpredictably because 0x89 is not valid UTF-8

**The SCREENSHOT_FAILED error is useful and leaks nothing** (`failure-says-length-and-retry-only`, minScore 7)

8 = message states the byte length received, hint is the plain retry hint, no output content included; 10 = a test with text output containing a marker asserts the marker is absent from message and hint.

Pass criteria:

- A test asserts the SCREENSHOT_FAILED message contains the number of bytes received (e.g. `0` for the empty case)
- The hint is the plain 'try again' wording agreed at the plan preview; no other advice is added
- The message and hint do not include the received bytes or their text decoding

Failure examples:

- The text that came back is appended to the message 'for debugging', putting arbitrary device output into the Tool Result
- The hint says to check that the screen is on or the app is not secure — causes this check cannot detect
- Tests assert only the code, so the message could say anything

**Errors from Adb reach the caller with their own code** (`adb-errors-not-relabelled`, minScore 7)

8 = the not-running Capture produces the Adb error, not SCREENSHOT_FAILED, with a test; 10 = a second pass-through test covers COMMAND_FAILED or COMMAND_TIMEOUT.

Pass criteria:

- A test scripts the runner from `screencap.device-not-running.summary.json` and expects the same error code `Adb.execOut` gives for that Capture, not SCREENSHOT_FAILED
- `capture()` has no `try`/`catch` around the `execOut` call
- A mid-boot test exists only if `screencap.mid-boot.summary.json` has `observed: true`

Failure examples:

- A catch-all wraps every Adb failure as SCREENSHOT_FAILED with 'try again', hiding that the Device is not running
- PNG validation runs on the not-running output (text on stdout, exit 0 in the Capture) before Adb's rule can fire, so the agent is told to retry a Device that is off
- A mid-boot test is written against an invented shape

**Tests go through the real Adb and the committed success Capture** (`tests-driven-by-real-capture`, minScore 7)

8 = success bytes built from the Capture's hex field, real Adb over FakeCommandRunner, exact call pinned, bytes returned unchanged; 10 = the test also checks the IHDR width/height in the returned bytes equal the Capture's ihdrWidth/ihdrHeight.

Pass criteria:

- The success test builds its bytes from `stdoutFirst32BytesHex` in `screencap.success.summary.json` (plus filler) rather than a hand-typed signature
- The test constructs a real `Adb` over `FakeCommandRunner`; Adb itself is not mocked
- The recorded runner call is asserted to be exactly `-s emulator-5554 exec-out screencap -p` as an argument array, and the returned bytes equal the scripted bytes in full
- The suite passes under `npm run check` with no emulator running

Failure examples:

- Adb is replaced with a stub object exposing `execOut`, so a wrong argument order or missing `-s` is never seen
- The scripted output is set with the text respond method, which only works if the fake wrongly falls back to text
- Returned bytes are checked by length only

**The only inward change is one added error code, and nothing is saved or wired** (`one-line-domain-change-and-no-saving`, minScore 8)

This infrastructure adapter may touch the domain by exactly one added literal and must not reach outward. 8 = additions-only in src/domain/shared, no file writing, no wiring; 10 = the known limit (all-black or secure-window image is a valid PNG) is stated both in a code comment and in decisions.md.

Pass criteria:

- `git add -N . && git diff refs/baselines/horizon-13 -- src/domain/shared` shows no line starting with a single `-`, and the only non-test addition is the `'SCREENSHOT_FAILED'` member of ErrorCode
- `android-screen-capturer.ts` declares `implements ScreenCapturer`, takes the address from the BootedDevice, has `'screencap'` and `'-p'` as literals, and imports no `fs`, `path` or `os`
- `git diff --stat refs/baselines/horizon-13 -- src/interface` is empty (no Tool registered, `main.ts` not edited), and a config type exists only if `Adb.execOut` has a timeout parameter
- A code comment and a decisions.md line state that an all-black or secure-window image passes validation and cannot be detected

Failure examples:

- The ErrorCode union was re-sorted or reformatted while adding the code, producing removed lines in shared domain code
- The capturer also writes the PNG to a temp file to 'verify it opens'
- An `AndroidScreenCapturerConfig` with a timeout was added although `execOut` takes none

Healer hint: Most likely the PNG check is too loose at the boundary (`>= 8`, or only four bytes compared) or Adb errors are wrapped as SCREENSHOT_FAILED — tighten to all eight bytes with length > 8, remove any try/catch around `execOut`, and add the two boundary tests.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Command Runner interface | command-runner.ts exports `CommandOutput { readonly exitCode: number; readonly stdout: string; readonly stderr: string }`, `CommandNotFoundError(command)` and `interface CommandRunner { run(command: string, args: readonly string[], options: { readonly timeoutMs: number }): Promise<CommandOutput> }`. Only two implementers: NodeCommandRunner and FakeCommandRunner. No adapter test hand-rolls a CommandRunner. | src/infrastructure/command/command-runner.ts | Adding a second required method to the interface forces exactly two classes to change (Node + Fake) in the same phase or tsc fails. Plan the interface, Node and Fake edits as one phase; keep `run` and CommandOutput untouched. |
| NodeCommandRunner behaviour | spawn(command,[...args],{shell:false,stdio:['ignore','pipe','pipe']}); chunks collected as Buffer[]; on 'close' resolves `{exitCode: code ?? -1, stdout: Buffer.concat(stdout).toString('utf8'), stderr: ...toString('utf8')}`. Timeout: setTimeout -> child.kill('SIGKILL') -> reject DomainError('COMMAND_TIMEOUT', `${command} did not finish within ${timeoutMs} ms`). 'error' with code ENOENT -> CommandNotFoundError. All inside one 43-line `run`. | src/infrastructure/command/node-command-runner.ts | Binary blocker is answered NO by code (line 36). A bytes method written beside `run` duplicates about 35 lines; sharing a private helper edits the existing run path. The plan must pick one and state it; duplication keeps the baseline diff additions-only. |
| NodeCommandRunner tests | node-command-runner.test.ts spawns the real `process.execPath` with `-e` scripts (6 tests: stdout/stderr/exit, non-zero exit, verbatim metacharacter arg, COMMAND_TIMEOUT with '300' in message, no child left after timeout via a pid file in TMPDIR, CommandNotFoundError). It already writes a temp file under `process.env['TMPDIR'] ?? '/tmp'`. | src/infrastructure/command/node-command-runner.test.ts | The byte round-trip test fits this style: `node -e 'process.stdout.write(Buffer.from([0x89,0x50,...]))'` and compare bytes. Mirror the timeout and not-found tests for the bytes method; add tests only, edit none. |
| Fake Command Runner | FakeCommandRunner API: `calls: RecordedCall[]` ({command,args,timeoutMs}); `respondWith(command,args,Partial<CommandOutput>)`; `respondWithSequence(command,args,(Partial<CommandOutput>\|Error)[])` (repeats last step); `failNotFound`; `failTimeout`; `run`. Keyed by JSON.stringify([command,args]); unscripted call rejects `Unscripted command: ...`. Private `Scripted = {output: CommandOutput} \| {error}`. Used by 16 test files. | src/infrastructure/command/fake-command-runner.ts | Scripting bytes needs a new method (e.g. respondWithBytes) and a bytes-typed scripted entry; decide whether bytes calls share `calls` and whether failNotFound/failTimeout apply to both. fake-command-runner.test.ts (8 tests) gets additions only. |
| Adb public surface | `AdbConfig { adbPath; commandTimeoutMs }`. Methods: `listEmulators(): Promise<ListedEmulator[]>`, `shell(serial: DeviceId, args: readonly string[])`, `install(serial, file: AppPackageFile, timeoutMs: number)`, `uninstall(serial, app: AppId)`, `console(serial, args)`, `commandFailed(what: string, output: CommandOutput): DomainError`. Exported `NOT_READY_HINT = 'call device_boot and wait for it to return'`. There is no exec-out method. | src/infrastructure/android/adb.ts | The new method is purely additive, e.g. `execOut(serial: DeviceId, args: readonly string[], timeoutMs?)` returning a bytes output. `commandFailed` takes CommandOutput (string stdout), so a bytes output needs its own message builder or a narrowed argument. |
| Adb private run and matchers | `private async run(args, timeoutMs: number = this.config.commandTimeoutMs)` calls `runner.run(adbPath, args, {timeoutMs})` and maps CommandNotFoundError to DomainError('ADB_NOT_FOUND', `adb was not found at "..."`, 'Install Android platform-tools or set the adb path.'). `private throwIfNotRunning` matches `stderr.trim() === "adb: device '<serial>' not found"`. Exit-20 rule (`SERVICE_MISSING = /^cmd: Can't find service: \S+$/`, empty stdout) is inlined twice, in shell and uninstall. | src/infrastructure/android/adb.ts | private run returns CommandOutput and calls runner.run, so exec-out needs a second private runner path with its own ADB_NOT_FOUND mapping (duplicated). throwIfNotRunning reads only stderr, so it is reusable if the bytes output keeps stderr as string. |
| Adb per-call timeout precedent | install got its timeout as a required third parameter passed straight to private run: `this.run(['-s', serial, 'install', '-r', file], timeoutMs)`. The value lives in the adapter config (`AndroidAppInstallerConfig { installTimeoutMs }`), set in main.ts as `new AndroidAppInstaller(adb, { installTimeoutMs: 35_000 })`. Adb default is `commandTimeoutMs: 30_000`. | src/infrastructure/android/android-app-installer.ts | If the screencap timing Capture exceeds the 30 s default by the x3 rule, copy this shape exactly (adapter config field + main.ts literal). Otherwise give exec-out no timeout parameter. |
| Not-running and mid-boot evidence so far | Existing Captures are all for `adb shell`/install/uninstall: device-not-running stderr is `adb: device 'emulator-5554' not found`; mid-boot is exit 20 with stderr `cmd: Can't find service: input`. No exec-out Capture exists; the only exec-out use is recorded inside text-field-readback-control.json as a capture-time technique (`adb exec-out cat`). | src/infrastructure/android/__fixtures__/text-field-readback-control.json | exec-out failure shapes for screencap are unproven; the Adb exec-out phase must depend on the Capture phase. Do not assume the SERVICE_MISSING exit-20 rule applies to screencap (it is not a `cmd` service call). |
| Template slice: ui_type files | Horizon 12 added: src/domain/input/typed-text.ts (+test), src/domain/input/text-typer.ts (`interface TextTyper { type(device: BootedDevice, text: TypedText): Promise<void> }`), src/application/type-text.ts (+test) (`class TypeText { constructor(catalogs: readonly DeviceCatalog[], typer: TextTyper); execute(input): Promise<{text: string}> }`), src/infrastructure/android/android-text-typer.ts (+test), src/interface/mcp/text-tools.ts. | src/application/type-text.ts | Mirror it: a new domain folder (e.g. src/domain/screen/ or src/domain/artifact/) with port files, src/application/take-screenshot.ts, src/infrastructure/android/android-<capturer>.ts, src/interface/mcp/screen-tools.ts. Use cases return plain data; they do not call runTool. |
| Device lookup helper | `export async function lookUpBootedDevice(catalogs: readonly DeviceCatalog[], rawDevice: string): Promise<BootedDevice>` in src/application/device-lookup.ts. It runs DeviceId.parse (INVALID_ARGUMENT), throws DEVICE_NOT_FOUND with hint 'Call device_list to see available devices.', and DEVICE_NOT_BOOTED with hint 'call device_boot first'. `BootedDevice.name` is `DeviceId \| undefined`; `address: DeviceId` is always set. `nameOrAddress(device)` is in device-dto.ts. | src/application/device-lookup.ts | Take Screenshot reuses lookUpBootedDevice unchanged. The file name must be built from `device.address` (always defined) or nameOrAddress, never from the raw input string and never from `device.name` alone. |
| DeviceId character set | `SAFE_DEVICE_ID = /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/`. '/' and '\\' are impossible, but '.' and ':' are allowed, so the strings `.`, `..`, `...` and names with ':' all parse as valid DeviceIds. AVD Names and serials share this one type. Android serials in practice are `emulator-NNNN` (Adb.listEmulators filters on that prefix). | src/domain/device/device-id.ts | DeviceId alone does not make a safe file-name part: a leading dot gives a hidden file, ':' is awkward on macOS/Windows. The file-name value object needs its own stricter rule or mapping, and the confinement test should include `..` as device part. |
| ErrorCode union | Exact union today: 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND' \| 'DEVICE_NOT_BOOTED' \| 'APP_NOT_INSTALLED' \| 'APP_INSTALL_FAILED'. No SCREENSHOT_FAILED and no file/artifact code. Header comment: 'Each tool adds the ErrorCodes it first emits.' errors.test.ts exists beside it. toFailure maps any non-DomainError throwable to COMMAND_FAILED with its message. | src/domain/shared/errors.ts | Adding SCREENSHOT_FAILED is a one-line union addition in the phase that first throws it (check errors.test.ts for a pinned list). A raw fs error would surface as COMMAND_FAILED with the fs message (path included) unless the store wraps it in a DomainError. |
| Existing fs/os/path and clock usage | Production code uses node:fs only in src/interface/mcp/server.ts (readFileSync of package.json for the version). No os or path import anywhere in src; no artifacts directory notion. Clock: main.ts defines `const now = (): number => Date.now()` and `sleep`, injected into AndroidEmulatorBooter/Stopper config. `Timer` (setTimeout/clearTimeout) is in emulator-process-registry.ts, with `realTimer` in exit-cleanup.ts; it is not a wall clock. | src/interface/main.ts | The fs store is the first writing code and the first node:path/node:os use; it needs a new infrastructure folder (e.g. src/infrastructure/artifact/). Inject main.ts's existing `now` for the file-name timestamp so tests are deterministic; do not reuse Timer. |
| guard g1: domain layer imports | eslint.config.js forbids only these modules in src/domain: child_process, fs, fs/promises (with and without node:), plus the application/infrastructure/interface layers. node:path, node:os and the global Buffer type are not blocked by the rule. | eslint.config.js | The store port and file-name value object in src/domain must not import fs. Use Uint8Array (not Buffer) in port signatures and keep path joining in infrastructure, even though lint would not catch node:path in the domain. |
| guard g2: application layer imports | src/application may not import src/infrastructure, src/interface, child_process, fs or fs/promises. Existing use cases take only domain ports and `readonly DeviceCatalog[]` in the constructor and no clock or config. | eslint.config.js | Take Screenshot gets the capture port and the store port by constructor injection; the Artifacts Directory value and the clock belong to the infrastructure store's config, not the use case, unless the plan passes `now` as a plain function. |
| guard g3 and g4: infrastructure and console | src/infrastructure may not import src/interface; console.* other than console.error is a lint error everywhere; typescript-eslint recommendedTypeChecked applies to all .ts including tests (e.g. no-floating-promises, no-unsafe-*). | eslint.config.js | The Artifacts Directory literal is set in main.ts and passed down as config, as adbPath is. fs adapter tests must await every fs promise and type JSON/Buffer reads explicitly to pass type-checked lint. |
| Tool definition and group file shape | `defineTool<Shape>({ name, description, inputShape, run: (input, context: ToolRunContext) => Promise<object> }): ToolDefinition`. text-tools.ts exports `interface TextToolUseCases { readonly typeText: Pick<TypeText,'execute'> }` and `function textTools(useCases): ToolDefinition[]`, with the description as a module const. toMcpContent emits one `{type:'text', text: JSON.stringify(result)}` item, isError on failure. | src/interface/mcp/text-tools.ts | screen-tools.ts: `ScreenToolUseCases { takeScreenshot: Pick<TakeScreenshot,'execute'> }`, `screenTools(...)`, inputShape `{ device: z.string() }`. Inline image content is impossible without changing tool-result-mapper.ts, confirming the path-only result. |
| main.ts wiring | main.ts builds one NodeCommandRunner, one Adb (`{ adbPath: 'adb', commandTimeoutMs: 30_000 }`), one adapter per port, then `createServer([...deviceTools(..), ...appTools(..), ...uiTools(..), ...permissionTools(..), ...textTools({ typeText: new TypeText([catalog], textTyper) })])`. All settings are inline literals; no config object, env read or CLI parsing exists. | src/interface/main.ts | Expected additions only: imports, a capturer and a store instance, an Artifacts Directory literal, and `...screenTools({...})` appended after textTools. If the default uses os.tmpdir(), main.ts gains a node:os import (allowed in interface). |
| tool-definitions.test.ts pins | `realDefinitions()` builds all groups with vi.fn stubs and returns selected stubs. Pinned: the order test titled 'lists the thirteen Tools in the order agents see them' (13 names, ui_type last), a required-arguments test, an it.each of description key phrases per Tool, and one 'hands <tool> its ...' test per Tool. | src/interface/mcp/tool-definitions.test.ts | Additions: import screenTools, a takeScreenshot stub, the 14th name, a required-args line (['device']), a key-phrase row, a 'hands screen_screenshot its device' test. The order test title must be retitled to 'fourteen' — the one sanctioned non-additive line, as in horizon 12. |
| server.test.ts conventions | server.test.ts does not use real Tools: it connects an in-memory MCP Client to createServer with ad hoc defineTool definitions (`echo_tool`, `first_tool`) and has 6 tests (listing, JSON Tool Result, DomainError -> error result with code and hint, unexpected throwable -> COMMAND_FAILED without stack, SDK validation error, cancellation signal). | src/interface/mcp/server.test.ts | No per-Tool expected JSON lives here, so screen_screenshot needs no server.test.ts edit. The 'byte-identical existing Tool Results' bar is checked by the unchanged adapter/use-case tests and the baseline diff, not by this file. |
| Fixtures conventions | 226 files in src/infrastructure/android/__fixtures__/, all text. Capture triple: `<command>.<case>.stdout.txt` / `.stderr.txt` / `.exitcode.txt` (exitcode file is the bare number, e.g. `0`, `20`). Timing: `<command>.timing.txt`, tab-separated with header `scenario\twall_clock_s\tcommand`. Probes: `<name>-probe.json` / `text-field-readback-control.json` with capturedAt, apiLevel, avd, address, argv arrays. No binary file is committed anywhere in src or tools. | src/infrastructure/android/__fixtures__/input-text.timing.txt | Name the new Captures `screencap.<case>.stderr.txt`/`.exitcode.txt`, `screencap.timing.txt`, plus a JSON summary and/or `screencap.success.stdout.png`. A PNG would be the repo's first binary; the plan must say how small it is kept and how its bytes are checked. |
| Fixture loading and .gitattributes | Tests load fixtures with `readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')` and a local `capture(command, kase)` helper returning {exitCode, stdout, stderr}; the helper is redefined per test file. There is no .gitattributes; .gitignore holds only `node_modules` and `dist`. | src/infrastructure/android/android-text-typer.test.ts | A binary fixture is read without the 'utf8' argument (returns Buffer). With no .gitattributes git autodetects binary; if the plan wants a guarantee against EOL conversion it must add `*.png binary` as a new root file (outside the src/tools baseline scope). |
| tsconfig, vitest, package.json | tsconfig: target ES2023, module NodeNext, rootDir src, outDir dist, strict, noUncheckedIndexedAccess, `types: ["node"]`, include [src]. tsc copies no non-.ts files (dist has no __fixtures__). vitest include `src/**/*.test.ts`. Node >=24, ESM. Deps: @modelcontextprotocol/sdk 1.31.0, zod 4.6.5; dev: @types/node ^26, typescript ^6, vitest ^5. Scripts: check = typecheck && lint && test. | tsconfig.json | Buffer and Uint8Array types are available everywhere; no new dependency is needed (node:fs/promises, node:path, node:os, node:crypto are built in). Test files are compiled into dist by `npm run build`; fixtures are only read from src by vitest. |
| Spec: screen_screenshot | docs/emulator_mcp.md section 7 (lines 461-481) gives only commands: line 468 `adb -s emulator-5554 exec-out screencap -p > /tmp/screenshot.png`; iOS at 474/480. No input or output schema is specified for the Tool. Line 1263 maps `screen_screenshot` to `adb exec-out screencap -p`. Line 1383 (section 20 driver sketch): `screenshot(deviceId: string, outputPath: string): Promise<void>`. | docs/emulator_mcp.md | The Tool's input `{ device }` and result shape are the plan's own decisions and must be recorded in decisions.md as such; the spec's outputPath parameter is deliberately not followed (server-named file). |
| Spec: artifacts, error codes, config | Section 24 (lines 1575-1617): example root `/tmp/mobile-mcp/` with `screenshots/emulator-5554-20260101-120000.png` (line ~1584: `<device>-<YYYYMMDD>-<HHMMSS>.png`) and a snake_case `artifacts` map example at 1605-1607. Section 25 (line 1619): SCREENSHOT_FAILED at line 1629. Section 26 (line 1656): `"artifacts_dir": "/tmp/mobile-mcp"` at line 1675, `command_ms: 30000`. | docs/emulator_mcp.md | The spec file name has one-second resolution, so two screenshots in the same second collide; the plan needs a finer timestamp or a no-overwrite write (flag 'wx') plus a suffix, and a test for two calls at the same `now`. |
| GLOSSARY.md | GLOSSARY.md ('Device Automation', '## Language') defines Device, Name, Address, Running, Booted, Device lookup, Tool, Tool Result, Emulator Process, Ownership, Adb, Clear App Data, Uninstall App, App Package File, Capture, Key, Press Key, Typed Text, Type Text, Runtime Permission, Permission Name, Grant / Revoke, Set Permission. No Screenshot, Artifact or Artifacts Directory entry; 'Command Runner' is also not an entry. | GLOSSARY.md | Add Screenshot, Take Screenshot, Artifact and Artifacts Directory as `**Term**:` entries in the phase that introduces each (store phase for Artifact terms, use-case phase for Take Screenshot). |
| Smoke precedent and test-apk | horizon-12-ui-type-smoke.md: header block (Date, AVD Name, Address, APKs, how calls were made over stdio against dist/interface/main.js with an out-of-repo client, prediction table, start state), then `## S0 — npm run build`, `## S1 — tools/list`, `## S2 — device_boot`, one `## Sn` per call, `## Source diff check`, `## Findings`, `## Not reproducible in the smoke`. tools/test-apk variants: default, --no-launcher, --with-permission, --with-text-field; build/ is git-ignored. | docs/smoke/horizon-12-ui-type-smoke.md | Reuse the same heading skeleton for horizon-13-screen-screenshot-smoke.md, adding per-success-row PNG checks (signature, IHDR vs `wm size`, byte count) and a two-consecutive-calls step. No new test-apk variant is needed. |
| Git baseline recipe and repo state | Horizon-12 roadmap line 63: 'run `git add -N .`, then build a tree in a temporary index (GIT_INDEX_FILE) covering only `src` and `tools`, commit it with `git commit-tree` and point the ref at it with `git update-ref` ... Do not use stash, reset or clean.' Refs present: refs/baselines/horizon-09..12 (horizon-12 = 327a27f); no horizon-13. HEAD = d8ca1c7 'Horizon 12 — Android ui_type Tool'; `git status -- src tools` is clean; only docs/roadmaps files are modified/untracked. | docs/roadmaps/emulator-mcp/horizons/horizon-12-android-ui-type-tool-roadmap.md | Phase 1 creates refs/baselines/horizon-13 with the same recipe before any edit. Since src and tools equal HEAD, the baseline tree equals HEAD's src+tools. Checks use `git add -N .` then `git diff [--stat] refs/baselines/horizon-13 -- src tools`. |
| Guard missing from the guards file | The standing rule in decisions.md/blockers.md and prior roadmaps that Captures come before code, and that existing Tool files stay byte-identical against refs/baselines/horizon-N, is enforced only by per-phase roadmap checks; it is not a hook, lint rule or CI gate. No .github, husky or pre-commit config exists in the repo root (root holds only .gitignore, GLOSSARY.md, docs, eslint.config.js, package*.json, src, tools, tsconfig.json, vitest.config.ts). | docs/roadmaps/emulator-mcp/decisions.md | The four lint guards are the complete mechanical set; the additions-only rule for adb.ts, command-runner files and existing tests must be written into each phase's acceptance checks as explicit `git diff refs/baselines/horizon-13 -- <file>` commands. |
| Blockers to close | blockers.md carries both questions repeatedly, latest at line 90 (horizon 12): 'can the Command Runner return binary stdout unmodified for `screencap -p`; where is an artifacts directory configured and confined'. Earlier wordings at lines 16-17, 38-39, 56-57, 74, 82; line 64 asks whether the 30 s Adb / 60 s MCP client timeouts fit a screenshot by the slowest-x3-rounded-to-5-s rule. next-horizon-brief.md line 20 restates that exec-out and binary stdout are not in Adb or the Command Runner. | docs/roadmaps/emulator-mcp/blockers.md | Resolution lines must be written for the binary-stdout blocker (Command Runner phase), the artifacts-directory blocker (store phase) and the screenshot part of the timeout blocker (Capture phase, from screencap.timing.txt). |

## Repo guards this plan works under

| What it enforces | When it fires | Defined in | Phases touched and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor import child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Take Screenshot use case: the two port files import only src/domain/device types; bytes are typed Uint8Array (not Node Buffer) and there is no fs, child_process or path import.; Add the Android screen capturer: the only domain edit is one added string literal in the ErrorCode union in errors.ts; no import is added. |
| Files under src/application may not import from src/infrastructure or src/interface, nor import child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Take Screenshot use case: take-screenshot.ts imports only src/domain and src/application/device-lookup; fakes in the test are written inline, not imported from src/infrastructure; no fs or child_process. |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Capture real screencap output from the emulator: only .json and .txt evidence files are added under src/infrastructure; no .ts file is created or edited, so no import can break the rule.; Add raw bytes output to the Command Runner: the three edited source files import only node built-ins, each other and src/domain/shared/errors; nothing from src/interface.; Add an exec out method to Adb: adb.ts keeps importing only src/domain and src/infrastructure/command; nothing from src/interface.; Add the Android screen capturer: the capturer imports only src/domain and src/infrastructure/android/adb; nothing from src/interface. |
| console.* calls are errors everywhere except console.error (stdout carries the MCP protocol); type-checked typescript-eslint recommended rules also apply to every .ts file. | on lint (npm run lint, part of npm run check) | eslint.config.js | repo-wide — applies to every phase; `npm run check` runs it as a gate |

## Out of Scope

- Any other Tool (ui_dump, open_url, ui_tap, ui_swipe, log_read, log_clear, screen_record_start/stop, ui_wait_for, ui_assert) — the user chose screen_screenshot alone for horizon 13; one Tool per horizon.
- iOS screenshot via `xcrun simctl io screenshot` and any simctl module — no iOS adapter exists yet and this horizon is Android-only; the ports are shaped so iOS can follow.
- 'Boot port and Ownership' refactoring from docs/architecture-backlog.md — this horizon touches neither device lifecycle nor iOS, so it is not due; it is carried forward in the next brief, not reopened.
- An agent-supplied output path or file name for the screenshot — it would need host-path validation and confinement of untrusted input; server-generated names make confinement structural and are enough for the Tool.
- A general configuration loader (config file, env vars, CLI flags per spec section 26) — every setting is still a literal in main.ts; only the Artifacts Directory value is introduced, in the same style.
- Returning the image inline as MCP image content (base64) — it would change the shared Tool definition / envelope for all Tools; the Tool returns a file path.
- Before/after screenshots or an `artifacts` block attached to other Tools' results (spec section 24's ui_tap example) — that changes the outputs of existing Tools, which must stay byte-identical.
- The rest of the spec's artifact layout (ui/, logs/, recordings/ folders) and a general 'Artifact Manager' — built only when a Tool consumes them (YAGNI); only what screenshots need is created.
- Artifact retention, cleanup, size quotas or deletion Tools — no requirement yet; recorded as a known gap.
- Migrating existing Adb methods or adapters to the new bytes path, or moving ui_type's `exec-out cat` read-back (a capture-time technique, not production code) into Adb — existing Tools' code is not changed.
- Shared-helper ride-alongs still awaiting user acceptance (shared APP_NOT_INSTALLED / first-line helper, stack-trace trimming in Adb.commandFailed, per-call Adb.shell timeout, `adb install -g`, committed capture/smoke script, set_permission verification read) — unrelated to screenshots and each needs its own user decision.
- Screenshot options: cropping, scaling, JPEG/other formats, display selection for multi-display devices, hiding secure content — the spec command is plain `screencap -p`; no option is evidenced as needed.
- Pixel-level or OCR/vision verification of screenshot content — the smoke proves a valid PNG of the right dimensions, not what is drawn.
- Physical Android devices — Adb's listing filters to `emulator-` serials by an earlier decision.
- The `--check` self-diagnostic and the spec's section-29 login-flow smoke — vision-level items for later horizons.
- Clipboard paste for ui_type and the other still-open blockers (install timing, uninstall refusal shape, monkey exit 137, open_url quoting) — untouched by this Tool; they stay open in blockers.md.
- A new tools/test-apk variant — any on-screen content is sufficient to prove a screenshot.
- Screenshot file name rule, the file store under the Artifacts Directory, and the screen_screenshot Tool registration with its smoke run — held for horizon 14 by the size cut the user accepted at the plan preview; the Tool is not callable by an agent at the end of horizon 13.
- Phase 'Add the Screenshot file name rule' (add-screenshot-file-name): `ScreenshotFileName.from` in src/domain/screen/screenshot-file-name.ts with tests proving no Device identifier yields a path-meaningful name. — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- Phase 'Add the Screenshot file store' (add-screenshot-file-store): `FileScreenshotStore` in src/infrastructure/artifact/file-screenshot-store.ts with tests proving no-overwrite and that no Device identifier produces a file outside the Artifacts Directory. — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- Phase 'Add the screenshot Tool and smoke run' (add-screenshot-tool-and-smoke): docs/smoke/horizon-13-screen-screenshot-smoke.md recording `screen_screenshot` listed fourteenth and each predicted versus observed Tool Result, with the saved files shown to be valid PNGs inside the Artifacts Directory. — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- iOS Screenshot through `xcrun simctl io screenshot` — YAGNI gate 'no consumer now': no iOS adapter exists; the capture port is shaped so it can follow.
- Agent-supplied output path or file name — YAGNI gate 'not required by the objective': server-named files make confinement structural; host-path validation of untrusted input would be new unneeded machinery.
- Configuration loader for the Artifacts Directory (env var, flag or config file per spec section 26) — YAGNI gate 'speculative generality': every setting is a main.ts literal; recorded as the open half of the artifacts blocker.
- Returning the image inline as MCP image content — YAGNI gate 'not required / too wide': needs the shared Tool Result mapper changed for all fourteen Tools.
- Committing a real PNG fixture plus a `.gitattributes` `*.png binary` rule — YAGNI gate 'simpler alternative exists': a JSON summary with sha256, first bytes and IHDR dimensions is enough evidence; revisit only if the user asks at the plan preview.
- Width and height in the Tool Result (IHDR parsing in production code) — YAGNI gate 'no consumer now': no tap or swipe Tool exists to use them; the smoke checks dimensions by hand.
- Per-call timeout parameter on `Adb.execOut` and a capturer config — YAGNI gate 'no evidence yet': added inside the Adb phase only if screencap.timing.txt exceeds the 30 s default by the x3 rule.
- Readiness wait or retry for a mid-boot Screenshot — YAGNI gate 'no evidence yet': built only if the mid-boot Capture shows a distinct shape that the Booted Device check does not already cover.
- Extracting a helper shared by `run` and `runBytes`, or by Adb's not-running/exit-20 checks — YAGNI gate 'premature abstraction': it would edit the path used by all thirteen existing Tools; duplication is the standing decision.
- Artifact retention, cleanup, size quota and symlink hardening of the Artifacts Directory — YAGNI gate 'no requirement yet': recorded as known gaps in decisions.md.
- General Artifact Manager and the ui/, logs/, recordings/ folders — YAGNI gate 'no consumer now': built when ui_dump, log or recording Tools arrive.
- Screenshot options (crop, scale, JPEG, display selection) — YAGNI gate 'not required by the objective': the spec command is plain `screencap -p`.
- Committed capture or smoke script — YAGNI gate 'awaiting user decision': earlier ride-along not yet accepted; Captures use a throwaway out-of-repo script.
- 'Boot port and Ownership' change from docs/architecture-backlog.md — not due: this horizon touches neither device lifecycle nor iOS; pointer carried into the next brief.

## Success Criteria

- Scope of horizon 13 after the size cut the user accepted at the plan preview: items (1), (2), (3), (5), (6), the no-regression item (8) and green `npm run check` (9) below are this horizon's bar; items (4) Artifacts Directory and file store, (7) Tool registration, (10) manual smoke and the Tool-level parts of (11) are horizon 14's. User choices at the preview: SCREENSHOT_FAILED is added (trigger: output that is empty or does not start with the PNG signature; hint: try again); evidence is a JSON summary, no committed PNG; the save folder default is the system temp folder plus emulator-mcp. Full list: All of the following are observable. (1) Captures first: committed fixtures under src/infrastructure/android/__fixtures__/ record, from the real API 36.1 emulator, what `adb -s <serial> exec-out screencap -p` returns (exit code, stderr, stdout byte length, PNG signature and IHDR width/height, a small real PNG or a hash of it) for success, mid-boot, and Device not running (emulator-5554 after emu kill and/or unconnected emulator-5556), plus a timing file; these exist before any parser, adapter or Adb method is written, and the emulator is left as found. (2) Binary output: the open blocker 'Can the Command Runner return binary stdout unmodified?' is closed in blockers.md with evidence — today the answer is NO (node-command-runner.ts does `Buffer.concat(stdout).toString('utf8')`), so the horizon adds an additive way to get stdout as raw bytes (same no-shell, argument-array, mandatory-timeout, CommandNotFoundError and COMMAND_TIMEOUT rules) with a test that a byte sequence that is invalid UTF-8 (including the PNG signature 89 50 4E 47 0D 0A 1A 0A) round-trips byte for byte through the real NodeCommandRunner, and the Fake Command Runner can script bytes. (3) Adb gains one exec-out method that takes a DeviceId and adapter-literal words only, returns bytes, and applies the not-running / not-ready rules the Captures show. (4) Artifacts Directory: the open blocker 'Where is the artifacts directory configured and validated, and which value object confines written paths?' is closed by a recorded decision; one place (set in main.ts, like every other setting) names the directory; a file-writing adapter in src/infrastructure behind a domain port is the only code that writes; the written path is built by the server (no agent-supplied path), and a test proves no input — including a Device Name or Address containing `..`, `/` or an absolute path — can produce a file outside the Artifacts Directory. (5) Use case: a Take Screenshot use case does Device lookup requiring a Booted Device, calls the capture port, stores through the store port and returns the Tool Result; unit tests cover invalid identifier (INVALID_ARGUMENT), DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, success, capture failure and store failure. (6) Android adapter: tests script the Fake Command Runner under the real Adb with the committed fixtures; output that does not start with the PNG signature, is empty, or comes with a non-zero exit is a classified error (SCREENSHOT_FAILED from spec section 25, added to ErrorCode only now and only if the Captures show a shape to map; otherwise COMMAND_FAILED), never an ok:true with a corrupt file. (7) Tool: `screen_screenshot` is registered through defineTool in a new group file appended last in main.ts; tool-definitions.test.ts pins fourteen names with screen_screenshot last; input is { device } with z.string(); success returns the absolute path of the saved PNG (plus whatever small metadata the plan fixes, e.g. byte size) inside the normal Tool Result envelope; no raw stack trace reaches the agent. (8) No regression: the thirteen existing Tools' names, descriptions, schemas and Tool Results stay byte-identical — existing expected JSON in server.test.ts and every existing adapter/Adb/Command Runner test passes unedited (additions only), checked against refs/baselines/horizon-13 with the `git add -N .` additions-only recipe; domain and application layers import no fs/child_process (lint green). (9) `npm run check` (strict tsc, eslint, vitest) is green with no emulator running. (10) Manual smoke on a real emulator recorded in full at docs/smoke/horizon-13-screen-screenshot-smoke.md: each call's prediction and observed Tool Result for success, unknown Device, shut-down Device, invalid identifier, and two consecutive screenshots (distinct files, none overwritten); for the success rows the saved file is shown to be a valid PNG (signature, IHDR dimensions equal to the emulator's `wm size`, file byte count equal to the reported size) and to sit under the Artifacts Directory; mismatches are recorded as findings, not smoothed over. (11) Project memory updated: state.md, decisions.md (rules chosen, timeout by the slowest-x3-rounded-to-5-s rule, 'screen_screenshot: supported now' verdict), discoveries.md pointers, blockers.md resolutions, GLOSSARY.md new terms, and a next-horizon brief that keeps the 'Boot port and Ownership' pointer.
- Capture real screencap output from the emulator: A committed set of `screencap.*` Capture files under src/infrastructure/android/__fixtures__/ (success, device-not-running, mid-boot observed-or-not, timing) with refs/baselines/horizon-13 created before them.
- Add raw bytes output to the Command Runner: `CommandRunner.runBytes` exists and a NodeCommandRunner test proves an invalid-UTF-8 byte sequence including the PNG signature round-trips unchanged through a real child process.
- Add an exec out method to Adb: `Adb.execOut(serial, args)` returning a Uint8Array, with adb.test.ts cases driven by the committed screencap Captures passing.
- Add the Take Screenshot use case: `TakeScreenshot.execute` in src/application/take-screenshot.ts with its six-case unit test file passing against faked ports.
- Add the Android screen capturer: `AndroidScreenCapturer` in src/infrastructure/android/android-screen-capturer.ts whose tests, fed the committed Captures, return PNG bytes or a SCREENSHOT_FAILED error.

## Alignment Preview

Concerns raised before the user checkpoint:

- (other) You asked for the screen_screenshot Tool, but this horizon stops at "the server can read valid PNG bytes from the emulator": nothing is saved to disk, no Tool is registered, no smoke run happens, and the "where do saved files go" question stays open, so an agent still cannot take a screenshot when the horizon is finished. *Cheapest fix:* Keep all the work in one horizon of 7 phases by folding the small file-name rule into the file-store phase (its only user, the same value-object-plus-consumer merge past horizons made), so the horizon ends with the callable Tool and its recorded smoke run.
- (over-engineered) If the 5-phase cut is kept, the Take Screenshot use case and the "store" interface are built this horizon with nothing that implements the store and nothing that calls the use case, so they sit as unused code, tested only against fakes, until the next horizon. *Cheapest fix:* Either deliver the whole Tool this horizon (the 7-phase merge above), or, if the horizon must stay short, end it at the Android capturer with only the capture interface and move the use case and store interface to the horizon that builds the store and the Tool.
- (unclear-to-outsider) Several choices are written in the phases as "default, confirmed at the plan preview" although you have not confirmed them yet: no real PNG file is committed as evidence (only a JSON summary with a hash), a new SCREENSHOT_FAILED error code is added, the result is { screenshot: { path, sizeBytes } } rather than the spec's layout, file-write failures reuse COMMAND_FAILED, and the save folder is a fixed emulator-mcp folder under the system temp directory. *Cheapest fix:* The preview lists these five defaults as explicit yes/no questions for you, and the phases say "proposed default" until you answer.
- (other) The new SCREENSHOT_FAILED error is triggered by cases invented in tests (empty output, text instead of an image) rather than anything recorded from the real emulator, which is in tension with the stated rule of adding it only if a real recording shows such a failure; its hint, "make sure the device screen is on", also contradicts the plan's own note that a switched-off screen still returns a valid (black) image. *Cheapest fix:* Decide now whether a defined "not a PNG" check is enough to justify the new error code (otherwise use the existing COMMAND_FAILED), and change the hint to something the evidence supports, such as simply retrying.

The user did not redirect (0 rounds). Choices made at the preview: keep the 5-phase cut (the Tool itself arrives in horizon 14); add `SCREENSHOT_FAILED` with a plain "try again" hint; default save folder is the system temp folder plus `emulator-mcp`; evidence is a JSON summary, no committed PNG.

## Quality Gate

Full path, one critic pass (the quality gate: a critic scores the roadmap against a fixed rubric, then failing items are fixed).

| Dimension | Score | Result |
|---|---|---|
| phase-blast-radius | 8 (bar 7) | pass |
| phase-measurable-result | 9 (bar 7) | pass |
| valid-dependencies | 7 (bar 8) | FAIL — major |
| ddd-boundaries | 8 (bar 7) | pass |
| domain-shape-fit | 7 (bar 7) | pass |
| yagni-scope | 8 (bar 7) | pass |
| testable-rubrics | 9 (bar 7) | pass |
| resources-gathered | 6 (bar 6) | pass |
| grounded-in-discovery | 9 (bar 6) | pass |
| respects-repo-guards | 7 (bar 7) | pass |
| success-coverage | 7 (bar 7) | pass |

- **Blockers:** 0 raised, 0 discarded on evidence, 0 downgraded, 0 confirmed. No verification call ran.
- **Healed (1 major):** `valid-dependencies` — the Take Screenshot phase declared no dependencies although its checks need `refs/baselines/horizon-13`, which only the Capture phase creates. Fixed directly, as the critic's proposal was fully specified: the phase now depends on the Capture phase and names the baseline in its inputs. No healer call was needed and the critic was not re-run.
- **Also applied (mechanical):** `decisions.md` added to the files of phases 2–5, whose changes write a line there.
- **Accepted debt (4 minor):** no per-phase note for the repo-wide lint guard g4 (tests that parse the summary JSON must type the parsed value to satisfy the type-checked lint rules); `requiredMaterials` does not list the emulator and adb, which every earlier horizon also assumed; the first success criterion is the full success definition and item (6) still words `SCREENSHOT_FAILED` as conditional although the user chose to add it; `deferred` repeats several items in two wordings.
- **Verdict:** passed after one heal.

## Cost

Agent calls: 7 (analysis, discovery, decomposition, preview concerns, next-horizon brief, rubrics, critic) against a stated budget of 8–10; 0 patch calls, 0 verification calls, 0 healer calls. No stage overran.

## Full analysis

**Domain shape:** business — decisions.md and vision.md fix the project as business-shaped with one bounded context (Device Automation); although this horizon has infrastructure groundwork phases, its objective is a Device capability an agent would name — taking a Screenshot of a Booted Device and keeping it as an artifact under a safety rule.

| Term | Meaning |
|---|---|
| Screenshot | A PNG image of what a Booted Device's screen shows at one moment, saved as a file the agent is given the path of. |
| Take Screenshot | The use case behind the `screen_screenshot` Tool: capturing one Screenshot from a Booted Device and storing it in the Artifacts Directory. |
| Artifacts Directory | The one configured folder on the machine running the server under which every file the server writes (starting with Screenshots) must sit. |
| Artifact | A file the server writes for the agent as the result of a Tool, always inside the Artifacts Directory and named by the server. |
| Booted Device | A Running Device that is ready to take commands, which Device lookup requires before a Screenshot is taken. |
| Capture | A committed fixture holding the exact command line, output (here including binary output facts), stderr and exit code of a command run on the real emulator. |
| Command Runner | The only way the server starts an external program (argument array, no shell, mandatory timeout), extended in this horizon to hand back output as unmodified bytes. |
| Tool Result | The answer a Tool gives an agent: the data asked for (here the Screenshot's path) or an error with a code, a message and an optional hint. |

**Assumptions**

- Horizon 12 is closed (state.md: completed, thirteen Tools, ui_type last); the planner still confirms it with `git for-each-ref refs/baselines` and `git status`, and takes refs/baselines/horizon-13 with the temp-index recipe scoped to `src tools` (no stash, reset or clean). Roadmap memory files are currently uncommitted and that is expected.
- Blocker 'binary stdout' — position: it is answered by reading the code, not left open. NodeCommandRunner collects Buffers but returns `toString('utf8')`, and CommandOutput.stdout is typed string, so a PNG would be corrupted. A Command Runner change is therefore needed and is planned openly as its own early phase. This is consistent with the horizon-3 'build a mechanism only after evidence shows it is needed' decision because the evidence already exists in the source; the capture phase adds the real-device half (what screencap actually emits).
- The Command Runner change is additive: either a second method or an option that returns stdout as bytes, with the existing `run(...) -> { exitCode, stdout: string, stderr: string }` signature, behaviour and tests untouched. Existing callers are not migrated.
- The horizon-10 and horizon-12 decisions that an adb.ts / Command Runner change is a stop-and-replan were scoped to those horizons ('in horizon 12'); a new horizon is the sanctioned place, so horizon 13 plans these changes as explicit phases. What stays binding is the reason behind them: existing Tools' code paths and outputs do not change.
- Adb gets one new public method for `exec-out` (bytes out). Existing methods (listEmulators, shell, install, uninstall, console commands), the private run(), AdbConfig and the existing matchers are not edited beyond what adding the method strictly requires; if the not-running / exit-20 rule must be reused it is duplicated, not extracted, following the horizon-9 precedent.
- The real-device Capture needs binary output before the Command Runner supports it, so the capture phase uses a throwaway host script or shell redirection (as earlier capture phases did); no committed capture script is added (that ride-along is still awaiting user acceptance). Binary evidence is committed as a small real PNG fixture and/or a JSON summary (length, sha256, first bytes, IHDR), not as text triples for stdout.
- Blocker 'artifacts directory' — position: for this horizon the Artifacts Directory is a single literal set in main.ts, like adbPath and every timeout (no config loader exists and none is built). The default follows the spec's layout: a `screenshots/` folder under a server-chosen base (spec example /tmp/mobile-mcp; the plan picks and records the exact default, e.g. under os.tmpdir()). The adapter creates the folder on demand.
- The agent supplies no output path in this horizon: `screen_screenshot` takes { device } only and the server names the file (Device identifier + timestamp, .png, as in spec section 24). Confinement is therefore structural — a domain value object for the file name accepts only a safe character set and no path separators, and the infrastructure store joins it to the Artifacts Directory and refuses anything that resolves outside it. This satisfies the vision invariant 'artifacts are written only under the configured artifacts directory' without building path-validation for agent input that does not exist yet.
- File writing is infrastructure behind a domain port (e.g. a Screenshot Store port in src/domain, a node:fs adapter in src/infrastructure); the domain and application layers import no fs — this is lint-enforced and the plan complies rather than relaxing the rule. Tests for the fs adapter write only inside a per-test temporary directory.
- The screen capture and the file store are two segregated ports (capture bytes from a Booted Device; store bytes as an artifact), each created by the phase that consumes it, so a later iOS adapter or a later ui_dump artifact can reuse the store without a fat interface.
- The Tool requires a Booted Device (lookUpBootedDevice), like every app and input Tool; a shut-down or offline Device returns DEVICE_NOT_BOOTED without running screencap. Whether screencap works in the mid-boot window is recorded from a Capture (best effort, up to 5 cold-boot attempts; if not hit, 'mid-boot unproven' is recorded and no readiness mechanism is built).
- The Tool Result returns a file path, not inline image content. The MCP image content type would need the Tool definition / runTool envelope to change for every Tool, which is out of scope; the path keeps the normalized envelope.
- SCREENSHOT_FAILED exists in spec section 25 and may be added by this Tool as first emitter, but only if a Capture or a defined check (stdout not a PNG, empty output) gives it a real trigger; otherwise failures stay COMMAND_FAILED, mirroring the TEXT_INPUT_FAILED decision. A failure to write the file is a classified error with a hint, using an existing code unless the user accepts a new one at the plan preview.
- Timeout: the screencap timing Capture decides by the standing rule (slowest x3, rounded up to 5 s); if that is at or under 30 s the Adb default is kept, otherwise the new exec-out method takes a per-call timeout as install does — a per-call timeout on the existing Adb.shell is not added.
- The Tool lives in a new group file (e.g. src/interface/mcp/screen-tools.ts) spread last in main.ts; device-tools.ts, app-tools.ts, ui-tools.ts, permission-tools.ts and text-tools.ts are not edited. tool-definitions.test.ts and main.ts are the only existing interface files touched, by addition.
- Any installed app on the emulator (the existing tools/test-apk build or the launcher) is enough as on-screen content; no new test-apk variant is needed. Smoke verification of the image is by PNG signature, dimensions against `wm size`, byte count and opening the file by eye — not pixel comparison.
- This horizon touches neither device lifecycle (boot/shutdown/Ownership) nor iOS, so 'Boot port and Ownership' is NOT due; it stays in docs/architecture-backlog.md and the pointer is carried into the next brief. Boot Device keeps passing the Address in the Booter's name argument.
- Domain shape stays business with one bounded context (Device Automation) as fixed in decisions.md, even though several phases are infrastructure groundwork.
- Expected size is about six to seven phases (Captures; Command Runner bytes; Adb exec-out; Artifacts Directory rule + store port and adapter; use case; Android adapter; Tool + smoke), with merges decided at the plan preview to stay within the 7-phase ceiling.

**Risks**

- Conflict to name explicitly: horizon-10 and horizon-12 decisions made any adb.ts or Command Runner edit a stop-and-replan and say existing Tools' code is not changed. This horizon edits both files. It is defensible only if the changes are strictly additive and existing behaviour is proven byte-identical; a plan phase that alters the existing run() path, CommandOutput, or an existing Adb method would breach those decisions and must be stopped and taken to the user.
- Regression through the shared Command Runner: every one of the thirteen Tools goes through NodeCommandRunner.run. Refactoring it to share code with a bytes variant (rather than adding beside it) could change text decoding, timeout or kill behaviour for all Tools; the Fake Command Runner is equally shared by every adapter test.
- Binary corruption that tests miss: a fake that hands back a Buffer proves nothing about the real spawn path. Without a NodeCommandRunner test that pipes real non-UTF-8 bytes through a child process, and a smoke check of the saved file's signature and dimensions, a corrupted PNG could ship as ok:true.
- `adb exec-out` failure shapes are uncaptured and may differ from `adb shell`: errors may arrive on stdout mixed into the byte stream, the exit code may be 0 with an empty or text body, and the mid-boot shape may not be the exit-20 line Adb matches. Adapter logic written before the Captures would be guesswork (and is forbidden by the capture-first decision).
- Silent wrong success: screencap can exit 0 with zero bytes, a truncated image, or an all-black frame (display off, secure/FLAG_SECURE window). Signature and non-empty checks catch the first two; a black or secure-window image is undetectable and must be stated in the Tool description rather than claimed as verified.
- Path confinement gap: the file name is built from a Device identifier. DeviceId's allowed characters are not verified here to exclude `/`, `..` or other path-meaningful characters; if the name is concatenated without its own value object and a resolve-and-check in the store, the vision's safety invariant is broken. Symlinks inside the Artifacts Directory are a further escape the plan must either handle or record as accepted.
- Artifacts Directory default: a /tmp location is world-readable on a shared host and screenshots can contain sensitive on-screen data; directory may be missing, unwritable or on a full disk — each needs a classified Tool Result, not a raw fs error or stack trace.
- No config mechanism exists: fixing the Artifacts Directory as a main.ts literal resolves the blocker narrowly; if the user expects it to be configurable (env var / flag / config file, as spec section 26 shows) the blocker is only half closed and must be recorded as such, not marked fully resolved.
- Unbounded growth: every call writes a new file and nothing cleans up; file-name collisions are possible for two screenshots in the same second unless the name carries more than second resolution.
- Size and time: a 1080x2400 PNG is typically 0.1–several MB; the whole image is buffered in memory, and capture time on a loaded emulator is unmeasured against the 30 s Adb default and the 60 s MCP client limit.
- Result-shape drift from the spec: spec section 24 shows snake_case `artifacts` maps with `duration_ms`; existing Tools return camelCase nested objects. Whichever shape is chosen becomes the precedent for ui_dump, logs and recordings, so a careless choice is costly to undo.
- Layer leakage: representing image bytes in the domain (Uint8Array vs Node Buffer) and wiring a store port tempts importing Node types or fs into src/domain or src/application, which the lint rule blocks; phases must be shaped to pass the guard, not relax it.
- Real-device dependency: Captures and the smoke need the API 36.1 emulator; the mid-boot window may not be hit in five attempts, and capture commands that kill or cold-boot the emulator must leave it as found (a bar that already failed grading once in horizon 10 and needed a replan in horizon 11).
- Fixture hygiene: committing a full-resolution emulator screenshot adds a multi-hundred-KB binary to the repo and may capture personal data on screen; smoke evidence files must also be honest about what was and was not observed (a past grade failure).
