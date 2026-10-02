# Horizon 5 — Adb, Device identity and lookup, app_launch and app_terminate

A horizon is one bounded slice of the project plan; this is the fifth for emulator-mcp. Terms such as Device, Name, Address, Running, Booted, Device lookup, Adb, Tool and Tool Result are defined in `GLOSSARY.md`.

## Executive summary

### 🎯 What are we trying to achieve?

Two agreed clean-ups of the existing code, then two new Tools. First, every call to the Android Debug Bridge (adb) goes through one module, Adb. Second, a Device is modelled by a stable Name plus an Address it has only while Running, and one Device lookup replaces the checks each use case repeats today. Then an agent can start an app (`app_launch`) and stop it (`app_terminate`) on a Booted Android Device. Done means the automated check `npm run check` is green with no emulator running after every phase, and each new Tool has a recorded smoke run on a real emulator.

### 🧠 Why does this change need to happen?

Today four adapters each call adb through a shared free function, re-check exit codes their own way and repeat the adb path and timeout; the two new Tools would be a fifth and sixth copy. A Device stores an `id` that means the adb serial or the AVD name depending on state, an unreadable Name is encoded by storing the serial in `name`, and every use case parses the identifier and checks the state by hand. Launch and Terminate would copy that again. Doing the two clean-ups first lets the new Tools start with one lookup call and get "the Device is not ready" detection for free.

### At a glance

- **Phases:** 5
- **Complexity:** Medium — two wide refactoring phases (about 12 and 26 files) followed by three small feature phases
- **Main risk:** the Device identity phase changes the Device shape across domain, application and the Catalog while promising unchanged Tool output; the server test stubs most use cases, so the expected JSON in the use-case tests is the real proof and must stay byte-identical
- **Quality target:** `npm run check` green with no emulator after every phase; Tool output unchanged by the two refactorings except the two listed behaviour changes
- **Testing focus:** tests replaced rather than layered; outcome rules read from the committed capture files; exact messages and hints; pasted Tool Results from real-emulator smoke runs

## Implementation plan

### Order of work

```
Phase 1 — Add Adb and move Android adapters onto it
        ↓  (the Device model hands Addresses to adapters that already run on Adb)
Phase 2 — Change Device identity and add Device lookup
        ↓  (the launcher takes a Booted Device and sends its command through Adb)
Phase 3 — Add app launch port, adapter and parser
        ↓  (the Tool needs the launcher adapter and the Booted Device lookup)
Phase 4 — Add app_launch Tool with real emulator smoke run
        ↓  (Terminate copies the launch pattern and its smoke run needs a launched app)
Phase 5 — Add app_terminate Tool from port to smoke run
```

```mermaid
graph TD
  p0["Add Adb and move Android adapters onto it (adb-module)"]
  p1["Change Device identity and add Device lookup (device-identity-lookup)"]
  p2["Add app launch port, adapter and parser (app-launch-adapter)"]
  p3["Add app_launch Tool with real emulator smoke run (app-launch-tool)"]
  p4["Add app_terminate Tool from port to smoke run (app-terminate-tool)"]
  p0 --> p1
  p0 --> p2
  p1 --> p2
  p2 --> p3
  p1 --> p3
  p3 --> p4
  p1 --> p4
  p0 --> p4
```

### Phase 1 — Add Adb and move Android adapters onto it

Technical ID: `adb-module` · Device Automation · infrastructure · medium blast radius

**Goal** — Create Adb, the single module through which this server talks to the Android Debug Bridge command line program (adb), and make the four existing Android adapters (the Catalog that lists Devices, the Booter, the Stopper and the App Inspector) call adb only through it. Adb owns three things that are copied across the adapters today: the error for a missing adb binary, the list of emulators adb currently sees, and the recognition of the two outputs that mean a Device is not ready to take a command.

**Why** — Today every adapter calls a free function `runAdb` exported from the Catalog file, re-checks exit codes its own way and repeats the adb path and timeout in its config; the two new Tools of this horizon would be a fifth and sixth copy. Putting that knowledge in one tested module first means app_launch and app_terminate get the not-ready detection for free. The phase is labelled `infrastructure` although it edits src/interface/main.ts, because that edit only constructs one Adb object and passes it to the adapters (wiring, no interface behaviour).

**Changes**

- Create src/infrastructure/android/adb.ts exporting class `Adb` with constructor `(runner: CommandRunner, config: { adbPath: string; commandTimeoutMs: number })`. The Command Runner is the project's only way to start an external program (argument array, no shell, mandatory timeout); Adb must never import child_process itself.
- Give Adb one private `run(args)` that calls `runner.run(adbPath, args, { timeoutMs: commandTimeoutMs })` and maps `CommandNotFoundError` to `DomainError('ADB_NOT_FOUND', 'adb was not found at "<adbPath>"', 'Install Android platform-tools or set the adb path.')` — text copied unchanged from today's `runAdb` (android-device-catalog.ts:90-107). Every other error (including COMMAND_TIMEOUT) passes through untouched.
- Add `listEmulators(): Promise<{ serial: DeviceId; adbState: string }[]>`: runs exactly `['devices','-l']`; if the exit code is not 0 throws the COMMAND_FAILED error built with what = 'adb devices -l'; parses stdout with `parseAdbDevices` moved into adb.ts as a private (unexported) function; keeps only rows whose serial starts with `emulator-`; returns each serial already validated as a `DeviceId` (import from src/domain/device/device-id.ts) together with adb's own state word. Translating that word into a Device state stays in the Catalog.
- Add `shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>`: runs exactly `['-s', serial, 'shell', ...args]` and returns the output, including non-zero exits, for the caller to interpret — except for two outputs, for which it always throws DEVICE_NOT_BOOTED with the hint 'call device_boot and wait for it to return': (1) stderr trimmed equals `adb: device '<serial>' not found` → message `Device <serial> is not running`; (2) exit code 20, stdout empty after trim, and stderr trimmed is exactly one line matching `cmd: Can't find service: <one word>` → message `Device <serial> has not finished booting` (the exact text the App Inspector uses today).
- State in a comment above the second matcher that it is deliberately strict (exit 20, empty stdout, single stderr line, any one-word service name). Confirmed by the user at the horizon 5 plan preview: the agreed rule says any service name, today's App Inspector only accepts the service `package`, so output with another service name (for example `activity`, which the am-force-stop.mid-boot fixture shows) now becomes DEVICE_NOT_BOOTED instead of COMMAND_FAILED.
- Add `console(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>`: runs exactly `['-s', serial, 'emu', ...args]` and returns the raw output with no readiness detection.
- Add a public builder on Adb, `commandFailed(what: string, output: CommandOutput): DomainError`, producing `COMMAND_FAILED` with message `${what} exited with code ${exitCode}: ${stderr.trim()}` and no hint (format unchanged; the Stopper test asserts 'adb emu kill exited with code 1: adb: device offline'). Adapters call it when they decide an adb command failed.
- Catalog (android-device-catalog.ts): constructor becomes `(runner, adb, config: { emulatorPath, commandTimeoutMs })`. `listRunning` uses `adb.listEmulators()` (delete its own exit check and `emulator-` filter); `resolveAvdName` uses `adb.console(serial, ['avd','name'])` and keeps 'non-zero exit or COMMAND_TIMEOUT means the name is unknown'. Keep the runner only for `emulator -list-avds`. Delete the exported `runAdb` and `commandFailed`; keep a small private builder with the same message format for the `emulator -list-avds` failure.
- Rename adb-devices-parser.ts to avd-name-parser.ts holding only `parseAvdList` and `parseAvdName` (and the private `lines` helper, duplicated into adb.ts for `parseAdbDevices`); update the Catalog import.
- Booter (android-emulator-booter.ts): config loses `runner`, `adbPath`, `commandTimeoutMs` and gains `adb`; keeps `emulatorPath`. `isBooted` calls `adb.shell(serial, ['getprop','sys.boot_completed'])` and returns false when the thrown error is a DomainError with code COMMAND_TIMEOUT or DEVICE_NOT_BOOTED (the second is new and required: the first step of the existing test 'resolves after the offline, empty, then 1 sequence from the captured fixtures' is exactly the `not found` output). `freeConsolePort` uses `adb.listEmulators()`.
- Behaviour change 1 (intended): because `freeConsolePort` now goes through `listEmulators`, a failing `adb devices -l` makes device_boot fail with COMMAND_FAILED instead of silently choosing port 5554. Add one Booter test: script `['devices','-l']` with exitCode 1, expect COMMAND_FAILED and that the Emulator Process registry's `start` was never called.
- Stopper (android-emulator-stopper.ts): config loses `runner`, `adbPath`, `commandTimeoutMs` and gains `adb`. `sendKill` uses `adb.console(serial, ['kill'])` and keeps its own rules (exit 0 ok; stderr matching /could not connect to TCP port/ ok; otherwise `adb.commandFailed('adb emu kill', output)`). `waitUntilUnlisted` uses `adb.listEmulators()` and drops its own exit check.
- App Inspector (android-app-inspector.ts): constructor takes `adb: Adb` directly (the config interface is deleted). `isInstalled` becomes: `adb.shell(serial, ['pm','path', app])`, `parsePmPath`, true / false, otherwise `adb.commandFailed('adb shell pm path', output)`. Delete `isMidBoot` and `PACKAGE_SERVICE_MISSING`. Do not touch pm-path-parser.ts or its test.
- Behaviour change 2 (intended): a Device that disappears between the lookup and `pm path` now yields DEVICE_NOT_BOOTED ('Device <serial> is not running') instead of COMMAND_FAILED. Replace the Inspector test 'throws COMMAND_FAILED carrying adb stderr for the device-not-running capture' with one asserting DEVICE_NOT_BOOTED, message and hint, loaded from pm-path.device-not-running.* fixtures.
- Create adb.test.ts (script the existing FakeCommandRunner underneath a real Adb; copy the local `fixture(file)` loader convention used by pm-path-parser.test.ts). Cases: ADB_NOT_FOUND with message and hint for listEmulators, shell and console; listing — non-zero exit is COMMAND_FAILED, non-emulator serials are dropped, header / blank lines / daemon noise are skipped, the captured adb-devices-l.booted / .booting / .no-device files parse to the expected serial and state word; shell and console return a non-zero exit unchanged; exact argument arrays and the timeout value via `runner.calls`; `not found` signature from the pm-path, monkey-launch and am-force-stop device-not-running fixtures; exit-20 signature from pm-path.mid-boot and am-force-stop.mid-boot fixtures; near-miss table — another exit code → returned raw, extra stderr text → returned raw, non-empty stdout → returned raw, another one-word service name → DEVICE_NOT_BOOTED (this last expectation is the changed one); console never raises DEVICE_NOT_BOOTED for the same outputs; monkey-launch.mid-boot (exit 137) is returned raw.
- Delete from the adapter tests the cases now covered by adb.test.ts, each only after its replacement exists: catalog 'maps a missing adb to ADB_NOT_FOUND with a hint', 'fails with COMMAND_FAILED when adb devices exits non-zero', the parser cases 'skips header, blank lines and daemon noise' and 'parses the captured adb outputs', and the 'skips non-emulator serials' half of 'lists a second AVD as shutdown while only one runs, and skips non-emulator serials' (trim the test to its 'second AVD as shutdown' half, do not delete it); booter 'maps a missing adb binary to ADB_NOT_FOUND' (both describe blocks); stopper 'maps a missing adb to ADB_NOT_FOUND'; inspector 'throws ADB_NOT_FOUND when adb is missing', 'reports the mid-boot capture (package service not up yet) as DEVICE_NOT_BOOTED without probing boot state' and the four-case 'does not report a near-miss of the mid-boot output (%s) as DEVICE_NOT_BOOTED'.
- Keep in the adapter tests: inspector success / not-installed pair, 'throws COMMAND_FAILED for an output shape no capture shows', 'lets COMMAND_TIMEOUT from the runner through unchanged'; catalog name-fallback and timeout cases, 'propagates COMMAND_TIMEOUT from adb devices', 'still returns running devices when the emulator binary is missing'; booter 'treats a per-command timeout as not yet booted' and 'resolves after the offline, empty, then 1 sequence from the captured fixtures' (this is the one kept proof that a not-ready Device reads as not yet); stopper 'treats the unknown-serial output as already gone' and 'maps a failing kill other than unknown-serial to COMMAND_FAILED'.
- Update every adapter test `setup()` to build `new Adb(runner, { adbPath: 'adb', commandTimeoutMs })` over the FakeCommandRunner and pass it in (booter test :55-65, stopper test :50-63, inspector test :24-28, catalog test :11). Do not write a fake Adb.
- main.ts: build one `const adb = new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 30_000 })` and pass it to the Catalog, Booter, Stopper and App Inspector; remove the repeated `adbPath` / `commandTimeoutMs` / `runner` entries from the Booter, Stopper and Inspector configs (the Catalog keeps `emulatorPath: 'emulator'` and `commandTimeoutMs: 30_000`).
- Do not change anything under src/domain, src/application or src/interface/mcp. Tool output and argument arrays sent to adb stay byte-identical apart from the two listed behaviour changes and the strict matcher named above.
- Verify: `npm run check` is green with no emulator running; `grep -rn "runAdb\|isMidBoot\|PACKAGE_SERVICE_MISSING" src` prints nothing; `grep -rn child_process src/infrastructure/android --include='*.ts' --exclude='*.test.ts'` prints nothing (two existing test files import the ChildProcess type for their fake process and are left alone); `git diff --stat -- src/domain src/application src/interface/mcp` is empty.

**Files / areas**

- src/infrastructure/android/adb.ts (new)
- src/infrastructure/android/adb.test.ts (new)
- src/infrastructure/android/adb-devices-parser.ts (renamed to src/infrastructure/android/avd-name-parser.ts; parseAdbDevices leaves it)
- src/infrastructure/android/android-device-catalog.ts
- src/infrastructure/android/android-device-catalog.test.ts
- src/infrastructure/android/android-emulator-booter.ts
- src/infrastructure/android/android-emulator-booter.test.ts
- src/infrastructure/android/android-emulator-stopper.ts
- src/infrastructure/android/android-emulator-stopper.test.ts
- src/infrastructure/android/android-app-inspector.ts
- src/infrastructure/android/android-app-inspector.test.ts
- src/interface/main.ts

**How to verify**

- **Adb owns the three shared policies; adapters keep only their own decisions** — `grep -rnE "runAdb|isMidBoot|PACKAGE_SERVICE_MISSING" src` prints nothing
- **The two DEVICE_NOT_BOOTED signatures match exactly what the fixtures show, and nothing looser** — adb.test.ts loads (via readFileSync on __fixtures__) pm-path.device-not-running, monkey-launch.device-not-running and am-force-stop.device-not-running and expects DEVICE_NOT_BOOTED with message 'Device emulator-5554 is not running' and hint 'call device_boot and wait for it to return'
- **Behaviour preserved except the two listed changes (and the confirmed strict matcher)** — android-emulator-booter.test.ts has a test scripting ['devices','-l'] with exitCode 1 that expects COMMAND_FAILED and asserts the Emulator Process registry's start was never called
- **Tests are replaced, not layered, with no fake Adb** — `grep -ln "ADB_NOT_FOUND" src/infrastructure/android/*.test.ts` prints only adb.test.ts, where it is asserted (message and hint) for listEmulators, shell and console
- **Exact argument arrays, mandatory timeout and single construction** — adb.test.ts asserts via runner.calls: listEmulators -> args ['devices','-l']; shell -> ['-s', serial, 'shell', ...args]; console -> ['-s', serial, 'emu', ...args]; each with timeoutMs equal to the configured commandTimeoutMs

**Done when** — The Adb module src/infrastructure/android/adb.ts with the four Android adapters running on it, proven by adb.test.ts plus the trimmed adapter tests passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: every new or edited file under src/infrastructure imports only from src/domain (DeviceId, DomainError) and src/infrastructure; main.ts imports Adb, never the reverse.
- g4: no console output is added; every promise from Adb is awaited.
- g5: Adb takes the Command Runner and an explicit timeout and never spawns a process; no new ErrorCode is added; the readiness matchers are written from the committed fixtures and tested against them.
- g6: config and constructor changes land together with their test edits so `npm run check` (which typechecks tests) is green at the end of the phase.

<details><summary>Reference — full rubric</summary>

#### Adb owns the three shared policies; adapters keep only their own decisions (`adb-sole-owner-of-adb-policy`, minimum score 8)

Layer check lint cannot see: the missing-binary error, the emulator listing (exit check plus emulator- filter) and the two not-ready signatures exist in adb.ts only, while Adb itself holds no adapter decision. 8 = every adapter is free of the copied policy and Adb does not translate adb's state word; 10 = additionally no adapter builds an adb argument prefix ('-s', 'devices', 'shell', 'emu') and parseAdbDevices is unexported.

Pass criteria:

- `grep -rnE "runAdb|isMidBoot|PACKAGE_SERVICE_MISSING" src` prints nothing
- `grep -rn "ADB_NOT_FOUND" src/infrastructure/android --include='*.ts' --exclude='*.test.ts'` lists only adb.ts
- `grep -rn "'devices'" src/infrastructure/android --include='*.ts' --exclude='*.test.ts'` lists only adb.ts, and the same grep for "'-s'" lists only adb.ts
- Reading Catalog.listRunning, Booter.freeConsolePort and Stopper.waitUntilUnlisted: none checks the exit code of the listing or filters serials by the emulator- prefix; each just consumes `adb.listEmulators()`
- adb.ts returns adb's own state word (e.g. 'device', 'offline') and contains neither the string 'booted' as a Device state mapping nor any Stopper rule (no 'could not connect to TCP port'); `grep -n "export" src/infrastructure/android/adb.ts` shows the class Adb and no parseAdbDevices export
- src/infrastructure/android/adb-devices-parser.ts no longer exists; avd-name-parser.ts exports only parseAvdList and parseAvdName

Failure examples:

- Stopper.waitUntilUnlisted keeps its old `if (output.exitCode !== 0)` branch around a raw listing call, or the Catalog keeps a now-redundant `serial.startsWith('emulator-')` filter 'to be safe'
- Adb.listEmulators maps 'device' to 'booted', pulling the Catalog's Device-state translation into Adb
- The App Inspector still inspects stderr for 'not found' or 'Can't find service' after calling adb.shell
- parseAdbDevices is exported from adb.ts so the old catalog parser tests could keep importing it

#### The two DEVICE_NOT_BOOTED signatures match exactly what the fixtures show, and nothing looser (`not-ready-matcher-strictness`, minimum score 8)

Adb.shell raises DEVICE_NOT_BOOTED for exactly two outputs and returns everything else raw; Adb.console never raises it. 8 = both signatures proven from the captured fixtures plus the four-row near-miss table with the confirmed 'another one-word service' row expecting DEVICE_NOT_BOOTED; 10 = additionally a comment above the exit-20 matcher states its strictness and the user confirmation, and a test covers a two-line stderr and a multi-word service name being returned raw.

Pass criteria:

- adb.test.ts loads (via readFileSync on __fixtures__) pm-path.device-not-running, monkey-launch.device-not-running and am-force-stop.device-not-running and expects DEVICE_NOT_BOOTED with message 'Device emulator-5554 is not running' and hint 'call device_boot and wait for it to return'
- adb.test.ts loads pm-path.mid-boot and am-force-stop.mid-boot and expects DEVICE_NOT_BOOTED with message 'Device emulator-5554 has not finished booting' and the same hint
- adb.test.ts has a near-miss table: another exit code -> output returned raw; extra stderr text -> raw; non-empty stdout -> raw; another one-word service name -> DEVICE_NOT_BOOTED
- adb.test.ts asserts monkey-launch.mid-boot (exit 137) is returned raw by shell, and that console returns the same not-found and exit-20 outputs raw without throwing
- The exit-20 matcher in adb.ts is anchored to the whole trimmed stderr (single line) and requires exit code 20 and empty trimmed stdout; a comment above it says it is deliberately strict and that any one-word service name counts

Failure examples:

- Matcher written as `stderr.includes("Can't find service")` or an unanchored regex: passes every fixture test but turns exit-20 output with extra stderr lines into DEVICE_NOT_BOOTED
- Service name still hard-coded to 'package' (copied from the Inspector), so am-force-stop.mid-boot would come back raw; or the near-miss row for 'activity' still expects COMMAND_FAILED
- The 'not found' signature compares against a hard-coded emulator-5554 or matches any serial rather than the serial passed in
- Readiness detection placed in the private run(), so console() also throws DEVICE_NOT_BOOTED and the Stopper's or Catalog's own handling of that output changes
- Signatures typed into the test as string literals instead of loaded from the captured files

#### Behaviour preserved except the two listed changes (and the confirmed strict matcher) (`exactly-two-behaviour-changes`, minimum score 8)

Every observable result of the four adapters is as before except: device_boot fails with COMMAND_FAILED when `adb devices -l` fails, and app_info returns DEVICE_NOT_BOOTED when the Device disappears mid-call. 8 = both changes each have exactly one new or replaced test and all kept tests pass with unchanged expectations; 10 = additionally the Booter's 'not yet' catch is limited to COMMAND_TIMEOUT and DEVICE_NOT_BOOTED and a test shows another error (e.g. COMMAND_FAILED or a plain Error) still escapes waitUntilBooted.

Pass criteria:

- android-emulator-booter.test.ts has a test scripting ['devices','-l'] with exitCode 1 that expects COMMAND_FAILED and asserts the Emulator Process registry's start was never called
- android-app-inspector.test.ts has no test titled 'throws COMMAND_FAILED carrying adb stderr for the device-not-running capture'; in its place a test loads pm-path.device-not-running.* and expects DEVICE_NOT_BOOTED, message 'Device emulator-5554 is not running', hint 'call device_boot and wait for it to return'
- Booter.isBooted returns false only when the caught error is a DomainError with code COMMAND_TIMEOUT or DEVICE_NOT_BOOTED (read the catch); the test 'resolves after the offline, empty, then 1 sequence from the captured fixtures' is present with unchanged expectations
- The Stopper test still asserts the exact message 'adb emu kill exited with code 1: adb: device offline'; the Catalog still treats a non-zero exit or COMMAND_TIMEOUT of `emu avd name` as unknown name
- The phase's `git diff --stat -- src/domain src/application src/interface/mcp` is empty and `git diff -- src/infrastructure/android/pm-path-parser.ts src/infrastructure/android/pm-path-parser.test.ts` is empty
- Argument arrays asserted through runner.calls in the kept adapter tests are textually unchanged in the phase diff

Failure examples:

- isBooted catches every DomainError (or every error) as 'not yet', so a missing adb binary now makes device_boot poll until the boot timeout instead of failing with ADB_NOT_FOUND
- Adb.commandFailed adds a hint or changes the message format, silently altering every COMMAND_FAILED Tool Result
- The new Booter test asserts COMMAND_FAILED but not that no emulator was started
- The Catalog's `emulator -list-avds` failure message changes because its private builder was rewritten rather than copied

#### Tests are replaced, not layered, with no fake Adb (`adb-tests-replace-adapter-tests`, minimum score 8)

Each policy now owned by Adb is asserted in adb.test.ts and nowhere else, every deleted adapter case has a named replacement, and adapter tests run a real Adb over FakeCommandRunner. 8 = all listed deletions done with replacements present and all listed kept tests still present; 10 = additionally the PR/commit description or a comment maps each deleted title to its adb.test.ts replacement.

Pass criteria:

- `grep -ln "ADB_NOT_FOUND" src/infrastructure/android/*.test.ts` prints only adb.test.ts, where it is asserted (message and hint) for listEmulators, shell and console
- `grep -ln "Can't find service" src/infrastructure/android/*.test.ts` prints only adb.test.ts
- android-device-catalog.test.ts no longer contains 'fails with COMMAND_FAILED when adb devices exits non-zero', 'skips header, blank lines and daemon noise' or 'parses the captured adb outputs'; adb.test.ts covers each through listEmulators (non-zero exit, header/blank/daemon noise, the adb-devices-l.booted/.booting/.no-device files, non-emulator serials dropped)
- The catalog test about a second AVD listed as shutdown still exists (trimmed, not deleted) and no longer scripts a non-emulator serial
- Still present by title: inspector 'throws COMMAND_FAILED for an output shape no capture shows' and 'lets COMMAND_TIMEOUT from the runner through unchanged'; catalog 'propagates COMMAND_TIMEOUT from adb devices' and 'still returns running devices when the emulator binary is missing'; booter 'treats a per-command timeout as not yet booted'; stopper 'treats the unknown-serial output as already gone' and 'maps a failing kill other than unknown-serial to COMMAND_FAILED'
- `grep -rnE "as unknown as Adb|implements Adb|extends Adb|FakeAdb" src` prints nothing; each of the four adapter test files contains `new Adb(runner`

Failure examples:

- Inspector test keeps the four-case near-miss table alongside the new one in adb.test.ts, so the same policy is pinned twice with different expectations for the 'activity' row
- The combined catalog test 'lists a second AVD as shutdown ..., and skips non-emulator serials' is deleted whole, losing the shutdown-AVD half with no replacement
- Only one of the two Booter 'maps a missing adb binary to ADB_NOT_FOUND' cases is removed
- A small object literal `{ shell: async () => ... } as unknown as Adb` is used in one adapter test to avoid scripting the runner

#### Exact argument arrays, mandatory timeout and single construction (`adb-command-contract-and-wiring`, minimum score 7)

Adb sends exactly the three documented argument shapes through the Command Runner with the configured timeout, and the process has one Adb instance. 8 = arrays and timeout value asserted via runner.calls for all three methods and main.ts builds one Adb; 10 = additionally a test shows COMMAND_TIMEOUT passes through each method untouched and listEmulators' return type carries DeviceId-typed serials that the Catalog passes to console without re-parsing.

Pass criteria:

- adb.test.ts asserts via runner.calls: listEmulators -> args ['devices','-l']; shell -> ['-s', serial, 'shell', ...args]; console -> ['-s', serial, 'emu', ...args]; each with timeoutMs equal to the configured commandTimeoutMs
- adb.test.ts asserts shell and console return a non-zero-exit output unchanged (no throw)
- `grep -c "new Adb(" src/interface/main.ts` prints 1 and `grep -c "adbPath" src/interface/main.ts` prints 1
- `grep -rn child_process src/infrastructure/android --include='*.ts' --exclude='*.test.ts'` prints nothing (two existing test files import the ChildProcess type for their fake process and are left alone)
- The Booter, Stopper and Inspector config/constructor types no longer contain runner, adbPath or commandTimeoutMs; the Catalog constructor is (runner, adb, { emulatorPath, commandTimeoutMs })
- listEmulators' declared return type uses DeviceId for serial

Failure examples:

- Argument arrays asserted but the timeout value never is, so a hard-coded or missing timeout would pass
- ADB_NOT_FOUND mapped inside listEmulators and shell separately, with console forgotten because it was added last
- main.ts still passes adbPath: 'adb' to the Stopper config next to the new adb field
- listEmulators returns serial as plain string and the Catalog calls DeviceId.parse on it again

Healer hint: Most likely an adapter test still asserts a policy Adb now owns (ADB_NOT_FOUND or the mid-boot near-miss table) or the exit-20 matcher is unanchored; delete the duplicated adapter cases and anchor the regex to the whole single-line trimmed stderr.

</details>

### Phase 2 — Change Device identity and add Device lookup

Technical ID: `device-identity-lookup` · Device Automation · infrastructure · medium blast radius

**Goal** — Give a Device (an emulator an agent can act on) two separate identifiers instead of one overloaded `id`: a Name that stays the same across boot and shutdown, and an Address (the handle commands are sent to) that exists only while the Device is Running (listed by the platform). Add Device lookup, one application function that turns the text an agent sent into the one Device it meant and can additionally require that Device to be Booted (ready for app commands). Move Boot Device, Shutdown Device and Get App Info onto it. What every Tool returns to the agent must not change by a single byte.

**Why** — Today `id` holds the adb serial or the AVD name depending on state, an unreadable Name is encoded by storing the serial in `name` and comparing the two fields, and each use case parses the identifier and checks the state by hand; the two Tools added next would copy that a fourth and fifth time. This phase is labelled `infrastructure` because the outermost production code it edits is the Catalog and three adapter signatures; it spans domain, application and infrastructure because the repository gate typechecks tests, so a Device shape change cannot be left half-applied between phases. The user asked for this to be one phase. The substance of the phase is domain and application work; `infrastructure` only names the outermost production code it edits (the Catalog and three adapters). It is one medium phase at the user's direction, although it is the widest change in the project.

**Changes**

- Rewrite src/domain/device/device.ts. Replace the record `{ id, platform, name, state, type }` with two shapes sharing `platform` and `type`: a Running Device `{ name: DeviceId | undefined; address: DeviceId; state: 'booted' | 'offline' }` and a shut-down Device `{ name: DeviceId; state: 'shutdown' }` (no `address` property, no `id` property anywhere). `Device` is the union. Export the narrowed types `RunningDevice`, `BootedDevice` (Running with state 'booted') and `NamedRunningDevice` (Running with a known Name). The existing validated identifier type `DeviceId` serves both Name and Address.
- In the same file export the Device's own rules as pure functions: `isRunning(device)` (has an Address), `canTakeAppCommands(device)` (type guard for BootedDevice), `isNameKnown(device)` (type guard; false only for a Running Device whose Name could not be read yet), `bootedAt(device, address): BootedDevice` (same platform, type and Name, the given Address, state 'booted') and `shutDown(device: NamedRunningDevice)` (same platform, type and Name, no Address, state 'shutdown'). No imports from outside src/domain.
- Extend src/domain/device/device.test.ts (keep the existing `DeviceId.parse` cases) with domain tests: a shut-down Device is not Running and cannot take app commands; an offline Device is Running but cannot take app commands; a booted Device can; a Running Device without a Name reports its Name as unknown; `bootedAt` on a shut-down Device and on an offline Device yields a Booted Device at the given Address keeping the Name; `bootedAt` on a Device with unknown Name keeps the Name unknown; `shutDown` drops the Address and keeps the Name.
- Ports (interfaces in src/domain that adapters implement): device-stopper.ts becomes `shutDown(device: NamedRunningDevice): Promise<void>`; app-inspector.ts becomes `isInstalled(device: BootedDevice, app: AppId): Promise<boolean>`; device-booter.ts keeps both calls and only renames the field `serial` to `address` in `waitUntilBooted(device: { name: DeviceId; address: DeviceId }, options)`. The word 'serial' must no longer appear under src/domain or src/application.
- Create src/application/device-lookup.ts with `lookUpDevice(catalogs, rawDevice: string): Promise<Device>` and `lookUpBootedDevice(catalogs, rawDevice: string): Promise<BootedDevice>`. Both parse the raw text with `DeviceId.parse` (an invalid identifier keeps today's INVALID_ARGUMENT, message `Invalid device id: <json>` and its hint), scan the catalogs in order and return the first Device whose Name or Address equals the identifier (a Device with unknown Name can therefore only match by Address); none → `DEVICE_NOT_FOUND`, message `No device named or addressed <id>`, hint 'Call device_list to see available devices.' (unchanged text). `lookUpBootedDevice` additionally asks `canTakeAppCommands`; if false it throws `DEVICE_NOT_BOOTED` with message `Device <Name, or Address when the Name is unknown> is not running` and hint 'call device_boot first' — exactly today's text from get-app-info.ts:22, for both shut-down and offline Devices. Delete src/application/find-device.ts.
- device-dto.ts: `toDeviceDto` becomes the single place that derives the two output fields: `id` = the Address when the Device is Running, otherwise the Name; `name` = the Name, or the Address when the Name is unknown. `platform`, `state`, `type` are copied. The `DeviceDto` type is unchanged.
- boot-device.ts: `lookUpDevice(this.catalogs, input.device)`; if the Device is not Running call `booter.startEmulator(name)` to get the Address, otherwise use its Address; call `booter.waitUntilBooted({ name, address }, { signal })`; return `toDeviceDto(bootedAt(found, address))`. When the Name is unknown pass the Address in the `name` argument, with a comment pointing at the 'Boot port and Ownership' entry in docs/architecture-backlog.md. Confirmed by the user at the horizon 5 plan preview: the port keeps renames only; `name` is not made optional.
- shutdown-device.ts: `lookUpDevice`; if not Running return `toDeviceDto(found)`; if `!isNameKnown(found)` throw `COMMAND_FAILED` with message `The name of <Address> could not be read yet` and hint 'Retry once the device has finished booting, or call device_status first.' (unchanged text; the field comparison `found.name === String(found.id)` is deleted); otherwise `stopper.shutDown(found)` and return `toDeviceDto(shutDown(found))`. No hand-built result and no `id` rewrite remain.
- get-app-info.ts: `const device = await lookUpBootedDevice(this.catalogs, input.device)`, then `AppId.parse(input.appId)`, then `inspector.isInstalled(device, appId)`. The order stays: device identifier, lookup, Booted, app identifier. The inline state check is deleted. get-device-status.ts: replace its own `DeviceId.parse` + `findDevice` with `lookUpDevice`.
- Catalog (android-device-catalog.ts): a Running emulator becomes `{ platform, type, name: <AVD name validated with DeviceId.parse, or undefined when it cannot be read>, address: <serial from Adb>, state }`; a shut-down AVD becomes `{ platform, type, name, state: 'shutdown' }`. The set of running Names used to avoid listing an AVD twice must skip absent Names. Update the class comment (it describes the old `id`). Rewrite the two tests 'falls back to the serial as name when the AVD name cannot be read' and 'falls back to the serial when the name lookup times out' to assert an absent Name with the Address present; update the other expectations to the new shape. An AVD name that fails `DeviceId.parse` is not given special handling: let INVALID_ARGUMENT propagate (the Android tools only allow letters, digits, '.', '_' and '-' in AVD names, which the rule accepts).
- Adapters: the Stopper reads `device.name` and `device.address`, the App Inspector reads `device.address`, the Booter reads `device.address` where it read `device.serial`; inside these files the local variable may keep the word serial. Update their tests' call sites only; no behaviour change.
- Create src/application/device-lookup.test.ts with hand-rolled DeviceCatalog stubs (application tests may not import infrastructure): invalid identifier (3 cases) → INVALID_ARGUMENT with the hint and no catalog call; unknown → DEVICE_NOT_FOUND with the device_list hint; found by Name; found by Address; found in the second catalog; a Device with unknown Name is found by Address and not by any Name; `lookUpBootedDevice` on a shut-down and on an offline Device → DEVICE_NOT_BOOTED with the exact message and hint; on an offline Device with unknown Name the message prints the Address; on a Booted Device it returns the Device.
- Remove from the use-case tests the cases the lookup test now covers, keeping in each file one case proving a lookup failure comes back as a failed Tool Result (`{ ok: false, error: { code, message, hint } }`): boot-device.test 'rejects %j as INVALID_ARGUMENT without touching any collaborator' and 'finds the device by name and by serial, across catalogs' (keep 'returns DEVICE_NOT_FOUND with a device_list hint for an unknown device'); get-device-status.test 'rejects %j as INVALID_ARGUMENT without calling the catalog' and 'finds a running device by adb serial' (keep its DEVICE_NOT_FOUND case); shutdown-device.test 'rejects an invalid identifier before touching the catalog' (keep 'returns DEVICE_NOT_FOUND for an unknown device' and 'stops a booted device found by adb serial', renamed to say Address); get-app-info.test 'rejects an invalid device identifier' and 'refuses a %s device with DEVICE_NOT_BOOTED and never asks the inspector' reduced to one case that checks the inspector is not called (keep 'returns DEVICE_NOT_FOUND for an unknown device' and 'reports DEVICE_NOT_BOOTED first when the app identifier is also invalid').
- Rewrite the local `device(state)` factory in all five application test files (boot, shutdown, status, app-info, list-devices) for the new shape. Every EXPECTED value in these files stays byte-identical — in particular shutdown-device.test `shutDownDto = { id: NAME, platform: 'android', name: NAME, state: 'shutdown', type: 'emulator' }`, boot-device.test `{ id: SERIAL, name: NAME, state: 'booted' }`, get-device-status.test 'passes the %s state through unchanged' and list-devices.test 'merges catalogs in catalog order as plain JSON'. These expectations are the real proof that Tool output did not change.
- Add the two missing pins: in shutdown-device.test, 'refuses a %s device whose name could not be read, with a retry hint and no stop' must assert the exact message `The name of emulator-5554 could not be read yet` and the exact hint; in list-devices.test add a Running Device with unknown Name and assert it is returned with the Address as both `id` and `name`. In boot-device.test add: a Running Device with unknown Name is waited for with the Address passed as both `name` and `address`.
- src/interface/mcp/server.test.ts: change only the hand-built Device at line 83 to the new shape (`{ platform: 'android', type: 'emulator', name: DeviceId.parse('Pixel_9'), address: DeviceId.parse('emulator-5554'), state: 'booted' }`). The agreement said this file stays untouched, but that literal no longer typechecks once `id` is not stored; the user confirmed at the horizon 5 plan preview that this single input literal is the only permitted change in the file. No expected JSON, no other line and nothing in server.ts may change. Do not add a hidden `id` field to Device to avoid the edit.
- No real-emulator run is required to close this phase; the end-to-end proof that Tool output is unchanged on a real Device is carried by the app_launch smoke run, which also calls device_list, device_boot, device_status, app_info and device_shutdown.
- Verify: `npm run check` green with no emulator running; `git diff -- src/interface/mcp/server.test.ts` shows only the one input literal; `git diff --stat -- src/interface/mcp/server.ts src/interface/main.ts` is empty; `grep -rni serial src/domain src/application --include='*.ts' --exclude='*.test.ts'` prints nothing (test files may keep a SERIAL constant and Tool wording); `test ! -e src/application/find-device.ts`.

**Files / areas**

- src/domain/device/device.ts
- src/domain/device/device.test.ts
- src/domain/device/device-booter.ts
- src/domain/device/device-stopper.ts
- src/domain/app/app-inspector.ts
- src/application/device-lookup.ts (new, replaces src/application/find-device.ts which is deleted)
- src/application/device-lookup.test.ts (new)
- src/application/device-dto.ts
- src/application/boot-device.ts
- src/application/boot-device.test.ts
- src/application/shutdown-device.ts
- src/application/shutdown-device.test.ts
- src/application/get-app-info.ts
- src/application/get-app-info.test.ts
- src/application/get-device-status.ts
- src/application/get-device-status.test.ts
- src/application/list-devices.test.ts
- src/infrastructure/android/android-device-catalog.ts
- src/infrastructure/android/android-device-catalog.test.ts
- src/infrastructure/android/android-emulator-booter.ts
- src/infrastructure/android/android-emulator-booter.test.ts
- src/infrastructure/android/android-emulator-stopper.ts
- src/infrastructure/android/android-emulator-stopper.test.ts
- src/infrastructure/android/android-app-inspector.ts
- src/infrastructure/android/android-app-inspector.test.ts
- src/interface/mcp/server.test.ts (one input literal at line 83 only)

**How to verify**

- **Tool output unchanged: expected values untouched, one-literal server test diff** — The phase's `git diff -- src/interface/mcp/server.test.ts` shows exactly one hunk, replacing the hand-built Device literal (id/name) with `{ platform, type, name: DeviceId.parse('Pixel_9'), address: DeviceId.parse('emulator-5554'), state: 'booted' }`; no expected JSON line changes
- **State rules on the Device, id derivation in the DTO builder, no adb vocabulary inward** — `grep -rni serial src/domain src/application --include='*.ts' --exclude='*.test.ts'` prints nothing
- **Device lookup matches, orders and words its failures exactly as shipped** — src/application/device-lookup.test.ts exists, uses hand-rolled DeviceCatalog stubs, and has cases: three invalid identifiers -> INVALID_ARGUMENT with message `Invalid device id: <json>` and its hint and no catalog call; unknown -> DEVICE_NOT_FOUND, message `No device named or addressed <id>`, hint 'Call device_list to see available devices.'
- **Unknown-Name behaviour kept end to end, Booter port renames only** — The phase's `git diff -- src/domain/device/device-booter.ts` shows only `serial` renamed to `address`; `name` is still a required DeviceId and both calls (startEmulator, waitUntilBooted) remain
- **Lookup cases moved, one failed-Tool-Result proof kept per use case** — Absent by title: boot-device.test 'rejects %j as INVALID_ARGUMENT without touching any collaborator' and 'finds the device by name and by serial, across catalogs'; get-device-status.test 'rejects %j as INVALID_ARGUMENT without calling the catalog' and 'finds a running device by adb serial'; shutdown-device.test 'rejects an invalid identifier before touching the catalog'; get-app-info.test 'rejects an invalid device identifier'

**Done when** — The Device model with Name and optional Address plus the Device lookup module src/application/device-lookup.ts used by Boot Device, Shutdown Device, Get Device Status and Get App Info, proven by unchanged expected output in the use-case tests and a one-literal diff in src/interface/mcp/server.test.ts. Every check under *How to verify* passes its bar.

**Depends on** — Add Adb and move Android adapters onto it

**Guards**

- g1: device.ts, its test and the three port files import only from src/domain; the derivation of the returned `id` lives in src/application/device-dto.ts, not on the Device; domain tests read no fixtures (no fs).
- g2: device-lookup.ts and all application tests import only from src/domain and src/application; tests use hand-rolled DeviceCatalog, booter, stopper and inspector stubs, never FakeCommandRunner or Adb.
- g3: the Catalog and the three adapters keep importing only src/domain and src/infrastructure.
- g5: no new ErrorCode; no new external command; no parser change.
- g6: the Device shape, port signatures, adapters, use cases and every test literal change in this one phase so that `npm run check` is green at its end.
- g4: no console output is added; every lookup and port call is awaited.

<details><summary>Reference — full rubric</summary>

#### Tool output unchanged: expected values untouched, one-literal server test diff (`tool-output-byte-identical`, minimum score 8)

What every Tool returns is byte-identical to before; proof is that only test inputs changed, never expectations. 8 = every named expectation is textually unchanged and server.test.ts differs only in the one input Device literal; 10 = additionally a test pins the DTO key set/order (e.g. Object.keys or JSON.stringify of toDeviceDto output) so a leaked 'address' key or reordered keys cannot pass.

Pass criteria:

- The phase's `git diff -- src/interface/mcp/server.test.ts` shows exactly one hunk, replacing the hand-built Device literal (id/name) with `{ platform, type, name: DeviceId.parse('Pixel_9'), address: DeviceId.parse('emulator-5554'), state: 'booted' }`; no expected JSON line changes
- The phase's `git diff --stat -- src/interface/mcp/server.ts src/interface/main.ts` is empty
- In the phase diff of src/application/*.test.ts, no removed or added line touches these expectations: shutdown-device.test `shutDownDto = { id: NAME, platform: 'android', name: NAME, state: 'shutdown', type: 'emulator' }`; boot-device.test `{ id: SERIAL, name: NAME, state: 'booted' }`; get-device-status.test 'passes the %s state through unchanged'; list-devices.test 'merges catalogs in catalog order as plain JSON'
- toDeviceDto in src/application/device-dto.ts returns an object built field by field with exactly the keys id, platform, name, state, type (no object spread of the Device) and the DeviceDto type is unchanged in the diff
- `grep -n "id:" src/domain/device/device.ts` prints nothing (no stored or hidden id on Device)

Failure examples:

- toDeviceDto implemented as `{ ...device, id, name }`, so the serialized Tool Result gains an `address` key and a different key order; toEqual-based tests still pass
- An expected value 'tidied' while rewriting the factory (e.g. shutDownDto rebuilt from the new device() helper instead of staying a literal), so the test no longer proves anything
- Device given an optional `id?` field so line 83 of server.test.ts need not change
- A second line of server.test.ts edited (an import, a helper) beyond the one literal

#### State rules on the Device, id derivation in the DTO builder, no adb vocabulary inward (`device-rules-live-on-device`, minimum score 8)

Layer check lint cannot see: use cases ask the Device (isRunning, canTakeAppCommands, isNameKnown, bootedAt, shutDown) instead of comparing fields, the agent-facing id is derived only in device-dto.ts, and domain/application speak Name and Address, not serial. 8 = no state comparison or hand-built result remains in any use case and the serial grep is empty; 10 = additionally the shut-down shape has no address property at all (not `address?: undefined`) so the type system forbids reading an Address off it, with the narrowed types used in the three port signatures.

Pass criteria:

- `grep -rni serial src/domain src/application --include='*.ts' --exclude='*.test.ts'` prints nothing
- `grep -rnE "\.state (===|!==)" src/application --include='*.ts' --exclude='*.test.ts'` prints nothing
- boot-device.ts returns `toDeviceDto(bootedAt(found, address))` and shutdown-device.ts returns `toDeviceDto(shutDown(found))`; neither contains an object spread of the found Device nor the comparison `found.name === String(found.id)`
- The expression choosing Address-else-Name for the output `id` appears only in src/application/device-dto.ts; src/domain/device/device.ts has no function returning an output id or DTO
- device.ts exports RunningDevice, BootedDevice, NamedRunningDevice, isRunning, canTakeAppCommands, isNameKnown, bootedAt, shutDown; ports read `shutDown(device: NamedRunningDevice)`, `isInstalled(device: BootedDevice, app: AppId)`
- get-app-info.ts and get-device-status.ts contain no DeviceId.parse call and get-app-info.ts no state check; `test ! -e src/application/find-device.ts` succeeds

Failure examples:

- boot-device.ts keeps `found.state === 'shutdown' ? startEmulator(...) : ...` because it typechecks under the new union
- A `displayId(device)` helper is added to device.ts and called from the DTO builder, moving the output-id derivation into the domain
- The port parameter is renamed to address but a JSDoc line in src/domain still says 'adb serial'
- Shutdown still builds `{ ...found, state: 'shutdown' }` by hand and only deletes the id rewrite

#### Device lookup matches, orders and words its failures exactly as shipped (`device-lookup-semantics`, minimum score 8)

lookUpDevice and lookUpBootedDevice reproduce today's observable behaviour for every identifier case. 8 = all listed cases exist in device-lookup.test.ts with exact message and hint assertions; 10 = additionally a case proves an offline Device with unknown Name prints its Address (never the text 'undefined') and that an invalid identifier makes zero catalog calls for both functions.

Pass criteria:

- src/application/device-lookup.test.ts exists, uses hand-rolled DeviceCatalog stubs, and has cases: three invalid identifiers -> INVALID_ARGUMENT with message `Invalid device id: <json>` and its hint and no catalog call; unknown -> DEVICE_NOT_FOUND, message `No device named or addressed <id>`, hint 'Call device_list to see available devices.'
- Cases: found by Name; found by Address; found in the second catalog; a Device with unknown Name is found by Address and not by any Name
- lookUpBootedDevice on a shut-down Device and on an offline Device -> DEVICE_NOT_BOOTED with message `Device <Name> is not running` and hint exactly 'call device_boot first'; on an offline Device with unknown Name the message contains the Address; on a Booted Device it returns the Device
- get-app-info.test.ts still contains 'reports DEVICE_NOT_BOOTED first when the app identifier is also invalid' and it passes

Failure examples:

- lookUpBootedDevice reuses Adb's hint 'call device_boot and wait for it to return' or the message 'has not finished booting' for the offline case, changing app_info output
- The not-booted message interpolates device.name directly, printing 'Device undefined is not running' for a nameless offline Device
- Message and hint asserted only with toMatchObject({ code }) so wording drift is not caught
- Lookup collects all catalogs with Promise.all and matches after, changing which catalog errors surface versus the in-order scan

#### Unknown-Name behaviour kept end to end, Booter port renames only (`unknown-name-kept-exactly`, minimum score 8)

A Running Device whose Name cannot be read behaves for the agent exactly as before, now expressed as an absent Name rather than the serial stored in name. 8 = the Catalog returns an absent Name, the three new pins exist, and the Booter port diff is a pure rename; 10 = additionally the Address-as-name call in boot-device.ts carries the comment pointing at the 'Boot port and Ownership' backlog entry and a Catalog test shows a nameless Running Device does not suppress or duplicate any shut-down AVD row.

Pass criteria:

- The phase's `git diff -- src/domain/device/device-booter.ts` shows only `serial` renamed to `address`; `name` is still a required DeviceId and both calls (startEmulator, waitUntilBooted) remain
- android-device-catalog.ts no longer contains a `?? row.serial` style fallback for name; the two former 'falls back to the serial ...' catalog tests now assert name undefined with address present
- shutdown-device.test.ts 'refuses a %s device whose name could not be read, with a retry hint and no stop' asserts the exact message 'The name of emulator-5554 could not be read yet' and the exact hint 'Retry once the device has finished booting, or call device_status first.'
- list-devices.test.ts has a Running Device with unknown Name returned with the Address as both `id` and `name`
- boot-device.test.ts has a case where a Running Device with unknown Name is waited for with the Address passed as both `name` and `address`
- In the Catalog, the set of running Names used to avoid listing an AVD twice is built skipping absent Names (no `undefined` member)

Failure examples:

- The Catalog still stores the serial in name when the AVD name is unreadable; all DTO expectations pass because output is identical, but the sentinel the phase exists to remove survives and isNameKnown is always true
- waitUntilBooted's `name` made optional to model the unknown Name, a signature change beyond the agreed rename
- The Running shape declares `name?: DeviceId`, letting a Catalog omit it silently instead of `name: DeviceId | undefined`
- Shutdown's unknown-Name test still asserts only the code and a truthy hint

#### Lookup cases moved, one failed-Tool-Result proof kept per use case (`lookup-tests-replace-use-case-tests`, minimum score 7)

Lookup policy is asserted in device-lookup.test.ts only; each use-case test keeps exactly the cases that prove a lookup failure becomes a failed Tool Result or that the use case decides something itself. 8 = all listed removals done and listed kept cases present; 10 = additionally device.test.ts holds every listed domain case (including bootedAt keeping an unknown Name unknown) and no use-case test title still says 'serial' where it means Address.

Pass criteria:

- Absent by title: boot-device.test 'rejects %j as INVALID_ARGUMENT without touching any collaborator' and 'finds the device by name and by serial, across catalogs'; get-device-status.test 'rejects %j as INVALID_ARGUMENT without calling the catalog' and 'finds a running device by adb serial'; shutdown-device.test 'rejects an invalid identifier before touching the catalog'; get-app-info.test 'rejects an invalid device identifier'
- Present: a DEVICE_NOT_FOUND case in each of boot-device.test, get-device-status.test, shutdown-device.test and get-app-info.test asserting the `{ ok: false, error: { code, message, hint } }` shape
- get-app-info.test has a single (not parameterised over two states) DEVICE_NOT_BOOTED case that asserts the inspector was not called
- shutdown-device.test keeps the 'stops a booted device found by ...' case, retitled to say Address
- device.test.ts keeps the DeviceId.parse cases and adds: shut-down is not Running and cannot take app commands; offline is Running but cannot; booted can; nameless Running reports Name unknown; bootedAt from shut-down and from offline keeps the Name; bootedAt keeps an unknown Name unknown; shutDown drops the Address and keeps the Name

Failure examples:

- The three-case INVALID_ARGUMENT table is left in boot-device.test 'for safety', so the identifier rule is pinned in two files
- get-app-info.test keeps the two-state '%s device' table with exact message and hint, duplicating device-lookup.test
- A DEVICE_NOT_FOUND case is removed from get-device-status.test along with the others, leaving no proof that the use case wraps lookup errors
- Domain tests cover the type guards but omit bootedAt on a nameless Device

Healer hint: Most likely an expected value or a second line of server.test.ts changed, or a use case still compares `.state` by hand; revert expectations to byte-identical, change only the input factories, and route every state question through the device.ts functions.

</details>

### Phase 3 — Add app launch port, adapter and parser

Technical ID: `app-launch-adapter` · Device Automation · infrastructure · small blast radius

**Goal** — Add everything below the use case that is needed to start an app on a Booted Android Device: the port (the interface the application layer will call), a parser that classifies the output of the Android `monkey` command used to launch an app, and the adapter that runs that command through Adb and turns each outcome into success or a coded error. No Tool is exposed to agents yet.

**Why** — Launching is the first new use of Adb and of the Booted Device type, and its output has four captured shapes that must be read from the committed fixture files rather than from memory. Doing the inner half first keeps the review focused on the output rules and on the one new error code, before any server wiring. Earlier horizons of this project split a Tool the same way.

**Changes**

- Create the port src/domain/app/app-launcher.ts: `export interface AppLauncher { launch(device: BootedDevice, app: AppId): Promise<void> }`. One interface per file, like app-inspector.ts.
- Add `'APP_NOT_INSTALLED'` to the `ErrorCode` union in src/domain/shared/errors.ts and one case to errors.test.ts ('accepts APP_NOT_INSTALLED as a code'). It is added here because this adapter is the first code that emits it. Do not add APP_LAUNCH_FAILED (confirmed by the user at the horizon 5 plan preview: no committed capture shows a launch failure distinct from the cases below, so other failures stay COMMAND_FAILED).
- Create src/infrastructure/android/monkey-launch-parser.ts exporting `parseMonkeyLaunch(output: CommandOutput): 'launched' | 'not-installed' | 'not-booted' | 'error'`, written from the monkey-launch.* fixtures: 'launched' = exit 0 and a stdout line equal to `Events injected: 1`; 'not-installed' = exit 252 and a stdout line equal to `** No activities found to run, monkey aborted.`; 'not-booted' = exit 137 and no stdout line starting with `Events injected`; anything else 'error'. Never treat non-empty stderr as failure: the success capture has eight stderr lines.
- Create monkey-launch-parser.test.ts modelled on pm-path-parser.test.ts: a local `fixture(file)` loader and `monkeyLaunch(kase)` returning `{ exitCode, stdout, stderr }` from the three files of a case; expectations success → 'launched', not-installed → 'not-installed', mid-boot → 'not-booted', device-not-running → 'error' (the pure parser does not know that output; Adb handles it); plus the completeness guard that every `monkey-launch.<case>.exitcode.txt` under __fixtures__ has an expectation; plus hand-written cases: exit 0 without the `Events injected` line → 'error', exit 252 without the abort line → 'error', exit 137 with an `Events injected: 1` line → 'error'.
- Create src/infrastructure/android/android-app-launcher.ts: `class AndroidAppLauncher implements AppLauncher` with constructor `(adb: Adb)`. `launch` calls `adb.shell(device.address, ['monkey', '-p', app, '-c', 'android.intent.category.LAUNCHER', '1'])` so the full command is exactly `adb -s <serial> shell monkey -p <app> -c android.intent.category.LAUNCHER 1`; no escaping (the app identifier is already a validated AppId). Map the parser result: 'launched' → return; 'not-installed' → `DomainError('APP_NOT_INSTALLED', 'App <app> is not installed on <serial>', 'The app is not installed or has no launcher activity; check with app_info.')`; 'not-booted' → `DomainError('DEVICE_NOT_BOOTED', 'Device <serial> has not finished booting', 'call device_boot and wait for it to return')`; 'error' → `adb.commandFailed('adb shell monkey', output)`.
- Record in a comment that two of these mappings were confirmed by the user at the horizon 5 plan preview: (1) APP_NOT_INSTALLED comes from monkey's own output, with no prior installed check through the App Inspector — an installed app without a launcher activity probably looks the same, hence the hint wording; (2) exit 137 (the process was killed) is read as 'still booting' on the strength of the single monkey-launch.mid-boot capture.
- Create android-app-launcher.test.ts scripting the FakeCommandRunner under a real `new Adb(runner, { adbPath: 'adb', commandTimeoutMs })`; pass a Booted Device literal at Address emulator-5554. Cases, each loading the captured fixture: success resolves and `runner.calls` shows the exact argument array and timeout; not-installed → APP_NOT_INSTALLED with exact message and hint; mid-boot → DEVICE_NOT_BOOTED 'has not finished booting' with the hint; device-not-running → DEVICE_NOT_BOOTED 'Device emulator-5554 is not running' (raised by Adb before the parser runs); an output shape no capture shows (for example exit 1 with other stderr) → COMMAND_FAILED whose message starts 'adb shell monkey exited with code 1'; COMMAND_TIMEOUT from the runner passes through unchanged.
- Do not edit src/application, src/interface or main.ts in this phase; the adapter is not wired yet.
- Verify: `npm run check` green with no emulator running; `grep -rn child_process src/infrastructure/android --include='*.ts' --exclude='*.test.ts'` prints nothing (two existing test files import the ChildProcess type for their fake process and are left alone); `git diff --stat -- src/application src/interface` is empty.

**Files / areas**

- src/domain/app/app-launcher.ts (new)
- src/domain/shared/errors.ts
- src/domain/shared/errors.test.ts
- src/infrastructure/android/monkey-launch-parser.ts (new)
- src/infrastructure/android/monkey-launch-parser.test.ts (new)
- src/infrastructure/android/android-app-launcher.ts (new)
- src/infrastructure/android/android-app-launcher.test.ts (new)

**How to verify**

- **Launch parser derived from and tested against all four captured cases** — src/infrastructure/android/monkey-launch-parser.test.ts reads the fixture files with readFileSync from __fixtures__ (a local `fixture(file)` and `monkeyLaunch(kase)` loader); no captured output is retyped as a string literal for the four cases
- **Each launch outcome maps to the exact agreed result** — android-app-launcher.test.ts builds `new Adb(runner, { adbPath: 'adb', commandTimeoutMs })` over FakeCommandRunner and passes a Booted Device literal at Address emulator-5554
- **APP_NOT_INSTALLED added here and only here; no APP_LAUNCH_FAILED** — The phase's `git diff -- src/domain/shared/errors.ts` adds only `'APP_NOT_INSTALLED'` to the ErrorCode union
- **Port speaks domain, parser is pure, adapter holds no parsing, nothing wired** — src/domain/app/app-launcher.ts contains exactly one interface, `AppLauncher { launch(device: BootedDevice, app: AppId): Promise<void> }`, and `grep -niE "monkey|adb|serial|shell" src/domain/app/app-launcher.ts` prints nothing

**Done when** — The Android app launcher adapter src/infrastructure/android/android-app-launcher.ts implementing the new AppLauncher port, proven by parser and adapter tests that load all four monkey-launch fixture cases. Every check under *How to verify* passes its bar.

**Depends on** — Add Adb and move Android adapters onto it, Change Device identity and add Device lookup

**Guards**

- g1: app-launcher.ts imports only the Device and AppId types from src/domain; errors.ts stays dependency-free.
- g3: the parser and adapter import only src/domain and src/infrastructure.
- g5: the adb call goes through Adb and therefore the Command Runner; the parser is written from and tested against the committed fixtures; APP_NOT_INSTALLED is added by its first emitter.
- g4: no console output; the adapter awaits adb.shell.
- g6: the port and adapter are not yet used by outer layers but typecheck and lint clean; `npm run check` is green at phase end.

<details><summary>Reference — full rubric</summary>

#### Launch parser derived from and tested against all four captured cases (`monkey-parser-from-captures`, minimum score 8)

parseMonkeyLaunch classifies by exit code plus an exact stdout line, as the committed monkey-launch.* files show, and its tests read those files. 8 = four fixture-loaded expectations, the completeness guard and the three hand-written contradictions; 10 = additionally a case shows a near-identical line (e.g. exit 0 with `Events injected: 0`, or the marker as a substring of a longer line) is 'error', proving whole-line equality rather than substring matching.

Pass criteria:

- src/infrastructure/android/monkey-launch-parser.test.ts reads the fixture files with readFileSync from __fixtures__ (a local `fixture(file)` and `monkeyLaunch(kase)` loader); no captured output is retyped as a string literal for the four cases
- Expectations: success -> 'launched', not-installed -> 'not-installed', mid-boot -> 'not-booted', device-not-running -> 'error'
- A completeness test enumerates every `monkey-launch.<case>.exitcode.txt` under __fixtures__ and fails if a case has no expectation
- Hand-written cases: exit 0 without an `Events injected` line -> 'error'; exit 252 without the abort line -> 'error'; exit 137 with an `Events injected: 1` line -> 'error'
- parseMonkeyLaunch never reads `output.stderr` to decide failure (the success capture has eight stderr lines) and compares whole stdout lines to `Events injected: 1` and `** No activities found to run, monkey aborted.`

Failure examples:

- Parser uses `stdout.includes('Events injected')`, so exit 0 with `Events injected: 0` is reported as launched; every fixture test passes
- 'launched' decided by exit code 0 alone, or 'not-installed' by exit 252 alone, with the line check skipped as obvious
- Any non-empty stderr treated as failure, which contradicts the success capture, masked because the test for success was written with an empty stderr literal instead of the file
- The completeness guard is copied from pm-path-parser.test.ts but still globs `pm-path.` files

#### Each launch outcome maps to the exact agreed result (`launcher-outcome-mapping`, minimum score 8)

AndroidAppLauncher sends one exact command through Adb and turns each of the five outcomes into the agreed success or coded error with exact text. 8 = all six adapter cases exist with exact message and hint assertions over a real Adb; 10 = additionally the comment recording the two user-confirmed mappings (APP_NOT_INSTALLED from monkey's own output with no prior installed check; exit 137 read as still booting on one capture) is present and the argument-array test also asserts the timeout value.

Pass criteria:

- android-app-launcher.test.ts builds `new Adb(runner, { adbPath: 'adb', commandTimeoutMs })` over FakeCommandRunner and passes a Booted Device literal at Address emulator-5554
- Success (fixture-loaded) resolves and runner.calls shows args exactly ['-s','emulator-5554','shell','monkey','-p',<app>,'-c','android.intent.category.LAUNCHER','1'] with the configured timeoutMs
- not-installed fixture -> APP_NOT_INSTALLED, message 'App com.example.notinstalled is not installed on emulator-5554', hint 'The app is not installed or has no launcher activity; check with app_info.'
- mid-boot fixture -> DEVICE_NOT_BOOTED, message 'Device emulator-5554 has not finished booting', hint 'call device_boot and wait for it to return'
- device-not-running fixture -> DEVICE_NOT_BOOTED 'Device emulator-5554 is not running'; an uncaptured shape (e.g. exit 1 with other stderr) -> COMMAND_FAILED whose message starts 'adb shell monkey exited with code 1'; COMMAND_TIMEOUT from the runner is rethrown unchanged

Failure examples:

- Message built from device.name ('... is not installed on Pixel_9') instead of the Address
- Mid-boot hint copied from the lookup ('call device_boot first') rather than Adb's wording, so two hints exist for the same still-booting condition
- The adapter escapes or quotes the app id, or passes the monkey command as one shell string, changing the argument array
- The 'error' branch throws a hand-built DomainError instead of adb.commandFailed('adb shell monkey', output), so the message format drifts
- A launch is preceded by an installed check through the App Inspector, which the user explicitly declined

#### APP_NOT_INSTALLED added here and only here; no APP_LAUNCH_FAILED (`error-code-added-by-first-emitter`, minimum score 8)

The ErrorCode union grows by exactly one member, emitted only by the launch adapter. 8 = union has the seven expected members, one errors.test case, single emitter; 10 = additionally no description, comment or test anywhere yet promises the code to agents (nothing under src/application or src/interface mentions it in this phase).

Pass criteria:

- The phase's `git diff -- src/domain/shared/errors.ts` adds only `'APP_NOT_INSTALLED'` to the ErrorCode union
- src/domain/shared/errors.test.ts has a case titled 'accepts APP_NOT_INSTALLED as a code'
- `grep -rn "APP_LAUNCH_FAILED" src` prints nothing
- `grep -rln "APP_NOT_INSTALLED" src --include='*.ts' --exclude='*.test.ts'` prints only src/domain/shared/errors.ts and src/infrastructure/android/android-app-launcher.ts

Failure examples:

- APP_LAUNCH_FAILED added 'for completeness' and used for the 'error' branch instead of COMMAND_FAILED
- APP_NOT_INSTALLED also thrown from the App Inspector or mentioned in server.ts descriptions ahead of the Tool phase
- errors.test.ts left untouched because the union change 'is only a type'

#### Port speaks domain, parser is pure, adapter holds no parsing, nothing wired (`launch-seam-placement`, minimum score 7)

Layer check lint cannot see: the port names only a Booted Device and an app, the parser is a pure classifier, the adapter does no string matching of its own, and no outer layer changed. 8 = all four hold; 10 = additionally the port file has no Android tool vocabulary even in comments and the adapter does not re-detect either not-ready signature Adb already owns.

Pass criteria:

- src/domain/app/app-launcher.ts contains exactly one interface, `AppLauncher { launch(device: BootedDevice, app: AppId): Promise<void> }`, and `grep -niE "monkey|adb|serial|shell" src/domain/app/app-launcher.ts` prints nothing
- monkey-launch-parser.ts exports only parseMonkeyLaunch, takes a CommandOutput, returns one of 'launched' | 'not-installed' | 'not-booted' | 'error', imports neither Adb nor DomainError and never throws
- `grep -nE "Events injected|No activities found|not found|Can't find service" src/infrastructure/android/android-app-launcher.ts` prints nothing
- AndroidAppLauncher's constructor takes only `adb: Adb`; `grep -n "CommandRunner" src/infrastructure/android/android-app-launcher.ts` and `grep -rn child_process src/infrastructure/android --include='*.ts' --exclude='*.test.ts'` print nothing
- The phase's `git diff --stat -- src/application src/interface` is empty

Failure examples:

- Port declared as `launch(address: DeviceId, app: AppId)`, so the Booted requirement is no longer enforced by type and the use case must re-check state
- Parser throws DomainError for 'not-installed' itself, mixing classification with error wording and making it untestable as a pure function
- Adapter checks `output.exitCode === 137` inline next to the parser call, so the exit-137 rule lives in two files
- main.ts wired early 'to try it out', breaking the phase boundary

Healer hint: Most likely the parser matches by substring or exit code alone, or a test retypes a capture instead of loading it; compare whole stdout lines, load every monkey-launch.* file through the local fixture loader and add the three contradiction cases.

</details>

### Phase 4 — Add app_launch Tool with real emulator smoke run

Technical ID: `app-launch-tool` · Device Automation · interface · small blast radius

**Goal** — Expose launching an app to agents as the Tool `app_launch` (a Tool is one operation the server offers over the MCP protocol): add the use case, register the Tool in the server, wire the launcher adapter in main.ts, and prove it on a real emulator.

**Why** — This completes the launch feature end to end and is the first use case that starts with the Booted Device lookup instead of its own state check. It is written in today's shape (a use-case class registered through the `ServerDeps` object) because the agreed redesign of Tool registration is scheduled for a later horizon and will convert all Tools together.

**Changes**

- Create src/application/launch-app.ts modelled on get-app-info.ts: `class LaunchApp` with constructor `(catalogs: readonly DeviceCatalog[], launcher: AppLauncher)` and `execute(input: { device: string; appId: string }): Promise<ToolResult<{ app: { id: string } }>>`. Body inside one try/catch that returns `toFailure(thrown)`: `lookUpBootedDevice(this.catalogs, input.device)`, then `AppId.parse(input.appId)`, then `launcher.launch(device, appId)`, then `ok({ app: { id: appId } })`. No state check of its own. The success shape `{ ok: true, app: { id } }` mirrors app_info's `app` object (the specification gives no output shape; shown to the user at the horizon 5 plan preview without objection).
- Create launch-app.test.ts with hand-rolled catalog and launcher stubs: launches on a Booted Device found by Name and by Address and returns `{ ok: true, app: { id } }`, passing the Booted Device and the parsed app identifier to the port; a shut-down Device → failed Tool Result DEVICE_NOT_BOOTED 'call device_boot first' and the launcher is never called; DEVICE_NOT_BOOTED is reported first when the app identifier is also invalid; invalid app identifier on a Booted Device → INVALID_ARGUMENT and no launch; the launcher rejecting with `DomainError('APP_NOT_INSTALLED', ...)` comes back with code, message and hint; an unexpected Error becomes COMMAND_FAILED.
- server.ts: add `APP_LAUNCH_DESCRIPTION` in the existing wording style — `device` is the AVD name or adb serial; `appId` is the Android package name (e.g. com.example.app); opens the app's launcher activity; returns `{ app: { id } }`; an app that is not installed or has no launcher activity is the error APP_NOT_INSTALLED — check with app_info; the device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, then retry. Add `readonly launchApp: LaunchApp` to `ServerDeps` and register `'app_launch'` after `'app_info'` with `inputSchema: { device: z.string(), appId: z.string() }` and handler `async (args) => toMcpContent(await deps.launchApp.execute(args))`.
- server.test.ts: append `'app_launch'` to the ordered tool-name array asserted in 'is listed by tools/list with the id rule in its description'; add an `appLaunch` entry to the `connect` helper's second parameter and a `launchApp` stub to its `ServerDeps` literal (same `as unknown as` cast pattern as `getAppInfo`); add one describe block modelled on the app_info block: schema keys exactly ['device','appId'] and `required` equal to ['device','appId'], description contains 'APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED' and 'device_boot'; success result text; failed Tool Result with `isError: true`; an unexpected throw; the four SDK validation cases (missing / non-string argument). Existing expectations in the file stay unchanged.
- main.ts: `const launcher = new AndroidAppLauncher(adb)` and `launchApp: new LaunchApp([catalog], launcher)` in the `createServer` call.
- Manual smoke run on the real emulator (AVD Medium_Phone_API_36.1), through an MCP stdio client against the built server — not by calling the use case from a script: `npm run build`; start `node dist/interface/main.js`; tools/list ends with app_launch; device_list (the AVD is listed shut down with `id` = its Name); device_boot (`id` = emulator-5554, `name` = the AVD name); device_status and app_info com.android.settings by Name and by Address (same output as recorded for horizon 4 — this is the real-Device proof that the Device identity phase left Tool output unchanged); then app_launch with (a) com.android.settings by Name and by Address, (b) com.example.notinstalled, (c) the invalid identifier `a;b`, (d) after device_shutdown (`id` back to the AVD name), the AVD name. Expected: (a) `{"ok":true,"app":{"id":"com.android.settings"}}` and the Settings app visibly in front; (b) APP_NOT_INSTALLED with the hint; (c) INVALID_ARGUMENT; (d) DEVICE_NOT_BOOTED 'call device_boot first'. The stdio client is a throwaway script using the MCP SDK Client, written outside the repository as in horizons 3 and 4; it is not committed.
- Append one line per smoke case to docs/roadmaps/emulator-mcp/discoveries.md in the format used for app_info: `- [landed] <date> | horizon 5 | app_launch smoke <case> | <input> → <pasted Tool Result> → as expected` (or the deviation, if any). These pasted lines are this phase's evidence; the phase is not done without them.
- Verify: `npm run check` green with no emulator running; `git diff --stat -- src/domain src/infrastructure` is empty; discoveries.md contains the app_launch smoke lines.

**Files / areas**

- src/application/launch-app.ts (new)
- src/application/launch-app.test.ts (new)
- src/interface/mcp/server.ts
- src/interface/mcp/server.test.ts
- src/interface/main.ts
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**

- **LaunchApp is a thin orchestration in the agreed check order** — src/application/launch-app.ts: class LaunchApp, constructor (catalogs, launcher: AppLauncher), execute({ device, appId }) with one try/catch returning toFailure(thrown); statements in order lookUpBootedDevice, AppId.parse, launcher.launch, ok({ app: { id: appId } })
- **app_launch registered in today's ServerDeps shape with its agent-facing contract pinned** — server.test.ts 'is listed by tools/list with the id rule in its description' asserts the ordered array ['device_list','device_boot','device_status','device_shutdown','app_info','app_launch']
- **Real-emulator smoke run through an MCP client, observed Tool Results pasted** — `grep -n "horizon 5 | app_launch smoke" docs/roadmaps/emulator-mcp/discoveries.md` prints at least five lines in the form `- [landed] <date> | horizon 5 | app_launch smoke <case> | <input> → <pasted Tool Result> → as expected`
- **Composition root wires, inner layers untouched** — The phase's `git diff --stat -- src/domain src/infrastructure` is empty

**Done when** — The Tool app_launch listed by tools/list and taking `{ device, appId }`, proven by server and use-case tests under `npm run check` and by the observed Tool Results of the real-emulator smoke run recorded in docs/roadmaps/emulator-mcp/discoveries.md. Every check under *How to verify* passes its bar.

**Depends on** — Add app launch port, adapter and parser, Change Device identity and add Device lookup

**Guards**

- g2: launch-app.ts and its test import only src/domain and src/application; the test uses hand-rolled stubs and simulates adapter errors by rejecting with a DomainError.
- g4: the handler awaits the use case; no console output is added.
- g5: the slice ends with the manual smoke run on a real emulator, recorded in discoveries.md; no ErrorCode is added in this phase.
- g6: ServerDeps, the server test helper and main.ts change together so typecheck stays green.

<details><summary>Reference — full rubric</summary>

#### LaunchApp is a thin orchestration in the agreed check order (`launch-use-case-thin-and-ordered`, minimum score 8)

Layer check lint cannot see: LaunchApp contains only lookup, app id parse, port call and result building in that order, with no state logic or Android knowledge. 8 = order and thinness hold and the six listed test cases exist; 10 = additionally the test asserts the port received the Booted Device object returned by lookup and the parsed AppId (not the raw strings), for both Name and Address inputs.

Pass criteria:

- src/application/launch-app.ts: class LaunchApp, constructor (catalogs, launcher: AppLauncher), execute({ device, appId }) with one try/catch returning toFailure(thrown); statements in order lookUpBootedDevice, AppId.parse, launcher.launch, ok({ app: { id: appId } })
- `grep -niE "state|serial|monkey|adb|DeviceId.parse" src/application/launch-app.ts` prints nothing
- launch-app.test.ts (hand-rolled catalog and launcher stubs) has: launch on a Booted Device by Name and by Address returning `{ ok: true, app: { id } }`; shut-down Device -> DEVICE_NOT_BOOTED with hint 'call device_boot first' and launcher never called
- Also: DEVICE_NOT_BOOTED reported first when the app identifier is also invalid; invalid app identifier on a Booted Device -> INVALID_ARGUMENT and no launch; launcher rejecting with DomainError('APP_NOT_INSTALLED', ...) returns its code, message and hint; an unexpected Error becomes COMMAND_FAILED

Failure examples:

- AppId.parse placed before the lookup (inputs validated 'up front'), so a shut-down Device plus a bad app id reports INVALID_ARGUMENT, the opposite order from app_info
- A defensive `if (device.state !== 'booted')` re-check added after lookUpBootedDevice
- Success returns `{ app: { id: input.appId } }` plus extra fields such as the device, diverging from app_info's `app` object shape
- A shared base class or helper extracted for launch and app_info ahead of the agreed later redesign

#### app_launch registered in today's ServerDeps shape with its agent-facing contract pinned (`app-launch-registration-contract`, minimum score 8)

The Tool is listed last, takes exactly { device, appId }, and its description tells an agent how to recover from both errors; existing server expectations are untouched. 8 = ordered name array, schema, description phrases, success, failure with isError, unexpected throw and four SDK validation cases all asserted; 10 = additionally the description test pins the 'no launcher activity' and 'app_info' recovery wording and the phase diff of server.test.ts contains no modified pre-existing expectation line other than the name array.

Pass criteria:

- server.test.ts 'is listed by tools/list with the id rule in its description' asserts the ordered array ['device_list','device_boot','device_status','device_shutdown','app_info','app_launch']
- A describe block for app_launch asserts schema property keys exactly ['device','appId'] and `required` equal to ['device','appId'], and that the description contains 'APP_NOT_INSTALLED', 'DEVICE_NOT_BOOTED' and 'device_boot'
- The block asserts the success result text `{"ok":true,"app":{"id":...}}`, a failed Tool Result with `isError: true`, an unexpected throw, and four SDK validation cases (missing device, missing appId, non-string device, non-string appId)
- server.ts: ServerDeps has `readonly launchApp: LaunchApp`; 'app_launch' is registered immediately after 'app_info' with inputSchema `{ device: z.string(), appId: z.string() }` and handler `async (args) => toMcpContent(await deps.launchApp.execute(args))`
- In the phase diff of server.test.ts, removed lines are limited to the tool-name array and the connect helper's signature/ServerDeps literal

Failure examples:

- Description says the app 'must be installed' but never names APP_NOT_INSTALLED or the app_info check, so an agent cannot self-correct
- Only two of the four SDK validation cases copied from the app_info block
- The connect helper's new appLaunch parameter is made required, forcing edits to every existing call site and their expectations
- Handler builds its own error JSON instead of going through toMcpContent, so isError is missing on failure

#### Real-emulator smoke run through an MCP client, observed Tool Results pasted (`app-launch-smoke-evidence`, minimum score 8)

discoveries.md carries the observed, pasted Tool Result for every listed smoke case, obtained through an MCP stdio client against the built server. 8 = one line per case (a by Name, a by Address, b, c, d) with literal pasted JSON plus the regression calls; 10 = additionally any deviation from the expected result is written out with its consequence, and the lines record the id switching (AVD name when shut down, emulator-5554 when booted, back to the AVD name after shutdown).

Pass criteria:

- `grep -n "horizon 5 | app_launch smoke" docs/roadmaps/emulator-mcp/discoveries.md` prints at least five lines in the form `- [landed] <date> | horizon 5 | app_launch smoke <case> | <input> → <pasted Tool Result> → as expected`
- Lines exist for: com.android.settings by Name and by Address with `{"ok":true,"app":{"id":"com.android.settings"}}`; com.example.notinstalled with code APP_NOT_INSTALLED and its hint; identifier `a;b` with INVALID_ARGUMENT; after device_shutdown by AVD name with DEVICE_NOT_BOOTED and hint 'call device_boot first'
- The lines (or adjacent horizon 5 lines) record device_list, device_boot, device_status and app_info com.android.settings by Name and by Address with their pasted results, matching the horizon 4 app_info lines already in the file
- Each pasted result is literal JSON as returned by the server (contains `"ok":`), not a paraphrase such as 'ok' or 'error as expected'
- The record states the run went through an MCP stdio client against `node dist/interface/main.js` on AVD Medium_Phone_API_36.1 and that Settings was visibly in front after case (a)

Failure examples:

- Smoke done by calling LaunchApp.execute from a script, which bypasses the server registration and schema
- Results summarised ('→ APP_NOT_INSTALLED as expected') without the pasted Tool Result
- Only the by-Name launch recorded; the by-Address launch and the regression calls proving the identity phase left output unchanged are skipped
- Case (d) run against the Address emulator-5554 after shutdown, which yields DEVICE_NOT_FOUND and is recorded as 'as expected'

#### Composition root wires, inner layers untouched (`launch-composition-only`, minimum score 7)

This phase adds a use case, a registration and wiring only; the adapter, port and error codes from the previous phase are used as they are and main.ts holds no logic. 8 = inner-layer diff empty and the launcher shares the single Adb; 10 = additionally main.ts gains exactly two lines of substance (launcher construction, launchApp entry) with no new literals for paths or timeouts.

Pass criteria:

- The phase's `git diff --stat -- src/domain src/infrastructure` is empty
- `grep -c "new Adb(" src/interface/main.ts` prints 1; main.ts contains `new AndroidAppLauncher(adb)` and `launchApp: new LaunchApp([catalog], launcher)`
- `grep -rn "APP_LAUNCH_FAILED" src` prints nothing and the ErrorCode union is unchanged by this phase
- No new `adbPath` or timeout literal appears in the phase diff of main.ts

Failure examples:

- A second Adb is constructed for the launcher with its own timeout
- The smoke run surfaces an awkward hint and the adapter text is patched in this phase without updating the adapter test's fixture-grounded expectation
- LaunchApp is given the launcher's catalog list separately from the one the other use cases share, so lookups can disagree

Healer hint: Most likely the smoke lines are missing, paraphrased or lack the by-Address and regression calls; rerun through the MCP stdio client against the built server and paste each raw Tool Result into discoveries.md in the app_info line format.

</details>

### Phase 5 — Add app_terminate Tool from port to smoke run

Technical ID: `app-terminate-tool` · Device Automation · interface · medium blast radius

**Goal** — Let an agent stop an app on a Booted Android Device through the Tool `app_terminate`: add the port, the adapter that runs `am force-stop` through Adb, the use case, the server registration and main.ts wiring, and prove it on a real emulator.

**Why** — Terminate is the smallest slice of the horizon: its two failure captures are exactly the two not-ready outputs Adb already recognises, and its success output is empty, so no separate parser file is needed and the whole slice is reviewable as one phase. It follows app_launch because both edit the same server files and the smoke run needs a launched app to stop.

**Changes**

- Create the port src/domain/app/app-terminator.ts: `export interface AppTerminator { terminate(device: BootedDevice, app: AppId): Promise<void> }`.
- Create src/infrastructure/android/android-app-terminator.ts: `class AndroidAppTerminator implements AppTerminator` with constructor `(adb: Adb)`. `terminate` calls `adb.shell(device.address, ['am', 'force-stop', app])` (full command `adb -s <serial> shell am force-stop <app>`). Success is exit 0 (both captures are silent, but output on a zero exit is not treated as failure); any non-zero exit that Adb did not already turn into DEVICE_NOT_BOOTED throws `adb.commandFailed('adb shell am force-stop', output)`. Keep this check inside the adapter file; do not create a parser file.
- Do not add any ErrorCode and do not check whether the app is installed: the captures am-force-stop.success.* and am-force-stop.not-installed.* are byte-identical (exit 0, no output), so terminating an app that is not installed succeeds, like device_shutdown on a Device that is already shut down. The user confirmed this at the horizon 5 plan preview.
- Create android-app-terminator.test.ts scripting the FakeCommandRunner under a real Adb, loading the four am-force-stop fixture cases with a local `fixture` / `forceStop(kase)` loader: success resolves and `runner.calls` shows the exact argument array and timeout; not-installed resolves; mid-boot (exit 20, `cmd: Can't find service: activity`) → DEVICE_NOT_BOOTED 'Device emulator-5554 has not finished booting' with hint 'call device_boot and wait for it to return'; device-not-running → DEVICE_NOT_BOOTED 'Device emulator-5554 is not running'; exit 1 with other stderr → COMMAND_FAILED whose message starts 'adb shell am force-stop exited with code 1'; exit 0 with unexpected stdout still resolves; COMMAND_TIMEOUT passes through unchanged.
- Create src/application/terminate-app.ts: `class TerminateApp` with constructor `(catalogs, terminator: AppTerminator)` and `execute(input: { device: string; appId: string }): Promise<ToolResult<{ app: { id: string } }>>`: `lookUpBootedDevice`, `AppId.parse`, `terminator.terminate(device, appId)`, `ok({ app: { id: appId } })`, one try/catch returning `toFailure(thrown)`. Same shape as LaunchApp; do not extract a shared base for the two.
- Create terminate-app.test.ts with hand-rolled stubs: terminates on a Booted Device and returns `{ ok: true, app: { id } }`; a shut-down Device → failed Tool Result DEVICE_NOT_BOOTED and the terminator is never called; DEVICE_NOT_BOOTED first when the app identifier is also invalid; invalid app identifier → INVALID_ARGUMENT and no call; a DomainError from the port keeps its code and hint; an unexpected Error becomes COMMAND_FAILED.
- server.ts: add `APP_TERMINATE_DESCRIPTION` — force-stops an app on a booted Android device; `device` is the AVD name or adb serial; `appId` is the Android package name (e.g. com.example.app); returns `{ app: { id } }`; succeeds without doing anything if the app is not running or not installed; the device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, then retry. Add `readonly terminateApp: TerminateApp` to `ServerDeps` and register `'app_terminate'` after `'app_launch'` with `inputSchema: { device: z.string(), appId: z.string() }`.
- server.test.ts: append `'app_terminate'` to the ordered tool-name array; add an `appTerminate` entry to the `connect` helper and a `terminateApp` stub to its `ServerDeps` literal; add one describe block modelled on the app_launch block (schema keys and `required`, description contains 'not installed', 'DEVICE_NOT_BOOTED' and 'device_boot', success, failed Tool Result, unexpected throw, four SDK validation cases).
- main.ts: `const terminator = new AndroidAppTerminator(adb)` and `terminateApp: new TerminateApp([catalog], terminator)`.
- Manual smoke run on the real emulator (AVD Medium_Phone_API_36.1) through an MCP stdio client against `node dist/interface/main.js` after `npm run build`: device_boot; app_launch com.android.settings; by hand `adb -s emulator-5554 shell pidof com.android.settings` prints a process id; app_terminate com.android.settings → `{"ok":true,"app":{"id":"com.android.settings"}}`; the same `pidof` now prints nothing (the Tool Result alone cannot show the app stopped, so this independent check is required); app_terminate again (already stopped) → ok; app_terminate com.example.notinstalled → ok; invalid identifier `a;b` → INVALID_ARGUMENT; after device_shutdown, by AVD name → DEVICE_NOT_BOOTED.
- Append one line per smoke case, including the two `pidof` observations, to docs/roadmaps/emulator-mcp/discoveries.md as `- [landed] <date> | horizon 5 | app_terminate smoke <case> | <input> → <pasted Tool Result> → as expected`.
- Verify: `npm run check` green with no emulator running; `grep -rn child_process src/infrastructure/android --include='*.ts' --exclude='*.test.ts'` prints nothing (two existing test files import the ChildProcess type for their fake process and are left alone); the `ErrorCode` union in src/domain/shared/errors.ts is unchanged by this phase; discoveries.md contains the app_terminate smoke lines.

**Files / areas**

- src/domain/app/app-terminator.ts (new)
- src/infrastructure/android/android-app-terminator.ts (new)
- src/infrastructure/android/android-app-terminator.test.ts (new)
- src/application/terminate-app.ts (new)
- src/application/terminate-app.test.ts (new)
- src/interface/mcp/server.ts
- src/interface/mcp/server.test.ts
- src/interface/main.ts
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**

- **Terminate outcome check matches the four am-force-stop captures** — android-app-terminator.test.ts loads the four am-force-stop cases with readFileSync from __fixtures__ (local `fixture` / `forceStop(kase)` loader) over a real `new Adb(runner, ...)`
- **Terminating a missing or stopped app succeeds; no ErrorCode added or borrowed** — The phase's `git diff -- src/domain/shared/errors.ts src/domain/shared/errors.test.ts` is empty
- **Terminate slice sits in its layers without touching or abstracting the launch slice** — src/domain/app/app-terminator.ts holds exactly one interface `AppTerminator { terminate(device: BootedDevice, app: AppId): Promise<void> }` and `grep -niE "force-stop|adb|serial|shell" src/domain/app/app-terminator.ts` prints nothing
- **app_terminate listed after app_launch with its own pinned contract** — server.test.ts asserts the ordered tool-name array ending ['app_info','app_launch','app_terminate']
- **Smoke run proves the app actually stopped, with pasted results** — `grep -n "horizon 5 | app_terminate smoke" docs/roadmaps/emulator-mcp/discoveries.md` prints at least six lines in the form `- [landed] <date> | horizon 5 | app_terminate smoke <case> | <input> → <pasted Tool Result> → as expected`

**Done when** — The Tool app_terminate listed by tools/list and taking `{ device, appId }`, proven by adapter, use-case and server tests under `npm run check` and by the observed Tool Results of the real-emulator smoke run recorded in docs/roadmaps/emulator-mcp/discoveries.md. Every check under *How to verify* passes its bar.

**Depends on** — Add app_launch Tool with real emulator smoke run, Change Device identity and add Device lookup, Add Adb and move Android adapters onto it

**Guards**

- g1: app-terminator.ts imports only the Device and AppId types from src/domain; no ErrorCode is added.
- g2: terminate-app.ts and its test import only src/domain and src/application; the test uses hand-rolled stubs.
- g3: the adapter imports only src/domain and src/infrastructure (Adb).
- g5: the adb call goes through Adb and therefore the Command Runner; the success check is written from and tested against the four committed am-force-stop captures; the slice ends with the manual smoke run recorded in discoveries.md.
- g6: ServerDeps, the server test helper and main.ts change together so typecheck stays green.
- g4: the handler awaits the use case; no console output is added.

<details><summary>Reference — full rubric</summary>

#### Terminate outcome check matches the four am-force-stop captures (`force-stop-outcomes-from-captures`, minimum score 8)

AndroidAppTerminator treats exit 0 as success whatever the output, leaves both not-ready captures to Adb and maps any other non-zero exit to COMMAND_FAILED, proven against the committed files. 8 = all seven adapter cases exist, fixture-loaded where a capture exists; 10 = additionally a test or comment records that the success and not-installed captures are byte-identical, and the adapter contains no signature matching of its own.

Pass criteria:

- android-app-terminator.test.ts loads the four am-force-stop cases with readFileSync from __fixtures__ (local `fixture` / `forceStop(kase)` loader) over a real `new Adb(runner, ...)`
- success resolves and runner.calls shows args exactly ['-s','emulator-5554','shell','am','force-stop',<app>] with the configured timeoutMs; not-installed resolves
- mid-boot -> DEVICE_NOT_BOOTED 'Device emulator-5554 has not finished booting' with hint 'call device_boot and wait for it to return'; device-not-running -> DEVICE_NOT_BOOTED 'Device emulator-5554 is not running'
- exit 1 with other stderr -> COMMAND_FAILED whose message starts 'adb shell am force-stop exited with code 1'; exit 0 with unexpected stdout still resolves; COMMAND_TIMEOUT passes through unchanged
- `grep -nE "Can't find service|not found" src/infrastructure/android/android-app-terminator.ts` prints nothing, and no am-force-stop parser file exists (`ls src/infrastructure/android | grep -i force-stop` prints nothing)

Failure examples:

- Success defined as 'exit 0 and empty stdout and stderr' because both captures are silent, so a harmless warning line on a zero exit becomes COMMAND_FAILED
- The mid-boot case passes only because the test types `cmd: Can't find service: package` by hand instead of loading the capture, which says `activity`
- A four-outcome parser file is created to mirror the launch slice, with a 'not-installed' outcome no capture can distinguish
- The adapter calls the App Inspector first to report a missing app

#### Terminating a missing or stopped app succeeds; no ErrorCode added or borrowed (`terminate-adds-no-error-code`, minimum score 8)

app_terminate is idempotent like device_shutdown: it never reports APP_NOT_INSTALLED and the ErrorCode union is untouched. 8 = union diff empty, no APP_NOT_INSTALLED in any terminate file, description states the no-op success; 10 = additionally the use-case or adapter carries a comment naming the byte-identical captures and the user confirmation as the reason.

Pass criteria:

- The phase's `git diff -- src/domain/shared/errors.ts src/domain/shared/errors.test.ts` is empty
- `grep -n "APP_NOT_INSTALLED" src/domain/app/app-terminator.ts src/infrastructure/android/android-app-terminator.ts src/application/terminate-app.ts` prints nothing
- APP_TERMINATE_DESCRIPTION in server.ts says the Tool succeeds without doing anything if the app is not running or not installed, and does not list APP_NOT_INSTALLED as an error
- The server test's app_terminate block asserts the description contains 'not installed', 'DEVICE_NOT_BOOTED' and 'device_boot'

Failure examples:

- APP_TERMINATE_DESCRIPTION copy-pasted from app_launch and still promises 'an app that is not installed ... is the error APP_NOT_INSTALLED'
- The use case calls the inspector and throws APP_NOT_INSTALLED 'for symmetry with launch'
- A new code such as APP_NOT_RUNNING is introduced for the already-stopped case

#### Terminate slice sits in its layers without touching or abstracting the launch slice (`terminate-slice-layering`, minimum score 7)

Layer check lint cannot see: the port speaks only Booted Device and app, TerminateApp mirrors LaunchApp's order with no state or Android knowledge, and the two use cases stay independent. 8 = port, use case and tests as specified with launch files unmodified; 10 = additionally the terminate test asserts the terminator received the looked-up Booted Device and parsed AppId, and main.ts still constructs a single Adb.

Pass criteria:

- src/domain/app/app-terminator.ts holds exactly one interface `AppTerminator { terminate(device: BootedDevice, app: AppId): Promise<void> }` and `grep -niE "force-stop|adb|serial|shell" src/domain/app/app-terminator.ts` prints nothing
- src/application/terminate-app.ts: one try/catch returning toFailure; order lookUpBootedDevice, AppId.parse, terminator.terminate, ok({ app: { id: appId } }); `grep -niE "state|serial|adb|force-stop" src/application/terminate-app.ts` prints nothing
- terminate-app.test.ts (hand-rolled stubs): Booted -> `{ ok: true, app: { id } }`; shut-down -> DEVICE_NOT_BOOTED and terminator never called; DEVICE_NOT_BOOTED first when the app id is also invalid; invalid app id -> INVALID_ARGUMENT and no call; a DomainError from the port keeps its code and hint; an unexpected Error becomes COMMAND_FAILED
- The phase's `git diff --stat -- src/application/launch-app.ts src/application/launch-app.test.ts src/infrastructure/android/android-app-launcher.ts` is empty and no new shared base class or helper file for the two use cases exists under src/application
- `grep -c "new Adb(" src/interface/main.ts` prints 1; main.ts contains `new AndroidAppTerminator(adb)` and `terminateApp: new TerminateApp([catalog], terminator)`

Failure examples:

- A generic `AppCommand` base or `runAppCommand(catalogs, device, appId, fn)` helper is extracted and launch-app.ts rewritten onto it, against the instruction not to share a base
- Port named or documented in terms of 'force-stop', leaking the Android mechanism into the domain
- TerminateApp parses the app id first, giving a different error order from app_info and app_launch
- The 'DEVICE_NOT_BOOTED first' ordering case is dropped as already proven by launch-app.test.ts

#### app_terminate listed after app_launch with its own pinned contract (`app-terminate-registration-contract`, minimum score 8)

The Tool is the seventh and last listed, takes exactly { device, appId }, and all earlier Tool expectations, including the app_launch block, are unchanged. 8 = ordered array, schema, description phrases, success, failure with isError, unexpected throw and four SDK validation cases asserted; 10 = additionally the phase diff of server.test.ts shows no changed line inside the app_launch or app_info describe blocks and the success text assertion is the exact serialized string.

Pass criteria:

- server.test.ts asserts the ordered tool-name array ending ['app_info','app_launch','app_terminate']
- An app_terminate describe block asserts schema property keys exactly ['device','appId'] and `required` equal to ['device','appId'], success result text `{"ok":true,"app":{"id":...}}`, a failed Tool Result with `isError: true`, an unexpected throw, and four SDK validation cases
- server.ts: ServerDeps has `readonly terminateApp: TerminateApp`; 'app_terminate' is registered immediately after 'app_launch' with inputSchema `{ device: z.string(), appId: z.string() }` and its handler calls `deps.terminateApp.execute(args)` through toMcpContent
- In the phase diff of server.test.ts, removed lines are limited to the tool-name array and the connect helper's signature/ServerDeps literal

Failure examples:

- The handler was copy-pasted and still calls deps.launchApp.execute; the block's success test passes because both stubs return the same shape and no test asserts which stub was called
- The connect helper entry is added but the stub is shared with appLaunch, so a wrong-dep wiring cannot be detected
- 'app_terminate' registered before 'app_launch' and the name array reordered to match

#### Smoke run proves the app actually stopped, with pasted results (`app-terminate-smoke-with-pidof`, minimum score 8)

discoveries.md carries the pasted Tool Result of every terminate smoke case and the two independent pidof observations, because the Tool Result alone cannot show the app stopped. 8 = all listed lines present with literal results and both pidof observations around the first terminate; 10 = additionally the pidof line before shows an actual process id number and any deviation is written out with its consequence.

Pass criteria:

- `grep -n "horizon 5 | app_terminate smoke" docs/roadmaps/emulator-mcp/discoveries.md` prints at least six lines in the form `- [landed] <date> | horizon 5 | app_terminate smoke <case> | <input> → <pasted Tool Result> → as expected`
- Lines exist for: terminate com.android.settings after app_launch -> `{"ok":true,"app":{"id":"com.android.settings"}}`; terminate again (already stopped) -> ok; com.example.notinstalled -> ok; identifier `a;b` -> INVALID_ARGUMENT; after device_shutdown by AVD name -> DEVICE_NOT_BOOTED
- Two lines record `adb -s emulator-5554 shell pidof com.android.settings`: a process id printed before the terminate, nothing printed after
- Each Tool line pastes literal JSON as returned by the server (contains `"ok":`), and the record states the run used an MCP stdio client against `node dist/interface/main.js` on AVD Medium_Phone_API_36.1

Failure examples:

- Terminate smoke run without launching Settings first, so pidof is empty both before and after and proves nothing
- The pidof check is described ('verified the process was gone') rather than recorded as two observations
- The already-stopped and not-installed cases are merged into one line because their results are identical
- Results obtained by calling TerminateApp.execute from a script instead of through the MCP client

Healer hint: Most likely the success check demands empty output on exit 0 or the smoke record lacks the two pidof observations; accept any exit 0, then relaunch Settings, record pidof before and after the terminate and paste the raw Tool Results.

</details>

## Discovery findings

| Area | Finding | File | Implication |
|---|---|---|---|
| adb call sites: shared helpers | All adb calls go through one free function `runAdb(runner, config:{adbPath, commandTimeoutMs}, args)` exported from android-device-catalog.ts:90-107. It is the only place that maps `CommandNotFoundError` to `DomainError('ADB_NOT_FOUND', 'adb was not found at "<adbPath>"', 'Install Android platform-tools or set the adb path.')`. The same file exports `commandFailed(what, output)` (line 109), which builds `COMMAND_FAILED` with message `${what} exited with code ${exitCode}: ${stderr.trim()}` and no hint. Booter imports `runAdb`; Stopper and Inspector import `runAdb` and `commandFailed`. `commandFailed` is also used for the non-adb `emulator -list-avds` (catalog:73). | src/infrastructure/android/android-device-catalog.ts | Adb phase deletes both exports and rewrites three import lines. Because Adb is 'the one place that builds COMMAND_FAILED for an adb command' while the Stopper (`adb emu kill`) and Inspector (`adb shell pm path`) decide when to fail, Adb must expose a public builder for that error; the plan should name it. The Catalog still needs a COMMAND_FAILED for `emulator -list-avds` and a CommandNotFoundError catch (returns [] at :76), so it keeps its own small builder. Keep the exact message format: the Stopper test asserts 'adb emu kill exited with code 1: adb: device offline'. |
| adb call sites: exact arg arrays and policies | Six adb invocations exist. Catalog: `['devices','-l']` (exit checked, :44-45; `emulator-` filter at :46; state mapping `adbState === 'device' ? 'booted' : 'offline'` at :53) and `['-s', serial, 'emu','avd','name']` (:62; non-zero exit gives undefined, COMMAND_TIMEOUT gives undefined at :65). Booter: `['-s', serial, 'shell','getprop','sys.boot_completed']` (:65-71; no exit check, `parseBootCompleted` requires exit 0 and stdout.trim()==='1'; COMMAND_TIMEOUT gives false at :74) and `['devices','-l']` (:80; no exit check, no `emulator-` filter). Stopper: `['-s', serial, 'emu','kill']` (:36; exit 0 ok, stderr matching /could not connect to TCP port/ ok, otherwise commandFailed('adb emu kill')) and `['devices','-l']` (:44-45; exit checked, no filter, matches `row.serial === serial`). Inspector: `['-s', serial, 'shell','pm','path', app]` (:28). | src/infrastructure/android/android-emulator-booter.ts | Adb needs three entry points: listing (emulators only, exit checked), per-serial shell (raises DEVICE_NOT_BOOTED on the two signatures) and per-serial console (raw). The three listing callers collapse onto one method; the Stopper's and Booter's unfiltered use is safe under the `emulator-` filter because both only ever compare `emulator-<port>` serials. Arg arrays must stay byte-identical: tests assert them through `runner.calls`. |
| behaviour change 1: Booter console-port search | `freeConsolePort()` (booter:79-90) parses stdout of `adb devices -l` without checking `exitCode`, so a failed listing yields an empty used set and port 5554 is chosen. Ports scanned are 5554..5584 step 2 (16 ports); exhaustion throws COMMAND_FAILED with hint 'Shut down an emulator and try again.'. No existing test scripts a non-zero exit for this call. | src/infrastructure/android/android-emulator-booter.ts | Moving this call onto Adb's listing gives the behaviour change for free; the one new Booter test scripts `['devices','-l']` with exitCode 1 and expects COMMAND_FAILED and no spawn. Existing tests 'skips console ports already used by a running emulator' and 'fails when every console port is taken' keep passing unchanged. |
| behaviour change 2 and Inspector cleanup | `AndroidAppInspector.isInstalled(serial: DeviceId, app: AppId)` runs pm path, then `parsePmPath`, then `isMidBoot` (exit 20, empty stdout, stderr.trim() exactly "cmd: Can't find service: package") raising DEVICE_NOT_BOOTED 'Device <serial> has not finished booting' / 'call device_boot and wait for it to return', else `commandFailed('adb shell pm path')`. `parsePmPath` returns 'installed' (exit 0 and a stdout line starting 'package:'), 'not-installed' (exit 1, empty stdout and stderr), else 'error'. The device-not-running capture (exit 1, stderr `adb: device 'emulator-5554' not found`) is COMMAND_FAILED today. | src/infrastructure/android/android-app-inspector.ts | After the phase the Inspector is roughly: adb.shell, parse, true/false, else Adb's COMMAND_FAILED. pm-path-parser.ts and pm-path-parser.test.ts need no change (its expectations 'mid-boot' and 'device-not-running' map to 'error' and stay true of the pure parser). The existing Inspector message already matches the agreed Adb wording for the exit-20 signature, so Adb can reuse it verbatim. |
| contradiction: Adb's exit-20 signature is broader than today's isMidBoot | The brief defines the signature as exit 20 with `cmd: Can't find service: <name>` (any service). Today's Inspector test 'does not report a near-miss of the mid-boot output (%s) as DEVICE_NOT_BOOTED' pins four cases to COMMAND_FAILED: another exit code; another missing service (`activity`); extra stderr text; non-empty stdout. Under the agreed Adb rule the 'another missing service' case becomes DEVICE_NOT_BOOTED, and the 'extra stderr text' and 'stdout output' cases depend on how strictly Adb matches. The am-force-stop mid-boot capture needs `activity` to match. | src/infrastructure/android/android-app-inspector.test.ts | This is a third, unlisted behaviour difference for app_info, reachable only with output no capture shows. The plan must state Adb's matcher strictness explicitly (recommended: exit 20, empty stdout, stderr is exactly one line `cmd: Can't find service: <word>`), move the near-miss cases into the Adb test file with updated expectations, and record the difference as an assumption so it is not read as breaking 'behaviour-preserving except for the two listed changes'. |
| Booter 'not yet' and the misnamed offline fixture | getprop-boot-completed.offline.{exitcode,stderr}.txt contains exit 1 and `adb: device 'emulator-5554' not found`, which is exactly Adb's first DEVICE_NOT_BOOTED signature. The Booter test 'resolves after the offline, empty, then 1 sequence from the captured fixtures' feeds it as the first step and today reads it as false through parseBootCompleted. No capture exists of a shell command against a Device adb lists as `offline`. | src/infrastructure/android/android-emulator-booter.test.ts | Once getprop goes through Adb's shell method that first step throws, so `isBooted` must catch DEVICE_NOT_BOOTED next to COMMAND_TIMEOUT in the same edit or this test fails. That test is the natural 'kept: one Booter test that a not-ready Device reads as not yet'; no new test is needed for it. Adb's own tests can load the pm-path, monkey-launch and am-force-stop device-not-running and mid-boot fixtures for both signatures. |
| adapter Config interfaces and main.ts wiring | AndroidDeviceCatalog has constructor `(runner, config:{adbPath, emulatorPath, commandTimeoutMs})`. AndroidEmulatorBooterConfig is `{runner, registry, adbPath, emulatorPath, commandTimeoutMs, bootTimeoutMs, pollIntervalMs, sleep, now}`; the Booter uses `runner` only for adb and starts the emulator through `registry.start(emulatorPath, ...)`. AndroidEmulatorStopperConfig is `{runner, registry, adbPath, commandTimeoutMs, shutdownTimeoutMs, pollIntervalMs, sleep, now}`. AndroidAppInspectorConfig is `{runner, adbPath, commandTimeoutMs}`. main.ts (64 lines) repeats the literals `adbPath: 'adb'` four times, `commandTimeoutMs: 30_000` four times, `emulatorPath: 'emulator'` twice, plus bootTimeoutMs 120_000, shutdownTimeoutMs 15_000, pollIntervalMs 1_000. | src/interface/main.ts | After the phase: Booter config loses runner, adbPath and commandTimeoutMs and keeps emulatorPath; Stopper loses the same three; the Inspector config becomes empty, so its constructor should take Adb directly; the Catalog keeps runner, emulatorPath and commandTimeoutMs (still needed for `emulator -list-avds`) and gains Adb. main.ts builds one `new Adb(runner, {adbPath:'adb', commandTimeoutMs:30_000})`. Every adapter test `setup()` that builds a config (booter test :55-65, stopper test :50-63, inspector test :24-28, catalog test :11) changes in this phase. |
| adb-devices-parser.ts split | The 31-line file holds three exports sharing one private `lines()` helper: `parseAdbDevices` (returns `{serial: string, adbState: string}[]`, skips lines starting '*' or 'List of devices'), `parseAvdList` and `parseAvdName`. All three are imported by android-device-catalog.ts; `parseAdbDevices` is also imported by the Booter, the Stopper and android-device-catalog.test.ts. | src/infrastructure/android/adb-devices-parser.ts | `parseAdbDevices` moves into adb.ts unexported, and the file is renamed or folded so only the AVD-name parsers remain with the Catalog. The two direct parser tests in android-device-catalog.test.ts ('skips header, blank lines and daemon noise', 'parses the captured adb outputs') cannot import a private parser and must be re-expressed through Adb's listing in the Adb test file. |
| type constraint: serials are plain strings today | `AdbDeviceRow.serial` is `string`; the Catalog passes `row.serial` un-branded into `['-s', serial, 'emu','avd','name']` (:62) and brands it only for `Device.id` (:50). `EmulatorProcessRegistry.start(command, args, identity:{name: string; serial: string})` and `findByName(name: string)` take plain strings; `EmulatorProcess.serial` is `string`; the Booter re-brands it with `DeviceId.parse(tracked.serial)`. | src/infrastructure/android/android-device-catalog.ts | 'Serials are accepted only as Device ids (enforced by type)' means Adb's listing should return each serial already branded as DeviceId, so the Catalog can hand it straight back to the console call. Adb may import DeviceId from the domain (infrastructure to domain is allowed). The registry stays string-typed; it is out of scope. |
| tests to replace in the Adb phase (named) | ADB_NOT_FOUND, 5 cases: catalog 'maps a missing adb to ADB_NOT_FOUND with a hint'; booter 'maps a missing adb binary to ADB_NOT_FOUND' twice (startEmulator and waitUntilBooted describes); stopper 'maps a missing adb to ADB_NOT_FOUND'; inspector 'throws ADB_NOT_FOUND when adb is missing'. Listing exit check, 1 case: catalog 'fails with COMMAND_FAILED when adb devices exits non-zero' (the Stopper's exit check at :45 has no test). `emulator-` filter: half of catalog 'lists a second AVD as shutdown while only one runs, and skips non-emulator serials'. Mid-boot: inspector 'reports the mid-boot capture (package service not up yet) as DEVICE_NOT_BOOTED without probing boot state' plus the 4-case 'does not report a near-miss ...'. Device-not-found: inspector 'throws COMMAND_FAILED carrying adb stderr for the device-not-running capture'. Listing parser: catalog 'skips header, blank lines and daemon noise' and 'parses the captured adb outputs'. | src/infrastructure/android/android-device-catalog.test.ts | About 14 test cases leave four adapter files and reappear as about 8-10 in a new adb.test.ts. Kept in the adapters: inspector success/not-installed pair, 'throws COMMAND_FAILED for an output shape no capture shows', 'lets COMMAND_TIMEOUT from the runner through unchanged'; catalog name-fallback and timeout cases, 'propagates COMMAND_TIMEOUT from adb devices', 'still returns running devices when the emulator binary is missing'; booter 'treats a per-command timeout as not yet booted'; stopper 'treats the unknown-serial output as already gone' and 'maps a failing kill other than unknown-serial to COMMAND_FAILED'. The mixed catalog test should be trimmed to its 'second AVD as shutdown' half, not deleted. |
| domain shapes today | `Device` is a plain type `{id: DeviceId; platform: 'android'\|'ios'; name: string; state: 'booted'\|'shutdown'\|'offline'; type: 'emulator'\|'simulator'}` (14 lines, no behaviour; `name` is a plain string, not DeviceId). `DeviceId` is a branded string with `DeviceId.parse(raw)` (regex /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/, INVALID_ARGUMENT, message `Invalid device id: <json>`, hint "Use a device id returned by device_list (letters, digits, '.', '_', ':' and '-', not starting with '-')."). Ports: `DeviceCatalog.listDevices(): Promise<Device[]>`; `DeviceBooter.startEmulator(name: DeviceId): Promise<DeviceId>` and `waitUntilBooted(device:{name: DeviceId; serial: DeviceId}, options:{signal?})`; `DeviceStopper.shutDown(device:{name: DeviceId; serial: DeviceId})`; `AppInspector.isInstalled(serial: DeviceId, app: AppId): Promise<boolean>`. `AppId` is a branded string (max 255, two or more dot-separated segments). The word `serial` appears in three domain port signatures. device.test.ts (30 lines) tests only DeviceId.parse. | src/domain/device/device.ts | The identity phase rewrites device.ts from a 14-line record into the module that owns Name, optional Address, 'can take app commands', 'is the Name known', and the booted-at-Address and shut-down transitions, and adds real domain tests where none exist. The port renames (`serial` to `address`) touch device-booter.ts, device-stopper.ts, app-inspector.ts, the three adapters and four hand-rolled fakes in application tests. Whether Device stays a plain type with functions or becomes a class is undecided and determines how every test literal is rebuilt. |
| the name === id sentinel | Produced in exactly one place: android-device-catalog.ts:52 `name: (await this.resolveAvdName(row.serial)) ?? row.serial`. Compared in exactly one place: shutdown-device.ts:22 `if (found.name === String(found.id))`, raising COMMAND_FAILED `The name of ${found.name} could not be read yet` with hint 'Retry once the device has finished booting, or call device_status first.'. It also flows implicitly through find-device.ts:9 (`device.name === id \|\| device.id === id`), boot-device.ts:20 (`DeviceId.parse(found.name)` then `waitUntilBooted({name, serial})` with name equal to the serial) and toDeviceDto (name shown as the serial). Catalog tests pinning it: 'falls back to the serial as name when the AVD name cannot be read' and 'falls back to the serial when the name lookup times out'. The shut-down de-duplication at catalog:28-30 uses a Set of running names. | src/application/shutdown-device.ts | With Name absent: the Catalog returns no Name instead of the serial; lookup matches a nameless Device by Address only; the DTO builder emits `name = Name ?? Address` and `id = Address ?? Name`; Shutdown asks the Device whether its Name is known and its error message must still print the Address where it printed `found.name`. The Catalog's running-names Set must skip absent Names. The two catalog fallback tests are rewritten to assert an absent Name. |
| contradiction: Booter 'renames only' versus an absent Name | BootDevice today passes `name = DeviceId.parse(found.name)` to `waitUntilBooted({name, serial})`; for a Device whose Name is unknown that value is the serial. The Booter uses `device.name` for `registry.findByName`, `registry.stop(device.name)` on timeout and the early-exit message. The port type requires `name: DeviceId` (non-optional). | src/application/boot-device.ts | Once Name can be absent, 'device_boot waits for it' cannot be expressed with a rename-only signature unless Boot Device keeps passing the Address in the name slot. The plan must choose one explicitly: (a) keep passing Address as the name argument when the Name is unknown (rename-only holds, the sentinel survives at one call site), or (b) make `name` optional on `waitUntilBooted` (a signature change beyond a rename, with a Booter edit so findByName is skipped). Recommend (a) with a comment pointing at the Boot port backlog entry, recorded as an assumption for the preview. |
| contradiction: server.test.ts cannot stay untouched if the Device literal shape changes | server.test.ts:39 wires the real `ListDevices` over a `DeviceCatalog` stub, and line 83 hand-builds a Device literal `{ id: DeviceId.parse('emulator-5554'), platform: 'android', name: 'Pixel_9', state: 'booted', type: 'emulator' }`, then asserts the JSON `{id:'emulator-5554', name:'Pixel_9', state:'booted', ...}`. tsconfig `include: ['src']` typechecks test files in `npm run typecheck`. All other use cases in that file are stubs cast with `as unknown as X`. | src/interface/mcp/server.test.ts | If Device stops storing `id` (as agreed: 'derived where the output is built, no longer stored') this literal fails typecheck, and at runtime the derived `id` would be undefined, failing the assertion. 'server.test.ts stays untouched as the proof' is therefore impossible as stated for the one device_list test. The plan must surface this at the preview and pick one: allow a single-literal edit on line 83 as the only permitted diff in that file, or have the phase's proof be 'zero diff except the Device fixture literal, with all expected JSON unchanged'. Do not plan a hidden compatibility `id` field to dodge it; that would contradict the agreement. |
| application layer: where state logic and hand-built results live | find-device.ts (13 lines): `findDevice(catalogs, id: DeviceId)`, linear scan of all catalogs, throws DEVICE_NOT_FOUND `No device named or addressed ${id}` with hint 'Call device_list to see available devices.'. Every caller does `DeviceId.parse(input.device)` itself. boot-device.ts:21-23: `found.state === 'shutdown' ? startEmulator(name) : found.id`, result hand-built as `toDeviceDto({...found, id: serial, state: 'booted'})`. shutdown-device.ts:18-30: shutdown short-circuit, sentinel check, `stopper.shutDown({name: DeviceId.parse(found.name), serial: found.id})`, result hand-built as `toDeviceDto({...found, id: DeviceId.parse(found.name), state: 'shutdown'})` (the `id` rewrite). get-app-info.ts:21-23: `state === 'shutdown' \|\| state === 'offline'` raises DEVICE_NOT_BOOTED `Device ${found.name} is not running` with hint 'call device_boot first', before `AppId.parse` (line 24). get-device-status.ts and list-devices.ts hold no state logic. device-dto.ts `toDeviceDto` copies `String(device.id)`, platform, name, state, type; `DeviceDto.state` and `.type` are typed as `Device['state']` / `Device['type']`. | src/application/get-app-info.ts | Device lookup replaces find-device.ts and takes raw text; five use cases drop their own `DeviceId.parse`. The Booted lookup must keep the shipped text exactly ('Device <name> is not running' / 'call device_boot first'), including for an offline Device, even though the glossary calls offline 'Running'; that hint differs from Adb's 'call device_boot and wait for it to return' and both must coexist. Check order must stay: device identifier, then lookup, then Booted, then AppId. toDeviceDto becomes the single place deriving `id` and `name`; DeviceDto's type references to `Device['state']` need a home if state stops being a stored field. |
| use-case tests covering lookup policies (to be replaced) | Invalid identifier: boot-device.test 'rejects %j as INVALID_ARGUMENT without touching any collaborator' (3 cases); get-device-status.test 'rejects %j as INVALID_ARGUMENT without calling the catalog' (3); shutdown-device.test 'rejects an invalid identifier before touching the catalog' (1); get-app-info.test 'rejects an invalid device identifier' (1). Not found: boot 'returns DEVICE_NOT_FOUND with a device_list hint for an unknown device'; status same title; shutdown 'returns DEVICE_NOT_FOUND for an unknown device'; app-info same title (1 each). Not booted: get-app-info.test 'refuses a %s device with DEVICE_NOT_BOOTED and never asks the inspector' (2 cases, asserts exact message and hint) and 'reports DEVICE_NOT_BOOTED first when the app identifier is also invalid'. Lookup by name/serial: boot 'finds the device by name and by serial, across catalogs'; status 'finds a running device by adb serial'; shutdown 'stops a booted device found by adb serial'. No find-device.test.ts exists. Every test file builds Devices with a local `device(state)` factory using `id: DeviceId.parse(state === 'shutdown' ? NAME : SERIAL)`. | src/application/get-app-info.test.ts | About 16 cases across four files move into one new Device lookup test file (invalid identifier, not found, found by Name, found by Address, across catalogs, nameless found only by Address, not Booted for shut-down and offline with exact text). Each use-case file keeps one 'lookup failure returns the Tool Result envelope' case plus what the use case decides. Keep app-info's ordering test: it is a use-case decision. All five `device(state)` factories (boot, shutdown, status, app-info, list-devices tests) are rewritten for the new shape, so every application test file is touched in the identity phase; file sizes are 135, 116, 78, 118 and 59 lines. |
| shutdown and boot result expectations that pin Tool output | shutdown-device.test pins `shutDownDto = { id: NAME, platform: 'android', name: NAME, state: 'shutdown', type: 'emulator' }` for booted, offline and already-shut-down inputs, and 'refuses a %s device whose name could not be read, with a retry hint and no stop' (offline and booted) asserts only code COMMAND_FAILED and a truthy hint. boot-device.test pins `{ id: SERIAL, name: NAME, state: 'booted' }` after start-then-wait and after wait-only for booted and offline. get-device-status.test 'passes the %s state through unchanged' pins `id` as NAME when shutdown, else SERIAL. list-devices.test 'merges catalogs in catalog order as plain JSON' pins DTO JSON. | src/application/shutdown-device.test.ts | These, not server.test.ts, are the real proof that output is unchanged. The plan should name them as the regression net, keep their expected JSON byte-identical while only the input factories change, and add two missing pins: the exact unknown-Name shutdown message and hint, and a nameless Running Device listed with the Address as both `id` and `name`. |
| ErrorCode union | Exactly six members: 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND' \| 'DEVICE_NOT_BOOTED'. APP_NOT_INSTALLED and APP_LAUNCH_FAILED are absent. `DomainError(code, message, hint?)`. `toFailure` maps a DomainError to its code, message and hint, and anything else to COMMAND_FAILED with the bare message. | src/domain/shared/errors.ts | The first two phases add no code. APP_NOT_INSTALLED is added inside the app_launch phase (its first emitter under the recommended defaults); app_terminate adds none. errors.test.ts (23 lines) should be checked for an exhaustive list when the code is added. |
| server.ts, ServerDeps and what a new Tool costs | server.ts (79 lines) holds one description constant per Tool, `ServerDeps { listDevices; bootDevice; getDeviceStatus; shutdownDevice; getAppInfo }` typed by concrete use-case classes, and five `server.registerTool` calls. app_info is registered with `inputSchema: { device: z.string(), appId: z.string() }` and handler `async (args) => toMcpContent(await deps.getAppInfo.execute(args))`. tool-result-mapper.ts (7 lines) is `toMcpContent(result)`: JSON text content plus `isError: true` on failure. server.test.ts (248 lines) builds ServerDeps in `connect(catalog, lifecycle)` (lines 29-49) with stubs cast `as unknown as GetAppInfo`, and line 65-71 asserts the exact ordered tool-name array `['device_list','device_boot','device_status','device_shutdown','app_info']`. The app_info describe block is about 65 lines (schema and description, success, failure envelope, unexpected throw, 4 SDK validation cases). | src/interface/mcp/server.ts | Each Tool slice edits server.ts (description constant, ServerDeps field, registerTool) and server.test.ts (the name array, the `connect` helper's lifecycle type and ServerDeps literal, one new describe block of about 50-65 lines), plus main.ts (adapter and use-case construction). Because the name array is asserted in order, launch and terminate each change that one assertion. Model each new describe block on the app_info block. |
| fixtures: monkey-launch.* exact contents | All files are LF only with a trailing newline; no CR. success: exitcode `0`; stdout 7 lines: `  bash arg: -p`, `  bash arg: com.android.settings`, `  bash arg: -c`, `  bash arg: android.intent.category.LAUNCHER`, `  bash arg: 1` (two leading spaces each), `Events injected: 1`, `## Network stats: elapsed time=246ms (0ms mobile, 0ms wifi, 246ms not connected)`; stderr 8 lines: `args: [-p, com.android.settings, -c, android.intent.category.LAUNCHER, 1]`, then ` arg: "-p"`, ` arg: "com.android.settings"`, ` arg: "-c"`, ` arg: "android.intent.category.LAUNCHER"`, ` arg: "1"`, `data="com.android.settings"`, `data="android.intent.category.LAUNCHER"`. not-installed: exitcode `252`; stdout 6 lines: the five `  bash arg:` lines for com.example.notinstalled, then `** No activities found to run, monkey aborted.`; stderr 8 lines, the same dump for com.example.notinstalled. mid-boot: exitcode `137`; stdout exactly the five `  bash arg:` lines for com.android.settings and nothing else; stderr one line `args: [-p, com.android.settings, -c, android.intent.category.LAUNCHER, 1]`. device-not-running: exitcode `1`; stdout empty (0 bytes); stderr `adb: device 'emulator-5554' not found`. | src/infrastructure/android/__fixtures__/monkey-launch.success.stdout.txt | stderr is non-empty on success, so the launch parser must not treat stderr as failure. Success is exit 0 with a stdout line `Events injected: 1`; not-installed is exit 252 with the `** No activities found to run, monkey aborted.` line; mid-boot is exit 137 with no `Events injected` line. The stage-1 analysis says the mid-boot stdout has 'four bash arg lines'; it has five. device-not-running never reaches the launch adapter because Adb raises first, so the adapter test for it scripts the runner under the real Adb and expects DEVICE_NOT_BOOTED 'is not running'. |
| fixtures: am-force-stop.* exact contents | All LF. success: exitcode `0`, stdout and stderr 0 bytes. not-installed: exitcode `0`, stdout and stderr 0 bytes (byte-identical to success). mid-boot: exitcode `20`, stdout empty, stderr `cmd: Can't find service: activity`. device-not-running: exitcode `1`, stdout empty, stderr `adb: device 'emulator-5554' not found`. | src/infrastructure/android/__fixtures__/am-force-stop.mid-boot.stderr.txt | Both failure captures are Adb's two signatures, so the terminate adapter's own interpretation is just 'exit 0 with empty stdout and stderr is success, anything else is COMMAND_FAILED'. A separate parser file with a four-outcome type would be ceremony; a two-outcome check next to the adapter, tested against all four captures (two through Adb as DEVICE_NOT_BOOTED), is enough. The terminate phase is clearly the smallest of the four. |
| fixture loading convention | There is no shared fixture helper. Each test file declares its own `const fixture = (file: string): string => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')` (six files) and its own three-file loader: `pmPath(kase)` in pm-path-parser.test.ts and android-app-inspector.test.ts, `killOutput(kase)` in android-emulator-stopper.test.ts, each returning `{ exitCode: Number(fixture('<slug>.<kase>.exitcode.txt').trim()), stdout, stderr }`. pm-path-parser.test.ts also has a completeness guard using `readdirSync` over `__fixtures__` ('has an expectation for every captured pm-path case'). | src/infrastructure/android/pm-path-parser.test.ts | New test files (adb.test.ts, the launch parser and adapter tests, the terminate adapter test) copy the local `fixture` plus `<slug>(kase)` pattern; extracting a shared helper is listed as out of scope. Reuse the completeness guard for monkey-launch so a future capture cannot be silently unmapped. |
| FakeCommandRunner API | 64 lines. `calls: RecordedCall[]` (`{command, args, timeoutMs}`); `respondWith(command, args, Partial<CommandOutput>)` (defaults exit 0 and empty strings); `respondWithSequence(command, args, (Partial<CommandOutput> \| Error)[])` (the last step repeats); `failNotFound(command, args)` rejects with `CommandNotFoundError`; `failTimeout(command, args)` rejects with `DomainError('COMMAND_TIMEOUT', '<command> timed out')`. Responses are keyed by the exact JSON of `[command, args]`; an unscripted call rejects with a plain `Error('Unscripted command: ...')`. `CommandRunner.run(command, args, {timeoutMs})` returns non-zero exits rather than rejecting. | src/infrastructure/command/fake-command-runner.ts | No change needed for any of the four phases. Adapter tests build `new Adb(runner, {adbPath, commandTimeoutMs})` over the fake and keep asserting `runner.calls` for exact arg arrays and the timeout value, which satisfies 'no fake Adb'. |
| smoke run practice | No script, scripts/ directory, README or CLAUDE.md is committed; `dist` is git-ignored. Horizons 3 and 4 ran an ad hoc MCP SDK stdio client against `node dist/interface/main.js` (so `npm run build` first) on Medium_Phone_API_36.1 and recorded one line per case in docs/roadmaps/emulator-mcp/discoveries.md in the form `- [landed] <date> \| horizon N \| app_info smoke <case> \| <input> → <pasted envelope> → as expected` (lines 97-102). Horizon 4's roadmap required the observed envelopes to be pasted and explicitly rejected calling the use case from a script instead of going through the MCP client. discoveries.md currently has an uncommitted diff (35 lines changed). | docs/roadmaps/emulator-mcp/discoveries.md | Each Tool slice ends with the same procedure and record format: build, stdio client, device_boot, then the Tool for com.android.settings, com.example.notinstalled, an invalid id, and a shut-down Device, each envelope pasted. For terminate, the envelope cannot show that the app actually stopped (success and not-installed are identical), so the smoke steps need an independent check such as launching first and comparing `pidof com.android.settings` before and after. The refactoring phases have no Tool to smoke, but a short regression smoke of device_list / device_boot / app_info / device_shutdown after the identity phase is the only end-to-end proof of unchanged output. |
| file sizes for phase sizing | Production lines: android-device-catalog.ts 110, android-emulator-booter.ts 146, android-emulator-stopper.ts 69, android-app-inspector.ts 41, adb-devices-parser.ts 31, pm-path-parser.ts 17, device.ts 14, device-id.ts 20, device-catalog.ts 5, device-booter.ts 9, device-stopper.ts 5, app-inspector.ts 6, app-id.ts 22, errors.ts 20, find-device.ts 13, boot-device.ts 28, shutdown-device.ts 35, get-app-info.ts 31, get-device-status.ts 18, list-devices.ts 19, device-dto.ts 19, tool-result.ts 24, server.ts 79, tool-result-mapper.ts 7, main.ts 64, fake-command-runner.ts 64. Test lines: catalog 152, booter 269, stopper 159, inspector 96, pm-path-parser 61, boot-device 135, shutdown-device 116, get-app-info 118, get-device-status 78, list-devices 59, device 30, server 248. Total under src including fixtures is about 4,020 lines. |  | The Adb phase touches about 400 production lines and about 680 test lines in infrastructure plus main.ts. The identity phase touches about 150 production lines across domain and application but about 500 test lines in application, plus catalog and three adapter signatures and their tests; it is the largest by file count (roughly 25 files) and the one most worth splitting if the phase ceiling allows (for example Device model plus Catalog plus DTO first, then Device lookup plus use cases plus port signatures). Each Tool slice is roughly 6 new files and 3 edited files. |
| guard g1: domain purity for the Device model and new ports | eslint.config.js forbids src/domain files (tests included) from importing application, infrastructure or interface, and child_process or fs modules. The new Device identity rules, transitions, and the app launch and terminate ports all live in src/domain. | eslint.config.js | Device and its tests must be pure: no DTO import, no fixture reading. The 'id shown to agents' derivation belongs in the application DTO builder, not on the Device, which also matches 'derived where the output is built'. New ports go one interface per file under src/domain/app/ and take the Device (or its Address) and AppId. |
| guard g2: application tests cannot use infrastructure fakes | The application lint block covers test files, so src/application/*.test.ts cannot import FakeCommandRunner, Adb or any adapter; today's use-case tests use hand-rolled catalog, booter, stopper and inspector stubs. Device lookup lives in src/application. | eslint.config.js | Device lookup tests and the Launch and Terminate use-case tests must use hand-rolled DeviceCatalog and port stubs. DEVICE_NOT_BOOTED raised by Adb can only be simulated in a use-case test as a port stub rejecting with that DomainError; the real signature-to-error mapping is proven only in adb.test.ts and the adapter tests. |
| guard g3 and g5: Adb placement and the Command Runner rule | src/infrastructure may not import src/interface (g3). The written rule g5 requires every external program to run through the Command Runner with an argument array and a mandatory timeout; no lint rule enforces it inside infrastructure. Today no adapter imports child_process; only node-command-runner.ts and emulator-process-registry.ts do. | docs/roadmaps/emulator-mcp/decisions.md | adb.ts takes a CommandRunner and an explicit commandTimeoutMs in its constructor and never spawns anything itself; the plan's verification for the Adb phase and both slices should include a grep check that no new file under src/infrastructure/android imports child_process, since no guard blocks it. g5's 'parsers from committed fixtures' applies to the launch parser and the terminate check; g5's 'new ErrorCode only by its first emitter' places APP_NOT_INSTALLED in the launch phase. |
| guard g6: the repo gate typechecks tests | `npm run check` is `tsc --noEmit && eslint . && vitest run`; tsconfig includes all of src, so test files are typechecked under strict and noUncheckedIndexedAccess. Vitest includes src/**/*.test.ts. No emulator is needed. | package.json | Every phase must end green on `npm run check`, which means a signature or shape change cannot be staged across phases with tests left stale: config changes and Device shape changes force the matching test edits in the same phase. This is what makes the server.test.ts line-83 literal a hard conflict rather than a soft one. |
| guards missing from the guards file | Three constraints the task relies on have no entry in stage0-guards.json: (1) 'server.test.ts stays untouched' in the identity phase has no mechanism; (2) the Command Runner rule has no lint enforcement inside src/infrastructure (already recorded in discoveries as a missing guard); (3) nothing enforces 'Tool output must not change' beyond per-use-case test expectations. There are also no git hooks, CI config, CLAUDE.md or .claude directory in the repo. |  | The plan should add explicit verification commands to the identity phase: `git diff --stat -- src/interface/mcp/server.test.ts` showing the agreed result (zero lines, or only the one Device literal if the user accepts that), and an unchanged-expected-JSON check on the use-case tests named above. Do not plan a new lint rule; that is listed as out of scope. |
| wording facts the launch and terminate slices inherit | Descriptions in server.ts use the words 'AVD name or adb serial' for `device` and 'Android package name (e.g. com.example.app)' for `appId`; APP_INFO_DESCRIPTION ends 'The device must be booted first: on a shut-down or still-booting device the error is DEVICE_NOT_BOOTED — call device_boot, then retry.' The server test for app_info asserts the description contains 'installed: false', 'DEVICE_NOT_BOOTED' and 'device_boot', that property keys are exactly ['device','appId'] and `required` equals ['device','appId']. Use cases are classes with `execute(input)` returning `ToolResult<...>` via `ok(...)` and a single try/catch calling `toFailure`. | src/interface/mcp/server.ts | Launch and Terminate follow the same shape: class use case `(catalogs, port)`, Booted lookup, `AppId.parse`, port call, `ok({ app: { id } })`; description stating the DEVICE_NOT_BOOTED rule and, for launch, APP_NOT_INSTALLED. Their server tests should assert the same schema facts and the key description phrases, which the later 'One place to define a Tool' refactoring expects to find. |

## Repo guards this plan works under

| Id | What it enforces | When it fires | Where defined | Phases and how they comply |
|---|---|---|---|---|
| g1 | Files under src/domain (tests included) may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules. | on lint (npm run lint, part of npm run check) | eslint.config.js | Change Device identity and add Device lookup: device.ts, its test and the three port files import only from src/domain; the derivation of the returned `id` lives in src/application/device-dto.ts, not on the Device; domain tests read no fixtures (no fs).; Add app launch port, adapter and parser: app-launcher.ts imports only the Device and AppId types from src/domain; errors.ts stays dependency-free.; Add app_terminate Tool from port to smoke run: app-terminator.ts imports only the Device and AppId types from src/domain; no ErrorCode is added. |
| g2 | Files under src/application (tests included) may not import from src/infrastructure or src/interface, nor child_process or fs modules. | on lint (npm run lint, part of npm run check) | eslint.config.js | Change Device identity and add Device lookup: device-lookup.ts and all application tests import only from src/domain and src/application; tests use hand-rolled DeviceCatalog, booter, stopper and inspector stubs, never FakeCommandRunner or Adb.; Add app_launch Tool with real emulator smoke run: launch-app.ts and its test import only src/domain and src/application; the test uses hand-rolled stubs and simulates adapter errors by rejecting with a DomainError.; Add app_terminate Tool from port to smoke run: terminate-app.ts and its test import only src/domain and src/application; the test uses hand-rolled stubs. |
| g3 | Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Add Adb and move Android adapters onto it: every new or edited file under src/infrastructure imports only from src/domain (DeviceId, DomainError) and src/infrastructure; main.ts imports Adb, never the reverse.; Change Device identity and add Device lookup: the Catalog and the three adapters keep importing only src/domain and src/infrastructure.; Add app launch port, adapter and parser: the parser and adapter import only src/domain and src/infrastructure.; Add app_terminate Tool from port to smoke run: the adapter imports only src/domain and src/infrastructure (Adb). |
| g4 | no-console is an error everywhere except console.error (stdout carries the MCP protocol); typescript-eslint recommendedTypeChecked is on (no floating or misused promises). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add Adb and move Android adapters onto it: no console output is added; every promise from Adb is awaited.; Change Device identity and add Device lookup: no console output is added; every lookup and port call is awaited.; Add app launch port, adapter and parser: no console output; the adapter awaits adb.shell.; Add app_launch Tool with real emulator smoke run: the handler awaits the use case; no console output is added.; Add app_terminate Tool from port to smoke run: the handler awaits the use case; no console output is added. |
| g5 | Every external program runs only through the Command Runner (argument array, no shell, mandatory timeout); a new ErrorCode is added only by the Tool that first emits it; parsers are written from committed fixtures; each Tool slice ends with a manual smoke run on a real emulator. | every phase (binding project decisions) | docs/roadmaps/emulator-mcp/decisions.md | Add Adb and move Android adapters onto it: Adb takes the Command Runner and an explicit timeout and never spawns a process; no new ErrorCode is added; the readiness matchers are written from the committed fixtures and tested against them.; Change Device identity and add Device lookup: no new ErrorCode; no new external command; no parser change.; Add app launch port, adapter and parser: the adb call goes through Adb and therefore the Command Runner; the parser is written from and tested against the committed fixtures; APP_NOT_INSTALLED is added by its first emitter.; Add app_launch Tool with real emulator smoke run: the slice ends with the manual smoke run on a real emulator, recorded in discoveries.md; no ErrorCode is added in this phase.; Add app_terminate Tool from port to smoke run: the adb call goes through Adb and therefore the Command Runner; the success check is written from and tested against the four committed am-force-stop captures; the slice ends with the manual smoke run recorded in discoveries.md. |
| g6 | npm run check (tsc --noEmit strict, eslint ., vitest run) must pass with no emulator running. | the repo gate run by VERIFY | package.json | Add Adb and move Android adapters onto it: config and constructor changes land together with their test edits so `npm run check` (which typechecks tests) is green at the end of the phase.; Change Device identity and add Device lookup: the Device shape, port signatures, adapters, use cases and every test literal change in this one phase so that `npm run check` is green at its end.; Add app launch port, adapter and parser: the port and adapter are not yet used by outer layers but typecheck and lint clean; `npm run check` is green at phase end.; Add app_launch Tool with real emulator smoke run: ServerDeps, the server test helper and main.ts change together so typecheck stays green.; Add app_terminate Tool from port to smoke run: ServerDeps, the server test helper and main.ts change together so typecheck stays green. |

## Out of scope

- Boot port and Ownership refactoring (one-call Booter, Ownership moved into the Emulator Process registry, duplicate realTimer removal) — agreed in docs/architecture-backlog.md for the horizon that next touches device lifecycle; the Booter keeps its two-call shape with renames only.
- One place to define a Tool (Tool definitions, removing ServerDeps, envelope applied once) — agreed for the opening of the next Tool-adding horizon after this one; Launch and Terminate are written in today's shape and converted later with the other five.
- Merging the Booter and Stopper into one lifecycle adapter — rejected in docs/adr/0001.
- App Install slice, the App Package File value object, the .apk file-exists check and artifacts-directory configuration — horizon 6; prerequisites (test .apk, install captures, install mid-boot readiness) do not exist yet.
- Building a test .apk and capturing `adb install` output — judged not to ride along (see PLANNER JUDGEMENT); toolchain unverified and nothing here consumes it.
- A Boot Completion pre-check or any readiness mechanism beyond Adb's two signatures and the launch adapter's exit 137 — horizon 3 decision: built only after a capture shows it is needed.
- app_uninstall, app_clear_data, activity-specific launch (am start -n), rich app info — named out of scope by the task; no captures exist.
- Putting the `emulator` binary behind Adb, a fake Adb, or a new domain port for Adb — the agreement limits Adb to adb, with no port and no fake.
- iOS / simctl in any form, including a shared abstraction over Adb — iOS varies at the existing domain ports later.
- A per-device action queue and a unified clock — excluded by the task; no Tool slice needs them yet.
- A lint rule enforcing the Command Runner rule, and extraction of shared test support (FakeChild, FakeTimer) — deferred until a slice makes one unavoidable (horizon 4 brief).
- Retro-fitting DEVICE_NOT_BOOTED onto device_boot / device_shutdown, or changing what device_status and device_list report as booted — horizon 2 and 4 decisions stand.
- Any change to existing Tool output, names, argument shapes or the SDK's plain-text validation error — the Device identity phase is proven by unchanged output.
- Probing `input text`, `am start -d` and `pm grant` quoting, binary stdout in the Command Runner, screenshots, UI and log Tools — open blockers that belong to later horizons.
- The chained install → info → launch → terminate smoke run — needs App Install; this horizon's smoke runs use the preinstalled com.android.settings.
- Build a test .apk and capture `adb install` output (capture-only install evidence) — gate 2 (needed now): nothing in this horizon consumes an install capture, com.android.settings is enough for both smoke runs, and the .apk toolchain is unverified on this machine (java/javac on PATH are stubs); moves to horizon 6 with the App Install slice.
- Split the Device identity phase in two (Device model + Catalog + output mapping, then Device lookup + use cases + ports) — held by the user's direction that Device identity and Device lookup are one phase; noted because at about 25 files it is the widest phase, and a split is possible if the reviewer asks for it.
- Installed check through the App Inspector before app_launch and app_terminate — gate 3 (speculative): monkey's own output already identifies a missing app and no capture shows a need for a second call; settled by the user at the horizon 5 plan preview.
- APP_NOT_INSTALLED from app_terminate — gate 1 (asked for): `am force-stop` output is byte-identical for an installed and an absent app, so the default is success without an error; settled by the user at the horizon 5 plan preview.
- APP_LAUNCH_FAILED error code — gate 3 (speculative): no committed capture shows a launch failure distinct from not-installed and not-ready, and a code is only added by the Tool that first emits it; settled by the user at the horizon 5 plan preview.
- A Boot Completion pre-check before app commands — gate 3: Adb's two signatures plus the launch adapter's exit 137 rule cover every captured not-ready output; built only if a capture shows otherwise.
- Optional Name on the Booter's `waitUntilBooted` port (alternative to passing the Address in the name argument) — gate 2: contradicts 'renames only' and is subsumed by the agreed 'Boot port and Ownership' entry in docs/architecture-backlog.md.
- Boot port and Ownership refactoring (one-call Booter, Ownership in the Emulator Process registry) — gate 2: agreed for the horizon that next touches device lifecycle; Launch and Terminate do not depend on it. Carry the docs/architecture-backlog.md pointer into the horizon 6 brief.
- One place to define a Tool (Tool definitions, removal of ServerDeps, Tool Result applied once) — gate 2: agreed for the opening of the next Tool-adding horizon; Launch and Terminate are written in today's shape and converted then with the other five. Carry the pointer into the horizon 6 brief.
- A separate am-force-stop parser file with a four-outcome type — gate 4 (ceremony): after Adb the adapter has only two outcomes, checked inline and tested against all four captures.
- A fake Adb or a domain port for Adb — gate 3 and gate 4: the agreement says adapter tests script the Fake Command Runner under the real Adb.
- Shared fixture-loading helper and shared test support (FakeChild, FakeTimer) — gate 2: each new test file copies the existing local loader; extraction waits until a slice makes it unavoidable.
- Lint rule enforcing that infrastructure runs programs only through the Command Runner — gate 1: changing a guard is in scope only when the task asks for it; each phase carries a `grep child_process` verification instead.
- App Install slice, App Package File value object, app_uninstall, app_clear_data, activity-specific launch, rich app info, iOS, per-device action queue, unified clock — gate 1: named out of scope by the task.

## Success criteria

- Done and correct when all of the following are observable, in this order. (1) Adb phase: src/infrastructure/android/adb.ts exists; one Adb instance is built in src/interface/main.ts and handed to the Catalog, Booter, Stopper and App Inspector, whose configs no longer carry runner / adb path / command timeout (the Catalog keeps the Command Runner only for `emulator -list-avds`); Adb has its own test file covering ADB_NOT_FOUND, the listing exit check and emulator- filter, raw return of non-zero per-device exits, and both DEVICE_NOT_BOOTED signatures read from the committed fixtures; adapter tests asserting those same policies are deleted (including the Inspector's mid-boot test, `isMidBoot` and `PACKAGE_SERVICE_MISSING`); exactly two behaviour changes exist, each with a test: the Booter's console-port search fails with COMMAND_FAILED when `adb devices -l` fails, and app_info returns DEVICE_NOT_BOOTED when the Device disappears between lookup and `pm path`. (2) Device identity phase: a Device carries a Name (possibly absent while Running) and an Address present only while Running; the returned `id` is derived where output is built; Device lookup offers 'find a Device' and 'find a Booted Device' (the latter raising DEVICE_NOT_BOOTED) and parses the raw agent text (invalid identifier still INVALID_ARGUMENT with the same hint); the Device owns its booted-at-Address and shut-down transitions; Boot Device, Shutdown Device and Get App Info run on the lookup with no state logic of their own; the Stopper and App Inspector ports take the Device; the Booter keeps its two-call shape with renames only; Device and Device lookup have their own tests and use-case tests are replaced, not layered; src/interface/mcp/server.test.ts differs only in the one hand-built input Device literal, with every expected JSON unchanged, and Tool output is byte-identical to horizon 4. (3) app_launch: an MCP client sees app_launch in tools/list taking `{ device, appId }`; port, use case, adapter and parser exist, the parser tests load the four monkey-launch.* fixture cases; the use case starts with the Booted lookup and reaches the device through Adb; every failure is a Tool Result with a code. (4) app_terminate: port, use case and adapter (no separate parser), tested against the four am-force-stop.* fixture cases. (5) `npm run check` (typecheck, lint, tests) is green with no emulator running at the end of every phase; ESLint layer rules are unchanged and pass; every external program still runs through the Command Runner. (6) Each of the two Tool slices ends with a manual smoke run on a real emulator (Medium_Phone_API_36.1, com.android.settings and an absent id) through an MCP stdio client, with the observed Tool Results recorded in discoveries.md. (7) Project memory is updated (done by the planning run and at horizon close, not by a phase): every 'Agreed before planning' line is lifted into decisions.md tagged horizon 5, the four open questions are recorded as decisions as the user settles them at the preview, the answered blockers are resolved in place, and the brief written for horizon 6 carries the docs/architecture-backlog.md pointer forward. The plan stays within the seven-phase ceiling.
- Add Adb and move Android adapters onto it: The Adb module src/infrastructure/android/adb.ts with the four Android adapters running on it, proven by adb.test.ts plus the trimmed adapter tests passing under `npm run check`.
- Change Device identity and add Device lookup: The Device model with Name and optional Address plus the Device lookup module src/application/device-lookup.ts used by Boot Device, Shutdown Device, Get Device Status and Get App Info, proven by unchanged expected output in the use-case tests and a one-literal diff in src/interface/mcp/server.test.ts.
- Add app launch port, adapter and parser: The Android app launcher adapter src/infrastructure/android/android-app-launcher.ts implementing the new AppLauncher port, proven by parser and adapter tests that load all four monkey-launch fixture cases.
- Add app_launch Tool with real emulator smoke run: The Tool app_launch listed by tools/list and taking `{ device, appId }`, proven by server and use-case tests under `npm run check` and by the observed Tool Results of the real-emulator smoke run recorded in docs/roadmaps/emulator-mcp/discoveries.md.
- Add app_terminate Tool from port to smoke run: The Tool app_terminate listed by tools/list and taking `{ device, appId }`, proven by adapter, use-case and server tests under `npm run check` and by the observed Tool Results of the real-emulator smoke run recorded in docs/roadmaps/emulator-mcp/discoveries.md.

## Alignment preview

The preview was accepted on the first round with no redirect. Before it, a light critique raised five concerns:

- App Launch is two phases while App Terminate is one — the user chose to keep two launch phases.
- The success output `{ ok: true, app: { id } }` for both Tools was an unconfirmed assumption — shown at the preview; no objection.
- The "no `serial` in domain or application" check could not pass as written — narrowed to non-test files.
- The Device identity phase required a real-emulator run the task did not ask for — removed; those calls moved into the app_launch smoke run.
- app_terminate treated any output on exit 0 as failure — the rule is now "exit 0 is success".

Seven questions were settled by the user at the preview; all are recorded in `decisions.md` tagged horizon 5:

- SETTLED (user, horizon 5 plan preview): APP_NOT_INSTALLED source — each Tool reads its own command's output and no App Inspector pre-check is built. app_launch maps monkey exit 252 with the stdout line `** No activities found to run, monkey aborted.` to APP_NOT_INSTALLED (monkey-launch.not-installed.*; horizon 4 decision that monkey can tell a not-installed app); app_terminate cannot and does not try (am-force-stop.success.* and .not-installed.* are byte-identical: exit 0, empty stdout and stderr). Grounded in the horizon 3 decision that a mechanism is built only after a capture shows it is needed. Known cost: an installed app with no LAUNCHER activity is uncaptured and would also read as APP_NOT_INSTALLED, so the hint should say 'not installed or has no launcher activity; check with app_info'.
- SETTLED (user, horizon 5 plan preview): app_terminate on an app that is not installed — idempotent success (ok:true), no APP_NOT_INSTALLED from app_terminate and no pm path pre-check. Grounded in the horizon 3 decision that device_shutdown on a not-running Device returns success ('mirrors device_boot's idempotence') and in am force-stop exiting 0 with empty output both ways; the agent's goal 'this app is not running' is already true. Consequence: APP_NOT_INSTALLED enters ErrorCode in the app_launch slice, its first emitter.
- SETTLED (user, horizon 5 plan preview): APP_LAUNCH_FAILED — not introduced this horizon; any monkey output that is none of success (exit 0 with `Events injected: 1`), not-installed (exit 252) or the readiness cases stays COMMAND_FAILED. Grounded in 'an ErrorCode is added only by the Tool that first emits it' plus 'parsers are written from committed fixtures': no committed capture shows a launch failure distinct from those cases, so the code would be untested guesswork.
- SETTLED (user, horizon 5 plan preview): monkey's mid-boot exit 137 — the launch adapter maps exit 137 without an `Events injected` line to DEVICE_NOT_BOOTED with the message 'has not finished booting' and the same hint Adb uses ('call device_boot and wait for it to return'), written from monkey-launch.mid-boot.* (exit 137, stdout holds only the five `bash arg:` lines, stderr only the `args:` line); no Boot Completion pre-check is built. Grounded in the horizon 4 decision that app_launch needs Boot Completion and in the agreed line that exit 137 stays in the launch adapter.
- SETTLED (user, horizon 5 plan preview): Adb's exit-20 matcher is strict: exit 20, empty stdout, stderr exactly one line `cmd: Can't find service: <word>`; one former near-miss (another service name) becomes DEVICE_NOT_BOOTED.
- SETTLED (user, horizon 5 plan preview): Boot Device passes the Address in the Booter's name argument when the Name is unknown; the Booter port changes by renames only.
- SETTLED (user, horizon 5 plan preview): In the Device identity phase the only permitted change in src/interface/mcp/server.test.ts is the one hand-built input Device literal; every expected JSON stays byte-identical.
- SETTLED (user, horizon 5 plan preview): App Launch is two phases (port, adapter and parser; then Tool and smoke run); App Terminate is one phase.

## Quality gate

The gate is the planning run's own quality check: one critic pass over the assembled roadmap against eleven dimensions, then fixes for anything serious.

- **Path:** full, one iteration. The critic raised 0 blockers, 2 major issues and 9 minor notes. No verification call was needed.
- **Healed (major) — a check that could never pass.** Three phases required `grep -rn child_process src/infrastructure/android` to print nothing, but two existing test files import the `ChildProcess` type. The check now excludes test files. Confirmed against the repository before the fix.
- **Healed (major) — success criteria contradicted the plan.** The overall success definition still demanded a zero-line diff of `server.test.ts`, against the user-settled one-literal edit; it also said Terminate has a parser and listed project-memory updates as if a phase delivered them. All three statements were corrected.
- **Also fixed (minor):** a top-score example that collided with another check in the Adb phase; stale "awaiting the user" wording in the deferred list and one risk; "four" corrected to "five" `bash arg:` lines; a sentence on what happens to an AVD name that fails the identifier rule; a note that the smoke-run client is a throwaway script; missing notes for the repo-wide lint and check guards; the layer-label explanation in the first two phases.
- **How the fixes were applied:** by direct, scripted edits to the named fields rather than a healer call, because every fix was a local text replacement. The healed roadmap was not re-scored, as the gate runs once.
- **Accepted debt (2):** the deferred list repeats three items (both backlog entries and App Install appear under two wordings); the Device identity phase is labelled `infrastructure` and `medium` although its substance is domain and application work across about 26 files — it is one phase at the user's direction.
- **Verdict:** passed after healing.


## Cost

Budget stated before the first call: 8–10 Agent calls. Calls made: 7 — task analysis, repository discovery, phase decomposition, preview concerns, next-horizon brief, rubrics, critic. No patch call, no verification call and no healer call were needed. No stage overran.


## Full analysis

**Domain shape:** business — The horizon is about the Device Automation domain — what identifies a Device, when it is Running or Booted, and what launching and terminating an app means to an agent — and vision.md classifies the project as business with one bounded context, even though the first phase is infrastructure-flavoured.

| Term | Meaning |
|---|---|
| Device | An emulator or simulator an agent can act on, known by its Name and, while Running, its Address. |
| Name | The identity of a Device that stays the same across boot and shutdown; a Running Device's Name can be briefly unknown while it starts. |
| Address | The handle commands are sent to; a Device has one only while it is Running. |
| Running | A Device the platform currently lists, so it has an Address; it is either Booted or offline. |
| Booted | A Running Device that is ready to take app commands. |
| Device lookup | Finding the one Device an agent referred to by Name or Address, optionally requiring it to be Booted. |
| Adb | The single point of contact with the Android Debug Bridge: the one place that knows which emulators it lists and when a Device is not ready to take a command. |
| Tool | One operation this server offers to an agent, such as app_launch or app_terminate, answering with a Tool Result (data, or an error with code, message and optional hint). |

**Assumptions**

- SETTLED (user, horizon 5 plan preview): APP_NOT_INSTALLED source — each Tool reads its own command's output and no App Inspector pre-check is built. app_launch maps monkey exit 252 with the stdout line `** No activities found to run, monkey aborted.` to APP_NOT_INSTALLED (monkey-launch.not-installed.*; horizon 4 decision that monkey can tell a not-installed app); app_terminate cannot and does not try (am-force-stop.success.* and .not-installed.* are byte-identical: exit 0, empty stdout and stderr). Grounded in the horizon 3 decision that a mechanism is built only after a capture shows it is needed. Known cost: an installed app with no LAUNCHER activity is uncaptured and would also read as APP_NOT_INSTALLED, so the hint should say 'not installed or has no launcher activity; check with app_info'.
- SETTLED (user, horizon 5 plan preview): app_terminate on an app that is not installed — idempotent success (ok:true), no APP_NOT_INSTALLED from app_terminate and no pm path pre-check. Grounded in the horizon 3 decision that device_shutdown on a not-running Device returns success ('mirrors device_boot's idempotence') and in am force-stop exiting 0 with empty output both ways; the agent's goal 'this app is not running' is already true. Consequence: APP_NOT_INSTALLED enters ErrorCode in the app_launch slice, its first emitter.
- SETTLED (user, horizon 5 plan preview): APP_LAUNCH_FAILED — not introduced this horizon; any monkey output that is none of success (exit 0 with `Events injected: 1`), not-installed (exit 252) or the readiness cases stays COMMAND_FAILED. Grounded in 'an ErrorCode is added only by the Tool that first emits it' plus 'parsers are written from committed fixtures': no committed capture shows a launch failure distinct from those cases, so the code would be untested guesswork.
- SETTLED (user, horizon 5 plan preview): monkey's mid-boot exit 137 — the launch adapter maps exit 137 without an `Events injected` line to DEVICE_NOT_BOOTED with the message 'has not finished booting' and the same hint Adb uses ('call device_boot and wait for it to return'), written from monkey-launch.mid-boot.* (exit 137, stdout holds only the five `bash arg:` lines, stderr only the `args:` line); no Boot Completion pre-check is built. Grounded in the horizon 4 decision that app_launch needs Boot Completion and in the agreed line that exit 137 stays in the launch adapter.
- PLANNER JUDGEMENT: capture-only install evidence gathering (building a test .apk and capturing `adb install`) should go to horizon 6, not ride along. The four mandatory items already fill the 3–5 phase soft target, and the Device identity phase is the largest change the project has made; the .apk toolchain is unverified on this machine (java/javac on PATH are stubs, per the open horizon 4 blocker), so the capture could stall a horizon whose other four items do not depend on it; nothing in horizon 5 consumes an install capture, and com.android.settings is enough for both smoke runs. Cost accepted: horizon 6 must open with the 'One place to define a Tool' refactoring and also carry the .apk build, the captures and the install slice.
- Input that exists and was checked: the eight monkey-launch.* / am-force-stop.* fixture cases (success, not-installed, mid-boot, device-not-running; all LF, no CR), the shipped src/application/get-app-info.ts with its inline not-running check, the four Android adapters, and an AVD Medium_Phone_API_36.1 with adb and emulator on PATH.
- Tool names are app_launch and app_terminate (vision's tool set); both take `{ device, appId }` as z.string() per the horizon 4 argument convention, and on success return `{ ok: true, app: { id } }` — the spec gives no output shape, so this mirrors app_info's `app` object without inventing extra fields.
- app_launch uses the captured command `adb -s <serial> shell monkey -p <id> -c android.intent.category.LAUNCHER 1` and app_terminate uses `adb -s <serial> shell am force-stop <id>`; no other launch or stop mechanism is considered.
- Launch and Terminate each get their own segregated domain port created by the phase that consumes it (horizon 1 decision), and are written in today's use-case and ServerDeps registration shape; 'server.test.ts stays untouched' binds the Device identity phase only, because adding a Tool necessarily extends ServerDeps and that test file in the two slice phases.
- App Identifier validation already shipped (strict whitelist) is reused unchanged; neither new adapter does any escaping.
- The uncommitted change to docs/roadmaps/emulator-mcp/discoveries.md and the untracked docs/roadmaps/.tmp/ are planning-run artefacts, not source changes the plan must account for.
- SETTLED (user, horizon 5 plan preview): Adb's exit-20 matcher is strict: exit 20, empty stdout, stderr exactly one line `cmd: Can't find service: <word>`; one former near-miss (another service name) becomes DEVICE_NOT_BOOTED.
- SETTLED (user, horizon 5 plan preview): Boot Device passes the Address in the Booter's name argument when the Name is unknown; the Booter port changes by renames only.
- SETTLED (user, horizon 5 plan preview): In the Device identity phase the only permitted change in src/interface/mcp/server.test.ts is the one hand-built input Device literal; every expected JSON stays byte-identical.
- SETTLED (user, horizon 5 plan preview): App Launch is two phases (port, adapter and parser; then Tool and smoke run); App Terminate is one phase.
- am force-stop exiting 0 is success whatever it prints; both captures are silent.

**Risks**

- The Device identity phase touches domain, application, the Catalog and two port signatures at once while promising unchanged Tool output; server.test.ts uses stubbed use cases, so it does not prove the derived `id` / `name` values (serial when Running, AVD name when shut down, Address shown as `name` when the Name is unknown). The DTO mapping and use-case tests must pin those values, or a regression passes the stated proof.
- 'Tests are replaced, not layered' in two consecutive phases can silently drop coverage; each deleted adapter or use-case case needs a named replacement in the Adb, Device or Device lookup tests before it is removed.
- Glossary 'Booted' means ready for app commands, but the Catalog marks a Device booted as soon as adb reports `device` (horizon 2 decision); a mid-boot Device therefore passes the Booted lookup and is only rejected at the shell command (Adb's exit 20 signature, or the launch adapter's exit 137). The decisions stand; the plan must not claim the lookup alone guarantees readiness.
- DEVICE_NOT_BOOTED will be produced in three places (Device lookup, Adb, the launch adapter) with message and hint wording that already differs between the shipped use case ('call device_boot first') and the agreed Adb hint; an agent may see different text for the same code, and the lookup path's text must stay as shipped.
- Exit 137 is a generic SIGKILL exit; mapping it to DEVICE_NOT_BOOTED could mislabel a monkey killed for another reason on a fully Booted Device. Only one mid-boot capture backs the rule.
- monkey exit 252 'No activities found' is captured only for an absent package; an installed app without a LAUNCHER activity is uncaptured and probably identical, so APP_NOT_INSTALLED may be reported for an installed app.
- am-force-stop.success.* does not record whether com.android.settings was running at the time, so 'terminated a running app' and 'app was not running' are indistinguishable and the smoke run cannot prove termination from the Tool Result alone; it needs an independent check (for example `pidof` by hand) written into the smoke steps.
- Behaviour change 1 makes device_boot fail with COMMAND_FAILED where it previously proceeded when `adb devices -l` failed; a transient adb server restart during boot now surfaces as an error to the agent.
- Manual smoke runs depend on a real emulator on the developer's machine; they cannot be gated by `npm run check`, so a slice can be marked done without one unless the phase's verification names the recorded discoveries.md lines as evidence.
- The Command Runner rule is still not lint-enforced in infrastructure (recorded discovery); the new Adb module and two new adapters rely on review, not a guard, to keep every adb call on the runner.

## Binding agreements — full text

The horizon 5 lines in `decisions.md` are capped at 240 characters; where one ends with a pointer to this file, the full wording is below, copied unchanged from the brief written before this horizon (2026-10-02 architecture review).


Settled with the user outside a planning run; the horizon 5 planner should lift these into decisions.md rather than reopen them. The term **Adb** is defined in GLOSSARY.md.

- Horizon 5 opens with its own phase that introduces Adb, before the not-running-check extraction; Launch and Terminate are its first new consumers. The phase changes only src/infrastructure (plus main.ts wiring) and is behaviour-preserving except for the two changes listed below.
- Adb covers adb only, not the `emulator` binary, and stays Android-only infrastructure; iOS will vary at the existing domain ports with a sibling module for simctl, not behind a shared abstraction.
- Adb is device-scoped: it knows adb's structure (global, per-serial shell, per-serial console commands) and owns the running-emulator listing; each adapter keeps the meaning of its own command's output next to its parser and fixtures.
- No new port and no fake Adb: adapter tests keep scripting the Fake Command Runner underneath the real Adb.
- One Adb instance is built in main.ts from the Command Runner, adb path and command timeout and handed to the four Android adapters, whose configs lose those three fields; the Catalog keeps the Command Runner for `emulator -list-avds`. Lives in src/infrastructure/android/adb.ts.
- Non-zero exits of per-device commands are returned for the caller to interpret; Adb checks the listing's exit itself and is the one place that builds the COMMAND_FAILED error for an adb command.
- The listing returns emulators only (the `emulator-` filter moves inside), each as serial plus adb's own state word; mapping to Device State stays in the Catalog. Its parser becomes private to Adb; the AVD-name parsers stay with the Catalog.
- Adb raises DEVICE_NOT_BOOTED on shell commands only, always, with no opt-out, for two signatures: `adb: device '<serial>' not found` (message "is not running") and exit 20 with `cmd: Can't find service: <name>` (message "has not finished booting"); both carry the hint "call device_boot and wait for it to return". Console commands (`emu kill`, `emu avd name`) return raw output. monkey's mid-boot exit 137 stays in the launch adapter.
- The Booter's boot-completion check treats DEVICE_NOT_BOOTED as "not yet", as it already treats COMMAND_TIMEOUT. "A timeout means not yet" stays in its two callers (Catalog AVD-name read, Booter check).
- Adb does no escaping; serials are accepted only as Device ids (enforced by type); command words are adapter literals and anything from agent input must already be a validated value object.
- Behaviour change 1: the Booter's console-port search no longer treats a failed `adb devices -l` as "no emulators running" (android-emulator-booter.ts:80 skips the exit check today); it fails with COMMAND_FAILED. One new test.
- Behaviour change 2: a Device that disappears between lookup and `pm path` makes app_info return DEVICE_NOT_BOOTED instead of COMMAND_FAILED.
- Tests are replaced, not layered: Adb gets its own test file (ADB_NOT_FOUND, listing exit check and emulator filter, raw return of non-zero exits, both readiness signatures from the captured fixtures); adapter tests asserting those same policies are deleted, including the Inspector's mid-boot test. Kept: one Booter test that a not-ready Device reads as "not yet".
- The Inspector's `isMidBoot` and `PACKAGE_SERVICE_MISSING` are deleted; the pm path parser keeps its three outcomes so other unexpected output still becomes COMMAND_FAILED.

#### Device identity and Device lookup (second phase, after Adb)

Terms Name, Address, Running, Booted and Device lookup are defined in GLOSSARY.md. This settles the brief's open decision "where the shared not-running-device check lives".

- Horizon 5's second phase does the whole deepening, not only the shared check: identity model, explicit unknown-Name state, Device lookup, and Boot / Shutdown / App Info moved onto it. It touches domain and application (plus the Catalog and the port signatures); tool output is unchanged and server.test.ts stays untouched as the proof.
- A Device carries a stable Name and, separately, an Address present only while it is Running. The `id` tools return (serial when Running, AVD name when shut down, per the horizon 1 decision) is derived from those two where the output is built, no longer stored.
- A Running Device whose Name could not be read is an explicit state of the Device (Name absent), not the `name === id` sentinel. Tool output still shows the Address in `name`.
- "Running" (listed, has an Address: booted or offline) and "Booted" (ready for app commands) are separate terms. Shutdown acts on any Running Device; app tools require Booted.
- The rule "can this Device take app commands?" belongs to the Device in the domain. Device lookup in the application layer offers two questions: find a Device, and find a Booted Device, the second raising DEVICE_NOT_BOOTED. App Info, Launch and Terminate start with that one call and hold no state logic.
- Device lookup takes the raw text the agent sent and parses it; an invalid identifier still gives INVALID_ARGUMENT with the same hint.
- One validated identifier type (DeviceId) serves both Name and Address. "Serial" remains the word inside Android infrastructure and Adb only.
- The Stopper and App Inspector ports take the Device; the Booted lookup guarantees by type that an Address is present. The Booter keeps its two-call shape with only the renames (reshaping it is a separate, later candidate).
- The Device knows its own transitions (booted at an Address; shut down = no Address); Boot Device and Shutdown Device stop hand-building results, and the `id` rewrite after shutdown disappears. The Catalog is not re-queried after an action.
- Unknown-Name behaviour is kept exactly: lookup finds it only by Address; device_boot waits for it; device_shutdown refuses with COMMAND_FAILED and the retry hint (horizon 3 decision); device_list shows the Address as `name`. Shutdown Device asks the Device whether its Name is known instead of comparing fields.
- Tests are replaced, not layered: Device gets domain tests for identity rules and transitions; Device lookup gets its own tests (invalid identifier, not found, not Booted); use-case tests drop those cases and keep what each use case decides plus one case each proving a lookup failure returns the Tool Result envelope.

#### Deferred past horizon 5

- Two refactorings are agreed but not for horizon 5 — Boot port and Ownership, and One place to define a Tool; they live in docs/architecture-backlog.md. Every later planning run should read that file and keep this pointer in the brief it writes until the entry is delivered.

