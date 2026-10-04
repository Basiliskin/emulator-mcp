# Planning brief for the next horizon (horizon 21)

Written by horizon 20's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 21 should deliver `screen_wait_for_change` as one Tool and nothing else, following the agreed build order (then `screen_info`, then `device_demo_mode`, one Tool per horizon). First check that horizon 20 finished and read its smoke record. Then keep it small: a short probe of how stable the chosen screen signal is on an idle screen, a domain and application slice, the Android adapter, Tool registration and a real-emulator smoke. Settle the signal, the timeout result and the baseline choice in the decisions below before writing code, and build a screen-changing test variant only if the smoke cannot prove both outcomes without one. This is not a repeat of an earlier horizon, so it needs an ordinary planning run, not `plan --like`. Hold off on iOS, on `screen_info` and `device_demo_mode`, and on unrelated older open questions.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- Did horizon 20 complete, and what did docs/smoke/horizon-20-open-url-smoke.md record: did ui_dump read the URL back byte for byte, which characters survived the quoting probe, any prediction mismatch?
- Did the user accept the choices horizon 20's plan fixed without asking: the name open_url, the input { device, url }, the new no-handler ErrorCode (or COMMAND_FAILED), and the whitelist URL rule (or strict rejection if no quoting form worked)?
- What does wait-for-change mean for an agent: which signal counts as the screen changing (screenshot pixel difference, ui_dump tree difference, or both), and how are animations, clocks and blinking cursors kept from counting?
- Is there a cheap, deterministic way to produce a screen change on a test app so a wait that times out and a wait that succeeds can both be proven on a real emulator? No tools/test-apk variant changes its own screen on a timer.
- What are sensible default and maximum timeouts and poll intervals, given Adb.shell's 30 s default timeout and the MCP client's own request timeout?
- Does open_url return before the target app has drawn anything, so that open_url then screen_wait_for_change is the real sequence? The horizon 20 smoke may show this.
- Does the Boot port and Ownership refactoring touch screen_wait_for_change at all? Probably not (it reads a booted Device), but nobody has checked.
- Still unobserved: do the root node bounds equal the Screen Size under rotation, a wm size override or cutouts, and does the MCP client rescale the Inline Image?
- Older questions still open, untouched: ui_type clipboard paste; adb uninstall refusal text; real .apk install timing; monkey exit 137; logcat output; configurable artifacts_dir; partial .png after a failed write.

## Decisions the next horizon cannot avoid

- What signal screen_wait_for_change compares (ui_dump tree, screenshot bytes or pixels, or both), and how volatile parts such as the status bar clock are excluded.
- What the Tool returns on timeout: a structured error, or a normal result with changed false; and whether it returns the new screen or only a changed flag.
- Whether the wait takes a baseline from the agent (e.g. a hash from an earlier call) or takes its own when the call starts, which decides whether a change between two calls can be missed.
- Default and maximum timeout and poll interval, and whether they are Tool arguments or fixed constants.
- Whether a new test-apk variant that changes its own screen after a delay is built.
- Whether the Boot port and Ownership refactoring opens this horizon or waits for the first horizon that really changes device lifecycle (it must land before the first iOS Booter adapter).
- Whether an eslint rule should forbid image-library, XML-library and node:zlib imports outside src/infrastructure (still a grep check).

## Research to do first

- Read state.md, decisions.md, blockers.md and discoveries.md under docs/roadmaps/emulator-mcp/, the horizon 20 smoke record, and am-start-view-quoted-probe.json. Confirm `git for-each-ref refs/baselines` shows horizon-20 and no horizon-21.
- Read the spec text for screen_wait_for_change in docs/emulator_mcp.md and its error codes in section 25.
- Read the existing screenshot and ui_dump code to see what can be reused to compare two screens; measure on the emulator how long one screenshot and one ui_dump take.
- Probe how stable a ui_dump tree and a screenshot are across consecutive reads of an idle screen (clock, cursor blink), in the horizon 12 probe shape: a control, then the candidates.
- Check how the MCP server handles a long-running tool call (progress, cancellation, client timeout) before choosing a timeout ceiling.
- Read docs/architecture-backlog.md and docs/adr/0001-booter-and-stopper-stay-separate.md to decide whether this horizon touches device lifecycle.

## Artifacts to inspect

docs/smoke/horizon-20-open-url-smoke.md and horizon-19's (the shape to copy); docs/emulator_mcp.md; src/application/type-text.ts and src/infrastructure/android/android-text-typer.ts (slice pattern); src/interface/main.ts and src/interface/mcp/tool-definitions.test.ts (Tool count becomes twenty if horizon 20 registered open_url); src/domain/shared/errors.ts; tools/test-apk/build.sh and src-url-view/MainActivity.java; horizon-12 roadmap (probe template); eslint.config.js.
