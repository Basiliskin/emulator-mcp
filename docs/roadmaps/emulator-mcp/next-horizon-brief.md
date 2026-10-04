# Planning brief for the next horizon (horizon 18)

Written by horizon 17's planning run (by the orchestrator; no phases were cut for size). A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 17 builds `ui_tap` and `ui_swipe` by coordinates. By the build order agreed with the user on 2026-10-03 the next items are `ui_dump` as trimmed JSON (bounds, text, type, id), then `ui_tap` by selector, then `open_url`. Check first that horizon 17 actually completed, what its coordinate probe showed, and whether the mid-boot Captures were recorded or left unproven. `ui_dump` can start from the uiautomator read-back already used by hand in the horizon 12 and 17 smokes.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- Does the MCP client itself rescale the Inline Image, so the image size the agent passes to ui_tap is not the size the server sent? Horizon 17's smoke is script-driven and does not answer it.
- Is the Screen Size read from the screenshot always the input coordinate space of `input tap` under rotation, a `wm size` override or cutouts? Horizon 17 proves only the default portrait emulator.
- What does `uiautomator dump` print and exit with on API 36.1 for success, mid-boot and Device not running, and how long does it take against the 30 s timeout? Only smoke-level notes exist.
- Older questions still open, untouched: open_url quoting and a URL-handling test target; ui_type clipboard paste; adb uninstall refusal text; real .apk install timing; monkey exit 137; logcat output; configurable artifacts_dir; partial .png after a failed write.

## Decisions the next horizon cannot avoid

- The trimmed JSON shape of `ui_dump` and whether XML parsing needs a library.
- Whether an eslint rule should forbid image-library and node:zlib imports outside src/infrastructure (still a grep check).

## Research to do first

- Read state.md, decisions.md, blockers.md under docs/roadmaps/emulator-mcp/, the horizon-17 smoke record and input-tap-swipe-coordinate-probe.json.
- Read the spec section for ui_dump in docs/emulator_mcp.md; confirm `git for-each-ref refs/baselines` shows horizon-17 and no horizon-18.
