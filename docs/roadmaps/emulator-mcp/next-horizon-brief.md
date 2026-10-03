# Planning brief for the next horizon (horizon 15)

Written by horizon 14's execution run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 14 delivered the Android `screen_screenshot` Tool (fourteen Tools; smoke record docs/smoke/horizon-14-screen-screenshot-smoke.md). Horizon 15 should pick one next Tool from docs/emulator_mcp.md (candidates: ui_dump, ui_tap, ui_swipe, log_read, open_url) and keep the one-Tool-per-horizon rule. The file-producing Tools after screenshot (ui_dump, log_read) are the first chance to weigh a shared artifact module against the src/infrastructure/artifact/ store; do not extract it before a second consumer exists.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- Can the MCP client that calls the Tool actually read a file under the system temp folder, or is a path there useless to a sandboxed agent? (open since horizon 13)
- When a write fails midway, a partial .png may be left behind in the Artifacts Directory (recorded known gap); does it need cleanup once more file-producing Tools exist?
- A configurable `artifacts_dir` (spec section 26) is still a literal in main.ts; when does it become configuration?
- Older questions still open, untouched: open_url quoting; ui_type clipboard paste; adb uninstall refusal text; real .apk install timing; monkey exit 137; input tap and logcat output.

## Research to do first

- Read state.md, decisions.md, blockers.md and discoveries.md under docs/roadmaps/emulator-mcp/ and the horizon-14 smoke record.
- Read the spec section for the chosen Tool, and confirm the baseline recipe: `git for-each-ref refs/baselines` should show horizon-14 and no horizon-15.
