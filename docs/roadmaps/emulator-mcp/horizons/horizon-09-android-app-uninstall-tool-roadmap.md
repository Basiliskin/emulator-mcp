# Horizon 9 — Android app_uninstall Tool

> A "horizon" is one small, reviewable slice of the emulator-mcp project. This file is the readable twin of `horizon-09-android-app-uninstall-tool-roadmap.json`.

## 🎯 What are we trying to achieve?

Add a tenth tool, `app_uninstall`, that removes an app from a booted Android emulator. It takes the device and the app's package name and answers either with the app id or with a clear error (app not installed, device not booted, bad argument). Done means the unit tests pass with no emulator running and a recorded run on a real emulator shows every call's actual result.

## 🧠 Why does this change need to happen?

The server can install an app, inspect it, launch it, stop it and clear its data, but cannot remove it — the last missing piece of the Android app-management group. The real outputs of `adb uninstall` were recorded in horizon 8, so every outcome can be read from evidence instead of guessed.

## At a glance

- **Phases:** 5
- **Complexity:** Low — every phase follows a template that already exists in the repo (the clear-data tool)
- **Main risk:** Android prints a generic failure line for an absent app; a protected app the device refuses to remove may print the same line and be reported as "not installed". The hint and tool description say so, and the question stays open.
- **Quality target:** `npm run check` green with no emulator; a 16-call real-emulator run recorded verbatim in `docs/smoke/horizon-09-app-uninstall-smoke.md`
- **Testing focus:** exact matching against recorded outputs with near-miss negatives; error order in the use case; exact message and hint text; existing code paths left untouched (compared against a baseline snapshot); verbatim smoke evidence

## Order of work

```
Phase 1 — Add Uninstall App use case and port
        ↓  (Phase 2 needs: nothing earlier)
Phase 2 — Add uninstall command to Adb
        ↓  (Phase 3 needs: nothing earlier)
Phase 3 — Add adb uninstall output parser
        ↓  (Phase 4 needs: Phase 1, Phase 2, Phase 3)
Phase 4 — Add Android App Uninstaller adapter
        ↓  (Phase 5 needs: Phase 1, Phase 4)
Phase 5 — Add app_uninstall Tool and record smoke run
```

```mermaid
graph TD
  uninstall_app_use_case["Add Uninstall App use case and port (uninstall-app-use-case)"]
  adb_uninstall_command["Add uninstall command to Adb (adb-uninstall-command)"]
  adb_uninstall_parser["Add adb uninstall output parser (adb-uninstall-parser)"]
  android_app_uninstaller["Add Android App Uninstaller adapter (android-app-uninstaller)"]
  app_uninstall_tool["Add app_uninstall Tool and record smoke run (app-uninstall-tool)"]
  uninstall_app_use_case --> android_app_uninstaller
  adb_uninstall_command --> android_app_uninstaller
  adb_uninstall_parser --> android_app_uninstaller
  uninstall_app_use_case --> app_uninstall_tool
  android_app_uninstaller --> app_uninstall_tool
```

### Phase 1 — Add Uninstall App use case and port

Technical ID: `uninstall-app-use-case` · Device Automation · application layer · small blast radius (how much existing code the change can affect)

**Goal** — Give the Device Automation context an Uninstall App use case: find the Booted Device the agent named, validate the App Identifier, ask an App Uninstaller port to remove the app, and return `{ app: { id } }`. Deliverable: The UninstallApp use case (src/application/uninstall-app.ts) with its 8-case unit test passing under `npm run check`.

**Why** — The server can install an app and clear its data but cannot remove it. The use case holds the platform-neutral rules (which Device, is the app id valid, in which order errors win), so they can be tested without an emulator and reused by a later iOS adapter.

**Changes**

- BASELINE, the very first step of this horizon — run once from the repo root before any edit: `export GIT_INDEX_FILE="$(mktemp -u)" && git read-tree HEAD && git add -A && git update-ref refs/baselines/horizon-09 "$(git commit-tree "$(git write-tree)" -p HEAD -m 'horizon 9 baseline')" && rm -f "$GIT_INDEX_FILE" && unset GIT_INDEX_FILE`. In plain words: this stores a snapshot of the whole working tree as it is now — including untracked files and files that already carry horizon 8 changes — under the name `refs/baselines/horizon-09`. It uses a throwaway index file, so it does not touch the working tree, the real index or any branch, and it needs no stash/reset/clean. If any step of the command fails, run `unset GIT_INDEX_FILE` before doing anything else. If the ref already exists (a retry: `git rev-parse --verify -q refs/baselines/horizon-09` prints a hash), do NOT recreate it. Every later 'unchanged' or 'additions only' check in this horizon compares against this snapshot, not against HEAD, with the baseline comparison: `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff refs/baselines/horizon-09 "$(git write-tree)" -- <path>; rm -f "$GIT_INDEX_FILE" )` (add `--stat` after `git diff` for a file list). The comparison takes a second throwaway snapshot and diffs the two, so it works for untracked and already-modified files alike. Do not use the shorter `git diff refs/baselines/horizon-09 -- <path>`: for a file that is still untracked it reports the whole file as deleted whether or not it was edited.
- FIRST step after the baseline, before any code: add a `**Uninstall App**:` entry to GLOSSARY.md directly after the existing `**Clear App Data**` entry, in the same three-line form (bold term with colon / one-sentence definition / `_Avoid_:` line). Definition: 'Removing an installed app, identified by its App Identifier, from a Booted Device.' Avoid line: `_Avoid_: delete app, remove app`. Do NOT add an entry for the port name (port names are not glossary terms in this repo) or any other term.
- Create src/domain/app/app-uninstaller.ts as a line-for-line analogue of src/domain/app/app-data-clearer.ts: `export interface AppUninstaller { uninstall(device: BootedDevice, app: AppId): Promise<void>; }` with type-only imports from '../device/device.js' and './app-id.js'. A 'port' is an interface the inner code calls and an outer layer implements.
- Create src/application/uninstall-app.ts as an analogue of src/application/clear-app-data.ts: `export class UninstallApp { constructor(private readonly catalogs: readonly DeviceCatalog[], private readonly uninstaller: AppUninstaller) }` with `execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: { id: string } }>`. Order is fixed: `lookUpBootedDevice(this.catalogs, input.device)` first, then `AppId.parse(input.appId)`, then `this.uninstaller.uninstall(device, appId)`, then return `{ app: { id: appId } }`.
- Create src/application/uninstall-app.test.ts mirroring the 8 cases of clear-app-data.test.ts with local `device(state)`, `catalog(devices)` and `fakeUninstaller(outcome?)` helpers (the fake records `{ address, app }` calls): (1) success by Name and by Address (it.each) returns `{ app: { id } }` and calls the port once; (2) shut-down Device -> DEVICE_NOT_BOOTED, message `Device <name> is not running`, hint 'call device_boot first', port not called; (3) shut-down Device + invalid appId -> DEVICE_NOT_BOOTED (lookup wins); (4) unknown Device + invalid appId -> DEVICE_NOT_FOUND; (5) invalid appId on a Booted Device -> INVALID_ARGUMENT, port not called; (6) unknown Device -> DEVICE_NOT_FOUND `No device named or addressed <id>`; (7) a DomainError thrown by the port keeps its code, message and hint; (8) a non-DomainError thrown by the port propagates by identity.
- Do not edit src/domain/shared/errors.ts, device-lookup.ts, app-id.ts, clear-app-data.ts or any other existing use case, port or test; add no new ErrorCode and no new value object.
- Memory step: in docs/roadmaps/emulator-mcp/blockers.md mark in place as resolved the horizon 8 line 'Did horizon 8 execute and verify as planned, leaving nine Tools and committed adb-uninstall.* fixtures...' (answer: completed with nine Tools; fixtures present in the working tree, uncommitted). Do not run git stash/reset/clean.
- Run `npm run check` (tsc --noEmit, eslint ., vitest run); it must be green with no emulator.

**Files / areas**

- `GLOSSARY.md`
- `src/domain/app/app-uninstaller.ts`
- `src/application/uninstall-app.ts`
- `src/application/uninstall-app.test.ts`
- `docs/roadmaps/emulator-mcp/blockers.md`
- `refs/baselines/horizon-09 (git ref, not a file)`

**How to verify**

- **Error precedence: Device lookup, then App Identifier, then port** — In src/application/uninstall-app.ts the calls appear in this order inside execute: `lookUpBootedDevice(this.catalogs, input.device)`, then `AppId.parse(input.appId)`, then `this.uninstaller.uninstall(device, appId)`, then `return { app: { id: appId } }`.
- **App Uninstaller port and layer placement** — src/domain/app/app-uninstaller.ts exports exactly one interface `AppUninstaller` with exactly one method `uninstall(device: BootedDevice, app: AppId): Promise<void>` and uses only `import type` from '../device/device.js' and './app-id.js'.
- **Eight-case test with exact literals** — Success is tested by Name and by Address (it.each or two cases); each asserts the returned `{ app: { id } }` and that the fake port recorded exactly one call with the Device's address and the app id.
- **Glossary entry, untouched neighbours, blocker resolved** — GLOSSARY.md has a `**Uninstall App**:` entry directly after `**Clear App Data**`, with the definition 'Removing an installed app, identified by its App Identifier, from a Booted Device.' and the line `_Avoid_: delete app, remove app`; no entry was added for App Uninstaller or any other term.

**Done when** — The UninstallApp use case (src/application/uninstall-app.ts) with its 8-case unit test passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: src/domain/app/app-uninstaller.ts uses only `import type` from src/domain (device.js, app-id.js); no application/infrastructure/interface, fs or child_process import.
- g2: uninstall-app.ts and its test import only from ../domain and ./device-lookup.js; the test uses an in-memory fake port, loads no fixtures and imports no node:fs, Adb or FakeCommandRunner.

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

**Error precedence: Device lookup, then App Identifier, then port** (`error-precedence-order`, minimum score 8)

Rule: UninstallApp.execute must resolve the Booted Device first, validate the App Identifier second and call the App Uninstaller port third, and the test must prove that order with combined-fault cases. 10 = order is visible in the code and every combined-fault case asserts code and that the port was not called; 8 = order correct and both combined-fault cases present; below 7 = order only implied by single-fault cases.

Pass criteria:
- In src/application/uninstall-app.ts the calls appear in this order inside execute: `lookUpBootedDevice(this.catalogs, input.device)`, then `AppId.parse(input.appId)`, then `this.uninstaller.uninstall(device, appId)`, then `return { app: { id: appId } }`.
- uninstall-app.test.ts has a case 'shut-down Device + invalid appId' expecting DEVICE_NOT_BOOTED and a case 'unknown Device + invalid appId' expecting DEVICE_NOT_FOUND (not INVALID_ARGUMENT in either).
- The cases for shut-down Device and for invalid appId on a Booted Device each assert that the fake port recorded zero calls.

Failure examples:
- AppId.parse is called before lookUpBootedDevice, so an unknown Device with a bad appId returns INVALID_ARGUMENT; the single-fault tests all still pass.
- The combined-fault tests exist but only assert that something was thrown, not which code, so swapping the order would not turn them red.
- The invalid-appId test checks the error code but never checks the port was not called.

**App Uninstaller port and layer placement** (`port-shape-and-layer`, minimum score 8)

Rule: The port is a one-capability domain interface and the use case depends only on the domain and device-lookup; nothing platform-specific leaks inward. 10 = port is a line-for-line analogue of app-data-clearer.ts and the use case mirrors clear-app-data.ts with no extra surface; 8 = correct shape and imports with minor stylistic drift; below 7 = extra methods, return values or platform words in the port.

Pass criteria:
- src/domain/app/app-uninstaller.ts exports exactly one interface `AppUninstaller` with exactly one method `uninstall(device: BootedDevice, app: AppId): Promise<void>` and uses only `import type` from '../device/device.js' and './app-id.js'.
- UninstallApp's constructor is `(catalogs: readonly DeviceCatalog[], uninstaller: AppUninstaller)` and execute takes `{ device: string; appId: string }` and returns `{ app: { id: string } }`.
- Neither file mentions adb, Android, serial, stdout or exit codes; the test builds its Device, catalog and port with local in-memory helpers and loads no fixture file.

Failure examples:
- The port method returns a boolean or an outcome string ('uninstalled' | 'not-installed') so the use case decides APP_NOT_INSTALLED — a platform outcome leaked into the domain.
- The port takes a raw `address: string` instead of a BootedDevice, losing the type-level 'must be Booted' guarantee.
- A value import (not `import type`) is used in the port file; lint passes but the port now has a runtime dependency.

**Eight-case test with exact literals** (`use-case-test-coverage`, minimum score 8)

Rule: The use case test covers the eight contract cases and pins the user-visible strings, so a regression in message, hint or pass-through behaviour turns it red. 10 = all eight cases with exact message and hint literals and identity checks; 8 = all eight present with codes and the main literals; below 7 = a case missing or errors asserted by code only.

Pass criteria:
- Success is tested by Name and by Address (it.each or two cases); each asserts the returned `{ app: { id } }` and that the fake port recorded exactly one call with the Device's address and the app id.
- The shut-down case asserts message `Device <name> is not running` and hint `call device_boot first`; the unknown-Device case asserts message `No device named or addressed <id>`.
- A DomainError thrown by the fake port is asserted to keep its code, message and hint; a non-DomainError thrown by the port is asserted to be the same object (identity, e.g. `toBe`).

Failure examples:
- Success is tested by Name only; lookup by Address is assumed to work because clear-app-data tests it.
- The port-error case asserts only `rejects.toThrow()` so a use case that wraps the error in a new COMMAND_FAILED would still pass.
- The non-DomainError case compares messages instead of identity, so a rethrown copy passes.

**Glossary entry, untouched neighbours, blocker resolved** (`glossary-scope-and-memory`, minimum score 7)

Rule: The phase adds the one glossary term and the one memory update it owes and changes nothing else that already exists. 10 = glossary entry in the exact form and position, blocker resolved in place, the comparison against the baseline snapshot `refs/baselines/horizon-09` shows only the planned files; 8 = all present with trivial wording drift; below 7 = an existing file edited or the memory step missing.

Pass criteria:
- GLOSSARY.md has a `**Uninstall App**:` entry directly after `**Clear App Data**`, with the definition 'Removing an installed app, identified by its App Identifier, from a Booted Device.' and the line `_Avoid_: delete app, remove app`; no entry was added for App Uninstaller or any other term.
- The ref `refs/baselines/horizon-09` exists, and the baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-09 "$(git write-tree)" -- src GLOSSARY.md; rm -f "$GIT_INDEX_FILE" )` lists only GLOSSARY.md and the three new files src/domain/app/app-uninstaller.ts, src/application/uninstall-app.ts and src/application/uninstall-app.test.ts (if another phase of this horizon already ran, its own files may also appear: src/infrastructure/android/adb.ts, adb.test.ts, adb-uninstall-parser.ts, adb-uninstall-parser.test.ts — nothing else). So there is no change to src/domain/shared/errors.ts, src/application/device-lookup.ts, src/domain/app/app-id.ts, clear-app-data.ts or any other existing use case, port or test; no new ErrorCode and no new value object file.
- In docs/roadmaps/emulator-mcp/blockers.md the horizon 8 line starting 'Did horizon 8 execute and verify as planned' is marked resolved in place (not deleted, not duplicated) with the answer: nine Tools, fixtures present but uncommitted.

Failure examples:
- A glossary entry for 'App Uninstaller' is added alongside 'Uninstall App' because it felt consistent — port names are not glossary terms here.
- The blocker is answered by appending a new line at the bottom while the original open line stays open.
- A shared `fakePort` test helper is extracted into an existing test file, editing clear-app-data.test.ts.

Fix hint: Most likely miss is a combined-fault or port-not-called assertion; add the two 'lookup wins' cases with exact codes and the zero-calls assertions rather than touching the use case.

</details>

### Phase 2 — Add uninstall command to Adb

Technical ID: `adb-uninstall-command` · Device Automation · infrastructure layer · small blast radius (how much existing code the change can affect)

**Goal** — Give Adb (the single class that runs the Android Debug Bridge executable) an `uninstall` method that runs `adb -s <serial> uninstall <appId>` and reports a Device that is not running or has not finished booting as DEVICE_NOT_BOOTED. Deliverable: The `Adb.uninstall` method with its new 'Adb.uninstall' describe block in adb.test.ts passing under `npm run check`, all pre-existing adb.test.ts blocks unmodified.

**Why** — Every adb call in this server goes through one class so that 'the emulator is gone' and 'the emulator is still booting' are recognised in one place. Uninstall is a host-side adb command that the class does not offer yet.

**Changes**

- In adb.ts add `import type { AppId } from '../../domain/app/app-id.js';` and a new public method placed after install(): `async uninstall(serial: DeviceId, app: AppId): Promise<CommandOutput>`. Body: `const output = await this.run(['-s', serial, 'uninstall', app]);` (no timeout argument, so the default `commandTimeoutMs` applies — 30 s in main.ts), then `this.throwIfNotRunning(serial, output);`, then the exit-20 check, then `return output;`. No `-k`, no `--user`, no `shell`.
- DECISION (a) — DUPLICATE, do not extract: write the three-condition not-ready check inline inside uninstall(), identical to the one in shell(): `output.exitCode === 20 && output.stdout.trim() === '' && SERVICE_MISSING.test(output.stderr.trim())` -> `throw new DomainError('DEVICE_NOT_BOOTED', `Device ${serial} has not finished booting`, NOT_READY_HINT)`. Reuse the existing module constant SERVICE_MISSING and the existing private throwIfNotRunning as they are. The bodies of shell(), install(), console(), commandFailed(), throwIfNotRunning() and run() must stay byte-for-byte unchanged; the only edits to adb.ts are the one new import line and the one new method. Reason: the user ruled that existing Tools' code paths are not changed, and extracting a helper would edit shell().
- In adb.test.ts append a new `describe('Adb.uninstall', ...)` block after 'Adb.install', reusing the file's existing helpers `captured('adb-uninstall', kase)`, `setup()` and `rejection()`. Cases: (1) runs exactly one command with args `['-s', SERIAL, 'uninstall', 'com.example.testapp']` and `timeoutMs` equal to TIMEOUT_MS (the configured default); (2) the `mid-boot` capture -> DEVICE_NOT_BOOTED, message `Device emulator-5554 has not finished booting`, hint NOT_READY_HINT; (3) the `device-not-running` capture, called with serial `emulator-5556` because that fixture's stderr names emulator-5556 and the rule compares against the serial passed in -> DEVICE_NOT_BOOTED, message `Device emulator-5556 is not running`, hint NOT_READY_HINT; (4) the `success` and `not-installed` captures are returned raw (same exitCode, stdout, stderr), not thrown; (5) near-miss: exit 20 with non-empty stdout, or with two stderr lines, is returned raw; (6) `runner.failNotFound` -> ADB_NOT_FOUND; (7) `runner.failTimeout` -> the timeout error passes through by identity.
- DECISION (d), part 1: Adb's readiness rules for uninstall (mid-boot and device-not-running) are asserted HERE in adb.test.ts and nowhere else.
- The existing describe blocks 'Adb.listEmulators', 'ADB_NOT_FOUND', 'Adb.shell and Adb.console', 'Adb.commandFailed' and 'Adb.install' must pass with zero edits; do not touch their lines or the shared helpers.
- Memory step: append to docs/roadmaps/emulator-mcp/decisions.md one line dated today, horizon 9: Adb's not-running rule (`adb: device '<serial>' not found`) now applies to shell, install and uninstall, and the strict exit-20 not-ready rule applies to shell and uninstall (not install); the check is duplicated inside uninstall() rather than extracted so shell() stays untouched [adb-uninstall.mid-boot / adb-uninstall.device-not-running fixtures]; uninstall keeps the default 30 s timeout.
- Memory step: in blockers.md mark in place as resolved the three horizon 8 lines about the adb-uninstall mid-boot shape (exit 20 shell shape), the device-not-running stderr (exactly the throwIfNotRunning text) and the timeout (0.41 s x3 -> 5 s, default 30 s kept).
- Run `npm run check`; it must be green.

**Files / areas**

- `src/infrastructure/android/adb.ts`
- `src/infrastructure/android/adb.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**

- **Exact host-side command at the default timeout** — The method signature is `async uninstall(serial: DeviceId, app: AppId): Promise<CommandOutput>` with no timeout parameter, and its run call passes exactly `['-s', serial, 'uninstall', app]` — no `shell`, `-k` or `--user`.
- **Not-running and strict exit-20 rules proven by captures** — The `mid-boot` capture gives DEVICE_NOT_BOOTED with message `Device emulator-5554 has not finished booting` and hint NOT_READY_HINT.
- **Only additions to adb.ts and adb.test.ts** — The baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff refs/baselines/horizon-09 "$(git write-tree)" -- src/infrastructure/android/adb.ts; rm -f "$GIT_INDEX_FILE" )` contains no removed (`-`) lines; the additions are the `import type { AppId }` line and the `uninstall` method placed after install().
- **Decision recorded and three blockers resolved** — docs/roadmaps/emulator-mcp/decisions.md has one new line dated today for horizon 9 saying: the not-running rule applies to shell, install and uninstall; the exit-20 not-ready rule applies to shell and uninstall (not install); the check is duplicated in uninstall() rather than extracted; uninstall keeps the default 30 s timeout — naming the adb-uninstall.mid-boot and adb-uninstall.device-not-running fixtures.

**Done when** — The `Adb.uninstall` method with its new 'Adb.uninstall' describe block in adb.test.ts passing under `npm run check`, all pre-existing adb.test.ts blocks unmodified. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: adb.ts gains only a type import from src/domain/app/app-id.js; nothing from src/interface.

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

**Exact host-side command at the default timeout** (`command-shape-and-timeout`, minimum score 8)

Rule: Adb.uninstall runs exactly `adb -s <serial> uninstall <appId>` once, at the configured default timeout, and returns ordinary outputs raw. 10 = args, timeout and raw pass-through each pinned by an assertion on the whole value; 8 = args and timeout pinned, raw return checked for both captures; below 7 = args only partly asserted or a timeout parameter exists.

Pass criteria:
- The method signature is `async uninstall(serial: DeviceId, app: AppId): Promise<CommandOutput>` with no timeout parameter, and its run call passes exactly `['-s', serial, 'uninstall', app]` — no `shell`, `-k` or `--user`.
- A test in the 'Adb.uninstall' block asserts the runner received exactly one call with args `['-s', SERIAL, 'uninstall', 'com.example.testapp']` and `timeoutMs` equal to TIMEOUT_MS.
- The `success` and `not-installed` captures are asserted to be returned with the same exitCode, stdout and stderr (not thrown); `runner.failNotFound` gives ADB_NOT_FOUND and `runner.failTimeout` passes the timeout error through by identity.

Failure examples:
- The method is written as `this.shell(serial, ['pm', 'uninstall', app])`, which works on a device but is not the captured command and routes through shell().
- The test asserts `args` with `toContain('uninstall')` and never checks timeoutMs, so an added 5 s literal would go unnoticed.
- The not-installed capture (exit 1) is turned into COMMAND_FAILED inside Adb instead of being returned raw for the parser.

**Not-running and strict exit-20 rules proven by captures** (`readiness-rules-from-captures`, minimum score 8)

Rule: Both DEVICE_NOT_BOOTED cases are raised by Adb.uninstall from the real captures with the exact messages, and the exit-20 rule stays strict. 10 = both captures plus both near-misses asserted with exact message and hint; 8 = both captures exact and at least one near-miss; below 7 = hand-built outputs instead of captures or a loosened matcher.

Pass criteria:
- The `mid-boot` capture gives DEVICE_NOT_BOOTED with message `Device emulator-5554 has not finished booting` and hint NOT_READY_HINT.
- The `device-not-running` capture is called with serial `emulator-5556` and gives DEVICE_NOT_BOOTED with message `Device emulator-5556 is not running` and hint NOT_READY_HINT.
- Near-miss tests show exit 20 with non-empty stdout, and exit 20 with two stderr lines, are returned raw rather than thrown.
- In uninstall() the not-ready condition is the three-part check `exitCode === 20 && stdout.trim() === '' && SERVICE_MISSING.test(stderr.trim())`, placed after `this.throwIfNotRunning(serial, output)`.

Failure examples:
- The device-not-running test uses SERIAL emulator-5554 with the emulator-5556 fixture, so the not-running rule never matches and the test is 'fixed' by editing the expectation or the fixture.
- The exit-20 check drops the empty-stdout condition; the mid-boot capture still passes and no near-miss test exists to catch it.
- The outputs are typed inline in the test instead of loaded with `captured('adb-uninstall', kase)`.

**Only additions to adb.ts and adb.test.ts** (`existing-adb-paths-untouched`, minimum score 8)

Rule: Existing Tools' code paths through Adb are byte-for-byte unchanged: the diff of adb.ts is one import line plus one method, and the diff of adb.test.ts is one appended describe block. 10 = the comparison of both files against the baseline snapshot `refs/baselines/horizon-09` shows added lines only, in the stated places; 8 = added lines only with harmless placement drift; below 7 = any removed or modified existing line.

Pass criteria:
- The baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff refs/baselines/horizon-09 "$(git write-tree)" -- src/infrastructure/android/adb.ts; rm -f "$GIT_INDEX_FILE" )` contains no removed (`-`) lines; the additions are the `import type { AppId }` line and the `uninstall` method placed after install().
- The bodies of shell(), install(), console(), commandFailed(), throwIfNotRunning() and run() are unchanged, and no new private helper for the exit-20 check was extracted — the check is duplicated inline in uninstall().
- The baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff refs/baselines/horizon-09 "$(git write-tree)" -- src/infrastructure/android/adb.test.ts; rm -f "$GIT_INDEX_FILE" )` contains no removed (`-`) lines; the only addition is a `describe('Adb.uninstall', ...)` block after 'Adb.install' that reuses the existing `captured`, `setup` and `rejection` helpers unmodified.

Failure examples:
- A private `throwIfNotReady(serial, output)` helper is extracted and shell() is changed to call it — cleaner, but it edits an existing Tool's code path, which the user excluded.
- The `captured` helper gains an optional parameter to suit the new block, modifying a shared helper used by existing blocks.
- An existing 'Adb.install' test is tweaked to share a constant with the new block.

**Decision recorded and three blockers resolved** (`adb-memory-lines`, minimum score 7)

Rule: Project memory reflects the widened Adb rules and the answered horizon 8 questions, each traceable to its fixture. 10 = decision line states all four facts with fixture names and the three blockers are resolved in place; 8 = all present with minor wording gaps; below 7 = a blocker left open or the duplication decision unrecorded.

Pass criteria:
- docs/roadmaps/emulator-mcp/decisions.md has one new line dated today for horizon 9 saying: the not-running rule applies to shell, install and uninstall; the exit-20 not-ready rule applies to shell and uninstall (not install); the check is duplicated in uninstall() rather than extracted; uninstall keeps the default 30 s timeout — naming the adb-uninstall.mid-boot and adb-uninstall.device-not-running fixtures.
- In blockers.md the three horizon 8 lines about the uninstall mid-boot shape, the device-not-running stderr and the uninstall timeout are marked resolved in place with their answers.
- The Adb readiness rules for uninstall are asserted in adb.test.ts only — no other test file in the diff asserts DEVICE_NOT_BOOTED for an uninstall capture.

Failure examples:
- The decision line says the rules 'now include uninstall' without saying install is excluded from the exit-20 rule, leaving the next reader to assume all three.
- Two of the three blockers are resolved; the timeout one is forgotten because no code changed for it.
- The decision is written as several lines or exceeds the memory file's line-length convention.

Fix hint: If this fails it is usually a touched existing line in adb.ts/adb.test.ts or the 5556 serial mix-up; revert to additions only and call the device-not-running capture with serial emulator-5556.

</details>

### Phase 3 — Add adb uninstall output parser

Technical ID: `adb-uninstall-parser` · Device Automation · infrastructure layer · small blast radius (how much existing code the change can affect)

**Goal** — Add a pure function that reads the stdout, stderr and exit code of `adb uninstall` and classifies it as 'uninstalled', 'not-installed' or 'error', matching the committed captures exactly. Deliverable: The `parseAdbUninstall` parser with its fixture-driven unit test passing under `npm run check`.

**Why** — adb reports an absent app with a `Failure [...]` line on stdout and exit code 1, which must be told apart from real success and from anything unexpected. Keeping this as a small pure function lets it be tested against the real recorded outputs.

**Changes**

- Create src/infrastructure/android/adb-uninstall-parser.ts modelled on pm-clear-parser.ts (string union, single quotes), NOT on adb-install-parser.ts. DECISION (b): `export type AdbUninstallOutcome = 'uninstalled' | 'not-installed' | 'error';` and `export function parseAdbUninstall(output: CommandOutput): AdbUninstallOutcome`.
- Matching is exact trimmed equality on all three fields: 'uninstalled' = `exitCode === 0 && stdout.trim() === 'Success' && stderr.trim() === ''`; 'not-installed' = `exitCode === 1 && stdout.trim() === 'Failure [DELETE_FAILED_INTERNAL_ERROR]' && stderr.trim() === ''` (note: the absent-app text is on STDOUT here, unlike pm clear); everything else = 'error'. No regex, no substring match, no other `Failure [...]` code. There is no not-booted outcome: add a one-line comment that mid-boot and device-not-running are raised by Adb.uninstall before the parser is reached.
- Create adb-uninstall-parser.test.ts modelled on pm-clear-parser.test.ts with its own local `fixture(file)` and `adbUninstall(kase)` loaders (no shared fixture helper). Discover cases with readdirSync over `adb-uninstall.<case>.exitcode.txt` (exactly four; adb-uninstall.timing.txt does not match) and assert against `expected: Record<string, AdbUninstallOutcome> = { success: 'uninstalled', 'not-installed': 'not-installed', 'mid-boot': 'error', 'device-not-running': 'error' }`, failing if a captured case has no expectation.
- Add near-miss negatives, each -> 'error': `Success` with exit 1; `Success` plus an extra stdout line; `Success` on stderr instead of stdout; the Failure line with exit 0; the Failure line on stderr; a different code `Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]` with exit 1; empty output with exit 0.
- Memory step: in blockers.md mark in place as resolved the horizon 8 line 'Does adb uninstall of an absent package differ from success by exit code or text...' (yes: exit 1 + stdout `Failure [DELETE_FAILED_INTERNAL_ERROR]`), and record as an OPEN blocker (amending the existing horizon 8 'device refuses' line or adding one beside it): `DELETE_FAILED_INTERNAL_ERROR` is a generic Android failure code, so an installed-but-unremovable (system/protected) package may print the same line and be reported as APP_NOT_INSTALLED; no capture exists; the parser matches the captured line exactly.
- Run `npm run check`; it must be green.

**Files / areas**

- `src/infrastructure/android/adb-uninstall-parser.ts`
- `src/infrastructure/android/adb-uninstall-parser.test.ts`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**

- **Exact three-field matching, three outcomes** — The exported type is exactly `'uninstalled' | 'not-installed' | 'error'` and the function is `parseAdbUninstall(output: CommandOutput): AdbUninstallOutcome`.
- **Every captured case discovered and expected** — adb-uninstall-parser.test.ts discovers cases with `readdirSync` over files named `adb-uninstall.<case>.exitcode.txt` and asserts exactly four are found (adb-uninstall.timing.txt is not picked up).
- **Near-miss inputs all classify as 'error'** — Tests assert 'error' for: `Success` with exit 1; `Success` plus an extra stdout line; `Success` on stderr instead of stdout.
- **Pure infrastructure function and honest blocker record** — adb-uninstall-parser.ts imports only the CommandOutput type from ../command, throws nothing, and reads nothing but its argument; the test imports only the parser, the type and node:fs/node:path.

**Done when** — The `parseAdbUninstall` parser with its fixture-driven unit test passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: the parser and its test import only from ../command and node:fs (test only); nothing from src/interface.

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

**Exact three-field matching, three outcomes** (`exact-match-classification`, minimum score 8)

Rule: parseAdbUninstall classifies by exact trimmed equality on exit code, stdout and stderr, with everything else 'error'. 10 = both positive outcomes require all three fields and the code has no regex or substring match; 8 = exact on stdout and exit code with stderr checked; below 7 = any prefix, includes or regex match, or an extra outcome.

Pass criteria:
- The exported type is exactly `'uninstalled' | 'not-installed' | 'error'` and the function is `parseAdbUninstall(output: CommandOutput): AdbUninstallOutcome`.
- 'uninstalled' requires `exitCode === 0`, `stdout.trim() === 'Success'` and `stderr.trim() === ''`; 'not-installed' requires `exitCode === 1`, `stdout.trim() === 'Failure [DELETE_FAILED_INTERNAL_ERROR]'` and `stderr.trim() === ''`.
- The file contains no RegExp, `includes`, `startsWith` or `match` call, has no not-booted outcome, and carries a one-line comment saying mid-boot and device-not-running are raised by Adb.uninstall before the parser is reached.

Failure examples:
- 'not-installed' is matched with `stdout.startsWith('Failure [')`, so a device-policy refusal is reported as an absent app.
- The stderr-empty condition is omitted because both captures have empty stderr, so `Success` with a warning on stderr is classified 'uninstalled'.
- The parser is modelled on adb-install-parser.ts and returns an object with a reason field or a 'not-booted' outcome.

**Every captured case discovered and expected** (`capture-driven-expectations`, minimum score 8)

Rule: The test reads the four committed adb-uninstall captures from disk, discovers them rather than listing them by hand, and fails when a capture has no expectation. 10 = discovery by readdirSync, exactly-four assertion, missing-expectation failure and the full expected map; 8 = discovery and the full map; below 7 = hard-coded strings instead of fixture files.

Pass criteria:
- adb-uninstall-parser.test.ts discovers cases with `readdirSync` over files named `adb-uninstall.<case>.exitcode.txt` and asserts exactly four are found (adb-uninstall.timing.txt is not picked up).
- The expected map is `{ success: 'uninstalled', 'not-installed': 'not-installed', 'mid-boot': 'error', 'device-not-running': 'error' }` and a discovered case missing from the map makes the test fail rather than be skipped.
- The loaders `fixture(file)` and `adbUninstall(kase)` are local to this test file; no fixture file under __fixtures__ was edited, added or removed: the baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff refs/baselines/horizon-09 "$(git write-tree)" -- src/infrastructure/android/__fixtures__; rm -f "$GIT_INDEX_FILE" )` prints nothing.

Failure examples:
- Cases are listed by hand in an `it.each(['success','not-installed'])`, so mid-boot and device-not-running are never run through the parser.
- The discovery glob also matches `adb-uninstall.timing.txt` and the test is made to pass by adding a 'timing' expectation.
- A fixture's trailing newline is edited to make an un-trimmed comparison pass.

**Near-miss inputs all classify as 'error'** (`near-miss-negatives`, minimum score 8)

Rule: Each field of each positive rule has a negative test that differs from a capture in exactly that field. 10 = all seven contract near-misses present, each asserting 'error'; 8 = at least six, including a wrong-stream and a different-Failure-code case; below 7 = fewer than five or none varying the stream.

Pass criteria:
- Tests assert 'error' for: `Success` with exit 1; `Success` plus an extra stdout line; `Success` on stderr instead of stdout.
- Tests assert 'error' for: the Failure line with exit 0; the Failure line on stderr; `Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]` with exit 1.
- A test asserts 'error' for empty stdout and stderr with exit 0.

Failure examples:
- Only exit-code near-misses are written; the wrong-stream cases are skipped as 'obviously error', leaving a parser that reads `stdout + stderr` undetected.
- The different-Failure-code case is missing, which is the one case that would catch a prefix match.
- Near-misses are asserted with `not.toBe('uninstalled')` so 'not-installed' would also pass.

**Pure infrastructure function and honest blocker record** (`parser-purity-and-blockers`, minimum score 7)

Rule: The parser is a pure function of its argument with no outward dependency, and the known limit of the matched Failure code is recorded as open rather than assumed away. 10 = pure, minimal imports, one blocker resolved and the generic-code limit recorded open with its consequence; 8 = both memory edits present; below 7 = the limit is not recorded or is marked resolved.

Pass criteria:
- adb-uninstall-parser.ts imports only the CommandOutput type from ../command, throws nothing, and reads nothing but its argument; the test imports only the parser, the type and node:fs/node:path.
- In blockers.md the horizon 8 line 'Does adb uninstall of an absent package differ from success...' is marked resolved in place with the answer exit 1 + stdout `Failure [DELETE_FAILED_INTERNAL_ERROR]`.
- blockers.md has an OPEN entry stating that DELETE_FAILED_INTERNAL_ERROR is a generic Android failure code, an installed-but-unremovable package may print the same line and be reported as APP_NOT_INSTALLED, no capture exists, and the parser matches the captured line exactly.

Failure examples:
- The parser throws a DomainError for unexpected output instead of returning 'error', pulling error construction into the parser.
- The generic-failure-code limit is mentioned only in a code comment, not in blockers.md.
- The 'device refuses' blocker is marked resolved because the parser 'handles' the Failure line.

Fix hint: The usual miss is a loosened match or a thin near-miss set; switch to three-field trimmed equality and add the wrong-stream and different-Failure-code negatives.

</details>

### Phase 4 — Add Android App Uninstaller adapter

Technical ID: `android-app-uninstaller` · Device Automation · infrastructure layer · small blast radius (how much existing code the change can affect)

**Goal** — Implement the App Uninstaller port for Android: call Adb.uninstall, classify the output with the parser, and turn it into success, APP_NOT_INSTALLED or COMMAND_FAILED. Deliverable: The AndroidAppUninstaller adapter with its unit test passing under `npm run check`.

**Why** — The use case knows nothing about adb; this adapter is the Android-specific piece that connects the port to the real command and decides what error message and hint an agent sees when the app is not there.

**Changes**

- Create src/infrastructure/android/android-app-uninstaller.ts shaped like android-app-data-clearer.ts: `export class AndroidAppUninstaller implements AppUninstaller { constructor(private readonly adb: Adb) {} async uninstall(device: BootedDevice, app: AppId): Promise<void> }`. One constructor argument, no config object, no timeout, no import of NOT_READY_HINT (Adb raises both DEVICE_NOT_BOOTED cases itself). Import `DomainError` from '../../domain/shared/errors.js' exactly as the clearer does.
- Body: `const output = await this.adb.uninstall(device.address, app);` then switch on `parseAdbUninstall(output)`: 'uninstalled' -> return; 'not-installed' -> throw the APP_NOT_INSTALLED error below; 'error' -> throw the adapter-built COMMAND_FAILED error of DECISION (e) below (NOT `this.adb.commandFailed`).
- DECISION (c) — literals fixed by this contract (the adapter test and the smoke quote them verbatim): `new DomainError('APP_NOT_INSTALLED', `App ${app} is not installed on ${device.address}`, 'Check with app_info; if it reports the app installed, the device refused to remove it.')`. The hint does not claim more than is proven: `Failure [DELETE_FAILED_INTERNAL_ERROR]` is a generic Android code that a device refusal (protected/system app) may also print, so the hint sends the agent to app_info to tell the two apart. The hint is this adapter's own literal (per-adapter pattern); do NOT reuse or edit the clearer's 'Install it with app_install, or check with app_info.' and do not create a shared helper.
- DECISION (e) — show the failure reason: for the 'error' outcome the adapter must NOT call `adb.commandFailed`; it builds its own error so the line Android printed is visible: `const reason = output.stderr.trim() !== '' ? output.stderr.trim() : output.stdout.trim(); throw new DomainError('COMMAND_FAILED', `adb uninstall exited with code ${output.exitCode}: ${reason}`);` (no hint). Reason: `commandFailed` puts only stderr in the message, and adb uninstall prints its `Failure [...]` line on stdout, so it would report a stdout-only failure with an empty reason. `Adb.commandFailed` and every existing adapter stay untouched. This is a deliberate, recorded exception to the horizon 5 decision that Adb is the one place that builds COMMAND_FAILED for an adb command; the user chose it at the horizon 9 preview.
- Create android-app-uninstaller.test.ts using the real Adb over FakeCommandRunner (as android-app-data-clearer.test.ts does; Adb has no port and no fake), with local `fixture` and `adbUninstall(kase)` loaders, a BootedDevice literal at address emulator-5554, app com.example.testapp, ADB path and TIMEOUT_MS constants, ARGS = `['-s','emulator-5554','uninstall','com.example.testapp']`. Cases: (1) `success` capture -> resolves, and `runner.calls` equals exactly one call `{ command: ADB, args: ARGS, timeoutMs: TIMEOUT_MS }`; (2) `not-installed` capture -> APP_NOT_INSTALLED with message exactly `App com.example.testapp is not installed on emulator-5554` and hint exactly `Check with app_info; if it reports the app installed, the device refused to remove it.`; (3) unexpected stdout failure (exit 1, stdout `Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]`, empty stderr) -> COMMAND_FAILED with message exactly `adb uninstall exited with code 1: Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]` and no hint; (4) exit 0 with empty output (empty stdout and stderr) -> COMMAND_FAILED with message exactly `adb uninstall exited with code 0: ` and no hint; (5) unexpected failure with text on BOTH streams -> COMMAND_FAILED whose message ends with the trimmed stderr text and does not contain the stdout text (stderr wins); (6) COMMAND_TIMEOUT from the runner passes through by identity via `runner.respondWithSequence(ADB, ARGS, [timeout])`.
- DECISION (d), part 2: the adapter test does NOT load the `mid-boot` or `device-not-running` captures and asserts no DEVICE_NOT_BOOTED case — the device-not-running fixture names emulator-5556 and those rules are asserted in adb.test.ts only (previous phase). Add one comment line in the test saying so.
- Do not modify android-app-data-clearer.ts, android-app-installer.ts, android-app-launcher.ts or any other existing adapter, parser or test.
- Memory step: append to decisions.md one line: app_uninstall on an absent app returns APP_NOT_INSTALLED (same outcome as app_clear_data) [adb-uninstall.not-installed fixture], with hint 'Check with app_info; if it reports the app installed, the device refused to remove it.' (the matched Failure code is generic, so a device refusal may be reported the same way). Append a second line: for an unexpected `adb uninstall` failure the AndroidAppUninstaller builds COMMAND_FAILED itself as `adb uninstall exited with code <n>: <stderr, else stdout>` instead of calling Adb.commandFailed — a deliberate exception to the horizon 5 decision that Adb is the one place that builds COMMAND_FAILED for an adb command, chosen by the user at the horizon 9 preview so a stdout-only failure is not reported with an empty reason; Adb.commandFailed and the other adapters are unchanged. In blockers.md mark in place as resolved the horizon 8 line 'Which absent-app rule did app_clear_data end up with, and does app_uninstall's capture lead to a different one...' (same rule, both APP_NOT_INSTALLED).
- Run `npm run check`; it must be green (test-file count reaches 39 with this phase).

**Files / areas**

- `src/infrastructure/android/android-app-uninstaller.ts`
- `src/infrastructure/android/android-app-uninstaller.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**

- **Three outcomes mapped with the fixed message and hint** — The `not-installed` capture gives code APP_NOT_INSTALLED with message exactly `App com.example.testapp is not installed on emulator-5554` and hint exactly `Check with app_info; if it reports the app installed, the device refused to remove it.` — both asserted with exact equality.
- **COMMAND_FAILED built by the adapter with the printed reason** — Exit 1 with stdout `Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]` and empty stderr gives COMMAND_FAILED with message exactly `adb uninstall exited with code 1: Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]` and an undefined hint.
- **Real Adb over the Fake Command Runner, readiness left to adb.test.ts** — The test constructs `new Adb(...)` over a FakeCommandRunner (no vi.mock of adb.js, no hand-written Adb fake) and loads `success` and `not-installed` through local `fixture` / `adbUninstall(kase)` loaders.
- **Minimal adapter surface, neighbours untouched, decisions recorded** — `AndroidAppUninstaller implements AppUninstaller` with constructor `(private readonly adb: Adb)` only — no config object, no timeout, no import of NOT_READY_HINT; imports come only from ../../domain, ./adb.js and ./adb-uninstall-parser.js.

**Done when** — The AndroidAppUninstaller adapter with its unit test passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Add Uninstall App use case and port, Add uninstall command to Adb, Add adb uninstall output parser

**Guards**

- g3: the adapter imports only from ../../domain, ./adb.js and ./adb-uninstall-parser.js; nothing from src/interface (no reuse of Tool description strings).

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

**Three outcomes mapped with the fixed message and hint** (`outcome-mapping-and-literals`, minimum score 8)

Rule: The adapter maps 'uninstalled', 'not-installed' and 'error' to return, APP_NOT_INSTALLED and COMMAND_FAILED, with the APP_NOT_INSTALLED message and hint exactly as fixed by the phase contract. 10 = literals character-exact in code and asserted with exact equality in the test; 8 = literals exact in code, test asserts both; below 7 = any wording drift or a reused/shared hint.

Pass criteria:
- The `not-installed` capture gives code APP_NOT_INSTALLED with message exactly `App com.example.testapp is not installed on emulator-5554` and hint exactly `Check with app_info; if it reports the app installed, the device refused to remove it.` — both asserted with exact equality.
- The `success` capture resolves with no value, and the test asserts `runner.calls` equals exactly one call `{ command: ADB, args: ['-s','emulator-5554','uninstall','com.example.testapp'], timeoutMs: TIMEOUT_MS }`.
- The hint string is a literal inside android-app-uninstaller.ts; it is not imported from another adapter, a shared helper or src/interface.

Failure examples:
- The hint is copied from the data clearer ('Install it with app_install, or check with app_info.'), which tells an agent to install an app it just asked to remove.
- The message uses the Device name instead of `device.address`; the test passes because name and address were made equal in the test literal.
- The test asserts the hint with `toContain('app_info')` so a reworded hint would not be caught, and the smoke predictions later disagree with the code.

**COMMAND_FAILED built by the adapter with the printed reason** (`command-failed-reason-visible`, minimum score 8)

Rule: For an unexpected output the adapter builds its own COMMAND_FAILED as `adb uninstall exited with code <n>: <stderr, else stdout>` with no hint, and does not call Adb.commandFailed. 10 = all three reason cases (stdout-only, empty, both streams) asserted with exact messages; 8 = stdout-only and empty cases exact, stderr-wins checked; below 7 = commandFailed is used or the reason can be empty for a stdout-only failure.

Pass criteria:
- Exit 1 with stdout `Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]` and empty stderr gives COMMAND_FAILED with message exactly `adb uninstall exited with code 1: Failure [DELETE_FAILED_DEVICE_POLICY_MANAGER]` and an undefined hint.
- Exit 0 with empty stdout and stderr gives COMMAND_FAILED with message exactly `adb uninstall exited with code 0: ` (trailing space after the colon) and no hint.
- A case with text on both streams asserts the message ends with the trimmed stderr text and does not contain the stdout text; android-app-uninstaller.ts contains no call to `commandFailed`.

Failure examples:
- The 'error' branch calls `this.adb.commandFailed(...)` like every other adapter, so a stdout-only Failure line is reported with an empty reason.
- The reason is built as `stderr || stdout` without trimming, so a whitespace-only stderr hides the stdout Failure line.
- Exit 0 without `Success` is treated as success because only non-zero exits were considered failures.

**Real Adb over the Fake Command Runner, readiness left to adb.test.ts** (`adapter-test-realism`, minimum score 8)

Rule: The adapter test exercises the real Adb class over FakeCommandRunner with the committed captures, and deliberately leaves the DEVICE_NOT_BOOTED rules to adb.test.ts. 10 = real Adb, capture-loaded positives, timeout identity, and the explanatory comment; 8 = all but the comment wording; below 7 = Adb mocked or readiness fixtures loaded here.

Pass criteria:
- The test constructs `new Adb(...)` over a FakeCommandRunner (no vi.mock of adb.js, no hand-written Adb fake) and loads `success` and `not-installed` through local `fixture` / `adbUninstall(kase)` loaders.
- COMMAND_TIMEOUT is produced with `runner.respondWithSequence(ADB, ARGS, [timeout])` and asserted to reach the caller as the same error object.
- The test does not load the `mid-boot` or `device-not-running` captures and asserts no DEVICE_NOT_BOOTED case; one comment line says those rules are asserted in adb.test.ts only.

Failure examples:
- A DEVICE_NOT_BOOTED case is added 'for completeness' using the device-not-running fixture at emulator-5554; it fails because the fixture names emulator-5556, and is then patched by editing the fixture.
- Adb is replaced by a stub object with an `uninstall` vi.fn, so the test no longer proves the real argument list or timeout.
- The timeout case asserts only the code COMMAND_TIMEOUT, not identity, so a re-wrapped error passes.

**Minimal adapter surface, neighbours untouched, decisions recorded** (`adapter-scope-and-memory`, minimum score 7)

Rule: The adapter is a single-dependency class that changes no existing file, and the two decisions it embodies are written to memory. 10 = one-argument constructor, clean imports, no existing file in the diff, both decision lines and the blocker resolution present; 8 = all present with minor wording gaps; below 7 = an existing adapter or Adb edited, or the commandFailed exception unrecorded.

Pass criteria:
- `AndroidAppUninstaller implements AppUninstaller` with constructor `(private readonly adb: Adb)` only — no config object, no timeout, no import of NOT_READY_HINT; imports come only from ../../domain, ./adb.js and ./adb-uninstall-parser.js.
- The baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-09 "$(git write-tree)" -- src/infrastructure; rm -f "$GIT_INDEX_FILE" )` lists only these paths under src/infrastructure/android: the new android-app-uninstaller.ts and android-app-uninstaller.test.ts from this phase, the new adb-uninstall-parser.ts and adb-uninstall-parser.test.ts from the parser phase, and adb.ts and adb.test.ts from the Adb phase. So there is no change to android-app-data-clearer.ts, android-app-installer.ts, android-app-launcher.ts or any existing parser, fixture or test, and the same comparison without `--stat` for adb.ts and adb.test.ts still shows only the Adb phase's additions (the `AppId` import, the `uninstall` method, the `describe('Adb.uninstall', ...)` block) with no removed (`-`) lines — this phase did not touch them.
- decisions.md gains two lines: (1) app_uninstall on an absent app returns APP_NOT_INSTALLED, same as app_clear_data, naming the adb-uninstall.not-installed fixture and the hint; (2) the adapter builds COMMAND_FAILED itself instead of calling Adb.commandFailed, stated as a deliberate exception to the horizon 5 decision chosen by the user at the horizon 9 preview.
- In blockers.md the horizon 8 line 'Which absent-app rule did app_clear_data end up with...' is marked resolved in place (same rule, both APP_NOT_INSTALLED).

Failure examples:
- Adb.commandFailed is changed to fall back to stdout so the adapter can keep calling it — a tidy fix that alters every existing Tool's error path.
- The second decision line is omitted, leaving the code in silent contradiction with the horizon 5 decision.
- The adapter also catches and re-maps DEVICE_NOT_BOOTED, importing NOT_READY_HINT, duplicating what Adb already raises.

Fix hint: Most failures here are inexact literals or a fallback to adb.commandFailed; copy the message, hint and `adb uninstall exited with code <n>: <reason>` strings from the phase contract and assert them with exact equality.

</details>

### Phase 5 — Add app_uninstall Tool and record smoke run

Technical ID: `app-uninstall-tool` · Device Automation · interface layer · medium blast radius (how much existing code the change can affect)

**Goal** — Expose Uninstall App to agents as the tenth Tool, `app_uninstall`, taking `{ device, appId }` and returning the Tool Result `{ ok:true, app:{ id } }`, wired in the server entry point and proven by a recorded run against a real emulator. Deliverable: The `app_uninstall` Tool listed as the tenth Tool by the running server, with `npm run check` green and its S0–S15 real-emulator smoke results recorded in docs/smoke/horizon-09-app-uninstall-smoke.md.

**Why** — Until the Tool is registered and wired, no agent can call the new behaviour. Unit tests use recorded outputs only, so one manual run against a real emulator is the only proof the whole chain works; earlier horizons lost this evidence, so every call's observed result is written down.

**Changes**

- DECISION (f): the three source edits below land together in this one phase, because adding a required member to `AppToolUseCases` breaks typecheck in main.ts and tool-definitions.test.ts until both supply it.
- app-tools.ts: add `const APP_UNINSTALL_DESCRIPTION` with exactly this text: 'Uninstalls an installed app from a booted Android device. `device` is the AVD name or adb serial; `appId` is the Android package name (e.g. com.example.app). Returns `{ app: { id } }`. An app that is not installed is the error APP_NOT_INSTALLED — check with app_info; a protected app the device refuses to remove may be reported the same way. The device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, then retry.' Add `readonly uninstallApp: Pick<UninstallApp, 'execute'>;` to AppToolUseCases, and append a sixth `defineTool({ name: 'app_uninstall', description: APP_UNINSTALL_DESCRIPTION, inputShape: appInputShape, run: (input) => useCases.uninstallApp.execute(input) })` AFTER app_clear_data. Do not change any existing description, name, input shape or order.
- tool-definitions.test.ts, exactly four edits: (1) rename 'lists the nine Tools in the order agents see them' to '...ten Tools...' and append 'app_uninstall' as the last name of the pinned array; (2) add an `uninstallApp` vi.fn fake to `realDefinitions()`; (3) add 'app_uninstall' to the list of Tools whose required arguments are ['device','appId']; (4) add a key-phrase row for app_uninstall pinning 'Uninstalls an installed app', 'APP_NOT_INSTALLED', 'app_info', 'DEVICE_NOT_BOOTED', 'device_boot'. Optionally add a run pass-through assertion for app_uninstall in the style of the app_info one. Change no other assertion.
- main.ts, three additions only: imports of UninstallApp and AndroidAppUninstaller (alphabetical by path, as existing), `const uninstaller = new AndroidAppUninstaller(adb);` after the `clearer` line, and `uninstallApp: new UninstallApp([catalog], uninstaller)` inside `appTools({...})`. No timeout literal, no console.* call.
- Run `npm run check`; it must be green BEFORE the smoke. Then `npm run build` (or the repo's existing way of starting the server over stdio) for the smoke.
- SMOKE — manual, real emulator, ad hoc MCP stdio client kept OUTSIDE the repo (not committed), on the same API 36.1 AVD as earlier horizons; <AVD> is that AVD's Name, <ADDR> is the Address device_boot/device_list reports (expected emulator-5554), APP = com.example.testapp, <APK> = absolute path of tools/test-apk/build/test-app.apk. Make every call below in this order and compare with the PREDICTED Tool Result (literals taken from the code):
- S0 `bash tools/test-apk/build.sh` -> exits 0, <APK> exists. S1 tools/list -> exactly ten Tools, last is app_uninstall. S2 device_boot <AVD> -> ok:true, Device Booted (record JSON). S3 app_install {device:<AVD>, path:<APK>} -> {"ok":true,"app":{"file":"<APK>"}}. S4 app_clear_data {<AVD>, APP} -> {"ok":true,"app":{"id":"com.example.testapp"}}. S5 app_info {<AVD>, APP} -> {"ok":true,"app":{"id":"com.example.testapp","installed":true}}. S6 app_uninstall {device:<AVD> (by Name), APP} -> {"ok":true,"app":{"id":"com.example.testapp"}}. S7 app_info {<AVD>, APP} -> ..."installed":false.
- S8 app_uninstall {<AVD>, APP} again -> {"ok":false,"error":{"code":"APP_NOT_INSTALLED","message":"App com.example.testapp is not installed on <ADDR>","hint":"Check with app_info; if it reports the app installed, the device refused to remove it."}}. S9 app_clear_data {<AVD>, APP} on the absent app -> code APP_NOT_INSTALLED, message `App com.example.testapp is not installed on <ADDR>`, hint `Install it with app_install, or check with app_info.`. S10 app_uninstall {<AVD>, appId:"nodots"} -> code INVALID_ARGUMENT, message `Invalid app id: "nodots"`, hint `Use two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most 255 characters in total, e.g. com.example.app.`.
- S11 REINSTALL: app_install {<AVD>, <APK>} -> ok:true (uninstall consumed the app; without this step S12 would be APP_NOT_INSTALLED). S12 app_uninstall {device:<ADDR> (by Address), APP} -> {"ok":true,"app":{"id":"com.example.testapp"}}. S13 device_shutdown <AVD> -> ok:true (record JSON). S14 app_uninstall {device:<AVD> (by Name), APP} -> code DEVICE_NOT_BOOTED, message `Device <AVD> is not running`, hint `call device_boot first` (this comes from Device lookup, NOT Adb's 'call device_boot and wait for it to return'). S15 app_uninstall {device:<ADDR> (stale Address), APP} -> code DEVICE_NOT_FOUND, message `No device named or addressed <ADDR>`, hint `Call device_list to see available devices.`.
- Not reproducible in the smoke and therefore proven by unit tests only — say so in the record: mid-boot (single capture), Adb-level 'is not running', COMMAND_FAILED, COMMAND_TIMEOUT. Data removal beyond app_info installed:false is not observable (test app not debuggable).
- EVIDENCE, primary (grading failed on this in horizons 5, 6 and 8): create the new committed file docs/smoke/horizon-09-app-uninstall-smoke.md (the docs/smoke/ directory does not exist yet — create it). It opens with the date, the AVD Name, <ADDR> and <APK> actually used, then has one section or table row per call S0–S15 showing the call (tool and arguments), the PREDICTED Tool Result and the full OBSERVED Tool Result JSON side by side, untruncated and copied verbatim from the client output. The observed JSON must be the actual text returned, not the prediction and not a summary. This file is not subject to the 240-character memory cap. For S0 record the exit code and the APK path; for S1 record the ten Tool names in order. Include the 'not reproducible in the smoke' note from the step above, and end with one closing line stating whether every observed result matched its prediction and naming any mismatch; a mismatch is a finding to fix or record, never to be edited to match.
- EVIDENCE, memory: append to docs/roadmaps/emulator-mcp/discoveries.md ONE LINE PER CALL S0–S15, each line ≤240 characters, in the form `- <date> | horizon 9 | smoke S<n> <tool> <key args> -> <outcome: ok or the error code> — full result in docs/smoke/horizon-09-app-uninstall-smoke.md`. The outcome is the observed one, not the prediction. Add one closing line stating how many calls matched and naming any mismatched call.
- End state of the smoke (external effect, nothing to roll back): the emulator is shut down and com.example.testapp is uninstalled; no repo file is produced by the smoke other than docs/smoke/horizon-09-app-uninstall-smoke.md and the discoveries.md lines.
- No existing Tool's use case, port, parser or adapter file is edited in this phase or horizon; the allowed shared-file edits are adb.ts + adb.test.ts (new method/block), app-tools.ts, tool-definitions.test.ts, main.ts and GLOSSARY.md.

**Files / areas**

- `src/interface/mcp/app-tools.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `src/interface/main.ts`
- `docs/smoke/horizon-09-app-uninstall-smoke.md`
- `docs/roadmaps/emulator-mcp/discoveries.md`

**How to verify**

- **Tenth Tool registered, described and wired with additions only** — app-tools.ts defines `APP_UNINSTALL_DESCRIPTION` with the contract text (starts 'Uninstalls an installed app from a booted Android device.' and names APP_NOT_INSTALLED, app_info, the protected-app caveat, DEVICE_NOT_BOOTED and device_boot) and a `defineTool` for `app_uninstall` using `appInputShape`, placed after app_clear_data, calling `useCases.uninstallApp.execute(input)`.
- **tool-definitions.test.ts: exactly the four pinned edits** — The pinned name-order test is titled with 'ten Tools' and its array ends with 'app_uninstall'; `realDefinitions()` supplies an `uninstallApp` vi.fn fake.
- **Every call S0–S15 recorded with verbatim observed JSON** — The file exists and opens with the run date, the AVD Name, the Device Address and the absolute APK path actually used; it has sixteen separately labelled entries S0, S1, ... S15 in that order — count them.
- **Observed outcomes prove the chain; mismatches reported, not edited** — Observed results show: S6 and S12 `ok:true` with `app.id` com.example.testapp (S6 called by Name, S12 by Address, with S11 app_install ok:true between them); S5 `installed:true` and S7 `installed:false`; S8 and S9 code APP_NOT_INSTALLED, each with its own hint (S8 'Check with app_info; if it reports the app installed, the device refused to remove it.', S9 'Install it with app_install, or check with app_info.').
- **discoveries.md lines and horizon-wide untouched code** — docs/roadmaps/emulator-mcp/discoveries.md has sixteen new lines, one per call S0–S15, each at most 240 characters, in the form `- <date> | horizon 9 | smoke S<n> <tool> <key args> -> <outcome> — full result in docs/smoke/horizon-09-app-uninstall-smoke.md`, plus one closing line with the number of matching calls and any mismatched call named.

**Done when** — The `app_uninstall` Tool listed as the tenth Tool by the running server, with `npm run check` green and its S0–S15 real-emulator smoke results recorded in docs/smoke/horizon-09-app-uninstall-smoke.md. Every check under *How to verify* passes its bar.

**Depends on** — Add Uninstall App use case and port, Add Android App Uninstaller adapter

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

**Tenth Tool registered, described and wired with additions only** (`tool-definition-and-wiring`, minimum score 8)

Rule: app_uninstall is the last of ten Tools with the contract's description and the shared app input shape, wired in main.ts by additions only. 10 = description character-exact, placement and wiring exactly as specified, diffs of the three files show only the planned additions; 8 = all correct with the pinned key phrases present; below 7 = an existing Tool's name, description, order or wiring changed.

Pass criteria:
- app-tools.ts defines `APP_UNINSTALL_DESCRIPTION` with the contract text (starts 'Uninstalls an installed app from a booted Android device.' and names APP_NOT_INSTALLED, app_info, the protected-app caveat, DEVICE_NOT_BOOTED and device_boot) and a `defineTool` for `app_uninstall` using `appInputShape`, placed after app_clear_data, calling `useCases.uninstallApp.execute(input)`.
- main.ts gains only: the UninstallApp and AndroidAppUninstaller imports, `const uninstaller = new AndroidAppUninstaller(adb);` after the `clearer` line, and `uninstallApp: new UninstallApp([catalog], uninstaller)` inside `appTools({...})` — no timeout literal and no console call.
- The baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff refs/baselines/horizon-09 "$(git write-tree)" -- src/interface/mcp/app-tools.ts src/interface/main.ts; rm -f "$GIT_INDEX_FILE" )` shows no modified or removed line belonging to the nine existing Tools (descriptions, names, input shapes, order, construction); any removed (`-`) line is paired with an added line that differs only by the app_uninstall addition (for example a member added to `AppToolUseCases` or to the `appTools({...})` call).

Failure examples:
- The description drops the sentence 'a protected app the device refuses to remove may be reported the same way', promising agents more than the capture proves.
- A new input shape is declared for app_uninstall instead of reusing `appInputShape`, or the Tool is inserted before app_clear_data so the pinned order changes.
- main.ts passes a dedicated uninstall timeout to the adapter or Adb config, against the binding 30 s default decision.

**tool-definitions.test.ts: exactly the four pinned edits** (`pinned-definition-test-edits`, minimum score 8)

Rule: The Tool-definition test pins ten names, the required arguments and the key phrases for app_uninstall, with no other assertion changed. 10 = the four edits plus a run pass-through assertion and nothing else in the diff; 8 = exactly the four edits; below 7 = an existing assertion weakened or an edit missing.

Pass criteria:
- The pinned name-order test is titled with 'ten Tools' and its array ends with 'app_uninstall'; `realDefinitions()` supplies an `uninstallApp` vi.fn fake.
- 'app_uninstall' is in the list of Tools whose required arguments are ['device','appId'], and a key-phrase row pins 'Uninstalls an installed app', 'APP_NOT_INSTALLED', 'app_info', 'DEVICE_NOT_BOOTED' and 'device_boot'.
- The baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff refs/baselines/horizon-09 "$(git write-tree)" -- src/interface/mcp/tool-definitions.test.ts; rm -f "$GIT_INDEX_FILE" )` shows no other assertion changed: every removed (`-`) line is one of the lines the four edits replace (test title, name array, fake list, argument list).

Failure examples:
- The name list is updated but the key-phrase row is forgotten, so the description could lose 'APP_NOT_INSTALLED' without a red test.
- The exact-order assertion is relaxed to `toContain('app_uninstall')` to get green quickly.
- The test title still says 'nine Tools' while the array holds ten names.

**Every call S0–S15 recorded with verbatim observed JSON** (`smoke-evidence-verbatim`, minimum score 8)

Rule: docs/smoke/horizon-09-app-uninstall-smoke.md is a call-by-call record of a real run: each of S0–S15 shows the call, the predicted Tool Result and the full observed Tool Result exactly as the client printed it. This is the dimension that failed in horizons 5, 6 and 8 because results were summarised. 10 = sixteen entries, each with untruncated observed JSON containing real values, header complete, closing line present; 8 = all sixteen present and verbatim with a minor header gap; below 8 = any call missing, summarised ('ok', 'as predicted', 'same as S6'), truncated with '...', or showing placeholders in the observed column.

Pass criteria:
- The file exists and opens with the run date, the AVD Name, the Device Address and the absolute APK path actually used; it has sixteen separately labelled entries S0, S1, ... S15 in that order — count them.
- Each of S2–S15 shows three things: the Tool name with its arguments, the predicted Tool Result, and an observed Tool Result that is complete parseable JSON starting with `{"ok":` — never a word like 'ok', 'matches', 'as predicted', a reference to another entry, or an ellipsis.
- Observed JSON carries the real run values, not placeholders: no `<AVD>`, `<ADDR>` or `<APK>` appears in any observed result; the address and AVD name in observed messages equal the ones in the file header; S2 and S13 show the device Tools' full returned JSON.
- S0 records the build script's exit code and the APK path; S1 lists all ten Tool names in the order returned, ending with app_uninstall.

Failure examples:
- A tidy table whose Observed column reads 'ok:true', 'APP_NOT_INSTALLED (matches)' for each row — an honest summary of a real run, and exactly what failed grading before.
- The observed column is the prediction pasted with placeholders substituted, so error results lack fields the server really returns or S2/S13 show only `{"ok":true}` where the device Tool returns a Device object.
- Entries S14 and S15 are merged into one 'after shutdown' paragraph, or S0/S1 are omitted as 'setup'.

**Observed outcomes prove the chain; mismatches reported, not edited** (`smoke-outcomes-and-honest-mismatches`, minimum score 8)

Rule: The recorded run actually exercises every outcome it claims, in an order that makes each result meaningful, and states plainly where observation differed from prediction. 10 = every key observed outcome present with exact code/message/hint, the unproven list stated, an explicit match verdict; 8 = all outcomes present and the verdict line present; below 7 = a success case silently became APP_NOT_INSTALLED, or a mismatch was hidden by rewriting prediction or observation.

Pass criteria:
- Observed results show: S6 and S12 `ok:true` with `app.id` com.example.testapp (S6 called by Name, S12 by Address, with S11 app_install ok:true between them); S5 `installed:true` and S7 `installed:false`; S8 and S9 code APP_NOT_INSTALLED, each with its own hint (S8 'Check with app_info; if it reports the app installed, the device refused to remove it.', S9 'Install it with app_install, or check with app_info.').
- S10 observed code INVALID_ARGUMENT; S14 observed code DEVICE_NOT_BOOTED with message `Device <real AVD name> is not running` and hint `call device_boot first`; S15 observed code DEVICE_NOT_FOUND with message `No device named or addressed <real address>`.
- The file names what the smoke could not reproduce and is therefore proven by unit tests only (mid-boot, Adb-level 'is not running', COMMAND_FAILED, COMMAND_TIMEOUT, data removal beyond installed:false) and ends with one line saying whether every observed result matched its prediction, naming each mismatched call.
- Where an observed result differs from its prediction, both are left as they were and the difference is named in the closing line and in discoveries.md; the prediction text in the file equals the phase contract's prediction.

Failure examples:
- S11 reinstall is skipped, S12 returns APP_NOT_INSTALLED, and the record lists S12 as 'ok' or quietly changes S12's prediction to APP_NOT_INSTALLED.
- S14 observes the hint 'call device_boot and wait for it to return' (Adb's hint) instead of 'call device_boot first' and the difference is not flagged because the code DEVICE_NOT_BOOTED matched.
- The closing line says 'all matched' while one observed message visibly differs from its prediction.

**discoveries.md lines and horizon-wide untouched code** (`memory-lines-and-horizon-scope`, minimum score 7)

Rule: Project memory carries one short line per smoke call pointing at the evidence file, and the horizon as a whole edited no existing Tool's use case, port, parser or adapter. 10 = sixteen lines in the exact form plus a closing count line, outcomes agreeing with the smoke file, and a clean horizon diff; 8 = sixteen lines present and consistent; below 7 = lines missing or contradicting the smoke file, or an out-of-list source file modified.

Pass criteria:
- docs/roadmaps/emulator-mcp/discoveries.md has sixteen new lines, one per call S0–S15, each at most 240 characters, in the form `- <date> | horizon 9 | smoke S<n> <tool> <key args> -> <outcome> — full result in docs/smoke/horizon-09-app-uninstall-smoke.md`, plus one closing line with the number of matching calls and any mismatched call named.
- Each line's outcome (ok or the error code) equals the observed outcome for the same call in the smoke file, not the prediction.
- Across the horizon, the baseline comparison `( export GIT_INDEX_FILE="$(mktemp -u)"; git read-tree HEAD && git add -A && git diff --stat refs/baselines/horizon-09 "$(git write-tree)" -- src GLOSSARY.md; rm -f "$GIT_INDEX_FILE" )` lists exactly these paths and no others: the modified pre-existing files src/infrastructure/android/adb.ts, src/infrastructure/android/adb.test.ts, src/interface/mcp/app-tools.ts, src/interface/mcp/tool-definitions.test.ts, src/interface/main.ts and GLOSSARY.md, plus the new files src/domain/app/app-uninstaller.ts, src/application/uninstall-app.ts, src/application/uninstall-app.test.ts, src/infrastructure/android/adb-uninstall-parser.ts, src/infrastructure/android/adb-uninstall-parser.test.ts, src/infrastructure/android/android-app-uninstaller.ts and src/infrastructure/android/android-app-uninstaller.test.ts; the smoke client script is not in the repo and no file other than the smoke record and discoveries.md was produced by the smoke.

Failure examples:
- One summary line 'smoke S0–S15 all passed' is appended instead of one line per call.
- The discoveries lines are written from the predictions before the run, and S12's line says ok while the smoke file shows an error.
- The ad hoc MCP client script is left in the repo under scripts/ or tools/, or an existing adapter was touched to fix something the smoke revealed without recording it.

Fix hint: The smoke record is the likely failure: re-run the client and paste each S0–S15 response as raw JSON under its own heading next to the unchanged prediction, then state any mismatch in the closing line instead of editing either side.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| uninstall fixtures: contents | All 13 files exist (untracked in git). success: exitcode `0\n`, stdout `Success\n`, stderr empty (0 bytes). not-installed: exitcode `1\n`, stdout `Failure [DELETE_FAILED_INTERNAL_ERROR]\n`, stderr empty. mid-boot: exitcode `20\n`, stdout empty, stderr `cmd: Can't find service: package\n`. device-not-running: exitcode `1\n`, stdout empty, stderr `adb: device 'emulator-5556' not found\n`. Every non-empty file ends in exactly one trailing newline. | src/infrastructure/android/__fixtures__/ | The parser must trim before comparing (as pm-clear-parser does) and exitcode must be read with Number(...trim()). The device-not-running fixture names serial emulator-5556, so any test using it must call uninstall with DeviceId 'emulator-5556' and args ['-s','emulator-5556','uninstall',<appId>], because throwIfNotRunning compares against the serial passed in. |
| uninstall fixtures: timing and app id | adb-uninstall.timing.txt is a TSV with header `scenario\twall_clock_s\tcommand` and four rows: success 0.41, not-installed 0.08, device-not-running 0.02 (emulator-5556), mid-boot 0.04; every command is `adb -s <serial> uninstall com.example.testapp`. The not-installed capture used com.example.testapp after it was removed, not a never-installed id. | src/infrastructure/android/__fixtures__/adb-uninstall.timing.txt | No capture phase and no timeout parameter are needed (0.41 s x3 -> 5 s, under 30 s). timing.txt does not match the `adb-uninstall.<case>.exitcode.txt` pattern, so a readdirSync-based 'every captured case has an expectation' test will yield exactly four cases. |
| Adb as it stands | adb.ts public surface: `listEmulators(): Promise<ListedEmulator[]>`, `shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>`, `install(serial: DeviceId, file: AppPackageFile, timeoutMs: number): Promise<CommandOutput>`, `console(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>`, `commandFailed(what: string, output: CommandOutput): DomainError`; exported `NOT_READY_HINT = 'call device_boot and wait for it to return'`. Only install takes a timeout; private `run(args, timeoutMs = this.config.commandTimeoutMs)` supplies the default. AdbConfig has exactly `adbPath: string` and `commandTimeoutMs: number`. | src/infrastructure/android/adb.ts | Adb.uninstall should be `uninstall(serial: DeviceId, app: AppId): Promise<CommandOutput>` calling `this.run(['-s', serial, 'uninstall', app])` with no timeout argument; adb.ts will need a new type import of AppId from src/domain/app/app-id.js (it already imports AppPackageFile from the domain, so this is within the layering). |
| Adb exit-20 rule is inline in shell() | `const SERVICE_MISSING = /^cmd: Can't find service: \S+$/;` is a module-level constant, but the check itself is inline in shell() (lines 38-44): `output.exitCode === 20 && output.stdout.trim() === '' && SERVICE_MISSING.test(output.stderr.trim())` -> `new DomainError('DEVICE_NOT_BOOTED', `Device ${serial} has not finished booting`, NOT_READY_HINT)`. `private throwIfNotRunning(serial, output)` (lines 62-66) matches `output.stderr.trim() === `adb: device '${serial}' not found`` and is called by shell() and install() only; install() does not apply the exit-20 rule; console() applies neither. | src/infrastructure/android/adb.ts | There is no reusable exit-20 helper: the plan must choose explicitly between duplicating the three-condition check inside uninstall() (leaves shell() untouched) or extracting a private helper that shell() then calls (edits an existing Tools' code path). Given the user's 'existing Tools' code is not changed' rule, the phase should state which and require the existing 'Adb.shell and Adb.console' tests to pass unmodified. |
| COMMAND_FAILED construction | `commandFailed(what, output)` returns `new DomainError('COMMAND_FAILED', `${what} exited with code ${output.exitCode}: ${output.stderr.trim()}`)` with no hint. Adapters pass a label: 'adb shell pm clear', 'adb install'. The message carries only stderr. | src/infrastructure/android/adb.ts | The uninstall adapter should call `this.adb.commandFailed('adb uninstall', output)`. Because adb uninstall prints its `Failure [...]` line on stdout, an unexpected stdout failure produces a COMMAND_FAILED message with an empty tail (`adb uninstall exited with code 1: `); the plan should either accept and record that or note it as a known limit, since changing commandFailed would alter existing Tools. |
| adb.test.ts organisation | Describe blocks in order: 'Adb.listEmulators', 'ADB_NOT_FOUND', 'Adb.shell and Adb.console', 'Adb.commandFailed', 'Adb.install'. File-local helpers: `fixture(file)` (readFileSync of `new URL('./__fixtures__/'+file, import.meta.url)`), `captured(slug, kase)` returning `{ exitCode, stdout, stderr }`, `setup()` (commandTimeoutMs TIMEOUT_MS = 4_321, ADB = '/opt/sdk/platform-tools/adb', SERIAL = 'emulator-5554'), and `rejection(promise): Promise<DomainError>`. The Adb.install block asserts: timeout used, device-not-running via `captured('adb-install','device-not-running')` with serial emulator-5556, raw pass-through cases, ADB_NOT_FOUND via `runner.failNotFound`, COMMAND_TIMEOUT via `runner.failTimeout`. | src/infrastructure/android/adb.test.ts | Add a new `describe('Adb.uninstall', ...)` block reusing `captured('adb-uninstall', kase)` and `setup()`; assert args `['-s', SERIAL, 'uninstall', <appId>]` with timeoutMs TIMEOUT_MS (the default), mid-boot -> DEVICE_NOT_BOOTED 'has not finished booting', device-not-running (emulator-5556) -> 'is not running', success and not-installed returned raw, ADB_NOT_FOUND and COMMAND_TIMEOUT pass-through. No existing block needs editing. |
| template: port and use case | Port: `export interface AppDataClearer { clearData(device: BootedDevice, app: AppId): Promise<void>; }` (type-only imports from ../device/device.js and ./app-id.js). Use case: `class ClearAppData { constructor(private readonly catalogs: readonly DeviceCatalog[], private readonly clearer: AppDataClearer) }` with `execute(input: { readonly device: string; readonly appId: string }): Promise<{ app: { id: string } }>` doing `lookUpBootedDevice(this.catalogs, input.device)` first, then `AppId.parse(input.appId)`, then the port call, returning `{ app: { id: appId } }`. | src/application/clear-app-data.ts | Create src/domain/app/app-uninstaller.ts (`AppUninstaller { uninstall(device: BootedDevice, app: AppId): Promise<void> }`) and src/application/uninstall-app.ts (`UninstallApp`) as line-for-line analogues; Device lookup precedes AppId parsing, so unknown Device + invalid appId yields DEVICE_NOT_FOUND and shut-down Device + invalid appId yields DEVICE_NOT_BOOTED. |
| template: use case test | clear-app-data.test.ts has 8 cases built on local `device(state)`, `catalog(devices)` and `fakeClearer(outcome?)` (records `{address, app}` calls): success by Name and by Address (it.each), shut-down -> DEVICE_NOT_BOOTED with hint 'call device_boot first' and no port call, DEVICE_NOT_BOOTED before invalid appId, DEVICE_NOT_FOUND before invalid appId, INVALID_ARGUMENT on a booted device, DEVICE_NOT_FOUND for unknown device, DomainError code/message/hint carried through, non-Domain error propagated by identity. | src/application/clear-app-data.test.ts | uninstall-app.test.ts should mirror these 8 cases with a fake App Uninstaller; note the lookup-layer DEVICE_NOT_BOOTED hint is 'call device_boot first', which differs from Adb's NOT_READY_HINT, so the smoke's after-shutdown-by-Name prediction must use the lookup message `Device <name> is not running` and hint 'call device_boot first'. |
| template: parser | pm-clear-parser.ts exports `type PmClearOutcome = 'cleared' \| 'not-installed' \| 'error'` (a string union, not a kind-object) and `parsePmClear(output: CommandOutput)` using exact trimmed equality on exitCode + stdout + stderr; it has no not-booted outcome and comments that mid-boot is mapped by Adb.shell. Its test builds an `expected: Record<string, Outcome>` over every captured case found by readdirSync (success, not-installed, device-not-running -> 'error', mid-boot -> 'error') plus near-miss negatives (success text with exit 1, extra line, text on the wrong stream, empty output with exit 0). By contrast adb-install-parser.ts returns `{ kind: ... }` objects, has a 'not-booted' kind and uses double quotes. | src/infrastructure/android/pm-clear-parser.ts | Model adb-uninstall-parser.ts on pm-clear-parser: e.g. `'uninstalled' \| 'not-installed' \| 'error'`, success = exit 0 && stdout 'Success' && stderr '', not-installed = exit 1 && stdout 'Failure [DELETE_FAILED_INTERNAL_ERROR]' && stderr ''. Note the absent-app text is on stdout here (pm clear's 'Failed' is on stderr). The parser test must map the mid-boot and device-not-running captures to 'error' because Adb raises before the parser is reached. Use the name 'error', not 'unexpected', to match the two existing parsers. |
| template: adapter and its literals | AndroidAppDataClearer takes only `adb: Adb`, calls `this.adb.shell(device.address, ['pm','clear', app])`, and throws `new DomainError('APP_NOT_INSTALLED', `App ${app} is not installed on ${device.address}`, 'Install it with app_install, or check with app_info.')`, else `this.adb.commandFailed('adb shell pm clear', output)`. It does not import NOT_READY_HINT (Adb raises both DEVICE_NOT_BOOTED cases); only android-app-installer.ts imports `NOT_READY_HINT` from './adb.js', for its parser's 'not-booted' kind. AndroidAppInstaller additionally takes `{ installTimeoutMs }` and calls `this.adb.install(device.address, file, this.config.installTimeoutMs)`. | src/infrastructure/android/android-app-data-clearer.ts | AndroidAppUninstaller is the clearer's shape with `this.adb.uninstall(device.address, app)`: one constructor argument, no config object, no NOT_READY_HINT import. The hint literal 'Install it with app_install, or check with app_info.' fits clear-data; for uninstall the plan must fix its own literal in the phase contract (per-adapter pattern) so the adapter test and the smoke prediction quote the same string. |
| template: adapter test | android-app-data-clearer.test.ts uses the real Adb over FakeCommandRunner (`commandTimeoutMs: 7_321`), a BootedDevice literal with address emulator-5554, app com.example.testapp, and six cases: success asserts `runner.calls` equals one call with `timeoutMs: TIMEOUT_MS`; not-installed asserts code + exact message + hint; mid-boot and device-not-running assert DEVICE_NOT_BOOTED with exact messages and hint; unknown output -> COMMAND_FAILED matching /^adb shell pm clear exited with code 1/; COMMAND_TIMEOUT passed through by identity via `runner.respondWithSequence(ADB, ARGS, [timeout])`. Its device-not-running case works on emulator-5554 because the pm-clear fixture was captured on 5554. | src/infrastructure/android/android-app-data-clearer.test.ts | The uninstall adapter test cannot copy the device-not-running case as is: the adb-uninstall fixture says emulator-5556, so that case needs a BootedDevice whose address is emulator-5556 (or the readiness assertions stay in adb.test.ts only, as the success definition says, and the adapter test covers success, not-installed, unknown output and timeout). |
| Tool definition and factory shape | app-tools.ts declares one module-level `*_DESCRIPTION` string constant per Tool, `export interface AppToolUseCases` with `readonly clearAppData: Pick<ClearAppData, 'execute'>` etc., a shared `const appInputShape = { device: z.string(), appId: z.string() }`, and `export function appTools(useCases: AppToolUseCases): ToolDefinition[]` returning `defineTool({ name, description, inputShape, run: (input) => useCases.x.execute(input) })` entries in order app_info, app_launch, app_terminate, app_install, app_clear_data. APP_CLEAR_DATA_DESCRIPTION reads: 'Clears all stored data of an installed app on a booted Android device and leaves the app installed. `device` is the AVD name or adb serial; `appId` is the Android package name (e.g. com.example.app). Returns `{ app: { id } }`. An app that is not installed is the error APP_NOT_INSTALLED — check with app_info. The device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, then retry.' | src/interface/mcp/app-tools.ts | Add `APP_UNINSTALL_DESCRIPTION`, `readonly uninstallApp: Pick<UninstallApp, 'execute'>` in AppToolUseCases, and a sixth defineTool using appInputShape appended after app_clear_data (tenth overall). Adding a required member to AppToolUseCases breaks typecheck in main.ts and tool-definitions.test.ts until both pass it, so Tool definition, main.ts wiring and the test update must land in one phase. |
| tool-definitions.test.ts pins | The test titled 'lists the nine Tools in the order agents see them' pins the exact ordered array ending in 'app_clear_data'. `realDefinitions()` builds `appTools({ getAppInfo, launchApp, terminateApp, installApp, clearAppData })` from vi.fn fakes. Other assertions: required arguments (`['app_info','app_launch','app_terminate','app_clear_data']` -> ['device','appId']), a per-Tool key-phrase it.each (app_clear_data: 'leaves the app installed', 'APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED', 'device_boot'), plus run pass-through checks for device_boot, app_info and app_install only. | src/interface/mcp/tool-definitions.test.ts | Four edits are required here: rename the test to 'ten Tools' and append 'app_uninstall', add an `uninstallApp` fake to realDefinitions, add 'app_uninstall' to the device+appId required-arguments loop, and add a key-phrase row (e.g. 'APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED', 'device_boot'). The description text must contain whatever phrases the row pins. |
| main.ts wiring | main.ts constructs `const adb = new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 30_000 })`, then adapters one per line (`const installer = new AndroidAppInstaller(adb, { installTimeoutMs: 35_000 }); const clearer = new AndroidAppDataClearer(adb);`) and passes use cases inline: `clearAppData: new ClearAppData([catalog], clearer)` inside `...appTools({...})`. Imports are alphabetical by path. | src/interface/main.ts | Wiring is three additions: two imports (UninstallApp, AndroidAppUninstaller), `const uninstaller = new AndroidAppUninstaller(adb);`, and `uninstallApp: new UninstallApp([catalog], uninstaller)`. No timeout literal is added. main.ts has no unit test; only typecheck and the smoke cover it. |
| ErrorCode list | `ErrorCode` is exactly: 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND' \| 'DEVICE_NOT_BOOTED' \| 'APP_NOT_INSTALLED' \| 'APP_INSTALL_FAILED'. DomainError signature is `constructor(code: ErrorCode, message: string, hint?: string)`. | src/domain/shared/errors.ts | All three codes app_uninstall needs exist; errors.ts must not be touched in this horizon. |
| GLOSSARY.md | The 'Clear App Data' entry exists at line 51 in the form: `**Clear App Data**:` / `Wiping everything an installed app has stored on a Device while leaving the app installed.` / `_Avoid_: reset app, wipe app`. It sits between **Adb** and **App Package File**. There is no 'Uninstall App', 'App Uninstaller', 'App Identifier', 'App Install' or 'Capture' entry, and no entry for any port name (no 'App Data Clearer' / 'App Installer'). GLOSSARY.md already has uncommitted modifications. | GLOSSARY.md | Add only `**Uninstall App**:` in the same three-line form (bold term with colon, one-sentence definition, `_Avoid_:` line), placed next to Clear App Data, in the phase before the use case code. Port names are not glossary terms in this repo, so do not add 'App Uninstaller'. |
| architecture backlog | docs/architecture-backlog.md still contains the single section '## Boot port and Ownership (agreed 2026-10-02)', stated as due at the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. | docs/architecture-backlog.md | Carry it forward untouched; uninstall touches no lifecycle code, so no phase schedules or edits it. |
| smoke: tooling and horizon 8 evidence | tools/test-apk/build.sh exists (default variant builds com.example.testapp into tools/test-apk/build/test-app.apk, which is already built; JAVA_HOME defaults to Android Studio's jbr, build-tools 36.1.0) and is the only .sh in the repo; there is no smoke script or smoke test file, so the smoke is an ad hoc MCP stdio client kept outside the repo. The horizon 8 smoke lines in discoveries.md (lines 254-267) have been compressed: each now ends `-> — see horizon-08 roadmap.md` with the observed Tool Result JSON removed, including 'absent app' (appId com.example.absent) and 'stale Address after shutdown' (device emulator-5554). The outcomes survive only as a summary in next-horizon-brief.md line 97: APP_NOT_INSTALLED for the absent app and DEVICE_NOT_FOUND for the stale Address after shutdown; 'data clearing not observable' (run-as: package not debuggable). | docs/roadmaps/emulator-mcp/discoveries.md | The smoke phase must predict results from code literals rather than from recorded JSON: lookup gives DEVICE_NOT_FOUND `No device named or addressed <id>` (hint `Call device_list to see available devices.`) and DEVICE_NOT_BOOTED `Device <name> is not running` (hint `call device_boot first`). Since earlier smoke lines lost their JSON to compression, the phase should require the full observed Tool Result JSON per call to be written where the verifier reads it (roadmap/status as well as discoveries.md), and should list every call explicitly, including a reinstall before each success case. |
| test and fixture conventions | There are 36 co-located `*.test.ts` files under src (vitest, `npm run check` = `tsc --noEmit && eslint . && vitest run`). There is no shared fixture helper: every test file redeclares `const fixture = (file) => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')` plus a per-slug loader (`pmClear(kase)`, `captured(slug, kase)`). FakeCommandRunner (src/infrastructure/command/fake-command-runner.ts) offers respondWith, respondWithSequence, failNotFound, failTimeout and a `calls` log of `{ command, args, timeoutMs }`. | src/infrastructure/android/pm-clear-parser.test.ts | New files: uninstall-app.test.ts, adb-uninstall-parser.test.ts, android-app-uninstaller.test.ts, each with its own local `fixture` and `adbUninstall(kase)` loader; do not introduce a shared fixture helper (it would be a cross-Tool refactor outside scope). Expect the test-file count to go from 36 to 39. |
| spec sections 6 and 25 | Section 6 ('# 6. App Management Tools', line 292) gives for `## app_uninstall` only the Android command `adb -s emulator-5554 uninstall com.example.app` and the iOS command `xcrun simctl uninstall booted com.example.app`; no input schema, output JSON or error list. Section 25 (line 1619) lists generic codes including DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, COMMAND_TIMEOUT and nothing uninstall-specific. Line 1379 sketches `uninstallApp(deviceId: string, appId: string): Promise<void>` on a backend interface. | docs/emulator_mcp.md | The spec constrains only the command line (plain `uninstall <pkg>`, no -k / --user); input `{ device, appId }` and output `{ app: { id } }` come from the repo's app Tool convention, and all error mappings come from the fixtures. |
| guard g1: domain imports | The new port file lives under src/domain/app and the template port uses only `import type` of BootedDevice and AppId from within src/domain. | src/domain/app/app-data-clearer.ts | app-uninstaller.ts must import only from src/domain (type-only), never from application/infrastructure/interface or fs/child_process. |
| guard g2: application imports | clear-app-data.ts imports only from ../domain and ./device-lookup.js; its test imports no fs and loads no fixtures (it uses an in-memory fake port). | src/application/clear-app-data.ts | uninstall-app.ts and uninstall-app.test.ts must not import the Android adapter, Adb, FakeCommandRunner or node:fs; fixtures are loaded only in src/infrastructure tests. |
| guard g3: infrastructure imports | adb.ts and the adapters import from ../../domain and ../command only; adb.ts already imports a domain value object type (AppPackageFile) for install. | src/infrastructure/android/adb.ts | Adb.uninstall may take `AppId` via a type import from src/domain/app/app-id.js; the parser and adapter must not import anything from src/interface (e.g. no reuse of description strings). |
| guard g4: console and type-checked lint | The only console use in the touched files is `console.error` in main.ts; adapters and parsers have none. Existing adapter tests type `rejection()` results as `unknown` and narrow with toBeInstanceOf / `as DomainError` to satisfy type-checked rules. | src/interface/main.ts | New code must add no console.* calls, and new tests should copy the existing `rejection` helper pattern rather than using untyped catch values, so `eslint .` stays green. |
| working tree state | Horizon 8 is entirely uncommitted: app-data-clearer.ts, clear-app-data.ts(+test), the pm-clear and adb-uninstall fixtures and the horizon-08 roadmap files are untracked (`??`), and main.ts, app-tools.ts, tool-definitions.test.ts, GLOSSARY.md and the project-memory files are modified (`M`). docs/roadmaps/.tmp/ is untracked. No file under src mentions 'uninstall' other than the fixtures. | /Users/dimitrykatz/workspace/Projects/emulator-mcp | Phases must build on the working tree as is and must not include any git stash/reset/clean step; a 'diff against the previous commit' check for unchanged Tools will also show horizon 8's changes, so the 'no existing Tool changed' evidence must be scoped to the files this horizon edits rather than to `git diff HEAD`. |

## Repo guards this plan works under

| What it enforces | When it fires | Defined in | Phases and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process / fs / fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: src/domain/app/app-uninstaller.ts uses only `import type` from src/domain (device.js, app-id.js); no application/infrastructure/interface, fs or child_process import. |
| Files under src/application may not import from src/infrastructure or src/interface, nor child_process / fs / fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: uninstall-app.ts and its test import only from ../domain and ./device-lookup.js; the test uses an in-memory fake port, loads no fixtures and imports no node:fs, Adb or FakeCommandRunner. |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 2: adb.ts gains only a type import from src/domain/app/app-id.js; nothing from src/interface. Phase 3: the parser and its test import only from ../command and node:fs (test only); nothing from src/interface. Phase 4: the adapter imports only from ../../domain, ./adb.js and ./adb-uninstall-parser.js; nothing from src/interface (no reuse of Tool description strings). |
| console.* is forbidden everywhere except console.error (stdout carries the MCP protocol); type-checked typescript-eslint recommended rules also apply to every .ts file. | on lint (npm run lint, part of npm run check) | eslint.config.js | Applies to every phase; checked by `npm run check`. |

## Out of Scope

- Any capture phase or Tool opening another Tool group (ui_type / ui_press_key / open_url / set_permission, screen_screenshot, logs) — the user scoped this horizon to uninstall only.
- A shared 'App <id> is not installed' message or not-ready hint helper, and fixing the duplicated hint literal in android-app-launcher.ts — the user decided existing Tools' code is not changed; the uninstall adapter follows the per-adapter pattern.
- Any behaviour or code change to the nine existing Tools (app_info, app_launch, app_terminate, app_install, app_clear_data, device_*) beyond registering the tenth Tool alongside them — same user decision.
- 'Boot port and Ownership' from docs/architecture-backlog.md — settled and carried forward, not reopened: uninstall touches no device lifecycle; it stays due at the next horizon that does, at the latest before the first iOS Booter adapter.
- iOS app_uninstall via simctl — the vision delivers iOS later behind the same ports; no simulator work in this horizon.
- Uninstall variants (`-k` keep data, `--user`, system or protected packages) — the spec gives only the plain command and no capture exists for them.
- A new ErrorCode such as APP_UNINSTALL_FAILED for a device refusal — needs a capture plus a user decision under the first-emitter rule; refusals stay COMMAND_FAILED (or the generic-failure limit noted in risks).
- An App Inspector pre-check before uninstall — binding horizon 5 decision: APP_NOT_INSTALLED comes from each command's own output.
- A dedicated uninstall timeout in main.ts or AdbConfig — binding horizon 8 decision keeps the default 30 s Adb timeout.
- New capture work for uninstall (retrying mid-boot, refusal shapes, large apps) — the fixtures exist and capture-before-mechanism is already satisfied; unanswered shapes stay open blockers.
- Turning the real-emulator smoke into a committed script or automated e2e test — decisions keep automated gates emulator-free and the smoke manual and recorded.
- Glossary entries for App Identifier, Capture and App Install as ride-alongs — only 'Uninstall App' is needed by this horizon's code; the others are separate documentation work.
- Resolving the unrelated open blockers (adb shell quoting for input text / am start -d / pm grant, binary stdout, artifacts directory, large-.apk install timing, install rejection shapes, install timeout aftermath, monkey exit 137) — none is consumed by uninstall; they stay open with their reasons.
- Proving that data is gone after uninstall beyond app_info installed:false — the test app is not debuggable, so app data is recorded as not observable.
- Committing horizon 8's uncommitted files or cleaning docs/roadmaps/.tmp/ and the stale MAP.md — repository housekeeping, not part of delivering the Tool.
- Extracting Adb's exit-20 check into a private helper shared by shell() and uninstall() — not needed now: duplicating three conditions is cheaper than editing shell(), an existing Tools' code path the user excluded.
- Passing stdout into Adb.commandFailed for every Tool — not needed now: it would change every existing Tool's error text; instead the uninstall adapter builds its own COMMAND_FAILED message including stdout (a recorded exception chosen by the user at the horizon 9 preview).

## Success Criteria

- Done and correct means all of the following are observable. (1) An MCP client over stdio lists ten Tools including `app_uninstall`, which takes `{ device, appId }` (both z.string()) and returns the Tool Result `{ ok:true, app:{ id } }` on success; the pinned name list in src/interface/mcp/tool-definitions.test.ts holds ten names. (2) Mappings match the fixtures byte for byte: exit 0 + stdout `Success` -> success; exit 1 + stdout `Failure [DELETE_FAILED_INTERNAL_ERROR]` -> APP_NOT_INSTALLED with a hint; exit 20 + stderr `cmd: Can't find service: package` -> DEVICE_NOT_BOOTED 'has not finished booting'; stderr `adb: device '<serial>' not found` -> DEVICE_NOT_BOOTED 'is not running'; any other output (including exit 0 without `Success`) -> COMMAND_FAILED; runner timeout -> COMMAND_TIMEOUT at the default 30 s Adb timeout; invalid appId -> INVALID_ARGUMENT; unknown Device -> DEVICE_NOT_FOUND; Device not Booted -> DEVICE_NOT_BOOTED via Device lookup. (3) The parser unit test reads the adb-uninstall.* fixtures directly and the adapter unit test feeds them through the Fake Command Runner under the real Adb; the use case has its own test with a fake App Uninstaller port; Adb's readiness rules for uninstall are asserted in adb.test.ts only. (4) `npm run check` (typecheck + lint incl. the import-boundary rule + unit tests) is green with no emulator. (5) No new ErrorCode and no new value object are added; no source file of an existing Tool's use case, port, parser or adapter is modified (allowed edits: adb.ts + adb.test.ts for the new method, app-tools.ts, tool-definitions.test.ts, main.ts wiring, GLOSSARY.md). (6) A real-emulator smoke over the ten-Tool chain is recorded in docs/smoke/horizon-09-app-uninstall-smoke.md with each call's full observed Tool Result (short pointer lines in discoveries.md): app_install -> app_clear_data -> app_info installed:true -> app_uninstall ok -> app_info installed:false -> repeat app_uninstall and app_clear_data on the absent app (APP_NOT_INSTALLED each) -> invalid appId (INVALID_ARGUMENT) -> after device_shutdown, app_uninstall by Name (DEVICE_NOT_BOOTED) and by stale Address (DEVICE_NOT_FOUND). (7) Project memory is updated: decisions.md gains the line amending Adb's 'shell and install' not-running/readiness wording to include uninstall and the app_uninstall absent-app outcome with its fixture; the horizon 8 uninstall blockers are marked resolved in place; GLOSSARY.md gains 'Uninstall App' before the code that uses it; the next brief carries 'Agreed work not yet delivered' verbatim.
- Add Uninstall App use case and port: The UninstallApp use case (src/application/uninstall-app.ts) with its 8-case unit test passing under `npm run check`.
- Add uninstall command to Adb: The `Adb.uninstall` method with its new 'Adb.uninstall' describe block in adb.test.ts passing under `npm run check`, all pre-existing adb.test.ts blocks unmodified.
- Add adb uninstall output parser: The `parseAdbUninstall` parser with its fixture-driven unit test passing under `npm run check`.
- Add Android App Uninstaller adapter: The AndroidAppUninstaller adapter with its unit test passing under `npm run check`.
- Add app_uninstall Tool and record smoke run: The `app_uninstall` Tool listed as the tenth Tool by the running server, with `npm run check` green and its S0–S15 real-emulator smoke results recorded in docs/smoke/horizon-09-app-uninstall-smoke.md.

## Alignment Preview

The user accepted the five-phase cut on the first preview (0 redirect rounds) and folded in three of the reviewer's suggestions as small edits to phases 4 and 5:

- Raised: a protected app the device refuses to remove may print the same generic failure line as an absent app. Adopted: the hint and Tool description now say so; the limit stays an open question.
- Raised: an unexpected uninstall failure would have an empty reason. Adopted: the uninstall adapter builds its own failure message including the line Android printed.
- Raised: smoke evidence only in discoveries.md can be lost to the 240-character memory cap. Adopted: full results go to docs/smoke/horizon-09-app-uninstall-smoke.md.
- Raised: horizon 8 is uncommitted, so a stash or clean would remove the base. Not a plan change; committing is the user's call. Phase 1 takes a baseline snapshot so 'unchanged' checks work either way.
- Raised: no phase writes the next brief's carried-forward section. Handled by this planning run: next-horizon-brief.md was rewritten for horizon 10 with the section verbatim.

## Quality Gate

- Path: full (five phases). One gate iteration: critic, evidence screen, heal. No verification call was needed.
- Blockers: 0 raised, 0 discarded on evidence, 0 downgraded, 0 confirmed.
- Healed (major, testable-rubrics): 'unchanged file' checks relied on git diff against HEAD, which cannot see edits to horizon 8's untracked files. Phase 1 now records a baseline snapshot (refs/baselines/horizon-09) and every such check compares against it; the snapshot and comparison commands were tried on a temporary ref during planning and behaved as stated.
- Healed (major, yagni-scope): a deferred entry said the empty failure reason was accepted, contradicting the adapter phase; reworded, and the deferred list no longer repeats the out-of-scope list.
- Healed (minor, success-coverage): success item 3 wrongly said the parser test goes through the real Adb; reworded.
- Accepted debt (minor, phase-blast-radius 7/7): the last phase pairs the Tool definition with the smoke record; consistent with earlier horizons.
- Accepted debt (minor, resources-gathered 7/6): the emulator image and Java toolchain for the smoke are named as phase inputs, not as required materials.
- Accepted debt (minor, respects-repo-guards 8/7): the Tool phase has no note for the repo-wide lint rule (no console calls); its changes already say so.
- Not checked by the critic: the smoke predictions' literal strings for app_install and the invalid-app-id hint were not cross-checked against the code; a mismatch will surface in the smoke record's closing line.
- The healed roadmap was not re-scored (the gate runs once by design). Verdict: passed after healing.

## Cost

9 subagent calls against a stated budget of 8–10 plus up to 2 patch calls: analysis, discovery, decomposition, preview critique, one phase patch (the three adopted adjustments), next-horizon brief, rubrics, critic, healer. No stage overran.

## Full analysis

**Domain shape:** business — decisions.md binds the project to a business shape with one bounded context (Device Automation), and this horizon adds an agent-facing app-management operation with its own outcome rules (absent app, Device not Booted) across the four layers.

| Term | Meaning |
|---|---|
| Uninstall App | Removing an installed app, identified by its App Identifier, from a Booted Device; the use case behind the app_uninstall Tool and a new glossary entry. |
| App Uninstaller | The domain port (one capability) through which Uninstall App asks a platform to remove an app from a Device; its Android adapter is the Android App Uninstaller. |
| App Identifier | The validated package name of an app (dot-separated whitelist segments, two or more, max 255 chars) that an agent passes as appId. |
| Device | An emulator an agent can act on, known by its Name and, while Running, its Address; app Tools require it to be Booted. |
| Device lookup | Finding the one Device an agent referred to by Name or Address, here requiring it to be Booted and raising DEVICE_NOT_FOUND or DEVICE_NOT_BOOTED otherwise. |
| Adb | The single point of contact with the Android Debug Bridge, which gains the uninstall command and decides when a Device is not running or not ready for it. |
| Tool Result | The answer a Tool gives an agent: the data asked for, or an error with a code (e.g. APP_NOT_INSTALLED), a message and an optional hint. |
| Capture | A committed fixture of a real command's stdout, stderr and exit code (adb-uninstall.*) from which every outcome mapping is read rather than assumed. |

**Assumptions**

- Horizon 8 landed as state.md records (completed, nine Tools); its files and the adb-uninstall.* fixtures are present in the working tree but are still uncommitted/untracked per git status — horizon 9 builds on the working tree as is and does not make committing horizon 8 a phase.
- The 13 adb-uninstall fixtures are the complete evidence base: success = exit 0 stdout `Success`; absent = exit 1 stdout `Failure [DELETE_FAILED_INTERNAL_ERROR]` empty stderr; mid-boot = exit 20, empty stdout, stderr `cmd: Can't find service: package`; device-not-running = exit 1, stderr `adb: device 'emulator-5556' not found`; slowest run 0.41 s. No capture phase opens this horizon.
- The user's horizon 8 absent-app rule (APP_NOT_INSTALLED only when the captured output differs from success) applies to app_uninstall; since the fixtures differ, an absent app returns APP_NOT_INSTALLED — the same outcome as app_clear_data, so the two Tool descriptions agree.
- Adb.uninstall is a host-side command (`adb -s <serial> uninstall <appId>`, no `shell`) that takes a Device Address by type and a validated App Identifier, uses the default 30 s Adb timeout (no timeout parameter, no main.ts timeout literal), and applies Adb's existing private not-running rule and strict exit-20 service-missing rule, per the two binding horizon 8 decisions.
- Because Adb raises both DEVICE_NOT_BOOTED cases, the uninstall parser needs no not-booted outcome (mirroring AndroidAppDataClearer, not the install parser); its outcomes are success, not-installed and unexpected.
- Input and output follow the app Tool convention: `{ device, appId }` in, `{ app: { id } }` out, Device lookup (find-a-Booted-Device) before App Identifier validation, as in app_launch.
- APP_NOT_INSTALLED and DEVICE_NOT_BOOTED already exist in ErrorCode, so the first-emitter rule adds nothing; the adapter writes its own 'is not installed' message and hint literal following the per-adapter pattern.
- The smoke uses the test app com.example.testapp rebuilt by `bash tools/test-apk/build.sh` and reinstalled between success cases, on the same API 36.1 AVD as earlier horizons; it stays an ad hoc client outside the repo, as in horizons 1–8.
- Layering, the ESLint import-boundary rule, 'Adb has no port and no fake', and the replaced-not-layered test policy apply unchanged; the port lives in src/domain/app, the use case in src/application, parser and adapter in src/infrastructure/android.

**Risks**

- `Failure [DELETE_FAILED_INTERNAL_ERROR]` is a generic Android failure code, not an 'unknown package' code: a device refusal (system or protected package) is uncaptured and may print the same line, so an installed-but-unremovable app could be reported as APP_NOT_INSTALLED. The parser should match the captured line exactly and the limit be recorded as an open blocker, not assumed away.
- Adding uninstall to Adb's exit-20 rule must not loosen the strict pinned matcher (exit 20, empty stdout, exactly one stderr line) nor change shell/install behaviour; a careless extraction of the inline SERVICE_MISSING check in shell() would alter existing Tools' code paths, which the user excluded.
- Touching adb.ts, app-tools.ts, main.ts and tool-definitions.test.ts is unavoidable; a grader reading 'existing tools' code is NOT changed' strictly could flag these shared files — the plan must state the allowed-edit list explicitly.
- Smoke-evidence grading failed in horizons 5, 6 and 8; without an explicit per-call list with predicted and then actually observed Tool Results, the smoke phase is likely to fail grading again.
- The mid-boot uninstall mapping rests on a single capture (attempt 1 of 5) and is not reproducible in the smoke; it is proven only by the fixture-driven unit test.
- Uninstall success consumes the installed app, so a smoke that forgets to reinstall between cases silently turns success cases into APP_NOT_INSTALLED cases; the test .apk build depends on an explicit JAVA_HOME toolchain that could have drifted.
- A Device that disappears between Device lookup and the uninstall call returns DEVICE_NOT_BOOTED from Adb rather than DEVICE_NOT_FOUND; the smoke's stale-Address expectation (DEVICE_NOT_FOUND from lookup) must not be confused with it.
- Horizon 8's work is uncommitted and docs/roadmaps/.tmp/ is untracked; a stash, reset or cleanup before execution would remove the fixtures and the app_clear_data template this horizon relies on.
- Only the default user and a user-installed package were captured; real-size apps or multi-user devices could behave or time differently against the 30 s timeout — recorded as unproven, not designed for.
