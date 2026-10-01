# Horizon 3 — Android device shutdown and adb shell quoting probe

Project: emulator-mcp · planned 2026-10-01 · 5 phases · roadmap revision 0

## 🎯 What are we trying to achieve?

Finish the Android device lifecycle by adding the `device_shutdown` tool, so an AI agent can list, boot, check and now stop an emulator through the MCP server. The tool stops any running emulator the agent names, returns only once the emulator is confirmed gone, and succeeds if the device is already shut down. Alongside it, one hands-on probe records how the device shell treats special characters sent through `adb shell`, as evidence for the next horizon's text, URL and permission tools.

## 🧠 Why does this change need to happen?

Today the server can start an emulator but cannot stop one on request; an emulator only goes away when the server itself exits. Nobody has yet observed what `adb emu kill` (the command that asks an emulator to quit) prints, how long the emulator takes to disappear, or whether it works on an emulator that is still booting, so the tool cannot be built safely from guesses. Separately, later tools will pass agent-supplied text through a shell on the device, and nobody has measured which characters that shell changes or executes.

## At a glance

- **Phases:** 5
- **Complexity:** Medium — small code changes, but three phases need a real emulator and a person or session to run it
- **Main risk:** `adb emu kill` may behave differently than expected on this emulator image (no output, slow disappearance, no effect on a still-booting emulator), which would change the adapter's design; Phase 1 exists to find that out first
- **Target:** all automated checks (`npm run check`) pass with no emulator running, and the manual list → boot → status → shutdown → list run succeeds on the real emulator
- **Testing focus:** raw, untrimmed captured evidence; every shutdown rule pinned by a test that fails if the rule is removed; one deadline bounding every wait; external programs only through the Command Runner; real-emulator smoke evidence recorded step by step

## Order of work

```
Phase 1 — Capture emu kill outputs from real emulator
        ↓  (Phase 2 needs nothing from Phase 1; it can be built while the capture is being done)
Phase 2 — Add shutdown device use case with stopper port
        ↓  (Phase 3 is built on the fixtures from Phase 1 and implements the port Phase 2 creates)
Phase 3 — Add Android emulator stopper adapter
        ↓  (Phase 4 can only wire and smoke-test the tool once the use case and the adapter exist)
Phase 4 — Register device shutdown tool on MCP server
        ↓  (Phase 5 is independent groundwork; it comes last so the shutdown tool is finished first)
Phase 5 — Capture adb shell quoting probe fixtures
```

```mermaid
graph TD
  capture_emu_kill_facts["Capture emu kill outputs from real emulator (capture-emu-kill-facts)"]
  shutdown_device_use_case["Add shutdown device use case with stopper port (shutdown-device-use-case)"]
  android_emulator_stopper["Add Android emulator stopper adapter (android-emulator-stopper)"]
  register_device_shutdown_tool["Register device shutdown tool on MCP server (register-device-shutdown-tool)"]
  capture_adb_shell_quoting_probe["Capture adb shell quoting probe fixtures (capture-adb-shell-quoting-probe)"]
  capture_emu_kill_facts --> android_emulator_stopper
  shutdown_device_use_case --> android_emulator_stopper
  shutdown_device_use_case --> register_device_shutdown_tool
  android_emulator_stopper --> register_device_shutdown_tool
```

### Phase 1 — Capture emu kill outputs from real emulator

Technical ID: `capture-emu-kill-facts` · bounded context: Device Automation · layer: cross-cutting · blast radius: small

**Goal** — Record what the real Medium_Phone_API_36.1 emulator does when it is told to stop with `adb -s <serial> emu kill` (the adb command that asks a running emulator to quit), so that the Shutdown adapter and its tests are built on captured facts instead of guesses. The captured files are fixtures: raw command output stored in the repo and replayed by unit tests through the faked Command Runner.

**Why** — Nobody has yet observed what `adb emu kill` prints, which exit code it returns, how long the emulator takes to leave `adb devices -l`, whether it works on an emulator that is still booting (started by hand or by the server), or whether the AVD name can be read from an emulator in that still-booting window. The adapter's success detection, its timeout value, its handling of server started emulators and the use case's rule for a Device whose name cannot be read yet all depend on these facts, so they are captured first.

**Changes**

- Follow the existing fixture convention in src/infrastructure/android/__fixtures__/: one file per captured output, three files per case named `adb-emu-kill.<case>.stdout.txt`, `.stderr.txt`, `.exitcode.txt`; keep raw bytes and line endings (do not trim; an empty stream stays a 0-byte file); the exitcode file holds the number and a newline.
- This phase needs a person or a session able to run a real emulator on this machine; it cannot be done with fakes. The MCP client is the MCP Inspector, run from the repo root after `npm run build`. Its command-line mode runs one request per command, for example `npx @modelcontextprotocol/inspector --cli node dist/interface/main.js --method tools/list` (list tools) and `npx @modelcontextprotocol/inspector --cli node dist/interface/main.js --method tools/call --tool-name device_boot --tool-arg device=Medium_Phone_API_36.1` (call a tool). Important consequence: each such command starts a fresh server, and the server stops the emulators it started when the client disconnects, so an emulator booted by a command-line call is gone as soon as that command returns. Therefore in this phase the command-line mode is used only for the one-off `tools/list` check that the built server starts; both server started captures below use ONE long-lived session in the Inspector's interactive mode (`npx @modelcontextprotocol/inspector node dist/interface/main.js`, then the Tools tab), kept open until the capture and its observations are finished. The hand started and unknown-serial cases use no MCP client at all.
- Before calling device_boot in the Inspector, raise its request timeout above the 120 s that device_boot may block (Configuration panel in interactive mode, or the MCP_SERVER_REQUEST_TIMEOUT setting); otherwise the Inspector may give up before the tool answers. The Inspector is downloaded by npx on first use, so network access is needed once.
- Case `success-server-started`: in the interactive Inspector session call device_boot for Medium_Phone_API_36.1 from the Tools tab so the server's EmulatorProcessRegistry (the in-memory record of emulator processes the server itself started) tracks it, wait until it reports booted, then, with the session still open, run `adb -s <serial> emu kill` by hand in a terminal with stdout, stderr and exit code redirected into the three files.
- Case `success-hand-started`: start the emulator by hand (`emulator -avd Medium_Phone_API_36.1`), wait until booted, run the same kill command and capture the same three files.
- Case `unknown-serial`: with no emulator running, run `adb -s emulator-5580 emu kill` and capture the three files (this is also what a kill of an already gone emulator looks like).
- Case `offline`: start the emulator by hand and, while `adb devices -l` still shows the serial as `offline` (mid boot), first run `adb -s <serial> emu avd name` and note its output and exit code (does it return the AVD name or fail?), then run the kill command and capture the three files.
- Case `offline-server-started`: in the interactive Inspector session call device_boot for Medium_Phone_API_36.1 from the Tools tab and, while that call is still waiting and `adb devices -l` in a terminal still shows the serial as `offline`, first run `adb -s <serial> emu avd name` and note its output and exit code, then run the kill command and capture the three files. Also note what the waiting device_boot call returns afterwards. Keep the session open for the observations in the next bullet.
- For both success cases and both offline cases, measure the seconds from the kill command returning until the serial is absent from `adb devices -l` (poll once per second). For the two server started cases also observe, in the same still-open interactive session, whether the server's tracked Emulator Process ends by itself (a following device_boot of the same AVD starts a new emulator instead of returning the old serial; no emulator process remains in `ps`) and how many seconds after the kill it ends.
- Append one line per fact to docs/roadmaps/emulator-mcp/discoveries.md in the existing format `- [landed] <date> | horizon 3 | <area> | <fact> [<fixture path>] → <consequence>`: output and exit code per case; the measured seconds per case; whether the tracked Emulator Process exits on its own after emu kill (the adapter phase reads this line to decide whether a force-stop fallback is built at all); whether emu kill stops an offline emulator, hand started and server started; one line answering whether `adb -s <serial> emu avd name` returns the AVD name while the emulator is still `offline`, for the hand started and the server started emulator (the use case refuses to shut down a running Device whose name could not be read, so this line says how often that refusal can happen); and a proposed shutdown confirmation timeout (about three times the slowest measured disappearance, rounded up to a whole 5 s, never below 15 s).
- Edit in place in docs/roadmaps/emulator-mcp/blockers.md the horizon 1 blocker about emu kill and foreign emulators and the three horizon 2 emu kill blockers: mark them resolved with a pointer in square brackets to the fixture or discoveries line that answers each.
- If emu kill has no effect on an offline emulator (hand started or server started), add a new open line to blockers.md describing it before stopping; the adapter phase reads it. An AVD name that cannot be read mid boot is NOT a blocker: it is recorded as the discoveries line above and handled by a rule in the use case. A tracked Emulator Process that does not exit by itself is NOT a blocker either: it is recorded as a discoveries line and switches on the conditional fallback in the adapter phase.
- Shut down every emulator started for the capture and close the Inspector session before finishing; run `npm run check` to confirm the new .txt files break nothing.

**Files / areas**

- src/infrastructure/android/__fixtures__/adb-emu-kill.success-server-started.stdout.txt (+ .stderr.txt, .exitcode.txt)
- src/infrastructure/android/__fixtures__/adb-emu-kill.success-hand-started.stdout.txt (+ .stderr.txt, .exitcode.txt)
- src/infrastructure/android/__fixtures__/adb-emu-kill.unknown-serial.stdout.txt (+ .stderr.txt, .exitcode.txt)
- src/infrastructure/android/__fixtures__/adb-emu-kill.offline.stdout.txt (+ .stderr.txt, .exitcode.txt)
- src/infrastructure/android/__fixtures__/adb-emu-kill.offline-server-started.stdout.txt (+ .stderr.txt, .exitcode.txt)
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/blockers.md

**How to verify**

- **All five emu kill cases captured as raw, untrimmed triples** — Listing `src/infrastructure/android/__fixtures__/adb-emu-kill.*` shows exactly 15 files: for each of the five case names, one `.stdout.txt`, one `.stderr.txt` and one `.exitcode.txt`.
- **Each case provably comes from the emulator condition it is named after** — discoveries.md has horizon 3 lines that say, for both server started cases, that the emulator was booted through device_boot in one interactive MCP Inspector session that stayed open during the kill.
- **Every recorded fact is one discoveries line pointing at its evidence** — Each new line matches `- [landed] <date> | horizon 3 | <area> | <fact> [<fixture path>] → <consequence>`.
- **Blockers file reflects exactly what the capture answered** — `git diff docs/roadmaps/emulator-mcp/blockers.md` shows the horizon 1 emu kill / foreign emulator blocker and the three horizon 2 emu kill blockers changed in place (same lines edited, not duplicated) to a resolved marker.
- **Nothing but fixtures and the two ledgers changed; machine left clean** — `git status --porcelain` lists, under `src/`, only the `adb-emu-kill.*.txt` files; no `.ts`, `.sh`, `.log` or helper script anywhere in the repo.

**Done when** — The `adb-emu-kill.*` fixture set exists in src/infrastructure/android/__fixtures__/ with five cases (success-server-started, success-hand-started, unknown-serial, offline, offline-server-started), each as stdout, stderr and exitcode files captured from the real emulator. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: only raw .txt fixture files are added under src/infrastructure; no TypeScript file is added or changed, so no import can cross into src/interface.

**Rollback** — Delete the adb-emu-kill.* fixture files and revert the appended discoveries.md lines and the blockers.md edits with git; stop any emulator left running with `adb -s <serial> emu kill` or by closing its window.

<details>
<summary>Reference — full rubric and healer hint</summary>

**All five emu kill cases captured as raw, untrimmed triples** (`emu-kill-fixture-set-raw-and-complete`, minimum score 7)

Rule: Every one of the five cases (success-server-started, success-hand-started, unknown-serial, offline, offline-server-started) exists as three files holding the bytes the real command produced. Scale: 8 = all 15 files present, correctly named, untrimmed, empty streams as 0-byte files; 10 = additionally each case's capture is reproducible from the repo alone because a discoveries.md line names the exact command and serial used for that case; 6 or below = any file missing, trimmed, or normalised.

Pass criteria:
- Listing `src/infrastructure/android/__fixtures__/adb-emu-kill.*` shows exactly 15 files: for each of the five case names, one `.stdout.txt`, one `.stderr.txt` and one `.exitcode.txt`.
- Each `.exitcode.txt` contains only an integer followed by a single newline (`wc -c` is the digit count plus 1).
- A stream that printed nothing is a 0-byte file (`wc -c` prints 0), not a file holding a newline or a placeholder such as `(empty)`.
- Each non-empty stream file holds exactly the bytes the command emitted: no final newline stripped and none added (compare `wc -c` of the file with `wc -c` of a fresh run of the same command).
- The `unknown-serial` files show the serial `emulator-5580` in the error text (or, if adb prints no serial, a discoveries.md line says so).

Failure examples:
- Plausible: the files were pasted from the terminal through an editor that strips trailing whitespace, so stderr lost its final newline and an empty stdout became a 1-byte file containing a newline.
- Plausible: stdout and stderr were captured together with `2>&1`, so stderr.txt is empty for a case where adb actually wrote its error to stderr.
- Plausible: only `offline` was captured and `offline-server-started` was copied from it because 'the output is the same'.
- The exitcode file holds `exit code: 1` instead of `1`.

**Each case provably comes from the emulator condition it is named after** (`emu-kill-case-provenance`, minimum score 7)

Rule: A reader can tell from the recorded evidence that each fixture was captured under its named condition (server started vs hand started, booted vs still offline, no emulator running), not just under a similar one. Scale: 8 = discoveries.md states for each case how the emulator was started and what `adb devices -l` showed at kill time; 10 = the offline cases also record the observed `adb devices -l` state line and the returned value of the still-waiting device_boot call; below 7 = a case's condition is asserted but not evidenced, or two cases are indistinguishable in the record.

Pass criteria:
- discoveries.md has horizon 3 lines that say, for both server started cases, that the emulator was booted through device_boot in one interactive MCP Inspector session that stayed open during the kill.
- For both offline cases a discoveries.md line states that `adb devices -l` showed the serial as `offline` at the moment the kill command ran.
- For `offline-server-started` a discoveries.md line records what the waiting device_boot call returned after the kill.
- A discoveries.md line states the unknown-serial capture was taken with no emulator running.

Failure examples:
- Plausible: the server started emulator was booted with the Inspector's `--cli` mode, so it was already stopped by client disconnect before the kill ran and the 'success-server-started' fixture is really an unknown-serial capture (its content is byte-identical to the unknown-serial files).
- Plausible: the 'offline' kill was issued a few seconds too late, after the serial had turned to `device`, and nothing in the record shows the state at kill time.
- The record says only 'captured all five cases' with no per-case condition.

**Every recorded fact is one discoveries line pointing at its evidence** (`emu-kill-facts-traceable-to-fixtures`, minimum score 7)

Rule: The facts the later phases depend on are each written as a separate `[landed]` discoveries.md line with a fixture pointer and a consequence. Scale: 8 = all required facts present, one per line, in the existing format, each with a bracketed fixture path where a fixture exists; 10 = every measured number is given per case with its unit and the proposed timeout line shows the arithmetic it came from; below 7 = a decision-driving fact is missing, merged into prose, or unpointed.

Pass criteria:
- Each new line matches `- [landed] <date> | horizon 3 | <area> | <fact> [<fixture path>] → <consequence>`.
- There is a line giving stdout/stderr summary and exit code for each of the five cases, and the exit code stated equals the content of that case's `.exitcode.txt`.
- There is a measured seconds-until-serial-absent figure for each of the four emulator cases (two success, two offline).
- One line states plainly whether the server's tracked Emulator Process ends by itself after emu kill, and after how many seconds.
- One line states whether `adb -s <serial> emu avd name` returns the AVD name while the emulator is `offline`, separately for hand started and server started, with output and exit code.
- One line proposes a shutdown confirmation timeout that equals 3 x the slowest measured disappearance rounded up to a multiple of 5 s and is at least 15 s (recompute it from the measured numbers on the page).

Failure examples:
- Plausible: the tracked-process line says 'emulator disappears after ~4 s' but never says whether the server's own tracked process ended, which is the exact fact the adapter phase needs to decide the fallback.
- Plausible: the proposed timeout is a round guess (30 s) that does not follow from the measured numbers, or is rounded down.
- Plausible: the discoveries line says exit code 0 for unknown-serial while the fixture's exitcode file says 1.
- The avd-name observation covers only the hand started emulator.

**Blockers file reflects exactly what the capture answered** (`emu-kill-blockers-ledger-accurate`, minimum score 7)

Rule: blockers.md is edited in place so the four emu kill blockers are resolved with evidence pointers, and a new open blocker exists if and only if emu kill had no effect on an offline emulator. Scale: 8 = four in-place resolutions each with a bracketed pointer, new open line present exactly when warranted; 10 = each pointer leads to the specific fixture or discoveries line that answers that specific blocker's question rather than a generic pointer; below 7 = a blocker left untouched, resolved without evidence, or a non-blocker promoted to a blocker.

Pass criteria:
- `git diff docs/roadmaps/emulator-mcp/blockers.md` shows the horizon 1 emu kill / foreign emulator blocker and the three horizon 2 emu kill blockers changed in place (same lines edited, not duplicated) to a resolved marker.
- Each of those four lines carries a square-bracket pointer to a fixture path or a discoveries.md line.
- If the offline discoveries lines say emu kill did stop the offline emulator in both cases, no new open blocker line was added; if either says it did not, a new open line describing it exists.
- No open blocker line was added for 'AVD name unreadable mid boot' or for 'tracked process does not exit by itself' — those appear only in discoveries.md.

Failure examples:
- Plausible: the resolved blockers were appended as new 'resolved' lines while the original open lines remain, so the file now shows them both open and resolved.
- Plausible: the developer filed 'tracked process does not exit on its own' as a new open blocker, which would stall the adapter phase that is designed to handle it.
- Plausible: all four blockers point at the same fixture although one of them asks about foreign (hand started) emulators and should point at the hand-started case.

**Nothing but fixtures and the two ledgers changed; machine left clean** (`emu-kill-capture-footprint`, minimum score 7)

Rule: The phase's change set is evidence only. Scale: 8 = the diff contains only the 15 .txt fixtures plus discoveries.md and blockers.md; 10 = additionally the record states that all emulators and the Inspector session were closed and shows the closing `adb devices -l` was empty; below 7 = any source, script, or stray capture artefact committed.

Pass criteria:
- `git status --porcelain` lists, under `src/`, only the `adb-emu-kill.*.txt` files; no `.ts`, `.sh`, `.log` or helper script anywhere in the repo.
- Outside `src/`, only `docs/roadmaps/emulator-mcp/discoveries.md` and `blockers.md` changed for this phase.
- Existing fixtures in `__fixtures__/` are byte-unchanged (`git diff --stat` shows no modification to them).
- `adb devices -l` lists no emulator and `ps` shows no emulator process after the phase.

Failure examples:
- Plausible: a `capture.sh` helper or the Inspector's log output was left in the repo root.
- Plausible: the hand started emulator from the offline case is still running in a background window when the phase is declared done.
- Plausible: a small 'fixture loader' test was added to prove the files parse, which is the adapter phase's job.

Healer hint: Most likely the fixtures were trimmed or a server started case was captured through the one-shot `--cli` mode; re-capture that case in a single open interactive Inspector session with `> out 2> err; echo $? > code` and do not open the files in an editor.

</details>

### Phase 2 — Add shutdown device use case with stopper port

Technical ID: `shutdown-device-use-case` · bounded context: Device Automation · layer: application · blast radius: small

**Goal** — Add the ShutdownDevice use case: the application-layer class that carries the Shutdown rules (which Device may be shut down and what the answer looks like) and returns the Tool Result envelope ({ok:true,...} or {ok:false,error:{code,message,hint}}). It talks to the outside world only through a new small port, DeviceStopper (an interface in the domain layer that an adapter implements later), created here because project rules say a port is created by the phase that consumes it.

**Why** — The Shutdown rules decided by the user (any running emulator the agent names may be stopped; a Device that is not running is a success, not an error; an unknown Device is DEVICE_NOT_FOUND; a running Device whose AVD name could not be read yet is refused with a retry hint, so a successful Shutdown always reports the real AVD name) are business rules and must be testable without adb or an emulator. Putting them in a use case with a faked port keeps them independent of how Android actually stops an emulator.

**Changes**

- Create src/domain/device/device-stopper.ts with one interface `DeviceStopper { shutDown(device: { readonly name: DeviceId; readonly serial: DeviceId }): Promise<void> }`, modelled on device-booter.ts. It resolves only when the Shutdown is confirmed and throws DomainError otherwise. It receives BOTH the Device name (the AVD name) and the adb serial, because the adapter needs the name to look up a server started Emulator Process and the serial to address adb. No AbortSignal parameter and no ownership flag.
- Create src/application/shutdown-device.ts as a near copy of boot-device.ts: `constructor(catalogs: readonly DeviceCatalog[], stopper: DeviceStopper)`, `execute(input: { readonly device: string }): Promise<ToolResult<{ device: DeviceDto }>>`, whole body inside try/catch returning `toFailure(thrown)`.
- Inside execute: `DeviceId.parse(input.device)` first (an invalid identifier yields INVALID_ARGUMENT before any catalog or command is touched), then `findDevice(catalogs, id)` (an unknown Device yields the existing DEVICE_NOT_FOUND).
- If the found Device State is `shutdown`, return `ok({ device: toDeviceDto(found) })` WITHOUT calling the stopper (idempotent result). Do not add DEVICE_NOT_BOOTED or any other error code; errors.ts is not touched.
- Name-not-readable rule: if the Device State is `booted` or `offline` and the found Device's name equals its id (compared as strings), the catalog could not read the AVD name and the 'name' is really the adb serial (for example emulator-5554; this can happen while the emulator is still booting). In that case do NOT call the stopper; throw a DomainError with the EXISTING code COMMAND_FAILED inside the try block so `toFailure` turns it into the failure envelope, with a message saying the device name could not be read yet and a hint to retry once the device has finished booting (or to call device_status first). No new error code; errors.ts is not touched. Explain the rule in a short comment in the use case.
- Otherwise, if the Device State is `booted` or `offline` (mid boot counts as running), call `stopper.shutDown({ name: DeviceId.parse(found.name), serial: DeviceId.parse(found.id) })` and then return `ok({ device: toDeviceDto({ ...found, id: found.name, state: 'shutdown' }) })` — the shut down identity rule: id equals the AVD name. Because of the rule above, a successful shutdown always returns id = the real AVD name, never an adb serial. Do not list devices again to build the result.
- Write shutdown-device.test.ts with hand-written fake catalog and fake stopper (no FakeCommandRunner, no fixtures, no fs): booted Device found by name; found by adb serial; offline Device with a readable name is stopped; shutdown Device returns ok and the stopper is never called; unknown Device returns DEVICE_NOT_FOUND; invalid identifier returns INVALID_ARGUMENT with zero catalog calls; stopper throwing DomainError COMMAND_TIMEOUT becomes a failure envelope with that code; a running Device whose name equals its id (one case for `offline`, one for `booted`) returns a failure envelope with code COMMAND_FAILED and a non-empty retry hint, and the stopper is never called. There is no test in which a successful result carries id = an adb serial.
- Append to docs/roadmaps/emulator-mcp/decisions.md (append only, do not edit old lines): (a) Ownership refinement — explicit device_shutdown may stop any running emulator the agent names, including one the server did not start; the two earlier 'never touched' lines apply only to automatic Ownership and Cleanup (server exit, client disconnect, boot timeout); (b) device_shutdown on a known Device that is not running returns success in its shut down state and runs no kill command; DEVICE_NOT_BOOTED is not added; (c) device_shutdown on a running Device whose AVD name could not be read (the catalog reports name equal to the adb serial, typically mid boot) runs no kill command and returns COMMAND_FAILED with a hint to retry once the device has finished booting; no new error code is added, and a successful Shutdown therefore always returns id = the real AVD name.
- Run `npm run check` (typecheck, lint, tests).

**Files / areas**

- src/domain/device/device-stopper.ts
- src/application/shutdown-device.ts
- src/application/shutdown-device.test.ts
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**

- **Shutdown rules fire in the decided order and call the stopper only when allowed** — In `src/application/shutdown-device.ts`, `DeviceId.parse(input.device)` is the first statement in the try block and `findDevice` comes after it.
- **A successful Shutdown reports the shut down identity** — The returned DTO after a stop has `state: 'shutdown'` and `id` equal to the Device's `name`.
- **Tests would fail if a Shutdown rule were removed** — Tests exist for: booted found by name; booted found by adb serial; offline with readable name is stopped; shutdown Device returns ok with zero stopper calls; unknown Device returns DEVICE_NOT_FOUND; invalid identifier returns INVALID_ARGUMENT with zero catalog calls; stopper throwing DomainError COMMAND_TIMEOUT yields a failure envelope with that code.
- **Port and use case express Shutdown rules, not Android mechanics** — `src/domain/device/device-stopper.ts` declares one interface with one method `shutDown(device: { readonly name: DeviceId; readonly serial: DeviceId }): Promise<void>` and nothing else exported.
- **The three Shutdown decisions are appended, old lines intact** — `git diff docs/roadmaps/emulator-mcp/decisions.md` for this phase shows only added lines; no existing line removed or modified by this phase.

**Done when** — The ShutdownDevice use case in src/application/shutdown-device.ts, with shutdown-device.test.ts passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: device-stopper.ts imports only the DeviceId type from src/domain; it names no registry, Command Runner or process type, and ownership is not expressed in the port signature.
- g2: shutdown-device.ts and its test import only src/domain and sibling src/application files; the test uses hand-written fake ports and reads no fixture files (no fs, no infrastructure imports).

<details>
<summary>Reference — full rubric and healer hint</summary>

**Shutdown rules fire in the decided order and call the stopper only when allowed** (`shutdown-rule-order-and-stopper-calls`, minimum score 7)

Rule: In `execute`, identifier parsing precedes any catalog access, lookup precedes state checks, and the stopper is called exactly once and only for a running Device whose name is readable. Scale: 8 = every branch behaves as specified and is inside the single try/catch; 10 = the name-not-readable rule also carries the short explanatory comment and its failure envelope has code COMMAND_FAILED with a message and a hint that both name the retry condition; below 7 = any branch calls the stopper it should not, or an error escapes as a thrown exception.

Pass criteria:
- In `src/application/shutdown-device.ts`, `DeviceId.parse(input.device)` is the first statement in the try block and `findDevice` comes after it.
- The branch for Device State `shutdown` returns an `ok` result and contains no call to `stopper.shutDown`.
- For state `booted` or `offline` where the found Device's name equals its id as strings, a DomainError with code `COMMAND_FAILED` is thrown inside the try block, the stopper is not called, and the hint text tells the caller to retry after boot finishes or call device_status first.
- Otherwise `stopper.shutDown` is called with `name` parsed from the found name and `serial` parsed from the found id, exactly once.
- No code path lets an exception leave `execute`: every statement is inside the try whose catch returns `toFailure(thrown)`.

Failure examples:
- Plausible: the name-equals-id check is applied only to `offline`, because that is where it 'usually happens', so a booted Device with an unread name is killed and returned with an adb serial as id.
- Plausible: the name/id comparison is done on DeviceId objects with `===`, which is always false, so the refusal never fires.
- Plausible: `DeviceId.parse` sits above the try block, so an invalid identifier throws instead of returning an INVALID_ARGUMENT envelope.
- Plausible: the stopper is called with name and serial swapped; tests that only assert 'called once' still pass.

**A successful Shutdown reports the shut down identity** (`shutdown-success-identity`, minimum score 7)

Rule: The success envelope after a real stop describes the Device in its shut down form without re-querying. Scale: 8 = result has state `shutdown` and id equal to the AVD name, built from the found Device; 10 = a test pins that no catalog call happens after the stopper resolves and that all other DTO fields of the found Device are carried through unchanged; below 7 = the result carries an adb serial as id, a stale state, or is produced by listing devices again.

Pass criteria:
- The returned DTO after a stop has `state: 'shutdown'` and `id` equal to the Device's `name`.
- A test for the found-by-adb-serial case asserts the returned id is the AVD name, not the serial that was passed in.
- The use case makes no catalog call after `stopper.shutDown` resolves (the fake catalog's call count is unchanged after the stop).
- For an already shut down Device the DTO is the found Device as is (no rewriting of id).

Failure examples:
- Plausible: the result is `toDeviceDto(found)` with only state overridden, so a Device found by serial is returned with id `emulator-5554` and state `shutdown`.
- Plausible: the use case calls `findDevice` again after the stop to 'get fresh state', which races with adb and can return DEVICE_NOT_FOUND after a successful shutdown.
- Plausible: the id is rewritten for the idempotent already-shutdown branch too, hiding a bug when name and id differ.

**Tests would fail if a Shutdown rule were removed** (`shutdown-tests-discriminate-rules`, minimum score 7)

Rule: `shutdown-device.test.ts` exercises each rule with assertions strong enough to catch its removal. Scale: 8 = all listed cases present, each asserting both the envelope and the stopper call count or arguments; 10 = every negative case asserts zero stopper calls AND the invalid-identifier case asserts zero catalog calls AND the stopper's received `{name, serial}` values are asserted exactly; below 7 = a rule has no test, or tests assert only `ok` true/false.

Pass criteria:
- Tests exist for: booted found by name; booted found by adb serial; offline with readable name is stopped; shutdown Device returns ok with zero stopper calls; unknown Device returns DEVICE_NOT_FOUND; invalid identifier returns INVALID_ARGUMENT with zero catalog calls; stopper throwing DomainError COMMAND_TIMEOUT yields a failure envelope with that code.
- Two separate tests (one `offline`, one `booted`) cover name-equals-id: each asserts code COMMAND_FAILED, a non-empty hint, and zero stopper calls.
- The stop tests assert the exact `name` and `serial` the fake stopper received.
- No test expects a success result whose id is an adb serial.
- The fakes are hand-written objects or classes in the test file; the test loads no fixture file and uses no FakeCommandRunner.

Failure examples:
- Plausible: the name-equals-id rule has one test (offline only); deleting the `booted` half of the condition leaves the suite green.
- Plausible: the 'stopper never called' assertion is missing from the already-shutdown test, so an implementation that always calls the stopper passes.
- Plausible: the COMMAND_TIMEOUT case uses a generic `Error`, so it tests the unknown-error mapping rather than DomainError passthrough.

**Port and use case express Shutdown rules, not Android mechanics** (`shutdown-port-and-use-case-stay-business`, minimum score 7)

Rule: The DeviceStopper port and the use case carry no technical concern: no knowledge of adb, processes, timeouts, polling or ownership. (Import direction is already proven by lint; this checks vocabulary and signature.) Scale: 8 = port signature exactly as specified and the use case contains no mechanism vocabulary; 10 = the port's doc comment states its contract in domain terms only (resolves when Shutdown is confirmed, throws DomainError otherwise) and the use case's user-facing message and hint mention no adb command; below 7 = any technical parameter, flag or mechanism leaks in.

Pass criteria:
- `src/domain/device/device-stopper.ts` declares one interface with one method `shutDown(device: { readonly name: DeviceId; readonly serial: DeviceId }): Promise<void>` and nothing else exported.
- The port has no AbortSignal, timeout, ownership/`startedByServer` flag, registry, Command Runner or process type in its signature or comments' contract.
- `shutdown-device.ts` runs or names no command: it contains none of `emu kill`, `adb devices`, a timeout number, `sleep`, `setTimeout`, or a reference to a registry (the word "emulator" in a comment or hint is fine).
- `src/domain/shared/errors.ts` is unchanged in `git diff`; no DEVICE_NOT_BOOTED or other new code exists.
- The constructor signature is `(catalogs: readonly DeviceCatalog[], stopper: DeviceStopper)`.

Failure examples:
- Plausible: the developer adds an optional `timeoutMs` or `signal` to `shutDown` 'for symmetry with the booter', pushing a technical concern into the domain port.
- Plausible: the port gets a second method such as `isRunning` or an `owned: boolean` field so the adapter can skip a lookup.
- Plausible: a new error code `DEVICE_NAME_UNAVAILABLE` is added to errors.ts for the refusal instead of reusing COMMAND_FAILED.
- Plausible: the use case decides 'if serial starts with emulator-' — an Android naming detail — instead of comparing name to id.

**The three Shutdown decisions are appended, old lines intact** (`shutdown-decisions-appended`, minimum score 7)

Rule: decisions.md gains the three decisions as new lines without rewriting history. Scale: 8 = (a), (b), (c) each present as its own appended line in the file's existing format; 10 = line (a) explicitly names which earlier 'never touched' lines it narrows and to which automatic situations they still apply; below 7 = a decision missing, merged ambiguously, or older lines edited.

Pass criteria:
- `git diff docs/roadmaps/emulator-mcp/decisions.md` for this phase shows only added lines; no existing line removed or modified by this phase.
- One added line states explicit device_shutdown may stop any running emulator the agent names, including one the server did not start, and that the earlier 'never touched' rule covers only automatic cleanup (server exit, client disconnect, boot timeout).
- One added line states a known, not-running Device returns success in its shut down state with no kill command and that DEVICE_NOT_BOOTED is not added.
- One added line states a running Device with an unreadable AVD name is refused with COMMAND_FAILED and a retry hint, no new error code, and that success therefore always returns id = AVD name.

Failure examples:
- Plausible: the Ownership refinement is written by editing the two old 'never touched' lines in place, destroying the record of the earlier decision.
- Plausible: decision (c) is omitted because 'the code comment already explains it'.
- Plausible: (a) is recorded without saying the old rule still holds for automatic cleanup, so a later reader concludes the server may kill foreign emulators on exit.

Healer hint: Most likely the name-not-readable rule is under-tested or compares DeviceId objects instead of strings; compare `String(found.name) === String(found.id)` and add separate `offline` and `booted` tests that assert COMMAND_FAILED, a non-empty hint and zero stopper calls.

</details>

### Phase 3 — Add Android emulator stopper adapter

Technical ID: `android-emulator-stopper` · bounded context: Device Automation · layer: infrastructure · blast radius: medium

**Goal** — Add AndroidEmulatorStopper, the Android implementation of the DeviceStopper port: it sends `adb -s <serial> emu kill` through the Command Runner (the project's only way to run external programs: argument array, no shell, mandatory timeout), waits until the Shutdown is confirmed, and leaves the EmulatorProcessRegistry (the record of emulator processes the server itself started) without an entry for that Device.

**Why** — This is the piece that actually stops an emulator. It must work for emulators the server started and for hand started ones, must never hang, and must leave the registry consistent so that a following device_boot starts a fresh emulator and exit cleanup has nothing stale to signal. By default it does this by waiting for the server started emulator's process to end by itself after the kill command; a forced stop is built only if the captured facts show that waiting is not enough.

**Changes**

- Create android-emulator-stopper.ts exporting `AndroidEmulatorStopperConfig { runner: CommandRunner; registry: EmulatorProcessRegistry; adbPath: string; commandTimeoutMs: number; shutdownTimeoutMs: number; pollIntervalMs: number; sleep: (ms: number) => Promise<void>; now: () => number }` and `class AndroidEmulatorStopper implements DeviceStopper`, taking the config as one constructor object like AndroidEmulatorBooter.
- Step 1 of shutDown({name, serial}): run `['-s', serial, 'emu', 'kill']` with the existing `runAdb` helper imported from android-device-catalog.ts (it already maps a missing adb to ADB_NOT_FOUND). Decide success from the captured fixtures: the success output and exit code of the two success cases; the `unknown-serial` output means the emulator is already gone and is NOT an error (continue to confirmation).
- Step 2, serial gone: poll `runAdb(['devices','-l'])` + `parseAdbDevices` directly (not findDevice, which costs extra commands per poll) every pollIntervalMs using the injected sleep/now, until the serial is absent from the list.
- Step 3, server started emulator (default behaviour): look up `registry.findByName(name)`; it is the server started emulator only when `tracked?.serial === serial`. If so, once the serial is gone, wait for the tracked Emulator Process to end BY ITSELF: race the tracked process's `exited` promise against the time remaining until the same deadline (the injected sleep for the remaining milliseconds) — never await it without the deadline. When the process has exited the registry entry clears on its own. Do NOT call `registry.stop(name)` on this normal path. For a hand started emulator the registry is only read (the lookup), never asked to stop anything, and Shutdown is confirmed as soon as the serial is gone.
- Definition of confirmed Shutdown: the serial is absent from `adb devices -l`, and for a server started emulator its tracked process has exited.
- Deadline: one deadline of shutdownTimeoutMs covers steps 2 and 3. If the serial is still listed at the deadline, OR the tracked process of a server started emulator has not exited by the deadline, throw the same `DomainError('COMMAND_TIMEOUT', '<serial> did not shut down within N s', ...)` with numbers wrapped in String(...). A kill command that exits non-zero for any reason other than the captured unknown-serial output throws COMMAND_FAILED; export the existing module-private `commandFailed` helper from android-device-catalog.ts (add the `export` keyword only) and reuse it.
- CONDITIONAL — build this bullet ONLY IF the capture phase's discoveries.md line says the tracked Emulator Process does NOT exit by itself after emu kill; if that line says it exits on its own, build none of this and write no test for it. In that case only: when the serial is gone but the tracked process is still alive (and when the kill command failed for a server started emulator), call `registry.stop(name)` as a fallback and wait for it raced against the remaining deadline — never await it without the deadline, because stop() can stay pending forever; if it has not finished by the deadline throw the same COMMAND_TIMEOUT.
- Offline (mid boot) emulator: implement what the `offline` and `offline-server-started` fixtures and their discoveries lines show. If emu kill works there, no special path. If the capture phase left an open blocker because emu kill does not stop an offline emulator, stop and raise it instead of inventing a new mechanism. The adapter may rely on `name` being the real AVD name: the use case never calls the stopper for a Device whose name could not be read.
- Never spawn or signal a process directly (no node:child_process, no process.kill): adb goes through CommandRunner via runAdb, and a process signal, if the conditional fallback is built at all, goes only through registry.stop(name). No console output while polling.
- Write android-emulator-stopper.test.ts using FakeCommandRunner with `respondWithSequence('adb', ['devices','-l'], [...])` and the adb-emu-kill.* fixtures loaded with the usual `fixture(file)` helper. Cases: command construction and timeout passed to the runner; hand started success (empty registry, serial listed then gone, registry untouched); server started success where the tracked process exits by itself, after which `registry.findByName(name)` is undefined and registry.stop was never called (no kill signal recorded on the fake child); server started where the serial is gone but the tracked process has not exited by the deadline -> COMMAND_TIMEOUT; unknown-serial output treated as already gone; the offline fixture cases (hand started and server started); serial never leaves the list -> COMMAND_TIMEOUT; non-zero kill -> COMMAND_FAILED; missing adb -> ADB_NOT_FOUND. ONLY IF the conditional fallback above is built, add: server started where the process does not exit by itself and registry.stop(name) is used, after which `registry.findByName(name)` is undefined (and replace the 'not exited by the deadline' case with one where registry.stop also does not finish in time -> COMMAND_TIMEOUT).
- Test harness choice: re-declare a minimal FakeChild (EventEmitter with kill recording the signal and emitting 'exit'), fake SpawnFn, idle Timer and fake clock locally in this test file, as the three existing test files do. Do NOT extract a shared test-support module in this phase. 'Server started' in a test means a real EmulatorProcessRegistry on the fake spawn, `registry.start(...)` then emit 'spawn'; 'the process exits by itself' means the test emits 'exit' on the fake child without anyone calling kill.
- Append to decisions.md: the chosen shutdown mechanism (`adb emu kill` via the Command Runner; for a server started emulator the adapter then waits, within the same deadline, for the tracked Emulator Process to end by itself and does not call registry.stop(name) on the normal path; state explicitly whether the registry.stop(name) fallback was built, and that it exists only if the capture showed the tracked process does not exit on its own) and the definition of confirmed Shutdown (serial absent from `adb devices -l`, and for a server started emulator its tracked process has exited). Append to discoveries.md a line superseding the stale note that FakeCommandRunner scripts one fixed response per key (respondWithSequence exists).
- Run `npm run check`.

**Files / areas**

- src/infrastructure/android/android-emulator-stopper.ts
- src/infrastructure/android/android-emulator-stopper.test.ts
- src/infrastructure/android/android-device-catalog.ts
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**

- **Adapter reaches adb and processes only through the sanctioned seams** — `android-emulator-stopper.ts` has no import of `node:child_process` / `child_process` and no occurrence of `process.kill`, `spawn`, `exec` or `.kill(`.
- **One deadline bounds every wait** — The deadline is computed once from `now() + shutdownTimeoutMs` before polling starts and is reused for the tracked-process wait.
- **Kill outcome classification matches the captured outputs** — The test file loads `adb-emu-kill.*` files through the `fixture(file)` helper for success-server-started, success-hand-started, unknown-serial, offline and offline-server-started; no kill output is typed inline as a string literal for those cases.
- **Registry left consistent; force-stop fallback exists only if the capture demands it** — The adapter identifies a server started emulator by `registry.findByName(name)` returning an entry whose `serial` equals the given serial; a name match alone is not enough.
- **Tests drive a real registry and scripted adb sequences** — 'Server started' tests construct a real `EmulatorProcessRegistry` with a fake spawn function, call `registry.start(...)` and emit `spawn` on the fake child; the registry itself is not a hand-rolled stub.

**Done when** — The AndroidEmulatorStopper adapter in src/infrastructure/android/android-emulator-stopper.ts, with android-emulator-stopper.test.ts passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Phase 1 — Capture emu kill outputs from real emulator; Phase 2 — Add shutdown device use case with stopper port

**Guards**

- g3: the adapter and its test import only src/domain, src/infrastructure/command, src/infrastructure/process and sibling android modules; sleep and now arrive through the config object, nothing is imported from src/interface.

<details>
<summary>Reference — full rubric and healer hint</summary>

**Adapter reaches adb and processes only through the sanctioned seams** (`stopper-externals-through-runner-only`, minimum score 8)

Rule: AndroidEmulatorStopper stays an infrastructure adapter that runs programs only via the Command Runner and signals processes only via the registry; time comes in through the config. Scale: 8 = no direct spawn, signal, timer or clock anywhere in the adapter and every adb call goes through `runAdb` with the configured timeout; 10 = additionally the test asserts the exact argv and `commandTimeoutMs` handed to the runner for both the kill and the `devices -l` calls; below 8 = any direct process or clock access.

Pass criteria:
- `android-emulator-stopper.ts` has no import of `node:child_process` / `child_process` and no occurrence of `process.kill`, `spawn`, `exec` or `.kill(`.
- Every adb invocation in the file is a call to `runAdb` imported from `android-device-catalog.ts`; the kill call's argument array is exactly `['-s', serial, 'emu', 'kill']`.
- The file contains no `setTimeout`, `Date.now` or `performance.now`; waiting and time reading use `config.sleep` and `config.now` only.
- The class is declared `implements DeviceStopper` and its constructor takes one config object with the fields runner, registry, adbPath, commandTimeoutMs, shutdownTimeoutMs, pollIntervalMs, sleep, now.
- The file contains no `console.` call of any kind while polling.

Failure examples:
- Plausible: to race the `exited` promise against the deadline the developer writes `new Promise(r => setTimeout(r, remaining))` instead of using the injected sleep, which makes the test either slow or reliant on fake timers.
- Plausible: the adapter reads `tracked.child.kill('SIGTERM')` directly when the process lingers, bypassing registry.stop.
- Plausible: polling uses `findDevice` or the catalog (extra adb commands per poll) instead of `runAdb(['devices','-l'])` plus `parseAdbDevices`.
- Plausible: `Date.now()` is used once for the timeout message's elapsed seconds.

**One deadline bounds every wait** (`stopper-single-deadline-never-hangs`, minimum score 7)

Rule: A single deadline of `shutdownTimeoutMs`, computed once, covers both the serial-gone polling and the wait for the tracked process; no promise is awaited without it. Scale: 8 = both waits are bounded by the same deadline and both expiry paths throw the same COMMAND_TIMEOUT; 10 = a test proves the process-wait gets only the REMAINING time (e.g. serial gone at T-1 poll, process never exits, timeout fires at the original deadline, not a fresh full timeout); below 7 = any unbounded await or a second independent timeout.

Pass criteria:
- The deadline is computed once from `now() + shutdownTimeoutMs` before polling starts and is reused for the tracked-process wait.
- The tracked process's `exited` promise is only ever awaited inside a race against a sleep for the remaining milliseconds; there is no bare `await tracked.exited`.
- Both 'serial still listed at the deadline' and 'tracked process not exited by the deadline' throw `DomainError` with code `COMMAND_TIMEOUT` and a message of the form `<serial> did not shut down within N s`, with numbers wrapped in `String(...)`.
- Tests exist for both: serial never leaves `adb devices -l` -> COMMAND_TIMEOUT; server started emulator whose serial is gone but whose process never exits -> COMMAND_TIMEOUT (or, if the fallback is built, registry.stop not finishing in time -> COMMAND_TIMEOUT).
- If the remaining time is zero or negative when the process-wait begins, the adapter times out rather than waiting a full extra interval.

Failure examples:
- Plausible: the process wait uses a fresh `shutdownTimeoutMs` instead of the remaining time, so worst-case shutdown takes twice the configured timeout.
- Plausible: `await tracked.exited` is written plainly because 'emu kill always ends the process', which hangs forever in the one case it does not.
- Plausible: the poll loop checks the deadline only after sleeping, so it issues one more adb call past the deadline or sleeps past it by a full poll interval.
- Plausible: the two timeout paths produce different codes or messages, so the caller cannot tell they are the same condition.

**Kill outcome classification matches the captured outputs** (`stopper-kill-outcome-from-fixtures`, minimum score 7)

Rule: How the adapter decides success, already-gone and failure for `emu kill` is derived from the adb-emu-kill fixtures and proven by tests that load them. Scale: 8 = each of the five fixture cases is loaded by a test and drives the documented outcome; 10 = the already-gone match is as narrow as the captured unknown-serial output allows (exit code plus the captured message), with a test showing a DIFFERENT non-zero failure still yields COMMAND_FAILED; below 7 = outputs hand-typed in tests, or any non-zero exit treated as already gone.

Pass criteria:
- The test file loads `adb-emu-kill.*` files through the `fixture(file)` helper for success-server-started, success-hand-started, unknown-serial, offline and offline-server-started; no kill output is typed inline as a string literal for those cases.
- With the unknown-serial fixture the adapter does not throw on the kill step and proceeds to confirmation, resolving once the serial is absent.
- A kill that exits non-zero with output other than the captured unknown-serial output throws COMMAND_FAILED built by the `commandFailed` helper.
- A missing adb binary surfaces as ADB_NOT_FOUND (test present).
- `git diff src/infrastructure/android/android-device-catalog.ts` shows only the `export` keyword added to `commandFailed`; no behaviour change.

Failure examples:
- Plausible: the adapter treats every non-zero exit as 'already gone', so a real adb failure (daemon down, permission error) is reported as a successful shutdown once the serial is absent.
- Plausible: the already-gone check matches on a substring guessed from memory of adb's wording rather than the fixture text, and silently stops matching the real output.
- Plausible: the offline cases have no test because 'they behave like success', leaving the offline fixtures unused.
- Plausible: `commandFailed` was copied into the new file instead of exported, or its signature was changed while exporting.

**Registry left consistent; force-stop fallback exists only if the capture demands it** (`stopper-registry-consistency-and-conditional-fallback`, minimum score 7)

Rule: After a confirmed Shutdown the registry has no entry for a server started Device, a hand started emulator never causes a registry mutation, and `registry.stop` appears in the adapter if and only if the capture phase recorded that the tracked process does not exit by itself. Scale: 8 = ownership test is `tracked?.serial === serial`, normal path never calls stop, fallback presence matches the discoveries line and decisions.md says which; 10 = a test covers a tracked entry with the same name but a DIFFERENT serial (treated as hand started, registry untouched); below 7 = fallback built speculatively, missing when required, or registry left stale.

Pass criteria:
- The adapter identifies a server started emulator by `registry.findByName(name)` returning an entry whose `serial` equals the given serial; a name match alone is not enough.
- Hand started test: empty registry, serial listed then gone, resolves; the registry is unchanged and no kill signal was recorded on any fake child.
- Server started test: the fake child emits `exit` without anyone calling kill; afterwards `registry.findByName(name)` is undefined and the fake child recorded no kill signal.
- If the horizon 3 discoveries.md line says the tracked process exits by itself: the string `registry.stop` / `.stop(` does not appear in `android-emulator-stopper.ts` and no test exercises a fallback.
- If that line says it does NOT exit by itself: `registry.stop(name)` is called only after the serial is gone with the process still alive (or after a failed kill of a server started emulator), is raced against the remaining deadline, and a test shows `registry.findByName(name)` is undefined afterwards.
- decisions.md has an appended line naming the mechanism, stating explicitly whether the fallback was built and why, and giving the definition of confirmed Shutdown; discoveries.md has an appended line superseding the stale 'one fixed response per key' note about FakeCommandRunner.

Failure examples:
- Plausible: the fallback is built 'just in case' although the capture showed the process exits on its own, adding an untestable-against-reality signal path.
- Plausible: ownership is decided by name only, so a hand started emulator of the same AVD (different serial) triggers a wait on, or a stop of, an unrelated tracked process.
- Plausible: the server started test calls `registry.stop` in its own teardown, masking that the adapter left a stale entry.
- Plausible: decisions.md records the mechanism but does not say whether the fallback exists, so the next reader cannot tell without reading code.

**Tests drive a real registry and scripted adb sequences** (`stopper-test-harness-realism`, minimum score 7)

Rule: The test file proves behaviour through the same collaborators production uses (a real EmulatorProcessRegistry on a fake spawn, FakeCommandRunner sequences), not through mocks of the adapter's own logic. Scale: 8 = real registry, local FakeChild/SpawnFn/clock, `respondWithSequence` for `devices -l`, no real time passing; 10 = poll count and sleep durations are asserted (e.g. serial listed twice then gone => exactly two sleeps of pollIntervalMs) so polling cadence is pinned; below 7 = registry mocked, real timers, or shared test-support module introduced.

Pass criteria:
- 'Server started' tests construct a real `EmulatorProcessRegistry` with a fake spawn function, call `registry.start(...)` and emit `spawn` on the fake child; the registry itself is not a hand-rolled stub.
- `adb devices -l` responses are scripted with `respondWithSequence('adb', ['devices','-l'], [...])` showing the serial present and then absent.
- FakeChild, fake SpawnFn, idle Timer and fake clock are declared in `android-emulator-stopper.test.ts` itself; no new shared test-support file exists under `src/`.
- The suite uses no real waiting: sleep is a fake that advances the fake clock, and the test file runs in well under a second.
- A test asserts the argv and timeout passed to the runner for the kill command.

Failure examples:
- Plausible: the registry is replaced by `{ findByName: () => ({ serial, exited: Promise.resolve() }) }`, so the test cannot show the entry actually clears.
- Plausible: the fake sleep resolves without advancing the fake clock, so the deadline can never be reached and timeout tests hang or are skipped.
- Plausible: the developer extracts FakeChild into a shared helper module, widening the phase's blast radius against the plan.
- Plausible: the timeout tests use vitest fake timers on real `setTimeout`, proving nothing about the injected clock.

Healer hint: Most likely the tracked process's `exited` promise is awaited without the remaining-deadline race or with injected time bypassed; replace it with `Promise.race([tracked.exited, config.sleep(deadline - config.now())])` and add the 'serial gone but process never exits' COMMAND_TIMEOUT test.

</details>

### Phase 4 — Register device shutdown tool on MCP server

Technical ID: `register-device-shutdown-tool` · bounded context: Device Automation · layer: interface · blast radius: small

**Goal** — Make device_shutdown callable by an AI agent: register the tool on the MCP server, connect ShutdownDevice and AndroidEmulatorStopper in the program entry point, and prove the whole Device lifecycle on the real emulator with a manual smoke run.

**Why** — Until the tool is registered and wired, the use case and adapter are unreachable. A manual run on a real emulator is required by project rules because the automated tests only prove command construction against fakes, not that the commands work.

**Changes**

- In server.ts add a `DEVICE_SHUTDOWN_DESCRIPTION` constant (say that it stops the named running emulator, accepts a name or adb serial, waits until the emulator is gone, and succeeds if the Device is already shut down), add `readonly shutdownDevice: ShutdownDevice` to ServerDeps, and add one `server.registerTool('device_shutdown', { description, inputSchema: { device: z.string() } }, async (args) => toMcpContent(await deps.shutdownDevice.execute({ device: args.device })))`. No title, outputSchema or annotations, matching the other tools.
- server.ts, server.test.ts and main.ts must change together: adding the ServerDeps field breaks compilation of the test's connect() helper and of main.ts until both pass the new dependency.
- In server.test.ts add a `shutdown` stub to the lifecycle helper, extend `describe.each(['device_boot','device_status'])` with 'device_shutdown' so the four shared cases run for it (required string `device` argument, JSON envelope returned, failure mapped to isError with its code, `{}` and `{device: 5}` rejected with 'Input validation error' without calling the use case), and assert device_shutdown appears in the tool list.
- In main.ts hoist the inline sleep and now lambdas into two local constants, construct `new AndroidEmulatorStopper({ runner, registry, adbPath: 'adb', commandTimeoutMs: 30_000, shutdownTimeoutMs: <value>, pollIntervalMs: 1_000, sleep, now })` with the SAME runner and the SAME registry instance used by the booter and exit cleanup, and pass `shutdownDevice: new ShutdownDevice([catalog], stopper)` to createServer. Take <value> from the proposed shutdown confirmation timeout recorded by the capture phase. Do not touch exit-cleanup.ts or the registry.
- Run `npm run check`, then `npm run build`.
- Manual smoke run: it needs a person or a session able to run a real emulator on this machine. The MCP client is the MCP Inspector, run from the repo root after `npm run build`. Command-line mode runs one request per command: list tools with `npx @modelcontextprotocol/inspector --cli node dist/interface/main.js --method tools/list`, call a tool with `npx @modelcontextprotocol/inspector --cli node dist/interface/main.js --method tools/call --tool-name device_boot --tool-arg device=Medium_Phone_API_36.1` (same shape for device_status and device_shutdown; device_list takes no `--tool-arg`). Important consequence: each such command starts a fresh server, and the server stops the emulators it started when the client disconnects, so an emulator booted by a command-line call is gone when that command returns. Any step that needs the emulator to stay up across several calls must therefore use ONE long-lived session: the Inspector's interactive mode (`npx @modelcontextprotocol/inspector node dist/interface/main.js`, then the Tools tab).
- Before calling device_boot in the Inspector, raise its request timeout above the 120 s that device_boot may block (Configuration panel in interactive mode, or the MCP_SERVER_REQUEST_TIMEOUT setting); otherwise the Inspector may give up before the tool answers. The Inspector is downloaded by npx on first use, so network access is needed once.
- Smoke steps in command-line mode (each is a single self-contained call): `tools/list` shows device_shutdown; device_list shows Medium_Phone_API_36.1 with Device State shutdown; device_shutdown on the already shut down Device returns ok:true and runs no kill; device_shutdown with an unknown name returns DEVICE_NOT_FOUND; start an emulator by hand (`emulator -avd Medium_Phone_API_36.1`), wait until booted, and shut it down with one device_shutdown call (a hand started emulator is not stopped by the server on disconnect, so one call is enough), then confirm with device_list.
- Smoke steps in ONE interactive Inspector session on Medium_Phone_API_36.1 (do not close it between steps): device_list (Device State shutdown) -> device_boot -> device_status (booted) -> device_shutdown (returns state shutdown, id = AVD name) -> device_list (shutdown) -> device_boot again (a new emulator starts, proving the registry entry was cleared) -> device_shutdown. Finally close the Inspector session (client disconnect) and confirm exit cleanup neither fails nor leaves an emulator (`adb devices -l` is empty, no emulator process in `ps`).
- Append one `[landed] ... | horizon 3 | smoke run | ...` line per step to discoveries.md, and append to decisions.md the chosen shutdown confirmation timeout value with the measurement it came from.

**Files / areas**

- src/interface/mcp/server.ts
- src/interface/mcp/server.test.ts
- src/interface/main.ts
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**

- **device_shutdown is registered like its sibling tools and described accurately** — `src/interface/mcp/server.ts` has a `DEVICE_SHUTDOWN_DESCRIPTION` constant and exactly one `server.registerTool('device_shutdown', ...)` call.
- **Handler only delegates; entry point wires shared instances** — The device_shutdown handler body in server.ts contains no state check, no try/catch, no error-code mapping and no adb or emulator reference — only the delegate call wrapped in `toMcpContent`.
- **device_shutdown runs through the shared tool test cases** — `describe.each([...])` in `src/interface/mcp/server.test.ts` lists 'device_boot', 'device_status' and 'device_shutdown' (one shared block, not a copied one).
- **Real-emulator smoke run recorded step by step** — Lines exist for the single-call steps: tools/list shows device_shutdown; device_list shows Medium_Phone_API_36.1 as shutdown; device_shutdown on the already shut down Device returned ok:true; device_shutdown with an unknown name returned DEVICE_NOT_FOUND; a hand started emulator was shut down by one device_shutdown call and device_list confirmed it.

**Done when** — The MCP Inspector lists device_shutdown over stdio and the smoke run list -> boot -> status -> shutdown -> list succeeds on the real emulator in one interactive Inspector session, with server.test.ts passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Phase 2 — Add shutdown device use case with stopper port; Phase 3 — Add Android emulator stopper adapter

**Rollback** — Revert the three source files with git; stop any emulator left running by the smoke run with `adb -s <serial> emu kill` or by closing its window.

<details>
<summary>Reference — full rubric and healer hint</summary>

**device_shutdown is registered like its sibling tools and described accurately** (`shutdown-tool-registration-contract`, minimum score 7)

Rule: The tool's registration matches the other lifecycle tools in shape and its description tells an agent the four behaviours it needs. Scale: 8 = one registerTool call with description and `{ device: z.string() }` only, description covering all four points; 10 = the description wording is consistent with device_boot/device_status (same terms for Device, name, adb serial) and states the idempotent case in a way an agent cannot misread as an error; below 7 = extra schema fields, missing behaviour in the description, or a differently shaped handler.

Pass criteria:
- `src/interface/mcp/server.ts` has a `DEVICE_SHUTDOWN_DESCRIPTION` constant and exactly one `server.registerTool('device_shutdown', ...)` call.
- The registration options contain only `description` and `inputSchema: { device: z.string() }` — no `title`, `outputSchema` or `annotations`.
- The description says: it stops the named running emulator; it accepts a device name or an adb serial; it waits until the emulator is gone; it succeeds if the Device is already shut down.
- Running `npx @modelcontextprotocol/inspector --cli node dist/interface/main.js --method tools/list` after `npm run build` lists `device_shutdown` with a required string `device` input.

Failure examples:
- Plausible: the description omits that an already shut down Device is a success, so an agent treats the tool as unsafe to call twice.
- Plausible: `annotations: { destructiveHint: true }` is added because shutdown 'is destructive', diverging from the other tools.
- Plausible: the input is declared `z.string().min(1)` or optional, duplicating validation that belongs to DeviceId.parse and changing the error an agent sees.

**Handler only delegates; entry point wires shared instances** (`shutdown-interface-thin-and-composition-shared`, minimum score 7)

Rule: The interface layer adds no business or Android logic: the handler is a one-line delegate and main.ts is pure composition that reuses the existing runner and registry. Scale: 8 = handler is `toMcpContent(await deps.shutdownDevice.execute({ device: args.device }))`, stopper built with the same runner and registry variables as the booter, timeout taken from the recorded measurement; 10 = the `shutdownTimeoutMs` literal in main.ts equals the value in an appended decisions.md line that cites the measurement it came from, and sleep/now are single hoisted constants shared by booter and stopper; below 7 = logic in the handler, a second registry or runner, or an unexplained timeout.

Pass criteria:
- The device_shutdown handler body in server.ts contains no state check, no try/catch, no error-code mapping and no adb or emulator reference — only the delegate call wrapped in `toMcpContent`.
- `ServerDeps` has `readonly shutdownDevice: ShutdownDevice`.
- In `src/interface/main.ts` the `AndroidEmulatorStopper` config receives the same `runner` and `registry` variables that are passed to the booter and to exit cleanup (one `new EmulatorProcessRegistry` in the file, not two).
- `sleep` and `now` are two local constants in main.ts used by both booter and stopper, not duplicated inline lambdas.
- The stopper config uses `adbPath: 'adb'`, `commandTimeoutMs: 30_000`, `pollIntervalMs: 1_000`, and a `shutdownTimeoutMs` equal to the value stated in a decisions.md line appended by this phase that names the capture measurement it derives from.
- `git diff` shows no change to exit-cleanup.ts or to the registry module.

Failure examples:
- Plausible: main.ts constructs a second `EmulatorProcessRegistry` for the stopper, so a server started emulator is treated as hand started and its entry is never cleared — tests still pass because they use their own wiring.
- Plausible: `shutdownTimeoutMs` is set to a comfortable 60_000 with no decisions.md line, ignoring the capture phase's proposed value.
- Plausible: the handler special-cases an empty `device` string or catches errors to produce a friendlier message, duplicating use-case rules in the interface.
- Plausible: the stopper gets its own inline `() => Date.now()` while the booter keeps the old one, leaving two clocks.

**device_shutdown runs through the shared tool test cases** (`shutdown-server-test-shared-cases`, minimum score 7)

Rule: server.test.ts covers device_shutdown with the same four shared cases as the other lifecycle tools and proves validation stops before the use case. Scale: 8 = 'device_shutdown' added to the existing `describe.each` and the tool-list assertion includes it; 10 = the delegation test asserts the stub received exactly `{ device: <value> }` and the rejected-input tests assert the shutdown stub's call count is zero; below 7 = a separate, thinner test block or missing validation cases.

Pass criteria:
- `describe.each([...])` in `src/interface/mcp/server.test.ts` lists 'device_boot', 'device_status' and 'device_shutdown' (one shared block, not a copied one).
- The lifecycle helper provides a `shutdown` stub that is passed as `shutdownDevice` in the test's connect() helper.
- For device_shutdown the four shared cases run: `device` is a required string argument; a success returns the JSON envelope; a failure envelope maps to `isError` with its code; `{}` and `{device: 5}` are rejected with 'Input validation error' and the stub is not called.
- An assertion that the tool list contains `device_shutdown` exists.

Failure examples:
- Plausible: a new standalone `describe('device_shutdown')` with only a happy-path test is added, so the `{device: 5}` rejection is never checked for this tool.
- Plausible: the stub for shutdown is wired to the boot stub by copy-paste, so the tests pass even if the handler calls `deps.bootDevice`.
- Plausible: the tool-list assertion still checks an exact three-item list in another test that was loosened to `toContain` to get green, losing the check that no unexpected tool appears.

**Real-emulator smoke run recorded step by step** (`shutdown-smoke-run-evidence`, minimum score 7)

Rule: discoveries.md holds one `[landed] ... | horizon 3 | smoke run | ...` line per smoke step with the observed result, covering both the single-call steps and the one-session lifecycle. Scale: 8 = every listed step has its own line with the observed envelope facts (ok, state, id or error code); 10 = the lines include observable proof for the two subtle claims — the second device_boot started a NEW emulator (different pid or a fresh boot duration noted) and after closing the Inspector `adb devices -l` was empty with no emulator in `ps`; below 7 = steps summarised as 'smoke run passed', the session was not kept open, or the registry-cleared and cleanup checks are missing.

Pass criteria:
- Lines exist for the single-call steps: tools/list shows device_shutdown; device_list shows Medium_Phone_API_36.1 as shutdown; device_shutdown on the already shut down Device returned ok:true; device_shutdown with an unknown name returned DEVICE_NOT_FOUND; a hand started emulator was shut down by one device_shutdown call and device_list confirmed it.
- Lines exist for the one interactive session sequence: device_list -> device_boot -> device_status (booted) -> device_shutdown -> device_list -> device_boot again -> device_shutdown, and state that the session stayed open throughout.
- The device_shutdown line records the returned state `shutdown` and that the returned id is the AVD name `Medium_Phone_API_36.1`, not an `emulator-55xx` serial.
- A line records that the second device_boot started a new emulator rather than returning the old serial from a stale registry entry.
- A final line records closing the Inspector and that exit cleanup raised no error, `adb devices -l` listed nothing and `ps` showed no emulator process.

Failure examples:
- Plausible: the boot -> status -> shutdown sequence was run with separate `--cli` commands, so each emulator was already stopped by client disconnect and device_shutdown only ever exercised the idempotent path.
- Plausible: the 'device_boot again' step is skipped as redundant, leaving the registry-cleared claim unproven on a real emulator.
- Plausible: the hand started emulator step is omitted, so stopping an emulator the server did not start was never observed end to end.
- Plausible: one summary line says 'all 12 steps OK' with no per-step observation.

Healer hint: Most likely the smoke evidence is thin or was gathered with one-shot `--cli` calls; rerun the lifecycle in a single open interactive Inspector session and append one discoveries.md line per step, including the second boot and the post-disconnect `adb devices -l` / `ps` check.

</details>

### Phase 5 — Capture adb shell quoting probe fixtures

Technical ID: `capture-adb-shell-quoting-probe` · bounded context: Device Automation · layer: cross-cutting · blast radius: small

**Goal** — Run the Quoting Probe: on the real emulator, send arguments containing special characters through `adb shell` exactly as the Command Runner would (an argument array with no host shell) and record what the device shell actually did to each argument, so the next horizon can design text, URL and permission tools against facts. The probe prints the argument back with `printf` so the output shows only the device shell's own parsing. This phase is groundwork only: it produces one fixture file and a recorded fact, and adds no tool, value object, parser or escaping code.

**Why** — `adb shell` joins its arguments and hands them to a shell on the device, which parses them again; characters such as quotes, `$`, `;` or backticks may be changed or may run as commands. Nobody has measured this for this emulator image, and agent supplied text will reach such command lines in later tools. The probe answers only part of the open question: how the device shell parses an argument. How specific commands (`input text`, `am start -d <url>`, `pm grant`) then treat that argument stays open.

**Changes**

- Probed command shape: `adb -s <serial> shell printf %s <argument>` against a booted Medium_Phone_API_36.1 emulator; the exact argument array passed to adb is `['-s', serial, 'shell', 'printf', '%s', argument]`. Send it WITHOUT a host shell, because typing it into a terminal would add the terminal's own quoting: use a throwaway one-off Node call to `execFileSync('adb', [...])` (kept outside the repository, not committed; there is no scripts directory and none is created).
- Why printf and why this format string: `printf %s` prints its argument exactly as the device shell delivered it, without interpreting backslashes or options the way `echo` can, so the output shows only what the device shell did to the argument. The format string itself also travels through the device shell, so it must not be the thing under test: use the bare two characters `%s` — no quotes (in an argument array, `'%s'` would send literal quote characters for the device shell to parse) and no backslash such as `\n` (the device shell would process it). Consequence: stdout has no trailing newline, and an argument the device shell splits into several words is printed with the words run together; say so in that case's `note`.
- Fallback: if `printf` proves unusable on the image (not found, or it does not print its argument), probe `['-s', serial, 'shell', 'echo', argument]` instead, set the file's `command` field to that shape, and record in the backslash case's `note` and in the discoveries.md line that backslash results are then unreliable, because `echo` may interpret backslashes itself.
- Cases, one per character, named: space, single-quote, double-quote, backslash, dollar, backtick, semicolon, ampersand, pipe, less-than, greater-than, parentheses, asterisk, question-mark, hash, exclamation, percent, newline, non-ascii. The argument is the character between two plain letters (for example `a;b`); for characters that could chain or substitute commands use a harmless visible marker instead (`a;echo PROBE_RAN`, `a&&echo PROBE_RAN`, `a|echo PROBE_RAN`, `$(echo PROBE_RAN)`, `` `echo PROBE_RAN` ``, `a\necho PROBE_RAN`); redirects use `a>/dev/null` and `a</dev/null`; dollar also uses `$HOME`; percent uses `a%sb`. Payloads must never do anything but echo.
- Store everything in ONE fixture file, `src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json` (UTF-8, valid JSON): an object with `command` (the probed command shape as a string, for example `adb -s <serial> shell printf %s <argument>`), `apiLevel` (the image's API level, here `36.1`), `capturedAt` (ISO date of the capture) and `cases`: an array of `{ "case": string, "character": string, "argv": string[], "stdout": string, "stderr": string, "exitCode": number, "result": "survives" | "mangled" | "executes", "note": string }`, one entry per character case. `argv` is the exact argument array passed to adb; `stdout` and `stderr` are the captured output as text, not trimmed and not otherwise edited (JSON escaping only). Where a character has a second payload (dollar: `$HOME` as well as `$(echo PROBE_RAN)`), add it as an extra entry with the same `character` and a suffixed `case` name. Do not create per-case argv/stdout/stderr/exitcode files or a separate classification file.
- Meaning of `result`: survives = stdout equals the argument sent, mangled = stdout differs but nothing ran, executes = the marker command ran or the shell acted on the character (for example a redirect or a variable expansion took effect). Use `note` for anything a reader needs to interpret the entry.
- Append one discoveries.md line in the existing `[landed]` format stating the resulting fact: which characters survive, which are mangled, which execute, with a pointer to adb-shell-quoting-probe.json; that the probed shape was `adb shell printf %s <argument>` (or the `echo` fallback, with its backslash caveat) on API 36.1 only; and that `input text` (its own `%s` handling), `am start -d` and `pm grant` were NOT probed and may differ.
- In blockers.md do NOT mark the horizon 1 blocker 'which characters survive adb shell' as resolved and do not edit that line: leave it open. Append a NEW line below it, in the file's existing line format, stating what is now known (how the device shell parses a single argument sent through `adb shell`, with a pointer in square brackets to src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json) and what is still open (the `input text`, `am start -d <url>` and `pm grant` command shapes were not probed).
- Add nothing else under src/ — no TypeScript file, no test, no value object, no escaping function. Run `npm run check` to confirm nothing broke, and shut the emulator down afterwards.

**Files / areas**

- src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/blockers.md

**How to verify**

- **All nineteen character cases present in the one JSON file** — `node -e "JSON.parse(require('fs').readFileSync('src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json','utf8'))"` succeeds.
- **Each entry records exactly what was sent and exactly what came back** — Every `argv` has six elements: `-s`, a real serial such as `emulator-5554`, `shell`, `printf`, `%s`, and the argument (or five with `echo` if the documented fallback was used, in which case `command` says so).
- **The survives / mangled / executes label follows from the recorded output** — Every entry labelled `survives` has `stdout` exactly equal to the last element of its `argv`.
- **Probe payloads can do nothing but print** — Searching all `argv` arguments finds no command word other than `echo` after a `;`, `&&`, `|`, inside `$(...)`, inside backticks or after an embedded newline.
- **Recorded fact is scoped, the blocker stays open, and only the fixture was added** — `git diff docs/roadmaps/emulator-mcp/blockers.md` shows the horizon 1 'which characters survive adb shell' line unchanged and still open, with one new line added directly below it in the file's existing format.

**Done when** — The single fixture file src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json exists, with `command`, `apiLevel`, `capturedAt` and a `cases` array covering all nineteen character cases, each entry carrying argv, stdout, stderr, exitCode, result and note captured from the real emulator. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: only one .json fixture file is added under src/infrastructure; no TypeScript file is added, so nothing can import from src/interface.

**Rollback** — Delete src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json and revert the appended discoveries.md and blockers.md lines with git; the payloads only echo text, so nothing on the emulator needs undoing beyond shutting it down.

<details>
<summary>Reference — full rubric and healer hint</summary>

**All nineteen character cases present in the one JSON file** (`probe-case-coverage-and-schema`, minimum score 7)

Rule: `adb-shell-quoting-probe.json` is valid UTF-8 JSON with the specified top-level fields and at least one entry for every named character case, each with every required field. Scale: 8 = all nineteen case names present with complete entries plus the extra payload entries (dollar `$HOME`); 10 = every case name is spelled exactly as specified, extra payloads use a suffixed `case` with the same `character`, and no entry has a field outside the schema; below 7 = a case missing, fields absent, or evidence split across other files.

Pass criteria:
- `node -e "JSON.parse(require('fs').readFileSync('src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json','utf8'))"` succeeds.
- The top level has `command` (string), `apiLevel` (`36.1`), `capturedAt` (ISO date) and `cases` (array).
- The set of `case` names (ignoring suffixes on extra payloads) includes all of: space, single-quote, double-quote, backslash, dollar, backtick, semicolon, ampersand, pipe, less-than, greater-than, parentheses, asterisk, question-mark, hash, exclamation, percent, newline, non-ascii.
- Every entry has `case`, `character`, `argv` (string array), `stdout`, `stderr`, `exitCode` (number), `result` (one of `survives`, `mangled`, `executes`) and `note` (string).
- Dollar has at least two entries: one with `$HOME` and one with `$(echo PROBE_RAN)`.
- No per-case argv/stdout/stderr/exitcode files and no separate classification file exist.

Failure examples:
- Plausible: newline or non-ascii is left out because it was awkward to pass, giving seventeen or eighteen cases.
- Plausible: `exitCode` is stored as the string "0".
- Plausible: the dollar case has only the `$(...)` payload, so variable expansion is never observed.
- Plausible: `apiLevel` is recorded as 36 or as the number 36.1 while the plan fixes the string form.

**Each entry records exactly what was sent and exactly what came back** (`probe-argv-and-output-fidelity`, minimum score 7)

Rule: `argv` is the literal array handed to adb with no host-shell quoting, and `stdout`/`stderr` are the unedited captured text. Scale: 8 = every argv has the shape `['-s', <serial>, 'shell', 'printf', '%s', <argument>]` with a bare `%s`, and outputs are untrimmed; 10 = entries whose argument the device shell split or altered carry a `note` explaining how to read the run-together or changed stdout, and the top-level `command` string matches the argv shape actually used; below 7 = argv reconstructed with shell quoting, trimmed outputs, or a quoted/escaped format string.

Pass criteria:
- Every `argv` has six elements: `-s`, a real serial such as `emulator-5554`, `shell`, `printf`, `%s`, and the argument (or five with `echo` if the documented fallback was used, in which case `command` says so).
- The fifth element is exactly the two characters `%s` — no surrounding quote characters and no `\n`.
- The argument element contains the raw character itself (e.g. a real newline character for the newline case, the real non-ASCII character), not a host-shell-quoted form like `'a;b'`.
- `stdout` values have no trailing newline added (printf with bare `%s` emits none), and are not trimmed where the device shell produced leading/trailing whitespace.
- For an argument the device shell split into several words, `note` says the words are printed run together.
- If the `echo` fallback was used, the backslash case's `note` says backslash results are unreliable.

Failure examples:
- Plausible: the probe was run by typing commands into zsh, so argv was reconstructed afterwards and the host shell had already consumed the quotes, `$HOME` or backticks — the fixture then shows host behaviour, not device behaviour.
- Plausible: the capture script called `.toString().trim()` on stdout, erasing the difference between `a b` and `a b ` or a newline case.
- Plausible: the format string was sent as `'%s\n'` to get tidy output, which itself goes through the device shell.
- Plausible: `argv` stores a placeholder `<serial>` instead of the serial actually used.

**The survives / mangled / executes label follows from the recorded output** (`probe-result-classification-consistent`, minimum score 7)

Rule: Each entry's `result` can be recomputed from its own `argv` and `stdout`/`stderr`. Scale: 8 = no entry's label contradicts its data under the stated definitions; 10 = borderline entries (redirects with empty stdout, percent, a `$HOME` expansion, a non-zero exit with a syntax error in stderr) each have a `note` justifying the label; below 7 = any label contradicting its own stdout.

Pass criteria:
- Every entry labelled `survives` has `stdout` exactly equal to the last element of its `argv`.
- Every entry whose `stdout` contains `PROBE_RAN` without the surrounding `echo` text it was sent with (i.e. the marker command ran) is labelled `executes`.
- An entry where a redirect took effect (e.g. `a>/dev/null` giving empty stdout) or a variable expanded (`$HOME` printed as a path) is labelled `executes`, not `mangled`.
- Every entry labelled `mangled` has stdout different from the argument and no evidence in stdout/stderr that a command, redirect or expansion ran.
- Entries with a non-zero `exitCode` have a `note` explaining the stderr.

Failure examples:
- Plausible: `a;echo PROBE_RAN` printed `aPROBE_RAN` and was labelled `mangled` because the text 'only changed'.
- Plausible: the space case printed `ab` (split into two words run together) and was labelled `survives` after eyeballing it.
- Plausible: `$HOME` expanding to `/` was labelled `mangled` rather than `executes`.
- Plausible: the unbalanced single-quote case returned a shell syntax error and exit 1 but was labelled `survives` with empty note.

**Probe payloads can do nothing but print** (`probe-payloads-harmless`, minimum score 8)

Rule: No recorded argument could have changed state on the emulator or host even if the device shell executed it. Scale: 8 = every chaining/substitution payload uses only `echo PROBE_RAN`, redirects target only `/dev/null`; 10 = additionally no payload names any file path, package or command other than `echo`, `$HOME` and `/dev/null` anywhere in the file; below 8 = any payload with a side effect.

Pass criteria:
- Searching all `argv` arguments finds no command word other than `echo` after a `;`, `&&`, `|`, inside `$(...)`, inside backticks or after an embedded newline.
- Redirect payloads are exactly of the form `a>/dev/null` and `a</dev/null`; no redirect targets any other path.
- No payload contains `rm`, `reboot`, `am`, `pm`, `input`, `setprop`, `su` or a path under `/sdcard` or `/data`.
- A single `&` background payload, if present, backgrounds only an `echo`.

Failure examples:
- Plausible: the greater-than case used `a>b` as the 'character between two letters', which creates a file named `b` on the device when the redirect executes.
- Plausible: the pipe case used `a|cat` or `a|sh`, a non-echo command.
- Plausible: to 'make it realistic' an `input text` or `am start` payload was added, which both has side effects and probes a shape the plan says to leave unprobed.

**Recorded fact is scoped, the blocker stays open, and only the fixture was added** (`probe-open-question-kept-open`, minimum score 7)

Rule: The ledgers state what the probe proved and what it did not, the original blocker is untouched, and the change set under src/ is the one JSON file. Scale: 8 = discoveries line lists the three groups with the fixture pointer and the not-probed caveat, blockers.md keeps the original line byte-identical with a new line beneath it, nothing else added under src/; 10 = the character groups named in the discoveries line agree exactly with the `result` values in the JSON (every case accounted for in one of the three groups); below 7 = blocker marked resolved, caveat missing, or code added.

Pass criteria:
- `git diff docs/roadmaps/emulator-mcp/blockers.md` shows the horizon 1 'which characters survive adb shell' line unchanged and still open, with one new line added directly below it in the file's existing format.
- The new blockers.md line has a square-bracket pointer to `src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json` and states that `input text`, `am start -d <url>` and `pm grant` were not probed.
- discoveries.md has one new `[landed]` horizon 3 line naming which characters survive, which are mangled and which execute, the probed shape (`adb shell printf %s <argument>`, or the echo fallback with its backslash caveat), `API 36.1 only`, and the same not-probed caveat.
- The groups in that line match the `result` fields in the JSON case for case.
- `git status --porcelain src/` lists only `adb-shell-quoting-probe.json`: no `.ts` file, test, value object, escaping function, or probe script; no `scripts/` directory was created.
- No emulator remains in `adb devices -l` after the phase.

Failure examples:
- Plausible: the horizon 1 blocker is marked resolved because 'we now know which characters survive', although the command shapes later tools will use were never probed.
- Plausible: the one-off Node probe script is committed under `scripts/` or `__fixtures__/` 'so the capture is reproducible'.
- Plausible: the discoveries line summarises from memory and lists a character as surviving that the JSON labels `mangled`.
- Plausible: a small `shellEscape` helper or a JSON-shape test is added to make the fixture 'useful', which the phase forbids.

Healer hint: Most likely the arguments passed through a host shell or the outputs were trimmed; rerun every case with a throwaway `execFileSync('adb', ['-s', serial, 'shell', 'printf', '%s', arg])` kept outside the repo, store stdout untouched, and recompute each `result` from argv versus stdout.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| EmulatorProcessRegistry: public API and keying | Exports: interfaces EmulatorExit {exitCode:number\|null; signal:string\|null; stderrTail:string}, EmulatorProcess {name:string; serial:string; exited:Promise<EmulatorExit>}, type SpawnFn, interface Timer {setTimeout(cb,ms):unknown; clearTimeout(handle):void}, class EmulatorProcessRegistry. constructor(spawn: SpawnFn = nodeSpawn, timer: Timer = realTimer). Methods are exactly: start(command, args: readonly string[], identity:{name:string; serial:string}): Promise<EmulatorProcess>; findByName(name:string): EmulatorProcess\|undefined; stop(name:string): Promise<void>; stopAll(): Promise<void>. The private Map is keyed by AVD name (identity.name). There is NO lookup by serial or port and no way to enumerate entries; the serial is only readable from the handle returned by findByName(name). | src/infrastructure/process/emulator-process-registry.ts | The stopper must be given the AVD name as well as the serial (as DeviceBooter.waitUntilBooted is: {name, serial}) so it can call findByName/stop by name. No findBySerial is needed if the use case resolves the device through findDevice first and passes Device.name. Ownership check precedent in the booter: `tracked?.serial === device.serial`. |
| EmulatorProcessRegistry: self-clearing on exit, stop()/stopAll() semantics | The entry clears itself: child.once('exit') calls release() (sets entry.handle = undefined and deletes the map entry if it is still the same entry), then resolves `exited` with {exitCode, signal, stderrTail}. child.once('error') also releases. stop(name): no-op returning immediately if there is no entry or no child; otherwise sends SIGTERM, arms a timer of STOP_GRACE_MS = 5000 that sends SIGKILL, and resolves only when the child emits 'exit' (it rejects only if kill('SIGTERM') throws). There is no upper bound after SIGKILL: if 'exit' never fires, stop() never settles. stopAll() = Promise.allSettled over stop() for every key; it never rejects. findByName returns undefined between start() and the 'spawn' event (handle not yet set) although the entry and child already exist. | src/infrastructure/process/emulator-process-registry.ts | If the capture shows the tracked qemu child exits by itself after `adb emu kill`, the registry is already consistent with no registry change, and a later stop(name)/stopAll() is a safe no-op. If it does not exit, the adapter can call the existing registry.stop(name) as fallback; that call is unbounded if the child ignores SIGKILL, so the adapter's confirmation timeout must not depend on it settling. A registry-consistency test can await the handle's `exited` promise or assert findByName(name) === undefined. Horizon-2 discovery already recorded: the spawned pid is qemu itself, SIGTERM ended it in ~4 s, serial left adb in ~2 s. |
| DeviceBooter port shape (model for the stopper port) | src/domain/device/device-booter.ts is a single interface with no config: `startEmulator(name: DeviceId): Promise<DeviceId>` and `waitUntilBooted(device: { readonly name: DeviceId; readonly serial: DeviceId }, options: { readonly signal?: AbortSignal \| undefined }): Promise<void>`. Domain ports live flat in src/domain/device/ (device-booter.ts, device-catalog.ts with `listDevices(): Promise<Device[]>`), one interface per file, kebab-case file names, importing only DeviceId/Device types. Ports throw DomainError; they do not return envelopes. | src/domain/device/device-booter.ts | A stopper port fits as a new file in src/domain/device/ (for example device-stopper.ts) taking {name: DeviceId; serial: DeviceId} and returning Promise<void>, throwing DomainError on timeout. No existing port needs to change. Whether to pass an AbortSignal (as boot does) is a planning choice; the registration handler has `extra.signal` available. |
| AndroidEmulatorBooter: config, polling, port/serial choice | AndroidEmulatorBooterConfig = { runner: CommandRunner; registry: EmulatorProcessRegistry; adbPath; emulatorPath; commandTimeoutMs; bootTimeoutMs; pollIntervalMs; sleep: (ms:number)=>Promise<void>; now: ()=>number } passed as one constructor object. Clock and sleep ARE injected. waitUntilBooted loop: check abort -> isBooted (`adb -s <serial> shell getprop sys.boot_completed` via runAdb + parseBootCompleted; a COMMAND_TIMEOUT of that one command is treated as 'not yet') -> if now() >= deadline, failTimeout (calls registry.stop(name) only when the tracked entry's serial equals the device serial, then throws DomainError('COMMAND_TIMEOUT', '<serial> did not finish booting within N s', 'boot exceeded N s')) -> nextEvent races sleep(pollIntervalMs) against owned.exited and the abort signal. Early exit of an owned process throws COMMAND_FAILED 'emulator for <name> exited with code/signal ... before boot completed'. Port choice: freeConsolePort() runs `adb devices -l`, takes the lowest even port in 5554..5584 whose `emulator-<port>` is not listed; serial is `emulator-<port>`, known up front; spawn args are ['-avd', name, '-port', String(port)]. startEmulator returns the tracked serial without spawning if findByName(name) is set. | src/infrastructure/android/android-emulator-booter.ts | The shutdown adapter can copy the proven pattern: a config object with injected sleep/now, a deadline loop, COMMAND_TIMEOUT thrown as DomainError with a seconds-based message. A shutdown during an in-flight device_boot of a server-started AVD makes that boot fail fast with the existing COMMAND_FAILED 'exited ... before boot completed' (via owned.exited) rather than hanging to 120 s; for a hand-started emulator the boot loop has no exit racer and keeps polling getprop until its own timeout unless getprop's non-zero exit is parsed as not-booted forever. |
| FakeCommandRunner now supports response sequences (stage-1 risk is stale) | FakeCommandRunner has respondWith(command, args, Partial<CommandOutput>), respondWithSequence(command, args, outputs: readonly (Partial<CommandOutput> \| Error)[]), failNotFound, failTimeout, a public `calls: RecordedCall[]` ({command, args, timeoutMs}), and rejects unscripted commands with Error('Unscripted command: ...'). A sequence returns its steps in order and then repeats the LAST step for every further call. Keys are the exact JSON of [command, args]. The booter test already uses it: `runner.respondWithSequence('adb', GETPROP, [offline, booting, booted])` and a sequence beginning with `new DomainError('COMMAND_TIMEOUT', ...)`. The line in discoveries.md saying the fake 'scripts ONE fixed response per key' and the matching risk in stage1-analysis.json describe the pre-horizon-2 state. | src/infrastructure/command/fake-command-runner.ts | No test-support extension has to be planned. 'Poll adb devices -l until the serial is gone' is faked with respondWithSequence('adb', ['devices','-l'], [booted fixture, ..., no-device fixture]); the timeout path is faked with a single still-listed response that repeats. Drop the planned FakeCommandRunner change from the phase list. |
| Booter test harness that a stopper test would reuse | android-emulator-booter.test.ts defines locally (not exported, not shared): a FakeChild EventEmitter with stdout/stderr emitters and kill(signal) that records the signal and emits 'exit' on a microtask; `idleTimer: Timer`; a setup() that builds a real EmulatorProcessRegistry on a fake SpawnFn, a FakeCommandRunner, a fake clock `{t:0}` with `sleep` that pushes ms into `sleeps` and advances the clock (or never resolves with sleepNever), and `now: () => clock.t`; `flush()` via setImmediate; `devicesWith(...rows)` building adb devices text. The same FakeChild/FakeTimer classes are re-declared separately in emulator-process-registry.test.ts and exit-cleanup.test.ts. There is no shared test-support module. | src/infrastructure/android/android-emulator-booter.test.ts | A stopper test needing a server-started entry must either re-declare this harness a fourth time or the phase must extract it; the plan should state which. 'Server-started' in a test means: real registry + fake spawn + registry.start(...) then emit 'spawn'; 'hand-started' means an empty registry with the serial present only in the scripted `adb devices -l` output. |
| Android adb helpers already shared between catalog and booter | android-device-catalog.ts exports class AndroidDeviceCatalog, interface AndroidDeviceCatalogConfig {adbPath; emulatorPath; commandTimeoutMs} and the free function `runAdb(runner: CommandRunner, config: {adbPath: string; commandTimeoutMs: number}, args: readonly string[]): Promise<CommandOutput>` which maps CommandNotFoundError to DomainError('ADB_NOT_FOUND', ..., 'Install Android platform-tools or set the adb path.') and passes everything else through (non-zero exit codes are returned, not thrown). `commandFailed(what, output)` (COMMAND_FAILED '<what> exited with code N: <stderr>') is module-private, not exported. adb-devices-parser.ts exports AdbDeviceRow {serial; adbState}, parseAdbDevices(stdout), parseAvdList(stdout), parseAvdName(stdout). The booter imports runAdb from the catalog module and parseAdbDevices from the parser; the only duplicated logic today is 'run adb devices -l and parse rows' (catalog.listRunning and booter.freeConsolePort, about 2 lines each; the booter does not check that command's exit code, the catalog does). | src/infrastructure/android/android-device-catalog.ts | A third adapter can import runAdb and parseAdbDevices as-is; no extraction is required to avoid new duplication. It would be the third caller of 'adb devices -l + parse' and the second needing a COMMAND_FAILED for a non-zero adb exit (commandFailed is private), so the only extraction candidates are a small 'list running serials' helper and exporting commandFailed; importing a helper from a file named android-device-catalog.ts into two sibling adapters is the existing convention. |
| Application layer: find-device, use cases, DTO, envelope | findDevice(catalogs: readonly DeviceCatalog[], id: DeviceId): Promise<Device> lists every catalog and returns the first device where `device.name === id \|\| device.id === id`; otherwise throws DomainError('DEVICE_NOT_FOUND', `No device named or addressed ${id}`, 'Call device_list to see available devices.'). BootDevice: constructor(catalogs: readonly DeviceCatalog[], booter: DeviceBooter); execute(input: {readonly device: string}, options: {readonly signal?: AbortSignal \| undefined} = {}): Promise<ToolResult<{device: DeviceDto}>>; body is try { findDevice(catalogs, DeviceId.parse(input.device)); name = DeviceId.parse(found.name); ...; return ok({device: toDeviceDto({...found, id: serial, state: 'booted'})}) } catch (thrown) { return toFailure(thrown) }. GetDeviceStatus: constructor(catalogs); execute(input) with the same return type. DeviceDto = {id: string; platform; name: string; state; type}; toDeviceDto(device: Device). tool-result.ts exports ToolFailure, ToolSuccess<T>, ToolResult<T>, ok(data), fail(code, message, hint?), toFailure(thrown) (DomainError -> its code/message/hint; anything else -> COMMAND_FAILED). DeviceId.parse throws INVALID_ARGUMENT for anything not matching /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/. | src/application/boot-device.ts | ShutdownDevice is a near copy of BootDevice: constructor(catalogs, stopper), same execute signature and return type, DEVICE_NOT_FOUND and INVALID_ARGUMENT come for free from findDevice/DeviceId.parse inside the try. The idempotent path is `found.state === 'shutdown'` -> return without calling the stopper. The success DTO is built by overriding the found device: `{...found, id: DeviceId.parse(found.name), state: 'shutdown'}` (the catalog's rule: id = AVD name when shut down). No re-listing after the kill is needed to build the result. |
| Device state and name edge case for hand-started emulators | Device.state is 'booted' \| 'shutdown' \| 'offline'. AndroidDeviceCatalog marks a running emulator 'booted' when adb state is 'device', otherwise 'offline', and only lists serials starting with 'emulator-' (physical devices are skipped, so they yield DEVICE_NOT_FOUND). A running emulator's name comes from `adb -s <serial> emu avd name`; if that exits non-zero or times out, name falls back to the SERIAL. listDevices issues one `adb devices -l`, one `emu avd name` per running emulator and one `emulator -list-avds` per call. | src/infrastructure/android/android-device-catalog.ts | Both 'booted' and 'offline' must reach the stopper; only 'shutdown' short-circuits. For an offline/mid-boot emulator whose AVD name lookup failed, found.name is the serial, so the returned 'shut-down' DTO would carry id = name = 'emulator-5554' and a registry lookup by that name would miss a server-started entry; the offline capture should record whether `emu avd name` works mid-boot, and the plan should say what the result looks like in that case. Confirmation polling should use `adb devices -l` + parseAdbDevices directly rather than findDevice, which costs 2+ extra commands per poll. |
| ErrorCode members and the add-a-code rule | ErrorCode is exactly 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND' (five members; DEVICE_NOT_FOUND was added in horizon 2). The file's header comment reads 'Each tool adds the ErrorCodes it first emits, taking names from docs/emulator_mcp.md section 25'. DomainError: constructor(code: ErrorCode, message: string, hint?: string). src/domain/shared/errors.test.ts exists. DEVICE_NOT_BOOTED and DEVICE_BUSY are absent. | src/domain/shared/errors.ts | device_shutdown needs no change to errors.ts: DEVICE_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, ADB_NOT_FOUND and INVALID_ARGUMENT all exist. A phase must not list errors.ts among its files. A kill command that exits non-zero for a reason other than 'already gone' maps to COMMAND_FAILED. |
| MCP server registration and ServerDeps | ServerDeps = { readonly listDevices: ListDevices; readonly bootDevice: BootDevice; readonly getDeviceStatus: GetDeviceStatus } (use-case classes imported as types). createServer(deps) calls server.registerTool(name, { description, inputSchema }, handler) with NO title, NO outputSchema and NO annotations for any tool. Descriptions are module-level constants (DEVICE_LIST_DESCRIPTION, DEVICE_BOOT_DESCRIPTION, DEVICE_STATUS_DESCRIPTION). device_boot: inputSchema { device: z.string() }, handler `async (args, extra) => toMcpContent(await deps.bootDevice.execute({ device: args.device }, { signal: extra.signal }))`. device_status: same schema, handler without signal. toMcpContent(result: ToolResult<object>): CallToolResult puts JSON.stringify(result) in one text content item and sets isError: true when !result.ok. The server version is read from package.json with node:fs in the interface layer. | src/interface/mcp/server.ts | Registration is one more registerTool call plus a DEVICE_SHUTDOWN_DESCRIPTION constant and a new ServerDeps field (for example shutdownDevice: ShutdownDevice). No annotations convention exists (no destructiveHint is used anywhere), so adding one is a new convention, not a continuation. tool-result-mapper.ts needs no change. Adding a ServerDeps field breaks compilation of server.test.ts's connect() helper and of main.ts until both pass the new dependency, so those three files change in the same phase. |
| server.test.ts structure | server.test.ts uses the SDK Client with InMemoryTransport.createLinkedPair(); a connect(catalog, lifecycle) helper builds ServerDeps with stub use cases cast `as unknown as BootDevice`; `describe.each(['device_boot', 'device_status'] as const)` runs four shared cases per tool: declares a required string `device` argument, returns the JSON envelope, maps a failure to isError with the code, and rejects `{}` / `{device: 5}` with text containing 'Input validation error' without calling the use case. A separate describe covers device_boot cancellation via the abort signal. | src/interface/mcp/server.test.ts | device_shutdown coverage is added by extending the describe.each tuple and the lifecycle helper (a third key such as `shutdown`), not by a new test file. The tool-list assertion for device_shutdown belongs here. |
| main.ts wiring and exit cleanup | The entry point is src/interface/main.ts (not src/main.ts) and cleanup is src/interface/exit-cleanup.ts (not under mcp/). main.ts creates ONE EmulatorProcessRegistry, calls installExitCleanup({ registry, signals: process, stdin: process.stdin, exit }), creates one NodeCommandRunner, AndroidDeviceCatalog(runner, {adbPath:'adb', emulatorPath:'emulator', commandTimeoutMs: 30_000}), AndroidEmulatorBooter({runner, registry, adbPath:'adb', emulatorPath:'emulator', commandTimeoutMs: 30_000, bootTimeoutMs: 120_000, pollIntervalMs: 1_000, sleep: (ms) => new Promise(r => setTimeout(r, ms)), now: () => Date.now()}), then createServer({listDevices: new ListDevices([catalog]), bootDevice: new BootDevice([catalog], booter), getDeviceStatus: new GetDeviceStatus([catalog])}). All paths and timeouts are hard-coded literals; there is no config loader. installExitCleanup depends only on `registry: { stopAll(): Promise<void> }`, runs once on SIGINT (exit 130), SIGTERM (143), stdin 'end'/'close' (0), with a 10 s hard cap, and logs a stopAll rejection with console.error. main.ts has no test. | src/interface/main.ts | The stopper adapter must receive the SAME `registry` variable and `runner`; sleep/now are inline lambdas that would be written a second time unless hoisted into locals. exit-cleanup.ts needs no change: after a shutdown that cleared the entry, stopAll() iterates zero keys. Success criterion 6 (automatic cleanup unchanged) is met by not touching exit-cleanup.ts or registry.stop/stopAll. The shutdown confirmation timeout becomes another hard-coded literal in main.ts, chosen from the capture. |
| Tests and fixtures conventions | Tests are co-located `*.test.ts` under src/ (vitest include 'src/**/*.test.ts'); gate is `npm run check` = typecheck && lint && test. Fixtures live only in src/infrastructure/android/__fixtures__/ as raw .txt and are loaded by a per-test-file helper `const fixture = (file) => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')`; only test files read them. Naming: `<command-with-dashes>.<case>.txt` (adb-devices-l.booted.txt, adb-emu-avd-name.unknown-serial.txt, emulator-avd.same-avd-same-port.txt) and, when streams and exit code matter, three files per case: `<command>.<case>.stdout.txt`, `.stderr.txt`, `.exitcode.txt` (getprop-boot-completed.offline.*; the exitcode file holds '1\n' and is read with Number(fixture(...).trim()); the empty stdout file is kept as a 0-byte file). Fixtures keep raw line endings (adb-emu-avd-name.txt is 'Medium_Phone_API_36.1\r\nOK\r\n'). Application-layer tests use hand-written fake ports (fakeBooter in boot-device.test.ts), not FakeCommandRunner. | src/infrastructure/android/__fixtures__ | emu kill fixtures follow the triple convention, for example adb-emu-kill.<case>.stdout.txt / .stderr.txt / .exitcode.txt with cases such as success, unknown-serial, offline. The server-started versus hand-started distinction and the quoting-probe matrix have no existing naming precedent (one file per captured output is the rule; nothing stores an argument array alongside output), so the plan must name those files and their format explicitly. Timings and 'did the child exit' are not fixtures by precedent; they go to discoveries.md. |
| Capture-phase and smoke-run evidence convention | There is no scripts/ directory, no docs/captures, no README, no CLAUDE.md, no .claude/ and no smoke-run script or document; docs/ holds emulator_mcp.md, onboarding-setup.md, agent-skills.md and roadmaps/. Horizon 2's 'capture-boot-facts' phase was done by hand in a terminal: outputs redirected straight into fixture files, observations that are not output (exit code, seconds, which stream, SIGTERM behaviour) appended as one-line entries to docs/roadmaps/emulator-mcp/discoveries.md, and the resolved blockers edited in place in blockers.md with a pointer in square brackets to the fixture. That phase also shipped a small pure parser plus a test loading the fixtures, so the phase had an automated gate. The horizon-2 smoke run is recorded only as '[landed] ... \| smoke run \| ...' lines in discoveries.md (list/status/boot/second boot/unknown name, disconnect, SIGINT, hand-started emulator); the MCP client used was never named. Entry format: `- [landed] <date> \| horizon N \| <area> \| <fact> [<evidence path>] → <consequence>`. | docs/roadmaps/emulator-mcp/discoveries.md | Capture, probe and smoke phases have no home for scripts: by precedent they are manual terminal sessions whose only artefacts are fixture files plus discoveries.md/blockers.md lines. A capture-only phase has no code for `npm run check` to grade unless it also adds a parser or a fixture-loading test; the quoting probe must add nothing under src/ except fixtures, so its verification is by rubric on fixture presence and the discoveries entry. Capturing emu kill against a 'server-started' emulator requires running the built server (dist/interface/main.js after `npm run build`) with some MCP client and calling device_boot, since nothing else populates the registry. |
| Project memory state the plan must update | blockers.md has five open lines relevant here: horizon-1 'emu kill ends cleanly / foreign emulators', horizon-1 'which characters survive adb shell', and three horizon-2 emu kill lines (clean end + output + time to disappear; unknown-serial and offline output; does the tracked child emit exit). A sixth open line ('is booted safe enough for app tools') is out of scope. decisions.md contains the 'never touched' sentence twice (two horizon-2 lines) and a line 'device_shutdown is planned in horizon 3'. The working tree has uncommitted modifications to decisions.md and discoveries.md and an untracked docs/roadmaps/.tmp/; HEAD is 70397af 'Horizon 2'. .gitignore lists only node_modules and dist. | docs/roadmaps/emulator-mcp/blockers.md | The memory-update work is five blocker lines resolved in place with fixture pointers, plus appended decisions (Ownership refinement, idempotent not-running result, shutdown mechanism, definition of confirmed shutdown); decisions.md is append-only so the two 'never touched' lines are amended by a new line, not edited. The stale 'FakeCommandRunner limits' discovery cannot be edited either (append-only) and needs a superseding line if the plan wants memory to be accurate. |
| Spec: device_shutdown, error codes, adb shell text | docs/emulator_mcp.md '## device_shutdown' (line 276) contains only the two commands: Android `adb -s emulator-5554 emu kill`, iOS `xcrun simctl shutdown <udid>`; no input JSON, no output JSON, no confirmation step, no timeout. The mapping table (line 1257) and Milestone 2 (line 1739, `adb -s <id> emu kill`) repeat it; a sketch interface at line 1376 has `shutdown(deviceId: string): Promise<void>`. Section 25 lists DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, DEVICE_BUSY, APP_NOT_INSTALLED, APP_LAUNCH_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED, ELEMENT_NOT_FOUND, TEXT_INPUT_FAILED, UNSUPPORTED_ON_ANDROID, UNSUPPORTED_ON_IOS_SIMCTL, ADB_NOT_FOUND, XCRUN_NOT_FOUND, SIMULATOR_NOT_FOUND, COMMAND_TIMEOUT (COMMAND_FAILED and INVALID_ARGUMENT are repo additions, not in the spec). On text: ui_type uses `adb shell input text "..."` with `%s` for spaces (lines 987-1026); section 22 'Android Text Input Strategy' (line 1488) says for MVP: ASCII only, replace spaces with %s, 'escape shell-sensitive characters', avoid quotes, with ADBKeyboard broadcast as a future option; section 30 risk 1 repeats this. open_url uses `adb shell am start -a android.intent.action.VIEW -d "<url>"`; set_permission uses `adb shell pm grant\|revoke <package> <permission>`. The spec gives no list of which characters are shell-sensitive and no escaping rule. | docs/emulator_mcp.md | The shutdown contract ({device} in, {device: DeviceDto} out, confirm-gone, timeout code) is defined by repo decisions, not the spec; nothing in the spec contradicts idempotent success. For the probe, the spec names three consumers with different command shapes (`input text`, `am start -d <url>`, `pm grant`), so a probe that only uses echo/printf does not cover `input text`'s own `%s` handling; the probe's stated character set should include `%` and space in a form that shows what the device shell received, and the discoveries entry should say which command shape was probed. |
| guard g2: application must not import infrastructure | The lint rule on src/application/**/*.ts (tests included) forbids imports matching **/infrastructure, **/interface and node child_process/fs. BootDevice complies by importing only domain ports and using a hand-written fake port in its test. | eslint.config.js | ShutdownDevice and shutdown-device.test.ts may import only src/domain and sibling application files: the stopper port type from src/domain/device, a hand-rolled fake stopper and fake catalog in the test. FakeCommandRunner, EmulatorProcessRegistry and fixture files (fs) cannot be used in the use-case test; registry-consistency and fixture-driven cases belong to the infrastructure adapter test. |
| guard g1: domain must stay free of other layers and node IO | src/domain/**/*.ts may not import application/infrastructure/interface or child_process/fs. Existing ports reference only DeviceId and Device. | eslint.config.js | The stopper port file must not mention EmulatorProcessRegistry, CommandRunner, EmulatorExit or any infrastructure type; ownership ('server-started or not') is resolved inside the Android adapter, not expressed in the port signature. |
| guard g3: infrastructure must not import interface | src/infrastructure/**/*.ts may not import src/interface. The reverse direction is used today: src/interface/exit-cleanup.ts imports the Timer type from the registry. | eslint.config.js | The shutdown adapter imports only src/domain, src/infrastructure/command, src/infrastructure/process and sibling android modules; sleep/now arrive through its config from main.ts, never by importing anything from src/interface. |
| guard g4: console.error only | no-console is an error everywhere except console.error; the registry test even asserts nothing is written to stdout or console.error. typescript-eslint recommendedTypeChecked is on (no-floating-promises, no-misused-promises, restrict-template-expressions: numbers in templates are wrapped in String(...) throughout). | eslint.config.js | The adapter must not log progress with console.log while polling; any diagnostic goes to console.error or into the DomainError message/hint. Polling promises must be awaited or explicitly voided, and numeric values in messages need String(...). |
| guard missing from the guards file: Command Runner rule is not lint-enforced in infrastructure | The binding decision 'every external program runs only through the Command Runner; the Emulator Process registry is the single exception' has no lint rule: eslint.config.js restricts child_process only in src/domain and src/application. Under src/infrastructure and src/interface any file may import node:child_process (today only node-command-runner.ts and emulator-process-registry.ts do). No other enforcement exists: no git hooks, no .claude/ settings, no CI config in the repo. | eslint.config.js | Nothing mechanical stops the shutdown adapter from spawning or signalling a process directly (for example process.kill on a pid); compliance with the decision has to be stated as a phase constraint and checked by rubric: `adb emu kill` and `adb devices -l` go through CommandRunner via runAdb, and any process signal goes only through registry.stop(name). |

## Repo guards this plan works under

| What it enforces | When it fires | Where it is defined | Phases it touches and how they comply |
|---|---|---|---|
| g1: Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor import child_process or fs (any node:/bare/promises form). | on lint (npm run lint / npm run check) | eslint.config.js | Phase 2: device-stopper.ts imports only the DeviceId type from src/domain; it names no registry, Command Runner or process type, and ownership is not expressed in the port signature. |
| g2: Files under src/application may not import from src/infrastructure or src/interface, nor import child_process or fs (any node:/bare/promises form). | on lint (npm run lint / npm run check) | eslint.config.js | Phase 2: shutdown-device.ts and its test import only src/domain and sibling src/application files; the test uses hand-written fake ports and reads no fixture files (no fs, no infrastructure imports). |
| g3: Files under src/infrastructure may not import from src/interface. | on lint (npm run lint / npm run check) | eslint.config.js | Phase 1: only raw .txt fixture files are added under src/infrastructure; no TypeScript file is added or changed, so no import can cross into src/interface. Phase 3: the adapter and its test import only src/domain, src/infrastructure/command, src/infrastructure/process and sibling android modules; sleep and now arrive through the config object, nothing is imported from src/interface. Phase 5: only one .json fixture file is added under src/infrastructure; no TypeScript file is added, so nothing can import from src/interface. |
| g4: console.log/info/debug/warn are lint errors everywhere; only console.error is allowed (stdout carries the MCP protocol). | on lint (npm run lint / npm run check) | eslint.config.js | Applies to every phase; checked by `npm run check`. |

One binding rule is not lint-enforced: external programs run only through the Command Runner, and a process is signalled only through the process registry. Phase 3's rubric checks it.

## Out of Scope

- App-management slice (AppId value object, app_install, app_info and every other app_* tool) — the user explicitly excluded it this horizon, and no .apk or app-command fixtures exist.
- Adding DEVICE_NOT_BOOTED (or DEVICE_BUSY) to ErrorCode — the user chose idempotent success, and codes are added only by the tool that first emits them.
- Any tool built on the quoting probe (ui_type, open_url, set_permission) and any escaping/whitelisting value object or function — the probe is groundwork only; its design consequences belong to the next horizon.
- Changing automatic Ownership and Cleanup (server exit, client disconnect, boot timeout) — the Ownership refinement applies only to the explicit device_shutdown call; automatic cleanup still never touches foreign emulators.
- Refining 'booted' with a Boot Completion check for non-boot tools — that blocker concerns app tools and stays open for the horizon that builds them.
- Changing device_list, device_boot or device_status behaviour beyond what shutdown needs to keep the registry consistent — they are complete and proven by smoke runs.
- iOS simulator shutdown (xcrun simctl) and anything else iOS — the vision sequences iOS after the Android lifecycle is proven.
- Shutting down physical devices or a 'shut down all' / bulk mode — the tool acts on one explicitly named emulator.
- Screenshots, UI/input tools, logs, screen recording, binary stdout in the Command Runner — later horizons per the brief.
- Config loader, per-device action queue and the `--check` self-diagnostic — deferred by the brief until shutdown and the quoting facts are recorded.
- Server behaviour on SIGKILL (recorded as untested) — not part of shutdown and not requested.
- A general refactor of the Android adapters into a shared module — only the minimum extraction needed to avoid new duplication from the shutdown adapter is allowed, decided during planning.
- Extend FakeCommandRunner with response sequences — YAGNI gate 'already exists': discovery shows respondWithSequence is already there and used by the booter test.
- Extract a shared test-support module for FakeChild / fake timer / fake clock — YAGNI gate 'not needed to deliver this slice': it would rewrite three passing horizon 2 test files; the stopper test re-declares a minimal harness locally and the extraction is left for a dedicated refactor if a fifth copy appears.
- Extract a shared 'list running serials' adb helper or a shared Android adb module — YAGNI gate 'speculative generality': the duplicated logic is two lines, runAdb and parseAdbDevices are already shared; only `commandFailed` is exported, inside the adapter phase.
- Add findBySerial or entry enumeration to EmulatorProcessRegistry — YAGNI gate 'no proven need': the stopper receives {name, serial} and uses findByName; it would only matter if the capture shows the tracked process does not exit AND the AVD name lookup fails mid boot, which is raised as a blocker rather than built in advance.
- Pass an AbortSignal through device_shutdown (cancel on client give up) — YAGNI gate 'no consumer': Shutdown is bounded by a short confirmation timeout and no requirement asks for cancellation.
- Handle the race between device_shutdown and an in-flight device_boot of the same AVD (per-device action queue) — YAGNI gate 'no proven need': a server started boot already fails fast with COMMAND_FAILED when its process exits; the queue is deferred by the brief. Knowingly left open this horizon: a shutdown arriving before the registry has seen the emulator process spawn is treated as hand-started, and a hand-started emulator shut down during an in-flight device_boot leaves that boot to its own timeout.
- Add MCP tool annotations such as destructiveHint to device_shutdown — YAGNI gate 'new convention without a requester': no existing tool uses annotations.
- Add a parser module for emu kill output as a separate phase — YAGNI gate 'no separate consumer': success detection is a few lines inside the adapter and is tested there with the fixtures.
- Quoting probe of `input text`, `am start -d <url>` and `pm grant` command shapes, and any escaping or whitelisting value object — YAGNI gate 'no consumer this horizon': the user limited the probe to fixtures plus a recorded fact; those shapes belong to the horizon that builds ui_type, open_url and set_permission.
- Commit a reusable capture or smoke script (scripts/ directory) — YAGNI gate 'single use': by precedent captures and smoke runs are manual sessions whose artefacts are fixtures and discoveries.md lines.

## Success Criteria

- All of the following are observable. (1) Fixtures captured from the real Medium_Phone_API_36.1 emulator exist under src/infrastructure/android/__fixtures__/ for `adb -s <serial> emu kill`: success and offline/mid-boot, each taken once against a server-started and once against a hand-started emulator, plus unknown serial, each with stdout, stderr and exit code; discoveries.md records the measured seconds until the serial leaves `adb devices -l` and whether the tracked Emulator Process emits 'exit' on its own after emu kill. (2) An MCP client over stdio sees device_shutdown in the tool list; it takes { device: string } (name or adb serial) and returns the Tool Result envelope with { device: DeviceDto }. (3) Behaviour: a running emulator named by the agent is shut down whether or not the server started it, and the tool returns only after the shutdown is confirmed (serial gone from adb and, for a server-started emulator, its tracked Emulator Process exited), with Device State 'shutdown' and the AVD name as id; a running Device whose AVD name could not be read yet is refused with COMMAND_FAILED and a retry hint, and no kill command runs; a known device that is not running returns ok:true with the device in its shut-down state and runs no kill command; an unknown device returns DEVICE_NOT_FOUND; a shutdown that is not confirmed within the timeout returns an existing code (COMMAND_TIMEOUT), never a raw error; an invalid identifier is rejected by DeviceId before any command runs. (4) After shutting down a server-started emulator the EmulatorProcessRegistry holds no entry for it, a following device_boot of the same AVD starts it again, and server-exit cleanup neither fails nor touches anything else. (5) DEVICE_NOT_BOOTED is not added to ErrorCode; no new error code appears unless device_shutdown emits it and a test covers it. (6) Automatic cleanup (server exit, client disconnect, boot timeout) is unchanged and its existing tests still pass: emulators the server did not start are still never touched by it. (7) Automated gates pass with no emulator running: strict TypeScript compile, ESLint including the import-boundary rule, and Vitest unit tests that use the faked Command Runner and the captured fixtures to cover command construction, output parsing, the idempotent not-running path, DEVICE_NOT_FOUND, the timeout path, and registry consistency for both server-started and hand-started emulators. (8) A documented manual smoke run on the real emulator succeeds: list (shutdown) -> boot -> status (booted) -> shutdown -> list (shutdown), plus shutdown of a hand-started emulator and a repeat shutdown of an already shut-down device. (9) The adb shell quoting probe has run on the real emulator: one fixture file records, for a stated character set (at least space, single and double quote, backslash, $, backtick, ;, &, |, <, >, parentheses, *, ?, #, !, %, newline, and one non-ASCII character), the argument array sent and what the device shell actually received, classified per character as survives / mangled / executes; a discoveries.md entry states the resulting fact. The probe adds no tool, value object or escaping code under src/. (10) Project memory is updated: the horizon-1 emu kill / foreign emulators blocker and the three horizon-2 emu kill blockers are marked resolved with a pointer to their evidence; the horizon-1 adb shell characters blocker stays open, with a new line beneath it stating what the probe established and what is still unprobed; decisions.md records the Ownership refinement, the idempotent not-running result, the refusal for a running Device whose AVD name could not be read, the chosen shutdown mechanism, what counts as confirmed shutdown and the chosen confirmation timeout.
- Capture emu kill outputs from real emulator: The `adb-emu-kill.*` fixture set exists in src/infrastructure/android/__fixtures__/ with five cases (success-server-started, success-hand-started, unknown-serial, offline, offline-server-started), each as stdout, stderr and exitcode files captured from the real emulator.
- Add shutdown device use case with stopper port: The ShutdownDevice use case in src/application/shutdown-device.ts, with shutdown-device.test.ts passing under `npm run check`.
- Add Android emulator stopper adapter: The AndroidEmulatorStopper adapter in src/infrastructure/android/android-emulator-stopper.ts, with android-emulator-stopper.test.ts passing under `npm run check`.
- Register device shutdown tool on MCP server: The MCP Inspector lists device_shutdown over stdio and the smoke run list -> boot -> status -> shutdown -> list succeeds on the real emulator in one interactive Inspector session, with server.test.ts passing under `npm run check`.
- Capture adb shell quoting probe fixtures: The single fixture file src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json exists, with `command`, `apiLevel`, `capturedAt` and a `cases` array covering all nineteen character cases, each entry carrying argv, stdout, stderr, exitCode, result and note captured from the real emulator.

## Alignment Preview

Five concerns were raised before the full roadmap was built, and the user chose to apply all five (one redirect round, done as a targeted edit of the phases rather than a re-cut):

1. A still-booting emulator whose name cannot be read would have been reported under its adb address — now refused with `COMMAND_FAILED` and a retry hint, and Phase 1 captures whether the name is readable mid-boot.
2. The probe would have added about 77 small files — now one JSON file.
3. The probe used `echo` and marked its open question resolved — now `printf %s`, and the question stays open with a new line saying what is known.
4. "Any MCP client" was unnamed — now the MCP Inspector, with exact commands and which steps need one long-lived session.
5. The force-stop backup was always built — now only if Phase 1 shows the emulator process does not exit by itself.

## Quality Gate

- Path: full; one critic pass.
- Result: 10 of 11 dimensions passed. Blockers: 0 raised, 0 discarded on evidence, 0 downgraded, 0 confirmed. No verification call was needed.
- Healed (1 major, `success-coverage`): the success definition contradicted the approved plan — it required the adb shell characters question to be marked resolved, omitted the refusal for an unreadable device name, and defined "confirmed" more loosely than the adapter phase. The success definition was rewritten to match. This was a text correction applied directly by the planner rather than through a separate healer call; the healed roadmap was not re-scored.
- Also corrected (taken from the critic's minor notes because they would have caused false failures at grading time): a use-case rubric check that banned the string `emu` (it would have matched "emulator"); a capture rubric check that required every stream to end in a newline; a missing instruction to raise the Inspector's request timeout above the 120 s boot wait; two duplicate out-of-scope entries; the two shutdown-versus-boot races now named as knowingly left open.
- Accepted debt (minor, not changed): Phase 4's "done" statement joins the registered tool with its smoke run and test (read as one deliverable plus its verification); Phase 4 does not list Phase 1 as a direct dependency although it uses the timeout Phase 1 records (order is still correct through Phase 3); no per-phase note for the repo-wide console rule; the "name equals id means the name was not read" convention is not yet stated as a contract a future iOS catalog must honour.
- Note: the critic's reply had one malformed field (a stray empty value on one dimension id); its meaning was unambiguous and it was read as intended rather than re-requested.
- The Inspector's default request timeout was not verified; the plan tells the operator to raise it regardless.
- Verdict: passed after healing.

## Cost

8 subagent calls against a stated budget of 8–10: task analysis, repository discovery, phase decomposition, preview concerns, one phase patch (the five approved fixes), rubrics, next-horizon brief, critic. No stage overran.

## Full analysis

**Domain shape:** business — The objective is about the device-lifecycle rules of the established Device Automation domain (which emulator may be shut down, by whom, and what a shut-down device looks like), and the project has a binding decision to plan as business-shaped with one bounded context.

| Term | Meaning |
|---|---|
| Device | An Android emulator (later an iOS simulator) identified by a stable name (the AVD name) and by its adb serial while running. |
| Device State | The lifecycle state the server reports for a Device: booted, offline (mid-boot) or shutdown. |
| Shutdown | The explicit, agent-requested act of stopping one named running emulator and confirming it is gone, returning the Device in its shutdown state; idempotent when the Device is not running. |
| Command Runner | The only infrastructure mechanism that runs external programs: argument array, no shell, mandatory timeout. |
| Emulator Process | The long-lived emulator child the server started and tracks in the EmulatorProcessRegistry, the single exception to the Command Runner rule. |
| Ownership and Cleanup | The rule that automatic cleanup on server exit, client disconnect or boot timeout stops only emulators the server started, while explicit Shutdown may stop any emulator the agent names. |
| Tool Result envelope | The normalized return shape of every tool: {ok:true,...} or {ok:false,error:{code,message,hint}}. |
| Quoting Probe | A real-emulator capture, stored as fixtures plus a recorded fact, of which characters survive, get mangled or execute when passed through `adb shell`; it builds no tool. |

**Assumptions**

- Ownership refinement (user decision, to be recorded in decisions.md, not a conflict): device_shutdown may stop any running emulator the agent names explicitly, including one the server did not start; the rule 'emulators the server did not start are never touched' applies only to automatic Ownership and Cleanup (server exit, client disconnect, boot timeout).
- Idempotent result (user decision): device_shutdown on a known device that is not running returns success with the device in its shut-down state, mirroring device_boot; DEVICE_NOT_BOOTED is not added this horizon. This overrides the next-horizon brief's suggestion that the tool adds DEVICE_NOT_BOOTED.
- An unknown device returns DEVICE_NOT_FOUND, which horizon 2 already emits (seen in its smoke run), so no new error code is expected; an unconfirmed shutdown reuses COMMAND_TIMEOUT.
- device_shutdown follows the horizon-2 convention: input { device: string } resolved by name or adb serial through the existing find-device path, output { device: DeviceDto }; a missing or non-string argument yields the SDK's plain-text validation error as already decided.
- The shutdown mechanism and the confirmation timeout are chosen from the captured evidence, not in advance. Default expectation: `adb -s <serial> emu kill` through the Command Runner, then poll `adb devices -l` until the serial is gone; for a server-started emulator the registry entry is cleared (falling back to the registry's stop if the capture shows emu kill does not make the tracked process exit).
- A mid-boot (offline) emulator counts as running, so device_shutdown attempts to stop it; how exactly is decided from the offline-device capture.
- Shutdown sits behind a small separate stopper port created by the phase that consumes it, per the 'ports split by capability' decision; the single bounded context (Device Automation), four layers and business domainShape stay as decided.
- The capture phases come first, because the adapter and its tests are built on those fixtures.
- The Medium_Phone_API_36.1 AVD with adb and emulator on PATH is available on this machine for the captures, the probe and the smoke run, and a person or agent session can run a real emulator (as in horizons 1 and 2).
- The quoting probe uses a harmless device-side echo-style command (for example `adb shell echo` / printf of the argument) and needs no installed app; its output is fixtures plus a recorded fact, kept outside production code paths.
- Android only; the work fits within the 7-phase ceiling used so far (about three to four phases for shutdown plus one for the probe).

**Risks**

- Narrowed reading of a binding decision: decisions.md says twice that emulators the server did not start 'are never touched'. The user has explicitly limited that to automatic cleanup. If the refinement is not written into decisions.md, a later horizon or reviewer may read device_shutdown on a foreign emulator as a violation, or wrongly loosen automatic cleanup.
- Brief versus user answer: the next-horizon brief says DEVICE_NOT_BOOTED is 'added by that tool'; the user chose idempotent success. A planner following the brief literally would add an unused error code, breaking the 'code added only by the tool that first emits it' decision.
- `adb emu kill` may behave differently than expected on API 36.1 (no output, non-zero exit on success, slow disappearance, or no effect on an offline/mid-boot emulator), forcing a different mechanism or a fallback that only exists for server-started emulators (registry stop by pid); a foreign offline emulator may then have no reliable shutdown path.
- Registry inconsistency: if the tracked Emulator Process does not emit 'exit' after emu kill, a stale entry could make a later device_boot believe the emulator is still running or make exit cleanup signal a dead or reused pid.
- Race between shutdown and an in-flight device_boot of the same AVD (boot polling while the emulator is being killed) could produce a confusing boot error or a hang until the 120 s boot timeout.
- Stale memory: discoveries.md still says the FakeCommandRunner scripts one fixed response per key, but respondWithSequence already exists; a reader trusting the old line could plan unneeded test-support work, so the adapter phase appends a superseding line.
- A third Android adapter may duplicate adb helper code from the catalog and booter; extracting a shared module mid-horizon widens the change, not extracting leaves known duplication against the DRY goal.
- Emu kill may skip or trigger a snapshot save and lengthen shutdown beyond the chosen confirmation timeout, giving a COMMAND_TIMEOUT for a shutdown that then completes.
- The quoting probe can mislead: results depend on the device shell of this one image (API 36.1), and on how adb joins arguments before the device shell re-parses them; a probe that tests only `echo` may not predict `input text` behaviour. A probe string that 'executes' also runs a real command on the emulator, so payloads must be harmless.
- Real-emulator steps (captures, probe, smoke run) cannot run in automated gates; if the emulator is unavailable or flaky during execution, the fixture-first phases block everything after them.
- The probe may tempt building the escaping/whitelist value object early; doing so would commit the next horizon's design before its tools are scoped.
