# Map — emulator-mcp

**Goal (from vision.md):** an MCP server that lets an AI agent drive Android emulators and iOS simulators the way claude-in-chrome drives a browser, DDD-structured, every failure mapped to a known error code.

**Generated:** 2026-10-08 · **Ordering:** unblocks-the-most-first, ties toward retiring an open question, then toward the earliest observable capability · **User goal text:** none.

*This is a regenerated view, not a plan. Only "Where the project stands" and "Done" are fact; "Next" is a scope hint; everything marked `candidate` is a guess derived from deferred work and open questions, and is re-derived every run. No candidate has a horizon number.*

**Vision is stale.** `vision.md` still describes iOS *simulators* through `xcrun simctl` and says physical devices are out. Since 2026-10-07 the user decided the opposite: simulators are skipped, a physical iPhone via Appium is the iOS path (decisions in `decisions.md`, horizons 30–40). Ordering below follows the work actually done; run **revise-vision** to bring the file back in line.

## Where the project stands

Forty horizons are complete and none is in flight; the ledgers and `state.md` agree. 24 Tools are registered. Android has all of them. The physical iPhone now has everything in the agreed order except the Dataset skill and agent rules: list/status, screenshot, UI dump, tap, swipe, type, key presses, screen info and waiting, app launch/terminate/info, open URL, uninstall and free App Store install. The Tools the vision lists that do not exist yet are `log_read`, `log_clear`, `screen_record_start/stop`, `ui_wait_for` and `ui_assert`, plus `--check` and the iOS simulator work (which the user dropped). Several real-phone smoke cases were not run (locked phone; the store install needs a person at the phone).

## The ordered path

| # | What | Delivers | Unblocks | Status / Confidence |
|---|---|---|---|---|
| 1–40 | Horizons 1–40 (Android Tools, Tool definitions, secrets/TOTP, Remote Device + Docker docs, Physical iPhone 30–40) | 24 Tools; Android complete; iPhone through store install | everything below | **done** — fact |
| 41 | Dataset skill + server instructions for the iPhone (Handover rules: never confirm purchase/send/post/call/delete, never uninstall an unnamed app) | The agent can walk an App Store app on the phone safely | the real Mobbin-style run; the unrun store-install smoke | **next** — last item of the agreed iPhone order; the brief file is stale (still says horizon 36) |
| 42 | Revise the vision to match simulator-dropped, iPhone-via-Appium | A vision the ordering can be checked against | stops later maps ordering to a wrong goal | candidate — a mode run, not a horizon |
| 43 | `device_demo_mode` (clean status bar, animations off, restorable) | Cleaner dataset screenshots | dataset quality only | candidate — agreed order item 9, deferred since horizon 21 |
| 44 | `ui_wait_for` and `ui_assert` on Android, then the iPhone | The two UI Tools the success definition names | scripted checks and the login-flow smoke | candidate — vision requires them; nothing blocks them |
| 45 | `log_read` and `log_clear` (Android first) | Log Tools from the vision | debugging failed flows | candidate — possible |
| 46 | `screen_record_start/stop` | Recording Tools; tracked process cleanup | the artifacts-safety invariant for long processes | candidate — possible |
| 47 | `--check` diagnostic and the written Android login-flow smoke run | Vision items 6 and 9 | closing the vision's success list | candidate — possible |

## Done

Horizons 1–10 Android lifecycle, install, key and quoting groundwork (5–7 phases each); 11–25 permissions, type, screenshot (inline, downscale), tap/swipe, dump, element tap, open URL, screen info and wait, app info, demo-style dataset prep; 26–29 secrets, TOTP, Remote Device, Docker docs (written, never run); 30–40 Physical iPhone (2–5 phases each). Horizon 11 was replanned once.

## Open questions blocking the path

About 45 `blockers.md` entries are unresolved, but most (horizons 10–16, 20) look answered by later work and were never marked resolved; treat that as housekeeping, not a gate. Live ones:

- Docker: Linux host, base image, signed-in Baseline, real `adb connect` output (horizon 27) — gate nothing above; Docker stays unverified.
- Horizon 33: Enable UI Automation on the phone — now evidently done, since later smokes ran.
- Store install smoke needs a person at the phone — gates #41's value, not its start.
- Whether turning off Require Password for free downloads is acceptable — user not yet asked; the tool must not change it.

## Beyond current visibility

Boot port and Ownership refactoring (deferred from horizon 5 on, due when lifecycle is next touched); `ui_type_secret` on the iPhone; clipboard paste to lift `ui_type` limits; persisting the connected-device set; Docker verification.

*The tail is re-derived every run and gets sharper as horizons land.*
