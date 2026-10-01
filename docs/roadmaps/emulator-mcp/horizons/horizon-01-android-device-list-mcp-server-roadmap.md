# Horizon 1 — Android device list over an MCP server

> A "horizon" is one small, reviewable slice of a larger project. This is the first slice of the `emulator-mcp` project. Later slices are planned one at a time, using the planning brief and the project memory files in `docs/roadmaps/emulator-mcp/`.

## 🎯 What are we trying to achieve?

Build the first working piece of `emulator-mcp`: a program an AI agent (for example Claude Code) can start and talk to over MCP — the Model Context Protocol, the standard way agents call external tools — in order to drive mobile emulators the way claude-in-chrome drives a browser. When this horizon is done, a real MCP client can call one tool, `device_list`, and get back the Android emulators on this machine. The project compiles under strict TypeScript, passes lint (including a rule that enforces the layering) and passes unit tests that need no running emulator.

## 🧠 Why does this change need to happen?

The repository holds only a product spec — no code. Before any of the two dozen tools in the spec (tap, type, screenshot, logs…) can be built, the project needs its skeleton and the decisions every tool will inherit: how layers depend on each other, how external commands such as `adb` are run safely, what shape every tool reply has, and how a tool is registered with MCP. Building one small read-only tool through all four layers proves those decisions on something cheap before they are copied twenty times.

## At a glance

- **Phases:** 6
- **Complexity:** Medium — small phases, but they set contracts every later tool copies
- **Main risk:** command injection — agent-supplied values reach `adb`/`xcrun` command lines, so safe command running (argument arrays, no shell, validated ids, timeouts) must be designed in now, not retrofitted
- **Quality target:** code follows DDD / SOLID / KISS / DRY, made checkable as: lint-enforced layer direction, one responsibility per module, no duplicated command-building or error-mapping, no speculative abstraction
- **Testing focus:** layer-import rule proven by failing scratch files; device-id validation; no-shell and timeout behaviour of the Command Runner; parsing of real captured `adb` output; the tool called through a real MCP client

---

## Order of work

```
Phase 1 — Add TypeScript project scaffold with layer lint rule
        ↓  (Phase 2 builds directly on this)
Phase 2 — Add domain model for device listing
        ↓  (Phase 3 builds directly on this)
Phase 3 — Add list devices use case with Tool Result
        ↓  (Phase 4 is independent of this one but needs earlier phases)
Phase 4 — Add Command Runner module
        ↓  (Phase 5 builds directly on this)
Phase 5 — Add Android device catalog using adb
        ↓  (Phase 6 builds directly on this)
Phase 6 — Add MCP stdio server exposing device_list
```

```mermaid
graph TD
  project_scaffold["Add TypeScript project scaffold with layer lint rule (project-scaffold)"]
  domain_model["Add domain model for device listing (domain-model)"]
  list_devices_use_case["Add list devices use case with Tool Result (list-devices-use-case)"]
  command_runner["Add Command Runner module (command-runner)"]
  android_device_catalog["Add Android device catalog using adb (android-device-catalog)"]
  mcp_server_device_list["Add MCP stdio server exposing device_list (mcp-server-device-list)"]
  project_scaffold --> domain_model
  domain_model --> list_devices_use_case
  project_scaffold --> command_runner
  domain_model --> command_runner
  command_runner --> android_device_catalog
  domain_model --> android_device_catalog
  list_devices_use_case --> mcp_server_device_list
  android_device_catalog --> mcp_server_device_list
  command_runner --> mcp_server_device_list
```

### Phase 1 — Add TypeScript project scaffold with layer lint rule

Technical ID: `project-scaffold` · bounded context: Device Automation · layer: cross-cutting · blast radius: medium

**Goal** — Create the empty but fully gated Node/TypeScript project that every later phase builds in: it compiles, lints, and runs unit tests, and the linter rejects imports that point the wrong way between the four source layers.

**Why** — The repository contains only docs, so nothing can be built or checked yet. The layer rule (domain must not import application, infrastructure or interface code, and so on outward) has to be enforced by a tool from the first commit, otherwise later phases can break it unnoticed.

**Changes**
- Create package.json: name `emulator-mcp`, `"type": "module"` (ESM), `bin: { "emulator-mcp": "dist/interface/main.js" }`, Node engine >=24, scripts `build` (tsc), `typecheck` (tsc --noEmit), `lint` (eslint .), `test` (vitest run) and `check` (typecheck + lint + test).
- Create tsconfig.json with `strict: true`, `noUncheckedIndexedAccess`, NodeNext module resolution, `rootDir: src`, `outDir: dist`.
- Create eslint.config.js (flat config) with typescript-eslint recommended type-checked rules plus an import-boundary rule (`import/no-restricted-paths` or eslint-plugin-boundaries) encoding: src/domain imports nothing from the other three; src/application imports only domain; src/infrastructure imports domain and application; src/interface may import all.
- Add a `no-console` lint rule allowing only `console.error`, because stdout is reserved for the MCP stdio protocol and all logging must go to stderr.
- Add a lint restriction forbidding `node:child_process` and `node:fs` imports inside src/domain and src/application.
- Create vitest.config.ts picking up `src/**/*.test.ts`, and add one trivial placeholder test so `npm test` is green.
- Create the four empty layer directories (each with a .gitkeep) and a .gitignore for node_modules and dist.
- Prove the boundary rule works: temporarily add a domain file importing from src/infrastructure, confirm `npm run lint` fails, then delete it; note this check in the phase's verification notes.
- Record the tooling defaults chosen (ESM, strict TS, Vitest, ESLint flat config, package/bin name `emulator-mcp`) as a decision the user can redirect.

**Files / areas**
- `package.json`
- `tsconfig.json`
- `eslint.config.js`
- `vitest.config.ts`
- `.gitignore`
- `src/domain/`
- `src/application/`
- `src/infrastructure/`
- `src/interface/`

**Inputs**
- EXTERNAL: tooling conventions decision (defaults assumed: ESM, strict TypeScript, Vitest, ESLint flat config + import-boundary rule, package/bin name emulator-mcp) — user may redirect

**How to verify**
- **Import-direction rule covers every forbidden edge (DDD)** — In eslint.config.js the boundary rule lists all forbidden edges: domain may import none of application/infrastructure/interface; application may not import infrastructure or interface; infrastructure may not import interface
- **Stdout is reserved for the MCP protocol** — A scratch source file containing `console.log('x')` makes `npm run lint` fail, while `console.error('x')` passes
- **Gates run clean and repeatably** — After deleting node_modules and dist, `npm install` then `npm run check` exits 0, and running `npm run check` a second time (after `npm run build`) still exits 0
- **Scaffold contains only what this horizon uses (KISS)** — package.json has no runtime `dependencies` yet and every devDependency is referenced by a script or a config file

**Done when** — `npm run check` (typecheck + lint + test) exits 0 on a fresh clone after `npm install`, and the lint step fails when a file in src/domain imports from src/infrastructure. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

| Check | Rule | Pass criteria | Failure examples | Min score |
|---|---|---|---|---|
| `layer-boundary-rule-complete` — Import-direction rule covers every forbidden edge (DDD) | Derived from the caller criterion 'The code must follow DDD': the lint configuration must mechanically reject every wrong-way import between src/domain, src/application, src/infrastructure and src/interface. 8 = all forbidden edges are rejected and one is demonstrated; 10 = each forbidden edge and the node:child_process / node:fs ban are individually demonstrated to fail lint. | In eslint.config.js the boundary rule lists all forbidden edges: domain may import none of application/infrastructure/interface; application may not import infrastructure or interface; infrastructure may not import interface<br>A scratch file in src/domain importing from src/infrastructure makes `npm run lint` exit non-zero, and a scratch file in src/application importing from src/infrastructure also fails; both scratch files are deleted afterwards and the check is recorded in the verification notes<br>A scratch file in src/domain or src/application importing `node:child_process` or `node:fs` (also tried as `child_process` / `fs` without the `node:` prefix) fails lint | Only the domain -> infrastructure edge is encoded and tested; application -> infrastructure or infrastructure -> interface imports pass lint unnoticed<br>The rule is written with path globs that do not match because the import resolver for TypeScript/NodeNext `.js` specifiers is not configured, so the rule silently never fires | 8 |
| `stdout-protection-lint` — Stdout is reserved for the MCP protocol | The linter must reject writes to stdout from source code, because stdout carries the MCP stdio protocol. This safeguard stays even though KISS might argue for a smaller lint config. 8 = console.log is rejected and console.error allowed; 10 = direct process.stdout.write is also restricted. | A scratch source file containing `console.log('x')` makes `npm run lint` fail, while `console.error('x')` passes<br>The no-console rule applies to all of src/ (not disabled for a whole layer or for test files by a broad override) | no-console is set to 'warn', so `npm run lint` still exits 0 with a console.log present<br>console.info / console.debug are left allowed; in Node they also write to stdout | 7 |
| `gates-repeatable-fresh-clone` — Gates run clean and repeatably | The check script must be a real, repeatable gate on a fresh clone. 8 = `npm install && npm run check` exits 0 twice in a row and fails on a type error; 10 = additionally a lockfile is committed and dist/ output never gets linted or tested. | After deleting node_modules and dist, `npm install` then `npm run check` exits 0, and running `npm run check` a second time (after `npm run build`) still exits 0<br>Introducing a deliberate type error in a file under src/ makes `npm run check` exit non-zero<br>tsconfig.json has `strict: true` and `noUncheckedIndexedAccess: true`, and package-lock.json is committed | After `npm run build`, eslint or vitest picks up files in dist/ and the second `npm run check` fails or runs tests twice<br>`check` chains the steps with `;` or runs them so that a failing typecheck does not make the script exit non-zero | 8 |
| `scaffold-no-speculation` — Scaffold contains only what this horizon uses (KISS) | Derived from the caller criterion 'KISS': the scaffold must add no tooling, dependency or source abstraction that no phase in this horizon uses. 8 = dependencies limited to TypeScript, ESLint (+ boundary plugin), Vitest and their types; 10 = every devDependency is traceable to a script or config line. | package.json has no runtime `dependencies` yet and every devDependency is referenced by a script or a config file<br>The four layer directories contain only a .gitkeep (plus the one placeholder test); no base classes, DI container, config loader or logger wrapper is added | A dependency-injection library, Prettier+Husky+commitlint stack or a `src/shared/utils` folder is added 'for later'<br>Both eslint-plugin-import and eslint-plugin-boundaries are installed but only one is used | 7 |

Fix hint if a check fails: Most likely the boundary rule only fires for the one edge that was tried — add a scratch-file check for each forbidden edge (and configure the TypeScript import resolver) until each fails lint.

</details>

### Phase 2 — Add domain model for device listing

Technical ID: `domain-model` · bounded context: Device Automation · layer: domain · blast radius: small

**Goal** — Describe, in pure domain code, everything device listing needs: a Device (an Android emulator or iOS simulator with an id, platform, name, state and type), the validated device id, the device catalog port — the small interface through which the application asks a platform 'which Devices exist?' — and the domain error type with the four error codes this horizon actually emits.

**Why** — The first tool, device_list, returns Devices, and every later tool targets one by device id. The catalog interface lets the application request Devices without knowing that adb or simctl is behind it, which is what allows iOS to be added later without touching the use case. A single domain error type with a known code is what lets every layer report failures the same way instead of leaking raw stack traces.

**Changes**
- Add an `ErrorCode` string-literal union in src/domain/shared/errors.ts containing only the codes this horizon emits: ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT. Note in the file comment that each later tool adds its own codes when it is built, drawing the names from spec section 25 (e.g. DEVICE_NOT_FOUND, ELEMENT_NOT_FOUND).
- Add a `DomainError` class in the same file carrying `code: ErrorCode`, `message`, and optional `hint`. Do not put the tool result envelope or any error-to-result conversion here — those belong to the application layer (next phase).
- Add `Device` as a readonly type: `id: DeviceId`, `platform: 'android' | 'ios'`, `name: string`, `state: 'booted' | 'shutdown' | 'offline'`, `type: 'emulator' | 'simulator'` (matches the spec section 5 output example, with state normalized to lowercase).
- Document on `Device.name` that it is the stable identity of a Device across boot: it does not change when the Device starts or stops, whereas `id` may (an Android emulator's id is its adb serial while running and its AVD name while shut down). For Android, `name` is the AVD name (the name of the emulator definition); for iOS it will be the simulator name. No platform-specific field is added.
- Add a `DeviceId` value object with a `parse(raw)` factory that rejects empty strings, strings starting with '-', and any character outside letters, digits, '.', '_', ':' and '-' by throwing DomainError(INVALID_ARGUMENT); this is the single place a device id is validated before it can reach a command line.
- Add the `DeviceCatalog` interface with exactly one method, `listDevices(): Promise<Device[]>`. Do not add boot, shutdown or status methods — those ports are created by the phases that consume them.
- Write unit tests for DeviceId acceptance (emulator-5554, a simulator UDID, Medium_Phone_API_36.1) and rejection (empty, leading dash, spaces, ';', '$'), and for DomainError carrying its code, message and hint.

**Files / areas**
- `src/domain/shared/errors.ts`
- `src/domain/shared/errors.test.ts`
- `src/domain/device/device.ts`
- `src/domain/device/device-id.ts`
- `src/domain/device/device-catalog.ts`
- `src/domain/device/device.test.ts`

**Inputs**
- docs/emulator_mcp.md section 5 (device_list output example)
- docs/emulator_mcp.md section 25 (error code names)

**How to verify**
- **Domain code depends on nothing outside itself (DDD)** — Every import statement in src/domain/** resolves to another file in src/domain (no node: modules, no npm packages, no other layer)
- **Device id validation closes the command-line injection paths** — Tests show `emulator-5554`, a simulator UDID and `Medium_Phone_API_36.1` are accepted
- **Only the port and error codes this horizon uses (KISS / interface segregation)** — DeviceCatalog declares exactly one method, `listDevices(): Promise<Device[]>`
- **Device identity rule is stated and typed** — All Device fields are readonly and platform/state/type are string-literal unions with lowercase values (`booted`, `shutdown`, `offline`)

**Done when** — The src/domain module (shared error codes with DomainError, plus the Device model with DeviceId and the single-method DeviceCatalog interface) passing its unit tests, with no imports outside src/domain. Every check under *How to verify* passes its bar.

**Depends on** — Add TypeScript project scaffold with layer lint rule

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

| Check | Rule | Pass criteria | Failure examples | Min score |
|---|---|---|---|---|
| `domain-purity` — Domain code depends on nothing outside itself (DDD) | Derived from the caller criterion 'DDD': files under src/domain must be pure domain code with no technical or outer-layer concern. 8 = no imports outside src/domain and no envelope/CLI concepts; 10 = additionally the doc comments use only domain vocabulary (Device, device id, catalog) except where the Android/iOS id rule is explained. | Every import statement in src/domain/** resolves to another file in src/domain (no node: modules, no npm packages, no other layer)<br>errors.ts contains no Tool Result envelope, no `ok` field and no error-to-result conversion function<br>Device has exactly the fields id, platform, name, state, type — no adb-specific or simctl-specific field such as `serial` or `avdName` | A `toJSON()` / `toToolResult()` helper is added to DomainError 'for convenience', pulling the application envelope into the domain<br>Device gains an optional `avdName` field instead of using `name`, leaking an Android concept into the shared model | 8 |
| `device-id-validation` — Device id validation closes the command-line injection paths | DeviceId.parse is the single gate before a device id can reach a command line; it must reject every unsafe shape. This safeguard is NOT to be simplified away in the name of KISS. 8 = whitelist enforced on the whole string with the listed accept/reject tests; 10 = also covers newline, embedded whitespace, non-ASCII letters and a length bound, each with a test. | Tests show `emulator-5554`, a simulator UDID and `Medium_Phone_API_36.1` are accepted<br>Tests show empty string, a leading `-`, a space, `;`, `$`, and a string with a trailing newline (e.g. `emulator-5554\n`) are rejected with DomainError code INVALID_ARGUMENT<br>A DeviceId cannot be obtained without going through `parse` (no public constructor or exported cast that skips validation) | The regex is unanchored or uses `$` without accounting for a trailing newline, so `emulator-5554\n; rm -rf` or `abc\n` passes<br>The whitelist uses `\w`, which behaves as intended only by accident, and DeviceId is a plain `string` type alias so any string can be passed where a DeviceId is expected | 8 |
| `minimal-ports-and-codes` — Only the port and error codes this horizon uses (KISS / interface segregation) | Derived from the caller criteria 'SOLID' and 'KISS': the domain must expose only what device listing needs. 8 = DeviceCatalog has exactly one method and ErrorCode exactly four members; 10 = the file comment also says where later codes and ports come from. | DeviceCatalog declares exactly one method, `listDevices(): Promise<Device[]>`<br>ErrorCode contains exactly ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT<br>No class hierarchy of error subclasses, no aggregate/repository/domain-event scaffolding, and no boot/shutdown/status method anywhere in src/domain | All error codes from spec section 25 are added up front (DEVICE_NOT_FOUND, ELEMENT_NOT_FOUND, ...) though nothing emits them yet<br>A generic `DeviceDriver` interface with boot/shutdown stubs is sketched alongside DeviceCatalog | 8 |
| `stable-name-contract` — Device identity rule is stated and typed | The model must make the id-versus-name rule unmissable for the next developer. 8 = readonly Device with literal-union fields and the rule documented on `name`; 10 = the comment gives the concrete Android example (serial while running, AVD name while shut down). | All Device fields are readonly and platform/state/type are string-literal unions with lowercase values (`booted`, `shutdown`, `offline`)<br>The comment on `Device.name` states that `name` stays the same across boot while `id` may change<br>DomainError exposes `code`, `message` and optional `hint`, and a test asserts all three | `state` is typed as `string`, so `'Booted'` or `'device'` compiles<br>The id/name rule is only in the roadmap, not in the source comment, so a later phase treats `id` as stable | 7 |

Fix hint if a check fails: Most likely DeviceId's regex lets a trailing newline or unanchored suffix through — anchor it on the full string, add the newline/whitespace rejection tests, and make the type unconstructible except via parse.

</details>

### Phase 3 — Add list devices use case with Tool Result

Technical ID: `list-devices-use-case` · bounded context: Device Automation · layer: application · blast radius: small

**Goal** — Add the application-level operation behind the `device_list` tool: ask every configured device catalog for its Devices, merge them, and return one Tool Result — the one normalized shape every tool returns: either `{ ok: true, ...data }` or `{ ok: false, error: { code, message, hint? } }`.

**Why** — The MCP layer should only translate tool calls; the logic of combining catalogs and turning failures into error results belongs in one testable place. Accepting a list of catalogs means the iOS catalog can be plugged in later with no change here. The Tool Result envelope lives in the application layer because it is the return shape of use cases, not a domain concept; defining it once with the first use case prevents each tool from inventing its own error format.

**Changes**
- Add `ToolResult<T>` in src/application/tool-result.ts as a discriminated union on `ok`, and constructor helpers `ok(data)` and `fail(code, message, hint?)`, where `code` is the domain `ErrorCode`.
- Add a function `toFailure(unknown)` in the same file that turns a DomainError into the matching failure and any other thrown value into a COMMAND_FAILED failure whose message contains no stack trace.
- Add `ListDevices` (class or factory) constructed with `catalogs: DeviceCatalog[]`, exposing `execute(): Promise<ToolResult<{ devices: DeviceDto[] }>>` where DeviceDto is the plain JSON shape `{ id, platform, name, state, type }`. `name` is always included because it is the stable identity an agent uses to match a Device before and after boot.
- Call each catalog, concatenate the results, and map Devices to DeviceDto (DeviceId to string).
- Catch any thrown error and return it through `toFailure` so a DomainError keeps its code (e.g. ADB_NOT_FOUND) and anything else becomes COMMAND_FAILED.
- Write unit tests for the envelope: helper output shapes, DomainError-to-failure mapping, unknown-error mapping hides the stack.
- Write unit tests with in-memory fake catalogs: empty list, two catalogs merged, a catalog throwing DomainError(ADB_NOT_FOUND) yields `{ ok:false, error.code:'ADB_NOT_FOUND' }`.

**Files / areas**
- `src/application/tool-result.ts`
- `src/application/tool-result.test.ts`
- `src/application/list-devices.ts`
- `src/application/list-devices.test.ts`

**Inputs**
- src/domain/device/ (Device, DeviceCatalog)
- src/domain/shared/errors.ts (DomainError, ErrorCode)
- docs/emulator_mcp.md section 25 (error result example)

**How to verify**
- **Use case depends only on the domain (DDD / dependency inversion)** — Every import in src/application/** resolves to src/domain or src/application — no infrastructure, interface, MCP SDK or node: module
- **One error-to-failure mapping, no leaks (DRY + correctness)** — `toFailure` is the only place that inspects a thrown value; list-devices.ts calls it rather than building `{ ok: false, ... }` by hand
- **Tool Result and DeviceDto are plain, exact JSON** — A success result is `{ ok: true, devices: [...] }` (data at top level, not nested under `data`), and a failure is `{ ok: false, error: { code, message, hint? } }`
- **Merging several catalogs behaves predictably** — Tests cover: zero catalogs or an empty catalog -> `{ ok:true, devices: [] }`; two fake catalogs -> devices of both, in catalog order

**Done when** — Module src/application/list-devices.ts whose `execute()` returns a Tool Result (the envelope defined beside it in src/application/tool-result.ts) with the merged device list, with passing unit tests using fake catalogs. Every check under *How to verify* passes its bar.

**Depends on** — Add domain model for device listing

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

| Check | Rule | Pass criteria | Failure examples | Min score |
|---|---|---|---|---|
| `application-layer-direction` — Use case depends only on the domain (DDD / dependency inversion) | Derived from the caller criteria 'DDD' and 'SOLID': src/application must depend on domain abstractions only. 8 = imports limited to src/domain and src/application, catalogs injected; 10 = tests use plain in-memory fakes with no mocking library and no knowledge of adb. | Every import in src/application/** resolves to src/domain or src/application — no infrastructure, interface, MCP SDK or node: module<br>ListDevices receives `catalogs: DeviceCatalog[]` from its caller and never constructs a catalog or names a platform itself<br>The words `adb`, `emulator` binary paths or `simctl` do not appear in non-test application code, other than inside error-code names | ListDevices imports AndroidDeviceCatalog as a default argument 'so main is simpler'<br>The use case branches on `platform === 'android'` to order or filter results, so adding iOS would require editing it | 8 |
| `single-error-mapping` — One error-to-failure mapping, no leaks (DRY + correctness) | Derived from the caller criterion 'DRY', and a correctness safeguard: thrown values become failures in exactly one function, and nothing internal leaks to the agent. 8 = toFailure is the only conversion and both branches are tested; 10 = non-Error throws (string, undefined) and a DomainError hint are also tested. | `toFailure` is the only place that inspects a thrown value; list-devices.ts calls it rather than building `{ ok: false, ... }` by hand<br>A test shows a thrown DomainError(ADB_NOT_FOUND, with hint) yields `ok:false` with the same code, message and hint<br>A test shows a thrown plain Error yields code COMMAND_FAILED and that the serialized result contains no stack text (no `at ` frames, no file paths) | execute() has its own `if (e instanceof DomainError)` block duplicating toFailure's logic<br>toFailure handles `Error` but a thrown string or `undefined` produces a message of `undefined` or throws inside the handler, so execute() rejects instead of returning a failure | 8 |
| `envelope-shape-exact` — Tool Result and DeviceDto are plain, exact JSON | The returned envelope must be the spec's shape and survive JSON serialization unchanged. 8 = discriminated union on `ok` with data spread at top level and plain-string ids; 10 = a test round-trips the result through JSON.stringify/parse and compares. | A success result is `{ ok: true, devices: [...] }` (data at top level, not nested under `data`), and a failure is `{ ok: false, error: { code, message, hint? } }`<br>Each device in the result has exactly id, platform, name, state, type, with `id` a plain string — verified on the JSON.stringify output, not just the TypeScript type<br>`hint` is absent (not `null` or `undefined`-valued key) when no hint was given | The DeviceId value object is passed through unmapped, so JSON output shows `{"id":{"value":"emulator-5554"}}`<br>Success is shaped `{ ok: true, data: { devices } }`, diverging from the spec's envelope that every later tool will copy | 8 |
| `catalog-merge-behaviour` — Merging several catalogs behaves predictably | execute() must combine all catalogs deterministically and never reject. 8 = empty, merged and failing-catalog cases tested with order preserved; 10 = the test also pins what happens when one of two catalogs fails (whole call fails with that code) so the behaviour is a decision, not an accident. | Tests cover: zero catalogs or an empty catalog -> `{ ok:true, devices: [] }`; two fake catalogs -> devices of both, in catalog order<br>A test with one working and one throwing catalog asserts the documented outcome, and `execute()` resolves (never rejects) in every test<br>No retry, caching, parallelism limit or filtering option is added that no test or caller needs | Catalogs are awaited with Promise.all without a surrounding catch covering the mapping step, so a throw during Device-to-DTO mapping rejects the promise<br>The mixed case (one catalog ok, one failing) is untested and its behaviour differs depending on catalog order | 7 |

Fix hint if a check fails: Most likely the DTO still carries the DeviceId object or toFailure mishandles non-Error throws — map id to a string explicitly and add a JSON round-trip test plus a thrown-string test.

</details>

### Phase 4 — Add Command Runner module

Technical ID: `command-runner` · bounded context: Device Automation · layer: infrastructure · blast radius: medium

**Goal** — Add the Command Runner: the single doorway through which any external program (adb, emulator, xcrun) is started, always as an executable name plus an argument array and always with a timeout. The module holds the interface, the real implementation on Node's child_process (no shell, argument array passed through untouched, output captured, the process killed on timeout), and an in-memory fake of it for unit tests.

**Why** — Agent-supplied values end up on command lines, so there must be exactly one doorway for running programs, and its contract must make shell-string execution and timeout-less calls impossible to express. This is the only place in the project allowed to spawn processes, so the no-shell, timeout and stdout-isolation guarantees are implemented and tested once here rather than in every driver. The fake is what lets every later driver be unit-tested with no emulator running. It is a technical mechanism rather than a domain port, so interface and implementation are one deliverable.

**Changes**
- Add the `CommandRunner` interface: `run(command: string, args: readonly string[], options: { timeoutMs: number }): Promise<CommandOutput>` where `CommandOutput = { exitCode: number; stdout: string; stderr: string }`. There is deliberately no overload taking a single shell string and `timeoutMs` is required.
- Document in the interface comment the two failure contracts implementations must honour: executable not found rejects with `CommandNotFoundError` (carrying the command name), and exceeding the timeout rejects with DomainError(COMMAND_TIMEOUT); a non-zero exit code is NOT a rejection — it is returned for the caller to interpret.
- Add `CommandNotFoundError` in the same module.
- Add `FakeCommandRunner` for tests: scripted responses keyed by command + args, records every call for assertions, can be scripted to reject with CommandNotFoundError or COMMAND_TIMEOUT, and throws on an unscripted call.
- Write unit tests for the fake (scripted output returned, calls recorded, unscripted call throws).
- Implement `NodeCommandRunner implements CommandRunner` using `spawn(command, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] })` so the child never inherits the server's stdout (which carries the MCP protocol).
- Collect stdout and stderr as UTF-8 strings and resolve with `{ exitCode, stdout, stderr }` on close.
- On timeout, kill the child (SIGKILL) and reject with DomainError(COMMAND_TIMEOUT) whose message names the command and the timeout.
- Map the spawn `ENOENT` error to `CommandNotFoundError`.
- Write unit tests that run real harmless processes via `process.execPath` (the node binary): captures stdout and exit code; an argument containing `; echo injected` and `$(whoami)` arrives verbatim as one argument (proves no shell); a `setTimeout` script with a 100 ms timeout rejects with COMMAND_TIMEOUT and the child is gone; a non-existent executable rejects with CommandNotFoundError.

**Files / areas**
- `src/infrastructure/command/command-runner.ts`
- `src/infrastructure/command/fake-command-runner.ts`
- `src/infrastructure/command/fake-command-runner.test.ts`
- `src/infrastructure/command/node-command-runner.ts`
- `src/infrastructure/command/node-command-runner.test.ts`

**Inputs**
- src/domain/shared/errors.ts (DomainError, COMMAND_TIMEOUT)

**How to verify**
- **No shell, arguments passed verbatim** — The CommandRunner interface has one `run(command, args, options)` signature with `args: readonly string[]`; there is no overload or helper accepting a full command line string
- **Mandatory timeout really kills and settles once** — `timeoutMs` is a required property of the options type (omitting it is a compile error)
- **Child output is captured, never inherited** — spawn is called with `stdio: ['ignore', 'pipe', 'pipe']` — no `inherit` anywhere in the module
- **One doorway for processes; the fake honours the same contract (SRP / DRY)** — `node:child_process` is imported only in src/infrastructure/command/node-command-runner.ts; the module contains no adb/emulator/xcrun-specific logic or error codes (ADB_NOT_FOUND is not produced here)

**Done when** — The Command Runner module in src/infrastructure/command/ (argument-array only, mandatory timeout) passing its unit tests for output capture, no-shell argument passing, timeout kill, missing-executable mapping and the fake's scripted behaviour. Every check under *How to verify* passes its bar.

**Depends on** — Add TypeScript project scaffold with layer lint rule; Add domain model for device listing

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

| Check | Rule | Pass criteria | Failure examples | Min score |
|---|---|---|---|---|
| `no-shell-contract` — No shell, arguments passed verbatim | The Command Runner must make shell-string execution impossible to express and prove it by test. This is a security safeguard that the caller's KISS/DRY criteria must not remove or weaken (e.g. by adding a convenience string overload). 8 = spawn with shell:false, array-only signature and an injection test; 10 = the test also covers quotes, spaces, glob characters and an empty-string argument arriving intact. | The CommandRunner interface has one `run(command, args, options)` signature with `args: readonly string[]`; there is no overload or helper accepting a full command line string<br>node-command-runner.ts calls `spawn` with `shell: false` and uses no `exec`, `execSync` or string concatenation of arguments<br>A test runs the node binary echoing its argv and asserts that `; echo injected` and `$(whoami)` arrive as single unmodified arguments and that `injected` does not appear as separate output | `execFile` with a `shell` option left configurable through the options object, so a caller can turn the shell back on<br>The injection test only asserts the exit code is 0, not that the argument text arrived verbatim, so it would also pass with a shell | 8 |
| `timeout-kill-and-settle-once` — Mandatory timeout really kills and settles once | Every run has a required timeout that kills the child and rejects exactly once with COMMAND_TIMEOUT. Mandatory timeouts are a safeguard not to be relaxed for simplicity (no default-less optional timeout). 8 = required timeoutMs, SIGKILL, timer cleared on normal exit, tested; 10 = the test proves the child process is gone and that the test file leaves no open handles. | `timeoutMs` is a required property of the options type (omitting it is a compile error)<br>A test with a long-sleeping child and a 100 ms timeout rejects with DomainError code COMMAND_TIMEOUT whose message names the command and the timeout, and asserts the child is no longer running<br>On normal completion the timer is cleared (the test run exits promptly without waiting for pending timers), and the promise cannot both resolve and reject | The timer is not cleared when the process exits normally, so every call keeps the event loop alive for the full timeout and a late kill hits a recycled pid<br>After the timeout kill, the `close` event still fires and resolves/overwrites the result, or the kill is SIGTERM which a child can ignore | 8 |
| `stdout-isolation-and-capture` — Child output is captured, never inherited | A child process must never write to the server's stdout (the MCP protocol stream), and its output must be returned intact. 8 = stdio ['ignore','pipe','pipe'] with stdout/stderr/exitCode captured and tested; 10 = multi-byte UTF-8 output split across chunks is decoded correctly and tested. | spawn is called with `stdio: ['ignore', 'pipe', 'pipe']` — no `inherit` anywhere in the module<br>Tests assert captured stdout, captured stderr and a non-zero exit code returned as a resolved value (not a rejection)<br>Output is decoded as UTF-8 after concatenating chunks (or via setEncoding), not by calling `chunk.toString()` per chunk | Chunks are converted to strings one by one, so a multi-byte character split across two chunks becomes replacement characters<br>A non-zero exit code is turned into a rejection, contradicting the documented contract that callers interpret exit codes | 8 |
| `single-doorway-and-honest-fake` — One doorway for processes; the fake honours the same contract (SRP / DRY) | Derived from the caller criteria 'SOLID' and 'DRY': process spawning lives in exactly one module, it knows nothing about adb, and the fake behaves like the real thing. 8 = child_process imported only in node-command-runner.ts and the fake throws on unscripted calls; 10 = the fake's failure modes use the very same error types as the real runner, shown by tests. | `node:child_process` is imported only in src/infrastructure/command/node-command-runner.ts; the module contains no adb/emulator/xcrun-specific logic or error codes (ADB_NOT_FOUND is not produced here)<br>A missing executable rejects with CommandNotFoundError carrying the command name (test uses a non-existent binary), for both the real runner and the scripted fake<br>FakeCommandRunner matches on command plus the full argument array, records every call including timeoutMs, and throws on an unscripted call (tested) | The runner maps ENOENT straight to DomainError(ADB_NOT_FOUND), baking one tool's error into the generic mechanism<br>The fake returns an empty success for unscripted calls or matches by command name only, so a driver test passes even when wrong arguments are built | 7 |

Fix hint if a check fails: Most likely the timeout path leaks — clear the timer on close, guard against double settlement, kill with SIGKILL, and assert in the test that the child pid is gone.

</details>

### Phase 5 — Add Android device catalog using adb

Technical ID: `android-device-catalog` · bounded context: Device Automation · layer: infrastructure · blast radius: medium

**Goal** — Implement the device catalog for Android: produce the list of Devices by running `adb devices -l` (running emulators) and `emulator -list-avds` (emulator definitions that exist but are not running) through the Command Runner and parsing their text output. Every listed Device carries its AVD name as `name`, so the same emulator can be recognised before and after boot.

**Why** — This is the first real driver — the code that knows adb's command lines and output formats. Listing is the smallest Android capability and every later tool needs a device id that comes from it. Because an emulator's id changes when it boots, the stable `name` is what lets an agent match the shut-down entry to the booted one.

**Changes**
- Capture real output on this machine and save it verbatim as fixture files: `adb devices -l` with no device and with the AVD booted, `emulator -list-avds`, `adb -s <serial> emu avd name`; record `adb version` and `emulator -version` beside them.
- Add a pure function `parseAdbDevices(stdout)` returning `{ serial, adbState }[]`, skipping the header line, blank lines and daemon-start noise lines.
- Add `AndroidDeviceCatalog implements DeviceCatalog`, constructed with a CommandRunner and `{ adbPath, emulatorPath, commandTimeoutMs }`.
- For each running serial, resolve its AVD name with `adb -s <serial> emu avd name` (first output line) and emit a Device with id = serial, name = AVD name, state `booted` when adb reports `device`, otherwise `offline`.
- For each name from `emulator -list-avds` that is not already running, emit a Device with id = the AVD name, name = the AVD name, state `shutdown` (this id is what `device_boot` will accept later; record this id rule as a decision).
- State the rule plainly in the class comment: id = the adb serial when the emulator is running, id = the AVD name when it is shut down; `name` = the AVD name in both cases and never changes across boot.
- Map CommandNotFoundError for adb to DomainError(ADB_NOT_FOUND) with a hint to install Android platform-tools or set the adb path; if only the `emulator` binary is missing, still return the running devices.
- Write unit tests with FakeCommandRunner and the fixtures: no devices, one booted emulator, an offline device, a running AVD not duplicated as shutdown, adb missing -> ADB_NOT_FOUND, and assert the exact argument arrays passed to the runner.
- Add a unit test that the shutdown entry and the booted entry of one AVD share the same `name`: list once with the AVD shut down and once with it booted, and assert the two entries have different ids (AVD name vs serial) but an identical `name`.

**Files / areas**
- `src/infrastructure/android/android-device-catalog.ts`
- `src/infrastructure/android/adb-devices-parser.ts`
- `src/infrastructure/android/android-device-catalog.test.ts`
- `src/infrastructure/android/__fixtures__/`

**Inputs**
- src/infrastructure/command/ (CommandRunner, FakeCommandRunner)
- src/domain/device/ (Device, DeviceId, DeviceCatalog)
- EXTERNAL: bootable Android AVD on this machine (Medium_Phone_API_36.1 exists; must be booted once to capture samples)
- EXTERNAL: captured real output of `adb devices -l`, `emulator -list-avds`, `adb -s <serial> emu avd name` saved as test fixtures

**How to verify**
- **Parsing is tested against real captured output** — src/infrastructure/android/__fixtures__/ holds unedited captured output of `adb devices -l` (no device and booted), `emulator -list-avds` and `adb -s <serial> emu avd name`, with `adb version` and `emulator -version` recorded beside them
- **Id and stable name follow the stated rule** — A test lists once with the AVD shut down and once booted and asserts different ids (AVD name vs serial) but an identical `name`
- **Commands are argument arrays built in one place (DRY, safeguards kept)** — Tests assert the exact calls: `adb` with `['devices','-l']`, `adb` with `['-s', <serial>, 'emu', 'avd', 'name']`, `emulator` with `['-list-avds']`, each with `timeoutMs` equal to the configured commandTimeoutMs
- **Missing or failing tools map to the right outcome** — A test with the fake runner rejecting adb with CommandNotFoundError yields DomainError code ADB_NOT_FOUND whose hint mentions installing platform-tools or setting the adb path

**Done when** — Class AndroidDeviceCatalog in src/infrastructure/android/ that returns the correct Device list (with the stable AVD `name` on every entry) for each captured fixture in unit tests run with the fake Command Runner (no emulator needed). Every check under *How to verify* passes its bar.

**Depends on** — Add Command Runner module; Add domain model for device listing

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

| Check | Rule | Pass criteria | Failure examples | Min score |
|---|---|---|---|---|
| `parser-grounded-in-real-output` — Parsing is tested against real captured output | The adb/emulator parsers must be proven on verbatim output captured from this machine, including the noisy cases. 8 = real fixtures for no-device, booted, AVD list and avd name, with tool versions recorded; 10 = fixtures also include daemon-start noise lines, an `offline`/`unauthorized` row and CRLF/trailing-blank-line variants. | src/infrastructure/android/__fixtures__/ holds unedited captured output of `adb devices -l` (no device and booted), `emulator -list-avds` and `adb -s <serial> emu avd name`, with `adb version` and `emulator -version` recorded beside them<br>`parseAdbDevices` is a pure function (string in, array out, no runner) and tests show it skips the `List of devices attached` header, blank lines and `* daemon ...` lines<br>The AVD name is taken from the first line of `emu avd name` output with the trailing `OK` line and any `\r` stripped (tested) | Fixtures are hand-typed from the spec rather than captured, so the real `emu avd name` output (name, then `OK`, with CRLF) is parsed as `Medium_Phone_API_36.1\r` or `OK`<br>`emulator -list-avds` output containing an INFO/warning line is parsed as an AVD named after that line | 8 |
| `id-name-rule-correct` — Id and stable name follow the stated rule | Every listed Device must follow: id = adb serial when running, AVD name when shut down; name = AVD name always. 8 = rule implemented, documented in the class comment and tested for booted, offline, shutdown and no-duplicate cases; 10 = also tested with two AVDs where only one is running and with a non-emulator serial in the adb list. | A test lists once with the AVD shut down and once booted and asserts different ids (AVD name vs serial) but an identical `name`<br>A test shows a running AVD does not also appear as a `shutdown` entry, and an adb state other than `device` yields state `offline`<br>Every id is produced through `DeviceId.parse` (no cast), and the class comment states the id/name rule in plain words | De-duplication compares the AVD list against serials instead of resolved AVD names, so a running emulator is listed twice<br>When `emu avd name` fails or times out for one serial the whole listing throws, or the device is emitted with an empty name | 8 |
| `command-building-safe-and-single` — Commands are argument arrays built in one place (DRY, safeguards kept) | Derived from the caller criterion 'DRY', bounded by the security safeguards: every adb/emulator call goes through the injected CommandRunner as an exact argument array with a timeout, and command-building and error-mapping are not duplicated. 8 = exact argument arrays asserted in tests and the configured timeout passed on every call; 10 = the adb-not-found mapping exists in exactly one helper used by every adb call. | Tests assert the exact calls: `adb` with `['devices','-l']`, `adb` with `['-s', <serial>, 'emu', 'avd', 'name']`, `emulator` with `['-list-avds']`, each with `timeoutMs` equal to the configured commandTimeoutMs<br>The catalog imports no `node:child_process` and builds no command strings by concatenation or template literal; adbPath/emulatorPath come from the constructor<br>The CommandNotFoundError -> DomainError(ADB_NOT_FOUND) mapping is written once, not repeated per adb call | Each of the two adb calls has its own copy-pasted try/catch mapping to ADB_NOT_FOUND, with the hint present in only one<br>A generic `AdbClient`/command-builder class hierarchy is introduced for commands later horizons might need (speculative abstraction) | 8 |
| `degraded-tool-availability` — Missing or failing tools map to the right outcome | Failures of the external tools must become the documented outcomes, never a raw error. 8 = adb missing -> ADB_NOT_FOUND with hint, emulator binary missing -> running devices still returned, both tested; 10 = a non-zero exit from `adb devices` and a COMMAND_TIMEOUT are also tested and keep their codes. | A test with the fake runner rejecting adb with CommandNotFoundError yields DomainError code ADB_NOT_FOUND whose hint mentions installing platform-tools or setting the adb path<br>A test with only the `emulator` binary missing still returns the running devices (no throw)<br>A non-zero exit code from `adb devices -l` results in DomainError(COMMAND_FAILED), not an empty device list | A non-zero adb exit is ignored and parsed as 'no devices', reporting a false empty list<br>A missing `emulator` binary is caught with a blanket `catch {}` that also swallows COMMAND_TIMEOUT and real parsing bugs | 7 |

Fix hint if a check fails: Most likely the AVD name parsing or de-duplication is wrong on real output — recapture the fixtures verbatim, strip CR/`OK` lines, and de-duplicate shut-down AVDs by resolved AVD name.

</details>

### Phase 6 — Add MCP stdio server exposing device_list

Technical ID: `mcp-server-device-list` · bounded context: Device Automation · layer: interface · blast radius: medium

**Goal** — Add the runnable `emulator-mcp` program: an MCP server speaking over stdio that registers one tool, `device_list`, wired through the list-devices use case, the Android device catalog and the Node Command Runner, so a real MCP client can call it and receive the Tool Result.

**Why** — Until a client can actually call a tool, nothing proves the four layers fit together or that the MCP SDK is used correctly. One working tool end to end fixes the pattern (registration, input schema, result mapping, wiring) that every later tool copies.

**Changes**
- Install `@modelcontextprotocol/sdk` and its schema peer dependency (zod), pin exact versions, and read the installed package's README and type declarations for the current server/tool-registration/stdio API before writing code.
- Add `toMcpContent(result: ToolResult)` mapping a Tool Result (imported from src/application/tool-result.ts) to the SDK's tool-call result: the envelope serialized as JSON text content, with `isError: true` when `ok` is false.
- Add `createServer(deps: { listDevices: ListDevices })` that builds the SDK server (name `emulator-mcp`, version from package.json) and registers `device_list` with an empty input schema and a description stating it lists Android emulators (iOS simulators to follow). The description must also state the id rule plainly: a running emulator's `id` is its adb serial (e.g. emulator-5554), a shut-down emulator's `id` is its AVD name, and `name` is the AVD name in both cases — it stays the same across boot, so use `name` to match an entry before and after boot.
- Add `src/interface/main.ts` with a `#!/usr/bin/env node` line as the composition root: construct NodeCommandRunner, AndroidDeviceCatalog (adb path `adb`, emulator path `emulator`, 30 s command timeout — hard-coded defaults; a config loader is deferred), ListDevices, then connect the server to the SDK's stdio transport. Log startup and fatal errors with console.error only.
- Write a unit test using the SDK's in-memory client/server transport pair with a fake catalog: `tools/list` contains `device_list`; calling it returns the JSON envelope; a catalog failure returns `isError: true` with the error code.
- Manual smoke check, documented in the phase's verification notes: `npm run build`, register the server in an MCP client (e.g. `claude mcp add emulator-mcp -- node dist/interface/main.js`), call `device_list` with the AVD shut down (expect Medium_Phone_API_36.1 with state shutdown) and with it booted (expect emulator-5554 with state booted, and `name` still Medium_Phone_API_36.1).

**Files / areas**
- `package.json`
- `src/interface/mcp/server.ts`
- `src/interface/mcp/tool-result-mapper.ts`
- `src/interface/main.ts`
- `src/interface/mcp/server.test.ts`

**Inputs**
- src/application/list-devices.ts
- src/infrastructure/android/android-device-catalog.ts
- src/infrastructure/command/node-command-runner.ts
- EXTERNAL: MCP TypeScript SDK current API (installed from npm; read from node_modules, pin version)

**How to verify**
- **MCP layer only translates; wiring lives in main.ts (DDD / SRP)** — src/interface/mcp/server.ts imports nothing from src/infrastructure; NodeCommandRunner and AndroidDeviceCatalog are constructed only in src/interface/main.ts
- **Nothing but MCP messages on stdout** — Running `node dist/interface/main.js` and sending an initialize request yields stdout containing only JSON-RPC messages; the startup log line appears on stderr
- **device_list contract verified through a real MCP client** — A test using the SDK's in-memory transport pair shows `tools/list` includes `device_list` with an empty-object input schema
- **Built program is runnable and smoke-checked on a real emulator** — After `npm run build`, dist/interface/main.js starts with `#!/usr/bin/env node`, matches the `bin` path in package.json, and the server version is read from package.json rather than duplicated as a literal

**Done when** — Running `node dist/interface/main.js` starts an MCP stdio server on which a real MCP client can list and call the `device_list` tool and receive `{ ok: true, devices: [...] }` describing this machine's Android emulator. Every check under *How to verify* passes its bar.

**Depends on** — Add list devices use case with Tool Result; Add Android device catalog using adb; Add Command Runner module

**Rollback** — Remove the server registration from the MCP client (`claude mcp remove emulator-mcp`) if the phase is rolled back.

<details><summary>Reference — full rubric (used when the phase is graded)</summary>

| Check | Rule | Pass criteria | Failure examples | Min score |
|---|---|---|---|---|
| `interface-is-translation-only` — MCP layer only translates; wiring lives in main.ts (DDD / SRP) | Derived from the caller criteria 'DDD' and 'SOLID': the interface layer maps tool calls to the use case and nothing else, and concrete classes are constructed only in the composition root. 8 = server.ts depends on the injected ListDevices and the mapper only; 10 = main.ts is pure wiring with no logic beyond construction, connection and fatal-error logging. | src/interface/mcp/server.ts imports nothing from src/infrastructure; NodeCommandRunner and AndroidDeviceCatalog are constructed only in src/interface/main.ts<br>The `device_list` handler body is: call `listDevices.execute()`, pass the result to `toMcpContent` — no device filtering, no error classification, no adb knowledge<br>`toMcpContent` is the only place a Tool Result becomes MCP content, and it reuses the application's ToolResult type rather than redefining the envelope | The handler wraps execute() in its own try/catch that builds a second, differently shaped error payload, duplicating toFailure<br>A config loader, tool-registry abstraction or plugin system is added for tools that do not exist yet instead of the hard-coded defaults | 8 |
| `stdout-protocol-clean` — Nothing but MCP messages on stdout | The running process must write only MCP protocol frames to stdout; all logging goes to stderr. This safeguard takes priority over any simplification. 8 = no stdout writes in source and startup/fatal logs on stderr; 10 = a check of the built binary shows every stdout line is valid JSON-RPC during an initialize + tools/call exchange. | Running `node dist/interface/main.js` and sending an initialize request yields stdout containing only JSON-RPC messages; the startup log line appears on stderr<br>No `console.log`, `console.info` or `process.stdout.write` exists in src/ outside the SDK transport, and no lint-disable comment for no-console is present<br>A fatal startup error (e.g. transport failure) is logged with console.error and exits non-zero rather than printing to stdout | A dependency or a leftover debug line prints a banner to stdout at startup, corrupting the first protocol frame<br>Unhandled promise rejections in main() are not caught, so the process dies silently or prints via a default handler | 8 |
| `tool-contract-through-sdk` — device_list contract verified through a real MCP client | The tool must be registered and behave correctly when called through the SDK, not just by calling the handler function. 8 = in-memory client/server test covers tools/list, a success call and a failure call with isError; 10 = the test also parses the text content back to JSON and compares the full envelope, and asserts the description's id rule. | A test using the SDK's in-memory transport pair shows `tools/list` includes `device_list` with an empty-object input schema<br>Calling the tool returns one text content item whose text parses as JSON equal to the Tool Result (`{ ok:true, devices:[...] }`), and a failing fake catalog returns `isError: true` with `error.code` in the parsed JSON<br>The tool description states that a running emulator's id is its adb serial, a shut-down emulator's id is its AVD name, and `name` stays the same across boot | The test calls the handler function directly, so a wrong registration API usage (schema shape, result shape) for the installed SDK version goes unnoticed<br>On failure the envelope is returned without `isError: true`, or isError is set but the content omits the error code and hint | 8 |
| `runnable-binary-and-smoke` — Built program is runnable and smoke-checked on a real emulator | The deliverable is a program a real MCP client can start. 8 = build output runs via the bin entry, SDK versions pinned exactly, and the manual smoke check is documented with observed results for shut-down and booted states; 10 = the notes include the actual returned JSON for both states and the client removal step. | After `npm run build`, dist/interface/main.js starts with `#!/usr/bin/env node`, matches the `bin` path in package.json, and the server version is read from package.json rather than duplicated as a literal<br>`@modelcontextprotocol/sdk` and zod are listed with exact versions (no `^` or `~`) and the 30 s command timeout is passed to AndroidDeviceCatalog in main.ts<br>The verification notes record a real client calling device_list with the AVD shut down (id and name Medium_Phone_API_36.1, state shutdown) and booted (id emulator-5554, state booted, same name) | Unit tests pass but the built file fails at runtime with ERR_MODULE_NOT_FOUND because relative imports lack the `.js` extension required by NodeNext ESM, or package.json cannot be read from dist/<br>The smoke check is described as steps to perform but no observed output is recorded, so nothing shows it was actually run | 7 |

Fix hint if a check fails: Most likely the unit test passes while the built binary fails or pollutes stdout — run `node dist/interface/main.js` against a real client, fix ESM import paths/package.json version lookup, and move any stray output to console.error.

</details>

---

## Out of Scope

- Physical Android devices and physical iPhones/iPads — the spec targets emulators and simulators only; real devices add signing, provisioning, USB/wireless pairing and authorization concerns.
- Choosing and implementing the iOS UI backend (idb vs Appium/XCUITest) in the early horizons — it is the final milestone; until then iOS UI tools return UNSUPPORTED_ON_IOS_SIMCTL, and the backend decision is made when that horizon is planned.
- AppleScript / cliclick clicking of the Simulator window as an iOS tap fallback — the spec itself marks it fragile and not for production.
- Screenshot OCR / vision-based element detection inside the server — the calling AI agent already sees the screenshot; adding OCR duplicates that and is non-deterministic.
- Unicode / special-character text entry on Android via ADBKeyboard or a custom IME — requires installing an extra app on the device; the spec limits the MVP to ASCII.
- WebView, mobile Safari/Chrome DOM automation and hybrid-app context switching — this is native UI automation; browser automation is what claude-in-chrome already covers.
- Log streaming tools (log_stream_start / log_stream_stop) and MCP resource subscriptions — the spec mentions them only as a possible extension and they are absent from its core tool list and v0.1; log_read with a line/time limit covers the need.
- iOS push-notification simulation (simctl push) — listed among simctl capabilities but not in the spec's tool list.
- Automatic before/after screenshots, UI dumps and log tails attached to every action — the spec shows it as an example, but it multiplies command count and latency per call; the agent can request these explicitly.
- Building, compiling or signing the apps under test (gradle, xcodebuild) and converting .ipa to .app — the server installs an already-built .apk / simulator .app.
- Creating, downloading or configuring AVDs, system images or simulator runtimes — the server boots devices that already exist; provisioning is an SDK/Xcode setup task.
- Remote transports (HTTP/SSE), authentication, multi-user or hosted operation — the server is a local stdio process for one developer's machine.
- Windows and Linux host support — verified toolchain and the iOS half exist only on macOS; cross-OS path and process handling is not planned.
- Automated end-to-end tests against live emulators/simulators in CI, and setting up CI itself — the agreed quality bar is unit tests with a faked command runner plus manual smoke runs; device-backed CI needs macOS runners and is slow and flaky.
- Publishing to npm, versioned releases, installers and marketing/README polish — distribution is separate from building a working server.
- A test-scripting or record-and-replay layer (saved flows, test suites, reports) — the server exposes primitive tools; sequencing them is the agent's job.
- Multi-touch and advanced gestures (pinch, rotate, long-press-drag), device rotation, GPS/network/battery simulation — not in the spec's tool list.
- Performance optimisation such as emulator snapshots or a persistent on-device automation agent to speed up UI dumps — the spec lists these only as mitigations; correctness first.
- Android device lifecycle tools (device_boot, device_status, device_shutdown) — need a new device-lifecycle port, a tracked long-running emulator process with cleanup on server exit, and the AVD-name-to-serial mapping; next horizon, after the end-to-end pattern is proven. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Process manager for long-running child processes (emulator boot, recordings) with cleanup on stop and on server exit — no consumer until device_boot; speculative now. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Config loader (adb/emulator/xcrun paths, artifacts dir, timeouts per spec section 26) — this slice needs only three hard-coded defaults; add when a second consumer or a user override is needed. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- `--check` self-diagnostic (adb / emulator / xcrun availability and discovered devices) — reuses the device catalogs; plan once both Android listing and iOS listing exist or at least after lifecycle tools. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Android app management tools (app_install, app_uninstall, app_launch, app_terminate, app_clear_data, app_info) with an AppId value object and host path validation (.apk) — needs a test app/.apk and captured command output; later horizon. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Artifact store (server-generated paths under the artifacts directory) — first consumer is screen_screenshot; create it with that phase, not before. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Screenshots and logs on Android (screen_screenshot returning MCP image content, log_read with line limits, log_clear) — later horizon; needs binary stdout support in the Command Runner, to be designed then. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Android input tools (ui_tap by coordinates, ui_swipe, ui_type, ui_press_key) — needs the device-shell quoting/escaping rules established empirically on the emulator first (required material not yet gathered). [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Android UI tree dump, Selector matching, selector-based tap, ui_assert, ui_wait_for — needs captured uiautomator XML fixtures and a retry/UI_DUMP_FAILED design; later horizon. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- open_url and set_permission (Android) — depend on device-shell escaping rules; plan with the input tools. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Per-device action queue to serialize concurrent tool calls — no race is possible with a read-only device_list; add when mutating tools exist. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- iOS simctl device catalog and lifecycle (device_list/boot/shutdown for simulators) — needs captured `simctl list devices -j` samples; the ListDevices use case already accepts multiple catalogs, so it plugs in without rework. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- iOS simctl app, screenshot, open_url, log_read and set_permission tools, plus UNSUPPORTED_ON_IOS_SIMCTL responses for iOS UI tools and app_clear_data — later horizon after Android is complete. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Screen recording (screen_record_start / screen_record_stop) — depends on the process manager; later horizon. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- iOS UI backend (idb vs Appium/XCUITest) — idb is not installed and the backend choice is explicitly deferred to its own horizon. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Documented manual smoke run of the spec section 29 Android login flow — only possible once app, input and UI-tree tools exist. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]
- Remaining spec section 25 error codes (DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, DEVICE_BUSY, APP_NOT_INSTALLED, APP_LAUNCH_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED, ELEMENT_NOT_FOUND, TEXT_INPUT_FAILED, UNSUPPORTED_ON_ANDROID, UNSUPPORTED_ON_IOS_SIMCTL, XCRUN_NOT_FOUND, SIMULATOR_NOT_FOUND) — no code in this horizon emits them; each is added to the ErrorCode union by the tool that first emits it. [held for a later Planning Horizon — the Planning Brief and project memory carry the context forward]

## Required Materials

| Material | Kind | Why needed | How to get it |
|---|---|---|---|
| MCP TypeScript SDK current API (package name/version, server + tool registration, stdio transport, input-schema declaration, image content result shape) | document | Unblocks the scaffold phase (MCP server skeleton over stdio) and every tool-registration phase after it: the tool-handler signature, how input schemas are declared/validated, and how an image (screenshot) and an error result are returned shape the interface layer and the Tool Result envelope, which are costly to change later. The SDK API has changed across major versions, so it must be read from the installed version, not from memory. | In the scaffold phase, `npm install @modelcontextprotocol/sdk` (plus its schema peer dependency, e.g. zod) and read the installed package's README, type declarations and bundled examples under node_modules; pin the exact version in package.json. No network fetch beyond npm install is needed. |
| A created and bootable Android AVD (with its system image) on this machine | tool | Unblocks the first Android capability phase (device_list / device_boot / device_status / device_shutdown) and every later Android phase: without an existing AVD, `emulator -list-avds` is empty, nothing can be booted, no real command output can be captured, and the per-horizon manual smoke run cannot be performed. AVD provisioning is out of scope for the server itself, so it must exist beforehand. | Run `emulator -list-avds`. If it prints at least one name, confirm it boots (`emulator -avd <name>` then `adb shell getprop sys.boot_completed` returns 1) and record the AVD name and API level. If empty, the user creates one via Android Studio Device Manager or `sdkmanager` + `avdmanager create avd` (needs cmdline-tools and a system image download) — this is a user action to request before the first Android phase. |
| Captured real output samples for the Android device-lifecycle commands | dataset | Unblocks the Android device tools phase: parsers and unit-test fixtures for `adb devices -l` (booted, offline, unauthorized, no-devices cases), `emulator -list-avds`, `adb -s <serial> shell getprop sys.boot_completed`, and the AVD-name-to-serial mapping (`adb -s <serial> emu avd name`) must be written against real output from this machine's adb/emulator versions, because the automated gate runs with a faked command runner and the formats are version-sensitive. | With the AVD shut down and then booted, run each command and save stdout, stderr and exit code verbatim as test fixture files (e.g. under a test fixtures directory). Also capture the failure outputs: unknown serial (`adb -s nope shell ...`), and `adb devices -l` with no device. Record `adb version` and `emulator -version` alongside. |
| Decision on tooling conventions for the greenfield scaffold (test runner, lint/import-boundary plugin, module format, package/binary name) | knowledge | Unblocks the scaffold phase: the success definition requires strict tsc, a lint rule that mechanically enforces layer dependency direction, and unit tests, but the repo has no conventions and the spec names none. The spec also uses the binary name `mobile-mcp` and artifacts dir `/tmp/mobile-mcp` while the repo is `emulator-mcp`; the name is baked into package.json, the `--check` CLI and the default config. | Ask the user once, with defaults proposed: ESM + strict TypeScript, Vitest (or node:test), ESLint flat config with typescript-eslint and an import-boundary rule (import/no-restricted-paths or eslint-plugin-boundaries), package/bin name `emulator-mcp`. The user's installed skills (ts-script-scaffold, eslint-gate, ts-compile-gate, unit-tests-gate) suggest existing preferences — read those skill definitions if the user defers to them. |

### Materials still to gather later (not needed for this horizon)

- Captured `uiautomator dump` XML and failure output from real screens (plus `adb shell wm size`) — for UI dump, selector tap, assert and wait tools.
- A known test app with a text field and buttons, and an installable `.apk` (own debug build, or `adb pull` a system app) — for app-management and input tools.
- Device-side shell quoting rules for `adb shell` / `input text`, established by probing the emulator — before any tool that passes agent text through `adb shell`.
- Captured `xcrun simctl` output (`list devices -j`, error cases, `help io`, `help privacy`) and the Xcode version — before the iOS horizon.

## Success Criteria

- Horizon 1 slice of the project goal: a real MCP client can start the emulator-mcp stdio server and call a working Android device_list tool, with strict compile, lint (layer rule) and unit tests green and no emulator needed for the automated gates.
- Add TypeScript project scaffold with layer lint rule: `npm run check` (typecheck + lint + test) exits 0 on a fresh clone after `npm install`, and the lint step fails when a file in src/domain imports from src/infrastructure.
- Add domain model for device listing: The src/domain module (shared error codes with DomainError, plus the Device model with DeviceId and the single-method DeviceCatalog interface) passing its unit tests, with no imports outside src/domain.
- Add list devices use case with Tool Result: Module src/application/list-devices.ts whose `execute()` returns a Tool Result (the envelope defined beside it in src/application/tool-result.ts) with the merged device list, with passing unit tests using fake catalogs.
- Add Command Runner module: The Command Runner module in src/infrastructure/command/ (argument-array only, mandatory timeout) passing its unit tests for output capture, no-shell argument passing, timeout kill, missing-executable mapping and the fake's scripted behaviour.
- Add Android device catalog using adb: Class AndroidDeviceCatalog in src/infrastructure/android/ that returns the correct Device list (with the stable AVD `name` on every entry) for each captured fixture in unit tests run with the fake Command Runner (no emulator needed).
- Add MCP stdio server exposing device_list: Running `node dist/interface/main.js` starts an MCP stdio server on which a real MCP client can list and call the `device_list` tool and receive `{ ok: true, devices: [...] }` describing this machine's Android emulator.

## Alignment Preview

The first preview showed 8 fine-grained phases. A light critique raised four concerns and the user chose to apply all four fixes (1 redirect round of 2 allowed), then confirmed the revised 6-phase preview:

- **Too many thin phases for one read-only tool** → merged to 6 phases with no work cut (Command Runner interface + fake + Node implementation in one phase; error codes folded into the one domain phase).
- **Reply envelope sat in the domain layer** → the Tool Result envelope and error-to-envelope conversion moved to the application layer; only error codes and `DomainError` stay in the domain.
- **An emulator's id changes when it boots** → every Device carries a stable `name` (the AVD name on Android); the id rule is stated in code comments and in the tool description.
- **17 error codes defined up front** → only the four codes this horizon emits are defined; later tools add their own.

The second preview was confirmed without a second critique call.

## Quality Gate

- **Path:** full pipeline; repository discovery skipped (no code exists yet), materials stage ran instead.
- **Result:** passed in one review pass. The reviewer scored 9 dimensions, all at or above their bar; 0 blockers, 0 major issues, nothing discarded, nothing healed, no verification call needed.
- **Scores:** phase size 7/7 · measurable results 9/7 · dependencies 9/8 · DDD boundaries 8/7 · domain-shape fit 7/7 · YAGNI 8/7 · testable rubrics 8/7 · materials 8/6 · success coverage 8/7. "Grounded in discovery" and "respects repo guards" were not applicable (no existing code, no hooks/CI).
- **Accepted debt (minor, not fixed — decide during execution):**
  1. Phase 5 (Android device catalog) does not say what to do when `adb -s <serial> emu avd name` fails, or when a listed serial is not an emulator. The rubric flags "whole listing throws / empty name" as a failure, so the implementer must pick an outcome (skip the entry, or list it `offline` with the serial as name) and test it.
  2. The "captured output samples" material also lists boot-status and unknown-serial output that this horizon does not use; capture only the three commands the catalog parses.
  3. Phase 2's result names several types (error codes, Device, DeviceId, DeviceCatalog) under one small domain module — judged one deliverable, at the minimum passing score.
- **Mechanical fixes by the planner:** added "Device Automation" (the bounded-context name) to the vocabulary list, dropping "Selector" (unused this horizon) to stay within the 8-term limit.
- **Two thin margins worth knowing:** phase size and domain-shape fit both passed exactly at the bar. The reviewer's note: the work is mostly machinery, so keep the domain layer this thin in later horizons or the DDD structure turns into ceremony.

## Cost

Budget stated up front: 7–9 subagent calls (+ up to 2 patch calls). Actual: **8** — analysis, materials, phase breakdown, preview critique, phase breakdown re-run (user redirect), rubrics, next-horizon brief, critic. No patch, verification or healer call. No stage overran.

## Full analysis

**Project objective** — Build a production-quality MCP server (TypeScript on Node.js, official MCP TypeScript SDK over stdio) that lets an AI agent drive mobile devices the way claude-in-chrome drives a browser — listing/booting devices, managing apps, taking screenshots, tapping/swiping/typing, reading and asserting on the UI tree, and reading logs — with full automation on Android emulators via adb / adb shell input / uiautomator / logcat, lifecycle + screenshot + logs + open-URL + permissions on iOS simulators via xcrun simctl, and iOS UI automation added later behind the same driver contract, all structured along DDD / SOLID / KISS / DRY.

**Project success definition** — Done and correct means all of the following are observable. (1) An MCP client connected over stdio can list and call the spec's tool set: device_list, device_boot, device_shutdown, device_status, app_install, app_uninstall, app_launch, app_terminate, app_clear_data, app_info, screen_screenshot, screen_record_start, screen_record_stop, ui_tap (coordinates and selector), ui_swipe, ui_type, ui_press_key, ui_dump, ui_wait_for, ui_assert, log_read, log_clear, open_url, set_permission; each tool has a validated input schema and returns the normalized result envelope ({ok:true,...} or {ok:false,error:{code,message,hint}}). (2) Android: every tool in the spec's v0.1 Android list works against a booted emulator, including selector-based tap (uiautomator dump -> parse XML -> bounds centre -> input tap) and ui_assert / ui_wait_for over the parsed UI tree. (3) iOS: the simctl-backed tools (device_list/boot/shutdown, app_install/uninstall/launch/terminate, screen_screenshot, open_url, log_read, set_permission) work against a simulator; every iOS UI tool (ui_tap, ui_swipe, ui_type, ui_press_key, ui_dump, ui_assert, ui_wait_for) and iOS app_clear_data returns the UNSUPPORTED_ON_IOS_SIMCTL error with a hint, never a silent no-op or a crash, until an iOS UI backend is added. (4) Every failure maps to one of the spec's error codes (DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, ELEMENT_NOT_FOUND, ADB_NOT_FOUND, XCRUN_NOT_FOUND, COMMAND_TIMEOUT, etc.); no raw stack trace or unclassified error reaches the agent. (5) Safety invariants hold and are tested: every external command is spawned as an argument array with no shell interpolation on the host; agent-supplied values (device id, package/bundle id, text, file path, URL, permission name, key name) are validated by value objects before reaching a command; text destined for `adb shell` (which re-parses on the device shell) is escaped/whitelisted; every command has a timeout and yields COMMAND_TIMEOUT; long-running processes (emulator boot, recording) are tracked and cleaned up on stop and on server exit; artifacts are written only under the configured artifacts directory. (6) A `--check` self-diagnostic reports adb / emulator / xcrun availability and discovered devices. (7) Architecture: a domain layer (device, app, UI tree, selector, key, error taxonomy, driver ports) with no imports of child_process, the MCP SDK or the file system; an application layer of use cases per tool; an infrastructure layer holding the adb and simctl drivers, the command runner, the UI XML parser adapter and the artifact store; an MCP interface layer that only maps tool calls to use cases. Platform capability differences are expressed through segregated driver ports rather than one fat interface whose iOS implementation throws for half its methods; the dependency direction is enforced mechanically (lint import-boundary rule). No duplicated command-building or error-mapping logic; no speculative abstraction for backends not yet built. (8) Automated gates pass with no emulator running: strict TypeScript compile, lint, and unit tests that fake the command runner and cover command construction, output parsing (adb devices, simctl JSON, uiautomator XML, bounds), selector matching, text escaping, key mapping, error mapping, timeouts, and the unsupported-on-iOS paths. (9) A documented manual smoke run of the spec's Android login flow (section 29) succeeds on a real emulator, and a documented iOS lifecycle smoke run succeeds on a real simulator.

**Domain shape:** business — Although the surface is tooling, the objective is about a recognisable mobile-test-automation domain — devices, apps, UI elements, selectors, gestures and a per-platform capability matrix with rules a QA engineer would name — and the caller explicitly requires DDD, so the business path (which degrades gracefully) is the safer classification.

| Term | Meaning |
|---|---|
| Device Automation | The single bounded context of this project: everything about discovering, controlling and inspecting Devices and the Apps on them on behalf of an AI agent. |
| Device | An Android emulator or iOS simulator identified by a device id (adb serial or simulator UDID), with a platform and a state such as booted or shutdown. |
| App | An installable application identified by an app id (Android package name or iOS bundle id) that can be installed, launched, terminated, cleared or uninstalled on a Device. |
| Driver | A platform-specific adapter (adb for Android, simctl for iOS) that fulfils one or more capability ports by running external commands. |
| Capability | A group of related operations a Driver may or may not support on a platform (device lifecycle, app management, screen capture, UI input, UI reading, logs); an unsupported Capability yields the unsupported error rather than a silent no-op. |
| UI Tree | The normalized hierarchy of UI Elements currently on screen (text, resource id, content description, class, bounds, clickable/enabled/visible), produced by a UI dump. |
| Command Runner | The single port through which every external process (adb, emulator, xcrun) is spawned with an argument array and a timeout, and the one seam faked in unit tests. |
| Tool Result | The normalized envelope every MCP tool returns — ok with data and artifact paths, or not ok with an error code, message and hint from the fixed error taxonomy. |

**Assumptions**
- The repository is greenfield (only docs/); the first horizon must create the project scaffold (package.json, tsconfig, lint, test runner) before any feature work, and there are no existing hooks, CI or conventions to comply with.
- Implementation is TypeScript on Node.js 24 using the official MCP TypeScript SDK with the stdio transport; the server is launched as a local child process by an MCP client (e.g. Claude Code) on the developer's own macOS machine.
- The host is macOS with adb, emulator and xcrun already installed; idb is not installed, so iOS UI automation is deferred and iOS UI tools return UNSUPPORTED_ON_IOS_SIMCTL until a later horizon.
- Platform order follows the spec's milestones: scaffold and command runner -> Android device tools -> Android app tools -> Android screenshot/logs -> Android input -> Android UI dump/assert/wait -> iOS simctl lifecycle -> iOS UI backend (last, and its backend choice — idb vs Appium — is decided in that horizon, not now).
- The spec document is the source of truth for tool names, the feature matrix, error codes, the result envelope and the config shape; where it offers alternatives a single defensible choice is made (e.g. iOS app_clear_data returns unsupported rather than uninstall/reinstall; app_launch uses monkey unless an activity is given).
- The spec's single fat NativeDeviceDriver interface is treated as a sketch, not a contract: the ports will be split by capability (device lifecycle, app management, screen capture, UI input, UI reading, logs) so SOLID's interface-segregation and Liskov principles hold while the tool surface stays as specified.
- Android text input is ASCII-only in line with the spec (spaces as %s, shell-sensitive characters escaped or rejected); non-ASCII input returns TEXT_INPUT_FAILED with a hint rather than silently mangling.
- Screenshots are returned to the agent as MCP image content and also saved as artifacts under the configured artifacts directory (default /tmp/mobile-mcp); UI dumps are returned as normalized JSON elements, not raw XML.
- Automated tests are unit tests with a faked command runner; tests requiring a live emulator or simulator are manual smoke checks, not a required automated gate.
- Each MCP tool call names its target device explicitly by id; the server keeps no implicit 'current device' beyond what is needed to track running processes (emulators, recordings).
- DDD is applied at a weight matching the problem: one cohesive device-automation model with clear layers and ports, not multiple bounded contexts, event sourcing or CQRS — KISS takes precedence where the two pull apart.

**Risks**
- Command/argument injection: the server passes agent-supplied device ids, package names, text, file paths, URLs and permission names to adb/xcrun. Host-side this is closed by spawning with argument arrays (never a shell string), but `adb shell ...` re-parses its arguments in the device's shell, so `input text`, `am start -d <url>`, `pm grant` and similar remain injectable unless values are validated and escaped. Arguments beginning with '-' can also be read as options. This must be designed into the value objects and command runner from the first horizon, not retrofitted.
- Unbounded commands: emulator boot, logcat, screenrecord, simctl recordVideo and `log stream` can run forever; a missing timeout or an untracked child process hangs the tool call or leaks processes after the server exits. Every command needs a timeout and every long-running process needs an owner that stops it.
- Path handling: app_install takes an agent-supplied host path and artifacts are written to disk; without validation the server can be steered to read or overwrite arbitrary files. Output paths must be generated by the server inside the artifacts directory, and input paths validated (existence, extension .apk/.app).
- Tension inside the acceptance criterion itself: DDD and SOLID push toward more layers and abstractions, KISS and (implicitly) YAGNI push against them. Over-applying DDD to what is largely a command-translation tool would produce ceremony (aggregates, repositories, domain events with no behaviour); under-applying it leaves adb strings scattered through tool handlers. The criterion is kept, but 'follows DDD/SOLID/KISS/DRY' is partly subjective — it is made checkable only through the concrete structural rules in the success definition (layer import rule, segregated ports, no duplicated command building).
- The spec's own driver sketch (one NativeDeviceDriver with iOS methods that throw) violates interface segregation and Liskov substitution; following the spec literally would fail the caller's SOLID criterion. The plan deviates from the sketch deliberately while keeping the external tool behaviour identical.
- stdio transport corruption: any stray write to stdout (console.log, a child process inheriting stdout) breaks the MCP protocol stream. Logging must go to stderr or a file from day one.
- uiautomator dump is slow and fails intermittently (animations, secure windows, 'could not get idle state'); selector tap, ui_assert and ui_wait_for all depend on it, so retry and a clear UI_DUMP_FAILED path are needed or the core Android flow is flaky.
- adb shell input text is unreliable for special and non-ASCII characters; typed text may differ from requested text without any error from adb, giving a false success.
- Output parsing is version-sensitive: `adb devices -l`, `simctl list devices -j`, uiautomator XML and logcat formats vary across Android API levels and Xcode versions; parsers tested only against one captured sample can break on another machine.
- Unit tests with a faked command runner prove command construction and parsing, not that the commands actually work on a device; a green test suite can coexist with a broken real flow unless the manual smoke run is actually performed each horizon.
- Large tool outputs (full logcat, full UI tree, full-resolution screenshots) can exceed the agent's context or MCP message limits; log_read and ui_dump need line/size limits and filtering by default.
- Concurrent tool calls against the same device (e.g. two dumps writing /sdcard/window_dump.xml, tap during dump) can race; the spec suggests per-device action queuing, and omitting it risks intermittent wrong results.
- Android emulator serials (emulator-5554) are assigned at boot and differ from AVD names; device_boot takes an AVD name but every other tool takes a serial, so mapping the two wrongly leads to commands sent to the wrong device.
- iOS UI automation (the last milestone) depends on a third-party backend that is not installed and whose maintenance varies (idb) or which is heavy (Appium); it may prove infeasible or need a different design, so earlier horizons must not shape ports around guesses about it.
- Long project planned as a chain of horizons: decisions made in the first horizon (result envelope, error taxonomy, port shapes, command-runner contract) are costly to change later; getting them wrong forces rework across every tool.
