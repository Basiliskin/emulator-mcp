# Horizon 2 — Android device lifecycle tools (boot and status)

_Project: emulator-mcp · planned 2026-10-01 · a "horizon" is one small, reviewable slice of the project; each "phase" below is one deliverable inside it._

## Executive summary

### 🎯 What are we trying to achieve?

Let an AI agent start an Android emulator and check on it through the MCP server. After this horizon the server offers two new tools: `device_boot` (start an emulator by its name or adb serial and return once it has fully booted) and `device_status` (report whether one device is booted, still booting, or shut down). The server keeps track of every emulator it starts and stops them when a boot times out or when the server itself exits. `device_shutdown` comes in the next horizon.

### 🧠 Why does this change need to happen?

Today the server can only list devices. Everything in the code runs short commands that finish within a timeout; nothing can start a program that keeps running for hours, remember that it did, or clean it up. The server also has no handling for Ctrl-C or a client disconnect, so an emulator it started would either keep the server hanging or be left behind holding a lock. On top of that, MCP clients give up on a request after 60 seconds by default while an emulator can take two minutes to boot — so the boot tool has to stay correct even when the client stops waiting.

### At a glance

- **Phases:** 7 (the maximum for one horizon — `device_status` was added at your request; `device_shutdown` is deferred)
- **Complexity:** Medium–High (process lifecycle code, a real-emulator capture, and a manual smoke run)
- **Main risk:** the real emulator may not behave as assumed (fixed `-port`, the `sys.boot_completed` signal). Phase 1 checks this first and stops for a replan if it does not hold.
- **Quality target:** production — `npm run check` (strict TypeScript, ESLint layer rules, Vitest with fakes) green with no emulator running, plus one documented manual run on `Medium_Phone_API_36.1`.
- **Testing focus:** never two emulators for one device; no shell and validated identifiers on every command; emulator output never on the server's stdout; three distinct outcomes for timeout / early exit / client abort; cleanup runs once and always exits.

## Implementation plan

### Order of work

```
Phase 1 — Add boot completion parser from captured output
        ↓  (needs: nothing earlier — ordered here for flow)
Phase 2 — Add boot device use case
        ↓  (needs: Phase 2)
Phase 3 — Add device status use case
        ↓  (needs: Phase 1)
Phase 4 — Add tracked emulator process registry
        ↓  (needs: Phase 1, Phase 2, Phase 4)
Phase 5 — Add Android emulator boot adapter
        ↓  (needs: Phase 4)
Phase 6 — Add emulator cleanup on server exit
        ↓  (needs: Phase 2, Phase 3, Phase 5, Phase 6)
Phase 7 — Connect boot and status tools to MCP server
```

```mermaid
graph TD
  capture_boot_facts["1. Add boot completion parser from captured output (capture-boot-facts)"]
  boot_device_use_case["2. Add boot device use case (boot-device-use-case)"]
  device_status_use_case["3. Add device status use case (device-status-use-case)"]
  emulator_process_registry["4. Add tracked emulator process registry (emulator-process-registry)"]
  android_emulator_booter["5. Add Android emulator boot adapter (android-emulator-booter)"]
  exit_cleanup["6. Add emulator cleanup on server exit (exit-cleanup)"]
  connect_lifecycle_tools["7. Connect boot and status tools to MCP server (connect-lifecycle-tools)"]
  boot_device_use_case --> device_status_use_case
  capture_boot_facts --> emulator_process_registry
  capture_boot_facts --> android_emulator_booter
  boot_device_use_case --> android_emulator_booter
  emulator_process_registry --> android_emulator_booter
  emulator_process_registry --> exit_cleanup
  boot_device_use_case --> connect_lifecycle_tools
  device_status_use_case --> connect_lifecycle_tools
  android_emulator_booter --> connect_lifecycle_tools
  exit_cleanup --> connect_lifecycle_tools
```

### Phase 1 — Add boot completion parser from captured output

Technical ID: `capture-boot-facts` · Device Automation · infrastructure layer · small blast radius

**Goal** — Boot the real Medium_Phone_API_36.1 emulator by hand, save what it and adb actually print as fixture files, and add the pure function that decides from that output whether Boot Completion has been reached. Everything later in this horizon (the boot contract, the Emulator Process registry, the boot adapter) is then designed from these recorded facts instead of from the spec's examples.

**Why** — Nobody has yet observed how this emulator image reports its adb serial, its 'boot finished' signal, or its failure messages; the spec only gives examples. Designing the boot contract and the process tracking before looking would mean guessing, and a wrong guess forces rework of every later phase. Capturing first, and turning the capture into tested code, makes the facts permanent and checkable.

**Changes**

- By hand, in a terminal (no server code involved): start `emulator -avd Medium_Phone_API_36.1 -port 5554` and confirm with `adb devices -l` that the resulting adb serial is exactly emulator-5554 (the serial is the word 'emulator-' plus the console port passed with -port).
- While it boots, run `adb -s emulator-5554 shell getprop sys.boot_completed` repeatedly and save one fixture file per case under src/infrastructure/android/__fixtures__/ (one file per captured output, named like the existing files in that directory): (a) while adb reports the device offline — record stdout, stderr and exit code; (b) online but before the value is 1 — usually empty output; (c) after it is 1 — keep the raw bytes, including any CRLF line ending.
- With that emulator still running, start a second one on the same port (`emulator -avd <any> -port 5554`) and, separately, the same AVD again on another port (`emulator -avd Medium_Phone_API_36.1 -port 5556`). For each save a fixture with the text the emulator prints when it dies early, and write down the exit code, how many seconds it took to exit, and WHICH stream (stdout or stderr) carried the message.
- Also observe and write down (no fixture needed): whether the process you started stays alive for the emulator's whole life or hands over to another process, and whether sending it SIGTERM (kill <pid>) stops the emulator so the serial disappears from `adb devices`. The process registry's stop logic is built on this answer. Shut the emulator down when finished.
- Create src/infrastructure/android/boot-completed-parser.ts with a pure function parseBootCompleted(output: CommandOutput): boolean — true only when the exit code is 0 and stdout, trimmed of whitespace and CR/LF, is exactly '1'; false for the offline case, the empty case and any other value. CommandOutput is the existing { exitCode, stdout, stderr } type returned by the Command Runner.
- Create boot-completed-parser.test.ts that loads the three captured getprop fixtures and asserts false / false / true, plus a non-zero exit code with stdout '1' -> false.
- Append the observed facts to docs/roadmaps/emulator-mcp/discoveries.md (serial rule, Boot Completion signal, failure texts with stream and exit code, process/SIGTERM behaviour) and mark the 'serial discovery' and 'boot-finished signal' blockers resolved in blockers.md, each pointing at its fixture.
- STOP AND REPLAN if either assumption fails: -port does not give a predictable serial, or sys.boot_completed never becomes a reliable '1'. Do not improvise another mechanism inside this phase; record what was seen in discoveries.md and ask for a replan.
- Run npm run check (needs no emulator).

**Files / areas**

- `src/infrastructure/android/__fixtures__/`
- `src/infrastructure/android/boot-completed-parser.ts`
- `src/infrastructure/android/boot-completed-parser.test.ts`
- `docs/roadmaps/emulator-mcp/discoveries.md`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**

- **Fixtures are unedited output of the real emulator** — There is one fixture file each for: getprop while the device is offline, getprop while online but not yet booted, getprop after boot, the 'port already in use' early exit, and the 'same AVD already running' early exit.
- **parseBootCompleted is true only for exit 0 and exactly '1'** — The test loads the three captured getprop fixtures from disk and asserts false, false, true in that order.
- **Parser is a pure infrastructure function with no I/O or policy** — boot-completed-parser.ts has no import of a Command Runner implementation, node:fs, node:child_process or DomainError; its only import is the CommandOutput type.
- **Observed facts are written down specifically enough to design from** — discoveries.md states the serial rule with the observed serial (emulator-5554 for -port 5554) as seen in `adb devices -l`.

**Done when** — The parseBootCompleted function in src/infrastructure/android/boot-completed-parser.ts, with its test passing under npm run check against the fixture files captured from the real emulator. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: the parser and its test import only src/infrastructure/command types and node built-ins for reading fixtures; nothing from src/interface.
- g4: no console.log/info/warn in the parser or its test.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

**Fixtures are unedited output of the real emulator** (`fixtures-are-raw-captures`, minimum score 7)

Every fixture under src/infrastructure/android/__fixtures__/ added here is the byte-for-byte output of the real Medium_Phone_API_36.1 run, one file per captured case. 8 = all required cases present and raw; 10 = each fixture is also traceable in discoveries.md to the exact command, stream and exit code that produced it.

Pass criteria:
- There is one fixture file each for: getprop while the device is offline, getprop while online but not yet booted, getprop after boot, the 'port already in use' early exit, and the 'same AVD already running' early exit.
- The 'after boot' fixture still has the line ending adb really printed (open it with `xxd` or `od -c`; a CR LF or LF is present, it was not stripped or retyped).
- The offline case records stdout, stderr and the exit code, not only one of them.
- File names follow the pattern of the fixture files that already existed in that directory.

Failure examples:
- The booted fixture contains just `1` typed by hand, so the CRLF case the parser must survive is never exercised.
- The editor or a formatter normalised line endings or added a trailing newline on save, so the file no longer matches what adb printed.
- The offline fixture keeps only the stderr text and loses the non-zero exit code.

**parseBootCompleted is true only for exit 0 and exactly '1'** (`boot-completed-strictness`, minimum score 8)

parseBootCompleted returns true only when exitCode is 0 and stdout, with surrounding whitespace and CR/LF removed, is exactly the string '1'; every other input is false and it never throws. 8 = the four planned cases are tested from fixtures; 10 = near-miss values a real device could print are also pinned.

Pass criteria:
- The test loads the three captured getprop fixtures from disk and asserts false, false, true in that order.
- A test asserts exit code non-zero with stdout '1' gives false.
- Reading the function shows an equality comparison against '1' after trimming, not `includes`, `startsWith`, a number conversion or a truthiness check.
- For a 10: tests also cover '0', '10', and '1' appearing only in stderr, all false.

Failure examples:
- Uses `stdout.includes('1')` or `Number(stdout) > 0`, so '10' or an error line containing a 1 counts as booted.
- Ignores exitCode because 'adb always exits 0 here', so a failed adb call that echoes 1 is treated as booted.
- Trims only '\n', so the real '1\r\n' output returns false and boot would always time out.

**Parser is a pure infrastructure function with no I/O or policy** (`parser-is-pure`, minimum score 7)

boot-completed-parser.ts only turns a CommandOutput into a boolean: it runs no command, reads no file, keeps no state and makes no decision about timeouts or errors. 8 = pure and typed against the existing CommandOutput; 10 = additionally mirrors the existing adb-devices-parser.ts in structure so the two read as one convention.

Pass criteria:
- boot-completed-parser.ts has no import of a Command Runner implementation, node:fs, node:child_process or DomainError; its only import is the CommandOutput type.
- The function signature is parseBootCompleted(output: CommandOutput): boolean and it has no `throw`, `await`, timer or module-level variable.
- Only the test file reads fixture files.

Failure examples:
- The function accepts a serial and a runner and runs the getprop command itself, mixing polling into the parser.
- It throws DomainError('COMMAND_FAILED') for the offline case instead of returning false, pushing boot policy into the parser.
- It declares its own { exitCode, stdout } type instead of reusing CommandOutput.

**Observed facts are written down specifically enough to design from** (`facts-recorded-for-later-phases`, minimum score 7)

discoveries.md states each observed fact as a concrete answer the next phases can build on, and blockers.md closes the two blockers by pointing at evidence. 8 = all five facts answered; 10 = each answer quotes the observed text or number rather than paraphrasing.

Pass criteria:
- discoveries.md states the serial rule with the observed serial (emulator-5554 for -port 5554) as seen in `adb devices -l`.
- For each early-exit case it gives the exit code, the seconds until exit, and which stream (stdout or stderr) carried the message.
- It answers yes/no: does the started process stay alive for the emulator's whole life, and does `kill <pid>` (SIGTERM) make the serial disappear from `adb devices`.
- blockers.md marks 'serial discovery' and 'boot-finished signal' resolved, each naming its fixture file.

Failure examples:
- The SIGTERM question is skipped because the emulator was closed from its window, leaving the registry phase to guess.
- The failure text is saved as a fixture but the stream that carried it is not noted.
- A blocker is marked resolved with 'confirmed' and no fixture reference.

Healer hint: Most likely the fixtures were retyped or line-ending-normalised or the SIGTERM/stream facts were left out; re-capture with shell redirection straight into the fixture files and add the missing answers to discoveries.md.

</details>

### Phase 2 — Add boot device use case

Technical ID: `boot-device-use-case` · Device Automation · application layer · medium blast radius

**Goal** — Give the application layer a BootDevice use case that takes a Device name (AVD name) or adb serial, finds the Device, starts it only if it is shut down, waits for Boot Completion, and returns the Device in the Tool Result envelope ({ok:true,device} or {ok:false,error:{code,message,hint}}).

**Why** — Booting has rules that must hold no matter how the emulator is actually started: an unknown device is an error, and a device that is already running or mid-boot must never get a second emulator instance. Putting those rules in one use case, tested with a fake booter, fixes them before any real process code exists. It also creates the 'find a Device by name or serial' lookup that the status use case reuses.

**Changes**

- Add 'DEVICE_NOT_FOUND' to the ErrorCode union in src/domain/shared/errors.ts and extend errors.test.ts if it enumerates codes. It is the only new code this horizon: do NOT add DEVICE_NOT_BOOTED or DEVICE_BUSY (nothing here emits them).
- Create src/domain/device/device-booter.ts: a small interface (a 'port' — the contract the application calls and infrastructure later implements) DeviceBooter with two methods: startEmulator(name: DeviceId): Promise<DeviceId>, returning the adb serial of the started Emulator Process; and waitUntilBooted(device: { name: DeviceId; serial: DeviceId }, options: { signal?: AbortSignal }): Promise<void>, which resolves on Boot Completion, rejects with DomainError('COMMAND_TIMEOUT') on boot timeout and with DomainError('COMMAND_FAILED') when the emulator cannot start or dies early.
- Move toDeviceDto and the DeviceDto type out of list-devices.ts into src/application/device-dto.ts and import them from list-devices.ts (no behaviour change; existing list-devices tests stay green).
- Create src/application/find-device.ts: findDevice(catalogs, id: DeviceId) calls listDevices() on every DeviceCatalog and returns the Device whose name OR id equals the given value; when none matches it throws DomainError('DEVICE_NOT_FOUND', ..., hint 'call device_list to see available devices').
- Create class BootDevice(catalogs, booter) with execute(input: { device: string }, options?: { signal?: AbortSignal }): Promise<ToolResult<{ device: DeviceDto }>>, copying the ListDevices shape (try/catch -> toFailure).
- In execute: run the raw string through DeviceId.parse first (failure comes back as INVALID_ARGUMENT in the envelope; this is also what rejects a name starting with '-'); find the Device; if its state is 'shutdown' call booter.startEmulator(name) to get the serial, otherwise reuse the running Device's id as the serial and do NOT call startEmulator (booting an already-booted or mid-boot device is idempotent — it only waits for it); then call booter.waitUntilBooted({ name, serial }, { signal }); return ok({ device: { id: serial, platform: 'android', name, state: 'booted', type: 'emulator' } }).
- Write boot-device.test.ts with inline fake DeviceCatalog and fake DeviceBooter objects defined in the test file (not imported from infrastructure): shut-down device -> start then wait; already booted -> no start, wait only; offline (mid-boot) -> no start, wait only; unknown device -> DEVICE_NOT_FOUND; invalid id -> INVALID_ARGUMENT; booter rejects COMMAND_TIMEOUT or COMMAND_FAILED -> the envelope carries that code; the abort signal is passed through to the booter; lookup by serial and by name both work.
- Append to docs/roadmaps/emulator-mcp/decisions.md: the device argument convention (input { device: string } = name or serial, output { device: DeviceDto }), and 'device_boot on a running or booting device waits for it and returns it; never a second instance; DEVICE_BUSY is not emitted'. Mark the 'boot when already running' blocker in blockers.md resolved by this decision.
- Run npm run check.

**Files / areas**

- `src/application/boot-device.ts`
- `src/application/boot-device.test.ts`
- `src/application/find-device.ts`
- `src/application/device-dto.ts`
- `src/application/list-devices.ts`
- `src/domain/device/device-booter.ts`
- `src/domain/shared/errors.ts`
- `src/domain/shared/errors.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**

- **startEmulator is called only for a shut-down Device** — boot-device.test.ts asserts startEmulator was called exactly once for a shutdown device and exactly zero times for a booted device and for an offline device.
- **Raw device string is validated before anything is called** — A test passes an invalid identifier and asserts the envelope is { ok:false, error.code:'INVALID_ARGUMENT' } AND that neither the fake catalog's listDevices nor any booter method was called.
- **Every failure comes back in the envelope with its original code and hint** — Tests show unknown device -> DEVICE_NOT_FOUND with a hint that mentions device_list; booter rejecting COMMAND_TIMEOUT -> envelope code COMMAND_TIMEOUT; booter rejecting COMMAND_FAILED -> COMMAND_FAILED, each with message and hint preserved.
- **Lookup by name or serial, and the success result describes the booted Device** — Tests boot the same fake Device once by its AVD name and once by its adb serial and both succeed.
- **Port and use case contain no emulator or process mechanics** — device-booter.ts declares exactly startEmulator and waitUntilBooted; no parameter or return type mentions a pid, console port number, binary path, timeout in ms, child process or stderr.

**Done when** — The BootDevice use case in src/application/boot-device.ts, with boot-device.test.ts passing under npm run check. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: the new port file and the errors.ts edit import only other src/domain modules — no child_process, fs, application or infrastructure imports; AbortSignal is a global type, not an import.
- g2: boot-device.ts, find-device.ts, device-dto.ts and the test import only src/domain and src/application; the test uses fakes written inline instead of importing anything from infrastructure.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

**startEmulator is called only for a shut-down Device** (`never-a-second-instance`, minimum score 8)

BootDevice calls booter.startEmulator if and only if the found Device's state is 'shutdown'; for a booted or offline (mid-boot) Device it only waits, using that Device's id as the serial. 8 = all three states tested with call counts; 10 = the tests also assert the exact arguments and order of the booter calls.

Pass criteria:
- boot-device.test.ts asserts startEmulator was called exactly once for a shutdown device and exactly zero times for a booted device and for an offline device.
- For booted and offline devices the test asserts waitUntilBooted received the catalog Device's id as serial.
- For a shutdown device the test asserts waitUntilBooted received the serial returned by startEmulator, and that start happened before wait.

Failure examples:
- The branch is `state !== 'booted'`, so an offline (already booting) device gets a second emulator started.
- The test checks only the returned envelope and never the fake booter's call count, so a double start would pass.
- For a shutdown device the use case waits on the catalog's placeholder id instead of the serial startEmulator returned.

**Raw device string is validated before anything is called** (`identifier-validated-first`, minimum score 8)

The raw input string goes through DeviceId.parse before any catalog or booter call, and only DeviceId values travel further. 8 = invalid input yields INVALID_ARGUMENT with no collaborator touched; 10 = the option-injection case (a name starting with '-') is pinned explicitly.

Pass criteria:
- A test passes an invalid identifier and asserts the envelope is { ok:false, error.code:'INVALID_ARGUMENT' } AND that neither the fake catalog's listDevices nor any booter method was called.
- A test uses a value starting with '-' (for example '-wipe-data') and gets INVALID_ARGUMENT.
- findDevice and both DeviceBooter methods take DeviceId parameters, not string.

Failure examples:
- The catalogs are listed first and the id is parsed afterwards, so an invalid string still triggers an adb call.
- findDevice accepts a raw string and compares it directly, so validation can be bypassed by the next caller.
- The invalid-id test asserts only the error code, not that the fakes were untouched.

**Every failure comes back in the envelope with its original code and hint** (`boot-failure-envelope-fidelity`, minimum score 8)

execute never rejects: each failure is returned as {ok:false,error:{code,message,hint}} carrying the code the collaborator raised, unchanged. 8 = the five planned failure paths are tested; 10 = an unexpected non-DomainError throw from a fake is also shown to produce an envelope rather than a rejection.

Pass criteria:
- Tests show unknown device -> DEVICE_NOT_FOUND with a hint that mentions device_list; booter rejecting COMMAND_TIMEOUT -> envelope code COMMAND_TIMEOUT; booter rejecting COMMAND_FAILED -> COMMAND_FAILED, each with message and hint preserved.
- A catalog that throws (for example ADB_NOT_FOUND) produces that code in the envelope.
- The ErrorCode union in src/domain/shared/errors.ts gained exactly one member, DEVICE_NOT_FOUND; DEVICE_NOT_BOOTED and DEVICE_BUSY are absent.

Failure examples:
- A boot timeout is caught and re-wrapped as COMMAND_FAILED 'boot failed', losing the distinct code.
- The hint from the booter's DomainError is dropped when the envelope is built.
- DEVICE_BUSY is added 'for later' although nothing emits it.

**Lookup by name or serial, and the success result describes the booted Device** (`lookup-and-success-shape`, minimum score 7)

findDevice matches a Device by name OR id across every catalog, and a successful boot returns { device } with id = the adb serial, name = the AVD name, state 'booted', platform 'android', type 'emulator'. 8 = both lookups and the result shape are tested; 10 = the abort signal pass-through is asserted by identity and the DTO move left list-devices behaviour and tests unchanged.

Pass criteria:
- Tests boot the same fake Device once by its AVD name and once by its adb serial and both succeed.
- A test with two fake catalogs finds a Device that is only in the second one.
- The success envelope's device.id equals the serial (e.g. 'emulator-5554'), not the AVD name, and device.state is 'booted'.
- A test passes an AbortSignal to execute and asserts waitUntilBooted received that same signal object; toDeviceDto/DeviceDto now live in device-dto.ts and list-devices.ts imports them.

Failure examples:
- The success result is toDeviceDto of the Device read before boot, so it reports state 'shutdown' and the pre-boot id.
- findDevice stops at the first catalog and never consults the others.
- The signal is accepted by execute but not forwarded to the booter.

**Port and use case contain no emulator or process mechanics** (`boot-port-speaks-domain`, minimum score 7)

The DeviceBooter port and BootDevice describe booting in domain terms only (Device, DeviceId, Boot Completion, DomainError codes); how an emulator is started, polled or timed is not visible in src/domain or src/application. 8 = no mechanics leak; 10 = the port has exactly the two methods and nothing an implementation detail would need.

Pass criteria:
- device-booter.ts declares exactly startEmulator and waitUntilBooted; no parameter or return type mentions a pid, console port number, binary path, timeout in ms, child process or stderr.
- boot-device.ts contains no polling loop, setTimeout/sleep, the words 'adb', 'emulator -avd', 'getprop' or a port number.
- boot-device.test.ts defines its fake catalog and fake booter inline in the test file.
- decisions.md records the { device: string } argument convention and the 'boot on a running or booting device waits, never a second instance, DEVICE_BUSY not emitted' decision; the matching blocker is marked resolved.

Failure examples:
- The port gains `bootTimeoutMs` or `port: number` so the use case can pass tuning down, tying the domain contract to the Android adapter.
- The use case implements its own wait loop around a `isBooted()` port method, putting polling policy in the application layer.
- The decision is implemented but never written to decisions.md, so the blocker stays open.

Healer hint: Most likely the offline (mid-boot) state falls into the start branch or the tests do not count startEmulator calls; branch strictly on state === 'shutdown' and assert the fake booter's call counts in every state test.

</details>

### Phase 3 — Add device status use case

Technical ID: `device-status-use-case` · Device Automation · application layer · small blast radius

**Goal** — Give the application layer a GetDeviceStatus use case that takes a Device name (AVD name) or adb serial and returns that one Device, with its current Device State, in the Tool Result envelope.

**Why** — An agent that has booted a device, or whose boot request timed out on the client side, needs a cheap way to ask 'what state is this one device in' without listing and filtering everything. The lookup already exists from the boot use case, so this is a thin use case over it.

**Changes**

- Create class GetDeviceStatus(catalogs: readonly DeviceCatalog[]) with execute(input: { device: string }): Promise<ToolResult<{ device: DeviceDto }>>, copying the ListDevices shape (try/catch -> toFailure).
- In execute: DeviceId.parse(input.device) (failure -> INVALID_ARGUMENT in the envelope), then findDevice(catalogs, id) from src/application/find-device.ts, then return ok({ device: toDeviceDto(found) }) using src/application/device-dto.ts. Add no new port, no new error code and no extra adb call.
- The Device State returned is exactly what device_list reports for that device (booted / offline / shutdown) because both read the same catalogs; do not refine 'booted' with a Boot Completion check here.
- Write get-device-status.test.ts with an inline fake DeviceCatalog: found by name; found by adb serial; each of the three states is passed through unchanged; unknown device -> DEVICE_NOT_FOUND with the 'call device_list' hint; invalid id -> INVALID_ARGUMENT; a catalog that throws ADB_NOT_FOUND -> the envelope carries ADB_NOT_FOUND.
- Append to decisions.md: 'device_status reports the same Device State as device_list (booted means adb reports the device online, not that Boot Completion was reached); only device_boot waits for Boot Completion'.
- Run npm run check.

**Files / areas**

- `src/application/get-device-status.ts`
- `src/application/get-device-status.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Reported Device State is exactly what device_list reports** — get-device-status.test.ts has a case per state (booted, offline, shutdown) asserting the same state comes back.
- **Unknown, invalid and catalog failures each return the right code** — Unknown device -> code DEVICE_NOT_FOUND and a hint that mentions device_list.
- **Use case reuses the existing lookup and adds nothing new** — get-device-status.ts imports findDevice from find-device.ts and does not iterate the catalogs itself.

**Done when** — The GetDeviceStatus use case in src/application/get-device-status.ts, with get-device-status.test.ts passing under npm run check. Every check under *How to verify* passes its bar.

**Depends on** — Add boot device use case

**Guards**

- g2: get-device-status.ts and its test import only src/domain and src/application; the fake catalog is written inline in the test.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

**Reported Device State is exactly what device_list reports** (`status-state-passthrough`, minimum score 8)

GetDeviceStatus returns the found Device converted by the shared toDeviceDto, with its state untouched: booted, offline and shutdown come out exactly as the catalog gave them. 8 = three states plus name and serial lookups tested; 10 = a test shows the returned DTO is deep-equal to the DTO ListDevices produces for the same Device.

Pass criteria:
- get-device-status.test.ts has a case per state (booted, offline, shutdown) asserting the same state comes back.
- The same fake Device is found once by AVD name and once by adb serial, returning the same DTO.
- get-device-status.ts builds the DTO with toDeviceDto from device-dto.ts rather than an object literal of its own.
- decisions.md states that device_status 'booted' means adb reports the device online, not that Boot Completion was reached.

Failure examples:
- The use case hand-builds { id, name, state } and omits platform or type, so device_status and device_list disagree on shape.
- A Boot Completion check is added to turn 'booted' into something more precise, contradicting the recorded decision.
- Only the booted state is tested, so a mapping bug for offline would not be seen.

**Unknown, invalid and catalog failures each return the right code** (`status-failure-envelope`, minimum score 8)

execute never rejects: an invalid identifier, an unknown Device and a failing catalog each come back as {ok:false,error} with INVALID_ARGUMENT, DEVICE_NOT_FOUND and the catalog's own code respectively. 8 = the three paths tested; 10 = the invalid case also proves the catalog was never called and the hint text is asserted.

Pass criteria:
- Unknown device -> code DEVICE_NOT_FOUND and a hint that mentions device_list.
- Invalid identifier -> code INVALID_ARGUMENT, and the test asserts the fake catalog's listDevices was not called.
- A fake catalog that throws DomainError('ADB_NOT_FOUND') -> envelope code ADB_NOT_FOUND (not DEVICE_NOT_FOUND).

Failure examples:
- A catalog error is swallowed and reported as DEVICE_NOT_FOUND, telling the agent the device does not exist when adb is actually missing.
- execute lets DeviceId.parse throw outside the try block, so the promise rejects instead of returning an envelope.
- The hint is asserted nowhere, so it could be dropped unnoticed.

**Use case reuses the existing lookup and adds nothing new** (`status-stays-thin`, minimum score 7)

GetDeviceStatus is parse -> findDevice -> toDeviceDto and nothing else: no new port, no new error code, no second lookup implementation and no knowledge of adb or the emulator. 8 = thin and reusing; 10 = the execute body is a handful of lines with a single try/catch mirroring ListDevices.

Pass criteria:
- get-device-status.ts imports findDevice from find-device.ts and does not iterate the catalogs itself.
- The constructor takes only the catalogs (no DeviceBooter, no Command Runner).
- This phase changed no file under src/domain and added no member to ErrorCode.
- The fake catalog in the test is defined inline in the test file.

Failure examples:
- The name-or-serial matching is copied into the new file, so boot and status can drift apart.
- A DeviceBooter is injected 'to check whether a boot is in progress', adding a dependency the decision ruled out.
- An optional `waitForBoot` input flag is added that nothing asked for.

Healer hint: Most likely the DTO or the lookup was re-implemented locally or a catalog error collapses into DEVICE_NOT_FOUND; delegate to findDevice and toDeviceDto and let toFailure carry the original code.

</details>

### Phase 4 — Add tracked emulator process registry

Technical ID: `emulator-process-registry` · Device Automation · infrastructure layer · medium blast radius

**Goal** — Provide one audited place in the infrastructure layer that starts a long-running Emulator Process without a shell, remembers it by AVD name for as long as it lives, keeps the last lines it printed on stderr so an early death can be explained, and can stop one or all of them.

**Why** — Today every external program runs through the Command Runner, which only supports commands that finish within a timeout; an emulator runs for minutes or hours, so nothing in the code can start one or remember that it did. Without a registry the server cannot know which emulators it owns (Ownership), cannot stop them on boot timeout, and cannot clean them up when it exits. Without the kept stderr lines, an emulator that dies at start-up would be reported with no cause.

**Changes**

- Read the first phase's notes in discoveries.md before coding: which stream carries the emulator's failure text, and whether SIGTERM to the started process stops the emulator. Build stop() and the kept-output buffer on those facts. If SIGTERM does not stop the emulator, stop and ask for a replan rather than inventing another stop mechanism here.
- Create class EmulatorProcessRegistry whose constructor takes an injectable spawn function (default: node:child_process spawn) and an injectable timer, so tests pass a fake that returns an EventEmitter-based fake child; no real process is started in tests.
- The public surface is exactly four methods, because these are the only ones called in this horizon: start, findByName, stop, stopAll. Do NOT add findBySerial or list.
- start(command: string, args: readonly string[], identity: { name: string; serial: string }): Promise<EmulatorProcess>. Spawn with shell:false, an argument array, and stdio ['ignore', 'ignore', 'pipe'] (stdin and stdout discarded, stderr read by the registry). Resolve when the child emits 'spawn'; if it emits 'error' with code ENOENT reject with DomainError('COMMAND_FAILED', 'emulator binary not found', hint about ANDROID_HOME / PATH) — there is no spec error code for a missing emulator binary. One instance per AVD: start reserves the AVD name synchronously — it stores the pending start under the name as its first action, before calling spawn and before any await — and releases the reservation when the child emits 'error' or 'exit'. A second start for a name that is already reserved or live does NOT spawn: it returns the same pending/resolved EmulatorProcess as the first call (the existing handle, with the first call's serial; the second call's command, args and identity are ignored), which is the same 'reuse the tracked AVD' behaviour AndroidEmulatorBooter.startEmulator relies on.
- EmulatorProcess = { name, serial, exited: Promise<{ exitCode: number | null; signal: string | null; stderrTail: string }> }. Entries are keyed by AVD name, reserved synchronously at the start call and released automatically when the child emits 'error' or 'exit', so the registry never holds a dead Emulator Process and never has two children for one name; findByName reports an entry only once its child has emitted 'spawn'.
- Always consume the child's stderr (an unread pipe would eventually block the emulator) into a bounded buffer: keep only the last 20 lines and at most 4000 characters, dropping the oldest. This text is exposed ONLY through exited.stderrTail; it is never written to the server's stdout (which carries the MCP protocol) and is not logged. If the first phase found the failure text on stdout instead, pipe stdout into the same bounded buffer the same way.
- findByName(name): the live EmulatorProcess for that AVD name, or undefined.
- stop(name): send SIGTERM, wait up to a grace period (5 s, injectable timer) for 'exit', then SIGKILL; resolves when the child has exited; a no-op for an unknown name. stopAll(): stops every live entry in parallel and never rejects.
- Listeners that call async code use `void promise` or an explicit catch (the typed lint rule no-floating-promises is on).
- Unit tests with the fake spawn: exact arguments and options (shell:false, stdio as above); start resolves on 'spawn'; ENOENT -> COMMAND_FAILED; second start for the same name after the first resolved returns the same EmulatorProcess with one spawn call; two start calls for the same name fired without awaiting the first yield exactly one spawn call and both resolve to the same EmulatorProcess; after an ENOENT 'error' the name is released and a new start spawns again; entry found by name, then gone after exit; exited carries exit code and stderr tail; 30 stderr lines keep only the last 20; a huge single line is cut to the character cap; nothing is written to process.stdout; stop escalates to SIGKILL only after the grace period; stop of an unknown name; stopAll with zero, one and two entries.
- Append to decisions.md an explicit amendment of the 'every external program runs only through the Command Runner' decision: the Emulator Process is the single exception, started only by EmulatorProcessRegistry with the same no-shell / argument-array rule, its lifetime bounded by the boot timeout and by cleanup on server exit; short commands keep using the Command Runner.
- Run npm run check.

**Files / areas**

- `src/infrastructure/process/emulator-process-registry.ts`
- `src/infrastructure/process/emulator-process-registry.test.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Emulator is spawned without a shell, from an argument array** — A unit test asserts the fake spawn received the command, the identical argument array, and options containing shell:false and the expected stdio triple.
- **Emulator output is always drained, bounded, and never printed** — A test feeds 30 stderr lines and asserts stderrTail holds exactly the last 20.
- **Registry holds exactly the live Emulator Processes, one per AVD** — findByName returns the process after start resolves and undefined after the fake child emits 'exit'.
- **stop goes SIGTERM -> grace -> SIGKILL; stopAll never rejects** — With the fake timer: the child receives SIGTERM immediately, no SIGKILL before the grace period elapses, SIGKILL after it if no 'exit' was emitted.
- **Registry is a process tracker only, with a four-method surface and a recorded exception** — The class's public members are exactly start, findByName, stop and stopAll (no findBySerial, list, or exposed map).

**Done when** — The EmulatorProcessRegistry class in src/infrastructure/process/emulator-process-registry.ts, with its unit test passing under npm run check using a fake spawn function. Every check under *How to verify* passes its bar.

**Depends on** — Add boot completion parser from captured output

**Guards**

- g3: the registry imports only node:child_process and src/domain; nothing from src/interface.
- g4: no console.log/info/warn; emulator output is buffered, never printed.

**Rollback** — Delete src/infrastructure/process/ and strike the amendment line in decisions.md; nothing else references the registry until the boot adapter phase.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

**Emulator is spawned without a shell, from an argument array** (`no-shell-spawn-contract`, minimum score 8)

The registry's single spawn call uses shell:false, passes the arguments as an array exactly as received, and sets stdio to ['ignore','ignore','pipe'] (or the stream discoveries.md says carries the failure text). 8 = the exact command, args and options are asserted by a test; 10 = the options are spelled out explicitly rather than relying on Node defaults and no other process-starting call exists in the file.

Pass criteria:
- A unit test asserts the fake spawn received the command, the identical argument array, and options containing shell:false and the expected stdio triple.
- emulator-process-registry.ts contains no exec, execSync, execFile with a joined string, template-string command or `args.join(' ')`.
- An argument containing a space or shell metacharacter (e.g. 'My AVD;rm') reaches the fake spawn as one unchanged array element.

Failure examples:
- stdio is 'inherit' or stdout is 'pipe' and forwarded, so emulator output lands on the server's stdout and corrupts the MCP stream.
- shell is simply omitted and the test does not assert it, so a later edit to shell:true would pass.
- stdin is left as 'pipe', letting the emulator compete for the server's input.

**Emulator output is always drained, bounded, and never printed** (`emulator-output-contained`, minimum score 8)

The child's piped output is consumed for its whole life into a buffer capped at the last 20 lines and 4000 characters, and that text is reachable only through exited.stderrTail. 8 = both caps tested and nothing printed; 10 = chunk boundaries that split a line are also handled and tested.

Pass criteria:
- A test feeds 30 stderr lines and asserts stderrTail holds exactly the last 20.
- A test feeds one line longer than 4000 characters and asserts stderrTail length is at most 4000.
- A test spies on process.stdout.write (and console.error) while the fake child emits stderr and asserts neither was called with emulator text.
- A data listener is attached at start time, not only when someone awaits `exited`.

Failure examples:
- Only the line cap is applied, so one multi-megabyte line without a newline grows the buffer without limit.
- Each 'data' chunk is treated as a line, so a line split across two chunks counts twice and the tail is garbled.
- The stderr tail is also written with console.error 'for debugging', leaking emulator output into the server log.

**Registry holds exactly the live Emulator Processes, one per AVD** (`only-live-processes-tracked`, minimum score 8)

An AVD name is reserved synchronously when start is called, before spawning, and released on the child's 'error' or 'exit'; while it is reserved or live a second start never spawns and returns the existing EmulatorProcess; findByName reports the process from 'spawn' until 'exit' and at no other time. 8 = find, auto-remove, sequential and overlapping duplicate start tested with spawn counts; 10 = the failed-spawn and restart-after-exit edges are tested too.

Pass criteria:
- findByName returns the process after start resolves and undefined after the fake child emits 'exit'.
- A second start for the same name while the first is live resolves to the same EmulatorProcess (same serial), and the fake spawn was called only once.
- Two start calls for the same name fired without awaiting the first (before the fake child emits 'spawn') produce exactly one fake spawn call and both resolve to the same EmulatorProcess.
- When the fake child emits 'error' with code ENOENT, start rejects with DomainError code COMMAND_FAILED and a hint about ANDROID_HOME/PATH, and findByName for that name is undefined afterwards.
- After a process has exited, start for the same name succeeds again; `exited` resolves with exitCode, signal and stderrTail.

Failure examples:
- The reservation is not released on 'error', so a missing binary leaves a ghost entry that blocks every later boot of that AVD.
- Removal is done only inside stop(), so an emulator that crashes on its own stays in the registry forever.
- The entry is registered only on 'spawn', so two overlapping starts both spawn, the name-keyed entry is overwritten, and the surviving emulator is orphaned on exit.

**stop goes SIGTERM -> grace -> SIGKILL; stopAll never rejects** (`stop-escalation-and-stopall`, minimum score 8)

stop(name) sends SIGTERM, sends SIGKILL only if the child has not exited after the 5 s grace period, and resolves once the child has exited; stopAll stops every live entry in parallel and always resolves. 8 = escalation, unknown name and stopAll 0/1/2 tested with the injected timer; 10 = the grace timer is shown to be cancelled on early exit and one failing stop does not prevent the others.

Pass criteria:
- With the fake timer: the child receives SIGTERM immediately, no SIGKILL before the grace period elapses, SIGKILL after it if no 'exit' was emitted.
- If the fake child exits during the grace period, SIGKILL is never sent and no timer is left pending.
- stop of an unknown name resolves without calling kill; stopAll resolves with zero, one and two entries and both children received SIGTERM before either had exited.
- A test makes one child's kill throw and asserts stopAll still resolves and the other child was signalled.

Failure examples:
- The SIGKILL timer is never cleared, so it fires later against an already-exited child and keeps the Node event loop alive for 5 s at shutdown.
- stopAll awaits each stop in a for-loop, so two stubborn emulators cost two grace periods instead of one.
- stopAll is a bare Promise.all, so one kill error rejects it and cleanup on exit is abandoned.

**Registry is a process tracker only, with a four-method surface and a recorded exception** (`registry-scope-and-decision`, minimum score 7)

The registry knows how to start, remember and stop a process and nothing about booting: no adb, no AVD argument building, no boot timeout, no ownership policy. 8 = exactly four public methods and the decision amendment written; 10 = spawn and timer are both constructor-injected with real defaults and no test starts a real process.

Pass criteria:
- The class's public members are exactly start, findByName, stop and stopAll (no findBySerial, list, or exposed map).
- The file contains no '-avd', 'adb', 'getprop' or boot-timeout constant; command and args arrive as parameters.
- Tests construct the registry with a fake spawn returning an EventEmitter-based child; no test imports the real spawn.
- decisions.md has an amendment naming the Emulator Process as the single exception to 'every external program runs through the Command Runner', with the no-shell/argument-array rule and its bounded lifetime.

Failure examples:
- A convenience `startAvd(name, port)` builds the emulator command inside the registry, duplicating what the boot adapter owns.
- The underlying ChildProcess is exposed on EmulatorProcess, letting callers bypass stop().
- The Command Runner decision is silently contradicted with no amendment in decisions.md.

Healer hint: Most likely the stderr buffer misses the character cap or split-chunk case, or the AVD name is reserved too late or released too rarely; add the two buffer tests, reserve the name synchronously in start before calling spawn (a second start returns the existing handle and never spawns), and release it on both 'exit' and 'error'.

</details>

### Phase 5 — Add Android emulator boot adapter

Technical ID: `android-emulator-booter` · Device Automation · infrastructure layer · medium blast radius

**Goal** — Implement the DeviceBooter port for Android: start `emulator -avd <name> -port <port>` through the Emulator Process registry so the adb serial is known up front, and detect Boot Completion by polling `adb -s <serial> shell getprop sys.boot_completed`, bounded by the 120 s boot timeout and reporting the real cause when the emulator dies early.

**Why** — The use case knows when to boot but not how; this is the code that builds the emulator command line and decides when the device is ready. It also turns the three ways a boot can go wrong — too slow, emulator died, client gave up — into three distinct, correct outcomes instead of one misleading two-minute timeout.

**Changes**

- Extend FakeCommandRunner with a sequenced response (e.g. respondWithSequence(command, args, outputs[]) returning the next output on each call and repeating the last) and cover it in fake-command-runner.test.ts — boot polling needs the same command to answer differently over time.
- Create class AndroidEmulatorBooter implements DeviceBooter, constructed with { runner, registry, adbPath, emulatorPath, commandTimeoutMs, bootTimeoutMs, pollIntervalMs, sleep, now } where sleep and now are injectable functions so tests never wait in real time.
- startEmulator(name): if registry.findByName(name.value) returns a live Emulator Process, return its serial (two overlapping or repeated boot calls never start two instances); otherwise run `adb devices -l` through the Command Runner, pick the lowest even console port in 5554..5584 not used by an existing emulator-<port> serial, await registry.start(emulatorPath, ['-avd', name.value, '-port', String(port)], { name: name.value, serial: 'emulator-<port>' }) and return the serial of the EmulatorProcess that start resolved with as a DeviceId — not the locally computed one, because when two overlapping calls both reach registry.start the registry spawns once and hands the second call the first call's handle. Do not pass -read-only. The AVD name arrives as a DeviceId, never a raw string.
- waitUntilBooted({ name, serial }, { signal }): as the very first statement, before any await, read owned = registry.findByName(name.value) and treat it as this server's process only if its serial equals the serial being waited for. Then loop: run the getprop command via the Command Runner; treat a non-zero exit, offline, a per-command timeout or empty output as 'not yet'; return when parseBootCompleted (from boot-completed-parser.ts) is true; otherwise sleep pollIntervalMs (1000).
- Stop condition — boot timeout: when bootTimeoutMs has elapsed, if the process is owned call registry.stop(name.value), then throw DomainError('COMMAND_TIMEOUT', hint 'boot exceeded 120 s'). An emulator the server did not start is never stopped.
- Stop condition — early exit: race each sleep against owned.exited; when the owned Emulator Process exits before Boot Completion throw DomainError('COMMAND_FAILED') whose message includes the exit code and the kept stderr lines (stderrTail), and whose hint is chosen by matching the texts captured in the first phase's fixtures (port already in use / this AVD is already running), falling back to a generic hint (hardware acceleration, see message). Do not wait out the timeout.
- Stop condition — client gave up: when signal is aborted, stop polling and throw, WITHOUT stopping the emulator; it stays tracked in the registry so a repeated device_boot picks it up.
- Map a missing adb binary to ADB_NOT_FOUND the same way AndroidDeviceCatalog does (export the catalog's existing helper rather than copying it).
- Unit tests with FakeCommandRunner, an EmulatorProcessRegistry built on a fake spawn, and fake sleep/now: exact emulator argument array; port choice when emulator-5554 is already running; reuse of an already tracked AVD; two startEmulator calls for the same AVD fired without awaiting the first yield one spawn and the same serial; offline -> empty -> '1' sequence (the captured fixtures) resolves; boot timeout stops an owned process and yields COMMAND_TIMEOUT; boot timeout on a not-owned device stops nothing; early exit yields COMMAND_FAILED carrying the captured port-in-use text and the matching hint; abort leaves the process tracked; missing emulator binary -> COMMAND_FAILED; ADB_NOT_FOUND mapping.
- Run npm run check (needs no emulator).

**Files / areas**

- `src/infrastructure/android/android-emulator-booter.ts`
- `src/infrastructure/android/android-emulator-booter.test.ts`
- `src/infrastructure/android/android-device-catalog.ts`
- `src/infrastructure/command/fake-command-runner.ts`
- `src/infrastructure/command/fake-command-runner.test.ts`

**How to verify**

- **Emulator and adb commands are exact argument arrays with a safe port choice** — A test asserts registry start received the emulator path and exactly ['-avd', '<name>', '-port', '5554'] plus identity { name, serial: 'emulator-5554' }; '-read-only' is absent.
- **A tracked AVD is reused, never started twice** — A test starts an AVD, calls startEmulator again for the same name, and asserts the fake spawn was called once and both calls returned the same serial.
- **Timeout, early exit and client abort produce three different, correct outcomes** — Timeout test: with fake now/sleep advancing past bootTimeoutMs, the fake child receives SIGTERM and the rejection has code COMMAND_TIMEOUT with a hint mentioning 120 s.
- **Only an emulator this server started is ever stopped** — Test: boot timeout for a device with no registry entry rejects COMMAND_TIMEOUT and the fake spawn/kill were never touched.
- **Transient probe failures mean 'not yet'; fatal ones surface; no real waiting in tests** — A test drives the three captured getprop fixtures in sequence via FakeCommandRunner's sequenced response and waitUntilBooted resolves after the third.

**Done when** — The AndroidEmulatorBooter adapter in src/infrastructure/android/android-emulator-booter.ts, with its unit test passing under npm run check against the captured fixtures. Every check under *How to verify* passes its bar.

**Depends on** — Add boot completion parser from captured output, Add boot device use case, Add tracked emulator process registry

**Guards**

- g1: no file under src/domain is edited; the adapter only implements the existing port.
- g3: the adapter imports src/domain, src/infrastructure/command, src/infrastructure/process and src/infrastructure/android only; nothing from src/interface.
- g4: no console.log/info/warn in the adapter or its tests; the emulator's stderr text travels only inside the DomainError message.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

**Emulator and adb commands are exact argument arrays with a safe port choice** (`emulator-command-construction`, minimum score 8)

startEmulator hands the registry exactly ['-avd', <name>, '-port', <port>] with the name taken from a DeviceId and the port being the lowest even free console port in 5554..5584; the Boot Completion probe runs through the Command Runner as an argument array. 8 = exact arrays and the port-skip case tested; 10 = the 'no free port' edge has a defined, tested outcome.

Pass criteria:
- A test asserts registry start received the emulator path and exactly ['-avd', '<name>', '-port', '5554'] plus identity { name, serial: 'emulator-5554' }; '-read-only' is absent.
- With `adb devices -l` output already listing emulator-5554, the chosen port is 5556 and the returned serial is 'emulator-5556'.
- The probe is recorded by FakeCommandRunner as adb with ['-s', '<serial>', 'shell', 'getprop', 'sys.boot_completed'], not a single joined string.
- startEmulator's parameter type is DeviceId and it returns a DeviceId.

Failure examples:
- The port is derived by counting running devices (5554 + 2*n), which collides when 5554 is free but 5556 is taken.
- When every port in the range is taken the code passes `undefined` as the port instead of failing with a DomainError.
- The serial is read back from `adb devices` after spawn instead of being computed from the port, reintroducing a race the plan removed.

**A tracked AVD is reused, never started twice** (`tracked-avd-is-reused`, minimum score 8)

When the registry already holds or has reserved an Emulator Process for the AVD name, startEmulator returns that process's serial without a second spawn — for repeated calls and for overlapping calls alike. 8 = sequential reuse and two overlapping startEmulator calls are both tested with spawn count and returned serial; 10 = additionally a call made after the tracked process has exited is shown to spawn afresh on a newly chosen port.

Pass criteria:
- A test starts an AVD, calls startEmulator again for the same name, and asserts the fake spawn was called once and both calls returned the same serial.
- The registry lookup happens before the `adb devices -l` call in startEmulator.
- A test fires two startEmulator calls for the same name without awaiting the first and asserts the fake spawn was called exactly once and both calls resolved to the same serial (the one the single spawned process was started with).
- For a 10: a test lets the tracked fake child emit 'exit', calls startEmulator again for the same name, and asserts a second spawn happened.

Failure examples:
- The check runs after port selection awaits adb, so two concurrent calls both see 'not tracked' and both spawn.
- Reuse returns a freshly computed serial rather than the tracked process's serial.
- After overlapping calls, the second returns its own locally computed serial (another port) instead of the serial of the handle registry.start resolved with, so the client waits on a device that was never started.

**Timeout, early exit and client abort produce three different, correct outcomes** (`three-distinct-stop-outcomes`, minimum score 8)

Boot timeout -> the owned process is stopped and COMMAND_TIMEOUT is thrown; early exit of the owned process -> COMMAND_FAILED thrown promptly with exit code, stderr tail and a matched hint; client abort -> polling stops and the emulator is left running and tracked. 8 = each outcome tested with fake time; 10 = the early-exit hints are matched against the real captured fixture texts and the generic fallback is tested.

Pass criteria:
- Timeout test: with fake now/sleep advancing past bootTimeoutMs, the fake child receives SIGTERM and the rejection has code COMMAND_TIMEOUT with a hint mentioning 120 s.
- Early-exit test: the fake child exits with the captured 'port in use' fixture text on stderr; the rejection is COMMAND_FAILED, its message contains the exit code and that text, the hint is the port-in-use one, and it rejects without fake time reaching bootTimeoutMs.
- Abort test: after the signal aborts, the call rejects, no kill was sent to the fake child, and registry.findByName still returns the process.
- A missing emulator binary (ENOENT from the registry) surfaces as COMMAND_FAILED.

Failure examples:
- Early exit is noticed only at the next getprop poll or not at all, so a dead emulator is reported as a 120 s COMMAND_TIMEOUT with no cause.
- The abort path shares the timeout path's cleanup and stops the emulator, so the client's retry starts from a cold boot.
- Abort is checked only at the top of the loop, so an in-flight sleep delays the reaction by a full poll interval or the signal is never observed when already aborted on entry.

**Only an emulator this server started is ever stopped** (`ownership-on-stop`, minimum score 8)

waitUntilBooted decides Ownership once, before its first await, as 'the registry has a live process for this name AND its serial equals the serial being waited for'; registry.stop is called only when that is true. 8 = owned and not-owned timeout cases tested; 10 = the name-matches-but-serial-differs case is tested too.

Pass criteria:
- Test: boot timeout for a device with no registry entry rejects COMMAND_TIMEOUT and the fake spawn/kill were never touched.
- Test: registry tracks the AVD name under serial emulator-5554 while waiting on emulator-5556 -> on timeout nothing is stopped.
- In the source, the findByName read is the first statement of waitUntilBooted, before any `await`.

Failure examples:
- Ownership is decided by name alone, so a hand-started emulator of the same AVD on another port causes the server to kill its own unrelated process.
- Ownership is read at timeout time rather than on entry, so a process that already exited and was replaced is misjudged.
- stop is called unconditionally on timeout because 'stop of an unknown name is a no-op', hiding the policy in a registry side effect.

**Transient probe failures mean 'not yet'; fatal ones surface; no real waiting in tests** (`poll-tolerance-and-adapter-fit`, minimum score 7)

During polling a non-zero exit, 'offline', an empty answer or a per-command timeout is treated as 'not yet' and Boot Completion is decided only by parseBootCompleted, while a missing adb binary fails at once as ADB_NOT_FOUND. 8 = the captured offline -> empty -> '1' sequence resolves and ADB_NOT_FOUND is mapped; 10 = a per-command timeout mid-sequence is shown not to end the boot, and the adapter adds nothing to the port.

Pass criteria:
- A test drives the three captured getprop fixtures in sequence via FakeCommandRunner's sequenced response and waitUntilBooted resolves after the third.
- A test where one probe rejects with the runner's COMMAND_TIMEOUT continues polling and later resolves.
- A missing adb binary rejects with code ADB_NOT_FOUND on the first probe, using the helper exported from android-device-catalog.ts (not a copy).
- Tests inject sleep and now; no test uses real setTimeout delays or vitest timeouts above the default; the class declares `implements DeviceBooter` and no file under src/domain changed; fake-command-runner.test.ts covers the sequence helper including 'repeats the last output'.

Failure examples:
- A per-command timeout from the Command Runner propagates out of the loop, so one slow adb call fails the whole boot.
- Every probe error is swallowed as 'not yet', so a missing adb binary burns the full 120 s before reporting a timeout.
- The adapter re-implements the '1' check inline instead of calling parseBootCompleted, so the CRLF handling can diverge.

Healer hint: Most likely early exit is not raced against the sleep or Ownership is checked by name only; race every sleep against owned.exited and compare the tracked serial with the awaited serial before any stop.

</details>

### Phase 6 — Add emulator cleanup on server exit

Technical ID: `exit-cleanup` · Device Automation · interface layer · small blast radius

**Goal** — When the MCP server stops — the client disconnects (stdin closes), or the process receives SIGINT or SIGTERM — every Emulator Process the server started is stopped (Cleanup) and the server then exits; emulators the server did not start are never touched (Ownership). This is in place BEFORE the device_boot tool can be called by any client.

**Why** — The server has no exit or signal handling at all today, and a live emulator child keeps the Node process alive after the client disconnects. If device_boot were reachable without this, using it once would leave either a hung server or an orphaned emulator holding the AVD lock. Building cleanup first means the tool is safe on a real emulator from the moment it is registered.

**Changes**

- Create installExitCleanup({ registry, signals, stdin, exit }) in src/interface/exit-cleanup.ts, where registry is anything with stopAll(): Promise<void>, signals and stdin are event emitters and exit is a function — all injected so the logic is unit-testable without killing the test runner.
- Behaviour: on 'SIGINT', 'SIGTERM', or stdin 'end'/'close', call registry.stopAll() once (a second trigger while cleanup runs is ignored), then call exit(0) for stdin end/close and the conventional 128+signal number for signals (130 / 143). If stopAll takes longer than a hard cap (10 s, injectable timer) exit anyway. Handlers call the async cleanup with `void` plus an internal catch that logs via console.error.
- In src/interface/main.ts construct the single EmulatorProcessRegistry instance for the process and call installExitCleanup with the real process (signals), process.stdin and process.exit. Nothing starts an emulator yet, so with zero tracked processes the server simply exits promptly when the client disconnects — the same observable behaviour as today. The next phase passes this same registry instance to the boot adapter.
- Unit tests with a fake registry and fake emitters: each trigger calls stopAll then exit with the right code; two triggers call stopAll once; stopAll rejecting still exits; stopAll hanging exits at the hard cap; with zero tracked processes exit is immediate. One extra test uses a real EmulatorProcessRegistry built on a fake spawn with two started fake children and asserts both receive SIGTERM before exit is called.
- Append the confirmed Ownership and Cleanup policy to decisions.md: when the server exits or the MCP client disconnects, emulators the server started are stopped; emulators it did not start are never touched; the same rule applies on boot timeout.
- Document in docs/onboarding-setup.md the known limitation: if the server is killed with SIGKILL no handler runs and the emulator survives; the next device_boot for that AVD finds it running and reuses it instead of starting a second one.
- Run npm run check. The real-emulator check of this behaviour happens in the next phase, the first one where a client can actually start an emulator.

**Files / areas**

- `src/interface/exit-cleanup.ts`
- `src/interface/exit-cleanup.test.ts`
- `src/interface/main.ts`
- `docs/onboarding-setup.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Each stop trigger runs Cleanup first and exits with the right code** — exit-cleanup.test.ts has a case per trigger asserting the exit code (SIGINT 130, SIGTERM 143, stdin end 0, stdin close 0).
- **Cleanup runs once and can never hang or crash the exit** — Two triggers in a row -> stopAll called once and exit called once.
- **Real registry test proves owned emulators get SIGTERM before exit** — A test starts two fake children through a real EmulatorProcessRegistry, fires a trigger, and asserts both received SIGTERM and that exit had not yet been called at that moment.
- **main.ts installs cleanup on one registry without disturbing the MCP stream** — src/interface/main.ts contains one `new EmulatorProcessRegistry(` and one installExitCleanup call receiving that instance.

**Done when** — The installExitCleanup function in src/interface/exit-cleanup.ts, installed in main.ts, with exit-cleanup.test.ts passing under npm run check. Every check under *How to verify* passes its bar.

**Depends on** — Add tracked emulator process registry

**Guards**

- g4: cleanup failures are logged with console.error only; nothing is written to stdout.

**Rollback** — Remove the installExitCleanup call and the registry construction from main.ts and delete exit-cleanup.ts; device_boot must then not be registered.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

**Each stop trigger runs Cleanup first and exits with the right code** (`every-trigger-cleans-then-exits`, minimum score 8)

SIGINT, SIGTERM, stdin 'end' and stdin 'close' each call registry.stopAll() and only afterwards call exit, with code 130, 143, 0 and 0 respectively. 8 = all four triggers tested for order and code; 10 = the order is asserted by a recorded call sequence, not by two independent 'was called' checks.

Pass criteria:
- exit-cleanup.test.ts has a case per trigger asserting the exit code (SIGINT 130, SIGTERM 143, stdin end 0, stdin close 0).
- Each case asserts exit was not called until the fake stopAll promise resolved.
- With a fake registry whose stopAll resolves immediately (zero tracked processes), exit follows without waiting for the hard cap.

Failure examples:
- exit is called synchronously in the handler right after starting stopAll, so the process dies before any emulator is signalled.
- Only stdin 'end' is handled; a client that destroys the pipe emits only 'close' and the server hangs with a live emulator.
- Signals exit with code 0, hiding from the parent that the server was interrupted.

**Cleanup runs once and can never hang or crash the exit** (`cleanup-once-and-bounded`, minimum score 8)

Whatever the sequence of triggers, stopAll is called once and exit is called exactly once; a rejecting stopAll still exits, and a stopAll that never settles exits at the 10 s hard cap. 8 = double trigger, reject and hang tested with the injected timer; 10 = mixed triggers (stdin end then close, or SIGINT then SIGTERM) are tested and the first trigger's exit code wins.

Pass criteria:
- Two triggers in a row -> stopAll called once and exit called once.
- stopAll rejecting -> exit still called, and the error is reported via console.error only.
- stopAll never resolving -> exit called when the injected timer reaches 10 s, not before.
- When stopAll resolves quickly, the hard-cap timer is cancelled (no exit call or pending timer afterwards).

Failure examples:
- stdin emits 'end' then 'close' (the normal case) and each schedules its own exit, so exit is called twice or a second stopAll runs.
- The async handler is attached without `void`/catch, so a stopAll rejection becomes an unhandled rejection and Node exits with code 1 before cleanup finishes.
- The hard-cap timer is left running after a clean stop and keeps the process alive for 10 s.

**Real registry test proves owned emulators get SIGTERM before exit** (`owned-processes-signalled-before-exit`, minimum score 8)

At least one test wires installExitCleanup to a real EmulatorProcessRegistry built on a fake spawn and shows every started child is signalled before exit is called, and that cleanup acts only through the registry. 8 = two children both receive SIGTERM before exit; 10 = exit is additionally shown to wait for the children's 'exit' events.

Pass criteria:
- A test starts two fake children through a real EmulatorProcessRegistry, fires a trigger, and asserts both received SIGTERM and that exit had not yet been called at that moment.
- exit-cleanup.ts calls nothing but registry.stopAll() to stop processes: no process.kill, no `adb emu kill`, no pkill, no scan of running emulators.
- The registry parameter is typed structurally as something with stopAll(): Promise<void>.

Failure examples:
- Only a fake registry is used in tests, so a mismatch between stopAll's real behaviour and the handler (e.g. exit before SIGTERM is delivered) is never seen.
- Cleanup runs `adb emu kill` for every emulator in `adb devices`, stopping emulators the server did not start.
- The test asserts SIGTERM was sent 'eventually' but not that it preceded exit.

**main.ts installs cleanup on one registry without disturbing the MCP stream** (`composition-root-wiring`, minimum score 7)

main.ts creates exactly one EmulatorProcessRegistry for the process and passes it, the real process, process.stdin and process.exit to installExitCleanup, while exit-cleanup.ts itself touches no globals and does not interfere with the stdio transport. 8 = wired and injectable; 10 = the policy and the SIGKILL limitation are both documented where a user will find them.

Pass criteria:
- src/interface/main.ts contains one `new EmulatorProcessRegistry(` and one installExitCleanup call receiving that instance.
- exit-cleanup.ts does not reference `process.` directly; signals, stdin, exit and the timer all arrive as parameters.
- The stdin listeners are only 'end'/'close'; no 'data' listener, resume(), pause() or read on stdin is added, and nothing is written to stdout.
- decisions.md states the Ownership and Cleanup policy (server-started emulators stopped on exit, disconnect and boot timeout; others never touched) and docs/onboarding-setup.md describes the SIGKILL limitation and that the next device_boot reuses the surviving emulator.

Failure examples:
- installExitCleanup calls process.exit and process.on directly, so the unit test has to mock globals or would kill the test runner.
- A stdin 'data' listener or resume() is added to detect disconnects, consuming bytes the MCP transport needs.
- The registry is created inside installExitCleanup, so the next phase cannot pass the same instance to the boot adapter.

Healer hint: Most likely stdin 'end' followed by 'close' triggers cleanup or exit twice, or exit is not awaited behind stopAll; guard with a single 'started' flag that remembers the first exit code and call exit only in the finally of the awaited stopAll or the hard-cap timer.

</details>

### Phase 7 — Connect boot and status tools to MCP server

Technical ID: `connect-lifecycle-tools` · Device Automation · interface layer · medium blast radius

**Goal** — Expose the two Device Lifecycle tools over the MCP stdio server: a client calls device_boot or device_status with { device: "<AVD name or serial>" } and receives the Tool Result envelope with that Device ({ device: DeviceDto }).

**Why** — Until the tools are registered and the real adapter is wired in the program's entry point, nothing built so far is reachable by an agent. Both tools take the same argument and are registered in the same file with the same pattern, and device_status is what a client uses after a boot request times out on its side, so they are shipped and smoke-tested together.

**Changes**

- Add bootDevice: BootDevice and getDeviceStatus: GetDeviceStatus to ServerDeps in src/interface/mcp/server.ts.
- Register device_boot: server.registerTool('device_boot', { description, inputSchema: { device: z.string() } }, async (args, extra) => toMcpContent(await deps.bootDevice.execute({ device: args.device }, { signal: extra.signal }))). This is the first zod import in src. Keep the schema permissive (a plain string) so malformed identifiers are rejected by DeviceId.parse inside the use case and come back as INVALID_ARGUMENT in the envelope.
- Register device_status the same way: inputSchema { device: z.string() }, handler -> toMcpContent(await deps.getDeviceStatus.execute({ device: args.device })).
- DECIDED behaviour for long boots: device_boot BLOCKS until Boot Completion or the 120 s boot timeout (no return-early mode, no progress notifications). Many clients stop waiting after 60 s; when that happens the SDK aborts extra.signal, the server stops polling and leaves the emulator running and tracked; calling device_boot again for the same device is idempotent and waits for that same emulator. Say this in the tool description ('may take up to 120 s; if your client times out, call device_boot again or device_status — a second emulator is never started') and append the decision to decisions.md.
- In src/interface/main.ts build an AndroidEmulatorBooter with the registry instance that exit cleanup already uses (adbPath 'adb', emulatorPath 'emulator', commandTimeoutMs 30_000, bootTimeoutMs 120_000, pollIntervalMs 1_000, real sleep and clock), a BootDevice and a GetDeviceStatus over the existing catalogs, and pass both to createServer. Timeouts stay hard-coded constants.
- Update server.test.ts (InMemoryTransport + real SDK Client, stub use cases): the tool-name list is now ['device_list', 'device_boot', 'device_status']; each new tool returns the JSON envelope; a failure envelope sets isError; an aborted device_boot request passes an aborted signal to the use case; a call with a missing or non-string device argument returns the SDK's plain-text 'Input validation error' (pinned by a test and noted in decisions.md as the one case that is not the envelope).
- Run npm run check.
- Manual smoke run on the real Medium_Phone_API_36.1 AVD, recorded in discoveries.md: start the server from an MCP client; device_list (shutdown) -> device_status (shutdown) -> device_boot (returns state booted, id emulator-<port>) -> device_status by name and by serial (booted) -> device_boot again (returns at once, no second emulator) -> device_status with an unknown name (DEVICE_NOT_FOUND) -> disconnect the client; confirm with `adb devices` and the process list that the emulator is gone and the server exited. Repeat once ending with Ctrl-C (SIGINT). Repeat once with an emulator started by hand beforehand and confirm it is still running after the server exits.
- Mark the 'child survival on server exit' blocker resolved in blockers.md with what the smoke run observed. If the smoke run shows the emulator surviving or the server hanging, do not patch around it here: record it and ask for a replan.

**Files / areas**

- `src/interface/mcp/server.ts`
- `src/interface/mcp/server.test.ts`
- `src/interface/main.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`
- `docs/roadmaps/emulator-mcp/discoveries.md`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**

- **Both tools are listed and return the Tool Result envelope over a real client** — server.test.ts asserts the tool-name list equals ['device_list', 'device_boot', 'device_status'].
- **Schema is permissive; identifier rules and logic live in the use case** — inputSchema for both tools is { device: z.string() } with no regex, min length or refine.
- **A cancelled device_boot request aborts the wait, not the emulator** — A test starts device_boot against a stub use case that stays pending, cancels or times out the client request, and asserts the signal the stub received is now aborted.
- **The boot adapter and exit cleanup use the same registry instance** — src/interface/main.ts still contains exactly one `new EmulatorProcessRegistry(`, and that variable is passed both to installExitCleanup and to AndroidEmulatorBooter.
- **Smoke run on the real AVD is recorded with observations, including no orphans** — The record shows the sequence device_list (shutdown) -> device_status (shutdown) -> device_boot (state booted, id emulator-<port>) -> device_status by name and by serial -> second device_boot (returned at once, still one emulator) -> device_status unknown name (DEVICE_NOT_FOUND), with the returned values.

**Done when** — The MCP server in src/interface/mcp/server.ts listing device_list, device_boot and device_status, proven by server.test.ts passing under npm run check. Every check under *How to verify* passes its bar.

**Depends on** — Add boot device use case, Add device status use case, Add Android emulator boot adapter, Add emulator cleanup on server exit

**Guards**

- g4: main.ts and server.ts log only through console.error; tool results go out only through the MCP transport.

**Rollback** — Remove the two registrations and the three constructions from main.ts, and restore the tool-name assertion to ['device_list']; exit cleanup can stay.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

**Both tools are listed and return the Tool Result envelope over a real client** (`lifecycle-tool-contract`, minimum score 8)

Through the real SDK Client the server lists device_list, device_boot and device_status, each new tool takes { device: string } and returns the use case's envelope as JSON, with isError set on failure. 8 = success and failure envelope tested for both tools; 10 = the device_boot description tells an agent what to do when its own client times out.

Pass criteria:
- server.test.ts asserts the tool-name list equals ['device_list', 'device_boot', 'device_status'].
- For each new tool a test calls it with { device: 'x' }, parses the returned text as JSON and gets the stub use case's { ok:true, device } unchanged; a stub failure envelope comes back with isError true and the same code/message/hint.
- A test asserts the stub use case received exactly { device: 'x' }.
- The device_boot description states it may take up to 120 s and that after a client timeout the agent should call device_boot again or device_status, and that a second emulator is never started; the blocking decision is in decisions.md.

Failure examples:
- isError is set from a thrown exception only, so an {ok:false} envelope is returned as a successful tool call.
- The handler re-shapes the envelope (e.g. returns only the device), so device_boot and device_list answer in different formats.
- The description says just 'Boots a device', leaving an agent to assume a 60 s client timeout means failure and to retry blindly.

**Schema is permissive; identifier rules and logic live in the use case** (`validation-stays-in-use-case`, minimum score 7)

The zod schema is a plain z.string() and each handler only forwards to its use case and converts the result, so a malformed identifier returns INVALID_ARGUMENT in the envelope and the one non-envelope case (missing or non-string argument) is pinned. 8 = thin handlers plus the pinned SDK error; 10 = an end-to-end test with the real use case shows an option-like identifier ('-wipe-data') returning INVALID_ARGUMENT.

Pass criteria:
- inputSchema for both tools is { device: z.string() } with no regex, min length or refine.
- Each handler body is one forwarding expression: no state check, no DeviceId.parse, no try/catch building its own error, no catalog or registry access.
- A test calls each tool without `device` (or with a number) and asserts the SDK's plain-text 'Input validation error' response; decisions.md notes this as the single case that is not the envelope.
- server.ts imports use case types only; AndroidEmulatorBooter and EmulatorProcessRegistry are constructed only in main.ts.

Failure examples:
- A regex is added to the zod schema 'for safety', so a bad identifier returns the SDK's plain-text error instead of the INVALID_ARGUMENT envelope and the two validators can drift.
- The handler checks device state and skips the use case for booted devices, duplicating the idempotency rule in the interface layer.
- The missing-argument behaviour is left untested, so an SDK upgrade could change it silently.

**A cancelled device_boot request aborts the wait, not the emulator** (`abort-signal-reaches-use-case`, minimum score 7)

The device_boot handler passes the request's extra.signal to BootDevice.execute so that a client that gives up stops the server's polling. 8 = a test cancels an in-flight request and the stub observes an aborted signal; 10 = the test uses the real client cancellation path rather than calling the handler directly.

Pass criteria:
- A test starts device_boot against a stub use case that stays pending, cancels or times out the client request, and asserts the signal the stub received is now aborted.
- The handler passes { signal: extra.signal } as the second argument to bootDevice.execute.
- No code in server.ts or main.ts reacts to the abort by stopping an emulator.

Failure examples:
- The handler ignores `extra`, so after the client times out the server keeps polling for the full 120 s and then stops the emulator on boot timeout.
- The test passes a pre-aborted AbortSignal straight to the stub, proving nothing about the SDK wiring.
- A new AbortController is created in the handler and never linked to extra.signal.

**The boot adapter and exit cleanup use the same registry instance** (`one-registry-shared`, minimum score 8)

main.ts builds the AndroidEmulatorBooter with the very registry object that installExitCleanup received, with the decided constants, so every emulator device_boot starts is one that exit cleanup will stop. 8 = single shared instance and correct constants; 10 = the constants are named and the wiring order makes the sharing obvious at a glance.

Pass criteria:
- src/interface/main.ts still contains exactly one `new EmulatorProcessRegistry(`, and that variable is passed both to installExitCleanup and to AndroidEmulatorBooter.
- The booter is built with adbPath 'adb', emulatorPath 'emulator', commandTimeoutMs 30_000, bootTimeoutMs 120_000, pollIntervalMs 1_000, real sleep and clock; no environment variable or CLI flag overrides them.
- BootDevice and GetDeviceStatus are built over the same catalogs array device_list already uses, and all three are passed to createServer.
- installExitCleanup is called before the server starts accepting requests.

Failure examples:
- A second `new EmulatorProcessRegistry()` is created next to the booter, so booted emulators are tracked in a registry that exit cleanup never sees and are orphaned on disconnect.
- bootTimeoutMs is passed as 120 (seconds) so every boot times out almost at once.
- GetDeviceStatus is given a new catalog list, so device_status and device_list can disagree.

**Smoke run on the real AVD is recorded with observations, including no orphans** (`real-emulator-smoke-evidence`, minimum score 7)

discoveries.md records the manual run on Medium_Phone_API_36.1 step by step with what was actually observed, covering idempotent re-boot, Cleanup on disconnect and on SIGINT, and that a hand-started emulator is left alone. 8 = all three runs recorded with outcomes; 10 = each cleanup claim quotes the `adb devices` / process-list output seen afterwards.

Pass criteria:
- The record shows the sequence device_list (shutdown) -> device_status (shutdown) -> device_boot (state booted, id emulator-<port>) -> device_status by name and by serial -> second device_boot (returned at once, still one emulator) -> device_status unknown name (DEVICE_NOT_FOUND), with the returned values.
- After client disconnect: the record states `adb devices` no longer lists the serial, no emulator/qemu process remains, and the server process exited. The same is recorded for a run ended with Ctrl-C.
- A third run with an emulator started by hand beforehand records that it was still running after the server exited.
- blockers.md marks 'child survival on server exit' resolved citing these observations; if any run showed a surviving emulator or hung server, it is recorded and a replan requested instead of a workaround in code.

Failure examples:
- Only the happy path is recorded ('boot works'); the disconnect, SIGINT and foreign-emulator runs are skipped as covered by unit tests.
- Cleanup is judged by the emulator window closing, without checking `adb devices` and the process list for a surviving qemu process.
- The smoke run showed the server hanging on disconnect and a process.exit was added in server.ts to paper over it without a replan.

Healer hint: Most likely main.ts builds a second registry for the booter or the handler drops extra.signal; pass the existing registry variable into AndroidEmulatorBooter and forward { signal: extra.signal }, then re-run the disconnect smoke check.

</details>

## Discovery findings

| Area | Finding | File | Implication |
|---|---|---|---|
| domain errors | ErrorCode is exactly 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT'. DomainError: constructor(code: ErrorCode, message: string, hint?: string). COMMAND_FAILED and INVALID_ARGUMENT are in the union but not in spec section 25's list. | src/domain/shared/errors.ts | Add DEVICE_NOT_FOUND and DEVICE_NOT_BOOTED (DEVICE_BUSY only if emitted) to this one union, in the phase whose tool first emits each. There is no spec code for 'emulator binary missing' or 'emulator exited early'; use COMMAND_FAILED or record a decision to add one. src/domain/shared/errors.test.ts may enumerate codes. |
| domain Device / DeviceId / DeviceCatalog | Device = { id: DeviceId; platform: 'android'\|'ios'; name: string; state: 'booted'\|'shutdown'\|'offline'; type: 'emulator'\|'simulator' }, readonly plain type. DeviceId.parse uses /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/ and throws DomainError('INVALID_ARGUMENT'): a leading '-' is rejected, empty and spaces rejected, no length bound. DeviceCatalog is a single-method port: listDevices(): Promise<Device[]>. No find-by-id/name method and no lifecycle port exist. | src/domain/device/device-id.ts | The state union already covers booted/offline/shutdown. Resolving 'name or serial -> Device' must be built over listDevices(); DEVICE_NOT_FOUND comes from that lookup. The leading '-' guard for `emulator -avd <name>` holds if the name goes through DeviceId.parse. A lifecycle port (boot/shutdown) must be a separate small port per the 'ports split by capability' decision. |
| application envelope and DTO | tool-result.ts exports ToolFailure, ToolSuccess<T>, ToolResult<T>, ok(data), fail(code, message, hint?), toFailure(thrown). toFailure maps DomainError to its code and any other thrown value to COMMAND_FAILED (no stack). list-devices.ts exports DeviceDto {id,platform,name,state,type} and class ListDevices(catalogs: readonly DeviceCatalog[]) with execute(): Promise<ToolResult<{devices: DeviceDto[]}>>; toDeviceDto is module-private. | src/application/list-devices.ts | New use cases should copy the class + execute() + try/catch -> toFailure shape and return ToolResult<{device: DeviceDto}>. toDeviceDto must be exported or moved to a shared application module rather than duplicated. |
| CommandRunner contract | run(command: string, args: readonly string[], options: { readonly timeoutMs: number }): Promise<CommandOutput {exitCode, stdout, stderr}>. NodeCommandRunner spawns with shell:false, stdio ['ignore','pipe','pipe'], buffers output, SIGKILLs on timeout and rejects DomainError('COMMAND_TIMEOUT'), maps ENOENT to CommandNotFoundError(command), resolves non-zero exits. No detached mode, no handle/pid, no streaming, no abort signal. Nothing in src supports a long-running process. | src/infrastructure/command/node-command-runner.ts | The Emulator Process needs a new infrastructure mechanism (spawner + registry) alongside CommandRunner, mirroring its conventions: shell:false, argument array, ENOENT -> typed not-found error, hand-written fake next to it. Record the amendment to the 'every external program runs only through the Command Runner' decision explicitly. Short commands (getprop, emu kill, devices) keep using run(). |
| FakeCommandRunner limits | FakeCommandRunner scripts ONE fixed response per exact (command, args) key via respondWith / failNotFound / failTimeout, records calls, rejects unscripted commands. It cannot return a sequence of different outputs for the same command. No fake timer or clock abstraction exists in the repo. | src/infrastructure/command/fake-command-runner.ts | Boot polling tests need the same command to answer differently over time (offline -> empty -> 1). Plan a sequenced-response extension of the fake with its own test, plus an injectable sleep/clock so the polling loop and boot timeout are testable without real waiting. |
| AndroidDeviceCatalog: binaries, timeouts, state and id rule | AndroidDeviceCatalogConfig { adbPath; emulatorPath; commandTimeoutMs }. main.ts hard-codes 'adb', 'emulator', 30_000. Running devices come from `adb devices -l` filtered to 'emulator-' serials; state = adbState === 'device' ? 'booted' : 'offline'. name = `adb -s <serial> emu avd name`, falling back to the serial. Shut-down devices = `emulator -list-avds` names not among running names. A missing emulator binary yields an empty AVD list silently; missing adb throws ADB_NOT_FOUND. commandFailed and the adb() wrapper are private to the class. | src/infrastructure/android/android-device-catalog.ts | 'booted' in the catalog means only 'adb state is device', NOT sys.boot_completed=1; device_boot/device_status must decide whether Boot Completion refines that state, or device_list and device_status can disagree during late boot. The private adb() wrapper and commandFailed helper will be needed by a second Android adapter: extract them into a shared infrastructure/android helper. A missing emulator binary must surface as an error for device_boot. |
| fixtures and parser | Fixtures exist for adb devices -l (booted/booting/no-device), adb emu avd name (CRLF + OK; unknown serial empty), adb/emulator version, emulator -list-avds. There are NO fixtures for `emulator -avd` output, getprop sys.boot_completed, or `adb emu kill`. Parsers are pure functions in adb-devices-parser.ts. | src/infrastructure/android/__fixtures__ | A capture step must produce the missing fixtures (boot_completed while offline / before 1 / after 1, emu kill success and unknown serial, emulator launch output, launch failure when the AVD is already running). New parsers follow the pure-function-plus-fixture convention; expect CRLF in `adb emu` output. |
| MCP tool registration and wiring | server.ts exports ServerDeps { readonly listDevices: ListDevices } and createServer(deps); the tool is registered with server.registerTool('device_list', { description, inputSchema: {} }, async () => toMcpContent(await deps.listDevices.execute())). toMcpContent returns text content with JSON.stringify(result) plus isError on failure. No file in src imports zod yet (zod 4.6.5 is a dependency). server.test.ts uses InMemoryTransport + a real SDK Client and asserts the tool-name list equals ['device_list']. | src/interface/mcp/server.ts | Add the use cases to ServerDeps and register each with a zod raw shape (inputSchema: { device: z.string() }); first zod usage. The exact tool-name list assertion must be updated in the same phase. Handler = args -> use case -> toMcpContent. |
| MCP SDK 1.31.0: validation failure shape | registerTool(name, { title?, description?, inputSchema?, outputSchema?, annotations? }, cb). On schema rejection the SDK returns {content:[{type:'text', text:'Input validation error: ...'}], isError:true} — plain text, NOT the {ok:false,error:{...}} envelope. The same catch wraps any exception thrown by a handler. | node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js | Keep the zod schema permissive (z.string()) and validate via DeviceId.parse inside the use case so INVALID_ARGUMENT comes back in the envelope; pin the missing/wrong-typed argument behaviour with a server test and document that it yields the SDK's plain-text error (or record a decision). |
| MCP SDK 1.31.0: request timeout vs a blocking boot | DEFAULT_REQUEST_TIMEOUT_MSEC = 60000; resetTimeoutOnProgress defaults to false and only the CLIENT can enable it. The tool handler's `extra` argument provides signal: AbortSignal (aborted on client cancellation) and sendNotification. Other MCP clients set their own timeouts. | node_modules/@modelcontextprotocol/sdk/dist/esm/shared/protocol.js | A device_boot that blocks up to 120 s exceeds a default TS-SDK client's 60 s timeout and the server cannot force a reset. The plan must either return early and let device_status poll, or block but stay safe when the client gives up (stop waiting on extra.signal, keep the emulator tracked, make a repeated device_boot idempotent). Record the decision. Test Clients also time out at 60 s unless a timeout option is passed. |
| process exit / signal handling | No signal or exit handling exists in src (no process.on at all). main.ts only does main().catch(...) with console.error and process.exit(1). StdioServerTransport does not listen for stdin 'end'/'close'; today the server exits only because the event loop drains when the client closes the pipe. | src/interface/main.ts | Cleanup-on-exit is new work in main.ts (composition root) calling into the infrastructure registry. A live emulator child with piped stdio keeps the event loop alive after stdin closes, so the server would no longer exit on client disconnect: add an explicit stdin 'end'/'close' handler besides SIGINT/SIGTERM, and decide child.unref()/stdio handling. Keep handler logic in a testable function taking the registry. |
| guard g1/g2: no child_process or fs in domain and application | The no-restricted-imports rules cover test files under src/domain and src/application too. They do not restrict node:net, node:timers or node:process. | eslint.config.js | The process spawner, registry and ChildProcess types must live in src/infrastructure. Use cases reach boot/shutdown through a domain-level port; application tests must use inline fake ports, not fakes imported from infrastructure. Port probing and process.on belong in infrastructure/interface by convention. |
| guard g3/g4: infrastructure must not import interface; console.error only | typescript-eslint recommendedTypeChecked is on (no-floating-promises, no-misused-promises). tsconfig strict + noUncheckedIndexedAccess; module NodeNext so relative imports need '.js'. npm run check = typecheck && lint && test. Vitest only includes src/**/*.test.ts. No git hooks or CI exist; the check is run by hand. | eslint.config.js | Signal handlers and child 'exit' listeners calling async cleanup must use `void promise` or explicit catch. Emulator stdout/stderr must never reach the server's stdout: 'ignore' or pipe-and-drain, log only via console.error. main.ts injects the registry. Each phase's verification runs `npm run check` explicitly. |
| spec: device_boot / device_status / device_shutdown | docs/emulator_mcp.md gives NO input or output JSON shape for the three tools. device_boot: `emulator -avd <name>` then wait on `adb -s <serial> shell getprop sys.boot_completed` = 1. device_shutdown: `adb -s <serial> emu kill`. device_status appears only as a name in the tool list and Milestone 2. Section 26 timeouts: boot_ms 120000, command_ms 30000. Section 25 lists DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, DEVICE_BUSY. | docs/emulator_mcp.md | Input names and output shapes are the plan's to define and record (e.g. input { device: string } accepting name or serial; output { device: DeviceDto }), since every later tool inherits the device-argument convention. `shell getprop` passes only fixed arguments, so the open shell-quoting blocker does not apply. |
| local Android SDK: emulator flags (read-only probe) | adb and emulator are on PATH; `emulator -list-avds` prints exactly Medium_Phone_API_36.1; no device is running. `emulator -help-port`: '-port <port>' forces the console port; it must be an even integer between 5554 and 5584, port+1 is reserved for adb, and if either is in use the emulator fails to start. Flags present: -port, -no-window, -no-boot-anim, -no-audio, -no-snapshot-save, -read-only (allows multiple instances on one AVD), -delay-adb. Node is v24.21.0. |  | Choosing the lowest free even port in 5554..5584 and passing -port makes the serial (emulator-<port>) known up front; a collision makes the emulator exit early, which must be detected as an early child exit rather than a boot timeout. Do not pass -read-only. Nothing was booted, so the five lifecycle blockers still need a real capture. |
| project memory state | blockers.md holds six open lines (five lifecycle, one adb shell quoting). decisions.md has nine binding lines including the Command Runner rule and 'an error code is added only by the tool that first emits it'. | docs/roadmaps/emulator-mcp/decisions.md | The plan needs explicit steps that resolve the five lifecycle blockers and record decisions for: the long-running spawn mechanism (amending the Command Runner decision), block-vs-poll, boot-when-running behaviour, Ownership/cleanup policy, and the tool input/output shapes. |

## Repo guards this plan works under

| What it enforces | When it fires | Defined in | Phases and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor import child_process or fs (any node:/bare/promises form). | on lint (npm run lint / npm run check) | `eslint.config.js` | Phase 2: the new port file and the errors.ts edit import only other src/domain modules — no child_process, fs, application or infrastructure imports; AbortSignal is a global type, not an import.; Phase 5: no file under src/domain is edited; the adapter only implements the existing port. |
| Files under src/application may not import from src/infrastructure or src/interface, nor import child_process or fs (any node:/bare/promises form). | on lint (npm run lint / npm run check) | `eslint.config.js` | Phase 2: boot-device.ts, find-device.ts, device-dto.ts and the test import only src/domain and src/application; the test uses fakes written inline instead of importing anything from infrastructure.; Phase 3: get-device-status.ts and its test import only src/domain and src/application; the fake catalog is written inline in the test. |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint / npm run check) | `eslint.config.js` | Phase 1: the parser and its test import only src/infrastructure/command types and node built-ins for reading fixtures; nothing from src/interface.; Phase 4: the registry imports only node:child_process and src/domain; nothing from src/interface.; Phase 5: the adapter imports src/domain, src/infrastructure/command, src/infrastructure/process and src/infrastructure/android only; nothing from src/interface. |
| console.log/info/debug/warn are lint errors everywhere; only console.error is allowed (stdout carries the MCP protocol). | on lint (npm run lint / npm run check) | `eslint.config.js` | Phase 1: no console.log/info/warn in the parser or its test.; Phase 4: no console.log/info/warn; emulator output is buffered, never printed.; Phase 5: no console.log/info/warn in the adapter or its tests; the emulator's stderr text travels only inside the DomainError message.; Phase 6: cleanup failures are logged with console.error only; nothing is written to stdout.; Phase 7: main.ts and server.ts log only through console.error; tool results go out only through the MCP transport. |

## Out of scope

- device_shutdown (use case, Android `adb emu kill` adapter, tool, DEVICE_NOT_BOOTED code) — moved to horizon 3 at the Alignment Preview to keep this horizon within the 7-phase ceiling; until then a server-started emulator is stopped only by boot timeout or server exit.
- App-management tools (app_install, app_uninstall, app_launch, app_terminate, app_clear_data, app_info) and the AppId value object — no test .apk or captured app-command output exists yet, and adding them would exceed the horizon's phase budget.
- iOS device lifecycle (simctl boot/shutdown/status) and the XCRUN_NOT_FOUND / SIMULATOR_NOT_FOUND codes — the brief defers everything iOS until Android lifecycle and process-management decisions are settled.
- Screen recording (screen_record_start/stop) — it is the second long-running-process consumer, but generalising the process registry for it now would be speculative; the registry is built only for the Emulator Process.
- Config loader / config file (spec section 26) — boot and command timeouts stay hard-coded constants for one more horizon; a loader is a separate deliverable with its own validation and tests.
- Per-device action queue / serialisation of concurrent tool calls — held until input and UI-dump tools exist; this horizon only guarantees that a second boot of the same AVD does not start a second instance.
- The `--check` self-diagnostic — explicitly deferred by the brief until lifecycle and process decisions are resolved.
- Input, UI and URL/permission tools (ui_tap, ui_swipe, ui_type, ui_press_key, ui_dump, ui_wait_for, ui_assert, open_url, set_permission) and the device-shell quoting probe — the adb shell quoting blocker stays open because no tool in this horizon sends agent text through the device shell.
- Screenshots and the artifact store — require binary stdout support in the Command Runner, which is a separate design question.
- Log tools (log_read, log_clear) — unrelated to lifecycle and not needed to prove boot or shutdown.
- Physical Android devices and AVD management (creating, deleting, wiping AVDs, cold-boot/snapshot options as tool parameters) — the spec's lifecycle tools cover only booting and stopping existing emulators.
- Surviving a SIGKILL of the server with guaranteed emulator cleanup (e.g. an external watchdog process) — not achievable in-process; the limitation is documented instead.
- Automated end-to-end tests against a real emulator in CI — the binding decision is fakes for automated gates plus a manual smoke run per horizon.
- MCP progress notifications / cancellation plumbing as a general feature — only examined to make the block-vs-poll decision for device_boot; a general long-running-tool framework is not built.
- Refactoring horizon 1 code beyond what the new tools require (e.g. renaming DeviceCatalog, reworking the Tool Result envelope) — binding decisions stand and unrelated cleanup is not part of this slice.
- device_shutdown (three phases: ShutdownDevice use case with a DeviceStopper port and the DEVICE_NOT_BOOTED code; Android adapter running `adb -s <serial> emu kill`, confirming the device is gone and forgetting it in the registry, built from a fresh capture of emu kill output and unknown-serial behaviour; device_shutdown tool registration) — held for horizon 3 by user decision. Until then an emulator started by the server is stopped only by server exit / client disconnect or by boot timeout.
- Capturing `adb emu kill` output and unknown-serial behaviour as fixtures — no consumer this horizon; it is the first step of the deferred shutdown adapter.
- Blocker 'emu kill behaviour and foreign emulators' stays open — resolved by the capture step inside the deferred shutdown adapter phase; the Ownership rule for device_shutdown on an emulator the server did not start is decided there (exit cleanup already never touches foreign emulators).
- DEVICE_NOT_BOOTED and DEVICE_BUSY error codes — held: a code is added only by the tool that first emits it; device_shutdown emits DEVICE_NOT_BOOTED, and the idempotent-boot decision means nothing emits DEVICE_BUSY.
- EmulatorProcessRegistry.findBySerial and list — no caller this horizon (the registry is keyed and looked up by AVD name); add when device_shutdown or another tool needs them.
- Refining 'booted' in AndroidDeviceCatalog with the Boot Completion check so device_list and device_status report 'offline' until sys.boot_completed=1 — no current consumer: only device_boot acts on a booted device and it waits for Boot Completion itself. Revisit when app/UI tools arrive.
- Return-early device_boot or MCP progress notifications to reset the client timeout — a simpler alternative exists: blocking plus abort-safe, idempotent re-call (and device_status) covers the 60 s client timeout; only the client can enable timeout reset anyway.
- Free-port probing with node:net and a lock against concurrent boots of different AVDs racing for one port — speculative: ports are chosen from `adb devices` and a collision surfaces as an early emulator exit with COMMAND_FAILED carrying the emulator's own stderr text.
- Dedicated error code for 'emulator binary not found' / 'emulator exited early' — held: spec section 25 has none; COMMAND_FAILED with the stderr tail and a hint is used.
- Logging the emulator's full stderr to the server's stderr or to a file — no consumer: only the bounded tail is needed to explain an early exit.
- Extracting a shared adb helper module for all Android adapters — held until a third adapter (shutdown) exists; this horizon only exports the catalog's existing helper.
- Launch flags as tool parameters (-no-window, -no-snapshot-save, cold boot), config loader for boot_ms/command_ms, external watchdog for SIGKILL of the server, generalising the registry for screen recording — no consumer this horizon.

## Success criteria

- Done and correct means all of the following are observable. (1) The MCP stdio server lists three tools — device_list (unchanged), device_boot, device_status — each new one taking { device: string } (Device name or adb serial) and returning {ok:true,device} or {ok:false,error:{code,message,hint}}. (2) device_boot on a shut-down Android emulator starts it through an argument array with no shell, on a console port chosen up front so the adb serial is known even when another emulator is running, waits for Boot Completion using the signal established by the real-emulator capture, and returns the Device with state 'booted' and its serial as id; a boot exceeding the 120 s boot timeout returns COMMAND_TIMEOUT and leaves no tracked or orphaned Emulator Process; an emulator that dies at startup returns COMMAND_FAILED with the real cause, not a timeout. (3) device_boot on a Device that is already booted or mid-boot waits for it and returns it — never a second emulator instance on the same AVD; if the client stops waiting, the emulator stays tracked and a repeated device_boot picks it up. (4) device_status returns the Device with the same Device State device_list reports (booted / offline / shutdown); an unknown device returns DEVICE_NOT_FOUND from both tools. (5) Emulator Processes started by the server are held in a process registry; on stdin close, SIGINT and SIGTERM each owned process is stopped and the server exits, proven by unit tests with fakes; emulators the server did not start are never touched; the SIGKILL limitation is documented. (6) ErrorCode gains only DEVICE_NOT_FOUND. (7) Every agent-supplied device identifier passes through the DeviceId value object before reaching a command line; emulator output never reaches the server's stdout. (8) Gates pass with no emulator running: strict tsc, ESLint including the layer-import rules, and Vitest unit tests using fakes and captured fixtures. (9) A documented manual smoke run on the real Medium_Phone_API_36.1 emulator succeeds: device_list -> device_boot -> device_status (booted) -> client disconnect, after which the emulator is gone and the server has exited. (10) Four lifecycle blockers (serial discovery, boot-finished signal, child survival on server exit, boot when already running) are resolved in place with a captured fact or recorded decision; 'emu kill behaviour' and 'adb shell quoting' stay open.
- Add boot completion parser from captured output: The parseBootCompleted function in src/infrastructure/android/boot-completed-parser.ts, with its test passing under npm run check against the fixture files captured from the real emulator.
- Add boot device use case: The BootDevice use case in src/application/boot-device.ts, with boot-device.test.ts passing under npm run check.
- Add device status use case: The GetDeviceStatus use case in src/application/get-device-status.ts, with get-device-status.test.ts passing under npm run check.
- Add tracked emulator process registry: The EmulatorProcessRegistry class in src/infrastructure/process/emulator-process-registry.ts, with its unit test passing under npm run check using a fake spawn function.
- Add Android emulator boot adapter: The AndroidEmulatorBooter adapter in src/infrastructure/android/android-emulator-booter.ts, with its unit test passing under npm run check against the captured fixtures.
- Add emulator cleanup on server exit: The installExitCleanup function in src/interface/exit-cleanup.ts, installed in main.ts, with exit-cleanup.test.ts passing under npm run check.
- Connect boot and status tools to MCP server: The MCP server in src/interface/mcp/server.ts listing device_list, device_boot and device_status, proven by server.test.ts passing under npm run check.

## Alignment preview

One redirect round. The first preview kept 5 phases (boot + exit cleanup) and deferred status and shutdown. An advisory critique raised five concerns; you chose "apply the fixes, add status" and "stop emulators on exit", so the phases were re-cut with: real-emulator capture first; exit cleanup built before the tool is reachable; the process registry trimmed to four operations and keeping the tail of the emulator's error output; `device_status` included; `device_shutdown` deferred. The refreshed 7-phase preview matched that redirect and was not put to a second vote or a second critique.

## Quality gate

Full path, one gate pass. The critic scored 11 dimensions: 9 passed, 0 blockers, 2 majors. No blocker screening or verification call was needed.

Healed (not re-scored — the gate runs once):
- **Undeclared dependency** — the boot use case read facts from the capture phase without declaring it; the redundant read-and-replan step was removed, the gate stays in Phase 1.
- **"Never a second emulator" under-tested** — the registry now reserves the emulator name before spawning and returns the existing handle to a second start; the overlapping-call test is required in Phases 4 and 5 instead of optional.

Accepted debt (minor, not healed):
- Phase 2 is the heaviest phase: besides the use case it adds the boot port, the device lookup, moves the DTO and edits the error codes, and touches the domain folder while labelled "application".
- Phase 7's "done" statement names only the unit test; the manual smoke run is checked through its rubric.
- Three glossary meanings, one assumption and two risks still mention `device_shutdown`, "five blockers" or a "3–5 phase" budget from before the re-scope.
- The out-of-scope list repeats `device_shutdown` and a few other items.
- Phases 2 and 3 carry no note for the console-logging lint rule (nothing in them logs).
- If the emulator binary is missing, shut-down devices are not listed, so `device_boot` reports DEVICE_NOT_FOUND before the "binary not found" path can run; the expected message for that case is not pinned.
- The MCP client used for the manual smoke run is not named.
- The critic read the plan only; it did not check paths on disk. Run `review` mode for a repo-grounded second opinion.

Verdict: passed after healing two majors.

## Cost

9 subagent calls against a stated budget of 8–10 (analysis, discovery, decomposition, preview critique, decomposition re-run after your redirect, rubrics, next-horizon brief, critic, healer). No patch calls, no verification call. No stage overran. Two deviations from the skill's letter, both to avoid re-typing large JSON: the re-decomposition, rubric and healer subagents wrote their output straight to scratch files, and the second preview critique was skipped.

## Full analysis

**Domain shape:** business — Consistent with vision.md and decisions.md: the slice models device lifecycle states, identity and ownership rules a QA engineer would name within the single Device Automation bounded context, even though one phase is process-management infrastructure.

| Term | Meaning |
|---|---|
| Device | An Android emulator known to the server, identified stably by its name (AVD name) and addressed by its adb serial while running. |
| Device Lifecycle | The set of state transitions a Device goes through — shutdown, booting (offline), booted — and the tools device_boot, device_status and device_shutdown that drive or report them. |
| Device State | The current lifecycle position of a Device as reported to the agent: booted, offline (booting) or shutdown. |
| Boot Completion | The observable signal that a booting Device is ready for use, established empirically for API 36.1 (e.g. sys.boot_completed = 1 once adb reports the device online). |
| Emulator Process | The long-running operating-system process started by device_boot for one AVD, which the server tracks from spawn until it exits. |
| Ownership | Whether an Emulator Process was started by this server (owned, and therefore subject to cleanup on server exit) or by someone else (foreign). |
| Cleanup | Stopping owned Emulator Processes on device_shutdown, on boot failure or timeout, and on server exit so that none is left orphaned. |
| Tool Result | The normalized envelope every tool returns — {ok:true,...} or {ok:false,error:{code,message,hint}} with a spec Error Code such as DEVICE_NOT_FOUND or DEVICE_NOT_BOOTED. |

**Assumptions**

- Horizon 1's code is the base and its contracts are extended, not rewritten: src/{domain,application,infrastructure,interface} layering, DeviceId value object, DeviceCatalog port, CommandRunner (argument array, no shell, mandatory timeout), ListDevices use case, Tool Result envelope in the application layer, tool registration pattern in src/interface/mcp/server.ts.
- The first phase is an empirical capture on the real emulator (Medium_Phone_API_36.1, API 36.1) of `emulator -avd` output, `getprop sys.boot_completed` during and after boot, `adb emu kill`, unknown-serial behaviour and `emulator -help` flags (-port, -no-window, snapshot flags), saved as fixtures; later phases are designed from those facts rather than from the spec's examples.
- Defensible default for serial discovery: the server chooses a free even console port and passes `-port`, so the serial (emulator-<port>) is known up front instead of discovered; this is a default to be confirmed or replaced by the capture phase.
- Defensible default for long-running processes: the run-to-completion CommandRunner contract stays untouched and a separate infrastructure process-spawner/registry mechanism (not a domain port, per the Command Runner decision) owns emulator children; it keeps the argument-array/no-shell rule and bounds boot with the boot timeout.
- Defensible default for boot semantics: device_boot blocks until Boot Completion or boot timeout (120 s per spec section 26), and booting an already-booted AVD returns the existing Device idempotently; if MCP client request timeouts make blocking unworkable the capture/SDK-reading phase switches to return-early-plus-device_status polling and records the decision.
- Defensible default for Ownership: emulators started by the server are tracked and shut down on server exit; device_shutdown may be used on any Android emulator the agent names explicitly (spec gives `adb emu kill` with no ownership caveat), but exit cleanup touches only server-started ones.
- Timeouts (boot_ms 120000, command_ms 30000) stay hard-coded constants wired in src/interface/main.ts; the config loader is not introduced this horizon.
- Device identity rule from decisions.md holds: Device.name (AVD name) is stable; id is the adb serial when running and the AVD name when shut down; lifecycle tools accept either and resolve through the existing catalog.
- Production quality bar per vision.md: unit tests with fakes are the automated gate, plus one manual smoke run on a real emulator, as decided in horizon 1.
- A real Android SDK with the Medium_Phone_API_36.1 AVD is available on the developer's machine for the capture and smoke phases, as it was in horizon 1.
- domainShape stays business with one bounded context (Device Automation) and a thin domain layer, per vision.md and decisions.md.
- Scope after the user's Alignment Preview choice: device_boot and device_status for Android plus Emulator Process tracking and exit cleanup; device_shutdown and app-management tools are not included.
- User-confirmed policy: emulators started by the server are stopped when the server exits or the client disconnects; emulators it did not start are never touched.

**Risks**

- Five open blockers are factual unknowns (serial assignment, boot-finished signal on API 36.1, emu kill behaviour, child survival, already-running behaviour); if the capture phase contradicts the assumed defaults (e.g. `-port` unusable, sys.boot_completed unreliable), later phases need a replan.
- MCP client request timeouts may be shorter than a 120 s blocking boot; a blocking device_boot could be reported as failed by the client while the emulator keeps booting, leaving state the agent does not know about — the block-vs-poll decision must be made from the installed SDK's actual timeout/progress behaviour, not assumed.
- Tension with a binding decision: 'every external program runs only through the Command Runner: argument array, no shell, mandatory timeout'. An emulator process is long-running and cannot run to completion under a timeout. The decision is kept in spirit (argument array, no shell, bounded boot wait, single audited spawn site) but a second spawn mechanism is a new place agent input reaches a command line; it must not become an unaudited bypass, and the plan should record this as an explicit amendment/extension decision rather than a silent exception.
- Orphaned emulators: if the MCP client SIGKILLs the server, exit handlers do not run and a detached or even attached emulator may survive holding the AVD lock; this cannot be fully solved in-process and must be documented, with stale-instance handling on the next boot (already-running detection) as mitigation.
- Killing emulators on server exit could destroy a session the user wanted to keep, while leaving them running leaks processes; whichever Ownership policy is chosen is a behaviour users will notice, and shutting down emulators the server did not start risks destroying a developer's manually opened emulator.
- Port selection races: choosing a free console port and passing `-port` can collide with another emulator starting concurrently, or two concurrent device_boot calls for the same AVD can race since no per-device action queue exists yet.
- Boot Completion false positives/negatives: sys.boot_completed may read 1 before the device is usable, or adb may return errors/empty output while offline; misclassifying those as failures or successes breaks every later tool that assumes a booted device.
- Emulator launch failure modes outside the happy path (AVD lock already held, missing hardware acceleration, emulator binary not found, emulator exits immediately with non-zero code) must map to error codes; an unmapped early exit would surface as a 120 s timeout with a misleading COMMAND_TIMEOUT.
- Fakes prove command construction, not behaviour: process-lifecycle code (signals, exit handlers, child exit events) is notoriously hard to unit-test and may pass gates while failing on the real emulator; the manual smoke run is the only real check and is slow and environment-dependent (headless/CI machines cannot run it).
- Scope creep: a config loader, per-device action queue, `--check` diagnostic and app tools are all 'natural' additions here; absorbing any of them would exceed the 3-5 phase horizon.
- Shell-less spawn does not by itself make the AVD name safe: a name beginning with '-' would be parsed by the emulator binary as a flag; DeviceId already rejects a leading '-', and the launch path must rely on that validation rather than accept raw strings.
- state.md records discoveries.md as modified and uncommitted in the working tree; planning against memory files that differ from the last commit could miss or duplicate a fact.
