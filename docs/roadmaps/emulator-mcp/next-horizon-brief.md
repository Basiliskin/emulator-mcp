# Planning brief for the next horizon (horizon 14)

Written by horizon 13's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 14 should finish the Android `screen_screenshot` Tool with the three phases cut from horizon 13, and nothing else: the Screenshot file name rule in the domain, the file store under the Artifacts Directory in a new folder src/infrastructure/artifact/ (the server's first file-writing code, behind the ScreenshotStore port that horizon 13 created), and the Tool registration in src/interface/mcp/screen-tools.ts with main.ts wiring and a manual smoke recorded under docs/smoke/ on the real emulator. It builds on horizon 13's Captures, `runBytes`, `Adb.execOut`, Take Screenshot use case and AndroidScreenCapturer, which must be confirmed as delivered before planning. The user already settled these at the horizon-13 preview, so do not re-ask: the save folder is the system temp folder plus `emulator-mcp`, written as a literal in main.ts and not configurable yet; the result is `{ screenshot: { path, sizeBytes } }`; file-write failures reuse COMMAND_FAILED with a hint and no new error code; no PNG is committed to the repo; the agent supplies `{ device }` only and the server names the file. Existing Tools must stay byte-identical (additions only, checked against a new refs/baselines/horizon-14), with the fourteenth name appended last. Carried forward, not due here: docs/architecture-backlog.md 'Boot port and Ownership' is agreed but unscheduled — it is due at the opening of the horizon that next touches device lifecycle, and at the latest before the first iOS Booter adapter; until then Boot Device passes the Address in the Booter's name argument when the Name is unknown, and docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged. Horizon 14 touches neither lifecycle nor iOS, so keep this pointer in the next brief unchanged.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds the refactorings settled with the user in the 2026-10-02 architecture review. **Boot port and Ownership** remains, due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter. A planning run schedules it; it does not reopen it.
- Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.
- Phases held from horizon 13 by the size cut: the Screenshot file name rule, the file store under the Artifacts Directory, the screen_screenshot Tool registration with its smoke run (full skeletons in the horizon-13 roadmap's Out of Scope).

## Unknowns

- Did horizon 13 give Adb.execOut a timeoutMs parameter (screencap timing over 30 s)? If yes, main.ts must also pass a capturer config literal.
- How many bytes is a real screencap PNG on the API 36.1 emulator, and does capture plus file write stay well inside the 60 s MCP client limit?
- Was a mid-boot screencap shape observed in horizon 13, or is it recorded 'unproven'? The smoke prediction for a booting Device depends on it.
- On macOS os.tmpdir() sits behind a symlink (/var to /private/var): does the path returned to the agent and the confinement check still agree with what the smoke sees on disk?
- If the emulator-mcp temp folder already exists with wider permissions or another owner, does mkdir with mode 0o700 change anything, or are Screenshots readable by others?
- Can the MCP client that calls the Tool actually read a file under the system temp folder, or is a path there useless to a sandboxed agent?
- When a write fails midway (disk full, permission lost), is a partial .png left behind under the Artifacts Directory, and must the store remove it?
- Does any existing test or lint rule break when src/infrastructure gains its first node:fs/promises, node:path writer and main.ts its first node:os import?
- Older questions still open, untouched: open_url quoting; ui_type clipboard paste; adb uninstall refusal text; real .apk install timing; monkey exit 137; input tap and logcat output.

## Research to do first

- Read the horizon-13 results before planning: state.md, decisions.md, blockers.md and discoveries.md under docs/roadmaps/emulator-mcp/, to learn the final signatures of Adb.execOut, ScreenCapturer, ScreenshotStore and TakeScreenshot, and whether any horizon-13 phase was replanned or left ungraded.
- Read the committed screencap Captures (screencap.success.summary.json, screencap.device-not-running.summary.json, screencap.mid-boot.summary.json, screencap.timing.txt): PNG byte length, IHDR size, the timeout number by the slowest-x3-rounded-to-5-s rule, and whether mid-boot was observed.
- Confirm the ScreenshotStore port as actually committed (expected `save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot>` with `{ path, sizeBytes }`); the file store and the file name rule must fit it without editing horizon-13 files.
- Re-check DeviceId's allowed characters in src/domain/device/device-id.ts (`.`, `..`, leading dot and `:` all parse as valid) and derive the file-name tests from that, not from memory.
- Check on the developer machine what os.tmpdir() returns, whether it is a symlinked path, and what permissions a folder created there gets; this decides how the confinement test and the smoke's 'file sits under the Artifacts Directory' check are worded.
- Re-read docs/emulator_mcp.md section 24 (artifact layout and `<device>-<YYYYMMDD>-<HHMMSS>.png` name), section 25 (error codes) and section 26 (artifacts_dir config) to state exactly where horizon 14 departs from the spec.
- Read docs/smoke/horizon-12-ui-type-smoke.md for the record skeleton, and check how earlier smokes drove dist/interface/main.js over stdio from an out-of-repo client, since the smoke now also has to inspect files on disk.
- Confirm the baseline recipe still applies: `git for-each-ref refs/baselines` should show horizon-13 and no horizon-14; take refs/baselines/horizon-14 with the temp-index recipe scoped to `src tools` (no stash, reset or clean).
- Check tool-definitions.test.ts for the exact pinned title and lists (thirteen names, ui_type last) so the single sanctioned non-additive line is named precisely in the phase checks.

## Decisions needed

- File name format: keep the spec's one-second `<device>-<YYYYMMDD>-<HHMMSS>.png`, or extend it (milliseconds, UTC versus local time) — and what the rule is when a file of that name already exists (no-overwrite write plus attempt suffix, or something else).
- How Device identifier characters outside a safe set are mapped into the file name (replace, reject, or encode), given that DeviceId allows `.`, `..`, a leading dot and `:`.
- Where the file name rule lives in the domain: beside the Screenshot ports in src/domain/screen/, or in a new artifact-level folder that later file-producing Tools (ui_dump, logs, recordings) would share.
- Whether a symbolic link placed inside the Artifacts Directory is handled by the store or recorded as an accepted known gap, and likewise for cleanup of a partial file after a failed write.
- Whether the long-open 'artifacts directory' blocker is marked resolved or recorded as half-open, since the folder is a literal in main.ts and not configurable as spec section 26 describes.
- Folder creation policy: permission mode of the created folders, and what the store does when the folder already exists with wider permissions.
- Whether smoke-run Screenshot files are deleted from the host afterwards or kept, and how the smoke record proves their validity if they are deleted.
- Whether horizon 14 is only the three deferred phases, or the user wants it to also start the next Tool (the standing rule so far is one Tool per horizon).

## Artifacts to inspect

- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/architecture-backlog.md
- docs/adr/0001-booter-and-stopper-stay-separate.md
- docs/emulator_mcp.md (sections 24, 25, 26; lines about 1575-1680)
- docs/smoke/horizon-12-ui-type-smoke.md
- GLOSSARY.md
- eslint.config.js
- src/domain/screen/screenshot-store.ts
- src/domain/screen/screen-capturer.ts
- src/application/take-screenshot.ts
- src/application/device-lookup.ts
- src/domain/device/device-id.ts
- src/domain/shared/errors.ts
- src/infrastructure/android/android-screen-capturer.ts
- src/infrastructure/android/adb.ts
- src/infrastructure/android/android-app-installer.ts
- src/infrastructure/android/__fixtures__/screencap.success.summary.json
- src/infrastructure/android/__fixtures__/screencap.mid-boot.summary.json
- src/infrastructure/android/__fixtures__/screencap.timing.txt
- src/infrastructure/command/node-command-runner.test.ts
- src/interface/main.ts
- src/interface/mcp/text-tools.ts
- src/interface/mcp/tool-definitions.test.ts
- src/interface/mcp/tool-result-mapper.ts
