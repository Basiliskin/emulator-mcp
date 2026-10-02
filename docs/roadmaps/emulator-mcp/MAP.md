# Map — emulator-mcp

**Goal (from vision.md):** an MCP server that lets an AI agent drive Android emulators and iOS simulators the way claude-in-chrome drives a browser — 24 Tools, DDD-structured, every failure mapped to a known error code.

**Generated:** 2026-10-02 · **Ordering:** unblocks-the-most-first, ties toward retiring an open blocker, then toward the earliest observable capability · **User goal text:** none.

*This is a regenerated view, not a plan. Only "Where the project stands" and "Done" are fact; "Next" is a scope hint from the last planning run; everything marked `candidate` is a guess derived from deferred work and open questions, and gets re-derived every run.*

## Where the project stands

Five horizons are complete and none is in flight. Seven of the 24 Tools exist: listing, booting, shutting down and checking devices, plus app info, launch and terminate. All of them are proven against a real emulator. The 17 remaining Tools (install and other app management, screen capture, UI interaction, logs, opening URLs, permissions), the iOS backend, the `--check` diagnostic and the login-flow smoke run are not started. Behind the first two or three steps the path is vague, because no captures exist yet for screenshots, UI dumps, logs, uninstall or iOS.

## The ordered path

| # | What | Delivers | Unblocks | Status / Confidence |
|---|---|---|---|---|
| 1–5 | Horizons 1–5 (device list, lifecycle, shutdown, app info, adb + device lookup + launch/terminate) | 7 Tools, Adb module, Device lookup | everything below | **done** — fact |
| 6 | One place to define a Tool, then test .apk + `adb install` captures + app install | Tools defined as data; an agent can install an app, then launch it | uninstall / clear data, the chained smoke run, 5 install blockers | **next** — briefed scope, not phases |
| 7 | adb shell quoting probe, then text / key / URL / permission Tools | `ui_type`, `ui_press_key`, `open_url`, `set_permission` (Android) | coordinate tap and swipe, the login-flow smoke run, 2 blockers | candidate — possible |
| 8 | Artifacts directory, binary-safe command output, screen capture | `screen_screenshot`, `screen_record_start/stop` | artifacts-safety invariant, iOS screenshot later, 2 blockers | candidate — possible |
| 9 | UI tree: dump, parse, selector match, tap by selector, wait, assert | `ui_dump`, `ui_tap` by selector, `ui_wait_for`, `ui_assert` | login-flow smoke run, `ELEMENT_NOT_FOUND` | candidate — speculative |
| 10 | App teardown: uninstall, clear data, activity launch, richer app info | the remaining Android app-management Tools | iOS uninstall mapping | candidate — possible |
| 11 | Android logs | `log_read`, `log_clear` | iOS `log_read` later | candidate — speculative |
| 12 | Boot port and Ownership refactoring, iOS simctl backend, `--check` | iOS lifecycle, app, screenshot, URL, log, permission Tools; `--check`; iOS smoke run | the iOS half of the vision | candidate — speculative |

Row 6's second half and candidate "Android app install" are the same work. The map lists it once, under the briefed horizon. The install slice may split into its own horizon if the .apk toolchain turns out harder than expected.

## Done

- Horizon 1 — 6 phases: Android `device_list` end to end over MCP stdio.
- Horizon 2 — 7 phases: `device_boot`, `device_status`, tracked emulator process, exit cleanup.
- Horizon 3 — 5 phases: `device_shutdown` and the `adb shell` quoting probe.
- Horizon 4 — 5 phases: `app_info`, App Identifier, app shell-command captures.
- Horizon 5 — 5 phases: Adb module, Device identity and lookup, `app_launch`, `app_terminate`. 0 amendments, 0 overrides, 2 grade failures healed.

## Open questions blocking the path

| Question | Gates |
|---|---|
| What does `adb install -r` print and exit with on API 36.1 (success, reinstall, bad file, missing file, device not running)? Which failures exit 0? | 6 |
| Does `adb install -r` succeed, fail or hang mid-boot? | 6 |
| How long does an install take against the 30 s command timeout and the SDK's 60 s client timeout? | 6 |
| Can a minimal launchable .apk be built here (aapt2, d8, apksigner, explicit JAVA_HOME) and committed? | 6, 10 |
| Can the Command Runner carry an install call with its own timeout? | 6 |
| Which characters survive or execute through `adb shell`; how are `input text`, `am start -d`, `pm grant` treated? | 7, 9 (coordinate tap) |
| Can the Command Runner return binary stdout unmodified (`exec-out screencap -p`)? | 8 |
| Where are host file paths validated, and what is the configured artifacts directory when everything is a literal in `main.ts`? | 6 (.apk path), 8 |
| Does an installed app with no LAUNCHER activity give the same monkey exit 252 as an absent package? | 10, launch hint wording |
| Is monkey exit 137 ever seen on a fully Booted Device for a reason other than still booting? | launch mapping |

## Beyond current visibility

Nothing was cut by the 7-candidate cap. Two deferred items are not placed: a lint rule for the Command Runner rule, and shared test-support extraction. Both wait for a slice that makes them unavoidable. The tail is re-derived on every MAP run and gets sharper as horizons land.
