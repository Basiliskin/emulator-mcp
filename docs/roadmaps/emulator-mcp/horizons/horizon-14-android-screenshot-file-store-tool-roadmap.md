# Horizon 14 — Finish the Android screenshot Tool (file name rule, file store, Tool, smoke run)

_A horizon is one bounded slice of the project plan; this is the fourteenth. Planned 2026-10-03._

## 🎯 What are we trying to achieve?

Make `screen_screenshot` the fourteenth working Tool (a named operation an AI agent calls over MCP). An agent passes a device name; the server captures the Android emulator's screen, saves it as a PNG file under the system temp folder in `emulator-mcp/screenshots/`, and returns the file's path and size. Done means the Tool works on the real emulator, every failure returns a normal error with a hint, and the thirteen existing Tools are untouched.

## 🧠 Why does this change need to happen?

Horizon 13 built everything up to validated PNG bytes in memory: the adb capture, the use case, and the two interfaces. Nothing yet writes the bytes to disk or exposes the Tool, so an agent cannot take a screenshot. Writing files is new for this server, and device identifiers may legally be `.` or `..`, so the file name and folder need tested safety rules rather than string concatenation.

## At a glance

- **Phases:** 5
- **Complexity:** Medium — small phases, but the server's first file-writing code with folder-safety checks
- **Main risk:** files are written into a shared temp folder; the store refuses a folder that is a link, belongs to someone else, or is readable by others, but another owner cannot be reproduced in tests
- **Quality target:** `npm run check` green with no emulator; existing Tools byte-identical apart from one test title line; a recorded real-emulator run
- **Testing focus:** hostile device identifiers, never overwriting, unsafe-folder refusal, error hints, additions-only diffs against a baseline snapshot

## Order of work

```
Phase 1 — Add the Screenshot file name rule
        ↓  (the store needs the name rule to build file names)
Phase 2 — Add the Screenshot file store
        ↓  (the Tool definition is checked against the same baseline snapshot phase 1 creates)
Phase 3 — Add the screenshot Tool definition
        ↓  (wiring needs both the store and the Tool definition)
Phase 4 — Connect the screenshot Tool to the server
        ↓  (the smoke run needs the built, wired server)
Phase 5 — Test the screenshot Tool on the real emulator
```

```mermaid
graph TD
  screenshot_file_name_rule["Add the Screenshot file name rule (screenshot-file-name-rule)"]
  file_screenshot_store["Add the Screenshot file store (file-screenshot-store)"]
  screenshot_tool_definition["Add the screenshot Tool definition (screenshot-tool-definition)"]
  screenshot_tool_server_wiring["Connect the screenshot Tool to the server (screenshot-tool-server-wiring)"]
  screenshot_smoke_run["Test the screenshot Tool on the real emulator (screenshot-smoke-run)"]
  screenshot_file_name_rule --> file_screenshot_store
  screenshot_file_name_rule --> screenshot_tool_definition
  file_screenshot_store --> screenshot_tool_server_wiring
  screenshot_tool_definition --> screenshot_tool_server_wiring
  screenshot_tool_server_wiring --> screenshot_smoke_run
```

### Phase 1 — Add the Screenshot file name rule

Technical ID: `screenshot-file-name-rule` · Device Automation · domain layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Give the domain one pure function that turns a Booted Device's adb address and a capture time into the Screenshot file name `<device>-<YYYYMMDD>-<HHMMSS>.png`, guaranteed to be a single safe path segment. src/domain/screen/screenshot-file-name.ts exports `screenshotFileName`, and its test file passes under `npm run check`, proving every produced Screenshot file name is one safe path segment ending in `.png`.

**Why** — The server, not the agent, chooses where a Screenshot is saved, so the file name is the only thing that keeps a write inside the Artifacts Directory (the one host folder the server writes files into). A Device identifier may legally be `.`, `..`, start with a dot or contain `:`, so the name must be built by a tested rule rather than by string concatenation inside file-writing code.

**Changes**

- FIRST STEP, before any edit: take the horizon-14 baseline snapshot (a git ref that records how `src` and `tools` looked before this horizon, used later to prove existing Tools were not changed). Confirm `git for-each-ref refs/baselines` lists horizon-09 to horizon-13 and no horizon-14, and `git status --short -- src tools` prints nothing. Then run: `git add -N -- src tools` ; `IDX=$(mktemp -u)` ; `GIT_INDEX_FILE=$IDX git add -- src tools` ; `TREE=$(GIT_INDEX_FILE=$IDX git write-tree)` ; `git update-ref refs/baselines/horizon-14 $(git commit-tree $TREE -m 'baseline horizon-14')` ; `rm -f $IDX`. Never use git stash, reset or clean. The uncommitted changes under docs/roadmaps/ are outside `src tools` and must not be touched.
- Create src/domain/screen/screenshot-file-name.ts exporting `screenshotFileName(address: DeviceId, capturedAtMs: number, attempt = 1): string`. `address` is `BootedDevice.address` (the adb serial such as `emulator-5554`): it is always defined, whereas `name` can be undefined while an emulator starts, and the spec's example names files by serial. `capturedAtMs` is epoch milliseconds, the same shape as the `now: () => number` function main.ts already has.
- Rule body: replace every character of `address` outside `A-Z a-z 0-9 _ -` with `_` (so `.`, `..`, `.hidden` and `a:b` become `_`, `__`, `_hidden`, `a_b`); format the time in UTC with one-second precision from `new Date(capturedAtMs).toISOString()` as `YYYYMMDD` and `HHMMSS`; when `attempt` is 2 or more append `-<attempt>` before `.png` (used by the file store when a name is already taken). Result examples: `emulator-5554-20260101-120000.png`, `emulator-5554-20260101-120000-2.png`.
- The file imports only `DeviceId` as a type from `../device/device-id.js`. It must not import node:fs, node:path, node:os or anything from other layers.
- Create src/domain/screen/screenshot-file-name.test.ts (vitest, no fake timers; pass `Date.UTC(2026, 0, 1, 12, 0, 0)`). Build inputs with the real `DeviceId.parse` for `emulator-5554`, `.`, `..`, `.hidden`, `a:b`, `a.b`, `Medium_Phone_API_36.1`. Assert for each: exact expected name; no `/` or `\`; does not start with `.`; ends with `.png`; is not `.` or `..`. Also assert the exact spec example string, the `-2` attempt suffix, that attempt 1 has no suffix, and that a time given just before a UTC midnight formats in UTC (not local time).
- Known gap to record, not build: DeviceId has no length limit, so a very long address could exceed the 255-byte file name limit; the file store will report that as a write failure.
- GLOSSARY.md: add a `**Screenshot file name**` entry in the existing format (`**Term**:` one sentence, then `_Avoid_:`), stating it is the server-chosen single-segment name `<device address>-<YYYYMMDD>-<HHMMSS>.png` in UTC.
- decisions.md: append horizon-14 lines (each 240 characters or fewer) for: name uses `device.address`; UTC one-second format; unsafe characters replaced with `_`, not rejected or encoded; rule lives in src/domain/screen/; `-N` attempt suffix.
- Checks: `npm run check` is green with no emulator running. Domain purity (lint does NOT ban node:path or node:os in the domain, so check it explicitly): `grep -rnE "from ['\"](node:)?(fs|fs/promises|path|os|child_process)['\"]" src/domain` prints nothing. Unchanged-code check: `git add -N -- src tools && git diff --name-status refs/baselines/horizon-14 -- src tools` lists exactly two rows, both `A`: the two new files.

**Files / areas**

- `src/domain/screen/screenshot-file-name.ts`
- `src/domain/screen/screenshot-file-name.test.ts`
- `GLOSSARY.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Every legal Device address yields one safe path segment** — src/domain/screen/screenshot-file-name.test.ts builds inputs with the real `DeviceId.parse` (not a cast) for `emulator-5554`, `.`, `..`, `.hidden`, `a:b`, `a.b`, `Medium_Phone_API_36.1` and asserts the exact full name for each (e.g. `..` gives `__-20260101-120000.png`, `a:b` gives `a_b-20260101-120000.png`, `Medium_Phone_API_36.1` gives `Medium_Phone_API_36_1-20260101-120000.png`).
- **Time part is UTC, one-second precision, independent of the machine's time zone** — `TZ=America/Los_Angeles npx vitest run src/domain/screen/screenshot-file-name.test.ts` and `TZ=Pacific/Kiritimati npx vitest run src/domain/screen/screenshot-file-name.test.ts` both pass.
- **Exact spec shape and attempt suffix placement** — The test asserts `screenshotFileName(DeviceId.parse('emulator-5554'), Date.UTC(2026, 0, 1, 12, 0, 0))` equals exactly `emulator-5554-20260101-120000.png`.
- **Domain layer stays pure and the horizon-14 baseline is real** — `grep -rnE "from ['\"](node:)?(fs|fs/promises|path|os|child_process)['\"]" src/domain` prints nothing (lint does not ban node:path or node:os in the domain, so this is a separate check).
- **Glossary and decisions state the rule in a form a later horizon can rely on** — GLOSSARY.md has an entry starting `**Screenshot file name**:` with one sentence that includes the pattern `<device address>-<YYYYMMDD>-<HHMMSS>.png`, the words UTC and single segment (or equivalent 'one path segment'), followed by an `_Avoid_:` line like its neighbours.

**Done when** — src/domain/screen/screenshot-file-name.ts exports `screenshotFileName`, and its test file passes under `npm run check`, proving every produced Screenshot file name is one safe path segment ending in `.png`. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: the new domain file and its test import only src/domain modules and vitest; no fs, child_process or other-layer import. node:path and node:os are not lint-banned, so their absence is proven by the explicit grep command in `changes`; eslint.config.js is not edited.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

#### `hostile-address-single-segment` — Every legal Device address yields one safe path segment (minScore 7)

Rule: For any address DeviceId.parse accepts, screenshotFileName returns a name with no path separator, no leading dot, not `.` or `..`, ending `.png`. 8 = all seven named addresses asserted with exact expected names plus the four safety assertions each; 10 = additionally a test proves the property for every character DeviceId allows (not just the seven samples); 7 = acceptable.

Pass criteria:
- src/domain/screen/screenshot-file-name.test.ts builds inputs with the real `DeviceId.parse` (not a cast) for `emulator-5554`, `.`, `..`, `.hidden`, `a:b`, `a.b`, `Medium_Phone_API_36.1` and asserts the exact full name for each (e.g. `..` gives `__-20260101-120000.png`, `a:b` gives `a_b-20260101-120000.png`, `Medium_Phone_API_36.1` gives `Medium_Phone_API_36_1-20260101-120000.png`).
- For each of those seven inputs the test asserts all of: contains no `/` and no `\`, does not start with `.`, ends with `.png`, is not `.` and not `..`.
- Reading screenshot-file-name.ts, the replacement is an allow-list (anything outside `A-Z a-z 0-9 _ -` becomes `_`, one `_` per character), not a deny-list of specific bad characters.
- For a 10: one test loops over every character in DeviceId's allowed set (`A-Z a-z 0-9 . _ : -`) or a generated set of addresses and asserts the result matches `/^[A-Za-z0-9_-]+-\d{8}-\d{6}(-\d+)?\.png$/`.

Failure examples:
- The rule replaces `..` as a unit or collapses runs (`..` becomes `_`), so `.` and `..` map to the same file name and the exact-name assertion for `..` (`__`) was quietly changed to match.
- A deny-list replaces only `.`, `/` and `:`; it passes the seven samples but nothing proves a future DeviceId character would be caught.
- Test inputs are written as `'..' as DeviceId` instead of `DeviceId.parse('..')`, so the test would not notice if DeviceId rejected the value.
- Only the exact-name assertion is made; the separator / leading-dot / `.png` assertions are skipped as 'implied'.

#### `utc-second-precision` — Time part is UTC, one-second precision, independent of the machine's time zone (minScore 7)

Rule: The `YYYYMMDD-HHMMSS` part is derived from UTC and truncated to the second regardless of the host time zone. 8 = a just-before-UTC-midnight test exists and the suite passes under a non-UTC TZ; 10 = also a sub-second input (e.g. `...999` ms) is asserted to truncate, not round; 7 = acceptable.

Pass criteria:
- `TZ=America/Los_Angeles npx vitest run src/domain/screen/screenshot-file-name.test.ts` and `TZ=Pacific/Kiritimati npx vitest run src/domain/screen/screenshot-file-name.test.ts` both pass.
- The test file has a case using a time one second (or less) before a UTC midnight, e.g. `Date.UTC(2026, 0, 1, 23, 59, 59)`, asserting the name contains `20260101-235959`.
- `grep -nE 'getHours|getDate\(|getMonth|getFullYear|getMinutes|getSeconds|toLocale' src/domain/screen/screenshot-file-name.ts` prints nothing (no local-time getters).
- The test file uses no fake timers (`grep -n 'useFakeTimers' src/domain/screen/screenshot-file-name.test.ts` prints nothing) and passes times as literal `Date.UTC(...)` values.
- For a 10: a case passes `Date.UTC(2026, 0, 1, 12, 0, 0) + 999` and asserts the name still contains `120000`.

Failure examples:
- Local getters (`getHours()`) are used; the suite is green on a UTC CI machine and on the author's machine only because the chosen midnight case happens to fall on the same local date.
- The 'midnight' case uses 12:00 UTC on a different day, so it never crosses a date boundary in any time zone and proves nothing.
- Milliseconds are rounded, so 12:00:00.999 becomes `120001`.

#### `exact-shape-and-attempt-suffix` — Exact spec shape and attempt suffix placement (minScore 7)

Rule: The name is exactly `<address>-<YYYYMMDD>-<HHMMSS>.png`, with `-<attempt>` inserted before `.png` only when attempt is 2 or more. 8 = spec example, default attempt, explicit attempt 1 and attempt 2 all asserted by exact string; 10 = also a higher attempt (e.g. 5) asserted and the signature matches the plan exactly; 7 = acceptable.

Pass criteria:
- The test asserts `screenshotFileName(DeviceId.parse('emulator-5554'), Date.UTC(2026, 0, 1, 12, 0, 0))` equals exactly `emulator-5554-20260101-120000.png`.
- The test asserts attempt `2` gives exactly `emulator-5554-20260101-120000-2.png`, and that both the omitted attempt and an explicit `1` give the un-suffixed name.
- The exported signature in screenshot-file-name.ts is `screenshotFileName(address: DeviceId, capturedAtMs: number, attempt = 1): string` (first parameter typed `DeviceId`, not `string` and not `BootedDevice`).

Failure examples:
- Attempt 1 is only tested through the default parameter; an explicit `1` produces `-1.png` and nobody notices.
- The suffix is appended after the extension (`...120000.png-2`) and the test uses `toContain('-2')`.
- The function takes a `BootedDevice` or a plain `string`, so the file store later has to convert or loses the DeviceId guarantee.

#### `domain-purity-and-baseline` — Domain layer stays pure and the horizon-14 baseline is real (minScore 7)

Rule: The rule is a pure domain function (time and address come in as arguments, nothing from Node's file/OS modules or other layers) and the horizon-14 baseline ref was taken before the new files existed. 8 = both greps empty and the baseline diff shows exactly the two added files; 10 = also the DeviceId import is `import type` and the file has no other import at all; 7 = acceptable.

Pass criteria:
- `grep -rnE "from ['\"](node:)?(fs|fs/promises|path|os|child_process)['\"]" src/domain` prints nothing (lint does not ban node:path or node:os in the domain, so this is a separate check).
- `grep -nE 'Date\.now\(|new Date\(\)' src/domain/screen/screenshot-file-name.ts` prints nothing (the function never reads the clock itself).
- `git rev-parse --verify refs/baselines/horizon-14` prints a commit hash, and `git for-each-ref refs/baselines` still lists horizon-09 to horizon-13.
- `git add -N -- src tools && git diff --name-status refs/baselines/horizon-14 -- src tools` prints exactly two rows, both `A`: `src/domain/screen/screenshot-file-name.ts` and `src/domain/screen/screenshot-file-name.test.ts`.
- The only import line in screenshot-file-name.ts is a type import of `DeviceId` from `../device/device-id.js`.

Failure examples:
- `node:path` is imported to call `basename()` as an extra safety net; lint is green because it does not ban node:path, but the domain now depends on Node.
- The baseline was taken after the new file was created, so the name-status diff shows zero or one row instead of two `A` rows.
- The function defaults `capturedAtMs` to `Date.now()` 'for convenience', making it impure.
- The baseline was produced with `git stash`, touching the uncommitted files under docs/roadmaps/.

#### `name-rule-recorded` — Glossary and decisions state the rule in a form a later horizon can rely on (minScore 7)

Rule: GLOSSARY.md and decisions.md record the name rule and its known gap in the project's existing formats. 8 = glossary entry in format, all five decisions present, long-address gap recorded, all lines within 240 characters; 10 = each decision line also says why (e.g. why `address` not `name`); 7 = acceptable.

Pass criteria:
- GLOSSARY.md has an entry starting `**Screenshot file name**:` with one sentence that includes the pattern `<device address>-<YYYYMMDD>-<HHMMSS>.png`, the words UTC and single segment (or equivalent 'one path segment'), followed by an `_Avoid_:` line like its neighbours.
- docs/roadmaps/emulator-mcp/decisions.md has horizon-14 lines covering each of: name uses `device.address`; UTC one-second format; unsafe characters replaced with `_` (not rejected or encoded); rule lives in `src/domain/screen/`; the `-N` attempt suffix.
- A horizon-14 line records the known gap: DeviceId has no length limit, so a very long address can exceed the 255-byte file name limit and will surface as a write failure.
- `git diff -- docs/roadmaps/emulator-mcp/decisions.md | grep '^+' | awk 'length > 241'` prints nothing (each added line is 240 characters or fewer).

Failure examples:
- The glossary entry omits `_Avoid_:` or says 'local time', contradicting the rule.
- The five decisions are merged into one 400-character line.
- The long-address gap is 'fixed' by adding truncation code instead of being recorded, or is not mentioned anywhere.

Healer hint: Most likely the time part is built from local-time getters or the baseline ref was taken after the files were created; switch to slicing `new Date(ms).toISOString()` and, if the baseline is wrong, delete the ref and retake it from a tree without the two new files using the temporary-index recipe.

</details>

### Phase 2 — Add the Screenshot file store

Technical ID: `file-screenshot-store` · Device Automation · infrastructure layer · medium blast radius (how much of the code a mistake here could affect)

**Goal** — Add the server's first file-writing code: a store that saves Screenshot bytes as a new file inside the `screenshots` subfolder of the Artifacts Directory, refuses to write into an unsafe existing folder, and reports the saved path and size, behind the existing Screenshot Store interface. src/infrastructure/artifact/file-screenshot-store.ts exports `FileScreenshotStore`, and its test file passes under `npm run check`, covering success under the `screenshots` subfolder, name collision without overwrite, refusal of an unsafe folder with nothing written, and a write failure reported as COMMAND_FAILED with a file-write hint.

**Why** — Horizon 13 defined the Screenshot Store interface (`ScreenshotStore.save(device, png)`) and the Take Screenshot use case that calls it, but nothing implements it, so a Screenshot cannot yet be saved. The store must never overwrite an earlier Screenshot and must turn any file-system failure into the project's normal error shape with a hint that says a file write failed, because otherwise the agent sees a raw Node error with no hint. The system temp folder is shared by every user of the computer, so the store must also refuse a folder that another user could have planted or can read, instead of writing Screenshots into it.

**Changes**

- Create the new folder src/infrastructure/artifact/ with file-screenshot-store.ts exporting `interface FileScreenshotStoreDeps { readonly artifactsDirectory: string; readonly now: () => number; }` and `class FileScreenshotStore implements ScreenshotStore` with `constructor(private readonly deps: FileScreenshotStoreDeps)`. `now` returns epoch milliseconds (the project's existing clock convention; there is no Clock type and none is added). Do not edit any horizon-13 file.
- `async save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot>`: read `this.deps.now()` once; make the two folders ready and safe, in this order, as the FOLDER SAFETY step describes: first `artifactsDirectory`, then `join(artifactsDirectory, SCREENSHOTS_SUBFOLDER)`; then for `attempt` 1 to 5: build `join(artifactsDirectory, SCREENSHOTS_SUBFOLDER, screenshotFileName(device.address, capturedAtMs, attempt))` and `await writeFile(path, png, { flag: 'wx' })` (`wx` = fail if the file exists, so nothing is ever overwritten; `wx` also refuses to write through a symbolic link planted at the target file name, because a link at that name counts as an existing file and gives EEXIST); on success return `{ path, sizeBytes: png.byteLength }`; on an error whose `code` is `'EEXIST'` try the next attempt.
- FOLDER LAYOUT DECISION (state in decisions.md): files are written in a `screenshots/` subfolder of the Artifacts Directory (`<system temp>/emulator-mcp/screenshots/<name>.png`), matching spec section 24, NOT flat. The user chose the subfolder at the horizon-14 preview. The Artifacts Directory itself stays `<system temp>/emulator-mcp`, as the settled horizon-13 decision says; the file store owns the fixed subfolder name as a module constant `const SCREENSHOTS_SUBFOLDER = 'screenshots';` and joins it. The store therefore joins exactly two segments onto the folder it is given: the constant subfolder name and one file name.
- FOLDER SAFETY (user choice at the horizon-14 preview; state in decisions.md): the store refuses to write into an unsafe existing folder and does NOT repair permissions. For each of the two folders, the Artifacts Directory first and its `screenshots` subfolder second: `await mkdir(folder, { mode: 0o700 })` (non-recursive; an `'EEXIST'` error from this mkdir means the folder is already there and is ignored), then `await lstat(folder)` and require (1) it is a real directory, not a symbolic link (test `isSymbolicLink()` first, then `isDirectory()`); (2) on platforms where `process.getuid` exists, `stat.uid === process.getuid()`; (3) `(stat.mode & 0o077) === 0` (no access for group or others). The Artifacts Directory must pass all checks before the subfolder is created. The parent of the Artifacts Directory is the system temp folder, which is assumed to exist because the operating system provides it; it is not created and not checked, and if it is missing the mkdir fails and is reported as a normal write failure. `lstat` looks only at the last segment of the path, so a system temp folder that itself sits behind a symbolic link (macOS `/var`) is not refused. Put the three checks in one exported pure function, `folderSafetyProblem(facts: { isSymbolicLink(): boolean; isDirectory(): boolean; uid: number; mode: number }, currentUid: number | undefined): string | undefined`, which returns the name of the first failed check or `undefined` when the folder is safe; the store calls it with `process.getuid?.()`. If a check fails, throw `new DomainError('COMMAND_FAILED', <message naming the folder and which check failed>, <the folder-safety hint>)` and write nothing.
- Error mapping: wrap the mkdir, lstat and write in try/catch; any failure other than EEXIST, and running out of the 5 attempts, throws `new DomainError('COMMAND_FAILED', <message naming the path and the Node error code/message>, 'Saving the Screenshot file failed: this was a file write on the computer running the server, not an adb command. Check that the folder exists, is writable and has free space, then retry.')`. The folder-safety hint is the same text extended with one sentence: 'The folder must be a real folder (not a symbolic link) owned by the current user with permissions 700; remove or fix it, then retry.' A folder-safety DomainError must leave `save` unchanged: the catch re-throws any `DomainError` as it is instead of wrapping it again. No new error code. Narrow the caught `unknown` before reading `.code` (for example `error instanceof Error && 'code' in error`), or type-checked lint fails.
- Imports allowed: `lstat`, `mkdir`, `writeFile` from node:fs/promises, `join` from node:path, and src/domain modules (`ScreenshotStore`, `SavedScreenshot`, `BootedDevice`, `screenshotFileName`, `DomainError`). Nothing from src/interface or src/application. No console output. Use single quotes and explicit `.js` import extensions.
- Create file-screenshot-store.test.ts. Each test makes its own folder with `await mkdtemp(join(tmpdir(), 'file-screenshot-store-'))` and removes it in `afterEach` with `await rm(dir, { recursive: true, force: true })`; inject a fixed `now` (no fake timers, no wall clock). Cases: (1) success: folder `<tmp>/emulator-mcp` does not exist beforehand, save returns path `<that folder>/screenshots/emulator-5554-20260101-120000.png`, the file's bytes equal the input and `stat.size === sizeBytes`; (2) both created folders, `<tmp>/emulator-mcp` and its `screenshots` subfolder, have mode 0o700 (`stat.mode & 0o777`); (3) collision: two saves with the same `now` give a second path ending `-2.png` and the first file is unchanged; (4) all five names already present: the test first makes both folders safe itself (either by one prior successful save, or by `mkdir` followed by an explicit `chmod` to 0o700 on the Artifacts Directory and on its `screenshots` subfolder, so the process umask does not matter), then pre-creates the five file names (attempts 1 to 5) for the fixed `now`; save rejects with `{ code: 'COMMAND_FAILED', hint: expect.stringContaining('file write') }` and the hint also satisfies `expect.not.stringContaining('permissions 700')`, which proves the five-attempt limit was reached rather than a folder-safety refusal; (5) write failure: pass an `artifactsDirectory` whose parent is a regular file, expect `rejects.toMatchObject({ code: 'COMMAND_FAILED', hint: expect.stringContaining('file write') })`; (6) a device address of `..` writes inside the folder (the returned path's parent folder equals the given folder's `screenshots` subfolder). Await every fs promise.
- Folder-safety tests in the same file, each in its own mkdtemp folder: (7) the `screenshots` subfolder already exists with mode 0o755 inside a 0o700 Artifacts Directory (create it, then `chmod` it explicitly so the process umask does not matter): rejects with `{ code: 'COMMAND_FAILED', hint: expect.stringContaining('permissions 700') }`, `readdir` of the subfolder is empty and its mode is still 0o755 (not repaired); (8) the Artifacts Directory itself already exists with mode 0o755: rejects the same way and no `screenshots` subfolder was created inside it; (9) the Artifacts Directory path is a symbolic link to another 0o700 directory: rejects the same way and the link's target directory stays empty; (10) a folder owned by another user cannot be created without root, so ownership is covered at unit level only: call `folderSafetyProblem` with a hand-made facts object whose `uid` differs from `currentUid` and expect the ownership problem, with `currentUid` `undefined` and the same facts expect `undefined`, and with a safe facts object expect `undefined`.
- GLOSSARY.md: add `**Artifacts Directory**` (the single host folder, system temp folder plus `emulator-mcp`, under which the server writes every file it produces, each kind in its own fixed subfolder — Screenshots in `screenshots`; already used by the Take Screenshot entry but undefined) and `**Screenshot Store**` entries in the existing format.
- blockers.md: mark as resolved by the refuse-unsafe-folder decision the one horizon-13 question it answers, by quoting it: 'folder already exists with wider permissions or another owner' (the store checks owner and mode of both folders and refuses instead of writing). blockers.md has no existing question about a symbolic link planted inside the Artifacts Directory (its only symbolic-link line is the macOS `/var` to `/private/var` question, which the smoke phase handles and this phase leaves untouched), so add one new horizon-14 line, already marked resolved, stating that a symbolic link in place of either folder is refused by the lstat check and a link at the target file name by the `wx` flag. Keep as recorded known gaps: 'partial .png left after a mid-write failure' (not removed) and a very long Device address failing as a write failure. Add one open-question line: on Windows Node reports no POSIX permission bits, so check (3) may refuse every folder there; not examined in this horizon.
- decisions.md: append horizon-14 lines for the `screenshots` subfolder layout (user choice at the horizon-14 preview, spec section 24), no-overwrite with at most 5 attempts, the store itself throwing DomainError COMMAND_FAILED with a file-write hint, both folders created with mode 0o700, and the refuse-unsafe-folder rule: before writing, each of the two folders must be a real directory (not a symbolic link), owned by the current user, with no group or other access; otherwise COMMAND_FAILED, nothing written, permissions never repaired.
- Checks: `npm run check` green with no emulator running. Domain purity grep from the first phase still prints nothing. `git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools` shows 0 in the deleted column on every row, and `--name-status` shows only `A` rows: the two files of the first phase plus this phase's two new files.

**Files / areas**

- `src/infrastructure/artifact/file-screenshot-store.ts`
- `src/infrastructure/artifact/file-screenshot-store.test.ts`
- `GLOSSARY.md`
- `docs/roadmaps/emulator-mcp/blockers.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Writes land only in `<dir>/screenshots`, never overwrite, and the result is truthful** — file-screenshot-store.ts writes with `writeFile(path, png, { flag: 'wx' })`; `grep -nE 'existsSync|access\(|\bstat\(' src/infrastructure/artifact/file-screenshot-store.ts` shows no exists-then-write check deciding the name.
- **Unsafe existing folder is refused, nothing written, permissions untouched** — file-screenshot-store.ts uses `lstat` (not `stat`) on each folder and non-recursive `mkdir(folder, { mode: 0o700 })`; `grep -nE 'recursive: *true|chmod' src/infrastructure/artifact/file-screenshot-store.ts` prints nothing.
- **Every file-system failure reaches the agent as COMMAND_FAILED with the right hint** — Test: an `artifactsDirectory` whose parent is a regular file rejects with `toMatchObject({ code: 'COMMAND_FAILED', hint: expect.stringContaining('file write') })`.
- **Infrastructure boundaries held; tests never touch the real Artifacts Directory** — `grep -nE "from '" src/infrastructure/artifact/file-screenshot-store.ts` lists only `node:fs/promises`, `node:path` and paths under `../../domain/`; nothing from `application` or `interface` (lint blocks only `interface`, so check `application` by eye).
- **Project memory closes exactly the questions this store answers** — GLOSSARY.md has `**Artifacts Directory**:` (system temp folder plus `emulator-mcp`, one fixed subfolder per kind of file, Screenshots in `screenshots`) and `**Screenshot Store**:` entries, each with an `_Avoid_:` line.

**Done when** — src/infrastructure/artifact/file-screenshot-store.ts exports `FileScreenshotStore`, and its test file passes under `npm run check`, covering success under the `screenshots` subfolder, name collision without overwrite, refusal of an unsafe folder with nothing written, and a write failure reported as COMMAND_FAILED with a file-write hint. Every check under *How to verify* passes its bar.

**Depends on** — Add the Screenshot file name rule

**Guards**

- g3: the store and its test import only node:fs/promises, node:path, node:os (test only), vitest and src/domain modules; nothing from src/interface.
- g1: no file under src/domain is edited in this phase; the domain purity grep is re-run to show it.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

#### `confined-write-never-overwrites` — Writes land only in `<dir>/screenshots`, never overwrite, and the result is truthful (minScore 7)

Rule: Every save creates a brand-new file directly inside the `screenshots` subfolder of the given folder using an atomic create-or-fail write, and returns that file's real path and size. 8 = wx write, one clock read per save, collision, five-name exhaustion, `..` address and size/bytes equality all tested; 10 = the collision test also proves the first file's bytes are byte-for-byte unchanged and a test proves a symbolic link planted at the target file name is not written through; 7 = acceptable.

Pass criteria:
- file-screenshot-store.ts writes with `writeFile(path, png, { flag: 'wx' })`; `grep -nE 'existsSync|access\(|\bstat\(' src/infrastructure/artifact/file-screenshot-store.ts` shows no exists-then-write check deciding the name.
- `this.deps.now()` is called exactly once per `save` (outside the attempt loop), and the loop runs attempts 1 to 5.
- The test file has a success case where `<tmp>/emulator-mcp` does not exist beforehand and the returned path equals `<that folder>/screenshots/emulator-5554-20260101-120000.png`, the file's bytes equal the input, and `stat.size === sizeBytes`.
- A collision case saves twice with the same fixed `now`: the second path ends `-2.png` and the first file's content is re-read and still equals the first input (use different bytes for the two saves).
- An exhaustion case first makes both folders safe (one prior successful save, or `mkdir` plus an explicit `chmod` to 0o700 on the Artifacts Directory and its `screenshots` subfolder), pre-creates all five names and expects rejection with `code: 'COMMAND_FAILED'`, a hint containing `file write` and a hint that does NOT contain `permissions 700` (so a folder-safety refusal cannot satisfy it); a `..` address case asserts `dirname(returned path)` equals `<given folder>/screenshots`.
- For a 10: a case plants a symbolic link at the first target file name pointing to a file elsewhere, and asserts the link target's content is unchanged after save.

Failure examples:
- The store checks `existsSync(path)` and then writes with the default flag; tests pass but two concurrent saves can overwrite each other.
- `now()` is read inside the loop; with a real clock in main.ts the retry silently picks a new second, and the collision test only passes because the fake clock is fixed.
- The collision test saves the same bytes twice, so an overwrite of the first file would go unnoticed.
- `sizeBytes` is taken from `png.length` on a value typed loosely, or the returned path omits the `screenshots` segment while the file is written with it.

#### `unsafe-folder-refused-not-repaired` — Unsafe existing folder is refused, nothing written, permissions untouched (minScore 7)

Rule: Before any file is written, the Artifacts Directory and then its `screenshots` subfolder must each be a real directory (not a symbolic link), owned by the current user where uid exists, with no group/other access; otherwise save rejects, writes nothing and repairs nothing. 8 = cases 7 to 10 from the plan present with nothing-written and mode-unchanged assertions; 10 = `folderSafetyProblem` is also unit-tested for each of the three checks separately including the symlink-before-directory order; 7 = acceptable.

Pass criteria:
- file-screenshot-store.ts uses `lstat` (not `stat`) on each folder and non-recursive `mkdir(folder, { mode: 0o700 })`; `grep -nE 'recursive: *true|chmod' src/infrastructure/artifact/file-screenshot-store.ts` prints nothing.
- `folderSafetyProblem(facts, currentUid)` is exported, contains no fs call, tests `isSymbolicLink()` before `isDirectory()`, and uses `(mode & 0o077) === 0` for the permission check.
- Test: `screenshots` subfolder pre-created and explicitly `chmod`-ed to 0o755 inside a 0o700 Artifacts Directory rejects with `code: 'COMMAND_FAILED'` and a hint containing `permissions 700`; afterwards `readdir` of the subfolder is empty and its mode is still 0o755.
- Test: Artifacts Directory itself at 0o755 rejects the same way and no `screenshots` subfolder exists inside it afterwards (proves the first folder is checked before the second is created).
- Test: Artifacts Directory path is a symbolic link to a 0o700 directory: rejects, and the link's target directory is still empty.
- Test: `folderSafetyProblem` with facts whose `uid` differs from `currentUid` returns the ownership problem; the same facts with `currentUid` `undefined` return `undefined`; safe facts return `undefined`.
- A separate test asserts both folders created by a fresh save have `stat.mode & 0o777` equal to 0o700.

Failure examples:
- `stat` is used instead of `lstat`, so the symlinked Artifacts Directory passes the check and the Screenshot is written into the link's target.
- `mkdir(..., { recursive: true })` creates both folders in one call, so the subfolder exists inside an unsafe parent before the parent is checked.
- The store 'helpfully' calls `chmod(folder, 0o700)` on a 0o755 folder and proceeds; the test asserts only the rejection and not that the mode is still 0o755.
- The 0o755 test folder is made with `mkdir(dir, { mode: 0o755 })` without an explicit `chmod`, so under a 077 umask the folder is actually 0o700 and the test fails or passes for the wrong reason.
- The ownership check is skipped by comparing against `process.getuid()` directly, which throws on platforms where it is undefined.

#### `failure-shape-and-hint-fidelity` — Every file-system failure reaches the agent as COMMAND_FAILED with the right hint (minScore 7)

Rule: Any failure of mkdir, lstat or write (other than the handled EEXIST cases) and running out of attempts surfaces as `DomainError('COMMAND_FAILED', ...)` whose hint says a file write failed; a folder-safety refusal keeps its own longer hint and is not wrapped a second time. 8 = write-failure and folder-safety hints both asserted by substring and the catch re-throws DomainError unchanged; 10 = the message is also asserted to name the path and the Node error code, and no raw Node error can escape from any of the three fs calls; 7 = acceptable.

Pass criteria:
- Test: an `artifactsDirectory` whose parent is a regular file rejects with `toMatchObject({ code: 'COMMAND_FAILED', hint: expect.stringContaining('file write') })`.
- The folder-safety tests assert the hint contains `permissions 700`, and in the source the catch block re-throws when `error instanceof DomainError` before any wrapping.
- In the source, the mkdir calls, the lstat calls and the writeFile call are all inside the try/catch (not only the write).
- The caught value is narrowed before `.code` is read (e.g. `error instanceof Error && 'code' in error`); there is no `as any` or `eslint-disable` in the file (`grep -nE 'as any|eslint-disable' src/infrastructure/artifact/file-screenshot-store.ts` prints nothing).
- `grep -n "new DomainError('" src/infrastructure/artifact/file-screenshot-store.ts` shows only the code `COMMAND_FAILED` (no new error code).
- For a 10: a test asserts the rejection's `message` contains the folder or file path and the Node code (e.g. `ENOTDIR`).

Failure examples:
- Only `writeFile` is wrapped; a failing `mkdir` rejects with a raw `ENOTDIR` error, which the application layer turns into COMMAND_FAILED with no hint.
- A catch-all wraps the folder-safety DomainError again, so the agent sees the generic file-write hint and the `permissions 700` sentence is lost; the test checks only `code`.
- The five-attempts-exhausted path throws a plain `Error('too many collisions')`.
- EEXIST from `mkdir` on an already-present folder is treated as a failure, so the second save in a session always fails.

#### `infrastructure-layer-and-test-isolation` — Infrastructure boundaries held; tests never touch the real Artifacts Directory (minScore 7)

Rule: The store depends only on Node fs/path and src/domain, the domain and all horizon-13 files are untouched, and the tests work only inside their own temporary folders. 8 = import and diff checks clean, per-test mkdtemp with cleanup; 10 = also running the test file leaves `<system temp>/emulator-mcp` exactly as it was (the store's folder is always injected) and every fs promise in the tests is awaited; 7 = acceptable.

Pass criteria:
- `grep -nE "from '" src/infrastructure/artifact/file-screenshot-store.ts` lists only `node:fs/promises`, `node:path` and paths under `../../domain/`; nothing from `application` or `interface` (lint blocks only `interface`, so check `application` by eye).
- `grep -rnE "from ['\"](node:)?(fs|fs/promises|path|os|child_process)['\"]" src/domain` still prints nothing.
- `git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools` shows 0 in the deleted column on every row, and `git diff --name-status refs/baselines/horizon-14 -- src tools` shows exactly four rows, all `A` (the two files of the first phase and `src/infrastructure/artifact/file-screenshot-store.ts` plus its test).
- Each test creates its folder with `mkdtemp(join(tmpdir(), 'file-screenshot-store-'))` and an `afterEach` removes it with `rm(dir, { recursive: true, force: true })`; `grep -nE 'useFakeTimers|Date\.now' src/infrastructure/artifact/file-screenshot-store.test.ts` prints nothing.
- `grep -nE 'tmpdir|process\.env' src/infrastructure/artifact/file-screenshot-store.ts` prints nothing (the store never decides the folder location itself).
- The constant `SCREENSHOTS_SUBFOLDER = 'screenshots'` is defined once in the store and is the only place the subfolder name appears in non-test source (`grep -rn "'screenshots'" src --include='*.ts' | grep -v '\.test\.ts'` prints one line).

Failure examples:
- The store imports `toToolResult` or a type from `src/application` for convenience; lint is green because only `interface` is banned for infrastructure.
- `screenshot-store.ts` in the domain is edited to add a field (for example `fileName`) to `SavedScreenshot`, showing as an `M` row.
- The store falls back to `tmpdir()` when `artifactsDirectory` is empty, so a mis-wired test writes into the real `<system temp>/emulator-mcp`.
- A test forgets `await` on `rm` or `chmod`, giving an order-dependent failure on a slower machine.

#### `store-decisions-and-blockers-recorded` — Project memory closes exactly the questions this store answers (minScore 7)

Rule: GLOSSARY.md, blockers.md and decisions.md state what was decided and which earlier questions are now answered or still open, without over-claiming. 8 = both glossary entries, all listed decisions, one blocker resolved by quotation, one new resolved line about symbolic links, two gaps kept, Windows question added; 10 = the resolved blocker line and the new resolved line each also name the mechanism (lstat owner/mode check, `wx` flag) so a reader need not open the code; 7 = acceptable.

Pass criteria:
- GLOSSARY.md has `**Artifacts Directory**:` (system temp folder plus `emulator-mcp`, one fixed subfolder per kind of file, Screenshots in `screenshots`) and `**Screenshot Store**:` entries, each with an `_Avoid_:` line.
- blockers.md marks as resolved, quoting the original wording, the horizon-13 question containing 'folder already exists with wider permissions or another owner'; and it has one new horizon-14 line, already marked resolved, stating that a symbolic link in place of either folder is refused by the lstat check and a link at the target file name by the `wx` flag. The existing macOS `/var` to `/private/var` line is not marked in this phase.
- blockers.md still lists as known gaps: 'partial .png left after a mid-write failure' and a very long Device address failing as a write failure; and has one new open-question line about Windows reporting no POSIX permission bits.
- decisions.md has horizon-14 lines for: the `screenshots` subfolder layout (user choice at the horizon-14 preview, spec section 24); no overwrite with at most 5 attempts; the store throwing DomainError COMMAND_FAILED with a file-write hint; both folders created with mode 0o700; the refuse-unsafe-folder rule (never repaired).
- `git diff -- docs/roadmaps/emulator-mcp/decisions.md docs/roadmaps/emulator-mcp/blockers.md | grep '^+' | awk 'length > 241'` prints nothing.

Failure examples:
- The partial-file and long-address gaps are deleted or marked resolved along with the answered permissions-or-owner question.
- The new resolved symbolic-link line does not say that a link at the file name is covered by the `wx` flag while a link in place of a folder is covered by the lstat check, or the macOS `/var` to `/private/var` question is marked resolved here although it belongs to the smoke phase.
- The Artifacts Directory glossary entry describes it as `<system temp>/emulator-mcp/screenshots`, contradicting the horizon-13 decision that the directory itself is `<system temp>/emulator-mcp`.

Healer hint: Most likely a folder-safety test fails or passes for the wrong reason because the pre-made folder's mode depends on the process umask or the DomainError is re-wrapped; add an explicit `chmod` after creating the test folder and make the catch re-throw any `DomainError` unchanged before wrapping.

</details>

### Phase 3 — Add the screenshot Tool definition

Technical ID: `screenshot-tool-definition` · Device Automation · interface layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Define `screen_screenshot` as the fourteenth Tool (a named operation an agent can call over MCP) in its own group file, with its input schema, description and tests, without yet connecting it to the running server. src/interface/mcp/screen-tools.ts exports `screenTools`, and tool-definitions.test.ts passes under `npm run check` listing fourteen Tools with `screen_screenshot` last and `device` as its only required argument.

**Why** — Each Tool lives in its own group file so that existing Tools' files stay untouched; the Take Screenshot use case already exists and only needs a Tool definition that passes `{ device }` to it. The shared Tool definitions test pins the full ordered list of Tool names, so adding a Tool forces one known wording change there, which must be named exactly so the 'existing code unchanged' check stays strict.

**Changes**

- Create src/interface/mcp/screen-tools.ts mirroring text-tools.ts: a module constant `SCREEN_SCREENSHOT_DESCRIPTION`; `export interface ScreenToolUseCases { readonly takeScreenshot: Pick<TakeScreenshot, 'execute'>; }`; `export function screenTools(useCases: ScreenToolUseCases): ToolDefinition[]` returning one `defineTool({ name: 'screen_screenshot', description: SCREEN_SCREENSHOT_DESCRIPTION, inputShape: { device: z.string() }, run: (input) => useCases.takeScreenshot.execute({ device: input.device }) })`. There is no Tool title field.
- Description text must tell an agent: it saves a PNG image of a booted Android device's screen to a file on the computer running the server; `device` is the AVD name or adb serial; it returns `{ screenshot: { path, sizeBytes } }` where `path` is under the system temp folder in `emulator-mcp/screenshots`; the server chooses the file name and never overwrites; a secure or black screen still returns a valid image; errors INVALID_ARGUMENT, DEVICE_NOT_FOUND, SCREENSHOT_FAILED (retry), COMMAND_FAILED (including a failed file write or an unsafe folder, see the hint), COMMAND_TIMEOUT, ADB_NOT_FOUND, and DEVICE_NOT_BOOTED on a shut-down or still-booting device — call device_boot, then retry.
- Edit src/interface/mcp/tool-definitions.test.ts with ADDITIONS ONLY except one line. Additions: `import { screenTools } from './screen-tools.js';` (alphabetical, after permission-tools); inside `realDefinitions()` a fake `const takeScreenshot = { execute: vi.fn(() => Promise.resolve({ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3 } })) };` and `...screenTools({ takeScreenshot }),` after the `...textTools({ typeText }),` line; `'screen_screenshot',` after `'ui_type',` in the pinned name list; `expect(requiredArguments(byName(definitions, 'screen_screenshot'))).toEqual(['device']);` after the ui_type line; a row `['screen_screenshot', ['PNG', 'path', 'sizeBytes', 'SCREENSHOT_FAILED', 'DEVICE_NOT_BOOTED', 'device_boot', 'file write', 'emulator-mcp/screenshots']],` in the `it.each` phrase table; a new test `it('hands screen_screenshot its device', ...)`.
- THE ONE SANCTIONED NON-ADDITIVE LINE: the test title `it('lists the thirteen Tools in the order agents see them', () => {` becomes `it('lists the fourteen Tools in the order agents see them', () => {`. Do NOT edit the `return { definitions, bootDevice, getAppInfo, installApp, pressKey, setPermission, typeText };` line of `realDefinitions()`: the new 'hands screen_screenshot its device' test builds its own fake and definitions locally (`const takeScreenshot = { execute: vi.fn(...) }; const definition = byName(screenTools({ takeScreenshot }), 'screen_screenshot');`), calls `definition.run({ device: 'Pixel_9' }, { signal: undefined })`, and asserts `takeScreenshot.execute` was called with `{ device: 'Pixel_9' }` and the result equals the fake's `{ screenshot: { path, sizeBytes } }`.
- Do not touch server.ts, server.test.ts, tool-definition.ts, main.ts or any other group file.
- Checks: `npm run check` green with no emulator running. `git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools` shows deleted = 0 on every row except `src/interface/mcp/tool-definitions.test.ts`, which shows deleted = 1; `git diff refs/baselines/horizon-14 -- src/interface/mcp/tool-definitions.test.ts | grep -E '^-[^-]'` prints exactly the one 'thirteen' title line. `--name-status` shows `A` for screen-tools.ts and for every file added by phases already executed (two after the name rule; four once the file store has also landed, since this phase may run before or after the file store phase), `M` only for tool-definitions.test.ts.

**Files / areas**

- `src/interface/mcp/screen-tools.ts`
- `src/interface/mcp/tool-definitions.test.ts`

**How to verify**

- **Description tells an agent everything it needs and nothing false** — `SCREEN_SCREENSHOT_DESCRIPTION` in src/interface/mcp/screen-tools.ts mentions: PNG image of a booted Android device's screen; saved to a file on the computer running the server; `device` is the AVD name or adb serial; returns `{ screenshot: { path, sizeBytes } }`; path is under the system temp folder in `emulator-mcp/screenshots`; the server chooses the file name and never overwrites; a secure or black screen still returns a valid image.
- **Tool takes only `device` and hands exactly `{ device }` to Take Screenshot** — screen-tools.ts defines `inputShape: { device: z.string() }` with no other key, and `run` is `(input) => useCases.takeScreenshot.execute({ device: input.device })` (not `execute(input)`).
- **Shared test file changed by additions plus exactly one title line** — `git add -N -- src tools && git diff refs/baselines/horizon-14 -- src/interface/mcp/tool-definitions.test.ts | grep -E '^-[^-]'` prints exactly one line: the `it('lists the thirteen Tools in the order agents see them', () => {` title.
- **Group file depends inward only and the server is not yet touched** — `grep -nE "from '" src/interface/mcp/screen-tools.ts` lists only `zod`, `./tool-definition.js` and `../../application/take-screenshot.js`.

**Done when** — src/interface/mcp/screen-tools.ts exports `screenTools`, and tool-definitions.test.ts passes under `npm run check` listing fourteen Tools with `screen_screenshot` last and `device` as its only required argument. Every check under *How to verify* passes its bar.

**Depends on** — Add the Screenshot file name rule

<details><summary>Reference — full rubric (used by execute / verify)</summary>

#### `description-is-a-complete-agent-contract` — Description tells an agent everything it needs and nothing false (minScore 7)

Rule: An agent reading only the `screen_screenshot` description knows what is saved, where, what comes back, that names are server-chosen and never overwritten, and what each error means and how to recover. 8 = every item from the plan's description list present and the phrase-table row pinned; 10 = every one of the seven error codes is also pinned by the phrase table (not only the two the plan lists) and the text reads as plain sentences an agent can act on; 7 = acceptable.

Pass criteria:
- `SCREEN_SCREENSHOT_DESCRIPTION` in src/interface/mcp/screen-tools.ts mentions: PNG image of a booted Android device's screen; saved to a file on the computer running the server; `device` is the AVD name or adb serial; returns `{ screenshot: { path, sizeBytes } }`; path is under the system temp folder in `emulator-mcp/screenshots`; the server chooses the file name and never overwrites; a secure or black screen still returns a valid image.
- The description names all seven error codes: INVALID_ARGUMENT, DEVICE_NOT_FOUND, SCREENSHOT_FAILED (with retry), COMMAND_FAILED (including a failed file write or an unsafe folder, pointing to the hint), COMMAND_TIMEOUT, ADB_NOT_FOUND, DEVICE_NOT_BOOTED (call device_boot, then retry).
- The `it.each` phrase table in src/interface/mcp/tool-definitions.test.ts has the row `['screen_screenshot', ['PNG', 'path', 'sizeBytes', 'SCREENSHOT_FAILED', 'DEVICE_NOT_BOOTED', 'device_boot', 'file write', 'emulator-mcp/screenshots']]` (those eight phrases at minimum).
- The description does not promise anything the Tool cannot do: no mention of returning image bytes/base64, of a caller-chosen path or format, or of iOS.

Failure examples:
- COMMAND_TIMEOUT and ADB_NOT_FOUND are left out because the phrase table does not pin them, so the test is green with an incomplete error list.
- The text says the file is saved 'in the Artifacts Directory' without the literal `emulator-mcp/screenshots` under the system temp folder; the agent cannot find the file.
- The unsafe-folder case is not mentioned under COMMAND_FAILED, so an agent retries forever instead of reading the hint.
- The description is copied from ui_type and still says the Tool 'types text'.

#### `thin-delegation-with-device-only-input` — Tool takes only `device` and hands exactly `{ device }` to Take Screenshot (minScore 7)

Rule: The Tool definition is a thin pass-through: one required string input, one call to the use case with a freshly built `{ device }` object, and the use case's result returned as is. 8 = schema, delegation and result all asserted by the new test built on a local fake; 10 = the test also proves an extra input key is not forwarded (call asserted with strict equality on a run that supplied only `device`, and `run` builds the object rather than passing `input` through); 7 = acceptable.

Pass criteria:
- screen-tools.ts defines `inputShape: { device: z.string() }` with no other key, and `run` is `(input) => useCases.takeScreenshot.execute({ device: input.device })` (not `execute(input)`).
- `ScreenToolUseCases.takeScreenshot` is typed `Pick<TakeScreenshot, 'execute'>` and `screenTools` returns an array with exactly one definition named `screen_screenshot`.
- tool-definitions.test.ts contains `expect(requiredArguments(byName(definitions, 'screen_screenshot'))).toEqual(['device']);`.
- The test `hands screen_screenshot its device` builds its own fake and `screenTools({ takeScreenshot })` locally, calls `definition.run({ device: 'Pixel_9' }, { signal: undefined })`, asserts `takeScreenshot.execute` was called with `{ device: 'Pixel_9' }`, and asserts the returned value equals the fake's `{ screenshot: { path, sizeBytes } }`.
- The pinned ordered name list in the test has `'screen_screenshot'` as its last entry, directly after `'ui_type'`.

Failure examples:
- `run` forwards the whole `input` object; the test passes because the input happened to contain only `device`, but the pattern differs from the other group files.
- An optional `path`, `format` or `timeoutMs` input is added 'for later', contradicting the rule that the server chooses the file location.
- The new test asserts the use case was called but never checks the returned result, so a `run` that drops the result would pass.
- `z.string().min(1)` or a regex is added to the schema, duplicating validation that DeviceId already does and changing the error code for an empty string.

#### `one-sanctioned-removed-line` — Shared test file changed by additions plus exactly one title line (minScore 7)

Rule: The pinned Tool-definitions test gains lines and loses exactly one: the 'thirteen' title. 8 = the diff commands show exactly that; 10 = the added lines also sit at the positions the plan names (import after permission-tools, spread after textTools, name after `ui_type`, required-arguments line after ui_type's) so the file still reads in Tool order; 7 = acceptable.

Pass criteria:
- `git add -N -- src tools && git diff refs/baselines/horizon-14 -- src/interface/mcp/tool-definitions.test.ts | grep -E '^-[^-]'` prints exactly one line: the `it('lists the thirteen Tools in the order agents see them', () => {` title.
- `git diff --numstat refs/baselines/horizon-14 -- src tools` shows deleted = 1 for `src/interface/mcp/tool-definitions.test.ts` and deleted = 0 on every other row.
- The file now contains `it('lists the fourteen Tools in the order agents see them', () => {`.
- The line `return { definitions, bootDevice, getAppInfo, installApp, pressKey, setPermission, typeText };` in `realDefinitions()` is unchanged.
- `import { screenTools } from './screen-tools.js';` sits after the permission-tools import, and `...screenTools({ takeScreenshot }),` sits directly after `...textTools({ typeText }),`.

Failure examples:
- `takeScreenshot` is added to the `realDefinitions()` return line so the new test can reuse it, producing a second removed line.
- An editor's format-on-save reflows an unrelated long line, adding removed lines the author did not notice.
- The trailing entry of the name list had no trailing comma, and adding one shows the `'ui_type'` line as removed and re-added.

#### `interface-layer-defined-not-wired` — Group file depends inward only and the server is not yet touched (minScore 7)

Rule: The new group file knows only the Tool-definition helper, zod and the Take Screenshot use case type; it knows nothing about files, adb or infrastructure, and no server file is changed in this phase. 8 = import list clean and no file besides the two named ones changed; 10 = the use case import is type-only and the file's shape matches text-tools.ts section for section (constant, interface, function); 7 = acceptable.

Pass criteria:
- `grep -nE "from '" src/interface/mcp/screen-tools.ts` lists only `zod`, `./tool-definition.js` and `../../application/take-screenshot.js`.
- `grep -nE 'infrastructure|node:|domain/' src/interface/mcp/screen-tools.ts` prints nothing.
- `git add -N -- src tools && git diff --name-status refs/baselines/horizon-14 -- src tools` shows `A` for `src/interface/mcp/screen-tools.ts` and for every file added by phases already executed (the two name-rule files; plus the two file store files if the file store phase has already run, since this phase depends only on the name rule), and `M` only for `src/interface/mcp/tool-definitions.test.ts`.
- `git diff refs/baselines/horizon-14 -- src/interface/main.ts src/interface/mcp/server.ts src/interface/mcp/server.test.ts src/interface/mcp/tool-definition.ts src/interface/mcp/text-tools.ts` prints nothing.
- For a 10: `TakeScreenshot` is imported with `import type`.

Failure examples:
- screen-tools.ts imports `FileScreenshotStore` or `tmpdir` to build the path text for the description, pulling infrastructure into a Tool definition.
- main.ts is wired in the same change 'to see it work', which belongs to the next phase and makes this phase's diff check fail.
- `tool-definition.ts` is extended with a `title` field for the new Tool although the plan says there is no title field.

Healer hint: Most likely the removed-lines grep prints more than the one 'thirteen' title because the `realDefinitions()` return line or a trailing comma was edited; restore those lines from `refs/baselines/horizon-14` and have the new test build its own local fake.

</details>

### Phase 4 — Connect the screenshot Tool to the server

Technical ID: `screenshot-tool-server-wiring` · Device Automation · interface layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Make the built server offer `screen_screenshot` by constructing the Android screen capturer, the Screenshot file store and the Take Screenshot use case in the server's entry file and appending the Tool last. `node dist/interface/main.js` after `npm run build` answers `tools/list` with fourteen Tools, `screen_screenshot` last, produced by an additions-only change to src/interface/main.ts.

**Why** — Until the entry file main.ts constructs these parts, the capturer from horizon 13, the new store and the new Tool definition are unused code and no agent can take a Screenshot. This is also where the Artifacts Directory location is decided, as one literal, as the user settled.

**Changes**

- BEFORE editing main.ts: run `git add -N -- src tools && git diff --stat refs/baselines/horizon-14 -- src tools` and save the output in a file outside the repo; this is the pre-edit record that this phase's last check compares against (it has no main.ts row yet). Then edit src/interface/main.ts with ADDITIONS ONLY. Add imports (alphabetical by path, node imports first): `import { tmpdir } from 'node:os';`, `import { join } from 'node:path';`, `TakeScreenshot` from '../application/take-screenshot.js', `AndroidScreenCapturer` from '../infrastructure/android/android-screen-capturer.js', `FileScreenshotStore` from '../infrastructure/artifact/file-screenshot-store.js', `screenTools` from './mcp/screen-tools.js'. These are main.ts's first node imports; src/interface has no import restriction.
- After the `textTyper` line add `const screenCapturer = new AndroidScreenCapturer(adb);` (no timeout argument: the measured slowest capture is 0.768 s, far under adb's 30 s default) and `const screenshotStore = new FileScreenshotStore({ artifactsDirectory: join(tmpdir(), 'emulator-mcp'), now });` reusing the existing `now` function. The Artifacts Directory is this literal: system temp folder plus `emulator-mcp`, not configurable, and the path is used as `tmpdir()` returns it (symbolic links not resolved). main.ts does not name the `screenshots` subfolder; the file store adds it.
- Append as the LAST entry of the `createServer([...])` array, after the `...textTools(...)` line: `...screenTools({ takeScreenshot: new TakeScreenshot([catalog], screenCapturer, screenshotStore) }),`. Neither folder is created at start-up; the store creates the Artifacts Directory and its `screenshots` subfolder on the first save.
- decisions.md: append a horizon-14 line that screen_screenshot lives in the new group file src/interface/mcp/screen-tools.ts spread last in main.ts (fourteenth name) and that the Artifacts Directory literal is built in main.ts.
- Checks: `npm run check` green with no emulator running. `git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools` shows deleted = 0 for `src/interface/main.ts` and every other row except the single sanctioned line in tool-definitions.test.ts. `npm run build`, then list Tools from the built server over stdio with no emulator (send `initialize`, `notifications/initialized` and `tools/list` JSON-RPC lines to `node dist/interface/main.js`, or use a throwaway MCP SDK stdio client kept outside the repo): the result has fourteen names, the last is `screen_screenshot`, and its `inputSchema.required` is `["device"]`. Nothing is written to stdout except protocol messages.

**Files / areas**

- `src/interface/main.ts`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **The built server, not just the source, offers the Tool last** — Run `npm run build`, then send `initialize`, `notifications/initialized` and `tools/list` JSON-RPC lines to `node dist/interface/main.js` on stdin (or use a throwaway MCP SDK stdio client kept outside the repo), with no emulator running.
- **main.ts changed by added lines only** — `git add -N -- src tools && git diff refs/baselines/horizon-14 -- src/interface/main.ts | grep -E '^-[^-]'` prints nothing.
- **Parts are constructed with the settled arguments and nothing runs at start-up** — main.ts contains `new AndroidScreenCapturer(adb)` with a single argument (no timeout).
- **Location decision lives only in the entry file; inner layers untouched; decision recorded** — `grep -rn 'tmpdir' src --include='*.ts' | grep -v '\.test\.ts'` prints only lines in `src/interface/main.ts`.

**Done when** — `node dist/interface/main.js` after `npm run build` answers `tools/list` with fourteen Tools, `screen_screenshot` last, produced by an additions-only change to src/interface/main.ts. Every check under *How to verify* passes its bar.

**Depends on** — Add the Screenshot file store, Add the screenshot Tool definition

<details><summary>Reference — full rubric (used by execute / verify)</summary>

#### `built-server-lists-fourteen` — The built server, not just the source, offers the Tool last (minScore 7)

Rule: After a fresh build, `node dist/interface/main.js` answers `tools/list` over stdio with fourteen Tools, `screen_screenshot` last with `device` required, and writes only protocol messages to stdout, with no emulator running. 8 = fresh build and all four observations hold; 10 = the first thirteen names are also shown to be in the same order as the pinned list in tool-definitions.test.ts and every stdout line parses as JSON-RPC; 7 = acceptable.

Pass criteria:
- Run `npm run build`, then send `initialize`, `notifications/initialized` and `tools/list` JSON-RPC lines to `node dist/interface/main.js` on stdin (or use a throwaway MCP SDK stdio client kept outside the repo), with no emulator running.
- The `tools/list` result has exactly 14 entries and the last entry's `name` is `screen_screenshot`.
- That entry's `inputSchema.required` is `["device"]` and its `inputSchema.properties` has only `device`.
- Every line the server writes to stdout parses as a JSON-RPC message (no log line, banner or warning).
- For a 10: the 14 names in order equal the pinned name list in src/interface/mcp/tool-definitions.test.ts.

Failure examples:
- The check is made against a stale `dist` from before the edit (or only by reading main.ts), so the built server still lists thirteen Tools.
- `...screenTools(...)` is inserted before `...textTools(...)` to keep the array 'grouped', so `screen_screenshot` is thirteenth and `ui_type` last.
- The throwaway client script is saved under the repo (e.g. `tools/` or `scripts/`) and shows up in `git status`.

#### `main-additions-only` — main.ts changed by added lines only (minScore 7)

Rule: The entry file gains lines and loses none, so the thirteen existing Tools' wiring is provably untouched. 8 = zero removed lines in main.ts and the only removed line in src/tools overall is the sanctioned test title; 10 = the added lines are also placed exactly where the plan says (node imports first, alphabetical by path; constants after the `textTyper` line; spread last); 7 = acceptable.

Pass criteria:
- `git add -N -- src tools && git diff refs/baselines/horizon-14 -- src/interface/main.ts | grep -E '^-[^-]'` prints nothing.
- `git diff --numstat refs/baselines/horizon-14 -- src tools` shows deleted = 0 for `src/interface/main.ts` and for every other row except `src/interface/mcp/tool-definitions.test.ts` (deleted = 1).
- `git diff --name-status refs/baselines/horizon-14 -- src tools` shows `M` only for `src/interface/main.ts` and `src/interface/mcp/tool-definitions.test.ts`; every other row is `A`, and there are five `A` rows.
- In main.ts the two node imports (`node:os`, `node:path`) come before the relative imports, and the `...screenTools({ ... })` line is the last element of the `createServer([...])` array.

Failure examples:
- An auto-sort of imports moves existing import lines, which show as removed and re-added.
- The existing last array line `...textTools(...)` had no trailing comma; adding one makes it a removed line.
- The existing `now` definition is rewritten or moved so it is declared before the new store constant.

#### `composition-arguments-exact` — Parts are constructed with the settled arguments and nothing runs at start-up (minScore 7)

Rule: main.ts builds the capturer, the store and the use case with exactly the settled inputs (the one Artifacts Directory literal, the existing clock, no timeout override) and starting the server touches no folder. 8 = all source checks hold; 10 = additionally a start-up run with `TMPDIR` set to a fresh empty folder is shown to leave that folder empty after `tools/list`; 7 = acceptable.

Pass criteria:
- main.ts contains `new AndroidScreenCapturer(adb)` with a single argument (no timeout).
- main.ts contains `new FileScreenshotStore({ artifactsDirectory: join(tmpdir(), 'emulator-mcp'), now })`, where `now` is the function already defined in main.ts (no second clock, no `Date.now` inline).
- main.ts contains `new TakeScreenshot([catalog], screenCapturer, screenshotStore)` passed as `takeScreenshot` to `screenTools`.
- `grep -n "screenshots'" src/interface/main.ts` prints nothing (the subfolder name belongs to the store), and `grep -c "'emulator-mcp'" src/interface/main.ts` prints 1.
- `git diff refs/baselines/horizon-14 -- src/interface/main.ts | grep -E '^\+.*(process\.env|realpath|mkdir)'` prints nothing (not configurable, symbolic links not resolved, no folder made at start-up).
- For a 10: `D=$(mktemp -d); TMPDIR=$D node dist/interface/main.js` driven through `initialize` and `tools/list`, then `ls -A $D` prints nothing.

Failure examples:
- `join(tmpdir(), 'emulator-mcp', 'screenshots')` is passed, so files land in `.../screenshots/screenshots/`; unit tests are green because they inject their own folder.
- `realpathSync(tmpdir())` is used to 'fix' the macOS `/var` link, contradicting the settled decision and changing the path the agent is told.
- An `EMULATOR_MCP_ARTIFACTS_DIR` environment override is added as a convenience.
- The folder is created with `mkdirSync` at start-up so the first call is faster, bypassing the store's safety checks.

#### `composition-root-only-and-recorded` — Location decision lives only in the entry file; inner layers untouched; decision recorded (minScore 7)

Rule: The entry file is the only non-test source that knows where the system temp folder is, no inner-layer file changes in this phase, and the wiring decision is written down. 8 = greps clean, no new or changed file besides main.ts, decisions line present; 10 = main.ts also contains no file-system call or path logic beyond the single `join(tmpdir(), 'emulator-mcp')` expression; 7 = acceptable.

Pass criteria:
- `grep -rn 'tmpdir' src --include='*.ts' | grep -v '\.test\.ts'` prints only lines in `src/interface/main.ts`.
- `grep -nE "node:fs|from 'fs" src/interface/main.ts` prints nothing, and `join` / `tmpdir` are each used exactly once outside their import lines.
- `git add -N -- src tools && git diff --name-status refs/baselines/horizon-14 -- src/domain src/application src/infrastructure` shows exactly four rows, all `A` (the file-name rule and its test, the file store and its test), and `git diff --stat refs/baselines/horizon-14 -- src tools` differs from the pre-edit output saved at the start of this phase only by the new `src/interface/main.ts` row and the totals line (no other row gained or changed lines in this phase; no new file).
- docs/roadmaps/emulator-mcp/decisions.md has a horizon-14 line, 240 characters or fewer, stating that `screen_screenshot` lives in the new group file `src/interface/mcp/screen-tools.ts` spread last in main.ts (fourteenth name) and that the Artifacts Directory literal is built in main.ts.

Failure examples:
- A `defaultArtifactsDirectory()` helper using `tmpdir()` is added to the store or to a new `src/infrastructure/artifact/paths.ts`, so the location decision now lives in two layers.
- `FileScreenshotStoreDeps` is edited to make `artifactsDirectory` optional so main.ts can omit it.
- The decisions line says the Artifacts Directory is 'configurable' or names `emulator-mcp/screenshots` as the directory.

Healer hint: Most likely the removed-lines grep on main.ts is not empty because imports were re-sorted or a trailing comma was added to an existing line; restore main.ts from `refs/baselines/horizon-14` and re-apply only new lines, then rebuild before re-running `tools/list`.

</details>

### Phase 5 — Test the screenshot Tool on the real emulator

Technical ID: `screenshot-smoke-run` · Device Automation · interface layer · small blast radius (how much of the code a mistake here could affect)

**Goal** — Run `screen_screenshot` by hand against the real Android emulator through the built server and record predictions and observed results in a smoke record, then close the open questions the run answers. docs/smoke/horizon-14-screen-screenshot-smoke.md exists and records, with predictions and observations, a successful `screen_screenshot` call on the real emulator (path, byte size, PNG signature, IHDR size equal to `wm size`, elapsed time) and the failure calls.

**Why** — Unit tests use fakes and a temporary folder; only a real run shows that the bytes adb returns end up as a valid PNG file at the returned path, within the 60-second limit MCP clients apply. The project records such a run in full under docs/smoke/ so later horizons can rely on it.

**Changes**

- Write an ad hoc MCP client kept OUTSIDE the repo (as in horizon 12: MCP SDK `StdioClientTransport` spawning `node dist/interface/main.js`). For each successful call it must time the call, then read the returned file: byte length, sha256, first 32 bytes in hex, PNG header (IHDR) width and height. Write every prediction into the script BEFORE running it. No source file under `src` or `tools` changes in this phase.
- Create docs/smoke/horizon-14-screen-screenshot-smoke.md using the horizon-12 record's skeleton: title `# Horizon 14 — screen_screenshot smoke run`, `Date:`, `AVD Name: Medium_Phone_API_36.1`, `Address: emulator-5554`, the client paragraph, the prediction table, start state, then numbered sections each with `Predicted:` and `Observed:` blocks, and closing sections `## Source diff check`, `## Findings`, `## Not reproducible in the smoke`. The start state also records whether `<system temp>/emulator-mcp` and its `screenshots` subfolder exist before the run and, if they do, their `stat`.
- Scenarios: S0 `npm run build`; S1 `tools/list` (fourteen names, `screen_screenshot` last, required `["device"]`, exact description); S2 `device_boot`, then show a known visible screen (launcher home) and record `adb shell wm size`; S3 `screen_screenshot` by AVD name: predict `{ ok: true, screenshot: { path, sizeBytes } }`, file name `emulator-5554-<UTC YYYYMMDD>-<HHMMSS>.png` under `<system temp>/emulator-mcp/screenshots`, file starts with the PNG signature `89504e470d0a1a0a`, IHDR size equals `wm size` (1080x2400), size on disk equals `sizeBytes` (about 1.39 MB; do not predict an exact byte count), elapsed time far under 60 s; S4 the same by adb serial; S5 two calls issued together: predict two different files, the second either in a later second or with a `-2` suffix, never an overwrite; S6 `device: 'bad/id'` gives INVALID_ARGUMENT; S7 an unknown device name gives DEVICE_NOT_FOUND; S8 missing `device` argument gives COMMAND_FAILED (schema failure, same as the other Tools); S9 server started with the `TMPDIR` environment variable pointing at a regular file: predict COMMAND_FAILED with the file-write hint and no stack trace; S9a unsafe folder, run while the Device is still booted and with the normal `TMPDIR`: with the server stopped, list the `screenshots` folder, `chmod 755` it, start the server and call the Tool: predict COMMAND_FAILED with the folder-safety hint (real folder owned by the current user with permissions 700), no stack trace, the folder listing unchanged (no file written) and its mode still 755 (not repaired); then restore `chmod 700` and record the restored `stat`; S10 `device_shutdown`, then the Tool gives DEVICE_NOT_BOOTED with the device_boot hint.
- Compare the returned path with the file on disk using a resolved path on both sides (on macOS the temp folder sits behind `/var` to `/private/var`), and record both the returned and the resolved path. Record the observed `stat` (type, owner, permissions) of both folders, the Artifacts Directory and its `screenshots` subfolder, after S3; the expectation is a real folder owned by the current user with permissions 700 for each. A still-booting Device may legitimately return a valid Screenshot once adb lists it online, so no DEVICE_NOT_BOOTED prediction is made for the whole boot window; list 'empty or non-PNG output (SCREENSHOT_FAILED)' and 'folder owned by another user' under 'Not reproducible in the smoke' and point to the unit tests.
- After recording the evidence, delete every Screenshot file the smoke created; commit no PNG. Leave the emulator in the state it was found and say so in the record.
- `## Source diff check`: paste the output of `git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools` and the single removed line in tool-definitions.test.ts, showing the thirteen existing Tools' code is unchanged.
- Project memory (every line this phase adds contains the text `horizon 14`, is 240 characters or fewer, and points at the smoke record rather than repeating it; the uncommitted horizon-13 lines already in discoveries.md are left as they are): discoveries.md gets short pointer lines per finding; blockers.md marks the horizon-13 mid-boot question resolved by pointing at src/infrastructure/android/__fixtures__/screencap.mid-boot.summary.json (observed in horizon 13, not re-run in this smoke), marks the macOS temp path question answered by the run (S3/S4 returned versus resolved path), and records as still open 'can a sandboxed MCP client read a file under the system temp folder'; the repeated 'artifacts directory configured and confined' blocker is marked half-open: where files go and how names are confined is answered, a configurable `artifacts_dir` (spec section 26) stays open.
- next-horizon-brief.md: write the brief for the following horizon, keeping the 'Agreed work not yet delivered' section (docs/architecture-backlog.md 'Boot port and Ownership', docs/adr/0001-booter-and-stopper-stay-separate.md) unchanged and removing only the 'Phases held from horizon 13' item now that it is delivered.
- Checks: `npm run check` green with no emulator running (run it after `device_shutdown`). Every scenario in the record has both a prediction and an observation, and any mismatch is listed under `## Findings`; a mismatch that needs a source change is a stop-and-replan, not a fix inside this phase.

**Files / areas**

- `docs/smoke/horizon-14-screen-screenshot-smoke.md`
- `docs/roadmaps/emulator-mcp/blockers.md`
- `docs/roadmaps/emulator-mcp/discoveries.md`
- `docs/roadmaps/emulator-mcp/next-horizon-brief.md`

**How to verify**

- **Each scenario has a falsifiable prediction and a raw observation** — docs/smoke/horizon-14-screen-screenshot-smoke.md has the title `# Horizon 14 — screen_screenshot smoke run`, `Date:`, `AVD Name: Medium_Phone_API_36.1`, `Address: emulator-5554`, a client paragraph, a prediction table and a start-state section.
- **Evidence proves the file at the returned path is a real PNG of the device screen** — S2's Observed block records the output of `adb shell wm size` and names the visible screen (launcher home).
- **Failure calls show the exact code and hint, and the unsafe-folder run is fully bracketed** — S6 (`device: 'bad/id'`) records INVALID_ARGUMENT; S7 (unknown device name) records DEVICE_NOT_FOUND; S8 (no `device` argument) records COMMAND_FAILED; S10 (after `device_shutdown`) records DEVICE_NOT_BOOTED with a hint that mentions `device_boot`.
- **Start state recorded and the record shows the machine returned to it** — The start-state section records whether the emulator was running (`adb devices` output or equivalent) and whether `<system temp>/emulator-mcp` and its `screenshots` subfolder existed, with their `stat` if they did.
- **Documentation-only phase: no file under src or tools changed** — `## Source diff check` in the record contains the pasted output of `git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools`.
- **Blockers, discoveries and the next brief say exactly what the run did and did not settle** — discoveries.md has one short pointer line per finding referring to `docs/smoke/horizon-14-screen-screenshot-smoke.md`, and every line this phase adds to discoveries.md or blockers.md contains the text `horizon 14` (the files' existing `| horizon NN |` column); `git diff -- docs/roadmaps/emulator-mcp/discoveries.md docs/roadmaps/emulator-mcp/blockers.md | grep '^+' | grep 'horizon 14' | awk 'length > 241'` prints nothing (the `grep 'horizon 14'` step keeps the check to lines this horizon adds: discoveries.md already carries uncommitted horizon-13 lines longer than that, which are not this phase's to fix).

**Done when** — docs/smoke/horizon-14-screen-screenshot-smoke.md exists and records, with predictions and observations, a successful `screen_screenshot` call on the real emulator (path, byte size, PNG signature, IHDR size equal to `wm size`, elapsed time) and the failure calls. Every check under *How to verify* passes its bar.

**Depends on** — Connect the screenshot Tool to the server

**Rollback** — The run leaves files only in the system temp folder; delete the Screenshot files it created (and the `emulator-mcp` folder with its `screenshots` subfolder if the smoke created them), restore `chmod 700` on the `screenshots` folder if the unsafe-folder scenario was interrupted, and shut the emulator down if the smoke booted it.

<details><summary>Reference — full rubric (used by execute / verify)</summary>

#### `every-scenario-predicted-and-observed` — Each scenario has a falsifiable prediction and a raw observation (minScore 7)

Rule: The record lists S0 to S10 including S9a, each with a `Predicted:` block that could have been wrong and an `Observed:` block holding the raw result, and every mismatch is carried to `## Findings`. 8 = all twelve scenarios complete with raw responses and mismatches listed; 10 = no prediction contains a value only knowable after the run and each Observed block quotes the response verbatim (not paraphrased); 7 = acceptable.

Pass criteria:
- docs/smoke/horizon-14-screen-screenshot-smoke.md has the title `# Horizon 14 — screen_screenshot smoke run`, `Date:`, `AVD Name: Medium_Phone_API_36.1`, `Address: emulator-5554`, a client paragraph, a prediction table and a start-state section.
- There is one numbered section for each of S0, S1, S2, S3, S4, S5, S6, S7, S8, S9, S9a and S10, and each contains both a `Predicted:` and an `Observed:` block.
- Each Observed block for a Tool call quotes the returned JSON (`ok`, and either `screenshot` or `error.code` plus `hint`), not a summary such as 'worked as expected'.
- No Predicted block states an exact byte count, sha256 or exact timestamp for a Screenshot (the size prediction is 'about 1.39 MB').
- The record closes with `## Source diff check`, `## Findings` and `## Not reproducible in the smoke`; every place where Observed differs from Predicted appears under `## Findings`, and the last section lists 'empty or non-PNG output (SCREENSHOT_FAILED)' and 'folder owned by another user' with a pointer to the unit tests.

Failure examples:
- S9a is folded into S9 as one sentence, so the unsafe-folder refusal has no separate prediction or observation.
- Predictions were back-filled from the results: S3 'predicts' the exact `sizeBytes` and the exact file name including the second.
- S8 predicts INVALID_ARGUMENT for a missing `device`, observes COMMAND_FAILED, and the mismatch is silently corrected in the Predicted block instead of being listed under Findings.
- Observed blocks say 'OK' with no response body.

#### `saved-file-proved-to-be-the-screen` — Evidence proves the file at the returned path is a real PNG of the device screen (minScore 7)

Rule: For the successful calls the record carries enough measured facts that a reader can confirm the returned path points to a valid PNG of the right dimensions and size, saved in time. 8 = S3 and S4 each record returned path, resolved path, byte length, sha256, first 32 bytes, IHDR size, `wm size`, elapsed time and the two folders' stat; 10 = the record also shows the file-name date/time is UTC by stating the UTC time of the call next to it, and S5 lists both resulting file names; 7 = acceptable.

Pass criteria:
- S2's Observed block records the output of `adb shell wm size` and names the visible screen (launcher home).
- For S3 (by AVD name) and S4 (by adb serial) the Observed block records: the returned `path`, the resolved path of both the returned path and the file on disk (e.g. `/var/...` and `/private/var/...`) and that they are the same file; byte length on disk equal to the returned `sizeBytes`; sha256; first 32 bytes in hex beginning `89504e470d0a1a0a`; IHDR width and height equal to the recorded `wm size`; elapsed time in milliseconds or seconds, under 60 s.
- The recorded file name matches `emulator-5554-<YYYYMMDD>-<HHMMSS>.png` and sits in a folder ending `emulator-mcp/screenshots`; for S3 the name is the same form even though the call used the AVD name.
- After S3 the record shows the `stat` (type, owner, permissions) of both `<system temp>/emulator-mcp` and its `screenshots` subfolder; expected is a real folder, current user, permissions 700 for each (if the folders existed before the run with other values, that is stated against the recorded start state).
- S5's Observed block lists two different paths and says whether the second is in a later second or carries a `-2` suffix.

Failure examples:
- The record says 'file is a valid PNG, 1080x2400' with no hex bytes, sha256 or `wm size` output to back it.
- The returned path (`/var/folders/...`) is compared as a string with `realpath` output (`/private/var/...`), reported as a mismatch or the comparison is skipped.
- Only S3 is measured; S4 says 'same as S3'.
- The stat of the `screenshots` subfolder is recorded but the Artifacts Directory's is forgotten.

#### `failure-paths-observed-on-the-real-server` — Failure calls show the exact code and hint, and the unsafe-folder run is fully bracketed (minScore 7)

Rule: Each failure scenario records the error code and hint the built server actually returned, and S9/S9a carry the before/after facts that prove nothing was written and nothing was repaired. 8 = S6 to S10 codes and hints quoted, S9a with listing before and after, mode still 755, restored 700 stat; 10 = S9 also shows evidence that `TMPDIR` took effect (the path in the error message is under the regular file given) and both S9 and S9a responses are quoted in full showing no stack trace; 7 = acceptable.

Pass criteria:
- S6 (`device: 'bad/id'`) records INVALID_ARGUMENT; S7 (unknown device name) records DEVICE_NOT_FOUND; S8 (no `device` argument) records COMMAND_FAILED; S10 (after `device_shutdown`) records DEVICE_NOT_BOOTED with a hint that mentions `device_boot`.
- S9 records how the server was started (`TMPDIR` pointing at a regular file), the full error response with code COMMAND_FAILED and a hint containing 'file write', and the response contains no stack trace lines (`at ...`).
- S9a records, in order: the `screenshots` folder listing before, the `chmod 755`, the error response with COMMAND_FAILED and a hint containing 'permissions 700', the folder listing after (identical to before), the folder's mode after the call (still 755), then the `chmod 700` and the restored `stat`.
- S9a states it was run with the normal `TMPDIR` and while the Device was still booted (i.e. after S3, so the folder existed).

Failure examples:
- S9a is run before any successful screenshot, so the `screenshots` folder does not exist, the store creates it at 700 and the call succeeds; the record blames the store.
- S9's `TMPDIR` is set in the shell but the client script spawns the server with a fixed environment, so the call succeeds and the scenario is marked 'not reproducible'.
- The restored `chmod 700` is done but its `stat` is not recorded, so the next reader cannot tell whether the folder was left at 755.
- Only the error code is recorded, not the hint text, so the difference between the file-write hint and the folder-safety hint is not shown.

#### `machine-left-as-recorded-at-start` — Start state recorded and the record shows the machine returned to it (minScore 7)

Rule: The record states what the emulator and the two folders looked like before the run and shows, with evidence, that the run's files were deleted and the emulator returned to that recorded state. 8 = start state for emulator and both folders, an end listing showing the created Screenshot files are gone, and a statement of the emulator's end state matching the start; 10 = the end state is shown by pasted command output (`adb devices`, folder listing, folder stat) rather than a sentence; 7 = acceptable.

Pass criteria:
- The start-state section records whether the emulator was running (`adb devices` output or equivalent) and whether `<system temp>/emulator-mcp` and its `screenshots` subfolder existed, with their `stat` if they did.
- The record names every Screenshot file the run created (S3, S4, both S5 files) and shows or states that each was deleted after the evidence was taken.
- The record states the emulator's end state and that it equals the recorded start state (e.g. 'was shut down at start, shut down at end').
- Run from the repo root: `git status --short | grep -i '\.png$'` prints nothing, and `git status --short -- . ":(exclude)docs" ":(exclude)src" ":(exclude)GLOSSARY.md"` prints nothing (no client script or stray file anywhere else, including `tools/`; the rows under `src` are the seven listed in the source diff check, and GLOSSARY.md was edited by earlier phases).

Failure examples:
- The start state is written after S2 booted the device, so 'left as found' means 'left running' although it was off before the run.
- The Screenshot files are deleted before sha256 and IHDR were read, and the evidence is reconstructed from a second run not described in the record.
- The ad hoc client is saved as `tools/smoke-screenshot.mjs` inside the repo.
- The record says 'cleaned up' without naming which files or showing the folder listing.

#### `no-source-change-in-smoke` — Documentation-only phase: no file under src or tools changed (minScore 7)

Rule: This phase changes only documents; the source diff against the horizon-14 baseline is the same as at the end of the wiring phase, and the record proves the thirteen existing Tools' code is unchanged. 8 = pasted numstat matches a fresh run and shows the expected seven rows; 10 = the pasted section also includes the name-status output and the single removed line verbatim; 7 = acceptable.

Pass criteria:
- `## Source diff check` in the record contains the pasted output of `git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools`.
- Re-running that command now prints the same rows as the pasted output: deleted = 0 on every row except `src/interface/mcp/tool-definitions.test.ts` (deleted = 1).
- `git diff --name-status refs/baselines/horizon-14 -- src tools` shows exactly seven rows: five `A` (the file-name rule and its test, the file store and its test, `screen-tools.ts`) and two `M` (`src/interface/main.ts`, `src/interface/mcp/tool-definitions.test.ts`).
- The section quotes the single removed line (the 'thirteen Tools' test title).
- Any mismatch that would need a source change is listed under `## Findings` as a stop-and-replan item, not fixed.

Failure examples:
- A description typo noticed in S1 is fixed in screen-tools.ts during the smoke, so the fresh numstat no longer matches the pasted one.
- A new fixture (e.g. a real `screencap` summary) is added under `src/infrastructure/android/__fixtures__/`, showing as an eighth row.
- The section says 'no source changes' without the pasted command output.

#### `memory-and-next-brief-updated-precisely` — Blockers, discoveries and the next brief say exactly what the run did and did not settle (minScore 7)

Rule: Project memory points at the smoke record instead of repeating it, closes only the questions the run answered (plus the mid-boot question, closed by pointing at the horizon-13 fixture, not at the smoke), and the next-horizon brief keeps the agreed undelivered work. 8 = all named marks present with every line this phase adds within 240 characters; 10 = each discoveries/blockers line cites the scenario number (e.g. 'S3') it rests on, or the fixture file for the mid-boot line; 7 = acceptable.

Pass criteria:
- discoveries.md has one short pointer line per finding referring to `docs/smoke/horizon-14-screen-screenshot-smoke.md`, and every line this phase adds to discoveries.md or blockers.md contains the text `horizon 14` (the files' existing `| horizon NN |` column); `git diff -- docs/roadmaps/emulator-mcp/discoveries.md docs/roadmaps/emulator-mcp/blockers.md | grep '^+' | grep 'horizon 14' | awk 'length > 241'` prints nothing (the `grep 'horizon 14'` step keeps the check to lines this horizon adds: discoveries.md already carries uncommitted horizon-13 lines longer than that, which are not this phase's to fix).
- blockers.md marks the horizon-13 mid-boot question resolved by pointing at `src/infrastructure/android/__fixtures__/screencap.mid-boot.summary.json` (observed in horizon 13, not re-run in this smoke; the line does not claim the smoke answered it), and marks the macOS temp path question answered by the run, naming S3/S4 (returned path versus resolved path).
- blockers.md records as still open: 'can a sandboxed MCP client read a file under the system temp folder'.
- blockers.md marks the 'artifacts directory configured and confined' blocker as half-open: where files go and how names are confined is answered; a configurable `artifacts_dir` (spec section 26) stays open.
- next-horizon-brief.md still has the 'Agreed work not yet delivered' section naming docs/architecture-backlog.md 'Boot port and Ownership' and docs/adr/0001-booter-and-stopper-stay-separate.md, and no longer has the 'Phases held from horizon 13' item.

Failure examples:
- The artifacts-directory blocker is marked fully resolved, dropping the open configurable-`artifacts_dir` question.
- next-horizon-brief.md is rewritten from scratch and the 'Agreed work not yet delivered' section disappears.
- discoveries.md copies whole Observed blocks (multi-hundred-character lines) instead of pointing at the record.
- The sandboxed-client question is marked answered because the ad hoc client (not sandboxed) could read the file, or the mid-boot question is marked 'answered by the smoke run' although the smoke has no mid-boot scenario.

Healer hint: Most likely S9a or S9 lacks its bracketing evidence (listing before/after, mode still 755, restored 700 stat, proof `TMPDIR` reached the server); re-run just that scenario after a successful screenshot with the server spawned under the intended environment and paste the missing command outputs into its Observed block.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| ScreenshotStore / ScreenCapturer ports (horizon 13, confirmed) | src/domain/screen/ holds exactly two files. screenshot-store.ts: `export interface SavedScreenshot { readonly path: string; readonly sizeBytes: number; }` (lines 3-6) and `export interface ScreenshotStore { save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot>; }` (lines 8-10). screen-capturer.ts: `export interface ScreenCapturer { capture(device: BootedDevice): Promise<Uint8Array>; }`. No file-name rule file exists yet. | src/domain/screen/screenshot-store.ts | The file store implements `save(device, png)` as is; the port passes no timestamp, so the clock must be constructor-injected into the store. The name rule is a new file in src/domain/screen/ (e.g. screenshot-file-name.ts + test); no horizon-13 file needs editing. |
| BootedDevice fields feeding the file name | device.ts: `RunningDevice = DeviceKind & { readonly name: DeviceId \| undefined; readonly address: DeviceId; readonly state: 'booted' \| 'offline' }` (lines 8-13); `BootedDevice = RunningDevice & { readonly state: 'booted' }` (line 21). There is NO `id` field. `name` may be undefined (comment line 9: emulator still starting); `address` is always present (e.g. `emulator-5554`). The spec example names files by address (`emulator-5554-20260101-120000.png`). An application-layer helper `nameOrAddress(device)` exists in src/application/device-dto.ts but infrastructure/domain should not depend on it. | src/domain/device/device.ts | Plan must state explicitly that the file name uses `device.address` (always defined, matches the spec example, and the horizon-13 use-case test fakes key on `target.address`). Using `name` would need an undefined fallback. Smoke prediction is then `emulator-5554-<YYYYMMDD>-<HHMMSS>.png`. |
| DeviceId allowed characters | device-id.ts line 3: `const SAFE_DEVICE_ID = /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/;`. So allowed: letters, digits, `.`, `_`, `:`, and `-` (not first). `.`, `..`, `.hidden`, `a:b`, `:` all parse. No `/`, `\`, space, or NUL can ever appear. DeviceId is a branded string (`string & { [deviceIdBrand]: true }`), built only via `DeviceId.parse(raw)`, which throws DomainError('INVALID_ARGUMENT', ...) with a hint. No length limit. | src/domain/device/device-id.ts | Only `.` and `:` actually need replacing under the default rule (`_` and `-` are kept). Name-rule tests should build inputs with `DeviceId.parse('.')`, `'..'`, `'.hidden'`, `'a:b'`, `'a.b'` and assert single segment, no leading dot, `.png` ending. There is no length cap on DeviceId, so a very long id could exceed the 255-byte file-name limit; decide whether to note this as a known gap. |
| TakeScreenshot use case | take-screenshot.ts: `constructor(private readonly catalogs: readonly DeviceCatalog[], private readonly capturer: ScreenCapturer, private readonly store: ScreenshotStore)`; `async execute(input: { readonly device: string }): Promise<{ screenshot: { path: string; sizeBytes: number } }>`. It calls `lookUpBootedDevice(this.catalogs, input.device)` then `capturer.capture(device)` then `store.save(device, png)`. It throws; it does not build the envelope. Its test (take-screenshot.test.ts) uses hand-written fakes, Name `Medium_Phone_API_36.1`, serial `emulator-5554`, and asserts `rejects.toMatchObject({ code })`. | src/application/take-screenshot.ts | No application-layer work is needed. The Tool's `run` is just `useCases.takeScreenshot.execute({ device: input.device })`; main.ts wires `new TakeScreenshot([catalog], capturer, store)`. |
| Error envelope mapping | src/application/tool-result.ts `toFailure(thrown)` (lines 20-24): a DomainError becomes `fail(code, message, hint)`; ANY other throwable becomes `fail('COMMAND_FAILED', message \|\| 'Unexpected error')` with NO hint. `runTool` wraps every Tool in server.ts line 13, and tool-result-mapper.ts emits `JSON.stringify(result)` with `isError: true`. server.test.ts line 76 already pins 'returns an unexpected throwable as COMMAND_FAILED without a stack trace'. INVALID_ARGUMENT / DEVICE_NOT_FOUND / DEVICE_NOT_BOOTED come from device-lookup.ts (hints 'Call device_list to see available devices.' and 'call device_boot first'). | src/application/tool-result.ts | A raw fs error from the store would not escape and would not leak a stack, but it would surface the raw Node message (e.g. `EACCES: permission denied, open '/var/...'`) with no hint. To meet 'COMMAND_FAILED with a hint that says it was a file write', the store must catch and rethrow `new DomainError('COMMAND_FAILED', message, hint)` itself. A zod parse failure on input (missing `device`) is also a non-DomainError, so it maps to COMMAND_FAILED, not INVALID_ARGUMENT — same as the other thirteen Tools. |
| ErrorCode list and DomainError shape | errors.ts: `ErrorCode = 'ADB_NOT_FOUND' \| 'COMMAND_TIMEOUT' \| 'COMMAND_FAILED' \| 'INVALID_ARGUMENT' \| 'DEVICE_NOT_FOUND' \| 'DEVICE_NOT_BOOTED' \| 'APP_NOT_INSTALLED' \| 'APP_INSTALL_FAILED' \| 'SCREENSHOT_FAILED'` (lines 3-12). `constructor(code: ErrorCode, message: string, hint?: string)`; `hint` is only assigned when defined. | src/domain/shared/errors.ts | All five codes the success definition names already exist; errors.ts needs no edit. SCREENSHOT_FAILED is already emitted by AndroidScreenCapturer with hint 'try again'. |
| main.ts wiring | main.ts (102 lines) imports no node:* module at all; only the MCP SDK, use cases, adapters and group files. It does NOT import TakeScreenshot or AndroidScreenCapturer yet (the capturer is unwired). Config is inline literals: `new Adb(runner, { adbPath: 'adb', commandTimeoutMs: 30_000 })` (line 45), `emulatorPath: 'emulator'`, `bootTimeoutMs: 120_000`, `installTimeoutMs: 35_000`. Line 44: `const now = (): number => Date.now();` and line 43 `sleep`. Tools are spread into `createServer([...deviceTools({...}), ...appTools({...}), ...uiTools({...}), ...permissionTools({...}), ...textTools({ typeText: new TypeText([catalog], textTyper) })])` (lines 76-94). Imports are alphabetical by path. | src/interface/main.ts | Wiring phase adds: imports of `tmpdir` from node:os and `join` from node:path (first node imports in main.ts), TakeScreenshot, AndroidScreenCapturer, the new file store and screenTools; `new AndroidScreenCapturer(adb)`; the store with `join(tmpdir(), 'emulator-mcp')` and the existing `now`; and `...screenTools({ takeScreenshot: new TakeScreenshot([catalog], capturer, store) })` appended after textTools so the Tool is last. All lines are additions. |
| Tool group file template and defineTool | text-tools.ts pattern: a module-level `const UI_TYPE_DESCRIPTION` string; `export interface TextToolUseCases { readonly typeText: Pick<TypeText, 'execute'>; }`; `export function textTools(useCases): ToolDefinition[]` returning `[defineTool({ name, description, inputShape: { device: z.string(), text: z.string() }, run: (input) => useCases.typeText.execute({...}) })]`. tool-definition.ts: `defineTool<Shape extends z.ZodRawShape>({ name, description, inputShape, run: (input: z.infer<z.ZodObject<Shape>>, context: ToolRunContext) => Promise<object> }): ToolDefinition`. There is no `title` field anywhere in ToolDefinition or the tests — only name, description, inputShape, run. | src/interface/mcp/text-tools.ts | screen-tools.ts mirrors this: `ScreenToolUseCases { readonly takeScreenshot: Pick<TakeScreenshot, 'execute'> }`, `screenTools(useCases)`, `inputShape: { device: z.string() }`. 'Pinned title' in the brief means the test title, not a Tool title. |
| tool-definitions.test.ts pins (the sanctioned non-additive lines) | Line 53: `it('lists the thirteen Tools in the order agents see them', () => {`; lines 54-68 pin the name array, with `'ui_type',` at line 67 and `]);` at line 68. `realDefinitions()` (lines 13-39) builds the definitions array at lines 31-37 ending `...textTools({ typeText }),` and returns `{ definitions, bootDevice, getAppInfo, installApp, pressKey, setPermission, typeText }` at line 38. Required-arguments assertions are lines 71-84 (ui_type at line 83). The `it.each` description-phrase table runs about lines 86-100 (ui_type row at line 98, app_install row after it). Per-Tool 'hands X its ...' tests follow (ui_type at line 139). | src/interface/mcp/tool-definitions.test.ts | Adding the fourteenth Tool forces TWO non-additive lines, not one: the title on line 53 ('thirteen' -> 'fourteen') and the return statement on line 38 if the new `takeScreenshot` fake is to be returned for a 'hands screen_screenshot its device' test. Everything else (new import, fake, `...screenTools({ takeScreenshot })`, `'screen_screenshot',` after line 67, a required-arguments line, a phrase-table row, a new `it`) is additions only. The phase check must name these exact removed lines, or avoid touching line 38 by building the screen definitions locally inside the new test. |
| server.test.ts | server.test.ts does not pin the real Tool names; it builds its own `echo` definitions and tests listing order, JSON Tool Result, DomainError mapping (line 64), unexpected throwable -> COMMAND_FAILED without stack (line 76), and signal passing (line 93). | src/interface/mcp/server.test.ts | No change needed in server.test.ts or server.ts. The 'no stack trace reaches the agent' criterion is already covered generically. |
| AndroidScreenCapturer and Adb.execOut | android-screen-capturer.ts: `constructor(private readonly adb: Adb)`; `capture` calls `this.adb.execOut(device.address, ['screencap', '-p'])` and throws `DomainError('SCREENSHOT_FAILED', 'The device returned N bytes that are not a PNG image', 'try again')` unless length > 8 and the PNG signature matches. adb.ts line 69: `async execOut(serial: DeviceId, args: readonly string[]): Promise<Uint8Array>` — NO timeout parameter; `runBytes` (line 120) always uses `this.config.commandTimeoutMs` (30 s). execOut maps exit 255 + `error: device '<serial>' not found` and exit 255 + `error: device offline` to DEVICE_NOT_BOOTED with hint 'call device_boot and wait for it to return'; other non-zero exits become COMMAND_FAILED. | src/infrastructure/android/adb.ts | Confirms the assumption: main.ts passes no capturer config, just `new AndroidScreenCapturer(adb)`. Note this file is written with double quotes while the rest of the repo uses single quotes; there is no Prettier or .editorconfig, so style is not enforced — new files should follow the single-quote majority. |
| screencap Captures | screencap.success.summary.json: stdoutByteLength 1392809, ihdrWidth 1080, ihdrHeight 2400, wmSize '1080x2400', first 32 bytes hex `89504e470d0a1a0a0000000d49484452000004380000096008060000006d1a87`, sha256 recorded, avd Medium_Phone_API_36.1, address emulator-5554, screenContent 'launcher home screen'. screencap.timing.txt: five runs, slowest 0.768 s; its own note says x3 = 2.3 s rounded to 5 s, under the 30 s Adb timeout, 'exec-out needs no per-call timeout'; warm emulator only, loaded emulator unmeasured. screencap.mid-boot.summary.json: observed true — not found (exit 255), then offline (exit 255), then a valid PNG at about 14.5 s before sys.boot_completed was 1 (set at about 23.5 s). A fourth fixture screencap.device-not-running.summary.json also exists. | src/infrastructure/android/__fixtures__/screencap.success.summary.json | Smoke predictions: sizeBytes near 1.39 MB (exact value varies with screen content, so predict 'PNG signature + IHDR 1080x2400 + size on disk equals sizeBytes', not a fixed byte count). The smoke evidence format to mirror is byte length, sha256, first 32 bytes hex, IHDR width/height, wm size. A booting Device may legitimately return ok:true once adb lists it as online, so do not predict DEVICE_NOT_BOOTED for the whole boot window. |
| Existing node:fs / node:path / node:os use and temp-folder use | Production code: only `src/interface/mcp/server.ts:1` imports `readFileSync` from 'node:fs' (reads package.json); `node:child_process` is used in node-command-runner.ts and emulator-process-registry.ts. No file in src/ imports node:fs/promises, node:path or node:os. No production code writes a file. Tests import `readFileSync`/`readdirSync` from 'node:fs' for fixtures (read via `new URL('./__fixtures__/...', import.meta.url)` style). The only test touching temp is node-command-runner.test.ts line 46: `${process.env['TMPDIR'] ?? '/tmp'}/cmd-runner-${process.pid}-${Date.now()}.pid`, removed with `rmSync`. No `mkdtemp` or `tmpdir()` use anywhere. `tools/` holds only `test-apk`. | src/interface/mcp/server.ts | The file store really is the first file-writing code and the first node:fs/promises + node:path consumer; there is no existing temp-folder test helper to reuse, so the store test should introduce `mkdtemp(join(tmpdir(), ...))` with `rm(..., { recursive: true })` in afterEach. |
| Clock / timer conventions | There is no Clock or Timer type. The convention is plain function fields in a deps object: `readonly sleep: (ms: number) => Promise<void>; readonly now: () => number;` in android-emulator-booter.ts (lines 18-19) and android-emulator-stopper.ts (lines 13-14); main.ts supplies `const now = (): number => Date.now();`. Tests inject hand-written fakes (e.g. a fake `sleep` that advances a counter in android-emulator-stopper.test.ts line 57); `vi.useFakeTimers` is not used anywhere. Constructors with config take either positional `(adb, { installTimeoutMs })` or a single deps object. | src/infrastructure/android/android-emulator-booter.ts | The store's injected clock should be `now: () => number` (epoch ms), reusing main.ts's existing `now`, e.g. `new FileScreenshotStore({ artifactsDirectory, now })`. The domain name rule then takes the epoch-ms number (or a Date built from it) and formats UTC; tests pass a fixed number, no fake timers. |
| guard g1: domain imports | eslint.config.js lines 38-41 apply `forbidLayers(['application','infrastructure','interface'], nodeIoModules)` to src/domain/**/*.ts, where `nodeIoModules = ['child_process','node:child_process','fs','node:fs','fs/promises','node:fs/promises']` (line 4). | eslint.config.js | The Screenshot file name rule in src/domain/screen/ must be a pure string function importing nothing from fs or other layers. Its test file is also under src/domain, so the same ban applies to the test. |
| guard g1 gap: node:path and node:os are not banned in domain/application | The restricted list (line 4) names only child_process, fs and fs/promises. `node:path`, `path`, `node:os` and `os` are NOT restricted in src/domain or src/application, so lint would stay green if the domain imported them. The stage0 guards file describes this correctly but the success definition says 'the domain layer still imports no node:fs, node:path or node:os' — two of those three are not lint-enforced. | eslint.config.js | Success criterion (5) for node:path / node:os in the domain needs its own check (a grep over src/domain, or a deliberate extension of `nodeIoModules`, which would be an edit outside `src tools` and a scope decision for the user). Do not claim lint proves it. |
| guard g2: application imports | src/application/**/*.ts has the same ban on infrastructure/interface imports and on child_process/fs/fs/promises (lines 42-45). | eslint.config.js | No application file changes are planned; if any were, they could not touch fs. The store cannot be instantiated or imported from src/application. |
| guard g3: infrastructure imports | src/infrastructure/**/*.ts only forbids imports matching `**/interface` or `**/interface/**` (lines 46-49), with no module-name restrictions. The patterns are folder-name globs, so a new folder named `artifact` is unaffected. | eslint.config.js | node:fs/promises and node:path are allowed in src/infrastructure/artifact/. The store may import from src/domain (the port, the name rule, DomainError) but nothing from src/interface. Caution: the group globs `**/application`, `**/infrastructure`, `**/interface` match any import path containing such a segment — avoid naming a new module with those words. |
| guard g4 and type-checked lint | `no-console` is an error except console.error; `tseslint.configs.recommendedTypeChecked` applies to every .ts file including tests (no-floating-promises, no-unsafe-* etc.). src/interface has no import restriction block at all, so node:os and node:path in main.ts are allowed. | eslint.config.js | The store and its test must not log to stdout; catch blocks must narrow `unknown` (e.g. `error instanceof Error && 'code' in error`) before reading `.code === 'EEXIST'`, or type-checked lint fails. Every fs promise in tests must be awaited. |
| tsconfig / vitest / package.json | tsconfig: target ES2023, module/moduleResolution NodeNext, rootDir src, strict, noUncheckedIndexedAccess, types ['node'], include ['src'] (tests are compiled into dist too). vitest.config.ts: include `src/**/*.test.ts`, no setup files, no pool/isolation or fs restrictions. package.json: `check` = `npm run typecheck && npm run lint && npm run test`; engines node >= 24; @types/node ^26; no hooks, no husky, no .github workflows, no project .claude/settings.json. | tsconfig.json | Nothing rejects node:fs/promises, node:path, node:os or tests writing to a temp folder. Imports need explicit `.js` extensions (NodeNext). With noUncheckedIndexedAccess, indexing a Uint8Array or split result yields `T \| undefined`. Vitest runs test files in parallel, so each store test needs its own mkdtemp folder. |
| Spec sections 24, 25, 26 (docs/emulator_mcp.md lines 1575-1688) | Section 24 'Artifact Output Design' (line 1575): example directory `/tmp/mobile-mcp/` with subfolders `screenshots/`, `ui/`, `logs/`, `recordings/`; screenshot example names `emulator-5554-20260101-120000.png` and `iphone15-20260101-120005.png` (the `<device>-<YYYYMMDD>-<HHMMSS>.png` form is only shown by example, with no statement about UTC vs local time or collisions). Result example uses snake_case `artifacts: { screenshot_before, ... }` plus `action`, `device_id`, `duration_ms`. Section 25 lists 15 codes including SCREENSHOT_FAILED, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, ADB_NOT_FOUND, COMMAND_TIMEOUT; it has no INVALID_ARGUMENT, COMMAND_FAILED or file-write code. Section 26 config example: `"artifacts_dir": "/tmp/mobile-mcp"` (line 1675) and `timeouts.command_ms 30000`. The `screen_screenshot` section (line 463) only shows `adb -s emulator-5554 exec-out screencap -p > /tmp/screenshot.png`; line 1383 has `screenshot(deviceId: string, outputPath: string): Promise<void>`. | docs/emulator_mcp.md | Departures to state in the roadmap: (1) the spec puts screenshots in a `screenshots/` subfolder of the artifacts dir, while the analysis and decisions.md line 149 say 'system temp folder plus emulator-mcp' with no subfolder mentioned — the plan must decide flat vs `emulator-mcp/screenshots/` (the horizon-13 use-case test fixture path is `/artifacts/screenshots/shot.png`, hinting at the subfolder); (2) folder name `emulator-mcp` not `mobile-mcp`, literal not config; (3) camelCase `{ screenshot: { path, sizeBytes } }` not the artifacts map; (4) no outputPath; (5) the spec example names the file by adb serial, which supports using `device.address`. |
| Smoke record skeleton (horizon 12) | docs/smoke/horizon-12-ui-type-smoke.md: H1 `# Horizon 12 — ui_type smoke run`; header lines `Date:`, `AVD Name: Medium_Phone_API_36.1`, `Address: emulator-5554`, `APKs:`; a paragraph stating every call was made over MCP stdio against `dist/interface/main.js` 'with an ad hoc client kept outside the repo (`node smoke2.mjs <output.md>`, using the MCP SDK's StdioClientTransport to spawn `node dist/interface/main.js`)'; the prediction table as it stood in the client script; 'Start state'; then numbered sections `## S0 — npm run build`, `## S1 — tools/list` (name array, the Tool's `inputSchema.required`, exact description), `## S2 — device_boot ...`, each with `Predicted:` and `Observed:` fenced blocks; later `device_shutdown`, the Tool on the shut-down Device, the Tool polled while device_boot runs; closing sections `## Source diff check`, `## Findings`, `## Not reproducible in the smoke`. The client script is not in the repo (no .mjs under the repo; `tools/` has only test-apk). Existing records: horizon-09 to horizon-12. | docs/smoke/horizon-12-ui-type-smoke.md | The horizon-14 record should reuse this skeleton and file name pattern (docs/smoke/horizon-14-screen-screenshot-smoke.md). The out-of-repo client must be rewritten or extended, since it now also has to stat/read the saved file (size, sha256, first 32 bytes, IHDR) and time the call; the plan cannot reference an in-repo script. S1 prediction is the fourteen-name array with `screen_screenshot` last and required `["device"]`. |
| GLOSSARY.md | `**Screenshot**` (line 83: 'A PNG image of what a Booted Device's screen shows at one moment, saved as a file the agent is given the path of.' Avoid: screen grab, snapshot, image) and `**Take Screenshot**` (line 87: '...storing it in the Artifacts Directory.' Avoid: capture screen, grab screen) are defined. 'Artifacts Directory' is used inside the Take Screenshot entry but has NO entry of its own; 'Screenshot Store' and 'Screenshot file name' are not defined either. | GLOSSARY.md | The project-memory step should add an **Artifacts Directory** entry (already referenced but undefined) and, if the plan treats them as terms, Screenshot Store / Screenshot file name. Entries follow the `**Term**:` + one sentence + `_Avoid_:` format. |
| Baseline refs and recipe | `git for-each-ref refs/baselines` shows horizon-09, -10, -11, -12 and -13 (04af5811...) and no horizon-14. The recipe is written in the horizon-13 roadmap line 62: confirm prior horizon closed (`git status -- src tools` clean), then `git add -N .`, build a tree in a temporary index (GIT_INDEX_FILE) covering only `src` and `tools`, `git commit-tree`, `git update-ref refs/baselines/horizon-13 <commit>`; 'Do NOT use stash, reset or clean'. Checks are worded `git add -N . && git diff refs/baselines/horizon-13 -- <paths>` 'shows no line starting with a single `-` (the `---` file headers aside)'. decisions.md line 101 (baseline ref, not HEAD) and line 121 (run after `git add -N .`, assert 'additions only plus this phase's exact new files') record the rule; the literal commands are only in the roadmap files, not decisions.md. | docs/roadmaps/emulator-mcp/horizons/horizon-13-android-screen-screenshot-tool-roadmap.md | The first phase must create refs/baselines/horizon-14 before any edit and copy the recipe text into the horizon-14 roadmap. Current `git status --short` shows nothing under src or tools (only docs/roadmaps changes: modified discoveries.md, a moved horizon-13 status file, untracked docs/roadmaps/.tmp/), so the `src tools` scoped baseline is clean and those docs changes will not enter it. |
| Project memory to update | decisions.md lines 147-156 hold the horizon-13 decisions (literal temp folder + COMMAND_FAILED reuse at 149; `{ device }` in / `{ screenshot: { path, sizeBytes } }` out at 151; file-writing Tools return `{ <noun>: { path, sizeBytes } }` at 155). blockers.md lines 98-100 hold the three horizon-13 questions this work answers or records (existing folder with wider permissions, sandboxed client readability, partial file after failed write); the repeated 'artifacts directory configured and confined' blocker appears at lines 17, 39, 57, 74, 82, 90. next-horizon-brief.md carries the 'Agreed work not yet delivered' section pointing at docs/architecture-backlog.md 'Boot port and Ownership' and docs/adr/0001-booter-and-stopper-stay-separate.md, with the instruction to keep it in the following brief. | docs/roadmaps/emulator-mcp/blockers.md | The closing phase should mark blockers 98-100 and the artifacts-directory line as answered / half-open by line reference, and copy the architecture-backlog section into the next brief unchanged apart from removing the 'Phases held from horizon 13' bullet once delivered. |

## Repo guards this plan works under

| Enforces | Fires | Defined in | Phases and how they comply |
|---|---|---|---|
| g1: Files under src/domain may not import from src/application, src/infrastructure or src/interface, and may not import child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Screenshot file name rule: the new domain file and its test import only src/domain modules and vitest; no fs, child_process or other-layer import. node:path and node:os are not lint-banned, so their absence is proven by the explicit grep command in `changes`; eslint.config.js is not edited. / Add the Screenshot file store: no file under src/domain is edited in this phase; the domain purity grep is re-run to show it. |
| g2: Files under src/application may not import from src/infrastructure or src/interface, and may not import child_process, fs or fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | repo-wide; applies to every phase, proven by npm run check |
| g3: Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Screenshot file store: the store and its test import only node:fs/promises, node:path, node:os (test only), vitest and src/domain modules; nothing from src/interface. |
| g4: console.* is an error everywhere except console.error (stdout carries the MCP protocol); type-checked typescript-eslint recommended rules apply to every .ts file. | on lint (npm run lint, part of npm run check) | eslint.config.js | repo-wide; applies to every phase, proven by npm run check |

## Out of Scope

- Any other Tool (ui_dump, ui_tap, ui_swipe, log_read, open_url, screen_record_start/stop, ui_wait_for, ui_assert) — the one-Tool-per-horizon rule stands and the user confirmed horizon 14 only finishes screen_screenshot.
- docs/architecture-backlog.md 'Boot port and Ownership' — agreed but unscheduled; due at the opening of the horizon that next touches device lifecycle and at the latest before the first iOS Booter adapter; horizon 14 touches neither lifecycle nor iOS, so the pointer is carried into the next brief unchanged.
- iOS screenshot via xcrun simctl — no iOS adapter exists yet and this horizon is Android only.
- A configurable artifacts directory (spec section 26 `artifacts_dir`, env var or config file) — the user settled a literal in main.ts for now; configuration is a later horizon.
- An agent-supplied `outputPath` and the spec's snake_case `artifacts` result map — decisions.md fixes `{ device }` in and `{ screenshot: { path, sizeBytes } }` out.
- A new error code for file-write failure — the user chose to reuse COMMAND_FAILED with a hint.
- Partial-file cleanup after a failed write, and repair of an existing folder's permissions or ownership — the store refuses an unsafe folder (user choice) but never repairs it; partial files are a recorded known gap.
- Screenshot retention, cleanup, size limits, or per-session subfolders (spec section 24 layout beyond the single file name) — no requirement yet and no second artifact kind to shape it.
- Returning the image inline as MCP image content or base64 — the agreed result is a file path and size only.
- A shared artifact-level domain module or generic ArtifactStore for future ui_dump, log and recording files — no second consumer exists; extracting now would be speculative.
- Refactoring the duplicated spawn body between CommandRunner.run and runBytes, or any edit to horizon-13 files — decisions.md keeps the path used by the thirteen existing Tools untouched.
- Committing any PNG file to the repo — decided at horizon 13; evidence is a JSON or text summary only.
- Detecting all-black or secure-window Screenshots — a valid PNG cannot be told apart; recorded as a limitation in horizon 13.
- The older open questions (open_url quoting, ui_type clipboard paste, adb uninstall refusal text, real .apk install timing, monkey exit 137, input tap and logcat output) — they belong to other Tools.
- The `--check` self-diagnostic and the full section-29 Android login-flow smoke — vision-level items that need Tools not yet built.
- Configurable Artifacts Directory (spec section 26 `artifacts_dir`, environment variable or config file) — fails gate 1 (asked for): the user settled a literal in main.ts; stays an open blocker.
- The rest of the spec section 24 folder layout (ui, logs, recordings subfolders) — fails gate 2 (needed now): only Screenshots exist; the `screenshots` subfolder itself IS built (user choice at the horizon-14 preview).
- Removal of a partial file after a failed write, and repair of an existing folder's permissions or owner — fail gate 1: the store refuses an unsafe folder (symbolic link, other owner, group/other access) but never repairs it; partial files stay a recorded known gap in blockers.md.
- Extending the lint rule in eslint.config.js to ban node:path and node:os in the domain — fails gate 1: a guard change is in scope only when the task asks for it; an explicit grep check is used instead.
- A shared artifact-level domain module or generic ArtifactStore for future UI dump, log and recording files — fails gate 3 (speculative abstraction): no second file-producing Tool exists.
- A Clock type or interface for the store's time source — fails gate 4 (ceremony): the existing `now: () => number` function convention is enough.
- A length cap or truncation rule for long Device addresses in the Screenshot file name — fails gate 2: no real Device has such an address; the store reports it as a write failure and it is recorded as a known gap.
- A new error code for file-write failures — fails gate 1: the user chose to reuse COMMAND_FAILED with a hint.
- Screenshot retention, cleanup or size limits — fails gate 1: no requirement yet; unbounded growth in the temp folder is a recorded risk.
- Returning the image inline (MCP image content or base64), an agent-supplied output path, and the spec's snake_case artifacts map — fail gate 1: decisions fix `{ device }` in and `{ screenshot: { path, sizeBytes } }` out.
- Committing the smoke client script into the repo — fails gate 1: earlier horizons keep it outside the repo and nothing asks for a change.
- Any other Tool (ui_dump, ui_tap, ui_swipe, log_read, open_url, recording) and the iOS screenshot — fail gate 1: the user confirmed this horizon only finishes screen_screenshot, Android only.
- 'Boot port and Ownership' from docs/architecture-backlog.md — fails gate 2: this horizon touches no device lifecycle; the pointer is carried into the next brief unchanged.
- Sharing the duplicated spawn code between CommandRunner.run and runBytes, or any edit to horizon-13 files — fails gate 1: decisions keep the code path of the thirteen existing Tools untouched.

## Required Materials

| Name | Kind | Why needed | How to get it |
|---|---|---|---|
| Real Android emulator (AVD Medium_Phone_API_36.1, API 36.1) with adb and emulator on PATH | tool | Run `screen_screenshot` by hand against the real Android emulator through the built server and record predictions and observed results in a smoke record, then close the open questions the run answers. | Already present on the developer machine and used by every earlier smoke run; boot it with device_boot during the smoke. |

## Success Criteria

- All of the following are observable. (1) An MCP client over stdio lists fourteen Tools with `screen_screenshot` appended last; calling it with `{ device }` for a Booted Device returns `{ ok: true, screenshot: { path, sizeBytes } }`, where `path` is a file that exists under the Artifacts Directory (system temp folder plus `emulator-mcp`), starts with the PNG signature, and whose size on disk equals `sizeBytes`. (2) The Screenshot file name rule is a pure domain function with unit tests derived from DeviceId's real allowed characters (`.`, `..`, leading dot, `:`): every produced name is a single path segment with no separator, no leading dot and a `.png` ending, in the spec's `<device>-<YYYYMMDD>-<HHMMSS>.png` form. (3) The file store implements `ScreenshotStore.save(device, png)` exactly as committed in horizon 13 with no edit to horizon-13 files; it creates the folder when missing, never overwrites an existing file, and its tests run against a temporary folder with an injected clock, covering success, name collision, and a write failure mapped to COMMAND_FAILED with a hint (no new error code). (4) Failure paths return the normalized error envelope with existing codes: invalid device id INVALID_ARGUMENT, unknown Device DEVICE_NOT_FOUND, not-booted Device DEVICE_NOT_BOOTED, empty or non-PNG output SCREENSHOT_FAILED, write failure COMMAND_FAILED; no stack trace reaches the agent. (5) `npm run check` (strict compile, lint with the import-boundary rule, unit tests) is green with no emulator running; the domain layer still imports no node:fs, node:path or node:os. (6) The thirteen existing Tools are byte-identical: the diff against a new refs/baselines/horizon-14 (taken before the first edit, scoped to `src tools`) shows additions only, apart from the one sanctioned line in tool-definitions.test.ts: the test title that says thirteen Tools. (7) A smoke record docs/smoke/horizon-14-screen-screenshot-smoke.md documents a real run against the API 36.1 emulator driven through dist/interface/main.js over stdio: the success call with the file's path, byte size, PNG signature and IHDR size matching `wm size`, at least one failure call, and the elapsed time against the 60 s MCP client limit. (8) Project memory is updated: the horizon-13 blockers this work answers are marked, GLOSSARY.md covers any new term, and the next-horizon brief carries the architecture-backlog pointer forward unchanged.
- Add the Screenshot file name rule: src/domain/screen/screenshot-file-name.ts exports `screenshotFileName`, and its test file passes under `npm run check`, proving every produced Screenshot file name is one safe path segment ending in `.png`.
- Add the Screenshot file store: src/infrastructure/artifact/file-screenshot-store.ts exports `FileScreenshotStore`, and its test file passes under `npm run check`, covering success under the `screenshots` subfolder, name collision without overwrite, refusal of an unsafe folder with nothing written, and a write failure reported as COMMAND_FAILED with a file-write hint.
- Add the screenshot Tool definition: src/interface/mcp/screen-tools.ts exports `screenTools`, and tool-definitions.test.ts passes under `npm run check` listing fourteen Tools with `screen_screenshot` last and `device` as its only required argument.
- Connect the screenshot Tool to the server: `node dist/interface/main.js` after `npm run build` answers `tools/list` with fourteen Tools, `screen_screenshot` last, produced by an additions-only change to src/interface/main.ts.
- Test the screenshot Tool on the real emulator: docs/smoke/horizon-14-screen-screenshot-smoke.md exists and records, with predictions and observations, a successful `screen_screenshot` call on the real emulator (path, byte size, PNG signature, IHDR size equal to `wm size`, elapsed time) and the failure calls.

## Alignment Preview

Concerns raised before the user's sign-off, and what happened to each:

- Screenshots go into a shared system temp folder and the plan does not check whether that folder already exists with loose permissions, belongs to someone else, or is a planted symbolic link, although the project's safety rule says files must provably stay inside the artifacts folder. → User chose: the store refuses an unsafe existing folder (real folder, owned by the current user, private).
- Files are saved directly in the emulator-mcp folder rather than in the screenshots/ subfolder the spec shows; the planner picked this, not the user. → User chose: files go in a `screenshots/` subfolder.
- The real-emulator test phase plans eleven scenarios while the finish line asks for one success, at least one failure and the timing. → Kept as planned: the full scenario list stays (plus one unsafe-folder scenario).
- The Tool returns a file path under the system temp folder but is only tested with an unrestricted hand-written client, so a sandboxed agent might not be able to read the file. → Not addressed: recorded as a still-open question in the smoke phase.
- The snapshot step runs git add -N over the whole repo, which would mark unrelated uncommitted docs as to-be-added. → Fixed: every `git add -N` is scoped to `src tools`.

The user accepted the phase breakdown on the first preview (0 redirect rounds); the two choices were applied by one patch call. Note: the preview text was shown after the question rather than before it.

## Quality Gate

Full path, one gate pass. 0 blockers raised. 2 major issues healed, 9 dimensions passed.

Healed:
- testable-rubrics (6/7): seven checks could not be met as written (a 240-character check that already failed on existing lines; a `git status` check that forbade the horizon's own new files; a blocker to quote that does not exist; a mid-boot question credited to a smoke with no mid-boot scenario; a file count that assumed phase order; an exhaustion test a folder refusal could satisfy; a comparison with no recorded before-state). All seven reworded in both the phase steps and the rubric.
- success-coverage (6/7): two Out of Scope entries still said the subfolder and folder checks were not built; corrected. The 'one sanctioned line' is now named as the test title.

Accepted debt (minor, not healed):
- ddd-boundaries (8): Optional: in phases[0].changes[1], add one sentence saying `attempt` is part of the name rule so the suffix cannot break the single-segment guarantee; no structural change.
- yagni-scope (7): In `deferred`, keep one entry per excluded item: drop indices 15, 19, 22, 23, 24, 26, 27 and 28 (duplicates of 3, 9, 5, 7, 8+4, 0+2, 1 and 10), and apply the success-coverage fix to indices 16 and 17.
- resources-gathered (7): In requiredMaterials[0].whyNeeded, write the reason ('unit tests use fakes; only a real device proves adb bytes become a valid PNG at the returned path'). Optionally add a second material: 'MCP SDK stdio client script kept outside the repo; rewrite from the horizon-12 description in docs/smoke/horizon-12-ui-type-smoke.md; used in the wiring and smoke phases'.
- grounded-in-discovery (7): (1) Apply testable-rubrics fix 3. (2) In analysis.risks[1], replace 'the default policy does not detect this' with 'the store now refuses such a folder (user choice), but a folder owned by another user cannot be reproduced in tests or in the smoke'.
- respects-repo-guards (8): Add guardNotes to phases[2] and phases[3]: 'g4: no console call added; type-checked lint applies — the vi.fn fake returns a typed Promise and every promise in the new test is awaited' (phase 2) and 'g4: main.ts adds no console call; src/interface has no import restriction, so node:os and node:path are allowed' (phase 3). Add a g4 note to phases[1] pointing at the narrowing rule already in its changes.

No verification call was needed. The healed roadmap was not re-scored (by design: one gate pass). Verdict: passed after healing.

## Cost

8 Agent calls against a stated budget of 7–9: analysis, discovery, phase breakdown, preview concerns, one patch call (user choices), rubrics, critic, healer. No stage overran. The healer returned field-level edits that were spliced in mechanically instead of a full roadmap copy.

## Full analysis

**Domain shape:** business — The vision and a binding horizon-1 decision (reaffirmed in horizon 6) fix the project as business-shaped with one bounded context, Device Automation, and this horizon adds a domain rule (the Screenshot file name) plus a port adapter and a Tool within that context.

| Term | Meaning |
|---|---|
| Screenshot | One PNG image of a Booted Device's screen, validated by its PNG signature and saved as a file. |
| Take Screenshot | The use case that captures one Screenshot from a Booted Device and stores it in the Artifacts Directory. |
| Artifacts Directory | The single host folder (system temp folder plus `emulator-mcp`) under which the server writes every file it produces. |
| Screenshot file name | The server-chosen single-segment name `<device>-<YYYYMMDD>-<HHMMSS>.png` derived from the Device identifier and capture time by a domain rule. |
| Screenshot Store | The domain port (ScreenshotStore) that saves Screenshot bytes for a Booted Device and returns the saved path and size; the file store is its first adapter. |
| Booted Device | A Device found by Device lookup that is running and can accept commands, the only kind a Screenshot can be taken from. |
| Tool | One named MCP operation with a validated input schema and the normalized result envelope; `screen_screenshot` is the fourteenth. |
| Smoke run | A manual, recorded run of a Tool against the real emulator through the built server over stdio, saved under docs/smoke/. |

**Assumptions**

- Horizon 13 is delivered as recorded and confirmed in the repo: ScreenshotStore is `save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot>` with `{ path, sizeBytes }`, TakeScreenshot takes (catalogs, capturer, store) and returns `{ screenshot: { path, sizeBytes } }`, and refs/baselines/horizon-13 exists with no horizon-14 ref yet.
- Adb.execOut needs no per-call timeout: screencap.timing.txt shows the slowest run at 0.768 s, giving 5 s by the slowest-x3 rule, under the 30 s Adb default, so main.ts passes no capturer timeout literal. A real PNG is about 1.39 MB (1080x2400), so capture plus write sits far inside the 60 s client limit.
- Mid-boot shape was observed in horizon 13 (device not found, then device offline, then a valid PNG before boot completes), so the smoke does not need a new mid-boot prediction; a booting Device is not a required smoke scenario.
- Settled at the horizon-13 preview and not re-asked: save folder is system temp plus `emulator-mcp` as a literal in main.ts; result is `{ screenshot: { path, sizeBytes } }`; write failures reuse COMMAND_FAILED with a hint; no PNG is committed; the agent supplies `{ device }` only.
- DEFAULT (overrule at preview) — file name format: keep the spec's one-second `<device>-<YYYYMMDD>-<HHMMSS>.png`, with the time in UTC so tests and smoke records are deterministic across machines; no milliseconds.
- DEFAULT (overrule at preview) — collision rule: the store writes with a no-overwrite flag and, when the name exists, retries with a numeric attempt suffix before `.png` (`-2`, `-3`, up to a small fixed limit, then COMMAND_FAILED); a Screenshot is never silently overwritten.
- DEFAULT (overrule at preview) — unsafe characters: the name rule replaces every Device identifier character outside letters, digits, `_` and `-` with `_` (so `.`, `..`, a leading dot and `:` all map to underscores); it replaces rather than rejects, because a valid Device must always be able to produce a Screenshot, and it does not encode, because the name need not be reversible.
- DEFAULT (overrule at preview) — where the name rule lives: beside the Screenshot ports in src/domain/screen/, as a pure function taking the Device identifier and a timestamp; no shared artifact-level domain folder until a second file-producing Tool exists.
- USER CHOICE at the horizon-14 preview — folder safety: before writing, the store requires the Artifacts Directory and its `screenshots` subfolder each to be a real directory (not a symbolic link), owned by the current user, with no group or other access; otherwise COMMAND_FAILED and nothing is written; permissions are never repaired. A partial `.png` left after a mid-write failure stays a recorded known gap.
- USER CHOICE at the horizon-14 preview — layout: Screenshot files are saved in a `screenshots/` subfolder of the Artifacts Directory (`<system temp>/emulator-mcp/screenshots/<name>.png`), matching spec section 24; both folders are created with mode 0o700 when missing.
- DEFAULT (overrule at preview) — smoke files: Screenshot files made during the smoke are deleted from the host afterwards; the smoke record proves validity by storing each file's path, byte length, sha256, first 32 bytes in hex and IHDR size before deletion, matching the horizon-13 evidence format.
- DEFAULT (overrule at preview) — the long-open 'artifacts directory' blocker is recorded as half-open: 'where files are written and how names are confined' is answered, while 'configurable artifacts_dir as in spec section 26' stays open and is carried forward.
- The path returned to the agent is the path the store actually wrote to, built from os.tmpdir() as given, without resolving symlinks; the smoke compares it to disk using a resolved path on both sides because macOS temp sits behind /var to /private/var.
- The developer machine and the MCP client used for the smoke are unsandboxed and can read the system temp folder; whether a sandboxed agent can read that path is recorded as an open question, not solved.
- The file store lives in a new folder src/infrastructure/artifact/ and receives the Artifacts Directory path and a clock through its constructor; the Tool is registered in a new src/interface/mcp/screen-tools.ts following the existing per-group Tool files.
- Android only, one bounded context (Device Automation), four layers, as fixed in decisions.md.

**Risks**

- Safety invariant tension: the vision requires that artifacts are written only under the configured artifacts directory and that this is tested. The store now refuses a symbolic-link or foreign or non-private folder, but the folder is a literal, not 'configured', and ownership by another user cannot be reproduced in tests without root.
- The shared system temp folder is writable by other local users on some systems: a pre-existing `emulator-mcp` folder owned by someone else or with wide permissions could expose Screenshots (which may show sensitive screen content) or redirect writes; the default policy does not detect this.
- macOS path mismatch: os.tmpdir() returns a /var/folders path that resolves to /private/var; a test or smoke check that compares the returned path to a resolved path literally would fail or give a false alarm.
- The import-boundary lint rule or an existing test may reject the first node:fs/promises and node:path use in src/infrastructure or the first node:os import in main.ts; this is unchecked until the first phase runs `npm run check`.
- File-system tests can be flaky or leave rubbish: tests that write to a real temporary folder must clean up and must not depend on wall-clock time, or two runs in the same second collide.
- The 'additions only' baseline check has one unavoidable non-additive line (the pinned Tool name list in tool-definitions.test.ts); if it is not named precisely in the phase checks, the phase either fails its own check or loosens it too far.
- Device identifier choice: BootedDevice may carry both an id and an Address; using the wrong one changes the file name the smoke predicts. Two different identifiers can also sanitize to the same name (`a.b` and `a:b`), which the collision suffix absorbs but makes names ambiguous.
- Reusing COMMAND_FAILED for a file-write failure may mislead an agent into thinking an adb command failed; the hint text must say it was a file write.
- A path under the system temp folder may be unreadable to a sandboxed MCP client, which would make the Tool's result useless to that agent even though every check passes.
- Partial files after a failed write and never-deleted Screenshots accumulate in the temp folder; with no cleanup or retention rule this is unbounded growth on a long session.
- The smoke depends on a real emulator and manual steps; the working tree already has uncommitted project-memory changes (discoveries.md, a moved status file) that could be swept into the horizon-14 baseline or commit by mistake.
- A secure or all-black screen yields a valid PNG that cannot be detected (horizon-13 decision); the smoke must capture a known visible screen or its evidence proves little.
