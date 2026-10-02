# Planning brief for the next horizon (horizon 8)

Written by horizon 7's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

First check whether horizon 7 actually landed app_install and its chained smoke; if it did not, finishing it comes before anything new. Assuming it did, eight Android Tools exist and no real output is captured for any of the sixteen remaining ones, so by the binding capture-before-mechanism rule horizon 8 should pick ONE small Tool group and open with a capture phase for it on the real Medium_Phone_API_36.1 emulator, then deliver that group as vertical slices copying the established value object -> use case -> Adb entry -> parser -> adapter -> Tool definition pattern, ending in a recorded real-emulator smoke. The two natural candidates are Android app teardown (app_uninstall, app_clear_data), which reuses App Identifier, Device lookup and the test .apk and completes the install/uninstall cycle with the least new machinery, or the text/key/URL/permission group, which first needs the long-open `adb shell` quoting probe and moves toward the login-flow smoke; screen capture is heavier because it forces the artifacts directory and binary-stdout questions. The choice is the user's; this brief does not make it. Keep out iOS, async or progress modes, a unified clock and speculative abstractions unless the captures force them. Keep the pointer to docs/architecture-backlog.md: 'Boot port and Ownership' is settled, not to be reopened, and stays due at the opening of the next horizon that touches device lifecycle and at the latest before the first iOS Booter adapter; carry that section forward verbatim into the following brief until it is delivered and removed from the backlog.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **One place to define a Tool** is delivered by horizon 6 and its entry is removed; **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- What do `adb uninstall <pkg>` and `pm clear <pkg>` print and exit with on API 36.1 for success, absent package, mid-boot and Device not running? No capture exists.
- Do uncaptured install rejections (version downgrade, no storage, incompatible update, no matching ABI) share the stderr `Failure [CODE: ...]` shape that APP_INSTALL_FAILED relies on?
- How long does a real-size .apk (tens to hundreds of MB) take to install against the 35 s install timeout and the 60 s MCP client timeout? Only an 8 KB apk was measured.
- What is left on the Device and host when an install hits COMMAND_TIMEOUT and the Command Runner kills adb? Never observed.
- What does adb install print for a directory or unreadable file named *.apk, and is the 'failed to stat' line the same for an absolute path? Captures used relative paths.
- Which characters survive or execute through `adb shell`, and how do `input text`, `am start -d` and `pm grant` treat them and report failure? Unprobed since horizon 3.
- Can the Command Runner return binary stdout unmodified (`exec-out screencap -p`), or does it decode to text and corrupt it?
- Where is the artifacts directory configured and validated when every setting is a literal in main.ts, and which value object confines written paths?
- Is monkey exit 137 ever seen on a fully Booted Device for a reason other than still booting? Still one capture; did the horizon 7 chained smoke add evidence?
- Does a mid-boot or vanished Device show the same text on uninstall/clear-data as on shell (exit 20) or as on install (exit 1, both streams)? Decides which matcher is reused.

## Research to do first

- Check whether horizon 7 was actually executed and verified: look for src/domain/app/app-package-file.ts, src/application/install-app.ts, src/infrastructure/android/adb-install-parser.ts, android-app-installer.ts and an app_install entry in src/interface/mcp/app-tools.ts; if any is missing, horizon 8 planning must not assume eight Tools.
- Read the horizon 7 entries in docs/roadmaps/emulator-mcp/discoveries.md, decisions.md and blockers.md: check whether the chained install -> app_info -> app_launch -> app_terminate smoke landed, whether the path-with-a-space case was run, whether a monkey exit 137 was seen right after install, and whether the large-.apk blocker was left open with its reason.
- Check whether decisions.md records the horizon 7 choices as planned (APP_INSTALL_FAILED for a rejected package, missing file as INVALID_ARGUMENT from adb's own output with no fs check, install timeout 35_000 owned by the adapter config, mid-boot rule living in the install parser, Adb raising 'is not running' on install) or whether a replan changed any of them.
- Read src/infrastructure/android/adb.ts as shipped: check whether run() takes a per-call timeout, whether NOT_READY_HINT is exported, whether throwIfNotRunning exists, and whether the exit-20 service-missing matcher is still inline in shell() only. Any new Tool that goes through adb (not adb shell) needs the same reading horizon 7 did.
- List src/infrastructure/android/__fixtures__/ to confirm which command outputs are captured. Per the binding horizon 3 rule, any Tool whose real output is not captured there needs a capture phase before its parser, error codes or timeout are planned.
- Re-read docs/emulator_mcp.md section 6 (commands per Tool), section 25 (error-code names) and section 29 (the Android login flow smoke) for whichever Tool group is chosen; three non-section-25 codes will exist (INVALID_ARGUMENT, COMMAND_FAILED, APP_INSTALL_FAILED) and horizon 5 deliberately did not add APP_LAUNCH_FAILED.
- Read the horizon 3 `adb shell` quoting probe entries in discoveries.md and decisions.md to see exactly which shell shapes were probed and which (`input text`, `am start -d`, `pm grant`) remain open.
- Read src/infrastructure/command/command-runner.ts and fake-command-runner.ts to see how stdout is decoded, before considering any screenshot or other binary-output Tool.
- Confirm docs/architecture-backlog.md still holds 'Boot port and Ownership' and read docs/adr/0001-booter-and-stopper-stay-separate.md; decide from the chosen scope whether the horizon touches device lifecycle.
- Check git status: blockers.md and discoveries.md had uncommitted edits and docs/roadmaps/.tmp/ was untracked at horizon 7 planning; MAP.md is stale (it still shows five horizons done and install as row 6) and should be regenerated or read with that in mind.
- Check that tools/test-apk/build.sh still builds both test .apk files (launcher and --no-launcher); they are git-ignored and rebuilt on demand, and any uninstall, clear-data or permission capture depends on them.

## Decisions the next horizon cannot avoid

- Which Tool group horizon 8 takes: Android app teardown (app_uninstall, app_clear_data), the text/key/URL/permission group (ui_type, ui_press_key, open_url, set_permission), screen capture, or something else from MAP.md.
- Whether the horizon opens with a capture-only phase (or is a capture horizon followed by a delivery horizon, as horizons 6 and 7 were), given no real output exists for any remaining Tool.
- Whether 'Boot port and Ownership' is scheduled as the opening of horizon 8 (mandatory if the chosen scope touches device lifecycle) or carried forward again with its before-first-iOS-Booter deadline.
- How each new failure is coded: a new ErrorCode added by the Tool that first emits it, an existing code (for example APP_NOT_INSTALLED for uninstalling an absent package), or COMMAND_FAILED carrying the reason.
- Whether readiness (DEVICE_NOT_BOOTED) for the new commands reuses Adb's shell matchers, the install-style parser rule, or needs its own rule; this follows from the captures and must not loosen the pinned exit-20 shell matcher.
- Whether the open large-.apk timeout blocker is addressed (a larger test .apk and timing capture, or a progress/async mode) or left open again with a stated reason.
- Whether an artifacts directory setting and path confinement are introduced now (unavoidable if the scope writes any file, such as a screenshot or recording) or stay deferred.
- If the scope sends agent text to `adb shell` (ui_type, open_url, set_permission): whether the shell-quoting probe is its own phase and what escaping or whitelist rule the value objects enforce.
- Whether small agreed-but-deferred cleanups ride along: App Identifier and App Install glossary terms, the launch adapter's duplicate not-ready hint, the imprecise app_launch 'is not installed' message, stale blockers.md entries.
- Whether the per-horizon real-emulator smoke stays an ad hoc client outside the repo or becomes a committed script now that the chain spans eight Tools.

## Artifacts to inspect

- docs/architecture-backlog.md
- docs/adr/0001-booter-and-stopper-stay-separate.md
- docs/roadmaps/emulator-mcp/next-horizon-brief.md
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/MAP.md
- docs/roadmaps/emulator-mcp/vision.md
- docs/emulator_mcp.md (sections 6, 25, 29)
- GLOSSARY.md
- eslint.config.js
- package.json
- tools/test-apk/build.sh and tools/test-apk/README.md
- src/infrastructure/android/__fixtures__/ (adb-install.*, adb-install.timing.txt, monkey-launch.*)
- src/infrastructure/android/adb.ts and adb.test.ts
- src/infrastructure/android/adb-install-parser.ts and android-app-installer.ts (planned by horizon 7; check they exist)
- src/infrastructure/android/android-app-launcher.ts and monkey-launch-parser.ts
- src/infrastructure/command/command-runner.ts and fake-command-runner.ts
- src/domain/app/app-id.ts, app-launcher.ts, app-inspector.ts, app-terminator.ts
- src/domain/app/app-package-file.ts and app-installer.ts (planned by horizon 7; check they exist)
- src/domain/shared/errors.ts
- src/application/device-lookup.ts, launch-app.ts, tool-result.ts
- src/application/install-app.ts (planned by horizon 7; check it exists)
- src/interface/mcp/app-tools.ts, device-tools.ts, tool-definition.ts, server.ts, tool-definitions.test.ts
- src/interface/main.ts
