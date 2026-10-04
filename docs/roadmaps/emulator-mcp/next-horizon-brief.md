# Planning brief for the next horizon (horizon 17)

Written by horizon 16's planning run (by the orchestrator; no phases were cut for size). A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 16 adds `max_width` to `screen_screenshot` and reports `shownSize` and `screenSize`. By the build order agreed with the user on 2026-10-03, horizon 17 should be `ui_tap` by coordinates, given in the coordinate space of the image shown, with the server mapping back to the device screen; keep the one-Tool-per-horizon rule and start with Captures of `input tap`. Check first that horizon 16 actually completed and which Shrink method was chosen; `shownSizeFor` in src/domain/screen/max-width.ts is the rule to reuse for mapping.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- Does the MCP client itself rescale the Inline Image, so that the Shown Size the server reports is not the size the model sees? Unobserved since horizon 15; it decides how ui_tap maps coordinates.
- What do `input tap` and `input swipe` print and exit with on API 36.1 for success, mid-boot and Device not running? No Capture exists.
- Is the Screen Size read from the screenshot always the input coordinate space of `input tap` (rotation, `wm size` override, cutouts)?
- Older questions still open, untouched: open_url quoting; ui_type clipboard paste; adb uninstall refusal text; real .apk install timing; monkey exit 137; logcat output; configurable artifacts_dir; partial .png after a failed write.

## Decisions the next horizon cannot avoid

- Whether the server remembers the last Shown Size per Device for mapping, or the agent passes the image size with each tap.
- Whether an eslint rule should forbid image-library and node:zlib imports outside src/infrastructure (horizon 16 uses a grep check).

## Research to do first

- Read state.md, decisions.md, blockers.md under docs/roadmaps/emulator-mcp/, docs/smoke/horizon-16-shrink-probe.md and the horizon-16 smoke record.
- Read the spec section for ui_tap in docs/emulator_mcp.md; confirm `git for-each-ref refs/baselines` shows horizon-16 and no horizon-17.
