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

## Clipboard paste for ui_type (deferred idea, 2026-10-03)

Not a settled refactoring and not scheduled: the user asked to record it for a later horizon. Horizon 12 ships `ui_type` as a whitelist (single-quoted `input text`, 89 ASCII characters, max 40, see decisions.md and input-text-quoted-probe.json). Clipboard paste could lift its limits: `'`, `[ ] { } ^`, newlines, non-ASCII text, and the 40-character cap (typing is silently cut after about 10 s).

- Checked on API 36.1: `adb shell cmd clipboard` prints "No shell command implementation", so nothing built in sets the clipboard from the shell.
- Checked 2026-10-03 on API 36.1 with the `--with-text-field` variant focused: text copied on the host (`pbcopy`, emulator clipboard sharing on) followed by `adb shell input keyevent 279` landed in the field and read back byte for byte as `Zürich [pasted] {x} ^ naïve`, so the paste step itself needs no quoting and delivers characters the whitelist rejects. Not tested: how the text reaches the device clipboard from code, length, newlines, emoji, a field outside the test app.
- It needs a helper on the device (a small app or a helper keyboard) that sets the clipboard, then `input keyevent KEYCODE_PASTE` into the focused field. That changes the test app's role and adds an install step, so it is a user decision and its own horizon.
- The text still reaches the helper through `am broadcast` or an intent extra, which passes the device shell again; base64 (ASCII-only alphabet) would sidestep that, the helper decoding it.
- Probe first, as horizon 12 did: Android 10+ blocks clipboard access for apps not in the foreground, a paste can be ignored by the field, and success is still "accepted, not verified". Judge by the text read back with the `--with-text-field` variant and its uiautomator read-back.
- Keep `adb.ts` and the Command Runner unchanged unless the probe shows they must change, which is a stop-and-replan.
