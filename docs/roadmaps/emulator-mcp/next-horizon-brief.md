# Planning brief for the next horizon (horizon 19)

Written by horizon 18's planning run (by the orchestrator; no phases were cut for size). A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 18 builds `ui_dump` (flat list of elements with bounds, text, type, id, plus screenSize). By the build order agreed with the user on 2026-10-03 the next items are `ui_tap` by selector, then `open_url`. Check first that horizon 18 actually completed, which XML parsing method and node-dropping rule the user chose (docs/smoke/horizon-18-xml-parsing-probe.md, Decision section), and what the heavy-screen timing and JSON size were. `ui_tap` by selector can start from the Dump UI use case and its UI Tree types; a selector value object and matching do not exist yet.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- Did the node-dropping rule the user chose remove any element an agent would want to select, and does a selector need fields `ui_dump` does not return (content-desc, clickable)?
- How large and slow was `ui_dump` on the heavy screen, and does a selector tap (dump, match, tap) fit the 60 s MCP client limit?
- Do the root node bounds equal the Screen Size under rotation, a `wm size` override or cutouts? Horizon 18 records only what the default portrait emulator shows.
- Does the MCP client itself rescale the Inline Image? Still unobserved.
- Older questions still open, untouched: open_url quoting and a URL-handling test target; ui_type clipboard paste; adb uninstall refusal text; real .apk install timing; monkey exit 137; logcat output; configurable artifacts_dir; partial .png after a failed write.

## Decisions the next horizon cannot avoid

- The selector shape for `ui_tap` (by text, id, or both; exact or contains; what happens on several matches) and whether it is a new Tool argument on `ui_tap` or a separate Tool, given that existing Tool files stay unchanged.
- Whether ELEMENT_NOT_FOUND is added, and whether a selector tap re-dumps or accepts a dump the agent already holds (the server is stateless).
- Whether an eslint rule should forbid image-library, XML-library and node:zlib imports outside src/infrastructure (still a grep check).

## Research to do first

- Read state.md, decisions.md, blockers.md under docs/roadmaps/emulator-mcp/, the horizon-18 smoke record, the XML parsing probe record and uiautomator-dump-probe.json.
- Read the spec text for selectors and ui_tap in docs/emulator_mcp.md; confirm `git for-each-ref refs/baselines` shows horizon-18 and no horizon-19.
- The test-apk usage text and README still say four variants; there are five. No variant carries a resource-id, which matters for proving an id selector.
