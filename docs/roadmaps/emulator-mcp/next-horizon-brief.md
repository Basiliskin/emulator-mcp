# Planning brief for the next horizon (horizon 11)

Written by horizon 10's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

First confirm horizon 10 actually landed ui_press_key as the eleventh Tool with its smoke record and the Captures, probes and verdict lines for input text, am start -d and pm grant|revoke; if it stopped at a replan trigger, finishing it comes before anything new. Horizon 11 should then build the next Tool or Tools of the same group, at most two, picked from the verdict lines in decisions.md and confirmed by the user at the plan preview: set_permission is listed first because both of its arguments can be strict whitelists, while open_url and ui_type wait until the escape-or-reject question is decided from their probe files and a provable success target exists. Each built Tool follows the shipped ui_press_key pattern (value object that validates before any command is built, port created by its consuming phase, use case with Device lookup first, adapter over the unchanged Adb.shell with a parser only where a Capture shows text to interpret, Tool definition in ui-tools.ts or a new group file, and a real-emulator smoke written in full to docs/smoke with only pointer lines in discoveries.md). No new capture phase is needed unless a verdict names missing evidence; a test-apk variant enters only if the user accepts it for a success path system apps cannot prove. Keep 'existing Tools' code is not changed' and the per-adapter literal pattern unless the user lifts them, and leave iOS, the ui_type selector and the other Tool groups (screenshot, UI dump / tap, logs) out, with their unknowns carried as open. 'Boot port and Ownership' is carried forward and scheduled only if the next horizon touches device lifecycle, at the latest before the first iOS Booter adapter; the still-open install, uninstall-refusal and monkey-exit-137 questions stay open with their reasons.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **One place to define a Tool** is delivered by horizon 6 and its entry is removed; **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.


## Unknowns

- Did horizon 10 land as planned (eleven Tools with ui_press_key last, green `npm run check`, docs/smoke/horizon-10-ui-press-key-smoke.md), or was it stopped and replanned at one of its triggers (timeout over 30 s, a needed adb.ts change, a key that does not work)?
- What do the three verdict lines in decisions.md say for ui_type, open_url and set_permission ('supported now' or 'deferred because …'), and which success Captures were replaced by a recorded gap such as 'needs a test-apk variant'?
- For each of `input text`, `am start -d` and `pm grant`, which of the probed characters survive, get mangled or execute, and is there any quoting form that makes a legitimate value (a URL with & ? ; = #, text with spaces and quotes) arrive intact, or is rejection the only safe rule?
- Does `am start -a android.intent.action.VIEW -d` exit 0 while printing an error when nothing handles the URL, and do `pm grant|revoke` failures arrive as Java exception text, so that each Tool needs a parser and possibly a first-emitter ErrorCode?
- Did the mid-boot Captures for input, am start and pm grant|revoke show the exit-20 `cmd: Can't find service: <word>` shape Adb.shell already maps, a different shape, a silent exit 0, or the 'not hit in 5 cold-boot attempts' fallback?
- Is there a target on the emulator that proves each success path in a smoke run (a readable text field for ui_type, a URL handler for open_url, an app declaring a runtime permission for set_permission), given the test app has none of them?
- Did the horizon-10 smoke record any prediction mismatch or 'not observable' key (enter, delete), and does `input keyevent` report exit 0 for presses that had no effect, which the next Tools' descriptions would have to state the same way?
- Do the timing files for input-text, am-start-view, pm-grant and pm-revoke keep each command inside the 30 s Adb default by the slowest-x3-rounded-to-5-s rule, given Adb.shell has no per-call timeout?
- Still open and untouched by this group: what `adb uninstall` prints on a device refusal, the install questions (real-size .apk timing against 35 s, uncaptured rejection shapes, leftovers after COMMAND_TIMEOUT), and whether monkey exit 137 ever occurs on a fully Booted Device.
- Still unknown for the other Tool groups: whether the Command Runner can return binary stdout unmodified for `screencap -p`, where an artifacts directory is configured and confined, and what `uiautomator dump`, `input tap` and `logcat -d` / `-c` print and exit with on API 36.1.

## Research to do first

- Confirm horizon 10 landed before assuming anything: look for src/domain/input/key.ts and key-presser.ts, src/application/press-key.ts, src/infrastructure/android/android-key-presser.ts, src/interface/mcp/ui-tools.ts, the `...uiTools({ pressKey })` entry in main.ts and an eleven-name pinned list in tool-definitions.test.ts; if any is missing, finishing horizon 10 comes first.
- Read the horizon-10 lines in decisions.md, discoveries.md and blockers.md: the four Tool verdict lines, the per-command mid-boot shape lines, the timeout figures, and how the horizon 1/3/7/9 shell-character blocker lines were resolved or narrowed.
- Read the three probe files input-text-quoting-probe.json, am-start-view-quoting-probe.json and pm-grant-quoting-probe.json case by case (including the `%s` cases and the URL-shaped cases) and tabulate survives / mangled / executes per character before choosing any validation rule.
- Read every outcome triple and timing file for the stems input-text, am-start-view, pm-grant and pm-revoke, noting which scenarios are real Captures and which are the recorded fallback, and which failures exit 0 with text.
- Read docs/smoke/horizon-10-ui-press-key-smoke.md in full, including the device-side observation blocks and the 'Not reproducible in the smoke' section, to see which observation commands worked and which findings were recorded.
- Read the shipped ui_press_key slice (key.ts, press-key.ts, android-key-presser.ts, ui-tools.ts and their tests) as the pattern the next Tool copies, and check whether the adapter had to add its own mid-boot or exit-0-failure rule.
- Read docs/emulator_mcp.md sections for ui_type (line 987), open_url (line 1191), set_permission (line 1211) and section 25 (error codes) to see what the spec fixes for input shape, command line and codes such as TEXT_INPUT_FAILED.
- Run git status and git log and check for refs/baselines/horizon-10: horizon work may be uncommitted or untracked, so plan a new baseline ref (refs/baselines/horizon-11) with the temp-index recipe and no stash, reset or clean step.

## Decisions the next horizon cannot avoid

- Which Tool(s) of the group horizon 11 builds (set_permission, open_url, ui_type) and in what order, chosen from the verdict lines and confirmed by the user at the plan preview, under the 7-phase ceiling.
- For each Tool that passes agent text to `adb shell`: whether shell-unsafe characters are rejected by a whitelist value object or escaped by a quoting mechanism, decided from that Tool's probe file and owned by the Tool that needs it.
- Whether a success path that preinstalled apps cannot prove gets a new tools/test-apk variant (text field, VIEW/URL intent filter, declared runtime permission) as a phase of this horizon, is proven against a system app, or keeps that Tool deferred.
- Whether a failure a Capture shows as distinct (no URL handler, permission not declared or not changeable, text not delivered) gets a new ErrorCode under the first-emitter rule or maps to the existing INVALID_ARGUMENT / COMMAND_FAILED.
- Where a mid-boot shape or an exit-0 failure that Adb.shell does not recognise is handled: inside the new adapter as before, or in shared adb.ts, which would lift the binding 'no existing Tool's code changes' rule and needs user acceptance.
- The input and result shape of each new Tool where the spec and project conventions differ: `device` instead of `device_id`, ui_type without the optional selector, one set_permission Tool with a grant/revoke argument or two operations, and the success DTO.
- Whether any previously deferred ride-along is accepted now (per-call timeout on Adb.shell, stdout in Adb.commandFailed, shared not-ready hint helper, a committed capture or smoke script); each changes shared code or policy and needs user acceptance.

## Artifacts to inspect

- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/state.md
- docs/smoke/horizon-10-ui-press-key-smoke.md (written by horizon 10; check it exists)
- docs/emulator_mcp.md (ui_type line 987, open_url line 1191, set_permission line 1211, section 25)
- docs/architecture-backlog.md
- GLOSSARY.md
- src/infrastructure/android/__fixtures__/input-text-quoting-probe.json, am-start-view-quoting-probe.json, pm-grant-quoting-probe.json (planned by horizon 10; check they exist)
- src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json
- src/infrastructure/android/__fixtures__/ outcome triples and timing files for input-text.*, am-start-view.*, pm-grant.*, pm-revoke.*, input-keyevent.*
- src/infrastructure/android/adb.ts
- src/infrastructure/android/android-key-presser.ts and android-key-presser.test.ts (planned by horizon 10; check they exist)
- src/infrastructure/android/android-app-launcher.ts (adapter-local rule for monkey exit 137, the precedent for a non-Adb mid-boot rule)
- src/domain/input/key.ts and key-presser.ts (planned by horizon 10; check they exist)
- src/domain/app/app-id.ts and src/domain/shared/errors.ts
- src/application/press-key.ts and src/application/device-lookup.ts
- src/interface/mcp/ui-tools.ts and src/interface/mcp/tool-definitions.test.ts
- src/interface/main.ts
- tools/test-apk/AndroidManifest.xml, tools/test-apk/build.sh and tools/test-apk/src/MainActivity.java
