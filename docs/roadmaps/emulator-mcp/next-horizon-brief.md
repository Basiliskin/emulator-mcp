# Planning brief for the next horizon (horizon 12)

Written by horizon 11's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

First confirm horizon 11 actually landed set_permission as the twelfth Tool with its test-app variant, new Captures, smoke record and superseding verdict line; if it stopped at a replan trigger or a phase is unverified, finishing it comes before anything new. Horizon 12 should then stay small — one Tool-sized piece of work, at most two — chosen by the user at the plan preview from what the recorded evidence supports. The set_permission verification read is a candidate only if horizon 11's dumpsys Captures show a clear, reliable granted= line for both the declared and the undeclared case; set_permission shipped as 'accepted, not verified' by user decision and its adapter is capped at four outcomes with other device refusals as generic COMMAND_FAILED, so changing either is a user decision, not a default. ui_type and open_url remain deferred until their two open questions are answered (reject-or-quote for shell-unsafe text, and a provable target app); if the user picks one, the horizon should open with the probe / target work rather than the Tool, and must not assume a quoting form exists. Any other Tool group (screenshot, UI dump / tap, logs) needs its own Capture phase first because the binary-stdout and artifacts-directory questions are unanswered. Keep the shipped slice pattern (whitelist value object validated before any command is built, port created by its consuming phase, Device lookup first, adapter over the unchanged Adb.shell with a fixture-traceable parser, new Tool group file appended last, real-emulator smoke written in full to docs/smoke with pointer lines only in discoveries.md) and the 'existing Tools' code is not changed' rule unless the user lifts it. Agreed work not yet delivered is carried forward again: 'Boot port and Ownership' from docs/architecture-backlog.md is scheduled, not reopened, at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter (until then Boot Device passes the Address in the Booter's name argument when the Name is unknown; docs/adr/0001 records why Booter and Stopper stay separate) — keep this note in the following brief until the entry is delivered and removed from the backlog. iOS and the still-open install, uninstall-refusal and monkey-exit-137 questions stay out of scope and open with their reasons.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- Did horizon 11 land as planned (twelve Tools with set_permission last, green npm run check, docs/smoke/horizon-11-set-permission-smoke.md), or did it stop at a replan trigger or leave phases unverified?
- What do the dumpsys-package-permission.* Captures show: an exact, stable granted= line for the declared variant app, and no line (or which line) for an undeclared permission, so that a verification read would be reliable?
- Which of the four adapter outcomes did each new pm Capture (already-granted, not-granted, not-changeable, revoke of unknown / undeclared permission) land in, and did any reach the agent as an unhelpful COMMAND_FAILED?
- Did pm revoke kill the running variant app on API 36.1, and did the horizon-11 smoke record any prediction mismatch or a 'not observable' granted state for grant, revoke or the undeclared-permission case?
- For ui_type and open_url: is rejecting shell-unsafe text the only safe rule, or does some quoting form deliver spaces, %s, non-ASCII and & ? ; = # intact? No quoting form has been probed for either command.
- What target on the emulator proves ui_type and open_url success (a readable text field, a VIEW/URL intent filter)? No tools/test-apk variant has either, and the permission variant was kept free of them on purpose.
- Still open: what adb uninstall prints on a device refusal; install timing of a real-size .apk against 35 s, uncaptured rejection shapes and leftovers after COMMAND_TIMEOUT; whether monkey exit 137 occurs on a Booted Device.
- Still open for other Tool groups: can the Command Runner return binary stdout unmodified for screencap -p, where is an artifacts directory configured and confined, and what do uiautomator dump, input tap and logcat print?

## Research to do first

- Confirm horizon 11 landed before assuming anything: look for src/domain/permission/{permission-name,permission-action,permission-setter}.ts, src/application/set-permission.ts, src/infrastructure/android/{pm-permission-parser,android-permission-setter}.ts, src/interface/mcp/permission-tools.ts, the `...permissionTools({ setPermission })` entry in main.ts, a twelve-name pinned list in tool-definitions.test.ts, the `--with-permission` arm in tools/test-apk/build.sh and refs/baselines/horizon-11. If any is missing or a phase is still awaiting verification, finishing horizon 11 comes first.
- Read the horizon-11 lines in decisions.md, discoveries.md and blockers.md: the superseding 'set_permission: supported now' verdict, the line recording whether command output alone separates a real grant from the silent undeclared no-op, the recorded dumpsys granted= facts with their fixture names, and how blockers.md lines about the set_permission verdict and smoke target were resolved or carried.
- Read the new Captures file by file: pm-grant.{variant-success,already-granted,not-changeable}.*, pm-revoke.{variant-success,not-granted,unknown-permission,not-declared,not-changeable}.* and dumpsys-package-permission.{initial,after-grant,after-revoke,not-declared-after-grant}.stdout.txt. Note exit codes, whether the revoke exception header differs from grant's, and whether the granted= line is present, absent or ambiguous in each reading.
- Read docs/smoke/horizon-11-set-permission-smoke.md in full, including the Before/After dumpsys blocks, Findings and 'Not reproducible in the smoke', to see whether the 'accepted, not verified' wording caused a recorded problem (e.g. ok:true on the undeclared permission) and which observation commands worked.
- Before considering ui_type or open_url, re-read input-text-quoting-probe.json and am-start-view-quoting-probe.json case by case and tabulate survives / mangled / executes per character; check whether any case used a quoting form (it is recorded that none was probed), and read the input-text.* and am-start-view.* outcome triples and timing files, noting failures that exit 0 with text.
- Read docs/architecture-backlog.md and docs/adr/0001-booter-and-stopper-stay-separate.md for the agreed 'Boot port and Ownership' refactoring (Boot Device currently passes the Address in the Booter's name argument when the Name is unknown), and check whether the candidate scope for horizon 12 touches device lifecycle, which is what makes it due.
- Count how many adapters now carry their own copy of the APP_NOT_INSTALLED message/hint literals and their own trimmed COMMAND_FAILED builder (uninstaller, data clearer, permission setter), and read Adb.commandFailed in adb.ts, so the ride-along decision about shared helpers is made from the real duplication rather than from memory.
- Run git status and git log and check refs/baselines/horizon-11 exists; horizon work and roadmap-memory files may be uncommitted or untracked, so plan refs/baselines/horizon-12 with the temp-index recipe and no stash, reset or clean. For any other Tool group under consideration, read its section and section 25 (error codes) in docs/emulator_mcp.md first.

## Decisions the next horizon cannot avoid

- Which Tool(s) horizon 12 builds, at most two and confirmed by the user at the plan preview: the set_permission verification read, ui_type, open_url, or the first Tool of another group (screenshot, UI dump / tap, logs), under the phase ceiling.
- Whether set_permission gains a verification read (dumpsys granted= line) now that horizon 11's Captures exist, stays 'accepted, not verified', or waits longer. Adding it edits a shipped Tool's adapter, description, result meaning and possibly its error set, so it lifts the 'existing Tools' code is not changed' rule for that Tool and needs user acceptance.
- For ui_type and open_url: whether shell-unsafe text is rejected by a strict whitelist value object (as Permission Name does) or delivered through a quoting mechanism. Choosing quoting requires a new probe Capture phase first; choosing rejection requires stating which legitimate texts and URLs become unusable.
- Whether ui_type / open_url get a provable success target as a new tools/test-apk variant (text field, VIEW/URL intent filter), are proven against a system app, or stay deferred.
- Whether the adapter's four-outcome cap and the zero-new-ErrorCode default hold, or a failure the new Captures show as distinct (not changeable, not declared once a read exists, no URL handler, text not delivered) gets its own outcome or a first-emitter ErrorCode.
- Whether any deferred shared-code ride-along is accepted now: a shared APP_NOT_INSTALLED helper, stack-trace trimming or stdout in Adb.commandFailed, a per-call Adb.shell timeout, `adb install -g` in app_install, a committed capture / smoke script. Each changes existing Tools' code or policy and needs user acceptance.

## Artifacts to inspect

- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/state.md
- docs/architecture-backlog.md
- docs/adr/0001-booter-and-stopper-stay-separate.md
- docs/smoke/horizon-11-set-permission-smoke.md (written by horizon 11; check it exists)
- docs/smoke/horizon-10-ui-press-key-smoke.md
- docs/emulator_mcp.md (ui_type line 987, open_url line 1191, set_permission lines 1209-1246, section 25)
- GLOSSARY.md
- src/infrastructure/android/__fixtures__/pm-grant.*, pm-revoke.* and dumpsys-package-permission.* (new scenarios planned by horizon 11; check they exist)
- src/infrastructure/android/__fixtures__/pm-grant-quoting-probe.json, input-text-quoting-probe.json, am-start-view-quoting-probe.json
- src/infrastructure/android/__fixtures__/ outcome triples and timing files for input-text.* and am-start-view.*
- src/infrastructure/android/pm-permission-parser.ts and android-permission-setter.ts with their tests (planned by horizon 11; check they exist)
- src/infrastructure/android/adb.ts
- src/infrastructure/android/android-app-data-clearer.ts and android-app-uninstaller.ts (adapter-local message precedents)
- src/domain/permission/permission-name.ts, permission-action.ts, permission-setter.ts (planned by horizon 11; check they exist)
- src/domain/app/app-id.ts and src/domain/shared/errors.ts
- src/application/set-permission.ts (planned by horizon 11; check it exists) and src/application/device-lookup.ts
- src/interface/mcp/permission-tools.ts (planned by horizon 11; check it exists), ui-tools.ts and tool-definitions.test.ts
- src/interface/main.ts
- tools/test-apk/build.sh, AndroidManifest.xml, README.md and src/MainActivity.java
