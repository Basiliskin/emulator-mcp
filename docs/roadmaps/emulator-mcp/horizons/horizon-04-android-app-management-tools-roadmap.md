# Horizon 4 — Android app management: app_info end to end

_Project: emulator-mcp · planned 2026-10-01 · a "horizon" is one small, reviewable slice of the project; later slices are planned separately._

## Executive summary

### 🎯 What are we trying to achieve?

Give an AI agent its first Android app tool: `app_info`, which answers "is this app installed on this emulator?". Along the way the server gains a strictly validated app name (the App Identifier), a clear error when the emulator is not running (`DEVICE_NOT_BOOTED`), and recorded evidence of what the real emulator prints for the app commands. Launch, terminate and install follow in later horizons.

### 🧠 Why does this change need to happen?

The server can list, boot and shut down emulators but cannot do anything with apps yet. App commands are the first place an agent-supplied name is passed to the device shell, which can execute characters such as `;` or `$`, so the name must be whitelisted before any command is built. adb also often reports failure in its text while exiting with code 0, so parsers must be written from real captured output, not from memory. Nobody has yet checked whether app commands work in the short window where adb says the emulator is online but Android has not finished booting.

### At a glance

- **Phases:** 5
- **Complexity:** Medium — small code changes, but two phases need hands-on work with a real emulator
- **Main risk:** adb reports failures as text with exit code 0; a parser not built from the captures would tell the agent "not installed" (or "ok") when the command actually failed
- **Target:** `npm run check` passes with no emulator running; a recorded real-emulator smoke run of `app_info` in four cases
- **Testing focus:** strict whitelist rejection per dangerous character; "the port is never called on bad input"; closed-world parsing from fixture files; exact adb argument arrays; observed (not expected) smoke results

## Implementation plan

### Order of work

```
Phase 1 — Capture app shell command output on real emulator
        ↓  (independent of Phase 1 — the identifier rule needs no emulator)
Phase 2 — Add App Identifier value object
        ↓  (the use case needs the validated App Identifier)
Phase 3 — Add App Info use case and inspector port
        ↓  (the adapter implements the use case's port and parses Phase 1's captures)
Phase 4 — Add Android adapter for App Info
        ↓  (the tool exposes the use case and wires in the adapter)
Phase 5 — Add app_info tool to MCP server
```

```mermaid
graph TD
  p0["Capture app shell command output on real emulator (capture-app-shell-commands)"]
  p1["Add App Identifier value object (add-app-identifier)"]
  p2["Add App Info use case and inspector port (add-app-info-use-case)"]
  p3["Add Android adapter for App Info (add-android-app-inspector)"]
  p4["Add app_info tool to MCP server (register-app-info-tool)"]
  p1 --> p2
  p0 --> p3
  p2 --> p3
  p2 --> p4
  p3 --> p4
```

### Phase 1 — Capture app shell command output on real emulator

Technical ID: `capture-app-shell-commands` · Device Automation · infrastructure layer · medium blast radius (how much of the code one phase touches)

**Goal** — Commit Captures (real stdout, stderr and exit code) of the three device-shell commands the app tools will use — `pm path` (App Info), `monkey -p <id> -c android.intent.category.LAUNCHER 1` (Launch) and `am force-stop` (Terminate) — taken on the Medium_Phone_API_36.1 emulator, and settle the Device Readiness rule from that evidence. Result: The committed app shell-command Capture set (pm-path.*, monkey-launch.*, am-force-stop.*; cases success, not-installed, device-not-running and — unless the 5-attempt fallback was recorded — mid-boot; three files per case) in src/infrastructure/android/__fixtures__/.

**Why** — adb often reports failure in text while exiting 0, so parsers written from memory would return success for a failed action. Nobody yet knows whether app commands work in the short window where adb already lists the emulator as `device` but Android has not finished booting; this phase records what really happens so later phases build only what is needed. The launch and terminate commands are captured in the same session because they feed the readiness decision and the next horizon's Launch and Terminate tools.

**Changes**

- Before capturing, confirm the planning housekeeping changes (compacted decisions.md / discoveries.md, archived *.last_good.json, the horizon-4 roadmap files) are committed; if they are not, stop and ask the user to commit them separately so this phase's diff contains only its own additions.
- Confirm `adb -s <serial> shell pm path com.android.settings` prints a `package:` line before capturing; if it does not, pick another preinstalled launchable package, use it for every success case and name it in discoveries.md.
- Boot Medium_Phone_API_36.1 by hand and run, with plain adb, `adb -s <serial> shell pm path <id>`, `adb -s <serial> shell monkey -p <id> -c android.intent.category.LAUNCHER 1` and `adb -s <serial> shell am force-stop <id>` using the preinstalled package com.android.settings as the installed app and com.example.notinstalled as the absent one.
- For each command save three files per case in the existing flat convention `<slug>.<case>.stdout.txt|.stderr.txt|.exitcode.txt` with slugs pm-path, monkey-launch, am-force-stop and cases success, not-installed, device-not-running (a serial that is not connected) and mid-boot; keep the device's CRLF line endings untouched.
- Reach the mid-boot case by cold-booting (`emulator -avd Medium_Phone_API_36.1 -no-snapshot-load`), polling `adb devices -l` until the state is `device`, then running the commands while `getprop sys.boot_completed` still prints empty; record in discoveries.md how the window was reached and how many attempts it took. Fallback: if the window cannot be hit in 5 cold-boot attempts, commit no mid-boot fixtures, record 'adb state device is accepted, mid-boot unproven' as the rule, and say so in discoveries.md.
- Append to decisions.md the Device Readiness rule that app_info, app_launch and app_terminate follow (accept adb state `device`, or require Boot Completion; or the 'mid-boot unproven' fallback wording) with the fixture names as evidence, stated as NOT yet covering app_install, and one line stating whether monkey and am force-stop output can tell a not-installed app from other failures.
- In blockers.md do NOT mark the horizon-2 line 'is booted (adb state = device) safe enough for app tools' resolved: append one new line saying it is settled for pm path / monkey / am force-stop with the fixture names and still open for `adb install` (and open entirely if the fallback was used). Leave the horizon-3 lines about app command output and the test app open; add one discoveries.md line per capture set.
- Add no TypeScript code, no parser, no error code in this phase.

**Files / areas**

- `src/infrastructure/android/__fixtures__/`
- `docs/roadmaps/emulator-mcp/decisions.md`
- `docs/roadmaps/emulator-mcp/blockers.md`
- `docs/roadmaps/emulator-mcp/discoveries.md`

**How to verify**

- **Capture set is complete and follows the flat naming convention** — List src/infrastructure/android/__fixtures__/ and confirm that for each slug `pm-path`, `monkey-launch`, `am-force-stop` and each case `success`, `not-installed`, `device-not-running` there are exactly three files ending `.stdout.txt`, `.stderr.txt`, `.exitcode.txt` (27 files).
- **Captures are the untouched output of the stated real commands** — The success fixtures were taken with package `com.android.settings` and the not-installed fixtures with `com.example.notinstalled`; `pm-path.success.stdout.txt` contains a `package:` line with a real .apk path for the Settings app.
- **Mid-boot window: either real fixtures or the recorded fallback, never a mix** — Outcome A: files `<slug>.mid-boot.stdout.txt|.stderr.txt|.exitcode.txt` exist for the captured commands, and discoveries.md states the emulator was cold-booted with `-no-snapshot-load`, that `adb devices -l` showed `device`, that `getprop sys.boot_completed` printed empty at the moment of capture, and how many attempts it took.
- **Device Readiness rule and distinguishability line follow from the committed fixtures** — decisions.md has a new appended line stating the rule app_info, app_launch and app_terminate follow (accept adb state `device`, or require Boot Completion, or the 'mid-boot unproven' wording) and naming the fixture files it rests on.
- **Memory files record partial settlement without closing open questions** — In blockers.md the horizon-2 line 'is booted (adb state = device) safe enough for app tools' is not marked resolved and its original text is unchanged (check with `git diff`).

**Done when** — The committed app shell-command Capture set (pm-path.*, monkey-launch.*, am-force-stop.*; cases success, not-installed, device-not-running and — unless the 5-attempt fallback was recorded — mid-boot; three files per case) in src/infrastructure/android/__fixtures__/. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: only .txt fixture files are added under src/infrastructure; no TypeScript import is introduced, so the 'no import from src/interface' rule cannot be tripped.

**Rollback** — Delete the new fixture files and revert the appended memory-file lines; no code depends on them yet.

<details><summary>Reference — full rubric (used when the phase is verified)</summary>

**Capture set is complete and follows the flat naming convention** (`capture-set-complete-and-named`, minimum score 8/10)

- Rule: Every required command/case pair must exist as exactly three files named `<slug>.<case>.stdout.txt`, `.stderr.txt`, `.exitcode.txt` in src/infrastructure/android/__fixtures__/. Scale: 10 = every triple present, names exact, and nothing extra or stray; 8 = full set present with at most a cosmetic oddity (for example one extra helper capture that is explained in discoveries.md); below 7 = a missing file, a renamed slug/case, or a nested folder.
- Pass criteria:
  - List src/infrastructure/android/__fixtures__/ and confirm that for each slug `pm-path`, `monkey-launch`, `am-force-stop` and each case `success`, `not-installed`, `device-not-running` there are exactly three files ending `.stdout.txt`, `.stderr.txt`, `.exitcode.txt` (27 files).
  - Empty streams are still committed as zero-byte files — a case with no stderr has an empty `.stderr.txt`, not a missing one.
  - Each `.exitcode.txt` holds only one integer (optionally followed by one newline), no words and no shell prompt.
  - The files sit flat in the existing fixtures folder next to the horizon 1-3 fixtures; no new sub-folder and no new naming scheme was introduced.
  - `git status` / the commit shows no `.ts` file added or changed by this phase.
- Failure examples:
  - `am-force-stop.success.stderr.txt` is not committed because the stream was empty, so a later fixture loader that reads all three files throws.
  - The not-running case is named `offline` or `no-device` instead of `device-not-running`, so later phases cannot find it by the agreed name.
  - Exit codes were written as `exit: 1` or `$? = 1` rather than a bare number.
  - Only pm-path was captured for the not-installed case because 'monkey and am are not needed this horizon'.

**Captures are the untouched output of the stated real commands** (`captures-are-raw-and-real`, minimum score 7/10)

- Rule: Each fixture must be the byte-for-byte output of the real adb command on Medium_Phone_API_36.1 for the stated package and serial, with nothing typed from memory, trimmed or normalised. Scale: 10 = the exact command line and serial for every case is recorded in discoveries.md and file contents plausibly match it down to line endings; 8 = contents are clearly real and unedited and the commands used are recorded per capture set; below 7 = any sign of hand-editing, a normalised line ending, or a case produced by a different command than the one named.
- Pass criteria:
  - The success fixtures were taken with package `com.android.settings` and the not-installed fixtures with `com.example.notinstalled`; `pm-path.success.stdout.txt` contains a `package:` line with a real .apk path for the Settings app.
  - The device-not-running fixtures were produced by passing `-s` with a serial that is not connected, and their stderr contains adb's own host-side error text (not device shell output).
  - Line endings were not rewritten: running `file` or a hex dump on the stdout fixtures shows the endings adb produced, and discoveries.md states which ending was observed (CRLF or LF).
  - The exit code file for each case is the code of that same adb invocation, including cases where the text reports a failure but the code is 0.
  - discoveries.md has one line per capture set (pm-path, monkey-launch, am-force-stop) naming the command line that was run.
- Failure examples:
  - The editor's 'trim trailing whitespace / convert to LF on save' setting stripped the carriage returns, so the parser later passes tests but fails on the real device.
  - The exit code was captured after piping through `tee`, so it records tee's 0 instead of adb's code.
  - The device-not-running case was captured by shutting the emulator down and using its real serial on one command but a made-up serial on another, and the difference is not recorded.
  - `monkey-launch.not-installed.stdout.txt` was tidied to keep only the 'No activities found' line, dropping the surrounding monkey output a parser must tolerate.

**Mid-boot window: either real fixtures or the recorded fallback, never a mix** (`mid-boot-outcome-is-honest`, minimum score 8/10)

- Rule: Exactly one of two outcomes must be visible and internally consistent: (A) mid-boot fixtures exist and discoveries.md proves the window was really hit, or (B) no mid-boot fixture exists and the 5-attempt fallback is recorded. Both outcomes are equally acceptable. Scale: 10 = the chosen outcome is fully evidenced (attempt count, method, and for A the observed `sys.boot_completed` value at capture time); 8 = outcome is clear and consistent across fixtures, decisions.md and discoveries.md; below 7 = files and notes disagree, or mid-boot is claimed without proof the window was open.
- Pass criteria:
  - Outcome A: files `<slug>.mid-boot.stdout.txt|.stderr.txt|.exitcode.txt` exist for the captured commands, and discoveries.md states the emulator was cold-booted with `-no-snapshot-load`, that `adb devices -l` showed `device`, that `getprop sys.boot_completed` printed empty at the moment of capture, and how many attempts it took.
  - Outcome B: no file with `.mid-boot.` in its name exists, discoveries.md says the window could not be reached in 5 cold-boot attempts, and decisions.md contains the wording 'adb state device is accepted, mid-boot unproven'.
  - There is no partial mix: mid-boot fixtures for only some of the three commands are accepted only if discoveries.md names which ones were missed and why.
  - The number of attempts is written as a number in discoveries.md in both outcomes.
- Failure examples:
  - Mid-boot fixtures are committed but nothing records that `sys.boot_completed` was still empty, so they may simply be a second copy of the success case taken after boot finished.
  - The fallback was used after 2 attempts because 'it was obviously too fast', and the note says 'could not hit the window' without a count.
  - decisions.md states 'adb state device is enough, proven by mid-boot fixtures' while no mid-boot file exists.
  - The emulator was started from a snapshot (no `-no-snapshot-load`), which skips the window entirely, and the fallback was then recorded as if the window were unreachable.

**Device Readiness rule and distinguishability line follow from the committed fixtures** (`readiness-rule-traceable-to-fixtures`, minimum score 7/10)

- Rule: The decisions.md lines added by this phase must be conclusions a reader can re-derive by opening the named fixture files. Scale: 10 = each claim cites the exact fixture file names and quotes or paraphrases the deciding output; 8 = rule, scope limit and distinguishability line are present, cite fixtures, and agree with them; below 7 = a claim that the fixtures do not support, or the install scope limit is missing.
- Pass criteria:
  - decisions.md has a new appended line stating the rule app_info, app_launch and app_terminate follow (accept adb state `device`, or require Boot Completion, or the 'mid-boot unproven' wording) and naming the fixture files it rests on.
  - The same line (or the next one) says in words that the rule does NOT yet cover app_install.
  - decisions.md has one line saying whether the output of `monkey` and of `am force-stop` can tell a not-installed app apart from other failures, and opening the `not-installed` and `success` fixtures for those two slugs confirms what the line says (for example, if both am-force-stop cases are empty with exit code 0, the line must say they are indistinguishable).
  - Earlier decisions.md lines are unchanged; the new lines are appended, not edited into existing ones.
- Failure examples:
  - The decision says 'am force-stop reports an error for an unknown package' because that is the expected behaviour, while the committed fixture shows empty output and exit code 0.
  - The readiness rule is stated generally as 'app tools accept adb state device', silently covering install, which was never captured.
  - The rule cites 'the captures' without naming any file, so a later reader cannot check it.
  - The distinguishability line covers monkey only and forgets am force-stop.

**Memory files record partial settlement without closing open questions** (`blockers-left-truthfully-open`, minimum score 7/10)

- Rule: blockers.md must show the readiness question as settled only for what was captured and must leave everything else open. Scale: 10 = one new appended line with fixture names and the explicit still-open scope, no existing line altered; 8 = the new line is present and correct and no blocker was wrongly closed; below 7 = the horizon-2 readiness line or a horizon-3 line is marked resolved, or an existing line was rewritten.
- Pass criteria:
  - In blockers.md the horizon-2 line 'is booted (adb state = device) safe enough for app tools' is not marked resolved and its original text is unchanged (check with `git diff`).
  - A new line is appended saying the question is settled for `pm path` / `monkey` / `am force-stop`, naming the fixture files, and still open for `adb install`; if the fallback outcome was recorded it says the question is open entirely.
  - The horizon-3 lines about app command output and about the test app are still open and unedited.
  - `git diff` against the commit that precedes this phase shows additions only in decisions.md, blockers.md and discoveries.md (no deleted or modified pre-existing lines).
- Failure examples:
  - The executor marks the horizon-2 blocker resolved because the three captured commands worked, forgetting that install was deferred.
  - The fallback was used but the new blockers.md line still says 'settled for pm path / monkey / am force-stop'.
  - The horizon-3 'app command output' blocker is closed because three commands were captured, although `adb install` output is still uncaptured.
  - The existing blocker line was edited in place to add '(partly resolved)', losing the original wording.

Healer hint (most likely failure and its fix): Most likely failure is an inconsistent mid-boot story (fixtures, decisions.md and blockers.md disagreeing, or no attempt count); fix by picking the outcome the files actually support and rewriting the three appended notes to match it, re-capturing only if a fixture was edited.

</details>

### Phase 2 — Add App Identifier value object

Technical ID: `add-app-identifier` · Device Automation · domain layer · small blast radius (how much of the code one phase touches)

**Goal** — Add the App Identifier — the validated name of an app on a Device (an Android package name such as com.example.app) — as a domain value object that is the only form in which an agent-supplied app name may reach an adb command. Result: `AppId.parse` in src/domain/app/app-id.ts with passing unit tests in app-id.test.ts.

**Why** — The app name is the first agent-supplied text that reaches `adb shell`, where the device shell re-parses it and can execute characters like `;` or `$`. A strict whitelist that only lets real package names through removes that risk without any escaping.

**Changes**

- Create src/domain/app/app-id.ts modelled on src/domain/device/device-id.ts: a branded string type `AppId` plus a same-named const with `parse(raw: string): AppId`.
- Accept only two or more dot-separated segments, each matching [A-Za-z][A-Za-z0-9_]*, total length at most 255; anything else throws `new DomainError('INVALID_ARGUMENT', ...)` with a hint showing a valid example.
- Write app-id.test.ts: accept com.android.settings and com.example.app_1; reject every argument listed in adb-shell-quoting-probe.json's cases (space, quotes, backslash, parentheses, $, backtick, ;, &, |, <, >, newline, *, ?, #, non-ASCII) written as literals in the test, plus empty string, a single segment, a leading '-', a leading or trailing dot and a segment starting with a digit; also test a 255-character identifier (accepted), a 256-character one (rejected), a leading space and a trailing newline (rejected, input is never trimmed).
- Run `npm run check`.

**Files / areas**

- `src/domain/app/app-id.ts`
- `src/domain/app/app-id.test.ts`

**How to verify**

- **The accepted shape is a fully anchored whitelist with no bypass** — Open src/domain/app/app-id.ts: the pattern is anchored at both ends and does not use a multi-line or global flag; the whole input is tested, not searched for a match.
- **Tests reject each dangerous character class individually** — src/domain/app/app-id.test.ts contains a separate case (or table row) for each of: space, single quote, double quote, backslash, `(`, `)`, `$`, backtick, `;`, `&`, `|`, `<`, `>`, newline, `*`, `?`, `#`, and one non-ASCII character.
- **Rejection is a DomainError an agent can act on** — Every rejection path throws `DomainError` with code `INVALID_ARGUMENT` (there is one throw site or all throw sites use the same code).
- **The value object states a domain rule and mirrors DeviceId** — src/domain/app/app-id.ts exports a branded string type `AppId` and a same-named const with `parse(raw: string): AppId`, matching how `DeviceId` is declared in src/domain/device/device-id.ts.

**Done when** — `AppId.parse` in src/domain/app/app-id.ts with passing unit tests in app-id.test.ts. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: the new files import only from src/domain/shared/errors.ts; the test lists the probe's characters as literals instead of reading the JSON fixture, so no fs or infrastructure import is needed.

<details><summary>Reference — full rubric (used when the phase is verified)</summary>

**The accepted shape is a fully anchored whitelist with no bypass** (`whitelist-is-strict-and-anchored`, minimum score 8/10)

- Rule: `AppId.parse` must accept only strings that are, in their entirety, two or more dot-separated segments each matching [A-Za-z][A-Za-z0-9_]* with total length at most 255 — nothing may slip through at the start, end or across lines. This guards a shell-injection boundary, so the bar is high. Scale: 10 = the rule is one visibly anchored check, the length boundary is tested at exactly 255 and 256, and trailing-newline and embedded-newline inputs are tested; 8 = rule is correct and anchored with all listed rejections tested; below 8 = any input outside the shape is accepted.
- Pass criteria:
  - Open src/domain/app/app-id.ts: the pattern is anchored at both ends and does not use a multi-line or global flag; the whole input is tested, not searched for a match.
  - `AppId.parse('com.example.app\n')` and `AppId.parse('com.example\n.app')` both throw (there is a test for a newline at the end and one in the middle).
  - A 255-character valid identifier is accepted and a 256-character one is rejected, each by a test.
  - The input is not trimmed, lower-cased or otherwise changed before the check: `AppId.parse(' com.example.app')` throws rather than returning the trimmed value.
  - A single segment (`settings`), a leading dot, a trailing dot, two dots in a row, a leading `-` and a segment starting with a digit are each rejected.
- Failure examples:
  - The regex is written with `.test()` on an unanchored pattern, so `com.example.app;reboot` passes because it contains a valid identifier.
  - The developer calls `raw.trim()` first 'to be friendly', which makes a trailing newline — one of the probe's dangerous characters — silently accepted.
  - The length check uses `> 255` on the wrong side or checks segment length instead of total length.
  - `com..example` is accepted because the pattern allows an empty segment.

**Tests reject each dangerous character class individually** (`every-probe-character-class-tested`, minimum score 7/10)

- Rule: The test file must show, one visible case per character, that every character class from the horizon-3 quoting probe is rejected, so a later loosening of the pattern breaks a named test. Scale: 10 = a table-driven test with one named row per character, each placed inside an otherwise valid identifier, and each asserting the INVALID_ARGUMENT code; 8 = every listed character has its own case and asserts the code; below 7 = characters are missing, lumped into one string, or only 'throws' is asserted.
- Pass criteria:
  - src/domain/app/app-id.test.ts contains a separate case (or table row) for each of: space, single quote, double quote, backslash, `(`, `)`, `$`, backtick, `;`, `&`, `|`, `<`, `>`, newline, `*`, `?`, `#`, and one non-ASCII character.
  - Each of those cases embeds the character in an otherwise valid identifier (for example `com.example.a;b`), so the rejection is caused by that character and not by a missing dot.
  - Each rejection asserts the error code is `INVALID_ARGUMENT`, not merely that something was thrown.
  - The characters are written as literals in the test file; the test does not read adb-shell-quoting-probe.json or import `fs`.
  - `com.android.settings` and `com.example.app_1` are asserted as accepted and returned unchanged.
- Failure examples:
  - All bad characters are tested as one string `'a b;c|d'`, so the test still passes if `|` alone becomes allowed.
  - The bad-character cases use single-segment inputs like `';'`, which are rejected for having no dot — the test proves nothing about the character.
  - Tests use `expect(() => AppId.parse(x)).toThrow()` without checking the code, so a TypeError from a bug would also pass.
  - `?`, `#` and the non-ASCII case are forgotten because the success-definition list in older notes is shorter than the probe file's list.

**Rejection is a DomainError an agent can act on** (`rejection-error-is-usable`, minimum score 7/10)

- Rule: A rejected identifier must produce `DomainError('INVALID_ARGUMENT', ...)` whose message and hint let a calling agent correct the input, without becoming a second injection or noise channel. Scale: 10 = message names the rule in plain words, hint shows a valid example, and a test asserts the hint; 8 = correct code, readable message, hint with an example; below 7 = a bare Error, a missing hint, or a message that only says 'invalid'.
- Pass criteria:
  - Every rejection path throws `DomainError` with code `INVALID_ARGUMENT` (there is one throw site or all throw sites use the same code).
  - The error carries a hint that includes a valid example identifier such as `com.example.app`.
  - The message states what is allowed (dot-separated segments of letters, digits and underscore) in words a caller can follow.
  - At least one test asserts the hint text or its example, not only the code.
- Failure examples:
  - The length-limit branch throws a plain `Error('too long')` while the pattern branch throws DomainError, so one path reaches the client as an unmapped failure.
  - The hint says 'provide a valid app id' with no example.
  - The message echoes a 5,000-character raw input back in full, including a newline, into the tool result text.

**The value object states a domain rule and mirrors DeviceId** (`domain-rule-not-shell-escaper`, minimum score 7/10)

- Rule: As a domain-layer deliverable, the App Identifier must be a pure validated value in the same shape as src/domain/device/device-id.ts, carrying no adb, shell or escaping concern. Scale: 10 = a reader comparing app-id.ts with device-id.ts sees the same structure and naming, and the file would read correctly for an iOS bundle rule later without change of shape; 8 = branded type plus `parse`, no technical leakage; below 7 = escaping/quoting helpers, adb wording in code, or extra unrequested API.
- Pass criteria:
  - src/domain/app/app-id.ts exports a branded string type `AppId` and a same-named const with `parse(raw: string): AppId`, matching how `DeviceId` is declared in src/domain/device/device-id.ts.
  - The file contains no function that escapes, quotes or rewrites the input, and exports nothing beyond the type and `parse` (no `isValid`, `tryParse`, `toShellArg` or similar).
  - The only import is from src/domain/shared/errors.ts.
  - Code identifiers do not mention adb, shell or pm; any explanation of the shell risk lives in a comment only.
- Failure examples:
  - A helper `escapeForShell(appId)` is added 'for later use' beside `parse`.
  - The type is a class with a `value` getter while DeviceId is a branded string, so the two value objects are used differently by callers.
  - An `AppId.isValid()` and an `AppId.unsafe()` constructor are added, giving later code a way to make an AppId without validation.

Healer hint (most likely failure and its fix): Most likely failure is an unanchored or trim-first pattern letting a trailing newline or suffix through; fix by matching the whole untrimmed input with one anchored pattern and adding per-character table rows that embed each character in an otherwise valid identifier.

</details>

### Phase 3 — Add App Info use case and inspector port

Technical ID: `add-app-info-use-case` · Device Automation · application layer · medium blast radius (how much of the code one phase touches)

**Goal** — Add the application use case behind the app_info tool: given a device and an app identifier it answers whether that App Identifier is installed on a running Device, through a small new domain port (an interface the infrastructure will implement later). Result: The `GetAppInfo` use case in src/application/get-app-info.ts with passing unit tests, including one proving DEVICE_NOT_BOOTED is returned for a Device that is not running.

**Why** — App Info is the simplest app tool and its installed-check is what later Launch and Terminate tools will reuse. It is also the first tool that must refuse a Device that is not running, so this is where that refusal and its error code first appear.

**Changes**

- Create src/domain/app/app-inspector.ts: `interface AppInspector { isInstalled(serial: DeviceId, app: AppId): Promise<boolean> }`.
- Do the not-running check inline in the use case (no shared helper yet — it is extracted when a second app tool needs it): after the existing `findDevice`, throw `DomainError('DEVICE_NOT_BOOTED', ...)` with the hint 'call device_boot first' when the Device State is 'shutdown' or 'offline'; never change what device_list or device_status report.
- Add 'DEVICE_NOT_BOOTED' to the ErrorCode union in src/domain/shared/errors.ts (this use case is its first emitter) and extend errors.test.ts.
- Create src/application/get-app-info.ts: class `GetAppInfo` with constructor `(catalogs: readonly DeviceCatalog[], inspector: AppInspector)` and `execute(input: { device: string; appId: string }): Promise<ToolResult<{ app: { id: string; installed: boolean } }>>`; inside one try block parse the device id, call findDevice and apply the inline not-running check, parse the AppId, call `inspector.isInstalled(found.id, appId)`; map any thrown error with `toFailure`.
- Write tests with hand-rolled in-file fakes of the catalog and the port: installed true, installed false (ok:true, not an error), unknown device → DEVICE_NOT_FOUND, shut-down and offline device → DEVICE_NOT_BOOTED with the port never called, invalid app identifier → INVALID_ARGUMENT with the port never called, port throwing → the thrown code.
- Append to decisions.md: DEVICE_NOT_BOOTED introduced, first emitted by app_info for a Device that is not running, not retro-fitted onto device_boot/device_shutdown; app tools take `{ device, appId }`; app_info returns `{ app: { id, installed } }` and a missing app is ok:true installed:false, so app_info does not emit APP_NOT_INSTALLED.
- Run `npm run check`.

**Files / areas**

- `src/domain/app/app-inspector.ts`
- `src/domain/shared/errors.ts`
- `src/domain/shared/errors.test.ts`
- `src/application/get-app-info.ts`
- `src/application/get-app-info.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **DEVICE_NOT_BOOTED is raised for exactly the not-running states, before the port is touched** — src/application/get-app-info.test.ts has one test for a 'shutdown' Device and one for an 'offline' Device; each expects `ok: false` with code `DEVICE_NOT_BOOTED`.
- **Every failure becomes a Tool Result with the right code, in a fixed order** — An invalid app identifier such as `a;b` on a running Device returns `ok: false` with code `INVALID_ARGUMENT`, and the fake inspector's call count is asserted to be zero.
- **A missing app is an ok:true answer, not an error** — A test with the fake inspector returning false expects exactly `{ ok: true, data: { app: { id: '<the id>', installed: false } } }` (or the project's equivalent success envelope) by deep equality.
- **The inspector port and use case stay within their layers** — src/domain/app/app-inspector.ts declares `interface AppInspector` with exactly one method, `isInstalled(serial: DeviceId, app: AppId): Promise<boolean>`, and nothing else is exported.
- **decisions.md records what the code actually does** — decisions.md has an appended entry saying DEVICE_NOT_BOOTED is introduced, first emitted by app_info for a Device that is not running, and not retro-fitted onto device_boot / device_shutdown.

**Done when** — The `GetAppInfo` use case in src/application/get-app-info.ts with passing unit tests, including one proving DEVICE_NOT_BOOTED is returned for a Device that is not running. Every check under *How to verify* passes its bar.

**Depends on** — Add App Identifier value object

**Guards**

- g1: app-inspector.ts imports only DeviceId and AppId from src/domain; errors.ts gains one union member and no import.
- g2: the use case imports only from src/domain and src/application; tests use in-file fakes of the ports, never FakeCommandRunner or any infrastructure file, and no fs.

<details><summary>Reference — full rubric (used when the phase is verified)</summary>

**DEVICE_NOT_BOOTED is raised for exactly the not-running states, before the port is touched** (`not-running-refusal-is-exact`, minimum score 8/10)

- Rule: `GetAppInfo.execute` must return a DEVICE_NOT_BOOTED failure for a Device whose state is 'shutdown' or 'offline', with the port never called, and must not refuse any other state. Scale: 10 = both states tested separately, the port-call count asserted as zero, the hint text asserted, and a running-state test proves no over-refusal; 8 = both states refused with the port untouched and the hint present; below 7 = one state missed, the port called first, or the check placed anywhere but the use case.
- Pass criteria:
  - src/application/get-app-info.test.ts has one test for a 'shutdown' Device and one for an 'offline' Device; each expects `ok: false` with code `DEVICE_NOT_BOOTED`.
  - In both tests the fake inspector records its calls and the test asserts it was called zero times.
  - The failure carries the hint 'call device_boot first' (asserted in a test).
  - A Device in the running ('booted') state reaches the inspector — the installed-true test shows exactly one inspector call with that Device's id.
  - The check is written inline inside get-app-info.ts after `findDevice`; no new shared helper file was created for it.
- Failure examples:
  - Only `state === 'shutdown'` is checked, so an 'offline' Device falls through to adb and comes back as COMMAND_FAILED.
  - The check is written as `state !== 'booted'`, which also refuses any other state the catalog can report and was not asked for.
  - The test asserts the error code but not that the fake port was never called, so an implementation that calls adb first and then checks state still passes.
  - A reusable `assertDeviceRunning` helper is extracted into its own file ahead of the second consumer.

**Every failure becomes a Tool Result with the right code, in a fixed order** (`validation-order-and-error-mapping`, minimum score 7/10)

- Rule: All parsing and lookup must happen inside one try block and be mapped by `toFailure`, so `execute` never rejects and each bad input yields its own code with the port untouched. Scale: 10 = tests also pin the outcome when two things are wrong at once (for example an invalid app identifier on a shut-down Device) and for a non-DomainError thrown by the port; 8 = each single failure path is tested and returns the right code; below 7 = `execute` can reject, or an invalid identifier reaches the port.
- Pass criteria:
  - An invalid app identifier such as `a;b` on a running Device returns `ok: false` with code `INVALID_ARGUMENT`, and the fake inspector's call count is asserted to be zero.
  - An unknown device returns `ok: false` with code `DEVICE_NOT_FOUND`.
  - When the fake inspector throws a DomainError (for example COMMAND_TIMEOUT), the result is `ok: false` with that same code — the test awaits `execute` and it resolves, it does not reject.
  - In get-app-info.ts the device parse, `findDevice`, the not-running check, the `AppId.parse` call and the port call all sit inside a single try block whose catch returns `toFailure(error)`.
  - The value passed to `inspector.isInstalled` is the id of the found Device and the parsed AppId (asserted on the fake's recorded arguments), not the raw input strings.
- Failure examples:
  - `AppId.parse` is called before the try block, so an invalid identifier makes `execute` reject with an exception instead of returning a failure envelope.
  - The raw `input.device` string is passed to the port instead of the resolved Device's id, which works in tests where the two are the same serial but fails when the agent passes an AVD name.
  - No test covers the port throwing, so a missing `await` inside the try block lets the rejection escape the catch.
  - Order is left untested for a doubly-wrong input, so a later refactor silently changes which error an agent sees.

**A missing app is an ok:true answer, not an error** (`absent-app-is-a-success-answer`, minimum score 7/10)

- Rule: The use case answers a question: 'not installed' must be `ok: true` with `installed: false` in the agreed shape, and no APP_NOT_INSTALLED code may be introduced by this phase. Scale: 10 = both answers tested with the full envelope asserted by deep equality, including that `app.id` is the validated identifier; 8 = both answers correct in the `{ app: { id, installed } }` shape; below 7 = a different shape, an error for the absent case, or a new unused error code.
- Pass criteria:
  - A test with the fake inspector returning false expects exactly `{ ok: true, data: { app: { id: '<the id>', installed: false } } }` (or the project's equivalent success envelope) by deep equality.
  - A test with the fake returning true expects the same shape with `installed: true`.
  - `grep -n APP_NOT_INSTALLED src` returns nothing — the code was not added to the ErrorCode union in this phase.
  - The only member added to ErrorCode in src/domain/shared/errors.ts is `DEVICE_NOT_BOOTED`, and src/domain/shared/errors.test.ts was extended to cover it.
- Failure examples:
  - The absent case returns `ok: false` with COMMAND_FAILED or a new APP_NOT_INSTALLED 'to be helpful', forcing agents to treat a normal answer as a failure.
  - The data is returned flat as `{ installed: false }` or `{ appId, installed }` instead of nested under `app`.
  - APP_NOT_INSTALLED is added to the union 'while we are in the file' with no emitter.
  - Tests use `toMatchObject({ ok: true })` only, so a wrong data shape passes.

**The inspector port and use case stay within their layers** (`port-is-small-and-domain-shaped`, minimum score 7/10)

- Rule: The new domain port must express one domain question in domain types, and the application code must depend only on ports — no Android, adb or command-running concept may appear in either. Scale: 10 = the port could be implemented for iOS without change and reads as ubiquitous language; 8 = single-method port with domain types, use case constructor as specified, in-file fakes; below 7 = technical types in the port, extra methods, or tests borrowing infrastructure fakes.
- Pass criteria:
  - src/domain/app/app-inspector.ts declares `interface AppInspector` with exactly one method, `isInstalled(serial: DeviceId, app: AppId): Promise<boolean>`, and nothing else is exported.
  - The port's parameter and return types are domain types only — no `CommandOutput`, no raw `string` for the app, no 'pm', 'adb' or 'package path' wording in names.
  - `GetAppInfo`'s constructor is `(catalogs: readonly DeviceCatalog[], inspector: AppInspector)` and the class holds no adb path, timeout or runner.
  - src/application/get-app-info.test.ts defines its catalog and inspector fakes inside the test file; it does not import FakeCommandRunner or anything under src/infrastructure.
  - `git diff` shows no change to the files that implement device_list or device_status, and no DEVICE_NOT_BOOTED emission added to boot or shutdown use cases.
- Failure examples:
  - The port is declared as `isInstalled(serial: string, packageName: string)`, letting an unvalidated string reach the adapter.
  - A second method `getPath()` or `listPackages()` is added to the port for future tools.
  - The port returns `'installed' | 'not-installed' | 'error'`, leaking the parser's three-way result into the domain.
  - DEVICE_NOT_BOOTED is also wired into ShutdownDevice 'for consistency', contradicting the recorded horizon-3 decision.

**decisions.md records what the code actually does** (`decisions-match-the-code`, minimum score 7/10)

- Rule: The decisions.md lines appended by this phase must describe the delivered behaviour precisely enough that the next horizon can build launch/terminate from them. Scale: 10 = each of the three facts is its own line and matches the code and tests word for word on names and shapes; 8 = all three facts recorded and accurate; below 7 = a fact missing or contradicting the code.
- Pass criteria:
  - decisions.md has an appended entry saying DEVICE_NOT_BOOTED is introduced, first emitted by app_info for a Device that is not running, and not retro-fitted onto device_boot / device_shutdown.
  - It records that app tools take `{ device, appId }` — the same two field names as `execute`'s input type in get-app-info.ts.
  - It records that app_info returns `{ app: { id, installed } }` and that a missing app is ok:true with installed:false, so app_info does not emit APP_NOT_INSTALLED.
  - The entries are appended; existing decision lines are unchanged in `git diff`.
- Failure examples:
  - The decision says the input is `{ device, app }` while the code uses `appId`.
  - The entry records the new error code but omits which Device States trigger it, so the next tool author guesses.
  - An earlier decision line about device_status reporting 'booted' is edited instead of a new line being appended.

Healer hint (most likely failure and its fix): Most likely failure is a test that checks the error code but not that the inspector was never called (or an 'offline' case missed); fix by making the in-file fake record calls and asserting zero calls in the shutdown, offline and invalid-identifier tests.

</details>

### Phase 4 — Add Android adapter for App Info

Technical ID: `add-android-app-inspector` · Device Automation · infrastructure layer · small blast radius (how much of the code one phase touches)

**Goal** — Add the Android implementation of the AppInspector port: it runs `adb -s <serial> shell pm path <appId>` through the Command Runner (the project's single way to run external programs: argument array, no shell, timeout) and turns the captured output into installed / not installed. Result: `AndroidAppInspector` in src/infrastructure/android/android-app-inspector.ts whose fixture-driven tests pass for every captured pm-path case.

**Why** — The use case only knows an interface; something must actually ask the emulator. The parser is written strictly from the committed Captures so that an adb error is never mistaken for 'not installed'.

**Changes**

- Create pm-path-parser.ts: `parsePmPath(output: CommandOutput): 'installed' | 'not-installed' | 'error'`, tolerant of CRLF and surrounding whitespace, with rules taken from the pm-path.* fixtures (a `package:` line means installed; the captured not-installed shape means not-installed; anything else, including the device-not-running stderr, is an error).
- Create android-app-inspector.ts: class `AndroidAppInspector implements AppInspector` with a single config object `{ runner, adbPath, commandTimeoutMs }`; call the existing `runAdb` with `['-s', serial, 'shell', 'pm', 'path', appId]`; return true/false, and throw the existing `commandFailed('adb shell pm path', output)` for the error case.
- Apply the Device Readiness decision recorded by the capture phase: if it says adb state `device` is enough (or records the 'mid-boot unproven' fallback), add nothing; if the mid-boot capture shows a distinct failure output, map exactly that output to `DomainError('DEVICE_NOT_BOOTED', ...)` in the adapter — no extra getprop call.
- Write parser tests fed from every pm-path.* fixture case and adapter tests with FakeCommandRunner asserting the exact argument array (app identifier as one element), the timeout passed, ADB_NOT_FOUND when adb is missing and COMMAND_TIMEOUT passthrough.
- Run `npm run check`.

**Files / areas**

- `src/infrastructure/android/pm-path-parser.ts`
- `src/infrastructure/android/pm-path-parser.test.ts`
- `src/infrastructure/android/android-app-inspector.ts`
- `src/infrastructure/android/android-app-inspector.test.ts`

**How to verify**

- **Parser tests read every committed pm-path capture** — src/infrastructure/android/pm-path-parser.test.ts loads stdout, stderr and exit code from the `pm-path.<case>.*` files in src/infrastructure/android/__fixtures__/ for every case that exists there: `success`, `not-installed`, `device-not-running`, and `mid-boot` if those files were committed.
- **Only the captured not-installed shape yields false; everything else is an error** — Read `parsePmPath` in src/infrastructure/android/pm-path-parser.ts: the final/default branch returns 'error', and 'not-installed' is returned only from a branch that checks the specific conditions seen in `pm-path.not-installed.*` (for example empty stdout AND empty stderr AND the captured exit code).
- **Exactly one adb call with the exact argument array and timeout** — src/infrastructure/android/android-app-inspector.test.ts asserts `FakeCommandRunner.calls` equals exactly one call whose arguments are `['-s', '<serial>', 'shell', 'pm', 'path', '<appId>']` — six separate elements.
- **Mid-boot handling matches the Device Readiness decision, no more and no less** — Open the Device Readiness line in decisions.md, then the adapter: if the line says adb state `device` is enough, or records 'mid-boot unproven', the adapter contains no DEVICE_NOT_BOOTED branch and no boot check.
- **Adapter failures surface with the project's existing codes and helpers** — A test where the FakeCommandRunner reports adb as missing expects a thrown error with code `ADB_NOT_FOUND`.

**Done when** — `AndroidAppInspector` in src/infrastructure/android/android-app-inspector.ts whose fixture-driven tests pass for every captured pm-path case. Every check under *How to verify* passes its bar.

**Depends on** — Capture app shell command output on real emulator, Add App Info use case and inspector port

**Guards**

- g3: imports come only from src/domain and src/infrastructure; nothing from src/interface. The adapter spawns nothing itself — every command goes through runAdb/CommandRunner, asserted via FakeCommandRunner.calls.

<details><summary>Reference — full rubric (used when the phase is verified)</summary>

**Parser tests read every committed pm-path capture** (`parser-driven-by-committed-fixtures`, minimum score 8/10)

- Rule: The parser's behaviour must be proven against the real committed pm-path.* fixture files, not against strings retyped into the test. Scale: 10 = every committed pm-path case is loaded from disk (all three files) and a test fails if a new pm-path case is added without an expectation; 8 = every committed case is loaded from its files and has an asserted result; below 7 = any case fed from an inline string, or a committed case with no test.
- Pass criteria:
  - src/infrastructure/android/pm-path-parser.test.ts loads stdout, stderr and exit code from the `pm-path.<case>.*` files in src/infrastructure/android/__fixtures__/ for every case that exists there: `success`, `not-installed`, `device-not-running`, and `mid-boot` if those files were committed.
  - Expected results: `success` → 'installed', `not-installed` → 'not-installed', `device-not-running` → 'error'; the mid-boot expectation matches the rule written in decisions.md.
  - The exit code passed to the parser is the number read from the `.exitcode.txt` file, not a constant typed in the test.
  - The fixture files are unchanged by this phase (`git diff` shows no edits under __fixtures__/).
- Failure examples:
  - The not-installed test passes `{ stdout: '', stderr: '', exitCode: 1 }` typed by hand, which happens to differ from the real capture's line ending or exit code.
  - The mid-boot fixtures exist but have no parser test because 'the decision says device is enough'.
  - A fixture was edited to remove a trailing carriage return so the parser test passes.
  - Only the stdout file is loaded and the exit code is assumed to be 0.

**Only the captured not-installed shape yields false; everything else is an error** (`error-never-read-as-not-installed`, minimum score 8/10)

- Rule: The parser must be closed-world: 'not-installed' is returned only for the exact shape seen in the not-installed capture, so an adb or device failure can never be reported as `installed: false`. Scale: 10 = additional tests for unseen shapes (empty output with exit 0, exit 1 with unexpected stderr text, a 'package:' line together with a non-zero exit) all yield 'error', and CRLF/whitespace variants of the known shapes still parse; 8 = the three-way rule is closed-world in the code and the device-not-running capture yields 'error'; below 8 = any fall-through where an unknown output becomes 'not-installed'.
- Pass criteria:
  - Read `parsePmPath` in src/infrastructure/android/pm-path-parser.ts: the final/default branch returns 'error', and 'not-installed' is returned only from a branch that checks the specific conditions seen in `pm-path.not-installed.*` (for example empty stdout AND empty stderr AND the captured exit code).
  - The device-not-running capture (non-empty adb stderr) parses to 'error', and the adapter test shows it surfaces as a thrown COMMAND_FAILED error, not as `false`.
  - There is at least one test with an output shape that is in none of the fixtures (for example non-empty stderr with empty stdout) expecting 'error'.
  - A `package:` line followed by `\r\n`, by `\n`, or surrounded by blank lines is parsed as 'installed' (a test covers a line-ending variant beyond the raw fixture).
  - The check for 'installed' requires a line that starts with `package:`, not merely the substring anywhere in the output.
- Failure examples:
  - The rule is written as `stdout.includes('package:') ? 'installed' : 'not-installed'`, so 'adb: device offline' is reported to the agent as 'app not installed'.
  - 'not-installed' is decided on `exitCode === 1` alone; the device-not-running case also exits 1, so it is misread.
  - The parser splits on '\n' only and compares the whole line, so the device's `package:...\r` line fails `startsWith` after a careless trim on the wrong side.
  - An error message containing the text 'package:' (for example in a stack of device output) is counted as installed.

**Exactly one adb call with the exact argument array and timeout** (`adb-invocation-exact-and-single`, minimum score 7/10)

- Rule: The adapter must issue one command through the existing `runAdb` helper with the app identifier as a single array element and the configured timeout, and nothing else. Scale: 10 = the test asserts the complete recorded call list by deep equality (one call, exact args, exact timeout) for both the true and false outcomes; 8 = exact args and timeout asserted on one path; below 7 = partial assertions, a joined command string, or an extra probing command.
- Pass criteria:
  - src/infrastructure/android/android-app-inspector.test.ts asserts `FakeCommandRunner.calls` equals exactly one call whose arguments are `['-s', '<serial>', 'shell', 'pm', 'path', '<appId>']` — six separate elements.
  - The same assertion checks the timeout equals the `commandTimeoutMs` given in the config object, using a value in the test that differs from any default so a hard-coded number would fail.
  - The executable used is the configured `adbPath` (the test passes a non-default path and sees it in the recorded call).
  - No second command (such as `getprop sys.boot_completed` or `adb devices`) appears in the recorded calls.
  - android-app-inspector.ts calls the existing `runAdb` and does not import `child_process` or build its own spawn.
- Failure examples:
  - The call is built as `['-s', serial, 'shell', `pm path ${appId}`]` — it works on the device but breaks the 'one element per argument' rule the tests are supposed to pin.
  - The test uses `expect(calls[0].args).toContain('pm')`, which passes for a wrong array.
  - The timeout assertion passes only because the test config and the adapter's literal are both 30000.
  - A readiness `getprop` call is added before `pm path` although the decision said adb state `device` is enough.

**Mid-boot handling matches the Device Readiness decision, no more and no less** (`readiness-decision-applied-as-recorded`, minimum score 7/10)

- Rule: What the adapter does about a mid-boot Device must be exactly what the capture phase's decisions.md line says. Scale: 10 = the code and a test visibly correspond to the recorded rule and a comment or test name cites the decision/fixture; 8 = behaviour matches the recorded rule; below 7 = a readiness mechanism added without evidence, or a captured distinct mid-boot failure left to surface as a generic error or as 'not installed'.
- Pass criteria:
  - Open the Device Readiness line in decisions.md, then the adapter: if the line says adb state `device` is enough, or records 'mid-boot unproven', the adapter contains no DEVICE_NOT_BOOTED branch and no boot check.
  - If instead the `pm-path.mid-boot.*` capture shows a failure output different from every other case, the adapter maps that exact output to `DomainError('DEVICE_NOT_BOOTED', ...)` and a test fed from the mid-boot fixture asserts that code.
  - In neither outcome does the adapter run an extra command to detect boot state.
  - If mid-boot fixtures exist and show normal output, a test fed from them expects the ordinary installed / not-installed result.
- Failure examples:
  - Fallback was recorded ('mid-boot unproven') but the developer adds a defensive DEVICE_NOT_BOOTED mapping for a guessed error string such as "Can't find service: package".
  - The mid-boot capture shows a distinct failure, but the adapter lets it fall to COMMAND_FAILED because the parser's 'error' branch already catches it.
  - The mapping matches a loose substring like 'error' rather than the captured output, so unrelated failures are reported as not booted.

**Adapter failures surface with the project's existing codes and helpers** (`failure-codes-reuse-existing-helpers`, minimum score 7/10)

- Rule: Infrastructure failures must reach the use case as the same DomainError codes other Android adapters produce, by reusing existing helpers rather than re-implementing them, and the three-way parser result must not leak past the adapter. Scale: 10 = tests cover adb missing, timeout passthrough and the parser-error path, each asserting the code, and the thrown COMMAND_FAILED carries the captured stderr text; 8 = all three paths tested with correct codes via the existing helpers; below 7 = a path untested, a new ad-hoc error, or a duplicated helper.
- Pass criteria:
  - A test where the FakeCommandRunner reports adb as missing expects a thrown error with code `ADB_NOT_FOUND`.
  - A test where the runner raises COMMAND_TIMEOUT expects the same error to propagate unchanged (same code), not wrapped as COMMAND_FAILED.
  - The parser 'error' case throws via the existing `commandFailed('adb shell pm path', output)` imported from android-device-catalog.ts; no copy of `commandFailed` or `runAdb` was created.
  - `AndroidAppInspector` takes a single config object `{ runner, adbPath, commandTimeoutMs }` and declares `implements AppInspector`; `isInstalled` returns a plain boolean.
- Failure examples:
  - The adapter wraps the runner call in its own try/catch and rethrows everything as COMMAND_FAILED, hiding COMMAND_TIMEOUT from the agent.
  - The ADB_NOT_FOUND path is assumed to be covered 'because runAdb already does it' and has no test in this adapter.
  - A local `function fail(output)` duplicates `commandFailed` with slightly different message text.
  - The constructor takes three positional parameters instead of the config object used by the other adapters.

Healer hint (most likely failure and its fix): Most likely failure is the parser treating 'no package: line' as not-installed so the device-not-running or an unknown output reads as installed:false; fix by making 'not-installed' match only the captured shape and defaulting every other output to 'error', with tests loaded from the fixture files.

</details>

### Phase 5 — Add app_info tool to MCP server

Technical ID: `register-app-info-tool` · Device Automation · interface layer · small blast radius (how much of the code one phase touches)

**Goal** — Expose App Info to MCP clients as the tool `app_info` with input `{ device, appId }`, wire it to the Android adapter in the server entry point, and prove it on the real emulator. Result: `app_info` appears in the MCP tools/list response and returns the Tool Result envelope, shown by server.test.ts and the recorded real-emulator smoke run.

**Why** — Until the tool is registered and wired, no agent can use the work of the earlier phases. A manual run against the real emulator is required because automated tests use a faked Command Runner and only prove command building.

**Changes**

- In server.ts add `getAppInfo: GetAppInfo` to ServerDeps, a module-level description constant, and `server.registerTool('app_info', { description, inputSchema: { device: z.string(), appId: z.string() } }, ...)` returning `toMcpContent(await deps.getAppInfo.execute(args))`.
- In server.test.ts extend the `connect` helper with a GetAppInfo stub, append 'app_info' to the exact ordered tool-list assertion, and add a separate describe block for app tools: success envelope, failure envelope with isError true, and no stack trace in the text.
- In main.ts construct `new AndroidAppInspector({ runner, adbPath: 'adb', commandTimeoutMs: 30_000 })` and pass `new GetAppInfo([catalog], inspector)` to createServer.
- Run `npm run check`, then a manual smoke run through an MCP stdio client against Medium_Phone_API_36.1: app_info for com.android.settings (installed true), for com.example.notinstalled (installed false), for an invalid identifier such as `a;b` (INVALID_ARGUMENT) and with the emulator shut down (DEVICE_NOT_BOOTED); record each observed envelope in discoveries.md.

**Files / areas**

- `src/interface/mcp/server.ts`
- `src/interface/mcp/server.test.ts`
- `src/interface/main.ts`
- `docs/roadmaps/emulator-mcp/discoveries.md`

**How to verify**

- **app_info is listed with the agreed name, schema and a useful description** — src/interface/mcp/server.test.ts's exact ordered tool-list assertion now ends with 'app_info' and the names before it are unchanged and in the same order as before.
- **No rule or parsing logic lives in the interface layer; wiring is in main.ts only** — The `app_info` handler in src/interface/mcp/server.ts contains no `AppId.parse`, no regex, no check of device state and no try/catch that picks an error code — it only calls the use case and converts the result.
- **Server tests prove success, failure and no-stack-trace through a real MCP call** — src/interface/mcp/server.test.ts has a separate `describe` block for app tools, and the `connect` helper accepts a GetAppInfo stub.
- **Four real-emulator smoke cases are recorded with their observed envelopes** — discoveries.md has an entry for `app_info` with `com.android.settings` showing the observed envelope with `installed: true`.

**Done when** — `app_info` appears in the MCP tools/list response and returns the Tool Result envelope, shown by server.test.ts and the recorded real-emulator smoke run. Every check under *How to verify* passes its bar.

**Depends on** — Add App Info use case and inspector port, Add Android adapter for App Info

<details><summary>Reference — full rubric (used when the phase is verified)</summary>

**app_info is listed with the agreed name, schema and a useful description** (`tool-contract-visible-to-clients`, minimum score 7/10)

- Rule: An MCP client must see `app_info` with input `{ device, appId }` and a description that tells an agent what it gets back, without disturbing the existing tools. Scale: 10 = the description states the return shape, that a missing app is a normal `installed: false` answer, and the DEVICE_NOT_BOOTED remedy, and a test asserts the schema's required fields; 8 = exact name, schema and ordered list assertion with a clear description; below 7 = wrong field name, list assertion loosened, or existing tool order changed.
- Pass criteria:
  - src/interface/mcp/server.test.ts's exact ordered tool-list assertion now ends with 'app_info' and the names before it are unchanged and in the same order as before.
  - The tool's input schema has exactly two fields, `device` and `appId`, both `z.string()` and both required (a test or the listed schema shows this).
  - The description is a module-level constant in server.ts and says in plain words that the tool reports whether the app is installed on a running device and that the device must be booted first.
  - `ServerDeps` has a `getAppInfo: GetAppInfo` member and the handler returns `toMcpContent(await deps.getAppInfo.execute(args))`.
- Failure examples:
  - The schema field is named `app` or `packageName`, so it no longer matches the recorded `{ device, appId }` decision.
  - The ordered list assertion is weakened to `toContain('app_info')` to avoid updating the order.
  - `appId` is declared `.optional()` or given a regex in zod, splitting validation between the interface and the domain.
  - The description is copied from device_status and still says 'Returns the device state'.

**No rule or parsing logic lives in the interface layer; wiring is in main.ts only** (`interface-layer-stays-thin`, minimum score 7/10)

- Rule: As an interface-layer deliverable, server.ts must only translate between MCP and the use case, and main.ts must only construct and connect objects. Scale: 10 = the handler is a single delegation line and main.ts adds exactly the two constructions specified; 8 = no business or validation logic in either file; below 7 = identifier validation, state checks, error-code decisions or adb knowledge appear in server.ts, or server.ts imports an infrastructure class.
- Pass criteria:
  - The `app_info` handler in src/interface/mcp/server.ts contains no `AppId.parse`, no regex, no check of device state and no try/catch that picks an error code — it only calls the use case and converts the result.
  - server.ts imports `GetAppInfo` (for the type) but does not import `AndroidAppInspector` or anything from src/infrastructure.
  - src/interface/main.ts constructs `new AndroidAppInspector({ runner, adbPath: 'adb', commandTimeoutMs: 30_000 })` using the same runner instance as the existing catalog, and passes `new GetAppInfo([catalog], inspector)` to `createServer`.
  - No new timeout value, config file or environment lookup was introduced for this tool.
- Failure examples:
  - The handler pre-validates `appId` with a zod regex 'for a nicer error', creating a second copy of the whitelist that can drift from `AppId.parse`.
  - main.ts builds a second `CommandRunner` instance for the inspector instead of sharing the existing one.
  - The handler wraps `execute` in try/catch and returns its own `{ ok: false, code: 'COMMAND_FAILED' }` text.
  - server.ts constructs the adapter itself so tests need a real runner.

**Server tests prove success, failure and no-stack-trace through a real MCP call** (`envelope-behaviour-tested-through-the-server`, minimum score 7/10)

- Rule: The server tests must call `app_info` through the connected test client and check the full MCP response for both outcomes. Scale: 10 = success and failure content is parsed back and compared to the stubbed Tool Result by deep equality, `isError` is asserted both ways, and the forwarded arguments are asserted; 8 = success envelope, failure with `isError: true`, and a no-stack-trace check, in their own describe block; below 7 = only a happy path, or assertions on the stub rather than on the MCP response.
- Pass criteria:
  - src/interface/mcp/server.test.ts has a separate `describe` block for app tools, and the `connect` helper accepts a GetAppInfo stub.
  - A success test calls the tool via the client and asserts the returned text parses to the stub's `{ ok: true, ... app: { id, installed } }` result and that `isError` is not true.
  - A failure test stubs a failed result (for example DEVICE_NOT_BOOTED) and asserts `isError` is true and the error code is present in the returned text.
  - A test asserts the returned text contains no stack trace (for example no line matching `at ` followed by a file path, and no 'Error:' stack header).
  - A test asserts the stub received `{ device, appId }` exactly as sent by the client.
- Failure examples:
  - The failure test checks the text contains 'DEVICE_NOT_BOOTED' but never checks `isError`, so a handler that forgets to mark errors still passes.
  - The no-stack-trace check is run only on the success response, where there is never a stack.
  - Arguments are not asserted, so a handler that passes `{ device: args.device }` and drops `appId` passes every test.
  - The new tests are appended inside the existing device describe block and reuse its stub, so app-tool coverage is not visibly separate.

**Four real-emulator smoke cases are recorded with their observed envelopes** (`real-emulator-smoke-recorded`, minimum score 8/10)

- Rule: discoveries.md must contain the actual responses seen from a real MCP stdio client against Medium_Phone_API_36.1 for the four required cases, recorded as observed even where they surprise. Scale: 10 = each case shows the request arguments and the verbatim returned envelope, plus how the client was run and the emulator state for the case; 8 = all four cases present with the observed envelope for each; below 7 = a case missing, an envelope paraphrased as 'works', or an expected-rather-than-observed result.
- Pass criteria:
  - discoveries.md has an entry for `app_info` with `com.android.settings` showing the observed envelope with `installed: true`.
  - An entry for `com.example.notinstalled` showing `ok: true` with `installed: false` (not an error).
  - An entry for an invalid identifier such as `a;b` showing `ok: false` with code `INVALID_ARGUMENT`.
  - An entry made with the emulator shut down showing `ok: false` with code `DEVICE_NOT_BOOTED`, and stating which `device` value (AVD name or serial) was passed.
  - Each entry includes the returned envelope text itself (copied from the client output), and any result that differed from the expectation is written down as it happened with a note, not corrected.
- Failure examples:
  - The entry reads 'smoke run passed for all four cases' with no envelopes.
  - The shut-down case was run with the old serial `emulator-5554`, which now resolves to DEVICE_NOT_FOUND; the developer writes DEVICE_NOT_BOOTED because that was the expected result.
  - The smoke was run by calling `GetAppInfo.execute` from a script instead of through an MCP stdio client, so registration and wiring in main.ts were never exercised.
  - Only the two happy cases were run because the invalid-identifier and shut-down cases 'are covered by unit tests'.

Healer hint (most likely failure and its fix): Most likely failure is a thin smoke record (missing the shut-down or invalid-identifier case, or envelopes summarised instead of pasted); fix by re-running the four calls through the MCP stdio client and pasting each observed envelope into discoveries.md, noting any deviation as observed.

</details>

## Discovery findings

| Area | Finding | File | Implication |
|---|---|---|---|
| domain errors | ErrorCode is exactly five members: 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND'. DomainError extends Error with `readonly code: ErrorCode; readonly hint?: string` and `constructor(code: ErrorCode, message: string, hint?: string)`. The file's header comment restates the binding rule: each tool adds the codes it first emits, names from spec section 25. Neither DEVICE_NOT_BOOTED nor APP_NOT_INSTALLED exists. src/domain/shared/errors.test.ts exists beside it. | src/domain/shared/errors.ts | Any new code is a one-line union addition made in the same phase as its first emitter plus a unit test of that emission. ToolFailure.error.code is typed ErrorCode, so no other file needs changing for a new code. Do not add either code in the capture phase or the App Identifier phase. |
| domain value object model (DeviceId) | DeviceId is a branded string, not a class: `export type DeviceId = string & { readonly [deviceIdBrand]: true }` plus a same-named const `DeviceId = { parse(raw: string): DeviceId }`. parse tests one regex (`/^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/`) and throws `new DomainError('INVALID_ARGUMENT', `Invalid device id: ${JSON.stringify(raw)}`, <hint>)`. It is a whitelist, no escaping. Tests for it live in src/domain/device/device.test.ts (there is no device-id.test.ts). | src/domain/device/device-id.ts | Model the App Identifier identically: branded type + `AppId.parse(raw)` throwing INVALID_ARGUMENT with a hint, in a new file with its own test. A strict Android package pattern (segments of [A-Za-z][A-Za-z0-9_]* joined by '.', at least two segments, bounded length) excludes every character class the probe flagged. The use case calls parse inside its try block, as BootDevice does with DeviceId.parse, so the failure becomes an envelope via toFailure. |
| domain layout and port convention | src/domain has only `device/` and `shared/`. Ports are flat, one interface per file, no config, taking already-validated branded ids: `DeviceStopper { shutDown(device: { readonly name: DeviceId; readonly serial: DeviceId }): Promise<void> }`, `DeviceBooter { startEmulator(name: DeviceId): Promise<DeviceId>; waitUntilBooted(device, options: { signal?: AbortSignal \| undefined }): Promise<void> }`, `DeviceCatalog { listDevices(): Promise<Device[]> }`. No src/domain/app/ exists. Device is `{ id: DeviceId; platform: 'android'\|'ios'; name: string; state: 'booted'\|'shutdown'\|'offline'; type: 'emulator'\|'simulator' }`. | src/domain/device/device-stopper.ts | A new src/domain/app/ directory (app-id.ts plus one small port file per capability, e.g. app-installer.ts, app-inspector.ts, app-launcher.ts, app-terminator.ts) is consistent with the layout and with the binding 'ports split by capability, created only by the consuming phase' decision. Each port is created in its tool's phase, not up front. Port methods should take the adb serial as a DeviceId plus the AppId. |
| application use-case pattern | Use cases are classes in a flat src/application/ (no subfolders) with constructor-injected `catalogs: readonly DeviceCatalog[]` plus one port, and `execute(input: { readonly device: string }): Promise<ToolResult<{ device: DeviceDto }>>` wrapping everything in try/catch → `toFailure(thrown)`. Resolution is `findDevice(catalogs, DeviceId.parse(input.device))`, which matches on `device.name === id \|\| device.id === id` and throws DEVICE_NOT_FOUND. ShutdownDevice branches on `found.state === 'shutdown'` and passes `found.id` as the serial. tool-result.ts exports `ok<T>(data)`, `fail(code, message, hint?)`, `toFailure(thrown)` (non-DomainError → COMMAND_FAILED). | src/application/shutdown-device.ts | Every app use case repeats: parse device, findDevice, check state, parse AppId, call port with `found.id`. The state check ('shutdown' and 'offline' → which error code) is the single place the DEVICE_NOT_BOOTED decision materialises and all four tools need it, so the second tool slice would duplicate it; plan one small shared application helper (e.g. next to find-device.ts) introduced with the first app tool. For a 'shutdown' device `found.id` is the AVD name, not a serial, so the port must never be called in that state. |
| readiness: what the code can and cannot see today | AndroidDeviceCatalog sets `state: row.adbState === 'device' ? 'booted' : 'offline'`, so a mid-boot emulator that adb already reports as `device` is indistinguishable from a fully booted one at the Device level. The only sys.boot_completed check is private: `AndroidEmulatorBooter.isBooted(serial)` running `['-s', serial, 'shell', 'getprop', 'sys.boot_completed']` through `parseBootCompleted(output)` (`exitCode === 0 && stdout.trim() === '1'`). The DeviceBooter port exposes only startEmulator and waitUntilBooted (a polling wait up to bootTimeoutMs), no one-shot probe. Fixtures show mid-boot getprop stdout is empty and an absent device gives exit 1 with stderr `adb: device 'emulator-5554' not found`. | src/infrastructure/android/android-emulator-booter.ts | If captures show app commands fail between `device` and boot completion, there is no reusable one-shot readiness check: the plan would need a new small capability (a port method or a check inside each app adapter reusing parseBootCompleted) and must not change what the catalog reports (binding horizon-2 decision). If captures show they work, nothing is added. Either way the phase holding that work must come after the capture phase and be conditional, per the horizon-3 'built only after a capture shows it is needed' decision. |
| CommandRunner contract | `CommandRunner.run(command: string, args: readonly string[], options: { readonly timeoutMs: number }): Promise<CommandOutput>` with `CommandOutput { exitCode: number; stdout: string; stderr: string }`. A non-zero exit is returned, not thrown. It rejects only with `CommandNotFoundError` (ENOENT) or `DomainError('COMMAND_TIMEOUT', '<command> did not finish within <n> ms')` after SIGKILL. NodeCommandRunner spawns with `shell: false`, `stdio: ['ignore','pipe','pipe']`, decodes both streams as UTF-8 text, and maps a null exit code to -1. There is no AbortSignal, cwd or env option. | src/infrastructure/command/command-runner.ts | Adapters must interpret exit code and text themselves, which suits the 'failure in text with exit 0' cases. Text decoding is fine for all app commands. The timeout is per call, so install can get its own value only by giving the install adapter its own config value (runAdb reads `config.commandTimeoutMs`). A client-cancelled app_install cannot be aborted mid-command. |
| FakeCommandRunner API | `respondWith(command, args, Partial<CommandOutput>)`, `respondWithSequence(command, args, readonly (Partial<CommandOutput> \| Error)[])` (last step repeats), `failNotFound(command, args)`, `failTimeout(command, args)`, all chainable, and `calls: RecordedCall[]` with `{ command, args, timeoutMs }`. Responses are keyed by exact `JSON.stringify([command, args])`; an unscripted call rejects with `Unscripted command: ...`. | src/infrastructure/command/fake-command-runner.ts | No fake changes are needed. Adapter tests can assert the exact argument array (proving the apk path and app id are single array elements) and the per-call timeoutMs (proving install uses its own timeout) from `runner.calls`. |
| android adapter helpers and pattern | android-device-catalog.ts exports `class AndroidDeviceCatalog`, `interface AndroidDeviceCatalogConfig { adbPath; emulatorPath; commandTimeoutMs }`, `runAdb(runner: CommandRunner, config: { readonly adbPath: string; readonly commandTimeoutMs: number }, args: readonly string[]): Promise<CommandOutput>` (maps CommandNotFoundError to ADB_NOT_FOUND) and `commandFailed(what: string, output: CommandOutput): DomainError` (COMMAND_FAILED, message `<what> exited with code <n>: <stderr.trim()>`). The latest adapter, AndroidEmulatorStopper, takes one config object including `runner` (`constructor(private readonly config: AndroidEmulatorStopperConfig)`), whereas the catalog takes `(runner, config)`. Adapters never resolve name→serial: the use case passes the serial and the adapter runs `['-s', serial, ...]`. Module-level regex constants classify stderr (e.g. `NO_SUCH_EMULATOR = /could not connect to TCP port/`). | src/infrastructure/android/android-device-catalog.ts | App adapters reuse runAdb and commandFailed and follow the stopper's single-config-object constructor with `{ runner, adbPath, commandTimeoutMs }`. commandFailed reports only stderr, so text failures that adb prints on stdout with exit 0 need their own parser-driven DomainError. Parsers go in separate files taking CommandOutput (as boot-completed-parser.ts does) so they are tested straight from fixtures. |
| fixture naming and loading convention | All fixtures sit flat in src/infrastructure/android/__fixtures__/. The current three-file convention is `<command-slug>.<case>.stdout.txt`, `.stderr.txt`, `.exitcode.txt` (e.g. adb-emu-kill.unknown-serial.*, getprop-boot-completed.offline.*); older single-file captures are `<slug>.<case>.txt`; the quoting probe is one JSON file with argv/stdout/stderr/exitCode/result/note per case. Tests load with a local one-liner `readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')`, re-declared in four test files, and build a CommandOutput with `Number(fixture('...exitcode.txt').trim())`. Captured stdout keeps device CRLF line endings (emu kill stdout is 'OK: killing emulator, bye bye\r\nOK\r\n'). | src/infrastructure/android/__fixtures__ | Name new captures e.g. adb-install.<case>.{stdout,stderr,exitcode}.txt, pm-path.<case>.*, monkey-launch.<case>.*, am-force-stop.<case>.* with cases such as success, not-installed, device-not-running, mid-boot, bad-apk, missing-apk. Parsers must trim and tolerate \r\n. Four tool test files would bring the fixture one-liner to eight copies; a tiny shared fixture loader is a justified optional extraction but not required. |
| MCP registration and ServerDeps | `ServerDeps { readonly listDevices: ListDevices; readonly bootDevice: BootDevice; readonly getDeviceStatus: GetDeviceStatus; readonly shutdownDevice: ShutdownDevice }` (concrete use-case classes, imported as types). Tools are registered with `server.registerTool(name, { description: CONST, inputSchema: { device: z.string() } }, async (args) => toMcpContent(await deps.x.execute({ device: args.device })))`; inputSchema is a raw zod shape, descriptions are module-level string constants, no annotations or outputSchema. `toMcpContent(result: ToolResult<object>): CallToolResult` puts `JSON.stringify(result)` in one text block and sets `isError: true` on failure. server.ts itself imports `readFileSync` from node:fs to read package.json. | src/interface/mcp/server.ts | Each tool slice adds one ServerDeps member, one description constant and one registerTool call with `{ device: z.string(), app: z.string() }` (or the apk path field for install). Keep plain z.string(), validation belongs to the value objects. Pick and record the argument names once (spec uses appId/appPath in its driver interface and bundleId in an iOS example; nothing is fixed). |
| server.test.ts coupling | server.test.ts (168 lines) builds ServerDeps in a `connect(catalog, lifecycle)` helper using stubs cast `as unknown as BootDevice` etc., asserts the exact ordered tool list `expect(tools.map(t => t.name)).toEqual(['device_list','device_boot','device_status','device_shutdown'])`, and runs shared cases through `describe.each(['device_boot','device_status','device_shutdown'] as const)` with a result type fixed to `ToolResult<{ device: DeviceDto }>`. | src/interface/mcp/server.test.ts | Every tool phase must edit this file: extend the connect helper (ServerDeps is non-optional, so typecheck fails otherwise), update the exact tool-order assertion, and add app-tool cases. App tools return different payloads than `{ device }`, so they need their own describe block rather than joining the existing describe.each. Count this file in each slice's touched-files list. |
| main.ts wiring | src/interface/main.ts creates one NodeCommandRunner, one EmulatorProcessRegistry, one AndroidDeviceCatalog, and passes literals inline to each adapter: `adbPath: 'adb'`, `emulatorPath: 'emulator'`, `commandTimeoutMs: 30_000`, `bootTimeoutMs: 120_000`, `shutdownTimeoutMs: 15_000`, `pollIntervalMs: 1_000`, plus `sleep` and `now`. Use cases are constructed inline in the createServer call as `new X([catalog], adapter)`. There is no config loader and no test for main.ts. | src/interface/main.ts | Each slice adds an adapter construction and a `new UseCase([catalog], adapter)` entry here. The install timeout is a new literal chosen from captured timing by the 'slowest x3, round up to a multiple of 5' rule. The server description for device_boot already warns about client timeouts; an install timeout near the SDK's 60 s client request limit needs the same kind of note in the app_install description. |
| guard g1/g2: where the .apk existence check can live | eslint.config.js forbids 'fs', 'node:fs', 'fs/promises', 'node:fs/promises', 'child_process', 'node:child_process' in src/domain/**/*.ts and src/application/**/*.ts (tests included); 'node:path' is not in the forbidden list. No non-test file under src/infrastructure imports node:fs today; the only production node:fs use is src/interface/mcp/server.ts (package version). Infrastructure tests use readFileSync for fixtures. | eslint.config.js | The 'existing .apk file' check cannot be in the value object or the use case. Comply by splitting it: a pure shape rule (non-empty string ending in .apk, optionally absolute) may live in domain as a value object; the file-system check (exists and is a regular file) must be an infrastructure function, either inside the install adapter before it runs adb or behind a small domain port the use case calls. This will be the first production fs import in src/infrastructure; g3 does not restrict it. Record the chosen placement in decisions.md. |
| guard g2: use-case tests cannot use infrastructure fakes | The application lint block applies to test files, so src/application/*.test.ts cannot import FakeCommandRunner or any adapter. Existing use-case tests hand-roll in-file fakes of the ports (shutdown-device.test.ts defines `catalog(devices)` and `fakeStopper(error?)` recording calls). | src/application/shutdown-device.test.ts | Each app use-case test fakes its own port and catalog inline; fixture-driven tests belong only to infrastructure parser/adapter tests. |
| guard missing from guards file: Command Runner rule is not lint-enforced | The binding decision that every external program runs only through the Command Runner has no lint rule: the infrastructure block is only `forbidLayers(['interface'])`, so an infrastructure file may import node:child_process freely. No hooks exist either (no .husky, no .github/workflows, no .claude directory, no CLAUDE.md); `npm run check` = typecheck && lint && test is the only gate and is run manually. | eslint.config.js | App adapters must go through runAdb/CommandRunner by plan wording and review, since nothing mechanical stops a direct spawn. Each phase's acceptance check should state 'argument array via CommandRunner' and assert it through FakeCommandRunner.calls. |
| spec: app tools | The spec gives Android command lines only, no input or output JSON for any app tool: app_install `adb -s emulator-5554 install -r /path/to/app.apk`; app_uninstall `adb -s ... uninstall com.example.app`; app_launch `adb -s ... shell monkey -p com.example.app -c android.intent.category.LAUNCHER 1` or `shell am start -n com.example.app/.MainActivity`; app_terminate `shell am force-stop com.example.app`; app_clear_data `shell pm clear com.example.app`; app_info is 'Check if app is installed' via `shell pm list packages com.example.app`, 'Better: `shell pm path com.example.app`' returning `package:/data/app/...`. Milestone 3 (line 1744) lists install, launch, terminate, clear_data, info and omits uninstall; the v0.1 Android list (line 1899) likewise omits uninstall and app_info. The suggested driver interface uses `appPath` and `appId` parameter names. | docs/emulator_mcp.md | Input and output shapes are the horizon's own decisions and must be written to decisions.md. `pm path` is the spec-preferred basis for app_info and for any installed pre-check. |
| spec: error codes and readiness | Section 25 (line 1619) lists DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, DEVICE_BUSY, APP_NOT_INSTALLED, APP_LAUNCH_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED, ELEMENT_NOT_FOUND, TEXT_INPUT_FAILED, UNSUPPORTED_ON_ANDROID, UNSUPPORTED_ON_IOS_SIMCTL, ADB_NOT_FOUND, XCRUN_NOT_FOUND, SIMULATOR_NOT_FOUND, COMMAND_TIMEOUT. It has no install-failure code and no INVALID_ARGUMENT or COMMAND_FAILED (those two are repo additions). The spec never says when DEVICE_NOT_BOOTED is returned and mentions sys.boot_completed only under device_boot; the only envelope example is `{ ok:false, error:{ code, message, hint } }`. | docs/emulator_mcp.md | A failed `adb install` (bad apk, INSTALL_FAILED_*) has no dedicated spec code and maps to COMMAND_FAILED with the adb failure text unless the horizon decides otherwise; a missing or non-.apk host path maps to INVALID_ARGUMENT. DEVICE_NOT_BOOTED semantics (shutdown, offline, mid-boot) are entirely the horizon's decision. APP_LAUNCH_FAILED is available by name if captures show a launch failure distinct from not-installed. |
| project memory constraints | decisions.md binds this horizon through: code added only by first emitter; segregated ports created by the consuming phase; the `{ device: string }` convention; 'booted' means adb online and only device_boot waits; schema stays z.string() with the value object owning identifier rules; a mechanism whose need depends on device behaviour is built only after a capture shows it is needed; DEVICE_NOT_BOOTED not added for shutdown. blockers.md has three open lines this horizon must resolve in place: horizon-2 'Is booted (adb state = device) safe enough for app tools', horizon-3 'What do adb install / uninstall / pm list packages / dumpsys package / am start / monkey / am force-stop / pm clear actually print', horizon-3 'Which app can be used for captures and smoke runs'. Resolved lines use the form '— resolved by decision <date> [fixture names]'. | docs/roadmaps/emulator-mcp/decisions.md | The work that produces the evidence must also edit those three blocker lines in place with fixture pointers and append decisions for: readiness rule, each error code (introduced by tool X or not introduced because), app argument names and output shapes, apk path rule and its layer, install timeout derivation, launch mechanism. The quoting and binary-stdout blockers stay open. |
| working tree state | `git status` shows uncommitted changes before horizon 4 starts: modified docs/roadmaps/emulator-mcp/decisions.md and discoveries.md (memory compaction), four `horizons/*.last_good.json` files moved to docs/roadmaps/emulator-mcp/archive/, and untracked docs/roadmaps/.tmp/. HEAD is 417aca0; history is one commit per horizon. .gitignore contains only node_modules and dist. | docs/roadmaps/emulator-mcp | These leftovers are planning housekeeping, not horizon-4 code; they should not be mistaken for phase output. docs/roadmaps/.tmp/ is not ignored (it is deleted at the end of planning). |
| test app availability | No .apk exists in the repository. `adb` is on PATH at ~/Library/Android/sdk/platform-tools/adb, `emulator` at ~/Library/Android/sdk/emulator/emulator, ANDROID_HOME=~/Library/Android/sdk, and `adb devices -l` currently lists no device. The only AVD is Medium_Phone_API_36.1 (target android-36.1, google_apis_playstore image). The SDK contains 16 .apk files, all 16-17 KB emulator skin overlays: resource overlays with no launcher activity, and there are no samples or extras directories. Build tooling to make an apk is present: build-tools 34.0.0, 35.0.0, 36.1.0 (aapt2, d8, apksigner, zipalign), platforms/android-36/android.jar, ~/.android/debug.keystore; `java`/`javac` on PATH are macOS stubs with no runtime and JAVA_HOME is unset, but a JDK exists at /Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/java and Homebrew has openjdk under /opt/homebrew/opt. | ~/Library/Android/sdk/build-tools/36.1.0 | There is no ready-made installable, launchable test app. The capture work must first obtain one: the realistic route is building a minimal one-activity apk with aapt2 + d8 + apksigner using an explicit JAVA_HOME (Android Studio JBR or Homebrew openjdk) and committing it as a fixture with its source, or the user supplies one. An SDK overlay apk is not launchable. If no apk can be produced, app_install must be raised as a blocker, and info/launch/terminate captured against a preinstalled package (e.g. com.android.settings). Committing a binary apk is a new kind of fixture; decide and record its location. |
| duplication counts (deferred extractions) | A `class FakeChild extends EventEmitter` is declared in four test files; `FakeTimer` in two; the fake clock is inline in the booter and stopper tests. 'adb devices -l' + parseAdbDevices is repeated in three production callers: android-device-catalog.ts, android-emulator-booter.ts and android-emulator-stopper.ts. | src/infrastructure/android/android-emulator-stopper.test.ts | App adapters need neither the process registry nor a clock nor `adb devices -l` (they receive a serial and run one-shot commands), so this horizon adds no new copy of either duplicate. The test-support and devices-list extractions stay deferred and should not consume a phase. |
| shell-injection evidence base for the App Identifier | adb-shell-quoting-probe.json (API 36.1, command `adb -s <serial> shell printf %s <argument>`, 23 cases) records: mangled — space, single quote, double quote, backslash, parentheses, backslash-n; executes — $, $HOME, $(...), backtick, ;, &, \|, <, >, newline, bare *; survives — a*b, ?, #, !, %, non-ASCII. Only printf was probed; pm, am and monkey argument handling is unprobed. | src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json | The App Identifier must be a positive whitelist, not a blacklist of the probed characters, because survivors like `?`, `*`, `#` and non-ASCII would pass a blacklist yet are not valid package characters. Its unit tests should enumerate the probe's cases as rejected inputs and also reject a leading '-' (option injection into pm/am/monkey), an empty string and a single-segment name. `adb install <path>` is a host-side adb argument, not a device-shell argument, so the apk path does not go through device shell parsing; a path beginning with '-' should still be rejected or made absolute. |

## Repo guards this plan works under

| What it enforces | When it fires | Defined in | Phases and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process / fs / fs/promises (with or without the node: prefix); test files included. | on lint (npm run lint, part of npm run check) | eslint.config.js (g1) | Phase 2: the new files import only from src/domain/shared/errors.ts; the test lists the probe's characters as literals instead of reading the JSON fixture, so no fs or infrastructure import is needed.; Phase 3: app-inspector.ts imports only DeviceId and AppId from src/domain; errors.ts gains one union member and no import. |
| Files under src/application may not import from src/infrastructure or src/interface, nor child_process / fs / fs/promises; test files included. | on lint (npm run lint, part of npm run check) | eslint.config.js (g2) | Phase 3: the use case imports only from src/domain and src/application; tests use in-file fakes of the ports, never FakeCommandRunner or any infrastructure file, and no fs. |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js (g3) | Phase 1: only .txt fixture files are added under src/infrastructure; no TypeScript import is introduced, so the 'no import from src/interface' rule cannot be tripped.; Phase 4: imports come only from src/domain and src/infrastructure; nothing from src/interface. The adapter spawns nothing itself — every command goes through runAdb/CommandRunner, asserted via FakeCommandRunner.calls. |
| no-console is an error everywhere except console.error (stdout carries the MCP protocol); typescript-eslint recommendedTypeChecked rules (no floating promises, no misused promises, no unsafe any) also apply to all TypeScript. | on lint (npm run lint, part of npm run check) | eslint.config.js (g4) | repo-wide — applies to every phase; checked by `npm run check` |

## Out of scope

- app_launch, app_terminate, app_install, app_uninstall and app_clear_data — this horizon delivers app_info only; the others are held for later horizons (see the size-cut entries below).
- All iOS / xcrun simctl app tools and the UNSUPPORTED_ON_IOS_SIMCTL code — the user kept all of iOS out; ports are merely shaped so iOS can be added later.
- open_url, set_permission and ui_type — the user chose app management over this group, and their `am start -d`, `pm grant` and `input text` command shapes are still unprobed.
- Further adb shell quoting probes for input/am -d/pm grant shapes — that blocker stays open; this horizon avoids it by whitelisting the App Identifier instead of escaping.
- Screenshots, screen recording and binary stdout support in the Command Runner — excluded by the user; the binary-stdout blocker only matters once screenshots are planned.
- UI tree, selectors and input tools (ui_dump, ui_tap, ui_swipe, ui_press_key, ui_wait_for, ui_assert) — excluded by the user and dependent on later horizons.
- Log tools (log_read, log_clear) — excluded by the user.
- The `--check` self-diagnostic — excluded by the user.
- A config loader and the configured artifacts directory — excluded by the user; paths and timeouts remain literals in main.ts and no .apk path check is added this horizon.
- Launching a specific activity, passing intent extras or launch arguments to app_launch — would put a second agent-supplied value on the device shell without a probe; the launcher-activity launch is enough for the vision's login-flow smoke.
- Rich app_info (version name/code, permissions, running state parsed from dumpsys package) — the spec defines app_info as 'check if app is installed'; more fields are speculative until a tool needs them.
- The APP_LAUNCH_FAILED error code as a pre-planned addition — it is introduced only if captures show a launch failure distinct from not-installed, per the 'first emitter adds the code' rule.
- Changing what device_list / device_status report as 'booted' — bound by the horizon-2 decision; any readiness rule is applied by app tools, not by redefining Device State.
- Auto-booting a device from an app tool — the agent calls device_boot explicitly; mixing lifecycle into app tools would blur ownership and cleanup rules.
- A per-device action queue for boot/shutdown/install races — deferred cross-cutting item with no evidence yet that it is needed.
- A lint rule enforcing the Command Runner rule inside infrastructure, and extracting the shared test-support module (FakeChild, fake clock) — deferred clean-ups unless a new duplicate makes one unavoidable inside a tool slice.
- Split APKs, app bundles (.aab), install flags beyond -r (downgrade, grant-all-permissions), and physical devices — not in the spec's v0.1 Android list.
- Support for Android API levels other than the local 36.1 image — no other AVD exists to capture from.
- The full section-29 Android login-flow smoke — it needs UI tools; this horizon's smoke covers app_info only.
- App Launch slice (LaunchApp use case + AppLauncher port, introducing APP_NOT_INSTALLED via an installed pre-check; Android monkey adapter + parser from the monkey-launch.* captures; app_launch tool + smoke) — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- App Terminate slice (TerminateApp use case + AppTerminator port, idempotent for an installed app, APP_NOT_INSTALLED for an absent one; Android am force-stop adapter from the am-force-stop.* captures; app_terminate tool + smoke) — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- Minimal test app package (one-activity app source, build.sh using aapt2/d8/apksigner with an explicit JAVA_HOME, committed debug-signed .apk fixture) — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- Capture of `adb install -r` output (success, reinstall, bad .apk, missing file, device not running, mid-boot) plus measured install time and timeout derivation — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- App Package File path value object (absolute path ending in .apk, no leading '-', pure shape rule in the domain) — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- App Install slice (InstallApp use case + AppInstaller port; Android adapter with host file-exists check, own install timeout and adb-install parser; app_install tool + chained install → info → launch → terminate smoke) — held for the next Planning Horizon to keep this one small and reviewable — the Planning Brief and project memory carry the context forward
- app_uninstall slice — held: optional per the task and does not fit a small horizon; `adb uninstall` output is uncaptured.
- app_clear_data slice (`pm clear`) — held: optional per the task, uncaptured output, no current consumer; fails the YAGNI 'needed now' gate.
- Boot Completion pre-check mechanism for app tools (one-shot `getprop sys.boot_completed` probe or a readiness port method) — fails the binding 'built only after a capture shows it is needed' rule; planned only if the mid-boot Captures show app commands fail in a way the adapters cannot map from their own output.
- APP_LAUNCH_FAILED error code — fails 'error code added only by its first emitter': introduced only if Captures show a launch failure worth separating from COMMAND_FAILED.
- An install-specific error code — the spec's list has none; COMMAND_FAILED with adb's text is enough until an agent needs to branch on it.
- Rich App Info (version, permissions, running state from dumpsys package) — speculative; the spec defines app_info as an installed check only.
- Shared fixture-loader and test-support module (FakeChild, fake clock) extraction — clean-up with no behaviour change; not required by any tool slice.
- Lint rule enforcing the Command Runner rule inside src/infrastructure — a guard change the task did not ask for; would be its own phase.
- Config loader / allowed .apk directory policy — excluded by the user; timeouts and paths stay literals in main.ts and the .apk rule stays minimal.
- Per-device action queue for concurrent install/launch/boot races — no evidence yet that it is needed.

## Success criteria

- This horizon's slice of the success definition: real-emulator Captures of pm path / monkey / am force-stop are committed before any parser; the Device Readiness rule for those commands is recorded (left open for adb install); the App Identifier whitelist exists with tests; app_info is listed and callable over MCP stdio, returns the Tool Result envelope, maps every failure to an ErrorCode member (including the new DEVICE_NOT_BOOTED), passes `npm run check` with no emulator, and is proven by a recorded real-emulator smoke run; the horizon-3 app-command-output and test-app blockers deliberately stay open for the next horizon.
- Capture app shell command output on real emulator: The committed app shell-command Capture set (pm-path.*, monkey-launch.*, am-force-stop.*; cases success, not-installed, device-not-running and — unless the 5-attempt fallback was recorded — mid-boot; three files per case) in src/infrastructure/android/__fixtures__/.
- Add App Identifier value object: `AppId.parse` in src/domain/app/app-id.ts with passing unit tests in app-id.test.ts.
- Add App Info use case and inspector port: The `GetAppInfo` use case in src/application/get-app-info.ts with passing unit tests, including one proving DEVICE_NOT_BOOTED is returned for a Device that is not running.
- Add Android adapter for App Info: `AndroidAppInspector` in src/infrastructure/android/android-app-inspector.ts whose fixture-driven tests pass for every captured pm-path case.
- Add app_info tool to MCP server: `app_info` appears in the MCP tools/list response and returns the Tool Result envelope, shown by server.test.ts and the recorded real-emulator smoke run.

## Alignment Preview

Five advisory concerns were raised before the detailed plan was built. The user chose to keep the five-phase breakdown and apply three of them, in one round with no re-decomposition:

- Applied: the device-readiness question is recorded as settled only for `pm path` / `monkey` / `am force-stop` and stays open for `adb install`.
- Applied: the capture phase has a fallback — after 5 failed attempts to hit the mid-boot window, record "adb state device is accepted, mid-boot unproven".
- Applied: the "device is not running" check stays inline in the app_info use case; a shared helper is extracted when a second app tool arrives.
- Not applied: merging app_info into fewer phases to fit a second tool (would break one deliverable per phase).
- Not applied: trimming the launch/terminate captures (kept; they feed the readiness decision and the next horizon).

## Quality Gate

Full path, one critic pass. All 11 rubric dimensions passed their minimum score; 0 blockers, 0 major issues, so no verification call and no healer call ran. Minor items fixed directly by the orchestrator: a stale "helper" mention in a guard note, duplicate and stale entries in the out-of-scope list, a commit-first step and a preinstalled-package check added to Phase 1, length-boundary test cases added to Phase 2, and the Phase 1 "additions only" check reworded to compare against the preceding commit.

Accepted debt (minor, not fixed):

- The inspector port parameter is named `serial` (an adb word); it mirrors the existing DeviceStopper port.
- No phase carries a note for the repo-wide lint guard g4 (no `console.log`, no floating promises); it applies to every phase and is checked by `npm run check`.
- The launch and terminate captures have no parser in this horizon; their consumer is the next horizon.
- The critic read the roadmap file only; nothing was re-checked against the repository at the gate (Discovery did that earlier).

Final verdict: **passed**.

## Cost

7 Agent calls against a stated budget of 8–10 (analysis, discovery, decomposition, preview critique, next-horizon brief, rubrics, critic). No patch, verification or healer call was needed; no stage overran.

## Full analysis

**Domain shape:** business — The horizon models mobile-test-automation concepts a QA engineer would name — an app, its identifier, installing, launching and terminating it on a device, and the readiness rule between device and app — inside the Device Automation bounded context that a binding horizon-1 decision already classified as business-shaped.

**Objective (whole app-management goal; this horizon delivers the first slice):** Deliver horizon 4 of emulator-mcp: capture-first Android app management on a running emulator — an App Identifier value object plus the app_install, app_info, app_launch and app_terminate tools, each as one vertical slice from domain port to MCP tool — while settling by real-emulator evidence whether adb state `device` is ready enough for app tools and whether DEVICE_NOT_BOOTED and APP_NOT_INSTALLED enter ErrorCode.

| Term | Meaning |
|---|---|
| App Identifier | The validated value object naming an app on a device (on Android a package name such as com.example.app) and the only form in which an agent-supplied app name may reach an adb command. |
| Install | Putting an App Package File onto a running Device so that its App Identifier becomes present there, replacing an existing copy. |
| App Info | The answer to whether an App Identifier is installed on a Device, as returned by app_info. |
| Launch | Starting an installed app's launcher activity on a Device so it comes to the foreground. |
| Terminate | Force-stopping an app's processes on a Device without uninstalling it or clearing its data. |
| Capture | A committed fixture of the real stdout, stderr and exit code an adb command produced on the real emulator, taken before any parser or adapter for that command is written. |
| Device Readiness | The rule deciding when a Device may accept app tools — adb state `device` (the 'booted' Device State) versus Boot Completion (sys.boot_completed=1) — which this horizon settles. |
| Device Automation | The single bounded context of this project: devices, the apps on them and the actions an agent performs on both. |

**Assumptions**

- The vision's classification stands: business-shaped, one bounded context (Device Automation), four layers, thin domain — this horizon adds app concepts inside that same context rather than opening a new one.
- The machine still has adb and emulator on PATH and the single AVD Medium_Phone_API_36.1 (API 36.1); all captures and the smoke run use it, so results are stated for that API level only.
- No .apk exists in the repository today (a search found none), so the first phase must pick the test app: a small installable .apk that is either committed as a fixture or referenced by a documented path, with a preinstalled system package as the fallback for info/launch/terminate captures. app_install cannot be proven by smoke without a real .apk, so if none can be obtained the horizon raises that as a blocker instead of faking it.
- Tool inputs follow the binding horizon-2 convention: `device` is a string (AVD name or adb serial) resolved through the existing findDevice / DeviceId path; the app argument is a plain z.string() validated by the App Identifier value object, mirroring how DeviceId owns identifier rules.
- The spec gives only command lines for the app tools and no input or output JSON shape, so the horizon defines the shapes itself and records them as decisions; app_info at minimum reports whether the app is installed.
- Launch uses the spec's simple form (monkey with the LAUNCHER category) unless captures show it is unreliable; launching a specific activity (`am start -n package/.Activity`) is not offered this horizon, which keeps the only agent-supplied shell value to the App Identifier.
- App tools do not boot a device themselves: on a Device that is not running they return an error (which code is exactly what this horizon decides) rather than starting an emulator.
- Whether a readiness wait or a DEVICE_NOT_BOOTED check is built follows the binding horizon-3 rule: only after a capture shows that app commands actually fail between adb state `device` and Boot Completion; if captures show they work, no extra mechanism is added and the decision records that.
- The capture phase is manual real-emulator work performed and committed by the executor, as in horizons 2 and 3; automated gates never need an emulator.
- Ports stay segregated and are created only by the phase that consumes them (one small app capability port per tool or a tight grouping), so a later iOS adapter is never forced to throw for app_clear_data.
- Timeouts stay hard-coded literals in main.ts as today; install gets its own value chosen from the captured timing, using the same 'slowest x3, round up to a multiple of 5' rule as the shutdown timeout.
- Path validation for the .apk is a minimal, install-only rule; it does not create or depend on the 'configured artifacts directory', which only matters for files the server writes.

**Risks**

- Phase budget: captures + App Identifier + four tool slices + smoke/memory closure already approaches the 7-phase hard ceiling; if captures expose extra work (readiness wait, text-failure parsing per command) one of the four core tools may have to move to horizon 5 — the cut must be made at the plan preview, not by overloading phases.
- No installable .apk is available on the machine or one cannot be committed (licence, size): app_install could then not be captured or smoke-proven and would have to be deferred, shrinking the horizon to info/launch/terminate against a preinstalled package.
- adb and device-shell commands are known to report failure in text while exiting 0 (`monkey` 'No activities found', `pm path` empty output with exit 1, `am force-stop` silent on unknown packages, `adb install` 'Failure [INSTALL_…]' variants); an adapter written from memory instead of from the captures would return ok:true for a failed action.
- am force-stop may be indistinguishable for an installed-but-not-running app and a not-installed app, so app_terminate may need a prior installed check to emit APP_NOT_INSTALLED, or be defined as idempotent success — a decision the captures must drive.
- The mid-boot window (adb state `device`, sys.boot_completed not yet 1) is short and timing-dependent; if it cannot be hit reliably the readiness blocker gets closed on thin evidence. The capture must record how the window was reached and how many attempts were made.
- If captures show app tools need Boot Completion, this collides with the binding horizon-2 decision that device_status and device_list report 'booted' as soon as adb is online: the Device State an agent reads would say 'booted' while app tools refuse. The resolution must be an additional app-tool check or a new decision line that explicitly refines the earlier one — never a silent change to what the catalog reports.
- DEVICE_NOT_BOOTED was deliberately not added in horizon 3 (shutdown is idempotent). Introducing it now is allowed by the 'first emitter adds the code' rule, but the plan must not retro-fit it onto device_shutdown or device_boot.
- Shell-injection surface: the app identifier is the first agent-supplied value to reach `adb shell`, which re-parses its argument on the device. The probe covered only `printf %s`; `pm`, `am` and `monkey` argument handling is unprobed, so the value object must be a strict whitelist rather than an escaper, and a too-loose pattern is a security defect, a too-strict one rejects legitimate package names.
- Host path handling for app_install is the first agent-supplied file path in the codebase; with no config loader or allowed-directory concept, a weak rule lets the agent push any readable host file to the device via adb. The minimal rule must be explicit and tested, and the wider policy is knowingly deferred.
- `adb install` of a large or slow .apk can exceed the current 30 s command timeout or approach the MCP SDK's 60 s client request timeout, turning a working install into COMMAND_TIMEOUT.
- Race between tools on the same device (install during boot, launch during install) has no per-device action queue; concurrent agent calls may produce confusing COMMAND_FAILED results.
- Results hold for API 36.1 only; output wording of pm/am/monkey differs across Android versions, so parsers keyed on exact text may break on another image.
- Smoke run leaves state behind: without app_uninstall in scope the test app stays installed unless removed by a raw adb command, and a snapshot-saving emulator can make a later 'not installed' capture start from the wrong state.
- The working tree has uncommitted memory-file changes and deletions (decisions.md, discoveries.md, *.last_good.json); planning on top of them risks mixing horizon-3 leftovers into horizon-4 commits.

## app_info smoke run — observed envelopes (2026-10-02)

Run through the MCP SDK stdio client against `node dist/interface/main.js` on Medium_Phone_API_36.1 (API 36.1), in one client session. `tools/list` returned `device_list,device_boot,device_status,device_shutdown,app_info`. The emulator was booted with `device_boot` (serial `emulator-5554`) and stopped with `device_shutdown` before the last two calls. Text below is copied from the client output.

| # | Emulator | Arguments | isError | Returned text |
|---|---|---|---|---|
| 1 | booted | `{"device":"Medium_Phone_API_36.1","appId":"com.android.settings"}` | false | `{"ok":true,"app":{"id":"com.android.settings","installed":true}}` |
| 2 | booted | `{"device":"emulator-5554","appId":"com.android.settings"}` | false | `{"ok":true,"app":{"id":"com.android.settings","installed":true}}` |
| 3 | booted | `{"device":"Medium_Phone_API_36.1","appId":"com.example.notinstalled"}` | false | `{"ok":true,"app":{"id":"com.example.notinstalled","installed":false}}` |
| 4 | booted | `{"device":"Medium_Phone_API_36.1","appId":"a;b"}` | true | `{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid app id: \"a;b\"","hint":"Use two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most 255 characters in total, e.g. com.example.app."}}` |
| 5 | shut down | `{"device":"Medium_Phone_API_36.1","appId":"com.android.settings"}` | true | `{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}` |
| 6 | shut down | `{"device":"emulator-5554","appId":"com.android.settings"}` | true | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed emulator-5554","hint":"Call device_list to see available devices."}}` |

Case 6 is the one result that is not DEVICE_NOT_BOOTED for a stopped emulator: the old serial is no longer in the catalog, so the device is unknown rather than not running. The mid-boot DEVICE_NOT_BOOTED path of the adapter was not exercised in this run (`device_boot` returns only after boot completion).
