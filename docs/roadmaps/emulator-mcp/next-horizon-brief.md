# Planning brief for the next horizon (horizon 7)

Written by horizon 6's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

The install slice is **ready**: horizon 6 committed real captures for first install, reinstall, corrupt file, missing file, Device not running and the mid-boot window (hit for real), plus timing and the no-launcher monkey capture. Horizon 7 should deliver app_install as one vertical slice written only from those fixtures: App Package File value object (with its GLOSSARY.md term), the file-exists check placed per a recorded decision, an Adb install entry point with its own timeout, an install adapter and parser, new error codes added by that Tool, one app_install Tool definition in the new shape registered in the Device/App Tool modules, and a chained install -> app_info -> app_launch -> app_terminate smoke run on the real emulator recorded in discoveries.md. No pre-check, uninstall, clear data, iOS, action queue or clock work unless the slice forces it. Keep the pointer to docs/architecture-backlog.md: 'Boot port and Ownership' stays (due at the next lifecycle-touching horizon, and before the first iOS Booter adapter) until delivered.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **One place to define a Tool** is delivered by horizon 6 and its entry is removed; **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- Install success is exit 0 with a 'Success' stdout line; every failure captured exits 1. No exit-0 text failure was seen, but only six scenarios were tried; parse the 'Success' line, not the exit code alone.
- Mid-boot install (state device, sys.boot_completed empty) exits 1 with 'cmd: Can't find service: package' on stdout and as the tail of an 'adb: failed to install <path>: ...' stderr line. Adb's SERVICE_MISSING regex is line-anchored, so it matches stdout only; the adapter must decide which stream to read.
- Timing: under 1 s warm, ~10 s for a cold first install, never near Adb's 30 s or the client's 60 s. A large .apk is unmeasured; whether install needs its own timeout is a horizon 7 decision (CommandRunner takes timeoutMs per call; Adb's private run() fixes it).
- An installed app without a LAUNCHER activity gives byte-identical monkey output to a missing package (apart from the name), so app_launch's APP_NOT_INSTALLED hint already says 'or has no launcher activity'; its message text 'is not installed' is imprecise.
- Is monkey exit 137 ever seen on a fully Booted Device for a reason other than boot? Still one capture; stays open.
- Where does the first production node:fs file-exists check go (install adapter in infrastructure vs a domain port)? eslint bans fs in src/domain and src/application; 'configured artifacts directory' is still open.
- `adb install` prints 'Performing Incremental Install' then may fall back to 'Performing Streamed Install'; the parser must ignore progress lines.
- Still unprobed shell shapes (`input text`, `am start -d`, `pm grant`) and binary stdout through Command Runner (screencap) stay open for any later input/screenshot/open_url Tool.

## Research to do first

- Read decisions.md, discoveries.md and blockers.md horizon 6 entries first (install captures closed, apk rebuild-on-demand, definition shape).
- Open src/infrastructure/android/__fixtures__/adb-install.* and monkey-launch.no-launcher.* and adb-install.timing.txt; install parser, error codes and timeout must derive from these alone, including any text-failure with exit 0.
- Read src/interface/mcp/tool-definition.ts, device-tools.ts, app-tools.ts and server.ts as shipped, since app_install must be written as one Tool definition only, with no ServerDeps.
- Read src/infrastructure/android/adb.ts and android-app-launcher.ts with monkey-launch-parser.ts: the adapter-plus-parser pattern install copies, and where a per-call timeout would go (private run(args, timeoutMs?)).
- Re-read eslint.config.js fs bans and src/domain/app/app-id.ts (the model for App Package File: pure absolute-path, .apk suffix, length cap).
- Confirm docs/architecture-backlog.md no longer holds 'One place to define a Tool' and still holds 'Boot port and Ownership'; check git status for the previously uncommitted blockers.md, discoveries.md, MAP.md edits.
- Check whether tools/test-apk/ and the .apk were committed or rebuilt on demand, and whether npm run check still ignores them.

## Decisions the next horizon cannot avoid

- Whether horizon 7 delivers app_install end to end; captures show no blocker, so the default is yes.
- Where the file-exists check lives (install adapter using node:fs vs a small domain port) so the first production fs import respects the lint bans.
- What App Package File validates (absolute path, .apk suffix, length cap, optional confinement) and whether an artifacts directory setting is introduced or the path stays unconstrained.
- Install timeout: shared 30 s, a longer literal for install only, or a per-call Adb option, given the 60 s MCP client timeout.
- Which error codes install emits for missing file, rejected package and text-failure-with-exit-0; each added only by the Tool that first emits it.
- Whether DEVICE_NOT_BOOTED detection applies to install, the mid-boot capture shows the text is on stdout and as an 'adb: failed to install' stderr tail, so a matcher over both streams is likely enough and no pre-check is proven needed.
- Whether Boot port and Ownership is scheduled in horizon 7 (only if install or another slice touches device lifecycle) or carried forward again with its before-first-iOS-Booter deadline.
- Whether to reword app_launch's APP_NOT_INSTALLED message ('is not installed' is imprecise for an app without a launcher activity); the capture was identical so the hint needs no fix.
- Whether the chained install -> app_info -> app_launch -> app_terminate smoke is a step of the install slice's final phase (as stage 3 deferred it) or its own phase.

## Artifacts to inspect

- docs/architecture-backlog.md
- docs/roadmaps/emulator-mcp/next-horizon-brief.md
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/MAP.md
- GLOSSARY.md (App Package File term still to be added)
- tools/test-apk/build.sh and tools/test-apk/README.md
- src/infrastructure/android/__fixtures__/ (adb-install.* , adb-install.timing.txt, monkey-launch.no-launcher.*)
- src/infrastructure/android/adb.ts
- src/infrastructure/android/android-app-launcher.ts
- src/infrastructure/android/monkey-launch-parser.ts
- src/infrastructure/command/command-runner.ts and fake-command-runner.ts
- src/interface/mcp/server.ts, tool-definition.ts, device-tools.ts, app-tools.ts
- src/interface/main.ts
- src/application/tool-result.ts and device-lookup.ts
- src/domain/app/app-id.ts and src/domain/shared/errors.ts
- eslint.config.js
- docs/adr/0001-booter-and-stopper-stay-separate.md
