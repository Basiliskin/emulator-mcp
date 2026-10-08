# Horizon 36 — screen_info and screen_wait_for_change on the Physical iPhone

## What and why
Let an agent ask the real iPhone which app is in front and wait for its screen to change, through Appium, the same way taps, typing and screenshots already work. Without them the iPhone answers "device not found" to both, so an agent cannot tell when a tap took effect. The change signal is built only from the recorded `ui_dump` page source, with the status bar (clock, battery) left out.

Modelled on horizon 35 (`physical-iphone-type-press-key`), one phase per tool.

## Order of work
Phase 1 — Report foreground app and screen signal on iPhone (`ios-screen-info`)
→ Phase 2 — Wait for screen change on iPhone (`ios-wait-for-change`)

### Phase 1 — Report foreground app and screen signal on iPhone
**Goal** — `screen_info` accepts the iPhone's UDID and returns the bundle id as `package`, `activity` null, and a `screen_signal` that ignores the clock and battery.
**Why** — One small slice across layers on an established pattern (use case, reader routing and port already exist).
**Changes** — status-bar rule in `screenSignalOf`; `IosForegroundAppReader`; `PlatformForegroundAppReader`; wire into `GetScreenInfo` only; rewrite description and server instructions line 12; tests; real-phone smoke.
**Files** — `src/domain/screen/screen-signal.ts`, `src/infrastructure/ios/ios-foreground-app-reader.ts` (new), `src/infrastructure/screen/platform-foreground-app-reader.ts` (new), `src/interface/main.ts`, `src/interface/mcp/screen-info-tools.ts`, `src/interface/mcp/server-instructions.ts`, tests, `docs/smoke/horizon-36-physical-iphone-screen-info-smoke.md` (new). *11 paths: slightly larger than one slice.*
**How to verify** — Android signal pinned to a literal hash; only-status-bar change gives equal signals, other change gives different; locked phone and non-UI-tree source each assert `UI_DUMP_FAILED`; routing never crosses platforms; `npm run check`.
**Done when** — `screen_info` with the UDID returns package, null activity and a status-bar-blind signal; Android unchanged; smoke records a real run or says not run.

### Phase 2 — Wait for screen change on iPhone
**Goal** — `screen_wait_for_change` accepts the UDID, returns `changed:true` on an app or screen change, `changed:false` after the timeout, and survives the phone locking mid-wait.
**Why** — The wait loop and limits exist; this phase reuses the iPhone readers, closes one gap (`UI_DUMP_FAILED` on the app read during a wait) and wires the Tool. Depends on Phase 1.
**Changes** — tolerate `UI_DUMP_FAILED` in `readAppDuringWait`; wire `WaitForScreenChange` with `[catalog, iosCatalog]`; rewrite description (a call can overrun `timeout_ms`, each iPhone read ≈8–9 s) and instructions; add wait step to setup doc; tests; real-phone smoke.
**Files** — `src/application/wait-for-screen-change.ts`, `src/interface/main.ts`, `src/interface/mcp/wait-tools.ts`, `src/interface/mcp/server-instructions.ts`, tests, `docs/physical-iphone-setup.md`, `docs/smoke/horizon-36-physical-iphone-wait-for-change-smoke.md` (new).
**How to verify** — lock-mid-wait returns `changed:false`; `APPIUM_UNAVAILABLE` is thrown; limits unchanged (>25000 is `INVALID_ARGUMENT`); clock-only change is `changed:false`; smoke records measured times; `npm run check`.
**Done when** — the Tool works on the phone as described, Android unchanged, smoke honest.

## Out of scope / deferred
- ui_wait_for, ui_assert, ui_type_secret on the iPhone; app launch/terminate/info, open_url, uninstall, Dataset skill.
- An iPhone-specific timeout ceiling or single-read-per-poll optimisation (needs the measured times from the wait smoke and a new decision).
- Pixel comparison as a change signal; any change to the Android reader, limits or signal.

## Quality gate
None ran. Template path (`plan --like 35`), confirmed by the user on 2026-10-08. Quality rests on horizon 35 having worked and on that confirmation; `review` mode is available for an independent read before executing.

## Cost
Agent calls made: 1.
