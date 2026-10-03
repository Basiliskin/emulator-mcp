# Planning brief for the next horizon (horizon 13)

Written by horizon 12's execution. A scope hint and a list of open questions — not a phase list.

## Recommended scope

ui_type is delivered (thirteenth Tool, text-tools.ts, smoke at docs/smoke/horizon-12-ui-type-smoke.md; the horizon closes after VERIFY). Pick at most two Tools, confirmed at the plan preview: open_url (needs its own quoting probe and a URL target), a ui_dump Tool (the uiautomator dump read-back is already proven), or the first Tool of another group (screenshot, tap, logs).

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- open_url: does any quoting form of `am start -a android.intent.action.VIEW -d <url>` deliver & ? ; = # % and spaces intact, or is rejection the only safe rule? ui_type's single-quote result does not transfer to `am` without a probe.
- What target proves open_url success? No tools/test-apk variant has a VIEW/URL intent filter and the build has no resource pipeline; can a variant show or log the received URL for the uiautomator read-back?
- Reading from the device with `adb exec-out` (the uiautomator fetch) and binary stdout (`screencap -p`) are not in Adb or the Command Runner; an artifacts directory policy is also unset.
- Can clipboard paste lift ui_type's limits (' [ ] { } ^, newline, non-ASCII, 40 chars)? Deferred by the user — see docs/architecture-backlog.md.
- Still open, untouched: what `adb uninstall` prints on a device refusal; real-size .apk install timing and rejection shapes; monkey exit 137 on a Booted Device; what `input tap` and `logcat` print.
- Deferred ride-alongs needing user acceptance: shared APP_NOT_INSTALLED / first-message-line helper, stack-trace trimming in Adb.commandFailed, a per-call Adb.shell timeout, `adb install -g`, a committed capture/smoke script, the set_permission verification read.

## Research to do first

- Confirm horizon 12 closed: state.md `completed` line, `git for-each-ref refs/baselines`, `git status` (roadmap memory files may be uncommitted); plan refs/baselines/horizon-13 with the temp-index recipe scoped to `src tools`, with no stash, reset or clean.
- Read the horizon-12 lines in decisions.md, the smoke record's Findings, and text-field-readback-control.json (the first real uiautomator evidence).
- Before open_url, re-read am-start-view-quoting-probe.json and the am-start-view.* triples and docs/emulator_mcp.md's open_url section (~line 1191) and section 25.
- Check whether the candidate scope touches device lifecycle or iOS, which makes 'Boot port and Ownership' due.

## Artifacts to inspect

- docs/roadmaps/emulator-mcp/state.md, decisions.md, discoveries.md, blockers.md
- docs/architecture-backlog.md and docs/adr/0001-booter-and-stopper-stay-separate.md
- docs/smoke/horizon-12-ui-type-smoke.md and horizon-11-set-permission-smoke.md (structure precedent)
- src/infrastructure/android/__fixtures__/ (text-field-readback-control.json, input-text-quoted-probe.json, am-start-view-quoting-probe.json), tools/test-apk/
- src/interface/main.ts, src/interface/mcp/text-tools.ts, src/infrastructure/android/adb.ts, docs/emulator_mcp.md and GLOSSARY.md
