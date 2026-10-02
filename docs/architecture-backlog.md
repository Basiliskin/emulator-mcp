# Architecture backlog

Refactorings agreed with the user in an architecture review but not yet scheduled into a horizon. Each entry is settled: a planning run schedules it, it does not reopen it. Remove an entry once a horizon has delivered it. Terms are defined in GLOSSARY.md.

## Boot port and Ownership (agreed 2026-10-02)

To be scheduled as the opening of the horizon that next touches device lifecycle, and at the latest before the first iOS Booter adapter is written. Launch and Terminate do not depend on it. Terms Ownership and Emulator Process are defined in GLOSSARY.md.

- The Booter and Stopper stay separate adapters; they are not merged into one lifecycle adapter — because their two wait flows share only a deadline, and a merged adapter would be one unfocused module.
- Booting becomes one call on the port: boot this Device, honouring cancellation, and report the Address it is Booted at. The port receives the Device; the adapter reads from it whether there is an Address (wait only) or not (start, then wait). Boot Device becomes lookup, boot, and the Device's booted-at-Address transition, and no longer inspects Device State.
- "A Running or already-started Device is waited for, never started twice" (horizon 2 decision) is kept exactly and lives entirely behind that call, including the window where the emulator is tracked but adb does not list it yet. One explicit Booter test covers that window.
- The Ownership rule moves into the Emulator Process registry: given a Device it returns the process this server owns for it, or nothing. The `tracked?.serial === device.serial` compare leaves both adapters. A Device with no Name is never owned.
- Clock: only the duplicate `realTimer` (emulator-process-registry.ts and exit-cleanup.ts) is removed. No unified clock; `Timer`, `sleep`/`now` and the Command Runner's own timeout stay as they are until something needs otherwise.
- Tests are replaced, not layered: start-then-wait versus wait-only sequencing moves from Boot Device's tests to the Booter adapter's; Boot Device keeps "returned Booted at the reported Address", "cancellation signal reaches the port" and "failure returns the Tool Result envelope"; Ownership is tested at the registry and the Booter and Stopper tests drop their copies.

See docs/adr/0001-booter-and-stopper-stay-separate.md for why the two adapters are not merged.

## One place to define a Tool (agreed 2026-10-02)

To be scheduled as the opening of the next horizon after horizon 5 that adds Tools. Launch and Terminate are written in today's shape in horizon 5 and converted here together with the other five. Terms Tool and Tool Result are defined in GLOSSARY.md.

- The Tool Result envelope is applied once: use cases return plain data and let errors propagate, and one function in the application layer turns a use case run into a Tool Result. It is the only place errors become envelopes — the horizon 1 decision (envelope and error mapping live in the application layer) stands.
- A Tool is one definition holding its name, description, input shape and the use case it runs. The server registers whatever definitions it is given; `ServerDeps` and its per-Tool fields go away.
- Definitions live in the interface layer under src/interface/mcp, grouped by subject: one module for Device Tools, one for App Tools. Not beside the use cases (keeps the schema library and MCP wording out of the application layer) and not one file per Tool (descriptions cross-reference each other).
- The server applies the envelope uniformly to every definition it registers; a definition only says "input in, data out" and cannot skip or customise the mapping. The SDK's plain-text validation error for a missing or non-string argument stays the one non-envelope case (horizon 2 decision).
- Every definition's behaviour receives the input and the cancellation signal; use cases that do not need the signal ignore it. device_boot loses its special two-argument shape.
- List Devices and Get Device Status stay as use cases even though they are small — because definitions calling domain ports directly would give "which layer decides what a Tool does" two answers.
- Tests are replaced, not layered: use-case tests assert returned data and raised errors, not envelopes; envelope tests exist once, on the application-layer function (a domain error keeps its code and hint; an unexpected error becomes COMMAND_FAILED with no stack trace); server tests run against small fake definitions with no casts, covering success, failure and cancellation pass-through once; one further test lists the real definitions and checks names, required arguments and the key description phrases that exist today.
- This supersedes one line of the Device identity and Boot port agreements: the per-use-case test "a failure comes back as the Tool Result envelope" is deleted when this lands.
