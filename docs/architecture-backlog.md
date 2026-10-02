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
