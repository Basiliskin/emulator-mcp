# Planning brief for the next horizon (horizon 10)

Written by horizon 9's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

First confirm horizon 9 actually landed app_uninstall as the tenth Tool with its smoke record in docs/smoke/horizon-09-app-uninstall-smoke.md; if it did not, finishing it comes before anything new. With the Android app-management group complete, horizon 10 opens a new Tool group, and which one is the user's choice at the plan preview, not this brief's. Whatever is chosen, the horizon should be small and open with a capture phase, because no evidence exists for any remaining group: the shell-quoting probes for `input text` / `am start -d` / `pm grant` (text/key/URL/permission), a binary-stdout check plus an artifacts-directory decision (screenshot), uiautomator dump and input tap captures (ui_dump / ui_tap), or logcat captures (logs). A reasonable size is the capture phase plus at most the first one or two Tools of the group that the captures fully support, following the established use case -> Adb command -> parser -> adapter -> Tool definition order with a recorded real-emulator smoke written in full to a docs/smoke file and only short pointer lines in discoveries.md; the rest of the group, iOS, and changes to existing Tools stay out unless accepted as ride-alongs. Keep the per-adapter literal pattern and 'existing Tools' code is not changed' unless the user lifts it, and treat the uninstall adapter's own COMMAND_FAILED message with stdout as a recorded exception, not a new convention. 'Boot port and Ownership' (docs/architecture-backlog.md) is settled and carried forward: copy the 'Agreed work not yet delivered' section verbatim into the following brief, and schedule it as the horizon's opening only if the chosen group touches device lifecycle, at the latest before the first iOS Booter adapter. The open install, uninstall-refusal and monkey-137 questions stay open with their reasons.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **One place to define a Tool** is delivered by horizon 6 and its entry is removed; **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.


## Unknowns

- Did horizon 9 execute and verify as planned, leaving ten Tools (last: app_uninstall), a green `npm run check` and the S0–S15 smoke record, or was any of it replanned or left unfinished?
- Did every observed smoke result match its prediction, and if not, which mismatch was recorded as a finding and does it change a mapping the next group would copy?
- Which characters survive, get mangled or execute through `adb shell`, and how do `input text` (with its own `%s` handling), `am start -a android.intent.action.VIEW -d <url>` and `pm grant|revoke` treat an argument and report failure? Only the one-argument re-parse was probed (horizon 3).
- Can the Command Runner return binary stdout unmodified (`adb exec-out screencap -p`), or does it decode to text and corrupt the PNG?
- Where is the artifacts directory configured and validated when every setting is a literal in main.ts, and which value object confines written paths?
- What do `uiautomator dump`, `input tap`, `input keyevent` and `logcat -d` / `logcat -c` print and exit with on API 36.1 for success, mid-boot and Device not running? No capture exists for any of them.
- Do those commands show the shell mid-boot shape (exit 20, empty stdout, one `cmd: Can't find service: <name>` stderr line) that Adb.shell already maps, or a different service name or shape needing its own rule?
- Can the test app (one activity, not debuggable) serve as a target for text input, tap, ui_dump and open_url, or does the chosen group need a new test-apk variant with a text field, a URL intent filter or a runtime permission?
- What does `adb uninstall` print when the device refuses (system or protected package)? Uncaptured; `Failure [DELETE_FAILED_INTERNAL_ERROR]` is generic, so a refusal may be reported as APP_NOT_INSTALLED (the hint wording admits this).
- Still open from the install group: real-size .apk timing against the 35 s timeout, uncaptured rejection shapes (downgrade, no storage, ABI, directory or unreadable *.apk), and what is left behind when an install hits COMMAND_TIMEOUT.
- Is monkey exit 137 ever seen on a fully Booted Device for a reason other than still booting? Still one capture.
- Does the default 30 s Adb timeout and the 60 s MCP client timeout fit the next group's slowest command (uiautomator dump, a full logcat read, a screenshot), by the slowest-x3-rounded-to-5-s rule?

## Research to do first

- Confirm horizon 9 landed before assuming anything: look for src/domain/app/app-uninstaller.ts, src/application/uninstall-app.ts, src/infrastructure/android/adb-uninstall-parser.ts, android-app-uninstaller.ts, an `uninstall` method in adb.ts, an app_uninstall entry in app-tools.ts and a ten-name pinned list in tool-definitions.test.ts. If any is missing, finishing horizon 9 comes first.
- Read docs/smoke/horizon-09-app-uninstall-smoke.md in full (the smoke evidence lives there; discoveries.md holds only short pointer lines because memory compaction truncates lines over 240 characters) and note any prediction mismatch.
- Run git status and git log: horizon 8 and horizon 9 work may still be uncommitted or untracked (fixtures, roadmap files, docs/roadmaps/.tmp/), so do not plan any stash/reset/clean step and scope 'unchanged file' evidence to the files the horizon edits, not `git diff HEAD`.
- Read the horizon 9 lines in decisions.md and blockers.md: the Adb not-running rule now covering shell, install and uninstall; the exit-20 check duplicated inline in uninstall(); the APP_NOT_INSTALLED hint wording; the recorded exception that the uninstall adapter builds its own COMMAND_FAILED message including stdout; which horizon 8 blockers were resolved in place.
- Read src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json and the horizon 3 discoveries lines about it, to see exactly what was probed and what `input text`, `am start -d` and `pm grant` probes are still missing.
- Read the Command Runner implementation and its fake (src/infrastructure/command/command-runner.ts, fake-command-runner.ts) to establish how stdout is collected and decoded and whether CommandOutput can carry bytes; this decides whether screen_screenshot needs a runner change before any adapter.
- Read docs/emulator_mcp.md for the sections covering the candidate groups (ui_type, ui_press_key, open_url, set_permission, screen_screenshot, ui_dump, ui_tap, log_read, log_clear) plus section 25 (error codes) and section 29 (Android login smoke flow), to see what the spec fixes beyond the command line.
- Read src/infrastructure/android/adb.ts as shipped: public surface (listEmulators, shell, install, uninstall, console, commandFailed), which methods apply throwIfNotRunning and the exit-20 rule, and whether a new group's commands all go through shell() unchanged or need a new method (e.g. exec-out).
- Read tools/test-apk/build.sh and tools/test-apk/src/MainActivity.java to see what the test app offers as an input, tap, URL or permission target and whether build.sh supports variants.
- Confirm docs/architecture-backlog.md still holds 'Boot port and Ownership' and that the 'Agreed work not yet delivered' section is carried verbatim into the brief; check GLOSSARY.md for terms the chosen group will need (none exist yet for text input, key, URL, permission, screenshot, UI tree, selector, log).

## Decisions the next horizon cannot avoid

- Which Tool group horizon 10 opens (user's choice). Text/key input + open_url + set_permission needs the `input text` / `am start -d` / `pm grant` shell-quoting probes and an escaping/whitelisting rule first; screen_screenshot needs a binary-stdout check of the Command Runner and an artifacts directory with its path-confining value object first; ui_dump / ui_tap needs uiautomator dump and input tap captures, an XML parser adapter and UI tree / selector domain types first; logs needs logcat captures and a size/timeout rule first.
- Whether the horizon is capture-only for the chosen group, or capture plus the first Tool(s) built on it, under the binding rule that a mechanism depending on real-device behaviour is built only after a capture phase and the 7-phase ceiling.
- If the group passes agent text to `adb shell`: whether unsafe characters are escaped or rejected by a whitelist value object, decided from the probe results rather than assumed.
- If the group is screenshots: where the artifacts directory setting lives (main.ts literal, environment, argument) and whether binary output is a Command Runner change or a separate runner method, given existing Tools' code paths have so far been kept unchanged.
- Whether the first Tool of the new group may add new ErrorCodes or value objects (e.g. ELEMENT_NOT_FOUND, a key or URL or permission value object), each under the first-emitter rule and backed by a capture.
- Whether the test app gains a new variant (text field, URL intent filter, runtime permission) as a phase of this horizon, or the group is proven against a preinstalled system app.
- Whether the chosen group touches device lifecycle; if it does, 'Boot port and Ownership' opens the horizon as already agreed, otherwise it is carried forward again unchanged.
- Whether ride-alongs deferred in horizon 9 are accepted now that a new group starts: shared not-installed message / not-ready hint helper, extracting Adb's exit-20 check, stdout in Adb.commandFailed for all Tools, a device-refusal uninstall capture, a committed smoke script; each changes existing Tools' code or policy and needs user acceptance.

## Artifacts to inspect

- docs/roadmaps/emulator-mcp/next-horizon-brief.md
- docs/roadmaps/emulator-mcp/vision.md
- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/smoke/horizon-09-app-uninstall-smoke.md (written by horizon 9; check it exists)
- docs/architecture-backlog.md
- docs/adr/0001-booter-and-stopper-stay-separate.md
- docs/emulator_mcp.md (sections for the candidate Tool groups, 25 and 29)
- GLOSSARY.md
- tools/test-apk/build.sh
- tools/test-apk/src/MainActivity.java
- src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json
- src/infrastructure/android/__fixtures__/ (pm-path.mid-boot.*, adb-install.mid-boot.*, adb-uninstall.* as reference shapes)
- src/infrastructure/android/adb.ts and adb.test.ts
- src/infrastructure/command/command-runner.ts and fake-command-runner.ts
- src/infrastructure/android/android-app-uninstaller.ts and adb-uninstall-parser.ts with their tests (planned by horizon 9; check they exist)
- src/infrastructure/android/pm-clear-parser.ts and android-app-data-clearer.ts with their tests
- src/domain/shared/errors.ts
- src/domain/app/app-id.ts
- src/application/device-lookup.ts
- src/interface/mcp/app-tools.ts
- src/interface/mcp/tool-definitions.test.ts
- src/interface/main.ts
