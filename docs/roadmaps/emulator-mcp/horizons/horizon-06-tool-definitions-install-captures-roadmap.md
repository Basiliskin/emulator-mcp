# Horizon 6 — Tool definitions and install evidence

## 🎯 What are we trying to achieve?
Make adding a Tool a one-place change by converting the 7 existing Tools to Tool definitions, then get real evidence for app_install: a test .apk we can build here and recorded `adb install -r` output. app_install itself is built in horizon 7, once those captures exist.

## 🧠 Why does this change need to happen?
Each Tool is currently written in four places (use case, description, input shape, server handler), and every use case builds its own Tool Result. A new Tool would add a fifth copy. Separately, nobody has seen what `adb install` prints on this emulator, so a parser written now would be a guess.

## At a glance
- Phases: 6
- Complexity: Medium (one behaviour-preserving refactor across 7 Tools, plus two real-emulator evidence phases)
- Main risk: the .apk toolchain (java on PATH is a stub) may not build here, which would block all install work
- Testing focus: Tool output over MCP stays byte-identical; captures are real output only; npm run check passes with no emulator

## Order of work
```
Phase 1 — Add one function that turns a run into a Tool Result
        ↓
Phase 2 — Change the 7 use cases to return plain data
        ↓
Phase 3 — Add Tool definitions for Device and App Tools
        ↓
Phase 4 — Change the server to register Tool definitions
        (separate chain: needs nothing above)
Phase 5 — Add a script that builds a test .apk
        ↓
Phase 6 — Capture adb install output and timing as fixtures
```
Phases 1–4 are the Tool refactoring chain; phases 5–6 are the install evidence chain and do not depend on it.

### Phase 1 — Add one function that turns a run into a Tool Result
Technical ID: add-tool-result-runner · Device Automation · application · small

**Goal** — Create the single application-layer function that runs a Tool's behaviour and turns what it returns, or the error it raises, into a Tool Result. After this phase it is the only place errors become Tool Results. Result: A tested runTool function exists in src/application/tool-result.ts and npm run check passes.

**Why** — Today each of the 7 use cases wraps its own body in try/catch and builds the Tool Result itself, so the same mapping exists 7 times. A Tool Result is the answer an agent receives: the data asked for, or an error with a code, a message and an optional hint. Putting the mapping in one function first lets later phases delete the 7 copies.

**Changes**
- Add an exported async function (name it runTool) to src/application/tool-result.ts. It takes a behaviour (a function returning plain data) and returns a ToolResult. On success it returns ok(data). On a thrown DomainError it returns a failure keeping the code and hint. On any other throwable it returns COMMAND_FAILED with no stack trace. Reuse the existing ok() and toFailure() helpers.
- Add tests in tool-result.test.ts for: plain data becomes a success; a DomainError keeps its code and hint; an unexpected Error becomes COMMAND_FAILED with no stack trace. This file becomes the one place envelope behaviour is tested.
- Do not touch the use cases or the server in this phase; the existing code path keeps working unchanged.

**Files / areas**
- src/application/tool-result.ts
- src/application/tool-result.test.ts

**How to verify**
- runTool maps success, DomainError and unknown errors correctly: An exported async runTool exists in src/application/tool-result.ts taking a behaviour function and returning a ToolResult
- Envelope behaviour tested once, in tool-result.test.ts: Tests exist for: plain data becomes success, DomainError keeps code and hint, unexpected Error becomes COMMAND_FAILED with no stack trace
- Use cases and server untouched: git diff for the phase touches only src/application/tool-result.ts and tool-result.test.ts (plus project memory docs if any)
- Application layer boundary respected: Imports in tool-result.ts and tool-result.test.ts reference only src/domain or src/application modules

**Done when** — A tested runTool function exists in src/application/tool-result.ts and npm run check passes. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g2: the new function and its tests import nothing from infrastructure or interface and use no fs or child_process.
- g6: npm run check passes with no emulator.
- g7: this is the application-layer half of the Tool refactoring that is due at the opening of this horizon because the horizon adds a Tool; the backlog entry is not reopened.

<details><summary>Reference — full rubric</summary>

**runTool maps success, DomainError and unknown errors correctly** (`single-mapping-semantics`, minScore 7) — runTool in src/application/tool-result.ts converts returned data to ok(data), a DomainError to a failure with the same code and hint, and any other throwable to COMMAND_FAILED without a stack trace.
- An exported async runTool exists in src/application/tool-result.ts taking a behaviour function and returning a ToolResult
- It reuses the existing ok() and toFailure() helpers; no second copy of the mapping logic
- The returned COMMAND_FAILED failure for a non-DomainError contains no stack trace text (no 'at ' frames) in message or hint
- A behaviour that returns a Promise and one that throws synchronously are both handled
Failure examples: Unexpected Error is rethrown instead of mapped; A DomainError's hint is dropped so the failure has code only; Message of COMMAND_FAILED includes error.stack; Only async rejections are caught; a synchronous throw inside the behaviour escapes (plausible oversight)

**Envelope behaviour tested once, in tool-result.test.ts** (`envelope-tests-own-file`, minScore 7) — tool-result.test.ts is the single place where the envelope behaviour is asserted, with one test per outcome.
- Tests exist for: plain data becomes success, DomainError keeps code and hint, unexpected Error becomes COMMAND_FAILED with no stack trace
- The stack-trace test asserts absence in the serialized failure, not merely that code equals COMMAND_FAILED
- Tests build the failure through runTool, not by calling toFailure directly
- Pre-existing tests in tool-result.test.ts still present and unchanged
Failure examples: Test only asserts the success path; DomainError test checks code but not hint; Existing ok/fail tests deleted to make room

**Use cases and server untouched** (`no-behaviour-change-yet`, minScore 8) — This phase is purely additive: no use case, server.ts or main.ts file is modified.
- git diff for the phase touches only src/application/tool-result.ts and tool-result.test.ts (plus project memory docs if any)
- Existing use-case and server tests pass unmodified
- runTool is not yet imported by any non-test file
Failure examples: Developer also starts converting one use case 'while here'; Server handler edited to call runTool early, breaking the planned transitional wrap in the next phase

**Application layer boundary respected** (`application-layer-purity`, minScore 8) — The new function and its tests depend only on the domain and application layers.
- Imports in tool-result.ts and tool-result.test.ts reference only src/domain or src/application modules
- No import of src/infrastructure, src/interface, fs or child_process (observable: npm run lint passes without eslint-disable comments added)
- No eslint-disable or ts-expect-error comments added in the diff
- No use of MCP SDK types (e.g. CallToolResult) in the function signature
Failure examples: runTool returns an MCP content object (interface concern leaking inward); An eslint-disable comment added to silence a restricted import; Importing the SDK's error class to detect cancellation

Healer hint: Most likely failure is a non-DomainError path leaking stack text or sync throws escaping; wrap the behaviour call in try/catch around an awaited invocation and map via toFailure without including error.stack.
</details>

### Phase 2 — Change the 7 use cases to return plain data
Technical ID: change-use-cases-to-return-data · Device Automation · application · medium

**Goal** — Make List Devices, Boot Device, Get Device Status, Shut Down Device, App Info, Launch App and Terminate App return plain data and let errors propagate, with the server handlers applying runTool for now. Result: All 7 use cases return plain data and raise errors, with their tests asserting data and DomainError and no envelope; npm run check passes.

**Why** — With runTool in place, the 7 per-use-case try/catch blocks and the Tool Result envelope assertions in their tests are duplication. Removing them leaves each use case doing only its own job, and the later Tool definitions can call the use cases for plain data. The server handlers get a one-line runTool wrap so the system stays working and Tool output over MCP stays byte-identical.

**Changes**
- In each of the 7 use case files remove the try/catch and the ok()/toFailure() calls. Return plain data with the same shapes as before: {devices}; {device} for boot, status and shutdown; {app:{id,installed}} for app info; {app:{id}} for launch and terminate. Shutdown's early ok() return becomes a plain return. Keep boot-device's {signal?: AbortSignal | undefined} option.
- Edit each use case's test file: assert the returned data and the raised DomainError (code and hint) instead of the envelope; delete the per-use-case test 'a failure comes back as the Tool Result envelope', which the backlog entry says this refactoring supersedes. Do not drop any non-envelope assertion.
- In src/interface/mcp/server.ts wrap each handler as toMcpContent(await runTool(() => deps.x.execute(args))) so the bytes an agent receives are unchanged. This is a transitional wrap that the server-registration phase deletes. Update server.test.ts fakes only as far as needed so their execute returns data instead of an envelope.

**Files / areas**
- src/application/list-devices.ts
- src/application/boot-device.ts
- src/application/get-device-status.ts
- src/application/shutdown-device.ts
- src/application/get-app-info.ts
- src/application/launch-app.ts
- src/application/terminate-app.ts
- src/interface/mcp/server.ts

**How to verify**
- Use cases return identical data shapes without envelope: grep for try/catch, ok( and toFailure in the 7 use case files under src/application returns nothing
- Tool output over MCP is byte-identical: server.ts handlers use toMcpContent(await runTool(() => deps.x.execute(args))) for all 7 Tools
- Only envelope assertions removed from use-case tests: Per use case test file, count of tests before vs after differs only by the removed envelope test (check git diff of deleted it(...) blocks)
- Application code stays free of outer layers: No new import from src/interface or src/infrastructure in any of the 7 use-case files or their tests (lint passes without disable comments)

**Done when** — All 7 use cases return plain data and raise errors, with their tests asserting data and DomainError and no envelope; npm run check passes. Every check under *How to verify* passes its bar.

**Depends on** — Add one function that turns a run into a Tool Result

**Guards**
- g2: use case code and tests stay free of infrastructure and interface imports and of fs and child_process.
- g6: npm run check passes with no emulator, with Tool output over MCP unchanged.
- g7: edits under src/application and src/interface/mcp are part of the settled Tool refactoring, not a reopening of it.
- g3: the one-line runTool wrap in src/interface/mcp/server.ts only imports from src/application; no infrastructure file imports from the interface layer.

<details><summary>Reference — full rubric</summary>

**Use cases return identical data shapes without envelope** (`plain-data-shapes-preserved`, minScore 8) — Each of the 7 use cases returns the same data shape as before ({devices}; {device}; {app:{id,installed}}; {app:{id}}) with no try/catch, ok() or toFailure() left.
- grep for try/catch, ok( and toFailure in the 7 use case files under src/application returns nothing
- Return types match: list-devices {devices}; boot/status/shutdown {device}; app info {app:{id,installed}}; launch/terminate {app:{id}}
- shutdown-device's early already-stopped path returns plain data, not ok()
- boot-device keeps its {signal?: AbortSignal | undefined} option
- Errors (DomainError) propagate unmodified out of execute
Failure examples: Use case still wraps and returns ok(...) in one of the seven; shutdown's early-return branch forgotten and still returns an envelope; Use case catches an error to log it and swallows it; boot-device signal option dropped, breaking cancellation

**Tool output over MCP is byte-identical** (`mcp-bytes-identical`, minScore 8) — Server handlers wrapped in runTool produce the same Tool Result JSON bytes and the same tools/list as before.
- server.ts handlers use toMcpContent(await runTool(() => deps.x.execute(args))) for all 7 Tools
- tools/list order, names, descriptions and input schemas unchanged (diff of server.ts shows no changes to DESCRIPTION strings or zod shapes)
- Server tests still assert JSON text of success and failure content for the Tools and still pass with the same expected strings
- SDK plain-text validation error test is still present and unchanged
Failure examples: One handler (e.g. device_shutdown) forgets the runTool wrap so a DomainError reaches the SDK as a protocol error; Success payload now has an extra wrapper key because the use case returns data and the handler wraps twice; Expected strings in server.test.ts edited to match new output instead of preserving the old

**Only envelope assertions removed from use-case tests** (`no-assertion-loss`, minScore 7) — Use-case tests assert returned data and raised DomainError (code and hint); only the supersded 'failure comes back as Tool Result envelope' test is deleted.
- Per use case test file, count of tests before vs after differs only by the removed envelope test (check git diff of deleted it(...) blocks)
- Each failure-path test now uses rejects.toMatchObject / toThrow with code and hint asserted
- Success-path tests assert the plain data shape, not a ToolResult
- Fake-call and argument assertions (e.g. adb args, device lookup) remain intact
Failure examples: A failure test is deleted instead of rewritten to assert the raised DomainError; Hint assertion dropped so only the code is checked; A cancellation or Running-vs-Booted test removed along with envelope ones (plausible during mass edits)

**Application code stays free of outer layers** (`layer-purity-use-cases`, minScore 8) — Use cases and their tests import nothing from infrastructure or interface and no fs or child_process, and do not reference MCP types.
- No new import from src/interface or src/infrastructure in any of the 7 use-case files or their tests (lint passes without disable comments)
- Use cases do not import tool-result helpers other than types they still need; they no longer import ok/toFailure
- server.ts is the only interface file that imports runTool in this phase
Failure examples: Use case tests import a server fake to run the envelope check; Disable comment added for no-restricted-imports

Healer hint: Most likely failure is one use case or its handler still carrying the old envelope (double-wrapped or unwrapped), so diff each handler's output bytes against the pre-change server tests and restore the dropped non-envelope assertions.
</details>

### Phase 3 — Add Tool definitions for Device and App Tools
Technical ID: add-tool-definitions · Device Automation · interface · medium

**Goal** — Define each of the 7 Tools once (name, description, input shape, behaviour taking the input and the cancellation signal), in src/interface/mcp, grouped as Device Tools and App Tools. Result: The device-tools.ts and app-tools.ts modules export the 7 Tool definitions, and a test over them passes in npm run check.

**Why** — A Tool is one operation the server offers an agent. Today its name, description, schema and handler are scattered across server.ts and ServerDeps. One Tool definition per Tool puts them together and lets the server register definitions it is given. This phase only adds them; the next one switches the server over.

**Changes**
- Add tool-definition.ts with a generic ToolDefinition type (name, description, zod raw input shape, run(input, {signal})) and a defineTool helper that keeps the input type for the author but returns a uniform type, so a mixed list needs no casts. signal is typed AbortSignal | undefined.
- Add device-tools.ts with device_list, device_boot, device_status and device_shutdown, and app-tools.ts with app_info, app_launch and app_terminate. Copy the 7 existing DESCRIPTION strings and zod shapes verbatim from server.ts (device_list {}; device_boot, device_status and device_shutdown {device}; app tools {device, appId}). Each definition's run calls its use case; device_boot passes the signal and the others ignore it.
- Add one test over the real definitions checking names in the order device_list, device_boot, device_status, device_shutdown, app_info, app_launch, app_terminate; the required arguments; and the key description phrases the current server tests check.
- Leave server.ts and main.ts unchanged in this phase; the new modules are not yet registered.

**Files / areas**
- src/interface/mcp/tool-definition.ts
- src/interface/mcp/device-tools.ts
- src/interface/mcp/app-tools.ts
- src/interface/mcp/tool-definitions.test.ts

**How to verify**
- Seven definitions copy name, description and input shape verbatim: A text diff of each description string against the DESCRIPTION constants in server.ts shows zero differences (including whitespace and punctuation)
- defineTool yields a uniform type with no casts: A mixed array of all 7 definitions compiles with no 'as', 'as unknown as' or any in src/interface/mcp (grep the new files)
- Real-definitions test checks order, required args and key phrases: Test asserts exact name order of the 7 Tools
- Additive change inside the interface layer: git diff shows server.ts, main.ts and server.test.ts unchanged

**Done when** — The device-tools.ts and app-tools.ts modules export the 7 Tool definitions, and a test over them passes in npm run check. Every check under *How to verify* passes its bar.

**Depends on** — Change the 7 use cases to return plain data

**Guards**
- g7: definitions live under src/interface/mcp as the backlog entry requires, one module for Device Tools and one for App Tools, and not one file per Tool.
- g3: the interface layer may import from application and infrastructure; nothing is imported the other way.
- g6: npm run check passes with no emulator.

<details><summary>Reference — full rubric</summary>

**Seven definitions copy name, description and input shape verbatim** (`definitions-verbatim`, minScore 8) — Every Tool definition reproduces the existing name, DESCRIPTION text and zod raw shape exactly so the later switch is byte-identical.
- A text diff of each description string against the DESCRIPTION constants in server.ts shows zero differences (including whitespace and punctuation)
- Input shapes: device_list {}; device_boot, device_status, device_shutdown {device}; app_info, app_launch, app_terminate {device, appId}, with the same zod refinements/descriptions as server.ts
- Names exactly device_list, device_boot, device_status, device_shutdown, app_info, app_launch, app_terminate
- device-tools.ts exports the four Device Tools and app-tools.ts the three App Tools, no per-Tool files
Failure examples: Description retyped and a hyphen or trailing period changed; zod .describe() text on an argument omitted; app_terminate placed in device-tools.ts; Shape copied from a use case's input type rather than server.ts so min-length rules differ

**defineTool yields a uniform type with no casts** (`mixed-list-no-casts`, minScore 7) — defineTool keeps author-side input typing but returns one uniform ToolDefinition so a mixed array needs no casts.
- A mixed array of all 7 definitions compiles with no 'as', 'as unknown as' or any in src/interface/mcp (grep the new files)
- run takes (input, {signal}) with signal typed AbortSignal | undefined
- Inside a definition's run, input is typed from its zod shape (a wrong field name fails tsc)
- device_boot forwards signal to its use case; the other six do not require it
Failure examples: Array typed ToolDefinition<any>[] to avoid generics; as unknown as cast inside defineTool leaking to every call site; device_boot ignores signal so cancellation breaks once registered

**Real-definitions test checks order, required args and key phrases** (`definitions-test-strength`, minScore 7) — tool-definitions.test.ts verifies the real definitions, not fakes, against today's contract.
- Test asserts exact name order of the 7 Tools
- Test asserts required arguments per Tool (e.g. device for device_boot; device and appId for app tools; none for device_list)
- Test asserts the key description phrases that current server.test.ts checks (compare phrase list to server.test.ts)
- Test fails if a definition is removed or renamed (mutation check by editing one name)
Failure examples: Test only checks count equals 7; Phrases checked are new ones rather than those server.test.ts asserts today; Order not asserted so reordering changes tools/list unnoticed

**Additive change inside the interface layer** (`additive-and-layer`, minScore 8) — The phase only adds modules under src/interface/mcp; server.ts and main.ts are untouched and imports flow inward only.
- git diff shows server.ts, main.ts and server.test.ts unchanged
- New modules import from src/application (and domain) but nothing in src/application or src/infrastructure imports them
- No duplication of use case logic in run bodies; each run is a single call to its use case's execute
Failure examples: Definitions registered into server early, creating duplicate tool names; run bodies re-implement device lookup instead of calling the use case; Application layer imports ToolDefinition type

Healer hint: Most likely failure is a drifted description string or zod shape because it was retyped; copy the constants directly from server.ts and diff them, and replace any cast in defineTool with proper generic inference.
</details>

### Phase 4 — Change the server to register Tool definitions
Technical ID: change-server-to-register-definitions · Device Automation · interface · medium

**Goal** — Make createServer register whatever Tool definitions it is given and apply the envelope uniformly, removing ServerDeps and its 7 per-Tool fields, and remove the delivered entry from docs/architecture-backlog.md. Result: createServer takes Tool definitions, ServerDeps no longer exists, the backlog entry is removed, and npm run check passes.

**Why** — This is the step that makes defining a Tool one place instead of four: adding app_install later means writing one definition. The server applies runTool to every definition so no Tool can skip or customise the mapping. Server tests become simpler because they run on small fake definitions with no casts.

**Changes**
- Boot Medium_Phone_API_36.1 with device_boot or the emulator CLI before the smoke run (no emulator is running now).
- Change createServer to take a list of Tool definitions. For each, call server.registerTool with the definition's name, description and input shape, and a handler that returns toMcpContent(await runTool(() => def.run(args, {signal: extra.signal}))). Delete ServerDeps and the transitional per-Tool handlers. Keep readPackageVersion in server.ts. The SDK's plain-text validation error for a missing or non-string argument stays the one non-envelope case.
- Rewrite server.test.ts to run against small fake Tool definitions with no as-unknown-as casts, covering success, failure (DomainError code and hint, unexpected error becomes COMMAND_FAILED), cancellation pass-through once, and the SDK plain-text validation error. Envelope behaviour is not retested here because tool-result.test.ts owns it.
- Change main.ts to build the 7 use cases as it does now and pass the Device Tool and App Tool definitions to createServer.
- Delete the 'One place to define a Tool' entry from docs/architecture-backlog.md and keep the 'Boot port and Ownership' entry untouched.
- Run a manual smoke on the real emulator: start the server over stdio, call tools/list, and confirm the 7 Tools, order and descriptions match the pre-change output. Record the command and output in docs/roadmaps/emulator-mcp/discoveries.md, and record the definition-shape decision in decisions.md.

**Files / areas**
- src/interface/mcp/server.ts
- src/interface/mcp/server.test.ts
- src/interface/main.ts
- docs/architecture-backlog.md

**How to verify**
- MCP output unchanged after switching registration: The real-emulator stdio smoke captures tools/list showing the 7 Tools in order device_list, device_boot, device_status, device_shutdown, app_info, app_launch, app_terminate with descriptions equal to the pre-change output (diff against previously recorded output in discoveries.md or git history)
- Server tests use small fake definitions with full coverage: No 'as unknown as' or 'any' casts in server.test.ts (grep)
- ServerDeps gone, main.ts wiring and readPackageVersion intact: grep for ServerDeps across src returns nothing
- Backlog entry removed, decisions and smoke evidence recorded: docs/architecture-backlog.md no longer contains 'One place to define a Tool' and still contains 'Boot port and Ownership' byte-for-byte unchanged

**Done when** — createServer takes Tool definitions, ServerDeps no longer exists, the backlog entry is removed, and npm run check passes. Every check under *How to verify* passes its bar.

**Depends on** — Add Tool definitions for Device and App Tools

**Guards**
- g7: delivers and removes the 'One place to define a Tool' entry from docs/architecture-backlog.md, keeping the 'Boot port and Ownership' entry as is.
- g5: the manual real-emulator smoke run is recorded as evidence in discoveries.md.
- g6: npm run check passes with no emulator.
- g3: no infrastructure file imports from the interface layer.

<details><summary>Reference — full rubric</summary>

**MCP output unchanged after switching registration** (`mcp-output-byte-identical`, minScore 8) — tools/list order, descriptions, input schemas and every Tool Result's JSON bytes are identical to before, and the SDK plain-text validation error remains the sole non-envelope case.
- The real-emulator stdio smoke captures tools/list showing the 7 Tools in order device_list, device_boot, device_status, device_shutdown, app_info, app_launch, app_terminate with descriptions equal to the pre-change output (diff against previously recorded output in discoveries.md or git history)
- One real Tool call result bytes (success and one failure) match the earlier recorded envelope form
- A call with a missing or non-string argument still returns the SDK's plain-text validation error, not an envelope
- createServer applies runTool to every definition, and no definition can bypass it
Failure examples: Description order changes because definitions array is built in a different order in main.ts; Failure of an unexpected Error now reaches the SDK as a protocol error because runTool wrap was omitted; Smoke output pasted from memory instead of an actual run

**Server tests use small fake definitions with full coverage** (`server-tests-fakes-no-casts`, minScore 7) — server.test.ts runs on small fake Tool definitions without casts and covers success, failure, cancellation pass-through and the SDK validation error, without retesting the envelope.
- No 'as unknown as' or 'any' casts in server.test.ts (grep)
- Tests exist for: success, DomainError code and hint reaching the client, unexpected error becoming COMMAND_FAILED, cancellation signal reaching run, SDK plain-text validation error
- A test over real definitions (names, required args, description phrases) still passes, from the previous phase
- Every non-envelope assertion present in the old server.test.ts has an equivalent or is justified in the diff
- Envelope mapping is not asserted separately here (tool-result.test.ts owns it)
Failure examples: Cancellation test only checks signal is defined, not that the aborted state is observed by run; Validation-error test dropped when rewriting; Fake definitions require a cast to fit the mixed list (plausible)

**ServerDeps gone, main.ts wiring and readPackageVersion intact** (`serverdeps-removed-wiring`, minScore 8) — createServer takes a list of Tool definitions; ServerDeps and its per-Tool fields no longer exist; main.ts builds the 7 use cases and passes the definitions.
- grep for ServerDeps across src returns nothing
- createServer's signature accepts definitions; the transitional per-Tool handlers are deleted
- readPackageVersion remains in server.ts and server version in the initialize response is unchanged
- main.ts constructs the same 7 use cases with the same dependencies and passes Device Tools plus App Tools definitions
- Interface imports only inward; no file under src/infrastructure or src/application imports from src/interface (lint passes without disables)
Failure examples: ServerDeps retained as an unused type; main.ts forgets to pass one App Tool so only 6 are registered; readPackageVersion removed with ServerDeps

**Backlog entry removed, decisions and smoke evidence recorded** (`docs-and-evidence-updated`, minScore 7) — The delivered refactoring entry is removed from the backlog, the Boot port and Ownership entry is untouched, and the real-emulator smoke is recorded with command and output.
- docs/architecture-backlog.md no longer contains 'One place to define a Tool' and still contains 'Boot port and Ownership' byte-for-byte unchanged
- discoveries.md has the exact stdio command and the actual tools/list output, with the emulator state noted
- decisions.md records the definition-shape decision (fields, defineTool, runTool applied by server)
- Uncommitted pre-existing edits to blockers.md/discoveries.md are preserved (appended, not overwritten)
Failure examples: Boot port and Ownership entry accidentally trimmed while deleting the other; Smoke recorded as 'verified' without the command or output; discoveries.md rewritten from scratch losing prior horizons' notes

Healer hint: Most likely failure is a lost non-envelope server test or a changed tools/list order or description; diff tools/list output and the old server.test.ts assertions against the new ones and restore whatever was dropped.
</details>

### Phase 5 — Add a script that builds a test .apk
Technical ID: add-test-apk-build-script · Device Automation · cross-cutting · small

**Goal** — Add a documented, reproducible shell script that builds a signed, installable, launchable one-activity .apk (an Android app package file) with aapt2, d8 and apksigner under an explicit JAVA_HOME, plus a second variant with no launcher entry. Result: tools/test-apk/build.sh builds a signed .apk that installs and launches on the real emulator, with the smoke evidence and size decision recorded.

**Why** — The install captures need a real .apk to install and launch, and horizon 5's smoke runs showed the toolchain is unverified on this machine because the java on PATH is a macOS stub. The no-launcher variant answers whether an installed app without a launcher activity gives the same monkey exit 252 output as an absent package, which horizon 5 assumed without a capture.

**Changes**
- Boot Medium_Phone_API_36.1 with device_boot or the emulator CLI before the install-and-launch proof (no emulator is running now).
- Write build.sh that sets JAVA_HOME to the Android Studio JBR path (quoted, it contains a space), then runs javac against platforms/android-36/android.jar, d8 to dex, aapt2 link, zipalign and apksigner with a throwaway keystore created by keytool. Keep it outside src so tsc, ESLint and Vitest ignore it; make no config change.
- Add a manifest and a minimal MainActivity (LAUNCHER intent filter) and a flag that builds a variant whose manifest has no LAUNCHER intent filter.
- Run the script, then install and launch the result on a real emulator (boot Medium_Phone_API_36.1 first; adb currently lists none) to prove it is installable and launchable. Record commands, output and the .apk size in docs/roadmaps/emulator-mcp/discoveries.md.
- Decide from the size whether the binary is committed or rebuilt on demand, record it in decisions.md, and mark the 'apk toolchain' blocker resolved in blockers.md.

**Files / areas**
- tools/test-apk/build.sh
- tools/test-apk/AndroidManifest.xml
- tools/test-apk/src/MainActivity.java
- tools/test-apk/README.md

**How to verify**
- Script builds a signed apk from a clean checkout: Running bash tools/test-apk/build.sh with the java on PATH untouched and a clean output dir produces a .apk and exits 0
- Both variants exist and differ only in the LAUNCHER filter: aapt2 dump badging on the default apk lists a launchable-activity; on the no-launcher variant it does not
- Install and launch proven on a real emulator and recorded: discoveries.md contains the literal adb install and launch commands with actual output (Success, and launch evidence such as monkey or am start output)
- Tooling lives outside src and leaves repo config untouched: git diff shows no changes to tsconfig.json, eslint.config.js, vitest config or package.json scripts

**Done when** — tools/test-apk/build.sh builds a signed .apk that installs and launches on the real emulator, with the smoke evidence and size decision recorded. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g5: tools/test-apk/build.sh invokes SDK programs from a developer script, not from server code, so the Command Runner rule for production code is unaffected; the apk is built only for fixtures and the smoke run.
- g6: files under tools/ are outside tsc include ['src'], vitest include src/**/*.test.ts and ESLint's typed-lint scope, so npm run check is unaffected.

<details><summary>Reference — full rubric</summary>

**Script builds a signed apk from a clean checkout** (`build-reproducible-from-script`, minScore 7) — tools/test-apk/build.sh builds the signed one-activity apk using only aapt2, d8, zipalign, apksigner, javac and keytool under an explicit JAVA_HOME, with no dependence on the macOS java stub.
- Running bash tools/test-apk/build.sh with the java on PATH untouched and a clean output dir produces a .apk and exits 0
- JAVA_HOME is set explicitly inside the script, with the path quoted for the space
- The keystore is throwaway and created by keytool in the script; no committed private key beyond that and none outside tools/
- apksigner verify on the produced apk exits 0
- README.md lists prerequisites, exact command, outputs and the variant flag, and a second developer can follow it
- Script fails loudly (set -e) with a clear message if a tool path is missing
Failure examples: Script works only because the developer's shell has JAVA_HOME exported; Output of the first build is reused, so a clean build was never exercised (plausible); Paths hardcoded to a build-tools version without a message when missing

**Both variants exist and differ only in the LAUNCHER filter** (`launcher-and-nolauncher-variants`, minScore 7) — The default build has a MAIN/LAUNCHER activity and the flagged variant has none, otherwise identical.
- aapt2 dump badging on the default apk lists a launchable-activity; on the no-launcher variant it does not
- The two apks have distinct output file names and ideally package ids documented in README
- Single flag or argument selects the variant; documented in README
Failure examples: Flag accepted but manifest unchanged, so both variants launch; Variant overwrites the default apk at the same path; Manifest missing android:exported on the activity so install fails on API 36 (plausible)

**Install and launch proven on a real emulator and recorded** (`real-install-launch-proof`, minScore 7) — The default apk was installed and launched on a real emulator, with exact commands, output and size recorded in discoveries.md.
- discoveries.md contains the literal adb install and launch commands with actual output (Success, and launch evidence such as monkey or am start output)
- The .apk byte size is recorded
- decisions.md records commit-binary vs rebuild-on-demand, with the reason derived from that size
- blockers.md marks the apk toolchain blocker resolved with a pointer to the evidence
- If the binary is committed its size matches the recorded number
Failure examples: Install proof recorded for the no-launcher variant only; Output paraphrased rather than pasted; Blocker closed without evidence

**Tooling lives outside src and leaves repo config untouched** (`outside-src-tooling-isolation`, minScore 8) — All apk build files live under tools/test-apk and no tsc, ESLint or Vitest config was changed to accommodate them.
- git diff shows no changes to tsconfig.json, eslint.config.js, vitest config or package.json scripts
- No file from tools/test-apk is under src/
- The Java source is not picked up by npm run check (check still passes)
- Build outputs (dex, class files, keystore) are git-ignored or deliberately committed per the size decision
Failure examples: Build artifacts class files left untracked and committed accidentally; eslint ignore list edited to silence tools/ files; Script placed in src/infrastructure for convenience

Healer hint: Most likely failure is a toolchain or environment problem (stub java on PATH, wrong build-tools or android.jar path, or missing exported flag in the manifest); set JAVA_HOME explicitly to the Android Studio JBR, verify each tool path, and check apksigner verify and aapt2 badging before installing.
</details>

### Phase 6 — Capture adb install output and timing as fixtures
Technical ID: capture-adb-install-output · Device Automation · cross-cutting · small

**Goal** — Record real stdout, stderr, exit code and duration of 'adb -s <serial> install -r' for each case, plus the monkey output for the no-launcher app, and commit them as fixtures. This is the evidence gate for the install slice. Result: A committed set of adb-install capture fixtures (first install, reinstall, corrupt file, missing file, Device not running, mid-boot or an explicit 'mid-boot unproven' record), a timing file and a no-launcher monkey fixture exists in src/infrastructure/android/__fixtures__/, with every install blocker closed or explicitly left open.

**Why** — adb install can print a failure in text while exiting 0, and its behaviour mid-boot and against the 30 s Adb command timeout and 60 s MCP client timeout is unknown. Under the project rule that parsers are written only from committed fixtures, no install adapter or error code may be planned until these captures exist.

**Changes**
- Boot Medium_Phone_API_36.1 with device_boot or the emulator CLI first (no emulator is running now); 'mid-boot unproven' is an accepted way to finish if the window cannot be hit.
- On the real emulator run adb install -r with the test .apk and record stdout, stderr, exit code and wall-clock time for: first install, reinstall, corrupt or non-.apk file, missing host file, Device not running and the mid-boot window (adb state device, sys.boot_completed empty). Commit each as adb-install.<scenario>.{stdout,stderr,exitcode}.txt following the existing __fixtures__ naming, plus a timing note, with one file per capture and no new fixture helpers.
- If the mid-boot window cannot be hit after a reasonable number of cold-boot attempts, record 'mid-boot unproven' per the horizon 3 decision and capture nothing invented.
- Install the no-launcher variant, run monkey against it and commit the output as a fixture; compare it with the existing not-installed monkey capture and record whether horizon 5's APP_NOT_INSTALLED hint wording stays correct.
- Update blockers.md and discoveries.md: close or explicitly leave open each of install output, mid-boot install, timing against 30 s and 60 s, installed-without-LAUNCHER, and the per-call timeout question (answered: Command Runner takes timeoutMs per call). Rewrite next-horizon-brief.md for horizon 7 with the install slice listed as ready or blocked and the pointer to docs/architecture-backlog.md for 'Boot port and Ownership' kept.

**Files / areas**
- src/infrastructure/android/__fixtures__/adb-install.first-install.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/adb-install.reinstall.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/adb-install.corrupt-file.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/adb-install.missing-file.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/adb-install.device-not-running.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/adb-install.mid-boot.{stdout,stderr,exitcode}.txt
- src/infrastructure/android/__fixtures__/adb-install.timing.txt
- src/infrastructure/android/__fixtures__/monkey-launch.no-launcher.{stdout,stderr,exitcode}.txt
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/next-horizon-brief.md

**How to verify**
- Fixtures are genuine adb output with exit code and timing: For each of first-install, reinstall, corrupt-file, missing-file, device-not-running there are three files adb-install.<scenario>.{stdout,stderr,exitcode}.txt under src/infrastructure/android/__fixtures__/ following existing naming
- Every scenario present or explicitly recorded as unproven: Fixture files for first install, reinstall, corrupt file, missing file, device not running exist
- Blockers and discoveries record exact commands and outputs: blockers.md addresses each of: install output, mid-boot install, timing vs 30 s and 60 s, installed-without-LAUNCHER, monkey exit 137, per-call timeout in Command Runner (each marked closed with evidence or open with reason)
- Next-horizon brief updated and no parser or ErrorCode added: next-horizon-brief.md for horizon 7 states install slice ready or blocked and why, referencing the capture files

**Done when** — A committed set of adb-install capture fixtures (first install, reinstall, corrupt file, missing file, Device not running, mid-boot or an explicit 'mid-boot unproven' record), a timing file and a no-launcher monkey fixture exists in src/infrastructure/android/__fixtures__/, with every install blocker closed or explicitly left open. Every check under *How to verify* passes its bar.

**Depends on** — Add a script that builds a test .apk

**Guards**
- g5: captures are real output only, so a later parser is written from committed fixtures; no new ErrorCode is added here because only a Tool that emits it may add one.
- g6: fixtures are .txt files that no test reads yet, so npm run check is unaffected.

<details><summary>Reference — full rubric</summary>

**Fixtures are genuine adb output with exit code and timing** (`real-captures-only`, minScore 8) — Every fixture is the unedited output of an actual adb -s <serial> install -r run, stored as stdout, stderr and exitcode files per scenario plus a timing file.
- For each of first-install, reinstall, corrupt-file, missing-file, device-not-running there are three files adb-install.<scenario>.{stdout,stderr,exitcode}.txt under src/infrastructure/android/__fixtures__/ following existing naming
- Exit code files hold a bare number consistent with the output (e.g. a capture with 'Failure [INSTALL_...]' on stdout records whatever the real exit code was, not assumed)
- adb-install.timing.txt lists wall-clock seconds per scenario and is compared against the 30 s Adb and 60 s MCP timeouts
- Re-running one scenario reproduces output equivalent to the stored fixture (same text modulo timing and serial)
- No hand-written, trimmed or placeholder content; no trailing edits beyond what existing fixtures do
Failure examples: stderr file left empty because the capture command merged 2>&1 into stdout (plausible); Fixture text typed from memory of adb output; Exit code recorded as 0 because the shell reported the wrapper's status, not adb's; Timing numbers rounded or invented

**Every scenario present or explicitly recorded as unproven** (`scenario-completeness-explicit`, minScore 8) — Each of the six install scenarios and the no-launcher monkey capture exists, or is explicitly recorded as unproven in discoveries.md with the attempts made.
- Fixture files for first install, reinstall, corrupt file, missing file, device not running exist
- Mid-boot scenario either has its fixture set (with adb state device and empty sys.boot_completed evidence noted) or discoveries.md says 'mid-boot unproven' with the number of cold-boot attempts
- monkey-launch.no-launcher.{stdout,stderr,exitcode}.txt exists, captured from the no-launcher apk installed on the emulator
- No invented fixture exists for any unproven scenario
- Corrupt-file capture used a real non-apk file, and missing-file capture a genuinely absent host path
Failure examples: Mid-boot fixture is actually a captured run on a fully booted device; Scenarios silently omitted without any note; No-launcher monkey capture taken from the default (launchable) apk

**Blockers and discoveries record exact commands and outputs** (`blockers-discoveries-closed-with-commands`, minScore 7) — blockers.md and discoveries.md close or explicitly leave open each install-related blocker, with the exact commands run.
- blockers.md addresses each of: install output, mid-boot install, timing vs 30 s and 60 s, installed-without-LAUNCHER, monkey exit 137, per-call timeout in Command Runner (each marked closed with evidence or open with reason)
- discoveries.md includes the literal commands used for each capture and a comparison of no-launcher monkey output to the not-installed capture, with a verdict on whether APP_NOT_INSTALLED hint wording remains correct
- Per-call timeout answer is backed by a file reference in Command Runner (timeoutMs param)
- Earlier uncommitted edits in these two files are preserved
Failure examples: Blocker marked closed with a summary but no command or output; Hint-wording question skipped; Existing content overwritten when updating blockers.md

**Next-horizon brief updated and no parser or ErrorCode added** (`brief-and-no-premature-code`, minScore 7) — The brief states the install slice as ready or blocked based on the captures, keeps the backlog pointer, and no install code, parser or ErrorCode is added.
- next-horizon-brief.md for horizon 7 states install slice ready or blocked and why, referencing the capture files
- The brief keeps the pointer to docs/architecture-backlog.md for Boot port and Ownership
- git diff has no new ErrorCode, no install method on Adb and no parser under src/ (only __fixtures__ txt files plus docs)
- npm run check unaffected (no test reads the fixtures yet), and no new fixture helper code was added
Failure examples: A INSTALL_FAILED ErrorCode added early; Brief says 'ready' while the mid-boot or timing capture is missing and unmentioned; Pointer to the backlog dropped when rewriting the brief

Healer hint: Most likely failure is a capture that is not real or incomplete (merged streams, wrong exit code, or the mid-boot window missed); re-run the scenario directly with adb capturing stdout, stderr and exit code separately, and if the window cannot be hit record 'mid-boot unproven' rather than inventing a fixture.
</details>

## Discovery findings
| Area | Finding | File | Implication |
|---|---|---|---|
| Tool registration today | src/interface/mcp/server.ts (106 lines): interface ServerDeps with 7 readonly use-case fields; createServer(deps) registers each Tool via server.registerTool(name,{description:<X>_DESCRIPTION const,inputSchema},handler). Zod shapes: device_list {}; device_boot/status/shutdown {device:z.string()}; app_info/launch/terminate {device,appId: z.string()}. Handlers do toMcpContent(await deps.x.execute(args)). server.ts also has readPackageVersion (readFileSync of package.json; fs allowed in interface). | src/interface/mcp/server.ts | Convert to Tool definition {name, description, inputShape, run(input,{signal})}; keep the 7 DESCRIPTION strings verbatim (byte-identical tools/list) in device-tools.ts and app-tools.ts; createServer registers definitions uniformly; keep readPackageVersion in server.ts. |
| Cancellation path | Only device_boot receives the signal: handler passes {signal: extra.signal} to BootDevice.execute(input, options:{signal?: AbortSignal/undefined}={}). Other 6 use cases take only input. | src/application/boot-device.ts | Uniform behaviour signature (input,{signal}); non-boot use cases ignore it; keep `/ undefined` on signal so fakes need no casts. |
| Error to Tool Result today | src/application/tool-result.ts (24 lines): ToolFailure/ToolSuccess/ToolResult, ok(), fail(), toFailure(thrown) (DomainError keeps code/hint; else COMMAND_FAILED, no stack). All 7 use cases wrap body in try{...return ok({...})}catch(t){return toFailure(t)}. tool-result-mapper.ts (7 lines) toMcpContent(ToolResult)->CallToolResult: JSON.stringify as one text content, isError only when !ok. | src/application/tool-result.ts | Add one application-layer function that runs a behaviour and returns a Tool Result; use cases drop try/catch and return plain data (ListDevices {devices}; Boot/Status/Shutdown {device}; AppInfo {app:{id,installed}}; Launch/Terminate {app:{id}}). Shutdown's early ok() return becomes a plain return. |
| Tests that change in Tool conversion | server.test.ts is 394 lines; builds createServer with `as unknown as` casts for 6 use cases and one real ListDevices; per-Tool describes check tools/list order, required args, description phrases, failure envelope, unexpected throwable -> COMMAND_FAILED, plus device_boot cancellation. Application tests: ~46 envelope-related lines across 7 use-case test files (boot 131 lines, shutdown 111, app-info 99, launch 93, terminate 93, list 73, status 52) plus tool-result.test.ts (51 lines). | src/interface/mcp/server.test.ts | Rewrite server.test.ts wholesale (fake definitions + one real-definitions test preserving order [device_list, device_boot, device_status, device_shutdown, app_info, app_launch, app_terminate]); edit all 7 use-case tests to assert returned data / raised DomainError; tool-result.test.ts becomes the single envelope test place. Budget this as 2 phases. |
| main.ts wiring | src/interface/main.ts (69 lines): Adb(runner,{adbPath:'adb',commandTimeoutMs:30_000}), catalog, booter (bootTimeoutMs 120_000, pollIntervalMs 1_000), stopper (shutdownTimeoutMs 15_000), inspector/launcher/terminator over Adb, then createServer({7 deps}). All paths/timeouts are literals; no config reading. exit-cleanup.ts is in src/interface. | src/interface/main.ts | After conversion main.ts builds use cases and passes definitions; install timeout needs a decision (new literal or Adb per-call option) — no config mechanism exists. |
| Adb timeout | src/infrastructure/android/adb.ts (82 lines): entry points listEmulators(), shell(serial,args), console(serial,args), commandFailed(); private run(args) always passes {timeoutMs: config.commandTimeoutMs}. shell() maps stderr `adb: device '<serial>' not found` and exit 20 `cmd: Can't find service: <word>` to DEVICE_NOT_BOOTED. Install is not a shell subcommand, so shell()'s matchers do not apply. | src/infrastructure/android/adb.ts | Per-call timeout needs only a private run(args,timeoutMs?) change in Adb; add an install entry point only after captures; do not reuse shell() matchers without evidence. |
| Command Runner per-call timeout | CommandRunner.run(command,args,{timeoutMs}) is per call by interface; NodeCommandRunner spawns shell:false, kills on timeout -> COMMAND_TIMEOUT; FakeCommandRunner records {command,args,timeoutMs}, scripted by JSON key; unscripted calls reject. No cwd/env option. | src/infrastructure/command/command-runner.ts | Answers the per-call-timeout blocker: no runner change needed; FakeCommandRunner.calls[].timeoutMs lets a test assert install's own timeout. |
| Fixtures | __fixtures__ holds ~70 flat .txt files named <command>.<scenario>.{stdout,stderr,exitcode}.txt (scenarios: success, not-installed, device-not-running, mid-boot) plus a few single captures and adb-shell-quoting-probe.json. No binaries so far. 9 infrastructure test files read fixtures with node:fs. | src/infrastructure/android/__fixtures__ | Name install captures adb-install.{first-install,reinstall,corrupt-file,missing-file,device-not-running,mid-boot}.{stdout,stderr,exitcode}.txt plus a timing file; test apk sources/build script could live beside them or under tools/. |
| Repo settings vs binary apk and build script | tsconfig include ["src"]; vitest include src/**/*.test.ts; eslint ignores only dist and node_modules (lints **/*.js untyped, TS under projectService); .gitignore only node_modules, dist. No tools/ or scripts/ dir. | eslint.config.js | A .apk and a bash build script (.sh) are untouched by tsc/eslint/vitest/git; a .ts script outside src would fail typed linting. Recommend bash script plus Java/manifest sources under tools/test-apk/ or the fixtures folder; no config change. |
| Toolchain feasibility | ~/Library/Android/sdk build-tools 34.0.0, 35.0.0, 36.1.0 each have aapt2, d8, apksigner, zipalign; platforms android-31..36 with android.jar. `java` on PATH and java_home are macOS stubs; Android Studio JBR at '/Applications/Android Studio.app/Contents/jbr/Contents/Home' has java, javac, keytool; Homebrew openjdk@17 also present. d8/apksigner need explicit JAVA_HOME (path has a space: quote). Build not run (read-only). | ~/Library/Android/sdk/build-tools/36.1.0 | Build is plausible: javac -> d8 -> aapt2 link with android.jar -> zipalign -> apksigner with a throwaway keystore. Phase must verify by actually building and installing. |
| Emulator state | `adb devices` currently lists no emulator. |  | Captures and smoke run need the executor to boot Medium_Phone_API_36.1 first; mid-boot and device-not-running captures must be staged deliberately. npm run check needs no emulator. |
| Backlog and glossary | docs/architecture-backlog.md still has both entries. GLOSSARY.md defines Tool (line 31) and Tool Result (line 35); 'App Package File' is not defined. | docs/architecture-backlog.md | Tool phase deletes the Tool entry from the backlog (keeps Boot port entry); install slice adds an 'App Package File' term to GLOSSARY.md before using it. |
| guard g1/g2: fs ban and value-object model | eslint forbids child_process/fs imports in src/domain and src/application (tests included). src/domain/app/app-id.ts (28 lines) is the value-object model: branded string, AppId.parse(raw) throwing DomainError INVALID_ARGUMENT with hint. Ports in src/domain/app: app-inspector, app-launcher, app-terminator. No non-test infrastructure code uses fs yet. | src/domain/app/app-id.ts | AppPackageFile.parse must be pure (absolute path, .apk suffix, length cap); the file-exists check lives in infrastructure (installer adapter using node:fs) and that is recorded as a decision; domain/application tests cannot read fixtures via fs. |
| guard g5: binding decisions and open blockers | Binding: external programs via Command Runner; new ErrorCode only by the Tool that first emits it; parsers from committed fixtures; every Tool slice ends with a manual smoke run. Open blockers: install output formats, install mid-boot, install timing vs 30 s / 60 s, apk toolchain, host path validation location, installed-without-LAUNCHER monkey output, monkey 137 on a Booted Device, per-call timeout (answered above). | docs/roadmaps/emulator-mcp/blockers.md | Evidence phase resolves each blocker line with a pointer to capture files. A second apk variant without a LAUNCHER filter would answer the monkey 252 question. |
| Existing Tools reuse for install smoke chain | App Info's pm path parser (17 lines) and monkey-launch-parser (15 lines, exit 252 handling) exist; app_info/launch/terminate use lookUpBootedDevice. | src/infrastructure/android/monkey-launch-parser.ts | Chain install -> app_info -> app_launch -> app_terminate works with existing Tools unchanged; install should use lookUpBootedDevice and add its own readiness matcher only if the mid-boot capture shows a distinct failure. |
| Horizon 5 as shipped | Horizon 5: 5 phases, 0 amendments, 0 overrides, 2 grade failures healed, both on smoke evidence. ~271 tests green. | docs/roadmaps/emulator-mcp/horizons/horizon-05-adb-device-lookup-app-launch-terminate-roadmap.status.json | Plan explicit smoke-evidence artifacts (discoveries.md entries with commands and output) for the apk/capture and install phases. Rough cut: Tool conversion 2 phases, apk build 1, captures 1, install slice up to 3 = 7. |
| Tool type shape caveat | MCP SDK 1.31.0 registerTool with zod 4.6.5 raw shapes; extra.signal carries the signal; device_list uses inputSchema {}. SDK validation error for missing/non-string argument is plain text and is tested. | src/interface/mcp/server.test.ts | A generic Tool<S extends z.ZodRawShape> needs a defineTool<S>() helper that erases S safely so a heterogeneous list needs no casts; decide in the opening phase. |
| Project memory to update | next-horizon-brief.md carries the backlog pointer; MAP.md, state, decisions, discoveries, blockers exist. | docs/roadmaps/emulator-mcp/next-horizon-brief.md | Closure updates memory, rewrites the brief for horizon 7 keeping the Boot port backlog pointer. |

## Repo guards this plan works under
| Enforces | When | Where | Phases |
|---|---|---|---|
| Files under src/domain (tests included) may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules. | on lint (npm run lint, part of npm run check) | eslint.config.js | all (repo-wide) |
| Files under src/application (tests included) may not import from src/infrastructure or src/interface, nor child_process or fs modules. | on lint (npm run lint, part of npm run check) | eslint.config.js | Add one function that turns a run into a Tool Result, Change the 7 use cases to return plain data |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Change the 7 use cases to return plain data, Add Tool definitions for Device and App Tools, Change the server to register Tool definitions |
| no-console is an error everywhere except console.error (stdout carries the MCP protocol); typescript-eslint recommendedTypeChecked is on (no floating or misused promises). | on lint (npm run lint, part of npm run check) | eslint.config.js | all (repo-wide) |
| Every external program runs only through the Command Runner (argument array, no shell, mandatory timeout); a new ErrorCode is added only by the Tool that first emits it; parsers are written from committed fixtures; each Tool slice ends with a manual smoke run on a real emulator. | every phase (binding project decisions) | docs/roadmaps/emulator-mcp/decisions.md | Change the server to register Tool definitions, Add a script that builds a test .apk, Capture adb install output and timing as fixtures |
| npm run check (tsc --noEmit strict, eslint ., vitest run) must pass with no emulator running. | the repo gate run by VERIFY | package.json | Add one function that turns a run into a Tool Result, Change the 7 use cases to return plain data, Add Tool definitions for Device and App Tools, Change the server to register Tool definitions, Add a script that builds a test .apk, Capture adb install output and timing as fixtures |
| Two refactorings agreed with the user (Boot port and Ownership; One place to define a Tool) are scheduled by a planning run, never reopened; the Tool refactoring is due at the opening of the next horizon that adds a Tool; delivered entries are removed from the file; GLOSSARY.md defines the terms. | every planning run (brief + decisions) | docs/architecture-backlog.md | Add one function that turns a run into a Tool Result, Change the 7 use cases to return plain data, Add Tool definitions for Device and App Tools, Change the server to register Tool definitions |

## Out of scope
- Add App Package File value object (domain, pure absolute-path and .apk-suffix check, mirroring AppId) — fails YAGNI gate 1 (nothing needs it until captures decide what is validated); belongs to horizon 7 and must depend on the captures phase.
- Add Adb install entry point with per-call timeout (private run(args, timeoutMs?)) — fails YAGNI gate (capture-first rule): its shape depends on the captured timing and on whether DEVICE_NOT_BOOTED matchers apply; deferred to horizon 7.
- Add file-exists check and install adapter plus parser (infrastructure; first production node:fs import) — fails YAGNI gate (parser must come from committed captures, and the captures only land at the end of this horizon); deferred to horizon 7, not planned without captures.
- Add app_install Tool definition and new error codes — fails YAGNI gate (a code is added only by the Tool that first emits it, and the codes depend on captured failure texts); deferred to horizon 7 and written in the new Tool definition shape.
- Chained install -> app_info -> app_launch -> app_terminate smoke run on the real emulator — belongs inside the app_install phase in horizon 7 as a step, not a phase; blocked on the install slice.
- Boot Completion pre-check for install — fails YAGNI gate (only built if a mid-boot install capture shows a failure the adapter cannot map).
- Boot port and Ownership refactoring — not triggered: this horizon does not touch device lifecycle; stays in docs/architecture-backlog.md with its deadline (next lifecycle-touching horizon, and at the latest before the first iOS Booter adapter).
- app_uninstall, app_clear_data, activity-specific launch, rich app info, iOS, per-device action queue, unified clock, Command Runner lint rule, shared test-support extraction — fail YAGNI gate 1: no slice in this horizon makes them unavoidable.
- app_uninstall, app_clear_data: not needed for install and the brief defers them until a slice makes one unavoidable.
- Activity-specific launch and rich app info (versions, permissions, dumpsys): the brief excludes them; install only needs the existing launch/info Tools for the chained smoke run.
- iOS and simctl (including any iOS Booter or install adapter): the vision defers it, and none of this horizon's slices needs it.
- Boot port and Ownership refactoring: scheduled in docs/architecture-backlog.md for the next horizon that touches device lifecycle (or before the first iOS Booter); install does not touch lifecycle, so it stays in the backlog with its pointer carried into the next brief.
- A per-device action queue and a unified clock: not unavoidable for install; the backlog explicitly limits the clock work to removing the duplicate realTimer, and only as part of Boot port and Ownership.
- Command Runner lint rule (enforcing that every external program goes through the Command Runner): the brief keeps it out until a slice makes it unavoidable.
- Shared test-support extraction (FakeChild, FakeTimer, fixture loader duplication): deferred in earlier horizons and by the brief.
- Screenshot, UI, log, open_url, set_permission Tools and binary stdout support in the Command Runner: later horizons; install does not need binary output.
- A Boot Completion pre-check or any readiness mechanism for install unless a mid-boot capture shows a failure Adb cannot map from output: capture-first rule, decision 2026-10-01 (horizon 3).
- Merging Booter and Stopper adapters: settled by docs/adr/0001-booter-and-stopper-stay-separate.md, not reopened.
- Reopening settled architecture-backlog entries or horizon 1 to 5 decisions (envelope stays in the application layer; DeviceId, Name/Address, Running vs Booted terms): decisions are binding.
- A general artifacts-directory configuration subsystem and path confinement for other future Tools (screenshots, recordings): only the minimum the App Package File value object needs for install is decided here, and only if the install slice is built.
- Producing install parser, error codes or adapter if the install captures are not complete: the install slice moves to horizon 7 instead.

## Success criteria
- Add one function that turns a run into a Tool Result: A tested runTool function exists in src/application/tool-result.ts and npm run check passes.
- Change the 7 use cases to return plain data: All 7 use cases return plain data and raise errors, with their tests asserting data and DomainError and no envelope; npm run check passes.
- Add Tool definitions for Device and App Tools: The device-tools.ts and app-tools.ts modules export the 7 Tool definitions, and a test over them passes in npm run check.
- Change the server to register Tool definitions: createServer takes Tool definitions, ServerDeps no longer exists, the backlog entry is removed, and npm run check passes.
- Add a script that builds a test .apk: tools/test-apk/build.sh builds a signed .apk that installs and launches on the real emulator, with the smoke evidence and size decision recorded.
- Capture adb install output and timing as fixtures: A committed set of adb-install capture fixtures (first install, reinstall, corrupt file, missing file, Device not running, mid-boot or an explicit 'mid-boot unproven' record), a timing file and a no-launcher monkey fixture exists in src/infrastructure/android/__fixtures__/, with every install blocker closed or explicitly left open.

Overall: Done and correct when all of the following are observable. (A) Tool refactoring: the 7 Tools (device_list, device_boot, device_status, device_shutdown, app_info, app_launch, app_terminate) are each one Tool definition (name, description, input shape, behaviour taking input and cancellation signal) under src/interface/mcp grouped as Device Tools and App Tools. ServerDeps and its per-Tool fields are gone, and one application-layer function is the only place errors become Tool Results. Use-case tests assert data and raised errors rather than envelopes. Envelope tests exist once. Server tests run on small fake definitions with no casts and cover success, failure and cancellation pass-through. One test over the real definitions checks names, required arguments and today's key description phrases. Tool output over MCP is byte-identical to before, and the SDK's plain-text validation error stays the one non-envelope case. (B) Evidence gate: a documented, reproducible build of a signed, installable, launchable one-activity .apk (aapt2/d8/apksigner under an explicit JAVA_HOME). Its location, source and build script are recorded, and committing the binary is decided from its size. `adb -s <serial> install -r` is captured as stdout/stderr/exit code plus timing for first install, reinstall, corrupt or non-.apk file, missing host file, Device not running, and the mid-boot window. Captures are committed as fixtures under src/infrastructure/android/__fixtures__/ and answer or explicitly leave open each open blocker (install output, mid-boot behaviour, timing against the 30 s and 60 s timeouts, apk toolchain, installed-without-LAUNCHER monkey output, monkey exit 137, per-call timeout in Command Runner). Blockers and discoveries are updated. (C) The install slice is deferred to horizon 7 with no parser, error code or Adb install method written; the rewritten next-horizon brief states whether it is ready or blocked on the captures. Throughout, `npm run check` (tsc --noEmit, eslint, vitest) passes with no emulator, existing lint boundaries stay intact, GLOSSARY.md terms are used, project memory (state, decisions, discoveries, blockers) is updated, and the next-horizon brief keeps the pointer to docs/architecture-backlog.md for every entry not yet delivered. The delivered 'One place to define a Tool' entry is removed from that file.

## Alignment Preview
The user saw the 6-phase preview and chose "Build as shown". Concerns raised: phase count (6, above the 3–5 target; kept because the refactoring chain is dependency-closed and the objective includes the evidence gate); app_install not in this horizon (stated in the preview); capture list incomplete and no emulator booted (fixed: every scenario is now listed, and boot steps added).

## Quality Gate
Path: full, one critic pass. Raised: 1 blocker, 1 major, 10 minor. The blocker (domain-shape-fit, "claims business but the phases are plumbing") was **not healed**: vision.md and the horizon 1 decision fix the project as business-shaped with one bounded context, so the shape stays; the work here is refactoring and evidence capture inside that context. Recorded as accepted debt. The major (success criteria still required app_install) was healed: part (C) now says the slice is deferred to horizon 7. Minor items healed for free: duplicate deferred entries removed; phase 2 got a g3 note. Accepted minor debt: phase 4 bundles a backlog edit and smoke run; phase 6 rewrites the brief; phase 2 spans application and interface by one transitional line.

## Cost
Agent calls: 7 against a stated 8–10 (Stage 1, Discovery, Stage 3, preview concerns, Stage 3.5, Stage 4, critic; no blocker verification, no patch call; the major was healed by the orchestrator directly instead of a healer call).

## Full analysis
Domain shape: business — The objective is about recognisable mobile-test-automation domain concepts (Devices, Tools, Tool Results, App Install, App Package File, Booted/Running) with an established ubiquitous language, so the DDD path applies even though much of the work is refactoring and capture machinery.

| Term | Meaning |
|---|---|
| Tool | One operation this server offers to an agent, such as listing Devices or reporting whether an app is installed; defined once as a Tool definition. |
| Tool Result | The answer a Tool gives an agent: either the data asked for, or an error with a code, a message and an optional hint. |
| Device | An emulator or simulator an agent can act on, known by its stable Name and, while Running, its Address. |
| Address | The handle commands are sent to; a Device has one only while it is Running (Android: adb serial). |
| Booted | A Running Device that is ready to take app commands (Boot Completion reached); app Tools require it. |
| Device lookup | Finding the one Device an agent referred to by Name or Address, optionally requiring it to be Booted (raising DEVICE_NOT_BOOTED). |
| Adb | The single point of contact with the Android Debug Bridge; the one place that builds COMMAND_FAILED for adb commands and recognises a Device that is not ready; gains an install entry point if the slice is built. |
| App Package File | Planned value object for the host .apk path an agent supplies to app_install (validated like App Identifier); defined by this horizon, not yet in GLOSSARY.md. |

**Assumptions**
- Horizon 6 adds a Tool (app_install), so 'One place to define a Tool' is mandatory as the opening phase, and app_install is written in the new shape only. If the install slice is deferred, the refactoring still opens horizon 6 because the user asked for it, and a later Tool then benefits.
- Horizon 5 shipped as recorded in state.md and decisions.md (Adb, Device identity/lookup, app_launch, app_terminate, seven ServerDeps fields); the planner must still verify the actual src files, including whether the Tool refactoring entry is still present in docs/architecture-backlog.md.
- The seven-phase ceiling and one-vertical-slice-per-horizon discipline from earlier horizons still apply; the likely cut is Tool refactoring (1 to 2 phases), .apk build (1), install captures (1), then install slice (3 or more) only if it fits, otherwise horizon 7.
- Quality bar is production: strict TS, lint, unit tests with faked Command Runner, and a real-emulator smoke run recorded as discoveries, as in horizons 1 to 5.
- Install is a capture-first feature: no parser, error code or readiness mechanism is built before a capture shows it is needed (horizon 3 decision).
- The test .apk is built by a script kept outside the Vitest-included src/**/*.test.ts paths unless the repo's tsconfig, ESLint and Vitest settings tolerate it. Committing the binary is conditional on its size being small.
- Boot port and Ownership stays scheduled but out of scope, because install does not touch device lifecycle; the brief for horizon 7 keeps its deadline (next lifecycle-touching horizon, and at the latest before the first iOS Booter adapter).
- The agent-supplied .apk path is validated by the App Package File value object, and whether an artifacts directory setting is introduced is decided in-horizon with a defensible minimal choice (a decision to record, not a blocker to leave open).
- The user answered no scoping questions, so the brief's recommended scope is treated as the agreed scope.

**Risks**
- Scope overrun: the Tool refactoring touches all 7 Tools, server.ts, server.test.ts, main.ts and every use-case test, and together with the unverified .apk toolchain and the install slice may exceed the seven-phase ceiling; the install slice must be split off rather than rushed.
- The .apk toolchain may not work on this machine (java/javac on PATH are stubs, JAVA_HOME must be explicit, aapt2/d8/apksigner under build-tools 36.1.0 and android.jar from platforms/android-36 are unverified); if it fails, install captures and the whole install slice are blocked.
- The mid-boot window is hard to hit; horizon 4 hit it on attempt 1 but needed a cold boot of about 27 s. If install mid-boot cannot be captured, decision 2026-10-01 (horizon 4) says record 'mid-boot unproven' and build no Boot Completion pre-check.
- Install may exceed the 30 s Adb command timeout or the 60 s MCP client request timeout, or the Command Runner and FakeCommandRunner may not carry a per-call timeout; resolving this may need a Command Runner or Adb change that widens scope.
- adb install can report failure in text while exiting 0 (e.g. `Failure [INSTALL_FAILED_...]`), so a parser built on guessed output would mis-report success; fixtures must be real captures only.
- Adb's two not-ready signatures were written for shell commands (adb: device not found; exit 20 `cmd: Can't find service`); the install failure text may not match them, so DEVICE_NOT_BOOTED detection may not apply to install and a new error mapping may be needed.
- The .apk file-exists check would be the first production fs import in src/infrastructure; eslint.config.js bans fs in src/domain and src/application, so the check's placement (adapter vs domain port) must comply with the lint guards without quietly routing around them.
- The Tool refactoring must keep every Tool Result byte-identical and keep the SDK plain-text validation error as the one non-envelope case; deleting envelope assertions in use-case tests risks silently dropping coverage if envelope tests are not added once at the application-layer function.
- Open decision-level tension to keep, not reopen: the refactoring supersedes the per-use-case test 'a failure comes back as the Tool Result envelope', and the horizon 5 decision that Boot Device passes the Address in the Booter's name argument when Name is unknown stays until Boot port and Ownership is delivered.
- A committed binary .apk fixture may be rejected or bloat the repo, and a build script under src may be picked up by tsc, ESLint or Vitest; storage location must be verified against repo settings.
- Open hold-overs (installed app without LAUNCHER activity, monkey 137 on a Booted Device) may be answered only by the test .apk captures; if the capture exposes that app_launch's APP_NOT_INSTALLED wording is wrong, a fix to horizon 5 behaviour may be forced into the horizon.
- Working tree already has uncommitted changes (blockers.md, discoveries.md edits, untracked MAP.md and .tmp/) that execution must not clobber.

## Evidence — phase 4 stdio smoke (real emulator)

Emulator state: none running at start (`adb devices` empty); `device_boot` booted Medium_Phone_API_36.1 as emulator-5554, `device_shutdown` stopped it.

Commands: `npm run build`; MCP SDK stdio client spawning `node dist/interface/main.js`, calling tools/list then the calls below. `tools/list` was also produced by the baseline commit 33aa700 built separately; `cmp` of the two JSON outputs (names, descriptions, input schemas, order): IDENTICAL.

```
tools/list <7 Tools: device_list device_boot device_status device_shutdown app_info app_launch app_terminate; full JSON identical to baseline>
device_list {} -> {"content":[{"type":"text","text":"{\"ok\":true,\"devices\":[{\"id\":\"Medium_Phone_API_36.1\",\"platform\":\"android\",\"name\":\"Medium_Phone_API_36.1\",\"state\":\"shutdown\",\"type\":\"emulator\"}]}"}]}
device_boot {"device":"Medium_Phone_API_36.1"} -> {"content":[{"type":"text","text":"{\"ok\":true,\"device\":{\"id\":\"emulator-5554\",\"platform\":\"android\",\"name\":\"Medium_Phone_API_36.1\",\"state\":\"booted\",\"type\":\"emulator\"}}"}]}
device_status {"device":"Medium_Phone_API_36.1"} -> {"content":[{"type":"text","text":"{\"ok\":true,\"device\":{\"id\":\"emulator-5554\",\"platform\":\"android\",\"name\":\"Medium_Phone_API_36.1\",\"state\":\"booted\",\"type\":\"emulator\"}}"}]}
app_info {"device":"Medium_Phone_API_36.1","appId":"com.android.settings"} -> {"content":[{"type":"text","text":"{\"ok\":true,\"app\":{\"id\":\"com.android.settings\",\"installed\":true}}"}]}
app_launch {"device":"Medium_Phone_API_36.1","appId":"com.android.settings"} -> {"content":[{"type":"text","text":"{\"ok\":true,\"app\":{\"id\":\"com.android.settings\"}}"}]}
app_terminate {"device":"Medium_Phone_API_36.1","appId":"com.android.settings"} -> {"content":[{"type":"text","text":"{\"ok\":true,\"app\":{\"id\":\"com.android.settings\"}}"}]}
device_shutdown {"device":"Medium_Phone_API_36.1"} -> {"content":[{"type":"text","text":"{\"ok\":true,\"device\":{\"id\":\"Medium_Phone_API_36.1\",\"platform\":\"android\",\"name\":\"Medium_Phone_API_36.1\",\"state\":\"shutdown\",\"type\":\"emulator\"}}"}]}
device_status {"device":"nope"} -> {"content":[{"type":"text","text":"{\"ok\":false,\"error\":{\"code\":\"DEVICE_NOT_FOUND\",\"message\":\"No device named or addressed nope\",\"hint\":\"Call device_list to see available devices.\"}}"}],"isError":true}
app_info {"device":"Medium_Phone_API_36.1"} -> {"content":[{"type":"text","text":"MCP error -32602: Input validation error: Invalid arguments for tool app_info: Invalid input: expected string, received undefined at appId"}],"isError":true}
```

## Phase 5 smoke evidence — test .apk build and install

```
$ env -i HOME=$HOME PATH=/usr/bin:/bin bash tools/test-apk/build.sh
built tools/test-apk/build/test-app.apk (8611 bytes)
$ aapt2 dump badging test-app.apk | grep launchable
launchable-activity: name='com.example.testapp.MainActivity'
$ adb -s emulator-5554 install -r test-app.apk
Performing Incremental Install
Success
Install command complete in 10116 ms          (exit 0)
$ adb -s emulator-5554 shell monkey -p com.example.testapp -c android.intent.category.LAUNCHER 1
Events injected: 1                            (exit 0; pidof -> 2000)
```
The `--no-launcher` build (`com.example.testapp.nolauncher`, 8611 bytes) shows no `launchable-activity`.
