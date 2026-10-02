# Horizon 7 — Android app_install Tool

*A horizon is one small, reviewable slice of the project; a phase is one step with a single deliverable.*

## Executive summary

### 🎯 What are we trying to achieve?

Add one new Tool, `app_install`, to the MCP server: an agent names a Device and the path of an `.apk` file, and the server installs it on the running Android emulator with `adb install -r` and returns the usual result envelope. Done means all seven real `adb install` outputs captured in horizon 6 are covered by unit tests, `npm run check` passes with no emulator, and a real-emulator run (install, then app info, launch and terminate, plus two failing installs) is recorded.

### 🧠 Why does this change need to happen?

The server can already list, boot and shut down emulators and can inspect, launch and terminate apps, but an agent has no way to put an app on the device in the first place. `adb install` reports its outcome as text spread over two output streams and its exit code alone cannot be trusted, so the slice needs a validated path type, a parser written from real captures, and clear error codes for a rejected package, a missing file and a device that is not ready.

### At a glance

- **Phases:** 6
- **Complexity:** Medium — six small steps that each copy an existing pattern; one step changes shared Adb code.
- **Main risk:** the install outcome rules rest on seven captures made with one 8 KB test `.apk` on one emulator image; other Android rejections are assumed to share the same `Failure [...]` shape, and a large `.apk` may exceed the 35 s timeout.
- **Quality target:** every captured outcome maps to the decided result; no existing Tool's listing or Adb shell behaviour changes.
- **Testing focus:** fixture-driven tests on the faked Command Runner, exact argument array and timeout, boundary cases of the path rules, and recorded real-emulator envelopes.

## Implementation plan

### Order of work

```
Phase 1 — Add the App Package File value object
        ↓  (Phase 2 needs: Add the App Package File value object)
Phase 2 — Add the Install App use case
        ↓  (Phase 3 needs: Add the App Package File value object)
Phase 3 — Add an install command to Adb
        ↓  (Phase 4 has no dependency; ordered here to sit beside the adapter that uses it)
Phase 4 — Add the adb install output parser
        ↓  (Phase 5 needs: Add the App Package File value object, Add the Install App use case, Add an install command to Adb, Add the adb install output parser)
Phase 5 — Add the Android App Installer adapter
        ↓  (Phase 6 needs: Add the Install App use case, Add the Android App Installer adapter)
Phase 6 — Add the app_install Tool to the server
```

```mermaid
graph TD
  app_package_file_value_object["Add the App Package File value object (app-package-file-value-object)"]
  install_app_use_case["Add the Install App use case (install-app-use-case)"]
  adb_install_entry_point["Add an install command to Adb (adb-install-entry-point)"]
  adb_install_output_parser["Add the adb install output parser (adb-install-output-parser)"]
  android_app_installer_adapter["Add the Android App Installer adapter (android-app-installer-adapter)"]
  app_install_tool["Add the app_install Tool to the server (app-install-tool)"]
  app_package_file_value_object --> install_app_use_case
  app_package_file_value_object --> adb_install_entry_point
  app_package_file_value_object --> android_app_installer_adapter
  install_app_use_case --> android_app_installer_adapter
  adb_install_entry_point --> android_app_installer_adapter
  adb_install_output_parser --> android_app_installer_adapter
  install_app_use_case --> app_install_tool
  android_app_installer_adapter --> app_install_tool
```

### Phase 1 — Add the App Package File value object

Technical ID: `app-package-file-value-object` · Device Automation · domain layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Give the Device Automation domain a validated type, App Package File, for the absolute host path of an Android .apk an agent asks to install, so that no unvalidated agent text can ever reach an adb command line.

**Why** — The app_install Tool takes a file path typed by an AI agent, and that path ends up as an argument of the adb program. Every other agent-supplied value in this project (device identifier, app identifier) is first turned into a small validated type that rejects bad input with a clear error; the install path needs the same treatment before anything else can be built on it.

**Changes**

- Create src/domain/app/app-package-file.ts modelled line for line on src/domain/app/app-id.ts: a branded string type `AppPackageFile = string & { readonly [brand]: true }` and a const object `AppPackageFile = { parse(raw: string): AppPackageFile }`. Import only `DomainError` from ../shared/errors.js; no node module at all.
- In parse, accept the value only when ALL hold: it starts with '/' (absolute path; this also guarantees it can never start with '-' and be read by adb as an option), it ends with the exact suffix '.apk', its length is at most MAX_LENGTH = 1024, and it contains no control character (code points 0x00-0x1F and 0x7F). Spaces and other printable characters are allowed. Do NOT check that the file exists.
- On any failed rule throw one error, same style as AppId: `new DomainError('INVALID_ARGUMENT', 'Invalid app package file: ' + JSON.stringify(raw.slice(0, 80)), 'Pass the absolute path of an .apk file on the machine running this server, for example /Users/me/app/build/app-debug.apk.')`.
- Create src/domain/app/app-package-file.test.ts mirroring app-id.test.ts: it.each of accepted paths (plain, with spaces, nested directories); it.each of rejected paths (relative 'app.apk', './app.apk', '-r', empty string, '/tmp/app.zip', '/tmp/app.apk ' with trailing space, a path containing a newline, a path containing NUL); exact boundary (1024 characters accepted, 1025 rejected); 'explains the rule and gives a valid example in the hint'; 'does not echo an oversized input back in full'. The test must not touch the real filesystem.
- Add **App Package File** to GLOSSARY.md in the file's existing three-line format (bold term, one-sentence definition: the validated absolute path, on the machine running the server, of an Android .apk the agent asks to install; then an `_Avoid_:` line listing: apk path, package, binary).
- Append to docs/roadmaps/emulator-mcp/decisions.md: the App Package File rules (absolute, .apk suffix, 1024 cap, no control characters, no confinement to a directory, no existence check). Run `npm run check`.

**Files / areas**

- `src/domain/app/app-package-file.ts`
- `src/domain/app/app-package-file.test.ts`
- `GLOSSARY.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Accept/reject rules hold at their exact edges** — In src/domain/app/app-package-file.test.ts the rejected list contains all of: 'app.apk', './app.apk', '-r', '' (empty), '/tmp/app.zip', '/tmp/app.apk ' (trailing space), a path with '\n' inside, a path with '\u0000' inside.
- **One error, bounded echo, self-sufficient hint** — In app-package-file.ts there is exactly one place that throws, and it throws DomainError with code 'INVALID_ARGUMENT'; no rule has its own separate message.
- **Validation is string-only: no existence check, no path rewriting** — src/domain/app/app-package-file.ts has exactly one import, DomainError from ../shared/errors.js; in particular no import of node:path, node:os or node:url (these are NOT blocked by lint).
- **Glossary term and recorded rules match the code** — GLOSSARY.md contains a bold **App Package File** entry in the same three-line shape as its neighbours: bold term, one-sentence definition, then an `_Avoid_:` line.

**Done when** — src/domain/app/app-package-file.ts exports AppPackageFile.parse, which returns a branded path for a valid absolute .apk path and throws INVALID_ARGUMENT with a hint otherwise, proven by its passing test file (GLOSSARY.md carries the term). Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: app-package-file.ts and its test import only ../shared/errors.js and vitest; validation is pure string rules with no fs, fs/promises, child_process or outer-layer import, and the test reads no file.

<details><summary>Reference — full rubric (the scoring sheet used when this phase is verified)</summary>

#### `apf-rule-boundaries` — Accept/reject rules hold at their exact edges (minimum score 7)

AppPackageFile.parse accepts exactly the paths that are absolute, end in the literal suffix '.apk', are at most 1024 characters and contain no control character, and the test file pins each rule at its edge. 8 = every rule is implemented and each has at least one accepted and one rejected test input including the 1024/1025 boundary; 10 = additionally both ends of the control range (0x1F and 0x7F) and a case-variant suffix ('.APK') are pinned by named test cases; minScore is the bar for no rule being wrong. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- In src/domain/app/app-package-file.test.ts the rejected list contains all of: 'app.apk', './app.apk', '-r', '' (empty), '/tmp/app.zip', '/tmp/app.apk ' (trailing space), a path with '\n' inside, a path with '\u0000' inside.
- The accepted list contains a plain path, a path with a space in a directory or file name, and a path nested several directories deep.
- One test builds a path of exactly 1024 characters that starts with '/' and ends with '.apk' and expects it accepted; another builds 1025 characters and expects INVALID_ARGUMENT.
- Reading src/domain/app/app-package-file.ts, the suffix check is a case-sensitive comparison against '.apk' (no toLowerCase, no case-insensitive regex flag) and the control-character check covers 0x00-0x1F and also 0x7F.
- For a 10: the test file has a rejected case for a path containing '\u007f' and one for '/tmp/app.APK'.

Failure examples:

- The control-character regex is /[\x00-\x1F]/ and forgets 0x7F (DEL); every listed test still passes because none uses DEL.
- The suffix is checked with a case-insensitive regex (/\.apk$/i), so '/tmp/app.APK' is accepted although the rule says the exact suffix '.apk'.
- The boundary test builds its 1024-character string with 'a'.repeat(1024) + '.apk', so the 'accepted' input is really 1028 characters and the cap is off by four.
- The value is trimmed before checking, so '/tmp/app.apk ' is silently accepted and a different string from the one the agent sent reaches adb.

#### `apf-error-shape` — One error, bounded echo, self-sufficient hint (minimum score 7)

Every rejected input produces the same kind of error an agent can act on: code INVALID_ARGUMENT, a message that echoes at most the first 80 characters of the input in JSON-escaped form, and a hint stating the rule with a valid example. 8 = all three hold and both the hint and the no-full-echo behaviour are tested; 10 = the tests also show that a control character in the input appears escaped (not raw) in the message. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- In app-package-file.ts there is exactly one place that throws, and it throws DomainError with code 'INVALID_ARGUMENT'; no rule has its own separate message.
- The message is built from JSON.stringify of the input cut to 80 characters (look for slice(0, 80) or a named constant equal to 80).
- A test named like 'does not echo an oversized input back in full' passes an input longer than 80 characters and asserts the message does not contain the whole input.
- A test named like 'explains the rule and gives a valid example in the hint' asserts the hint mentions 'absolute' and '.apk' and contains an example path that AppPackageFile.parse itself accepts.
- For a 10: a test asserts that for an input containing a newline the error message contains the two characters backslash-n and no real line break.

Failure examples:

- The message interpolates the raw input (`Invalid app package file: ${raw}`), so a 5000-character or newline-carrying input is echoed whole into the Tool Result.
- The oversized-echo test only asserts message.length < some number, which would also pass if the input were dropped from the message entirely.
- The hint's example path is relative or ends in '.aab', so the example itself would be rejected by parse.
- Separate messages per rule ('must be absolute', 'must end with .apk') are thrown, diverging from the single-message style of AppId.

#### `apf-pure-string-rules` — Validation is string-only: no existence check, no path rewriting (minimum score 7)

The value object decides from the characters of the string alone and returns the string unchanged; it never asks the operating system anything and never rewrites the path. The lint rule already bans fs and child_process here, so this dimension checks what lint cannot. 8 = no node module is imported, no normalisation, and the test creates or reads no file; 10 = a test additionally proves a valid path to a file that certainly does not exist is accepted and that the returned value is strictly equal to the input. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- src/domain/app/app-package-file.ts has exactly one import, DomainError from ../shared/errors.js; in particular no import of node:path, node:os or node:url (these are NOT blocked by lint).
- The file contains none of: resolve(, normalize(, isAbsolute(, process.cwd, process.env, homedir, '~' expansion.
- parse returns the input value itself (cast to the branded type), not a trimmed, resolved or otherwise altered copy.
- src/domain/app/app-package-file.test.ts imports only vitest, the value object and (optionally) the error type; it creates no temp file and references no __fixtures__ directory.
- For a 10: a test accepts a path such as '/definitely/not/here/app.apk' and asserts the result toBe the same string.

Failure examples:

- Absoluteness is checked with path.isAbsolute from node:path, which lint allows; it passes on macOS but makes a domain rule depend on the host platform (on Windows '/tmp/a.apk' and 'C:\\a.apk' behave differently).
- parse returns path.normalize(raw), so '/tmp/../etc/x.apk' is rewritten and the use case returns a different path from the one the agent sent.
- The test writes a real temp .apk to disk 'to be realistic', implying existence matters and breaking the no-filesystem rule for domain tests.
- A comment or hint says the file 'must exist', contradicting the decision that existence is discovered only from adb's output.

#### `apf-term-and-decision-record` — Glossary term and recorded rules match the code (minimum score 7)

GLOSSARY.md and decisions.md describe the App Package File exactly as the code behaves, in the files' existing formats. 8 = the glossary entry has the three-line shape and decisions.md lists all six rules; 10 = the two negative rules (no directory confinement, no existence check) each carry a one-clause reason so a later reader does not 'fix' them. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- GLOSSARY.md contains a bold **App Package File** entry in the same three-line shape as its neighbours: bold term, one-sentence definition, then an `_Avoid_:` line.
- The definition says the path is absolute, is on the machine running the server, and is of an Android .apk; the `_Avoid_:` line lists apk path, package and binary.
- git diff of GLOSSARY.md shows only added lines (no existing term reworded).
- docs/roadmaps/emulator-mcp/decisions.md has a new entry naming all six rules: absolute, '.apk' suffix, 1024-character cap, no control characters, no confinement to a directory, no existence check.
- For a 10: the decisions entry gives a reason for 'no existence check' and for 'no confinement'.

Failure examples:

- The glossary definition says 'an existing .apk file', which contradicts the no-existence-check rule the code implements.
- decisions.md lists the four positive rules but omits 'no confinement to a directory' and 'no existence check', the two a future contributor is most likely to add back.
- The `_Avoid_:` line is missing or the entry is written as a bullet instead of the file's three-line format.
- The glossary edit also adds App Identifier or App Install definitions that were not part of this phase's scope, rewording surrounding entries.

**Fix hint if it fails:** Most likely miss is an untested edge (DEL 0x7F, case-variant '.APK', or a mis-built 1024-character boundary string); add those three cases to the test table and fix the regex or length arithmetic they expose.

</details>

### Phase 2 — Add the Install App use case

Technical ID: `install-app-use-case` · Device Automation · application layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Add the application-level operation that performs an App Install: find the Booted Device the agent named, validate the path into an App Package File, hand both to an installer capability, and return the installed file path.

**Why** — The project keeps the decision logic of each Tool (which Device, is it ready, is the input valid, what is returned) in a small use-case class that knows nothing about adb, so it can be tested without an emulator. The installer capability it calls is declared here as a small interface (a 'port') because project rules say such an interface is created only by the phase that first uses it.

**Changes**

- Create src/domain/app/app-installer.ts beside app-launcher.ts with the same shape: `export interface AppInstaller { install(device: BootedDevice, file: AppPackageFile): Promise<void> }`, type-only imports from ../device/device.js and ./app-package-file.js, no test (interfaces have none in this repo).
- Create src/application/install-app.ts by copying src/application/launch-app.ts: `class InstallApp { constructor(private readonly catalogs: readonly DeviceCatalog[], private readonly installer: AppInstaller) {} async execute(input: { device: string; path: string }): Promise<{ app: { file: string } }> }`.
- Inside execute, in this order: (1) `const device = await lookUpBootedDevice(this.catalogs, input.device)` from ./device-lookup.js; (2) `const file = AppPackageFile.parse(input.path)`; (3) `await this.installer.install(device, file)`; (4) `return { app: { file } }`. No try/catch and no envelope building: errors are thrown as DomainError and wrapped later by the server.
- Create src/application/install-app.test.ts in the style of launch-app.test.ts (hand-written fake AppInstaller that records its calls, an inline `{ listDevices }` catalog stub, no vi mocks, no fixtures). Cases: installs on a Booted Device found by Name and by Address and returns `{ app: { file: <path> } }`, with the fake receiving the BootedDevice and the parsed file; unknown Device -> DEVICE_NOT_FOUND and zero installer calls; shut-down Device and offline Device -> DEVICE_NOT_BOOTED and zero installer calls; invalid path (relative, wrong suffix) on a Booted Device -> INVALID_ARGUMENT and zero installer calls; 'reports DEVICE_NOT_BOOTED first when the path is also invalid' (pins the lookup-then-validate order); an error thrown by the installer (for example a DomainError APP_NOT_INSTALLED-style stub using an existing code such as COMMAND_FAILED) passes through unchanged.
- Append to decisions.md: app_install takes `{ device, path }` and returns `{ app: { file } }`; Device lookup runs before path validation, as in app_launch. Run `npm run check`.

**Files / areas**

- `src/domain/app/app-installer.ts`
- `src/application/install-app.ts`
- `src/application/install-app.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Device lookup demonstrably runs before path validation** — In src/application/install-app.ts the call to lookUpBootedDevice appears before the call to AppPackageFile.parse inside execute.
- **Refused requests never reach the installer** — install-app.test.ts uses a hand-written fake AppInstaller that records its calls in an array (no vi.fn, vi.mock or vi.spyOn anywhere in the file).
- **Exact hand-off to the installer and exact return value** — A success case finds the Device by its Name and another by its Address; each asserts the result with toEqual({ app: { file: '<the path passed in>' } }) - no extra keys such as ok, device or installed.
- **Use case and port carry no technical knowledge** — src/application/install-app.ts contains no try, catch, `ok:`, isError, toFailure or runTool - execute returns bare data and lets errors propagate.

**Done when** — src/application/install-app.ts exports InstallApp whose execute({ device, path }) returns { app: { file } } after Device lookup then App Package File parsing, proven by install-app.test.ts including the ordering case. Every check under *How to verify* passes its bar.

**Depends on** — Add the App Package File value object

**Guards**

- g1: app-installer.ts is an interface with type-only imports from src/domain/device and src/domain/app; nothing from outer layers or fs.
- g2: install-app.ts and its test import only src/domain and ./device-lookup.js; the test fakes the AppInstaller and the catalog inline and uses neither the Fake Command Runner, the fixtures directory nor node:fs.

<details><summary>Reference — full rubric (the scoring sheet used when this phase is verified)</summary>

#### `install-uc-lookup-before-parse` — Device lookup demonstrably runs before path validation (minimum score 7)

InstallApp.execute resolves the Booted Device first and validates the path second, and the test suite would fail if the two lines were swapped. 8 = the order is correct and one test with a non-booted Device plus an invalid path expects DEVICE_NOT_BOOTED; 10 = the same is also pinned for an unknown Device plus an invalid path (expects DEVICE_NOT_FOUND). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- In src/application/install-app.ts the call to lookUpBootedDevice appears before the call to AppPackageFile.parse inside execute.
- src/application/install-app.test.ts has a case named like 'reports DEVICE_NOT_BOOTED first when the path is also invalid' that passes a shut-down or offline Device together with a path such as 'app.apk' and expects code DEVICE_NOT_BOOTED.
- Mentally swapping the two lines in execute would make that case fail (it would get INVALID_ARGUMENT) - i.e. the path in that case really is invalid.
- For a 10: a second ordering case uses a Device name that no catalog lists plus an invalid path and expects DEVICE_NOT_FOUND.

Failure examples:

- The ordering test uses a VALID path with a shut-down Device, so it passes whichever order the code uses and pins nothing.
- The path is parsed first 'to fail fast', so a bad path on a shut-down Device returns INVALID_ARGUMENT, contradicting the decision that Device lookup runs first.
- The order is right in code but no test combines both faults, so a later refactor can silently swap it.

#### `install-uc-no-side-effect-on-refusal` — Refused requests never reach the installer (minimum score 7)

Whenever execute throws before the install step, the installer was not called, and the tests assert the call count rather than only the error code. 8 = zero-call assertions exist for unknown Device, shut-down Device, offline Device and invalid path; 10 = both invalid-path kinds (relative, wrong suffix) are separate cases each with its zero-call assertion. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- install-app.test.ts uses a hand-written fake AppInstaller that records its calls in an array (no vi.fn, vi.mock or vi.spyOn anywhere in the file).
- The unknown-Device case expects DEVICE_NOT_FOUND and asserts the fake's recorded calls are empty.
- A shut-down Device case and an offline Device case each expect DEVICE_NOT_BOOTED and assert zero recorded calls.
- An invalid-path case on a Booted Device expects INVALID_ARGUMENT and asserts zero recorded calls.
- For a 10: relative path and wrong-suffix path are two distinct cases, each asserting zero calls.

Failure examples:

- Failure cases assert only `rejects.toMatchObject({ code })` and never look at the fake's call list, so an implementation that installs and then validates would pass.
- Only the shut-down state is tested; the offline state (also not Booted) is assumed to behave the same and is left out.
- The fake is a vi.fn() mock, departing from the hand-written-fake convention of launch-app.test.ts.

#### `install-uc-handoff-and-result` — Exact hand-off to the installer and exact return value (minimum score 7)

On success the installer receives the BootedDevice the lookup returned and the parsed path, exactly once, and execute returns exactly { app: { file: <the path> } }. 8 = asserted with strict equality for a Device found by Name and one found by Address; 10 = additionally an error thrown by the installer is shown to reach the caller as the very same error object. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- A success case finds the Device by its Name and another by its Address; each asserts the result with toEqual({ app: { file: '<the path passed in>' } }) - no extra keys such as ok, device or installed.
- Each success case asserts the fake recorded exactly one call whose first argument is the booted Device object (state 'booted', the expected address) and whose second argument equals the input path.
- A pass-through case makes the fake throw a DomainError with an existing code (for example COMMAND_FAILED) and asserts execute rejects with it.
- For a 10: the pass-through assertion checks identity (the rejected value toBe the thrown instance), not just a matching code.

Failure examples:

- The use case returns { ok: true, app: { file } } or { app: { file, device } }, and the test uses toMatchObject so the extra keys go unnoticed.
- The test asserts only the returned value and never what the fake received, so passing the raw input.device string or the unparsed input.path to the port would still pass.
- Only lookup by Name is tested; the Address path is skipped as 'covered by device-lookup tests'.
- The pass-through case throws a brand-new code invented for the test (for example APP_INSTALL_FAILED), which does not exist until a later phase and breaks typecheck.

#### `install-uc-knows-no-adb` — Use case and port carry no technical knowledge (minimum score 7)

The use case orchestrates and nothing else, and the AppInstaller port speaks only domain terms. Lint already blocks outer-layer and fs imports; this dimension checks content lint cannot see. 8 = no try/catch, no envelope, no adb wording, port returns Promise<void> with two domain-typed parameters; 10 = the use case contains no `new DomainError` at all (every error originates in lookup, the value object or the installer) and the port file has no comment or name mentioning adb, apk tooling, timeouts or exit codes. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- src/application/install-app.ts contains no try, catch, `ok:`, isError, toFailure or runTool - execute returns bare data and lets errors propagate.
- install-app.ts contains none of the strings 'adb', 'install -r', 'Success', 'Failure', 'timeout', 'stderr', 'exitCode'.
- src/domain/app/app-installer.ts declares exactly `install(device: BootedDevice, file: AppPackageFile): Promise<void>` - no timeout parameter, no options object, no result object - and uses type-only imports.
- There is no test file for app-installer.ts, and install-app.test.ts does not use the Fake Command Runner or anything under __fixtures__.
- For a 10: install-app.ts constructs no DomainError itself.

Failure examples:

- The port is declared as install(device, file, timeoutMs) or returns Promise<{ durationMs }>, leaking an infrastructure concern into a domain interface.
- execute wraps the installer call in try/catch to rewrite the message ('Install failed: ...'), so the adapter's code and hint no longer pass through unchanged.
- The port's parameter is `path: string` instead of AppPackageFile, so an unvalidated string could be handed to an installer.
- The use case re-checks `file.endsWith('.apk')` or builds its own INVALID_ARGUMENT error, duplicating the value object's rule.

**Fix hint if it fails:** The usual failure is an ordering test that cannot fail (valid path with a non-booted Device) or failure cases without zero-call assertions; make the ordering case use an invalid path and add `expect(installer.calls).toEqual([])` to every refusal case.

</details>

### Phase 3 — Add an install command to Adb

Technical ID: `adb-install-entry-point` · Device Automation · infrastructure layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Give Adb, the single module that runs every adb command, a way to run `adb -s <serial> install -r <file>` with a timeout chosen by the caller, and make it report a vanished Device as DEVICE_NOT_BOOTED exactly as it already does for shell commands.

**Why** — Adb today can only list emulators and run shell or console commands, always with one shared timeout; installing needs a different command form and a longer timeout. Putting the command in Adb keeps the 'adb is missing' and 'device is not running' error handling in the one place that already owns it instead of copying it into the install adapter.

**Changes**

- In adb.ts change the private method to `run(args: readonly string[], timeoutMs: number = this.config.commandTimeoutMs)` and pass `{ timeoutMs }` to the Command Runner (the wrapper that executes external programs as an argument array with a mandatory timeout). Existing callers pass nothing and behave as before. AdbConfig is NOT changed, so no existing test's constructor call changes.
- Move the existing inline check in shell() `output.stderr.trim() === "adb: device '<serial>' not found"` and the DomainError it throws (DEVICE_NOT_BOOTED, 'Device <serial> is not running', the existing hint) into one private method, for example `throwIfNotRunning(serial, output)`, and call it from shell() at the same point. The comparison, message and hint text must be character-for-character the same; the exit-20 `cmd: Can't find service` check stays inline in shell() untouched. No existing case in adb.test.ts may be edited.
- Add `install(serial: DeviceId, file: AppPackageFile, timeoutMs: number): Promise<CommandOutput>`: runs `['-s', serial, 'install', '-r', file]` through run(args, timeoutMs), calls throwIfNotRunning(serial, output), and otherwise returns the raw output (any exit code) for the caller to interpret. It does NOT detect the 'device still booting' case; that belongs to the install parser in a later phase.
- Change `const NOT_READY_HINT` in adb.ts to an exported const (value unchanged) so the install adapter can reuse the hint text instead of writing a third copy.
- Append a new `describe('install')` block to adb.test.ts (real Adb over the Fake Command Runner, config `{ adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 }`): the recorded call equals `{ command: adbPath, args: ['-s','emulator-5554','install','-r','/tmp/app.apk'], timeoutMs: 35_000 }` when 35_000 is passed (proving the per-call timeout is used, not 7_321); the adb-install.device-not-running fixture scripted for serial emulator-5556 -> DEVICE_NOT_BOOTED 'is not running'; the adb-install.corrupt-file and adb-install.mid-boot fixtures are returned raw without throwing; failNotFound -> ADB_NOT_FOUND; failTimeout -> COMMAND_TIMEOUT passes through. Load fixtures as `{ exitCode: Number(read('<case>.exitcode.txt').trim()), stdout, stderr }` via readFileSync(new URL('./__fixtures__/...', import.meta.url), 'utf8').
- Append to decisions.md, amending the horizon 5 line 'Adb raises DEVICE_NOT_BOOTED on shell commands only': Adb also raises 'is not running' on install from the same exact stderr line; the install 'still booting' rule lives in the install parser and adapter; shell matchers unchanged. Run `npm run check`.

**Files / areas**

- `src/infrastructure/android/adb.ts`
- `src/infrastructure/android/adb.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Existing shell behaviour and existing adb.test.ts cases are untouched** — Run `git diff <baseRef> -- src/infrastructure/android/adb.test.ts`: there are no removed ('-') lines inside any existing describe or it block; the only permitted non-added change is an import line gaining names.
- **Exact command line and caller-chosen timeout** — A test in the new describe('install') block constructs Adb with commandTimeoutMs 7_321, calls install with 35_000, and asserts runner.calls toEqual exactly one entry: command '/opt/sdk/platform-tools/adb', args ['-s','emulator-5554','install','-r','/tmp/app.apk'], timeoutMs 35_000.
- **Adb runs the command and interprets nothing about the install** — Tests script the adb-install.corrupt-file and adb-install.mid-boot captures and assert install resolves (does not throw) with the fixture's exitCode.
- **One shared not-running rule, proven for install against the capture** — In adb.ts the string `adb: device '` appears in exactly one place (the private helper), and both shell() and install() call that helper.

**Done when** — Adb.install(serial, file, timeoutMs) in src/infrastructure/android/adb.ts runs `-s <serial> install -r <file>` with the given timeout and maps a not-found Device to DEVICE_NOT_BOOTED, proven by the new install cases in adb.test.ts with every earlier adb.test.ts case unedited and passing. Every check under *How to verify* passes its bar.

**Depends on** — Add the App Package File value object

**Guards**

- g3: adb.ts gains only a type import from src/domain/app/app-package-file.js; nothing from src/interface. node:fs is used only in the test file, which g3 allows.

<details><summary>Reference — full rubric (the scoring sheet used when this phase is verified)</summary>

#### `adb-existing-shell-behaviour-unedited` — Existing shell behaviour and existing adb.test.ts cases are untouched (minimum score 8)

The refactor in adb.ts changes no observable behaviour of shell, console or listEmulators, and proves it by leaving every pre-existing test case byte-for-byte as it was. 8 = the diff of adb.test.ts is additions only and the moved not-running check keeps its exact comparison, message and hint; 10 = additionally the new code sits in one appended describe('install') block so the diff contains a single contiguous added hunk plus, at most, added import lines. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- Run `git diff <baseRef> -- src/infrastructure/android/adb.test.ts`: there are no removed ('-') lines inside any existing describe or it block; the only permitted non-added change is an import line gaining names.
- In adb.ts the not-running check still compares `output.stderr.trim()` for strict equality with `adb: device '<serial>' not found` and throws DEVICE_NOT_BOOTED with the message 'Device <serial> is not running' and the same hint text as before (compare against the '-' lines of `git diff -- src/infrastructure/android/adb.ts`).
- The exit-code-20 `cmd: Can't find service` check is still written inline inside shell() and its regular expression is unchanged in the diff.
- The AdbConfig type has the same two fields as before (adbPath, commandTimeoutMs); no installTimeoutMs was added to it.
- The NOT_READY_HINT constant's string value is unchanged in the diff; only the word `export` was added.

Failure examples:

- While extracting the helper the comparison became `stderr.includes("not found")` or lost the `.trim()`, which still passes every existing test but now also fires on other output.
- An existing test's constructor call was edited to add a config field, or an existing expectation was 'tidied' (reformatted, renamed), producing '-' lines in old blocks.
- The exit-20 service-missing check was moved into the shared helper too, so install would start raising 'has not finished booting' from Adb and the shell near-miss cases are now at risk.
- New install cases were inserted into the middle of the existing describe('shell') block rather than appended, making it impossible to see by diff that old cases are intact.

#### `adb-install-args-and-per-call-timeout` — Exact command line and caller-chosen timeout (minimum score 7)

Adb.install runs exactly `-s <serial> install -r <file>` once, with the timeout the caller passed and not the shared command timeout. 8 = one test asserts the full recorded call with a timeout value different from the configured commandTimeoutMs; 10 = the test also shows a path containing a space travels as ONE array element, unquoted and unescaped. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- A test in the new describe('install') block constructs Adb with commandTimeoutMs 7_321, calls install with 35_000, and asserts runner.calls toEqual exactly one entry: command '/opt/sdk/platform-tools/adb', args ['-s','emulator-5554','install','-r','/tmp/app.apk'], timeoutMs 35_000.
- The signature in adb.ts is install(serial: DeviceId, file: AppPackageFile, timeoutMs: number) - timeoutMs is required, with no default.
- The private run method's new timeout parameter defaults to this.config.commandTimeoutMs, and shell/console/listEmulators call it without a timeout argument.
- failNotFound on the install command yields ADB_NOT_FOUND and failTimeout yields COMMAND_TIMEOUT, each asserted by a test.
- For a 10: a case installs '/tmp/my apps/app.apk' and asserts the args array's last element is that exact string.

Failure examples:

- The test passes the same number as commandTimeoutMs (or constructs Adb with 35_000), so it cannot tell whether the per-call timeout or the shared one was used.
- install's timeoutMs has a default, so an adapter that forgets to pass it silently gets the 30 s shell timeout.
- The call is asserted with toMatchObject on args only, leaving timeoutMs unchecked.
- The path is wrapped in quotes or the arguments are joined into one string 'install -r /tmp/app.apk'.

#### `adb-install-returns-raw-output` — Adb runs the command and interprets nothing about the install (minimum score 7)

Apart from the vanished-Device line, Adb.install hands back whatever adb printed, for any exit code, and holds no knowledge of install outcomes; that knowledge belongs to the parser and adapter. 8 = corrupt-file and mid-boot captures are returned unthrown and adb.ts contains no install-outcome text; 10 = the tests assert the returned object deep-equals the fixture's exit code, stdout and stderr (not merely 'does not throw'). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- Tests script the adb-install.corrupt-file and adb-install.mid-boot captures and assert install resolves (does not throw) with the fixture's exitCode.
- adb.ts contains none of the strings 'Success', 'Failure [', 'failed to stat', 'failed to install', 'APP_INSTALL_FAILED', 'INVALID_ARGUMENT'.
- install does not call commandFailed and has no `exitCode !== 0` branch.
- install does not raise 'has not finished booting'; the mid-boot capture comes back raw.
- Fixtures are loaded as three files (exitcode, stdout, stderr) via readFileSync(new URL('./__fixtures__/...', import.meta.url), 'utf8'), not retyped as string literals.
- For a 10: the corrupt-file and mid-boot cases assert toEqual({ exitCode, stdout, stderr }) against the loaded fixture.

Failure examples:

- install helpfully throws COMMAND_FAILED on any non-zero exit, so the adapter can never see a `Failure [...]` reason or the missing-file line.
- install reuses shell's service-missing matcher (or a loosened copy) and throws DEVICE_NOT_BOOTED for the mid-boot capture, contradicting the rule that this lives in the install parser.
- The raw-return tests only assert `resolves.toBeDefined()`, which would pass even if stdout were dropped or the output were reshaped.
- Fixture text is pasted inline as a string, so the test no longer proves anything about the committed captures.

#### `adb-not-running-single-source` — One shared not-running rule, proven for install against the capture (minimum score 7)

The vanished-Device rule exists once in adb.ts, is used by both shell and install, is proven for install with the real capture, and the decision record is amended to say so. 8 = one private helper, the device-not-running fixture test at serial emulator-5556, and the decisions.md amendment; 10 = a near-miss case shows that the same capture with a different serial passed in is returned raw (the comparison uses the serial given, not any 'not found' text). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- In adb.ts the string `adb: device '` appears in exactly one place (the private helper), and both shell() and install() call that helper.
- A test scripts the adb-install.device-not-running capture for serial emulator-5556 and expects code DEVICE_NOT_BOOTED with a message containing 'is not running'.
- NOT_READY_HINT is defined once in adb.ts and exported; there is no second copy of the hint string in that file.
- docs/roadmaps/emulator-mcp/decisions.md has a new entry that amends the earlier 'Adb raises DEVICE_NOT_BOOTED on shell commands only' line: install also raises 'is not running' from the same stderr line; the 'still booting' rule for install lives in the install parser and adapter; shell matchers unchanged.
- For a 10: a case passes serial emulator-5554 while the scripted stderr names emulator-5556 and asserts the output is returned without throwing.

Failure examples:

- The device-not-running test uses serial emulator-5554 with the fixture whose stderr names emulator-5556, so the equality never holds; the developer 'fixes' it by loosening the matcher to a regex over any serial.
- install has its own copy-pasted `if (stderr.trim() === ...)` block instead of calling the helper, leaving two places to keep in sync.
- The helper was made public or exported 'for the adapter', widening Adb's surface beyond install().
- decisions.md gets a new line but the old 'shell commands only' statement is left standing with no amendment note, so the two contradict each other.

**Fix hint if it fails:** The most common failure is a '-' line in an existing adb.test.ts block or a subtly altered matcher after extraction; revert the test file's old blocks to the previous commit, append the install cases in a new describe at the end, and restore the exact `stderr.trim() === ...` comparison.

</details>

### Phase 4 — Add the adb install output parser

Technical ID: `adb-install-output-parser` · Device Automation · infrastructure layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Add a pure function that reads what `adb install` printed (exit code, standard output, standard error) and classifies it as installed, rejected by the device with a reason, file missing, device still booting, or unrecognised.

**Why** — adb install reports its outcome in text spread over two output streams, and its exit code alone is not trustworthy. Horizon 6 captured seven real outputs as fixture files; a small parser written only from those captures, tested against every one of them, keeps that text knowledge in one testable place, as the existing launch parser does.

**Changes**

- Create adb-install-parser.ts modelled on monkey-launch-parser.ts: `export type AdbInstallOutcome = { kind: 'installed' } | { kind: 'rejected'; reason: string } | { kind: 'missing-file' } | { kind: 'not-booted' } | { kind: 'error' }` and `export function parseAdbInstall(output: CommandOutput): AdbInstallOutcome`. Import only the CommandOutput type. Split each stream on /\r?\n/ and trim lines.
- Rules, evaluated in this order: (1) exit code 0 AND some stdout line equals exactly 'Success' -> installed. Non-empty stderr must not count as failure (successful captures print 'All files should be loaded. Notifying the device.' there). (2) exit code not 0 AND (some stdout line matches ^cmd: Can't find service: \S+$ OR some stderr line ends with ': cmd: Can't find service: <one word>') -> not-booted. (3) exit code not 0 AND some stderr line matches Failure \[(.+)\]\s*$ -> rejected, reason = the text inside the outer brackets (it contains nested colons, keep it whole). (4) exit code not 0 AND some stderr line starts with 'adb: failed to stat ' and ends with ': No such file or directory' -> missing-file. (5) anything else, including exit 0 without a 'Success' line -> error.
- No matcher may depend on the file path text inside the line: the captures used relative paths (corrupt.apk, does-not-exist.apk) and a machine-specific absolute path, while production always passes an absolute path.
- Progress lines ('Serving...', 'Performing Incremental Install', 'Performing Streamed Install', 'Install command complete in N ms') are simply never matched.
- Create adb-install-parser.test.ts: a table mapping each captured case to its expected outcome - first-install, reinstall, no-launcher -> installed; corrupt-file -> rejected with reason starting 'INSTALL_PARSE_FAILED_NOT_APK:'; missing-file -> missing-file; mid-boot -> not-booted; device-not-running -> error (comment: Adb.install turns this output into DEVICE_NOT_BOOTED before the parser is reached). Add the guard copied from monkey-launch-parser.test.ts: readdirSync on __fixtures__ matching ^adb-install\.(.+)\.exitcode\.txt$ and assert every case has an expectation (adb-install.timing.txt does not match and is ignored).
- Add hand-written cases not in the captures: exit 0 with progress lines but no 'Success' -> error; exit 1 with a 'Success' line -> error; 'Success' appearing only on stderr with exit 0 -> error; exit 0 with the service-missing line -> error (never not-booted on exit 0 without Success is acceptable as error); CRLF line endings on a success capture -> installed. Run `npm run check`.

**Files / areas**

- `src/infrastructure/android/adb-install-parser.ts`
- `src/infrastructure/android/adb-install-parser.test.ts`

**How to verify**

- **All seven captures classified, and a new capture cannot be left unmapped** — adb-install-parser.test.ts has a hand-written table with exactly these rows: first-install, reinstall, no-launcher -> { kind: 'installed' }; corrupt-file -> kind 'rejected'; missing-file -> { kind: 'missing-file' }; mid-boot -> { kind: 'not-booted' }; device-not-running -> { kind: 'error' }.
- **Each outcome needs both the exit code and its decisive line, in rule order** — Hand-written cases exist and expect: exit 0 with progress lines but no 'Success' line -> { kind: 'error' }; exit 1 with a 'Success' stdout line -> not 'installed'; exit 0 with 'Success' only on stderr -> { kind: 'error' }; exit 0 with the line `cmd: Can't find service: package` -> { kind: 'error' }; a success capture with \r\n line endings -> { kind: 'installed' }.
- **Matchers ignore the file path; the rejection reason is extracted whole** — The corrupt-file expectation asserts the reason starts with 'INSTALL_PARSE_FAILED_NOT_APK:' and the reason still contains the later ': Failed to load asset path' text (i.e. it was not cut at the first colon).
- **The parser returns a classification and nothing agent-facing** — src/infrastructure/android/adb-install-parser.ts has exactly one import and it is `import type` of CommandOutput.

**Done when** — src/infrastructure/android/adb-install-parser.ts exports parseAdbInstall, which classifies all seven committed adb-install captures as listed, proven by adb-install-parser.test.ts including the every-captured-case guard. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: the parser imports only the CommandOutput type from infrastructure; the test imports node:fs and vitest; nothing from src/interface.

<details><summary>Reference — full rubric (the scoring sheet used when this phase is verified)</summary>

#### `parser-every-capture-mapped` — All seven captures classified, and a new capture cannot be left unmapped (minimum score 7)

The test classifies each committed adb-install capture from the real fixture files and fails if a capture exists without an expectation. 8 = seven table rows with the listed outcomes plus the directory-scan guard; 10 = the guard is also shown to be non-tautological (the expectation table is a hand-written literal, and the guard asserts the scanned set equals the table's keys in both directions, so a stale row for a deleted fixture fails too). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- adb-install-parser.test.ts has a hand-written table with exactly these rows: first-install, reinstall, no-launcher -> { kind: 'installed' }; corrupt-file -> kind 'rejected'; missing-file -> { kind: 'missing-file' }; mid-boot -> { kind: 'not-booted' }; device-not-running -> { kind: 'error' }.
- Each row's input is loaded from the three fixture files (exitcode, stdout, stderr) with readFileSync, not typed inline.
- A guard test lists the __fixtures__ directory with readdirSync, filters names with a pattern equivalent to ^adb-install\.(.+)\.exitcode\.txt$, and asserts every found case has a row in the table.
- adb-install.timing.txt is not treated as a case (the guard passes with that file present).
- The device-not-running row carries a comment explaining that Adb.install converts this output to DEVICE_NOT_BOOTED before the parser is reached.
- For a 10: the guard compares the sorted scanned case names with the sorted table keys for equality.

Failure examples:

- The table is generated from readdirSync itself (each found case mapped through a helper), so the guard can never fail and a new fixture is 'covered' with no real expectation.
- The guard's pattern is `adb-install\.` without anchoring on `.exitcode.txt`, so timing.txt or the stdout files are picked up as phantom cases and the developer special-cases them away.
- device-not-running is omitted from the table because 'the parser never sees it', leaving six rows and no guard failure because the guard list was hard-coded to six.
- corrupt-file is asserted with toMatchObject({ kind: 'rejected' }) only, never checking the reason.

#### `parser-exit-code-and-line-both-required` — Each outcome needs both the exit code and its decisive line, in rule order (minimum score 7)

No outcome is decided from the exit code alone or from a line alone, 'Success' counts only as a whole stdout line, and the rules are evaluated in the stated order. 8 = the five hand-written near-miss cases exist and pass; 10 = an additional case pins precedence where two rules could match (a non-zero exit carrying both the service-missing line and a `Failure [...]` line is 'not-booted') and one pins that a line merely containing the word Success (for example 'Successfully pushed') is not 'installed'. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- Hand-written cases exist and expect: exit 0 with progress lines but no 'Success' line -> { kind: 'error' }; exit 1 with a 'Success' stdout line -> not 'installed'; exit 0 with 'Success' only on stderr -> { kind: 'error' }; exit 0 with the line `cmd: Can't find service: package` -> { kind: 'error' }; a success capture with \r\n line endings -> { kind: 'installed' }.
- In adb-install-parser.ts the success test compares a trimmed stdout line for equality with 'Success' (not includes/indexOf/regex without anchors) and also requires exitCode === 0.
- The three successful captures classify as installed even though their stderr is non-empty ('All files should be loaded. Notifying the device.').
- Lines are split with a pattern that handles both \n and \r\n and each line is trimmed before matching.
- For a 10: the two extra cases described in the rule statement are present.

Failure examples:

- Success is detected with stdout.includes('Success'), so a non-whole-line match or a future 'Success'-containing progress line classifies as installed; no test catches it because every capture has it as a whole line.
- Any non-empty stderr is treated as failure, so the three real successful installs (which print a notice on stderr) are classified as error - or the developer special-cases that one sentence.
- The rejected rule is checked before the not-booted rule; the mid-boot capture still passes (it has no `Failure [`), so the wrong order is invisible without a precedence case.
- Splitting on '\n' only leaves a trailing '\r' on Windows-style output and the developer skips the CRLF case as irrelevant on macOS.

#### `parser-path-independent-matching` — Matchers ignore the file path; the rejection reason is extracted whole (minimum score 7)

Classification never depends on what the path inside adb's line looks like, and the rejection reason is the full text inside the outer brackets. 8 = the relative-path captures classify correctly, the service-missing and failed-to-stat rules anchor only on the fixed prefix/suffix, and the corrupt-file reason starts with 'INSTALL_PARSE_FAILED_NOT_APK:' and keeps its nested colons; 10 = hand-written cases prove it for an absolute path containing a space and for one containing a colon or bracket, and the reason is asserted in full with no trailing bracket or whitespace. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- The corrupt-file expectation asserts the reason starts with 'INSTALL_PARSE_FAILED_NOT_APK:' and the reason still contains the later ': Failed to load asset path' text (i.e. it was not cut at the first colon).
- The reason does not start with 'Failure [' and does not end with ']' or a newline, even though the captured stderr ends with a blank line.
- In adb-install-parser.ts no regular expression uses \S+ or a literal file name for the path portion of `adb: failed to stat <path>: No such file or directory` or `adb: failed to install <path>: ...`; the path part is matched by prefix/suffix checks or a lazy/greedy wildcard.
- The mid-boot capture (absolute machine-specific path in stderr) and the missing-file capture (relative path) both classify correctly with the same code.
- For a 10: a hand-written stderr line `adb: failed to stat /tmp/my apps/a b.apk: No such file or directory` with exit 1 -> missing-file, and a `Failure [...]` line whose path contains ': ' still yields the full bracketed reason.

Failure examples:

- The stat matcher is /^adb: failed to stat (\S+): No such file or directory$/, which works on the capture's 'does-not-exist.apk' but fails for any production path containing a space.
- The reason is captured with /Failure \[([^:]+)/ or split(':')[0], returning only 'INSTALL_PARSE_FAILED_NOT_APK' and throwing away the detail Android gave.
- The reason regex is anchored with `$` on the whole stderr string without the multiline flag or per-line trimming, so the capture's trailing blank line makes it fall through to 'error'.
- A matcher includes the literal 'corrupt.apk' or 'test-app.apk' copied from the capture.

#### `parser-classifies-only` — The parser returns a classification and nothing agent-facing (minimum score 7)

The parser is a pure, total function from CommandOutput to the five-variant outcome; it builds no error, picks no error code, writes no message or hint for the agent, and never throws. Lint only stops it importing the interface layer, so this is checked by reading the file. 8 = single type-only import, no DomainError, no error-code strings, no I/O; 10 = a test feeds degenerate input (empty stdout and stderr with exit 0 and with exit 1) and gets { kind: 'error' } rather than an exception, and the exported type is exactly the five variants with `reason` present only on 'rejected'. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- src/infrastructure/android/adb-install-parser.ts has exactly one import and it is `import type` of CommandOutput.
- The file contains no `throw`, no `DomainError`, and none of the strings 'APP_INSTALL_FAILED', 'INVALID_ARGUMENT', 'DEVICE_NOT_BOOTED', 'COMMAND_FAILED', 'device_boot'.
- The exported AdbInstallOutcome type is the union of { kind: 'installed' }, { kind: 'rejected'; reason: string }, { kind: 'missing-file' }, { kind: 'not-booted' }, { kind: 'error' } - no message, hint, path or exitCode fields on any variant.
- parseAdbInstall takes only the CommandOutput (no serial, no file path, no device argument).
- For a 10: tests for { exitCode: 0, stdout: '', stderr: '' } and { exitCode: 1, stdout: '', stderr: '' } both expect { kind: 'error' }.

Failure examples:

- The 'rejected' variant carries a ready-made sentence ('The device rejected the file: ...') instead of the bare reason, so message wording is now split between parser and adapter.
- The parser takes the file path as a second argument 'to build a better message' or to match it against the stderr line, which also breaks path independence.
- The parser throws on output it does not recognise instead of returning { kind: 'error' }, pushing an untyped exception into the adapter.
- A 'missing-file' variant includes the path parsed out of stderr, which for the capture is the relative 'does-not-exist.apk' and would later be shown to the agent instead of the path it actually passed.

**Fix hint if it fails:** The likeliest failure is a matcher that only works on the captures' path shapes or line endings (\S+ for the path, an unanchored 'Success', or a `$` defeated by the trailing blank line); split and trim lines first, match fixed prefixes/suffixes only, and add the space-in-path and CRLF cases.

</details>

### Phase 5 — Add the Android App Installer adapter

Technical ID: `android-app-installer-adapter` · Device Automation · infrastructure layer · medium blast radius (how much of the code a mistake here could affect)

**Goal** — Add the Android implementation of the AppInstaller capability: it runs the install through Adb with the install timeout, classifies the output with the parser and turns each outcome into success or the right error, including the new APP_INSTALL_FAILED error code for a package the device rejects.

**Why** — The use case knows only an abstract installer and Adb knows only how to run the command; this adapter is the piece that joins them and decides what each outcome means to the agent. It is the first code that reports a rejected package, so by project rule it is also where the new error code is introduced and tested.

**Changes**

- In src/domain/shared/errors.ts add 'APP_INSTALL_FAILED' to the ErrorCode union and replace the comment above it with one that is true: each Tool adds the ErrorCodes it first emits; names come from docs/emulator_mcp.md section 25 where that section has one, otherwise they follow its naming style (INVALID_ARGUMENT, COMMAND_FAILED and APP_INSTALL_FAILED are not in section 25). Add an 'accepts APP_INSTALL_FAILED as a code' case to errors.test.ts beside the existing ones.
- Create android-app-installer.ts modelled on android-app-launcher.ts: `class AndroidAppInstaller implements AppInstaller { constructor(private readonly adb: Adb, private readonly config: { installTimeoutMs: number }) {} async install(device: BootedDevice, file: AppPackageFile): Promise<void> }`. The timeout lives in this adapter's own config (not in AdbConfig) so that no existing test or adapter constructor changes.
- install calls `this.adb.install(device.address, file, this.config.installTimeoutMs)`, passes the result to parseAdbInstall and maps: installed -> return; rejected -> `DomainError('APP_INSTALL_FAILED', 'The device rejected ' + file + ': ' + reason, 'Check that the file is a valid .apk built for this device; the capitalised INSTALL_... word in the message is Android\'s own install failure code.')`; missing-file -> `DomainError('INVALID_ARGUMENT', 'App package file not found: ' + file, 'Pass the absolute path of an existing .apk file on the machine running this server.')`; not-booted -> `DomainError('DEVICE_NOT_BOOTED', 'Device ' + device.address + ' has not finished booting', NOT_READY_HINT)` using the const exported from adb.ts; error -> `throw this.adb.commandFailed('adb install', output)` (COMMAND_FAILED).
- Create android-app-installer.test.ts (real Adb over the Fake Command Runner, Adb config commandTimeoutMs 7_321, adapter config installTimeoutMs 35_000, a BootedDevice literal at address emulator-5554, file AppPackageFile.parse('/tmp/apps/test-app.apk')); script the runner with args exactly `['-s','emulator-5554','install','-r','/tmp/apps/test-app.apk']` and outputs loaded from the fixtures.
- Cases: first-install fixture resolves and runner.calls equals exactly one call with those args and timeoutMs 35_000; reinstall and no-launcher fixtures resolve; corrupt-file -> APP_INSTALL_FAILED whose message contains 'INSTALL_PARSE_FAILED_NOT_APK' and has a hint (assert with toContain, never the full device temp path); missing-file -> INVALID_ARGUMENT whose message contains the path passed in and has a hint; mid-boot -> DEVICE_NOT_BOOTED 'has not finished booting' with the device_boot hint; exit 0 with no 'Success' line -> COMMAND_FAILED; one pass-through case showing an Adb-owned error reaches the caller unchanged (device-not-running fixture with a Device at emulator-5556 -> DEVICE_NOT_BOOTED 'is not running'). ADB_NOT_FOUND and COMMAND_TIMEOUT are already asserted in adb.test.ts and are not repeated.
- Append to decisions.md: one new ErrorCode APP_INSTALL_FAILED carries the bracketed `Failure [...]` reason; a missing file is INVALID_ARGUMENT detected from adb's own output with no node:fs check; exit 0 without `Success` is COMMAND_FAILED; the install timeout is the adapter's config. Run `npm run check`.

**Files / areas**

- `src/infrastructure/android/android-app-installer.ts`
- `src/infrastructure/android/android-app-installer.test.ts`
- `src/domain/shared/errors.ts`
- `src/domain/shared/errors.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Each real capture produces the decided code, message content and hint** — first-install, reinstall and no-launcher captures: install resolves with undefined (three cases).
- **Exactly one adb call, with the adapter's own install timeout** — android-app-installer.test.ts builds the real Adb over FakeCommandRunner with { adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 } and the adapter with { installTimeoutMs: 35_000 }.
- **Adapter only maps: no file-system check and no output text of its own** — android-app-installer.ts imports nothing from node:fs, node:fs/promises, node:path or node:child_process and contains no existsSync, stat, access or readFile call.
- **APP_INSTALL_FAILED is the only new code and the errors.ts comment is true** — `git diff -- src/domain/shared/errors.ts` shows exactly one added ErrorCode member, 'APP_INSTALL_FAILED', no removed or renamed member, and no added import.

**Done when** — src/infrastructure/android/android-app-installer.ts exports AndroidAppInstaller, which installs through Adb with the install timeout and maps each captured outcome to success, APP_INSTALL_FAILED, INVALID_ARGUMENT, DEVICE_NOT_BOOTED or COMMAND_FAILED, proven by android-app-installer.test.ts. Every check under *How to verify* passes its bar.

**Depends on** — Add the App Package File value object, Add the Install App use case, Add an install command to Adb, Add the adb install output parser

**Guards**

- g1: errors.ts gains one string-literal union member and a comment; errors.test.ts gains one case; no import is added in src/domain.
- g3: the adapter imports domain types, ./adb.js and ./adb-install-parser.js only; nothing from src/interface.

<details><summary>Reference — full rubric (the scoring sheet used when this phase is verified)</summary>

#### `installer-outcome-to-error-mapping` — Each real capture produces the decided code, message content and hint (minimum score 7)

Driven by the committed captures through the real Adb, the adapter turns each outcome into exactly the decided result: success, APP_INSTALL_FAILED, INVALID_ARGUMENT, DEVICE_NOT_BOOTED or COMMAND_FAILED, with a message the agent can act on. 8 = every listed case is asserted with code plus message fragment plus hint presence; 10 = the two DEVICE_NOT_BOOTED wordings are told apart by assertions ('has not finished booting' from the adapter vs 'is not running' from Adb) and the missing-file case asserts the message does NOT contain the capture's own file name 'does-not-exist.apk'. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- first-install, reinstall and no-launcher captures: install resolves with undefined (three cases).
- corrupt-file capture: rejects with code 'APP_INSTALL_FAILED', message containing 'INSTALL_PARSE_FAILED_NOT_APK', and a non-empty hint; the assertion uses toContain (it does not compare the whole message including the device's temporary path).
- missing-file capture: rejects with code 'INVALID_ARGUMENT', message containing '/tmp/apps/test-app.apk' (the path the test passed in), and a non-empty hint.
- mid-boot capture: rejects with code 'DEVICE_NOT_BOOTED', message containing 'has not finished booting', and a hint mentioning device_boot.
- A scripted output with exit code 0 and no 'Success' line: rejects with code 'COMMAND_FAILED'.
- device-not-running capture with a Device at address emulator-5556: rejects with DEVICE_NOT_BOOTED and message containing 'is not running'.
- The APP_INSTALL_FAILED hint is true of the message it accompanies: the message for the corrupt-file capture contains 'INSTALL_PARSE_FAILED_NOT_APK' and the hint does not describe a position in the message that would point at anything else.
- For a 10: the missing-file case also asserts the message does not contain 'does-not-exist.apk'.

Failure examples:

- The missing-file message is built from adb's stderr line, so it reports the capture's relative 'does-not-exist.apk' (and in production adb's wording) instead of the path the agent passed; the test only checks the code and misses it.
- The rejected package is reported as COMMAND_FAILED carrying the reason, contradicting the decision that it returns the new code APP_INSTALL_FAILED.
- The corrupt-file test asserts the full message with toBe, hard-coding the device temp path /data/app/vmdl2102591284.tmp, making the test brittle and the plan's 'toContain' rule violated.
- Both DEVICE_NOT_BOOTED cases assert only the code, so a regression that merges 'not running' and 'still booting' into one message would pass.
- Tests repeat ADB_NOT_FOUND and COMMAND_TIMEOUT cases already owned by adb.test.ts while skipping the exit-0-without-Success case.
- The APP_INSTALL_FAILED hint says 'the text before the first colon is Android's own install failure code', but the message is 'The device rejected <path>: <reason>', so the text before the first colon is the server's own wording plus the file path; an agent following the hint reads the wrong part of the message, and the test passes because it only checks that a hint exists.

#### `installer-single-call-install-timeout` — Exactly one adb call, with the adapter's own install timeout (minimum score 7)

An install is one adb invocation with the exact argument array and the adapter's configured install timeout, never the shared Adb command timeout, and nothing else is run before or after. 8 = one test asserts runner.calls equals a single full call record with timeoutMs 35_000 while Adb is configured with 7_321; 10 = the single-call assertion is also made on a failing outcome (for example corrupt-file), proving there is no retry or follow-up command on failure. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- android-app-installer.test.ts builds the real Adb over FakeCommandRunner with { adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 } and the adapter with { installTimeoutMs: 35_000 }.
- The first-install case asserts runner.calls toEqual [{ command: '/opt/sdk/platform-tools/adb', args: ['-s','emulator-5554','install','-r','/tmp/apps/test-app.apk'], timeoutMs: 35_000 }].
- The adapter's constructor is (adb: Adb, config: { installTimeoutMs: number }); `git diff` shows no change to AdbConfig and no change to any other adapter's constructor or test.
- The number 35_000 does not appear in android-app-installer.ts (the value comes only from config).
- For a 10: a failure case also asserts runner.calls has length 1.

Failure examples:

- The adapter hard-codes 35_000 (or a DEFAULT_INSTALL_TIMEOUT fallback), so the test passes but main.ts's value is ignored.
- The test configures Adb's commandTimeoutMs as 35_000 too, so it cannot detect an adapter that forgot to pass its own timeout.
- The adapter first runs a `shell pm path` or `shell getprop sys.boot_completed` pre-check, which shows up as an unscripted call the developer then scripts in the test instead of removing.
- On a mid-boot outcome the adapter retries the install once, doubling the worst-case time past the MCP client's 60 s limit.

#### `installer-no-fs-no-text-matching` — Adapter only maps: no file-system check and no output text of its own (minimum score 7)

The adapter joins Adb, the parser and the error vocabulary and adds nothing else: it never touches the file system (lint does NOT forbid fs in this layer, so this must be read) and never inspects stdout/stderr itself. 8 = no fs import or existence check, all classification via parseAdbInstall, the fallback built by adb.commandFailed, and the readiness hint taken from the exported NOT_READY_HINT; 10 = the mapping is one exhaustive switch over outcome.kind with a compile-time exhaustiveness guard (a `never` check or equivalent), so a sixth outcome cannot be silently ignored. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- android-app-installer.ts imports nothing from node:fs, node:fs/promises, node:path or node:child_process and contains no existsSync, stat, access or readFile call.
- The file contains no regular expression and no .includes(/.startsWith(/.endsWith( applied to stdout or stderr, and none of the strings 'Success', 'Failure [', 'failed to stat', "Can't find service".
- The unrecognised-outcome branch throws the value returned by this.adb.commandFailed('adb install', output) rather than constructing its own COMMAND_FAILED error.
- The DEVICE_NOT_BOOTED branch uses NOT_READY_HINT imported from ./adb.js; the hint sentence is not retyped as a literal in this file.
- The test file creates no real file at /tmp/apps/test-app.apk and passes with that path absent from disk.
- For a 10: the switch over outcome.kind has a default/never guard that fails typecheck if a variant is unhandled.

Failure examples:

- A well-meant `if (!existsSync(file)) throw INVALID_ARGUMENT` is added before calling adb; lint passes (fs is allowed in infrastructure) but it contradicts the decision that a missing file is detected only from adb's own output.
- The adapter double-checks `output.stdout.includes('Success')` after the parser says installed, duplicating adb text knowledge outside the parser.
- The 'call device_boot and wait for it to return' sentence is pasted as a third literal copy instead of importing the exported constant.
- The mapping is an if/else chain ending in a bare `return`, so an unhandled outcome kind would be reported as a successful install.

#### `install-failed-code-introduced-once` — APP_INSTALL_FAILED is the only new code and the errors.ts comment is true (minimum score 7)

The error vocabulary grows by exactly one code, introduced in the same change as the first test that emits it, with the explanatory comment corrected and the decision recorded. 8 = one union member added, one errors.test.ts case, a truthful comment, and the decisions.md entry; 10 = the comment names which existing codes are not in the spec's section 25 (INVALID_ARGUMENT, COMMAND_FAILED, APP_INSTALL_FAILED) and decisions.md states all four decisions (new code carries the bracketed reason; missing file is INVALID_ARGUMENT from adb output with no file-system check; exit 0 without Success is COMMAND_FAILED; the install timeout is the adapter's config). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- `git diff -- src/domain/shared/errors.ts` shows exactly one added ErrorCode member, 'APP_INSTALL_FAILED', no removed or renamed member, and no added import.
- The comment above the union no longer claims every name comes from docs/emulator_mcp.md section 25; it says names come from there where one exists and otherwise follow its naming style.
- errors.test.ts gains one case named like 'accepts APP_INSTALL_FAILED as a code' next to the existing ones, with no existing case edited.
- No other new code (for example APP_PACKAGE_NOT_FOUND, FILE_NOT_FOUND, APP_LAUNCH_FAILED) appears anywhere in src.
- docs/roadmaps/emulator-mcp/decisions.md has a new entry covering the new code and the missing-file rule.
- For a 10: the comment and the decisions entry contain the specifics listed in the rule statement.

Failure examples:

- The code is added but the old comment 'taking names from docs/emulator_mcp.md section 25' is left as is, now false for three codes.
- A second code such as FILE_NOT_FOUND is introduced for the missing-file case instead of reusing INVALID_ARGUMENT.
- decisions.md records the new code but not that a missing file is detected from adb's output without a file-system check, the decision most likely to be reversed later by accident.
- docs/emulator_mcp.md section 25 is edited to add the code, changing the spec instead of recording a decision.

**Fix hint if it fails:** The typical miss is the missing-file message echoing adb's stderr (the capture's relative name) or an fs pre-check slipping into the adapter; build the message from the `file` argument, delete any existsSync, and add the 'does not contain does-not-exist.apk' assertion.

</details>

### Phase 6 — Add the app_install Tool to the server

Technical ID: `app-install-tool` · Device Automation · interface layer · medium blast radius (how much of the code a mistake here could affect)

**Goal** — Make App Install available to MCP clients: define the app_install Tool, wire the Android App Installer and the Install App use case into the server start-up with a 35 second install timeout, and confirm on a real emulator that install, app_info, app_launch and app_terminate work in a chain.

**Why** — Everything built so far is unreachable until one Tool definition exposes it and the start-up file constructs the pieces. Automated tests use a faked command runner, which proves commands are built correctly but not that they work, so the project also requires one manual run against a real emulator per horizon, with the observed results written down.

**Changes**

- In src/interface/mcp/app-tools.ts add `installApp: Pick<InstallApp, 'execute'>` to the AppToolUseCases interface and append one more `defineTool` entry AFTER app_terminate in the array appTools returns: name 'app_install', description from a new APP_INSTALL_DESCRIPTION const, its own inline inputShape `{ device: z.string(), path: z.string() }` (do not reuse appInputShape), and `run: (input) => useCases.installApp.execute(input)`. src/interface/mcp/server.ts is not changed.
- Write APP_INSTALL_DESCRIPTION so an agent can use the Tool unaided: installs an Android .apk onto a Booted Device, replacing an existing install; `device` is a Name or Address from device_list; `path` must be the absolute path of an .apk on the machine running the server; returns `{ app: { file } }`; errors: INVALID_ARGUMENT (bad or missing path), APP_INSTALL_FAILED (device rejected the package, message carries Android's reason), DEVICE_NOT_BOOTED (call device_boot first), DEVICE_NOT_FOUND, COMMAND_TIMEOUT.
- Update src/interface/mcp/tool-definitions.test.ts in the same change: pass an `installApp` vi.fn stub in the realDefinitions() helper; rename 'lists the seven Tools...' to eight and add 'app_install' as the last expected name with the first seven unchanged and in the same order; assert required arguments `['device','path']` for app_install; add a key-phrases row for app_install ('.apk', 'absolute', 'APP_INSTALL_FAILED', 'INVALID_ARGUMENT', 'DEVICE_NOT_BOOTED', 'device_boot'); add 'hands app_install its device and path' asserting the stub receives `{ device, path }`.
- In src/interface/main.ts add `const installer = new AndroidAppInstaller(adb, { installTimeoutMs: 35_000 })` and `installApp: new InstallApp([catalog], installer)` in the appTools call. 35_000 follows the project's timeout rule: slowest observed install 10.1 s, times 3, rounded up to a multiple of 5 s; it stays under the 60 s MCP client request timeout. Run `npm run check`.
- Smoke run (manual, real emulator): confirm tools/test-apk/build/test-app.apk exists or rebuild it with `bash tools/test-apk/build.sh`; run `npm run build`; drive `node dist/interface/main.js` over stdio with an ad hoc MCP client script kept outside the repository; check tools/list shows 8 Tools ending with app_install; device_boot Medium_Phone_API_36.1; then app_install with the absolute .apk path -> ok:true; app_info com.example.testapp -> installed:true; app_launch -> ok; app_terminate -> ok; app_install with a nonexistent absolute .apk path -> INVALID_ARGUMENT; app_install with a text file renamed to .apk -> APP_INSTALL_FAILED; if cheap, one install from a path containing a space; device_shutdown. The throwaway corrupt .apk (a text file renamed to .apk) and any path-with-a-space copy are created outside the repository (for example under the system temp directory).
- Record every observed envelope in docs/roadmaps/emulator-mcp/discoveries.md in the existing one-line format `- [landed] <date> | horizon 7 | app_install smoke <case> | <args> -> isError=<bool> <json> -> as expected`. If app_launch right after install returns exit 137 behaviour, record it as a finding only. Close out project memory as part of this phase: in blockers.md mark the horizon 6 file-exists / App Package File entry resolved in place; leave the large-.apk timeout entry open and append the reason (only an 8 KB apk was measured); leave the monkey exit-137 entry open; append the 35_000 timeout decision to decisions.md; do not rewrite next-horizon-brief.md (the planning run already wrote the horizon 8 brief); only confirm its 'Agreed work not yet delivered' section still names Boot port and Ownership.

**Files / areas**

- `src/interface/mcp/app-tools.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `src/interface/main.ts`
- `docs/roadmaps/emulator-mcp/discoveries.md`
- `docs/roadmaps/emulator-mcp/decisions.md`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**

- **Real-emulator smoke run recorded as observed envelopes** — discoveries.md has new lines in the form `- [landed] <date> | horizon 7 | app_install smoke <case> | <args> -> isError=<bool> <json> -> as expected`.
- **The seven existing Tools are listed exactly as before** — `git diff <baseRef> -- src/interface/mcp/app-tools.ts` shows only added lines, apart from the AppToolUseCases interface gaining one field and an import line gaining InstallApp; no existing *_DESCRIPTION constant and not the appInputShape constant has a changed line.
- **The Tool definition and start-up file decide nothing** — In app-tools.ts the app_install inputShape is exactly { device: z.string(), path: z.string() } - no .regex, .refine, .endsWith, .startsWith, .min, .max, .trim or .transform.
- **The description lets an agent use the Tool unaided and says nothing false** — tool-definitions.test.ts has a key-phrase row for app_install requiring '.apk', 'absolute', 'APP_INSTALL_FAILED', 'INVALID_ARGUMENT', 'DEVICE_NOT_BOOTED' and 'device_boot', and a required-arguments assertion of ['device','path'].
- **Project memory is closed out without overstating what was proven** — In docs/roadmaps/emulator-mcp/blockers.md the horizon 6 entry about the file-exists check / App Package File rules is marked resolved on its own line (appended '- resolved by ...'), not deleted or duplicated.

**Done when** — An MCP client connected to the built server sees app_install as the eighth Tool and a real-emulator call installs the test .apk and returns { ok: true, app: { file } }, with `npm run check` passing and the smoke envelopes recorded in discoveries.md. The two horizon 6 install questions in blockers.md are updated to match. Every check under *How to verify* passes its bar.

**Depends on** — Add the Install App use case, Add the Android App Installer adapter

**Guards**

- g4: app-tools.ts and main.ts add no console.* call; the smoke client script lives outside the repository and is not linted.

**Rollback** — Revert this phase's changes to remove the Tool (no data or schema is migrated). The smoke run leaves com.example.testapp installed on the local emulator's AVD image; remove it with `adb uninstall com.example.testapp` if unwanted, and shut the emulator down with device_shutdown.

<details><summary>Reference — full rubric (the scoring sheet used when this phase is verified)</summary>

#### `install-smoke-observed-envelopes` — Real-emulator smoke run recorded as observed envelopes (minimum score 8)

docs/roadmaps/emulator-mcp/discoveries.md contains the actual output of one real-emulator run: the chain app_install -> app_info -> app_launch -> app_terminate plus two failing installs, each as a recorded envelope rather than a statement that it worked. 8 = every required call has its own line in the file's existing format with the real JSON envelope; 10 = the optional evidence is there too (an install from a path containing a space, the tools/list result naming all eight Tools, and an explicit note on whether app_launch right after install showed the exit-137 behaviour) and the failing-install envelopes visibly come from this run (for example the device temp path in the reason differs from the committed fixture's vmdl2102591284). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- discoveries.md has new lines in the form `- [landed] <date> | horizon 7 | app_install smoke <case> | <args> -> isError=<bool> <json> -> as expected`.
- There is a line for app_install with the absolute path of tools/test-apk/build/test-app.apk showing isError=false and a JSON envelope with ok:true and app.file equal to that path.
- Following it, in this order, are lines for app_info com.example.testapp showing installed:true, app_launch showing ok:true, and app_terminate showing ok:true, all on the same Device.
- There is a line for app_install with a nonexistent absolute .apk path showing isError=true and an envelope whose error code is INVALID_ARGUMENT, with the message text as returned.
- There is a line for app_install with a text file renamed to .apk showing isError=true and an envelope whose error code is APP_INSTALL_FAILED, with Android's reason text as returned.
- The run's bracketing calls are recorded: tools/list showing 8 Tools ending with app_install, device_boot of Medium_Phone_API_36.1 before the chain, device_shutdown after.
- Every envelope is literal JSON (braces, quoted keys, real values such as the actual path and message); none is a paraphrase like 'returned success' or a placeholder like <path>.
- No smoke client script was added to the repository (git status shows no new script file under the repo).

Failure examples:

- The lines say '-> ok, as expected' with no JSON, or the JSON is the shape from the plan ({ ok: true, app: { file } }) with no concrete path - a claim, not evidence.
- The APP_INSTALL_FAILED envelope's message is copied from the committed fixture (same /data/app/vmdl2102591284.tmp path), showing it was not observed in this run.
- The corrupt-file install was run with a relative path or a '.txt' file, so the observed code is INVALID_ARGUMENT from the value object and the APP_INSTALL_FAILED path was never exercised on a real device.
- app_info was run before the install or against a Device where the app was already present from horizon 6 and no install line precedes it, so the chain does not show install caused installed:true.
- `npm run build` was skipped and the smoke ran against a stale dist in which tools/list still showed seven Tools; the developer recorded the unit-test result instead.
- The exit-137 behaviour appeared on app_launch and was silently retried rather than recorded as a finding.

#### `other-seven-tools-listing-unchanged` — The seven existing Tools are listed exactly as before (minimum score 8)

Adding app_install changes nothing an MCP client sees for the other seven Tools: same names, same order, same descriptions, same input schemas. 8 = the diff shows no modified line in any existing Tool definition, description constant or shared input shape, and the listing test keeps the first seven names in order; 10 = this is also pinned by a test that would fail on any drift (for example the existing required-argument and key-phrase rows for the seven are untouched in the diff AND an assertion that the three older app Tools still require exactly ['device','appId']). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- `git diff <baseRef> -- src/interface/mcp/app-tools.ts` shows only added lines, apart from the AppToolUseCases interface gaining one field and an import line gaining InstallApp; no existing *_DESCRIPTION constant and not the appInputShape constant has a changed line.
- `git diff` shows no change to the device Tools file or to src/interface/mcp/server.ts and server.test.ts.
- In tool-definitions.test.ts the expected name list is the previous seven names, in the previous order, followed by 'app_install' as the eighth and last.
- In tool-definitions.test.ts the existing required-arguments loop and the existing key-phrase rows for the seven Tools have no removed or modified lines; app_install's rows are additions.
- app_install's input shape is its own inline { device: z.string(), path: z.string() }; appInputShape still has exactly the keys device and appId.
- The recorded tools/list from the smoke run shows the same seven names in the same order before app_install.

Failure examples:

- A `path: z.string().optional()` key was added to the shared appInputShape so one shape serves all four Tools, changing the published schema of app_info, app_launch and app_terminate.
- app_install was inserted before app_launch 'because install comes first logically', reordering what agents see.
- While writing the new description the developer harmonised wording in APP_LAUNCH_DESCRIPTION (for example to mention app_install), changing an existing Tool's listing.
- The required-arguments loop was rewritten to include app_install with a conditional, modifying the existing assertion lines instead of adding a separate one.

#### `install-tool-definition-is-pass-through` — The Tool definition and start-up file decide nothing (minimum score 7)

The interface layer only declares the Tool and constructs the objects; every rule about paths, Devices and outcomes stays in the inner layers. Lint cannot see this, since importing inward is allowed. 8 = the zod shape is two plain strings, run is a one-line hand-off, and main.ts adds only construction with the 35_000 literal; 10 = the hand-off test proves the input reaches the use case untouched even for an invalid path (the stub receives exactly { device, path } for a relative, non-.apk path), showing no validation happens in the Tool. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- In app-tools.ts the app_install inputShape is exactly { device: z.string(), path: z.string() } - no .regex, .refine, .endsWith, .startsWith, .min, .max, .trim or .transform.
- The app_install run function is a single expression calling useCases.installApp.execute(input); it has no try/catch, no `ok:` key, no DomainError and no rewriting of input or result.
- tool-definitions.test.ts has a case named like 'hands app_install its device and path' asserting the installApp stub was called with { device, path } exactly.
- In src/interface/main.ts the only additions are imports, `new AndroidAppInstaller(adb, { installTimeoutMs: 35_000 })` and `installApp: new InstallApp([catalog], installer)`; the existing Adb construction line and other timeouts are unchanged in the diff.
- The literal 35_000 (or 35000) appears in production code only in main.ts.
- For a 10: the hand-off case uses a deliberately invalid path such as 'app.zip' and still expects the stub to be called with it.

Failure examples:

- The zod shape is z.string().endsWith('.apk') 'for a nicer schema'; a bad path is now rejected by zod with a non-envelope validation error before Device lookup, breaking both the lookup-first decision and the INVALID_ARGUMENT hint.
- run resolves the path against process.cwd() or expands '~' before calling the use case, so the returned app.file differs from what the agent sent.
- run wraps the use case in try/catch and returns { ok: false, ... } itself, duplicating what the server's runTool already does.
- main.ts passes installTimeoutMs through AdbConfig or changes commandTimeoutMs to 35_000, altering the timeout of every other adb command.

#### `install-description-agent-accuracy` — The description lets an agent use the Tool unaided and says nothing false (minimum score 7)

APP_INSTALL_DESCRIPTION tells an agent what the Tool does, what each argument must be, what comes back and how to recover from each error, and every statement matches the implemented behaviour. 8 = the key-phrase test row passes and the description covers replace-on-reinstall, where `device` values come from, the absolute host path requirement, the return shape and the five error codes; 10 = each error is paired with its recovery action (DEVICE_NOT_BOOTED -> device_boot, DEVICE_NOT_FOUND -> device_list, APP_INSTALL_FAILED -> the message carries Android's reason) and the description makes clear the path is on the machine running the server, not on the Device or the agent's sandbox. 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- tool-definitions.test.ts has a key-phrase row for app_install requiring '.apk', 'absolute', 'APP_INSTALL_FAILED', 'INVALID_ARGUMENT', 'DEVICE_NOT_BOOTED' and 'device_boot', and a required-arguments assertion of ['device','path'].
- Reading the description: it says an existing install is replaced; that `device` is a Name or Address from device_list; that `path` is an absolute path to an .apk on the machine running the server; that the result is { app: { file } }.
- It lists INVALID_ARGUMENT (bad or missing path), APP_INSTALL_FAILED (device rejected the package), DEVICE_NOT_BOOTED, DEVICE_NOT_FOUND and COMMAND_TIMEOUT.
- It does not mention codes this Tool cannot return (for example APP_NOT_INSTALLED) and does not claim the server checks the file exists before running adb, launches the app, or returns the App Identifier.
- For a 10: each listed error has a next step, and the wording distinguishes the server's machine from the Device.

Failure examples:

- The description says the Tool 'returns the installed app id', but the result is only the file path; an agent then looks for a field that is not there.
- It was adapted from APP_LAUNCH_DESCRIPTION and still lists APP_NOT_INSTALLED, which install never returns.
- 'path to the apk' is written without saying it is on the server's machine, so an agent passes a Device path like /sdcard/Download/app.apk and gets a confusing missing-file error.
- All key phrases are present as a bare comma-separated list of codes with no explanation, satisfying the test but not telling the agent what to do next.
- COMMAND_TIMEOUT is omitted because the key-phrase test does not require it.

#### `horizon-memory-closed-accurately` — Project memory is closed out without overstating what was proven (minimum score 7)

The blocker and decision files reflect what this horizon actually settled and leave open what it did not, the already-written next horizon brief is left untouched, and the working tree contains only this phase's work. 8 = the horizon 6 file-exists / App Package File blocker is marked resolved in place, the large-.apk timeout blocker stays open with its reason appended, the exit-137 entry stays open, the 35_000 decision with its derivation is appended, and next-horizon-brief.md is unchanged by this phase; 10 = in addition `git diff <baseRef> -- docs/roadmaps/emulator-mcp/blockers.md` shows no deleted or reordered entry (text is only appended to existing entries) and the 35_000 decision entry says when the value must be recomputed (a slower install is observed). 7 = every criterion not marked 'For a 10' holds, with at most one cosmetic deviation that changes no behaviour.

Pass criteria:

- In docs/roadmaps/emulator-mcp/blockers.md the horizon 6 entry about the file-exists check / App Package File rules is marked resolved on its own line (appended '- resolved by ...'), not deleted or duplicated.
- The horizon 6 entry about a large .apk approaching the timeout is still OPEN (not marked resolved) and now states the reason: only an ~8 KB .apk was measured.
- The horizon 5 monkey exit-137 entry is still open and unmodified apart from any newly observed finding.
- decisions.md has a new entry giving the install timeout as 35_000 ms with its derivation (slowest observed 10.1 s, times 3, rounded up to a multiple of 5 s) and noting it is under the 60 s MCP client limit.
- `git diff <baseRef> -- docs/roadmaps/emulator-mcp/next-horizon-brief.md` shows no line changed by this phase (compare with the file as it stood when the phase started, if the planning run's edits were still uncommitted then) and its 'Agreed work not yet delivered' section names Boot port and Ownership.
- `git status --porcelain` and `git diff --stat <baseRef>` show this phase changed no file outside its listed files/areas and added nothing under docs/roadmaps/.tmp/ (files already modified or untracked when the phase started do not count).
- For a 10: `git diff <baseRef> -- docs/roadmaps/emulator-mcp/blockers.md` shows no deleted or reordered entry, and the 35_000 decision entry states that the value is recomputed by the same rule when a slower install is observed.

Failure examples:

- The large-.apk timeout blocker is marked resolved because 'the timeout is now 35 s', although no large package was ever measured.
- The executor regenerated or edited next-horizon-brief.md although the planning run had already written the horizon 8 brief, so `git diff <baseRef>` shows changed lines in it (for example the Boot port and Ownership item in 'Agreed work not yet delivered' was summarised or dropped).
- The smoke client script, the throwaway corrupt .apk, or a file under docs/roadmaps/.tmp/ was created or modified inside the repository during this phase and shows up in `git status --porcelain`.
- The 35_000 decision is recorded as a bare number with no derivation, so the next person cannot re-apply the rule when a slower install is observed.
- The resolved blocker was removed from the file rather than closed in place, losing the history the file's format keeps.

**Fix hint if it fails:** This phase most often fails on smoke evidence that is asserted rather than recorded; rebuild with `npm run build`, rerun the eight-call sequence against the real emulator and paste each raw JSON envelope into discoveries.md in the one-line format, including both failing installs.

</details>

## Discovery findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Adb public surface and timeout source | Adb (class, ctor `(runner: CommandRunner, config: AdbConfig{adbPath, commandTimeoutMs})`) exposes exactly: `listEmulators(): Promise<ListedEmulator[]>`, `shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>`, `console(serial, args): Promise<CommandOutput>` (runs `-s <serial> emu ...`, no readiness mapping) and public `commandFailed(what: string, output): DomainError`. The private `run(args: readonly string[])` has no timeout parameter; it always passes `{ timeoutMs: this.config.commandTimeoutMs }` to `runner.run(adbPath, args, ...)`. There is no install entry point and no second timeout field in AdbConfig. | src/infrastructure/android/adb.ts | The install entry point is new code in adb.ts: add `run(args, timeoutMs = this.config.commandTimeoutMs)` plus e.g. `install(serial, apkPath)`; the install timeout must enter either as a new AdbConfig field (e.g. installTimeoutMs, set as a literal in main.ts) or as a per-call argument from the adapter. Every existing test constructs `new Adb(runner, { adbPath, commandTimeoutMs })`, so a new REQUIRED config field forces edits in adb.test.ts and all four adapter tests plus main.ts; plan that in the same phase or make the adapter own the timeout. |
| Adb error raising (where each code comes from) | ADB_NOT_FOUND is raised only in private run() when the runner rejects with CommandNotFoundError (hint 'Install Android platform-tools or set the adb path.'); everything else rethrows, so COMMAND_TIMEOUT is never built by Adb - it is thrown by NodeCommandRunner (SIGKILL on the child, message `<command> did not finish within <ms> ms`, no hint) and passes through unchanged. COMMAND_FAILED is built only by `commandFailed(what, output)` = `${what} exited with code ${exitCode}: ${stderr.trim()}` with no hint, called by listEmulators and by adapters. DEVICE_NOT_BOOTED is raised only inside shell(): (a) `output.stderr.trim() === "adb: device '<serial>' not found"` (no exit-code check) -> 'Device <serial> is not running'; (b) `exitCode === 20 && stdout.trim() === '' && /^cmd: Can't find service: \S+$/.test(stderr.trim())` -> 'Device <serial> has not finished booting'; both with hint 'call device_boot and wait for it to return'. | src/infrastructure/android/adb.ts | Routing install through private run() gives ADB_NOT_FOUND and COMMAND_TIMEOUT for free. The two DEVICE_NOT_BOOTED checks are inline in shell(), not a reusable function: reuse for install means extracting them (a private helper) or writing a separate install matcher; shell()'s behaviour and its near-miss tests must stay byte-identical. |
| Applicability of Adb matchers to `install` output | Matcher (a) applies to install as-is: adb-install.device-not-running is exit 1, empty stdout, stderr exactly `adb: device 'emulator-5556' not found` (one line) - note the serial in that fixture is emulator-5556, and the matcher compares against the serial passed in. Matcher (b) cannot fire on adb-install.mid-boot: exit is 1 (not 20), stdout is non-empty (4 lines), and stderr is `adb: failed to install <abs path>: cmd: Can't find service: package` so the line-anchored regex fails on stderr; the exact line `cmd: Can't find service: package` appears only as stdout line 3. adb.test.ts pins shell near-misses to stay raw: 'another exit code' (exit 1 + that stderr), 'extra stderr text', 'a multi-word service name', 'stdout output', and 'never raises DEVICE_NOT_BOOTED from console'. | src/infrastructure/android/adb.test.ts | Loosening SERVICE_MISSING or the exit-20 rule would break existing adb.test.ts cases and change app_info/app_launch/app_terminate. The plan needs an install-specific mid-boot rule (exit != 0 and a stdout line, or stderr tail, matching `cmd: Can't find service: \S+`), placed either in Adb.install (extending the horizon 5 decision 'DEVICE_NOT_BOOTED on shell commands only' - decisions.md line 45 - which must then be amended in decisions.md) or in the install parser/adapter. A device-not-running test must use serial emulator-5556 (or script its own stderr) for the equality to hold. |
| adb-install fixtures: format and inventory | Fixture format is three plain-text files per scenario - `<slug>.<case>.exitcode.txt`, `.stdout.txt`, `.stderr.txt` - not JSON. 22 files exist: adb-install.{first-install,reinstall,no-launcher,corrupt-file,missing-file,device-not-running,mid-boot}.{exitcode,stdout,stderr}.txt (21) plus adb-install.timing.txt. That is 7 install scenarios, not 6. monkey-launch.no-launcher.{exitcode,stdout,stderr}.txt also exist (exit 252, stdout last line `** No activities found to run, monkey aborted.`) and are already consumed by monkey-launch-parser.test.ts. | src/infrastructure/android/__fixtures__/ | Tests load a case as `{ exitCode: Number(fixture('adb-install.<case>.exitcode.txt').trim()), stdout, stderr }`. A parser test following the monkey pattern must have an expectation for all 7 cases; adb-install.timing.txt does not match the `.exitcode.txt` readdir regex so it will not be picked up as a case. |
| adb-install fixtures: decisive lines per scenario | first-install / reinstall / no-launcher: exit 0; stdout = `Serving...`, `Performing Incremental Install`, `Success`, `Install command complete in 336\|888\|173 ms`; stderr = `All files should be loaded. Notifying the device.` (stderr is NON-empty on success). corrupt-file: exit 1; stdout = `Performing Incremental Install`, `Performing Streamed Install` (no Serving, no Success); stderr = `adb: failed to install corrupt.apk: Failure [INSTALL_PARSE_FAILED_NOT_APK: Failed to parse /data/app/vmdl2102591284.tmp/base.apk: Failed to load asset path /data/app/vmdl2102591284.tmp/base.apk]` followed by an extra blank line. missing-file: exit 1; stdout = `Performing Streamed Install`; stderr = `adb: failed to stat does-not-exist.apk: No such file or directory`. device-not-running: exit 1; stdout empty; stderr = `adb: device 'emulator-5556' not found`. mid-boot: exit 1; stdout = `Serving...`, `Performing Incremental Install`, `cmd: Can't find service: package`, `Performing Streamed Install`; stderr = `adb: failed to install /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk: cmd: Can't find service: package` plus a blank line. | src/infrastructure/android/__fixtures__/adb-install.corrupt-file.stderr.txt | `Success` is stdout only; `Failure [...]` and `failed to stat` are stderr only; the service-missing text is on both streams (stdout as a whole line, stderr as a tail). The parser must read both streams, must not treat non-empty stderr as failure, and the Failure reason contains nested colons and a `]` only at the end, so extract with something like /Failure \[(.+)\]\s*$/ on the stderr line. The corrupt and missing captures used RELATIVE paths (`corrupt.apk`, `does-not-exist.apk`) while App Package File will force absolute ones, so the `failed to stat`/`failed to install` matchers must not anchor on the path text; tests that reuse these fixtures with an absolute path in the argument array will have a path mismatch between args and stderr, which is harmless only if the parser ignores the path. |
| adb-install.timing.txt | Tab-separated table (scenario, wall_clock_s, command) with 8 rows: first-install 0.36, reinstall 0.91, corrupt-file 0.10, missing-file 0.02, device-not-running 0.02, no-launcher 0.19, monkey-launch.no-launcher 0.62, mid-boot 0.06; then prose: adb-reported 336/888/173 ms; 'Earlier horizon 6 smoke on a cold-booted emulator: first install 10116 ms wall-clock'; 'Limits: Adb command timeout 30 s, MCP client request timeout 60 s ... A hang was never observed.' | src/infrastructure/android/__fixtures__/adb-install.timing.txt | The slowest observation is 10.116 s; by the horizon 3 rule recorded in decisions.md line 27 (slowest x3, rounded up to a multiple of 5) that gives 30.3 -> 35 s, which confirms the assumed 35_000 literal and is different from the shared 30_000, so a distinct install timeout is justified by the rule and assertable in a test (expect call.timeoutMs to equal the install value, not commandTimeoutMs). |
| app_launch slice: domain ports | App ports live one-per-file in src/domain/app/: `AppLauncher { launch(device: BootedDevice, app: AppId): Promise<void> }` (app-launcher.ts), `AppInspector { isInstalled(device: BootedDevice, app: AppId): Promise<boolean> }` (app-inspector.ts), `AppTerminator { terminate(device: BootedDevice, app: AppId): Promise<void> }` (app-terminator.ts). They are interfaces with type-only imports and no tests. BootedDevice (src/domain/device/device.ts) has `address: DeviceId`, `name: DeviceId \| undefined`, `state: 'booted'`. | src/domain/app/app-launcher.ts | The install port follows the same shape and location: src/domain/app/app-installer.ts with `AppInstaller { install(device: BootedDevice, file: AppPackageFile): Promise<void> }`, and the value object at src/domain/app/app-package-file.ts (+ .test.ts). The port lives in src/domain, not src/application (the analysis left that open). |
| app_launch slice: use case and Device lookup API | LaunchApp (src/application/launch-app.ts) is `constructor(catalogs: readonly DeviceCatalog[], launcher: AppLauncher)` with `execute(input: { device: string; appId: string }): Promise<{ app: { id: string } }>`; it calls `lookUpBootedDevice` FIRST, then `AppId.parse`, then the port, and returns bare data - it throws DomainError and has no try/catch (the envelope is built by runTool in server.ts). device-lookup.ts exports `lookUpDevice(catalogs, rawDevice: string): Promise<Device>` (throws DEVICE_NOT_FOUND, hint 'Call device_list to see available devices.') and `lookUpBootedDevice(catalogs, rawDevice): Promise<BootedDevice>` (throws DEVICE_NOT_BOOTED 'Device <name or address> is not running', hint 'call device_boot first'; both shutdown and offline fail `canTakeAppCommands`). launch-app.test.ts pins the order: 'reports DEVICE_NOT_BOOTED first when the app identifier is also invalid'. | src/application/launch-app.ts | InstallApp copies this file: src/application/install-app.ts (+ .test.ts using a hand-written fake port and a `{ listDevices }` catalog stub, no vi mocks). Existing ordering is lookup-then-validate, which costs one adb/emulator listing before a bad path is rejected; the analysis says invalid paths are rejected 'before any command is built' - that holds for the install command but not for the catalog listing, so the plan must state the order explicitly (keep lookup-first for consistency, or validate first and add an ordering test). |
| app_launch slice: adapter + parser | AndroidAppLauncher (`constructor(private readonly adb: Adb)`, implements AppLauncher) calls `adb.shell(device.address, [...])`, passes the CommandOutput to the pure function `parseMonkeyLaunch(output): 'launched' \| 'not-installed' \| 'not-booted' \| 'error'` (monkey-launch-parser.ts, imports only the CommandOutput type, reads stdout lines trimmed and split on /\r?\n/, requires exit code AND a decisive line), then the ADAPTER maps the result to DomainError (APP_NOT_INSTALLED / DEVICE_NOT_BOOTED with the same 'call device_boot and wait for it to return' hint string duplicated as a literal) and falls back to `this.adb.commandFailed('adb shell monkey', output)`. | src/infrastructure/android/android-app-launcher.ts | Install copies this: src/infrastructure/android/android-app-installer.ts + adb-install-parser.ts (a string-union or small tagged result that carries the Failure reason, e.g. { kind: 'rejected', reason }), each with a .test.ts. The parser returns a classification; DomainErrors are built in the adapter. Precedent exists for an adapter mapping a parser result 'not-booted' to DEVICE_NOT_BOOTED itself (monkey exit 137), so an install-parser-owned mid-boot rule does not need an Adb change. NOT_READY_HINT is a non-exported const in adb.ts. |
| Test conventions: fixtures and Fake Command Runner | Tests read fixtures with `readFileSync(new URL('./__fixtures__/<file>', import.meta.url), 'utf8')` (node:fs in infrastructure tests only). Adapter tests build the REAL Adb over `new FakeCommandRunner()` with `{ adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 }` and assert `runner.calls` toEqual `[{ command, args, timeoutMs }]`. FakeCommandRunner API: `respondWith(command, args, Partial<CommandOutput>)`, `respondWithSequence(command, args, (Partial<CommandOutput>\|Error)[])`, `failNotFound(command, args)`, `failTimeout(command, args)` (rejects DomainError COMMAND_TIMEOUT), `calls: RecordedCall[]`; responses are keyed by JSON of [command, args] exactly and an unscripted call rejects with `Unscripted command: ...`. monkey-launch-parser.test.ts enforces 'has an expectation for every captured case' by readdirSync on __fixtures__ matching `^monkey-launch\.(.+)\.exitcode\.txt$`. | src/infrastructure/android/android-app-launcher.test.ts | The exact-args key means the test's scripted args must equal `['-s', serial, 'install', '-r', <path>]` including the absolute path the test passes. The recorded timeoutMs makes the 'install timeout, not command timeout' requirement directly assertable. Copy the every-captured-case guard for `adb-install.` so a future fixture cannot be left unmapped. No Fake Command Runner change is needed. |
| Tool definition and registration | `defineTool<Shape extends z.ZodRawShape>({ name, description, inputShape, run(input, context: ToolRunContext{signal}) => Promise<object> }): ToolDefinition` parses input with z.object(inputShape) inside run. app-tools.ts exports `interface AppToolUseCases { getAppInfo: Pick<GetAppInfo,'execute'>; launchApp: Pick<LaunchApp,'execute'>; terminateApp: Pick<TerminateApp,'execute'> }` and `appTools(useCases): ToolDefinition[]`; the three Tools share one module-level `appInputShape = { device: z.string(), appId: z.string() }` and each has a `*_DESCRIPTION` string const. server.ts is `createServer(definitions: readonly ToolDefinition[])`, loops `server.registerTool(name, { description, inputSchema: inputShape }, ...)` and wraps `definition.run` in `runTool` + `toMcpContent`; it knows no Tool names. | src/interface/mcp/app-tools.ts | app_install is one more `defineTool` entry in appTools with its own inline shape `{ device: z.string(), path: z.string() }` and an `installApp: Pick<InstallApp,'execute'>` field added to AppToolUseCases; server.ts and server.test.ts need no change. Position in the returned array decides tools/list order - the smoke evidence of horizons 4/5 says 'tools/list ends with <new tool>', so appending after app_terminate keeps the other 7 entries' order unchanged. |
| Tests that pin the Tool list | server.test.ts uses only fake definitions (first_tool, echo_tool) and has no real-Tool list, count or snapshot. The real list is pinned in tool-definitions.test.ts: 'lists the seven Tools in the order agents see them' (toEqual of 7 names ending app_info, app_launch, app_terminate), a loop asserting `['device','appId']` as required arguments for app_info/app_launch/app_terminate, an it.each of per-Tool key phrases that the description must contain, and 'hands an app Tool its device and appId'. Its `realDefinitions()` helper calls `appTools({ getAppInfo, launchApp, terminateApp })` with vi.fn stubs. | src/interface/mcp/tool-definitions.test.ts | Adding installApp to AppToolUseCases breaks this file at typecheck until the helper passes an installApp stub; the phase that registers the Tool must edit this test: 8 names, required args `['device','path']` for app_install, a key-phrases row for app_install's description (e.g. '.apk', 'absolute', the new/used error codes, 'device_boot'), and an 'app_install hands device and path' case. The test title 'seven Tools' must be renamed. |
| main.ts wiring | main.ts builds everything with literals: `new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 30_000 })`, catalog commandTimeoutMs 30_000, bootTimeoutMs 120_000, shutdownTimeoutMs 15_000, pollIntervalMs 1_000; then `new AndroidAppInspector(adb)`, `new AndroidAppLauncher(adb)`, `new AndroidAppTerminator(adb)` and `createServer([...deviceTools({...}), ...appTools({ getAppInfo: new GetAppInfo([catalog], inspector), launchApp: new LaunchApp([catalog], launcher), terminateApp: new TerminateApp([catalog], terminator) })])`. App adapters take only `adb` (no config object). main.ts has no test. | src/interface/main.ts | Wiring is three lines: an installer adapter, `installApp: new InstallApp([catalog], installer)`, and the 35_000 literal. Since app adapters currently receive only `adb`, the cleanest placements for the literal are `new Adb(runner, { adbPath, commandTimeoutMs: 30_000, installTimeoutMs: 35_000 })` or `new AndroidAppInstaller(adb, { installTimeoutMs: 35_000 })` with `adb.install(serial, path, timeoutMs)`; main.ts wiring is only verified by typecheck and the manual smoke. |
| Value object model (AppId) and its test | app-id.ts is a branded string: `declare const appIdBrand: unique symbol; export type AppId = string & { readonly [appIdBrand]: true }; export const AppId = { parse(raw: string): AppId }`, with constants PACKAGE_NAME regex, MAX_LENGTH = 255, MAX_ECHOED_LENGTH = 80; on failure it throws `DomainError('INVALID_ARGUMENT', `Invalid app id: ${JSON.stringify(raw.slice(0, 80))}`, <hint stating the rule and an example>)`. One check, one message, one hint. app-id.test.ts covers: accepted examples (it.each), rejected examples incl. shell metacharacters, exact-boundary 255 accepted / 256 rejected, 'explains the rule and gives a valid example in the hint', 'does not echo an oversized input back in full'. | src/domain/app/app-id.ts | AppPackageFile mirrors this exactly (type + const object with parse, same file naming, JSON.stringify of a truncated echo). Because src/domain cannot import node:path's ban is not in force (only fs/child_process are banned) - but AppId uses no node module at all; absoluteness should be a pure string check (starts with '/'), which also matches the macOS-only host. The test must include boundary cases for the length cap and the no-full-echo case to match the model. |
| ErrorCode list and tool-result | ErrorCode is exactly: ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, under the comment '// Each tool adds the ErrorCodes it first emits, taking names from docs/emulator_mcp.md section 25.' errors.test.ts has one 'accepts <CODE> as a code' case per code added after horizon 1 (DEVICE_NOT_BOOTED, APP_NOT_INSTALLED). tool-result.ts exports ToolFailure, ToolSuccess<T>, ToolResult<T>, ok, fail, toFailure (non-DomainError -> COMMAND_FAILED with the error message, no hint) and `runTool(behaviour)`, which is called only from server.ts. | src/domain/shared/errors.ts | If APP_INSTALL_FAILED is added it is one union member plus an errors.test.ts 'accepts APP_INSTALL_FAILED as a code' case, in the same phase as the adapter test that first emits it. Use cases must not build envelopes; success data is returned bare and `ok` is added by runTool, so the result type is e.g. `{ app: { file: string } }`. |
| Spec (sections 6 and 25) versus the planned error code | The spec is docs/emulator_mcp.md. Section 6 `app_install` gives only the commands (`adb -s emulator-5554 install -r /path/to/app.apk`; iOS `xcrun simctl install booted /path/to/MyApp.app`) and the note 'Android: use `.apk`'; it defines NO input schema and NO output shape for app_install. Section 25 lists exactly: DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, DEVICE_BUSY, APP_NOT_INSTALLED, APP_LAUNCH_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED, ELEMENT_NOT_FOUND, TEXT_INPUT_FAILED, UNSUPPORTED_ON_ANDROID, UNSUPPORTED_ON_IOS_SIMCTL, ADB_NOT_FOUND, XCRUN_NOT_FOUND, SIMULATOR_NOT_FOUND, COMMAND_TIMEOUT - no install-failure code, and neither INVALID_ARGUMENT nor COMMAND_FAILED (both already in ErrorCode). decisions.md line 66 records that APP_LAUNCH_FAILED was deliberately NOT introduced in horizon 5 (launch failures other than not-installed/not-ready stay COMMAND_FAILED, user's choice at the preview). | docs/emulator_mcp.md | APP_INSTALL_FAILED has no spec name and its claimed analogue APP_LAUNCH_FAILED is not in the codebase; however the repo already carries two non-spec codes, so precedent for a non-section-25 name exists. The plan must surface this as an explicit preview decision (new code APP_INSTALL_FAILED vs COMMAND_FAILED carrying the Failure reason), record it in decisions.md, and if the code is added also update the comment in errors.ts so it no longer claims every name comes from section 25. `{device, path}` in / `{app:{file}}` out is a free design choice - nothing in the spec constrains it. |
| GLOSSARY.md | GLOSSARY.md (title 'Device Automation') defines, in this format - bold term, one-sentence definition, `_Avoid_:` line - the terms Device, Name, Address, Running, Booted, Device lookup, Tool, Tool Result, Emulator Process, Ownership, Adb. There is NO app-related term at all: App Package File is absent, and so are App Identifier and App Install (the code has AppId but the glossary never defines it). | GLOSSARY.md | Add **App Package File** in the existing three-line format with an `_Avoid_` list (e.g. apk path, package, binary). The analysis's ubiquitous language treats App Identifier as an existing glossary term - it is not; adding it is optional scope the plan should either include in the same glossary edit or explicitly leave out. |
| tools/test-apk | `bash tools/test-apk/build.sh` writes tools/test-apk/build/test-app.apk (package com.example.testapp, MAIN/LAUNCHER activity com.example.testapp.MainActivity); `build.sh --no-launcher` writes build/test-app-no-launcher.apk (package com.example.testapp.nolauncher). It needs $ANDROID_HOME (default ~/Library/Android/sdk) build-tools 36.1.0 + platforms/android-36 and sets JAVA_HOME to the Android Studio JBR (override TEST_APK_JAVA_HOME); exits non-zero with 'missing tool: <path>'. tools/test-apk/.gitignore contains `build/`, so nothing under build/ is tracked; the root .gitignore is only node_modules and dist. Both .apk files (8611 bytes each, built Oct 2 14:35) are currently present on disk. README.md documents this. | tools/test-apk/build.sh | The smoke's absolute path is /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk and the chained calls use appId com.example.testapp. A cheap failing-install case needs no extra tooling: a nonexistent absolute .apk path (missing file) and a text file renamed to .apk (corrupt). The apk already exists, so the rebuild step can be a verification rather than a prerequisite; unit tests must never depend on build/. |
| Where smoke runs and observed envelopes are recorded | Observed envelopes are recorded as one-line entries in docs/roadmaps/emulator-mcp/discoveries.md in the form `- [landed] <date> \| horizon N \| <tool> smoke <case> \| <call args> -> isError=<bool> <json envelope> -> as expected` (e.g. lines 97-102 for app_info, 134-166 for app_launch/app_terminate, 176-178 for horizon 6); long entries are truncated with '- see horizon-0N roadmap.md', and the full text lives in docs/roadmaps/emulator-mcp/horizons/horizon-0N-*-roadmap.md. No smoke script, scripts/ directory, README or CLAUDE.md is committed (discoveries line 126): each horizon ran an ad hoc MCP SDK stdio Client against `node dist/interface/main.js` after `npm run build`, on AVD Medium_Phone_API_36.1. | docs/roadmaps/emulator-mcp/discoveries.md | The smoke phase must include `npm run build` (dist is git-ignored and may be stale), write an ad hoc stdio client outside the repo (or not commit it), boot the emulator through device_boot, and append entries in the same line format to discoveries.md. One known envelope to expect: after shutdown, a stale serial gives DEVICE_NOT_FOUND, not DEVICE_NOT_BOOTED (line 102). |
| Project memory state the close-out must edit | blockers.md's last two lines are the horizon 6 open entries: 'Where does install's first production node:fs file-exists check live ... and what does App Package File validate? Horizon 7 decision' and 'Does a large .apk or a slow first install ever approach the 30 s Adb timeout? Only the 8 KB test apk was measured; ~10 s seen cold'; the monkey exit-137 entry (horizon 5) is also open. Entries are closed in place by appending '- resolved by ... [fixture]'. next-horizon-brief.md carries the 'Agreed work not yet delivered' section pointing at docs/architecture-backlog.md, whose only remaining heading is '## Boot port and Ownership (agreed 2026-10-02)'. Working tree: blockers.md and discoveries.md are modified but uncommitted (the discoveries diff only prefixes horizon 6 lines with '[landed]'), and docs/roadmaps/.tmp/ is untracked. | docs/roadmaps/emulator-mcp/blockers.md | The close-out phase edits exactly those two blocker lines (and leaves the 137 line open), appends decisions for: no fs pre-check, error-code choice, install timeout value and rule, where the install readiness matcher lives, input/output shape; and writes a horizon 8 brief that keeps the 'Boot port and Ownership' section verbatim. Any commit made by the horizon will sweep in the pre-existing uncommitted memory edits unless staged selectively. |
| guard g1: domain purity for AppPackageFile and the install port | eslint.config.js bans, for src/domain/**/*.ts (tests included), imports of application/infrastructure/interface and of child_process, fs, fs/promises (with and without node:). `node:path` is not in the banned list. Existing domain files in src/domain/app import only ../shared/errors.js and ../device/device.js types. | eslint.config.js | app-package-file.ts, its test and app-installer.ts must validate by pure string rules with no existence check and no fs import; the value-object test cannot touch the real filesystem or the fixtures directory either. |
| guard g2: application layer for InstallApp | src/application/**/*.ts (tests included) may not import infrastructure or interface, nor fs/child_process. launch-app.test.ts complies by faking the port and catalog inline and never using FakeCommandRunner or fixtures. | src/application/launch-app.test.ts | install-app.test.ts cannot load adb-install fixtures or use FakeCommandRunner; all fixture-driven assertions listed in the success definition (arg array, timeout, parser outcomes) belong in src/infrastructure/android tests, while the use-case test covers lookup outcomes (DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED with zero port calls), path validation and error pass-through with a fake AppInstaller. |
| guard g3/g4: infrastructure and console | Infrastructure may not import from src/interface, and `no-console` allows only console.error. The existing Android adapters import domain types and `./adb.js` only; parsers import only the CommandOutput type. No non-test infrastructure file imports node:fs today except none (server.ts in interface reads package.json). | eslint.config.js | The install adapter and parser stay within these rules trivially. If the user overrules the 'no fs pre-check' assumption, the only layer where an fs existence check passes lint is src/infrastructure (the install adapter) and it would be the first production fs import there. |
| guard missing from the guards file: npm run check gate and self-enforcing tests | stage0-guards.json lists only the four eslint rules. Not listed: `npm run check` = `tsc --noEmit` (tsconfig includes only src) && `eslint .` && `vitest run` (include src/**/*.test.ts) as the single local gate; there are no git hooks, no CI config (.husky, .github and .claude do not exist) and no CLAUDE.md. Also not listed are two test-enforced rules: tool-definitions.test.ts pins the exact ordered Tool-name list, required arguments and description key phrases; monkey-launch-parser.test.ts fails when a fixture case has no expectation. dependencies are pinned exactly (@modelcontextprotocol/sdk 1.31.0, zod 4.6.5), node >= 24. | package.json | Every phase's exit check is `npm run check` run by hand (nothing runs it automatically), and the smoke additionally needs `npm run build`. The Tool-registration phase must update tool-definitions.test.ts in the same change or the gate fails; no new dependency is needed for this slice. |

## Repo guards this plan works under

| What it enforces | When it fires | Where defined | Phases touched and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, and may not import child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the App Package File value object: app-package-file.ts and its test import only ../shared/errors.js and vitest; validation is pure string rules with no fs, fs/promises, child_process or outer-layer import, and the test reads no file. / Add the Install App use case: app-installer.ts is an interface with type-only imports from src/domain/device and src/domain/app; nothing from outer layers or fs. / Add the Android App Installer adapter: errors.ts gains one string-literal union member and a comment; errors.test.ts gains one case; no import is added in src/domain. |
| Files under src/application may not import from src/infrastructure or src/interface, and may not import child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Install App use case: install-app.ts and its test import only src/domain and ./device-lookup.js; the test fakes the AppInstaller and the catalog inline and uses neither the Fake Command Runner, the fixtures directory nor node:fs. |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Add an install command to Adb: adb.ts gains only a type import from src/domain/app/app-package-file.js; nothing from src/interface. node:fs is used only in the test file, which g3 allows. / Add the adb install output parser: the parser imports only the CommandOutput type from infrastructure; the test imports node:fs and vitest; nothing from src/interface. / Add the Android App Installer adapter: the adapter imports domain types, ./adb.js and ./adb-install-parser.js only; nothing from src/interface. |
| console.* is an error everywhere except console.error (stdout carries the MCP protocol); type-checked typescript-eslint recommended rules also apply to every .ts file. | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the app_install Tool to the server: app-tools.ts and main.ts add no console.* call; the smoke client script lives outside the repository and is not linted. |

## Out of scope

- iOS app_install (`xcrun simctl install`) and any simctl module — no iOS infrastructure exists yet and the vision adds it behind the same ports later.
- app_uninstall and app_clear_data — separate Tools with their own uncaptured adb output; each needs a capture phase first (horizon 3 decision).
- Boot port and Ownership refactoring (docs/architecture-backlog.md) — due only at the next horizon that touches device lifecycle; install does not, so it is carried forward, not reopened.
- A boot-completion pre-check or App Inspector pre-check before installing — the mid-boot capture shows a fast recognisable failure, and the horizon 3/5 decisions forbid mechanisms no capture demands.
- A configured artifacts directory, path confinement or an artifact store — nothing in this slice writes a file; it belongs to the first screenshot/recording horizon.
- Reading the package name, version or launchable activity out of the .apk (aapt/apkanalyzer) — not needed to install and adds a toolchain dependency.
- Install options beyond `-r` (-d downgrade, -g grant permissions, -t test packages, split/multi-apk, .aab/.apks bundles) — unrequested and uncaptured.
- A progress, async or action-queue mode for long installs, and any unified clock work — the brief excludes it unless the slice forces it; the captured timings do not.
- Rewording app_launch's APP_NOT_INSTALLED message ('is not installed' is imprecise for an app without a launcher activity) — the hint is already correct and changing a shipped message is unrelated to install; left as a noted debt.
- Probing the remaining adb shell shapes (`input text`, `am start -d`, `pm grant`) and binary stdout through the Command Runner — they matter only to later input, open_url, permission and screenshot Tools.
- Resolving the monkey exit-137 question with new captures — stays open; this horizon only records it if the smoke happens to observe it.
- Committing the test .apk or changing tools/test-apk — horizon 6 decided rebuild-on-demand; the slice only consumes the script.
- New captures of large .apk timing or further failure scenarios as a dedicated phase — the slice is written from the committed fixtures; anything new seen in the smoke is recorded as a discovery only.
- Physical Android devices and non-emulator serials — Adb's listing is emulator-only by decision.
- The `--check` self-diagnostic, screenshot, UI, log, open_url and permission Tools — later slices of the vision.
- Cleaning up stale blockers.md entries or committing the pre-existing uncommitted memory edits — housekeeping outside this slice.
- node:fs file-exists pre-check before running adb install - fails YAGNI gate 'no mechanism before a capture shows it is needed' (horizon 3 decision): adb's own 'failed to stat ... No such file or directory' output already identifies a missing file; a directory or unreadable file stays COMMAND_FAILED until captured.
- Boot-completion (getprop) or App Inspector pre-check before installing - fails the same gate: the mid-boot capture shows a fast, recognisable failure that the install parser maps to DEVICE_NOT_BOOTED.
- Returning the App Identifier from app_install by reading the .apk (aapt/apkanalyzer) - not requested; adds a toolchain dependency and a new mechanism no capture supports.
- Install options beyond -r (-d, -g, -t, split apks, .aab/.apks) - unrequested and uncaptured.
- Path confinement or a configured artifacts directory for App Package File - nothing in this slice writes a file; belongs to the first screenshot/recording horizon.
- Progress or async mode for large .apk installs and new large-apk timing captures - no observed need (slowest capture 10.1 s against a 35 s timeout); the blocker stays open with that reason.
- Adding installTimeoutMs to AdbConfig - rejected in favour of the adapter's own config because a required AdbConfig field would force edits in adb.test.ts and four adapter test files for no behaviour gain.
- Loosening or sharing Adb's exit-20 'cmd: Can't find service' shell matcher so it also covers install - would change app_info/app_launch/app_terminate behaviour and break pinned near-miss tests; the install rule lives in the install parser instead.
- Replacing the launch adapter's literal copy of the not-ready hint with the newly exported NOT_READY_HINT - unrelated cleanup of shipped code; only the new install adapter uses the export.
- Adding App Identifier and App Install terms to GLOSSARY.md - only App Package File was asked for; the other terms are existing gaps unrelated to this slice.
- A committed smoke script or scripts/ directory - earlier horizons used an ad hoc client outside the repo; a single further use does not justify a maintained artifact.
- iOS app_install, app_uninstall, app_clear_data, Boot port and Ownership refactoring, rewording app_launch's APP_NOT_INSTALLED message, cleanup of stale blockers.md entries, resolving the monkey exit-137 question - out of scope per the analysis; Boot port and Ownership is carried forward in the next brief.

## Success criteria

- Done and correct means all of the following are observable. (1) An MCP client over stdio sees `app_install` in tools/list beside the existing 7 Tools, defined as exactly one ToolDefinition made by defineTool and registered through the App Tool module, with no ServerDeps-style wiring and the other 7 Tools' tools/list entries unchanged. (2) GLOSSARY.md defines App Package File, and a domain value object of that name (modelled on src/domain/app/app-id.ts, no fs import) rejects a non-absolute path, a path without the .apk suffix and an over-long path with INVALID_ARGUMENT and a hint, before the install command is built (Device lookup runs first, as in app_launch). (3) Unit tests that script the Fake Command Runner underneath the real Adb, fed by the committed adb-install.* fixtures, prove: the exact argument array `-s <serial> install -r <path>` with the install timeout; first install, reinstall and the no-launcher apk -> ok:true; corrupt file -> the rejected-package error carrying the device's `Failure [INSTALL_...]` reason; missing file -> the missing-file error; unknown serial and the mid-boot capture -> DEVICE_NOT_BOOTED; exit 0 without a `Success` line -> a failure, never ok:true; the progress lines (`Serving...`, `Performing Incremental Install`, `Performing Streamed Install`, `Install command complete`) are ignored; a Command Runner timeout -> COMMAND_TIMEOUT; a shut-down or offline Device -> DEVICE_NOT_BOOTED from Device lookup with no adb install call; an unknown Device -> DEVICE_NOT_FOUND. (4) Every failure is a `{ok:false,error:{code,message,hint}}` envelope; any ErrorCode added to src/domain/shared/errors.ts is first emitted by app_install and covered by a test. (5) `npm run check` (strict tsc, eslint including the layer and fs/child_process bans, vitest) passes with no emulator running. (6) A manual smoke run on the real Medium_Phone_API_36.1 emulator, through the stdio server built to dist, chains app_install (test .apk rebuilt by tools/test-apk/build.sh) -> app_info (installed:true) -> app_launch -> app_terminate, plus at least one failing install (missing or corrupt file); the observed envelopes are recorded in discoveries.md. (7) Project memory is closed out: decisions.md records the choices made for the brief's unavoidable decisions, the two horizon 6 blockers (file-exists check / App Package File rules, large-apk timeout) are resolved in place or explicitly left open with a reason, and the next brief still carries the 'Boot port and Ownership' pointer.
- Add the App Package File value object: src/domain/app/app-package-file.ts exports AppPackageFile.parse, which returns a branded path for a valid absolute .apk path and throws INVALID_ARGUMENT with a hint otherwise, proven by its passing test file (GLOSSARY.md carries the term).
- Add the Install App use case: src/application/install-app.ts exports InstallApp whose execute({ device, path }) returns { app: { file } } after Device lookup then App Package File parsing, proven by install-app.test.ts including the ordering case.
- Add an install command to Adb: Adb.install(serial, file, timeoutMs) in src/infrastructure/android/adb.ts runs `-s <serial> install -r <file>` with the given timeout and maps a not-found Device to DEVICE_NOT_BOOTED, proven by the new install cases in adb.test.ts with every earlier adb.test.ts case unedited and passing.
- Add the adb install output parser: src/infrastructure/android/adb-install-parser.ts exports parseAdbInstall, which classifies all seven committed adb-install captures as listed, proven by adb-install-parser.test.ts including the every-captured-case guard.
- Add the Android App Installer adapter: src/infrastructure/android/android-app-installer.ts exports AndroidAppInstaller, which installs through Adb with the install timeout and maps each captured outcome to success, APP_INSTALL_FAILED, INVALID_ARGUMENT, DEVICE_NOT_BOOTED or COMMAND_FAILED, proven by android-app-installer.test.ts.
- Add the app_install Tool to the server: An MCP client connected to the built server sees app_install as the eighth Tool and a real-emulator call installs the test .apk and returns { ok: true, app: { file } }, with `npm run check` passing and the smoke envelopes recorded in discoveries.md.

## Alignment preview

The user accepted the first preview (0 redirect rounds). Five concerns were raised by the pre-review:

- New error code `APP_INSTALL_FAILED` although `APP_LAUNCH_FAILED` was declined in horizon 5 — the user confirmed the new code.
- The brief's file-exists check is dropped in favour of adb's own output — the user confirmed no file-system check.
- 'Rejected before any command is built' conflicted with Device-lookup-first — success definition reworded.
- Six phases could be four — the user kept six.
- Project-memory files were edited without being listed — added to the phases' files.

## Quality gate

- Path: full. One critic pass; no verification call was needed (0 blockers raised).
- Result: 10 of 11 dimensions passed. `testable-rubrics` failed as major (score 6 against 7): the last phase's memory check named a brief section that does not exist and a 'phase commit' the execution flow never makes; one hint in the adapter phase was false; scores of 7 were undefined.
- Healed: the two affected phases were patched (brief is no longer rewritten by the executor; working-tree checks replace commit checks; hint corrected with a check that it is true; pass line of 7 defined on every dimension). Mechanical fixes: 'six scenarios' corrected to seven; one parser case's expected outcome named; `<baseRef>` wording used throughout. The healed roadmap was not re-scored, by design.
- Accepted debt (minor, not healed): (1) the out-of-scope list repeats several items between the analysis and decomposition lists; (2) the adapter phase lists a redundant direct dependency on the value-object phase; (3) the use-case phase creates one domain file and the adapter phase edits one domain file, each outside its declared layer, following the project's port and error-code rules; (4) App Install and App Identifier are used as terms but not added to GLOSSARY.md; (5) success-definition wording: the Device-lookup outcomes are proven with a fake installer rather than the Fake Command Runner, and COMMAND_FAILED / COMMAND_TIMEOUT envelopes carry no hint.
- Note for execution: the last phase's checks compare against the files as they stood when the phase started; committing this planning output before executing keeps those comparisons clean.
- Verdict: passed after one heal.

## Cost

8 agent calls against a stated budget of 8–10: analysis, discovery, decomposition, preview concerns, next-horizon brief, rubrics, critic, heal. No patch or verification call was needed; no stage overran.

## Full analysis

**Domain shape:** business — The objective adds a mobile-test-automation capability a QA engineer would name (install an app package onto a booted device, with rules for what counts as installed, rejected or not ready), and vision.md plus the binding horizon 1 and horizon 6 decisions fix the shape as business with one bounded context, Device Automation.

| Term | Meaning |
|---|---|
| App Package File | The validated absolute host path of an Android .apk the agent asks to install; a domain value object and a GLOSSARY.md term added by this horizon. |
| App Install | The act of putting an App Package File onto a Booted Device, replacing an existing install of the same app, exposed as the app_install Tool. |
| Device | An Android emulator known to the server, with a stable Name and, only while Running, an Address. |
| Booted | The Device state in which app commands work (Boot Completion reached), distinct from merely Running; app Tools require it and otherwise return DEVICE_NOT_BOOTED. |
| App Identifier | The validated package name (for example com.example.app) the other app Tools take; used in the chained smoke after install, not as install input. |
| Tool | One MCP operation defined in a single ToolDefinition made by defineTool (name, description, input shape, run) and registered through a Tool module. |
| Tool Result | The normalized envelope every Tool returns: {ok:true,...} or {ok:false,error:{code,message,hint}}. |
| Adb | The single Android infrastructure module that runs every adb command through the Command Runner as an argument array with a timeout and builds adb-level errors. |

**Assumptions**

- Horizon 7 delivers app_install end to end on Android only (the brief's default; no user answer overrules it), at production quality: unit tests on the faked Command Runner plus a manual real-emulator smoke, as in every earlier horizon.
- Input is `{ device, path }`, both z.string(): `device` follows the existing convention (Name or Address, parsed by Device lookup), `path` is parsed into an App Package File. app_install cannot take `appId` because `adb install` is given a file, so the horizon 4 `{ device, appId }` convention applies to the Tools that address an already-named app.
- Success returns the installed file path only (for example `{ app: { file } }`); the App Identifier is NOT returned because no capture prints the package name and reading it from the .apk would need a new mechanism (aapt) nobody asked for. Overrulable at the plan preview.
- App Package File validates: absolute host path, `.apk` suffix, a length cap, no NUL/control characters. Being absolute also guarantees the value can never start with `-` and be read by adb as an option. No confinement and no 'artifacts directory' setting is introduced — vision invariant (5) confines artifacts the server WRITES; an .apk is only read. Overrulable.
- Missing-file detection uses adb's own captured output (`adb: failed to stat <path>: No such file or directory`, exit 1, sub-second), not a node:fs pre-check, so horizon 7 adds no production fs import and no domain port. This follows the binding horizon 3 decision (no mechanism before a capture shows it is needed) and the horizon 5 'errors come from each command's own output, no pre-check' decision, and it departs from the brief's wording 'file-exists check'. If the user wants an explicit check, the fallback default is: in the install adapter in src/infrastructure (where eslint allows fs), never a domain port.
- Error codes: missing file -> INVALID_ARGUMENT (existing code; the agent supplied a path that does not exist) with a hint; package rejected by the device (`Failure [INSTALL_...]`) -> one new code, APP_INSTALL_FAILED, backed by the corrupt-file capture and carrying the bracketed reason; exit 0 without a `Success` line and any other unrecognised output -> COMMAND_FAILED. No other code is added.
- The parser decides success from the `Success` stdout line together with exit 0, never from the exit code alone, and ignores progress lines.
- Install gets its own timeout passed per call through a new Adb install entry point (CommandRunner already takes timeoutMs per call; Adb's private run() gains an optional override). Value 35_000 ms set in main.ts, by the horizon 3 rule (slowest capture 10.1 s x3, rounded up to a multiple of 5), which stays under the 60 s MCP client timeout.
- Readiness: the use case uses the existing find-a-Booted-Device lookup (shut-down/offline -> DEVICE_NOT_BOOTED, no command run); the mid-boot window and a Device that vanished after lookup are detected from install's own output over both streams. No boot-completion pre-check (getprop) is built, because the mid-boot capture shows a fast, recognisable failure.
- `-r` is always passed (spec section 6 and every capture); reinstall is an ordinary success, not an error and not a separate option.
- An .apk with no LAUNCHER activity installs successfully (adb-install.no-launcher.*); app_install does not inspect launchability.
- Boot port and Ownership is NOT scheduled: install touches no device lifecycle, so the backlog entry is carried forward unchanged with its before-first-iOS-Booter deadline.
- The chained install -> app_info -> app_launch -> app_terminate smoke is a step of the slice's final phase, not its own phase.
- The test .apk is rebuilt on demand with tools/test-apk/build.sh (Android Studio JBR as JAVA_HOME); the Android SDK, adb and the Medium_Phone_API_36.1 AVD are present on this machine as in horizon 6; the emulator must be booted by the smoke run itself.
- The uncommitted edits to blockers.md and discoveries.md and the untracked docs/roadmaps/.tmp/ are planning-run artefacts and are left as they are; the plan builds on their current on-disk content.
- Domain shape stays business with ONE bounded context (Device Automation) and four layers; app_install adds a value object (domain), a use case and, if needed, a capability port created by the phase that consumes it (application/domain), an adapter plus parser (infrastructure) and one Tool definition (interface).
- Confirmed by the user at the plan preview (2026-10-02): six phases; a rejected package returns the new APP_INSTALL_FAILED code; a missing file is detected from adb's own output with no file-system check.

**Risks**

- Readiness-detection placement depends on reading adb.ts: the binding horizon 5 decision says Adb raises DEVICE_NOT_BOOTED 'on shell commands only', and its service-missing matcher is strict (exit 20, EMPTY stdout, stderr exactly one line). The install mid-boot capture is exit 1, text on a stdout line among progress lines and as the tail of an `adb: failed to install <path>: ...` stderr line, so the existing matcher will not fire. Either the install adapter owns a second matcher (possible duplication of error mapping, against vision item 7) or the Adb decision is extended to the install entry point; the plan must pick one explicitly and record it rather than loosen the existing matcher and change app_info/app_launch behaviour.
- `adb: device '<serial>' not found` on install (exit 1, stderr) is today recognised by Adb only on shell commands; where that mapping is reused for install needs the same code read, or a vanished Device becomes COMMAND_FAILED instead of DEVICE_NOT_BOOTED.
- APP_INSTALL_FAILED is not a name in spec section 25, while the binding horizon 1 decision says error-code names come from that section. The assumption adds it by analogy with the spec's APP_LAUNCH_FAILED; if the user prefers strict adherence, a rejected package stays COMMAND_FAILED with the Failure reason in the message. Named here so the conflict is decided at the preview, not silently.
- The assumption to skip a node:fs file-exists check contradicts the brief's recommended-scope wording; without it, only the captured 'failed to stat ... No such file or directory' text maps to a clear error. A directory, an unreadable file or a different adb version's wording is uncaptured and would surface as COMMAND_FAILED. The captures also used relative paths, so the absolute-path wording in the stderr line is inferred, not captured.
- Only seven scenarios with one 8611-byte .apk on one emulator image (API 36.1) were captured. Uncaptured device-side rejections (INSTALL_FAILED_VERSION_DOWNGRADE, INSTALL_FAILED_INSUFFICIENT_STORAGE, INSTALL_FAILED_UPDATE_INCOMPATIBLE, NO_MATCHING_ABIS) are assumed to share the `Failure [CODE: ...]` shape; a text failure with exit 0 was never seen but cannot be excluded, hence the Success-line rule.
- Large-.apk install time is unmeasured; a real app (tens to hundreds of MB) may exceed 35 s and return COMMAND_TIMEOUT, and no value above ~55 s can work under the 60 s client timeout without a progress/async mode, which is out of scope. A timed-out install may also leave adb still streaming on the device side; what the Command Runner's kill leaves behind is unobserved.
- The corrupt-file capture shows the Failure line on stderr while success text is on stdout; a parser reading one stream only will misclassify. The fixture stderr also embeds a machine-specific absolute path (mid-boot) and device temp paths, so tests must not assert on those byte-for-byte in messages.
- The agent supplies a host file path that reaches a command line: safety rests on the argument-array Command Runner plus the App Package File value object. A path with spaces or unusual characters is safe on the host (no shell) but untested on a real install; the smoke should include one if cheap.
- Unconstrained path means the server will ask adb to read any .apk-suffixed absolute path the server user can read; this is accepted for a local developer tool but is a deliberate non-confinement the user may overrule.
- The smoke depends on local toolchain state (JBR JAVA_HOME for the .apk build, a bootable AVD, a cold boot of ~minutes); a failure there blocks the horizon's final evidence though not the automated gates.
- Returning no App Identifier means the agent must already know the package name to chain app_launch; if the user wants it returned, that adds an .apk-reading mechanism and likely a phase.
- blockers.md contains stale-but-unmarked entries (for example the horizon 2 readiness and horizon 3 install-output questions); closing out horizon 7 could wrongly treat them as open or resolve the wrong line. Only the two horizon 6 install entries and the monkey-137 entry are in play.
- The monkey exit-137 mapping still rests on one capture; the chained smoke launches right after install and could surface a 137 on a Booted Device, which would be a finding to record, not something to fix in this slice.
