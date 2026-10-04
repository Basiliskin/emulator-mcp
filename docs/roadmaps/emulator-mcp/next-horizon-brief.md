# Planning brief for the next horizon (horizon 20)

Written by horizon 19's planning run (by the orchestrator; no phases were cut for size). A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 19 builds `ui_tap_element` (tap one UI Element by exact text and/or id; refuses on no match, several matches or an untappable match). By the build order agreed with the user on 2026-10-03 the next item is `open_url`, then `screen_wait_for_change`, `screen_info`, `device_demo_mode`. Check first that horizon 19 actually completed and what its smoke record (docs/smoke/horizon-19-ui-tap-element-smoke.md) showed. `open_url` is not a repeat of an earlier horizon: no quoting form of `am start -d` is probed and no test app can prove a URL arrived, so it needs an ordinary planning run with a capture/probe phase, not `plan --like`.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.
## Unknowns

- Did the user accept the four choices horizon 19's plan fixed without asking: the name ui_tap_element, the code ELEMENT_NOT_UNIQUE with the first 5 matches as message text, ELEMENT_NOT_FOUND for an untappable match, the centre rounded down?
- How often did exact matching refuse on real screens during the horizon 19 smoke, and did the agent need fields ui_dump does not return (content-desc, clickable)?
- Does any quoting form of `am start -a android.intent.action.VIEW -d <url>` deliver & ? ; = # % and spaces intact, or is rejection the only option?
- What target proves open_url success? No tools/test-apk variant has a VIEW/URL intent filter and the build has no resource pipeline.
- Do the root node bounds equal the Screen Size under rotation, a `wm size` override or cutouts? Does the MCP client rescale the Inline Image? Both still unobserved.
- Older questions still open, untouched: ui_type clipboard paste; adb uninstall refusal text; real .apk install timing; monkey exit 137; logcat output; configurable artifacts_dir; partial .png after a failed write.

## Decisions the next horizon cannot avoid

- For open_url: which URL characters are allowed or rejected, and whether a new test-app variant with a URL intent filter is built to prove delivery.
- Whether an eslint rule should forbid image-library, XML-library and node:zlib imports outside src/infrastructure (still a grep check).

## Research to do first

- Read state.md, decisions.md, blockers.md under docs/roadmaps/emulator-mcp/, the horizon-19 smoke record, and am-start-view-quoting-probe.json.
- Read the spec text for open_url in docs/emulator_mcp.md; confirm `git for-each-ref refs/baselines` shows horizon-19 and no horizon-20.
- The test-apk usage text and README still say four variants; there are five.
