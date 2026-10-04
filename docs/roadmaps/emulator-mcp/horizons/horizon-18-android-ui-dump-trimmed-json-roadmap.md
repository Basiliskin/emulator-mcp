# Horizon 18 — `ui_dump`: read the Android screen as trimmed JSON

_A horizon is one bounded slice of the project, planned and run on its own. This file is the human-readable twin of the `.json` beside it._

## 🎯 What are we trying to achieve?

Add one new Tool, `ui_dump`, to the server. An agent calls it with a device and gets back everything the Android emulator's screen is showing as a short JSON answer: the real screen size, and a flat list of elements, each with its bounds (the rectangle it occupies, in real screen pixels), its text, its type and its id. It is done when the Tool is listed seventeenth, its parser is tested against output recorded from a real emulator, and a real-emulator run is written up.

## 🧠 Why does this change need to happen?

Today an agent can take a screenshot and tap by coordinates, but it cannot read what is on screen: it has to guess positions and text from pixels. Android can report the screen as an XML tree through `uiautomator dump`, but that tree is large and noisy, and nobody has recorded what the command prints, how it fails while the device is still starting, or how long it takes on a busy screen. This horizon records those facts first, then builds the Tool on them. It is also the base for the next items in the agreed build order (tap by selector).

## At a glance

- **Phases:** 5
- **Complexity:** Medium — one new Tool on a well-worn pattern, but two user choices mid-way and a parser where mistakes are silent
- **Main risk:** `uiautomator dump` on API 36.1 is known only from hand-run notes; it may exit 0 while printing an error, fail in an unmapped shape while booting, or be slow enough on a heavy screen to press on the fixed 30 s limit per command
- **Quality target:** `npm run check` green with no emulator running; `adb.ts`, the Command Runner and the sixteen existing Tools unchanged
- **Testing focus:** tests driven by recorded real output (Captures), exact command assertions, text decoding edge cases, every error path, no raw XML in errors, emulator left as found

**Settled with the user at the plan preview (2026-10-04):** the result is `{ screenSize: { width, height }, elements: [ { bounds: { left, top, right, bottom }, text, type, id } ] }` — a flat list, not a tree; a dump that did not produce a UI tree always returns the new error code `UI_DUMP_FAILED`; one heavy real-app screen is recorded and measured. Still open, chosen by the user in phase 2 after measurements: the XML parsing method (library or hand-written) and whether nodes with empty text and empty id are dropped.

## Order of work

```
Phase 1 — Record uiautomator dump Captures
        ↓  (the measurements run on the XML recorded in Phase 1)
Phase 2 — Measure XML parsing options and node dropping
        ↓  (the parser is written with the method and dropping rule chosen in Phase 2)
Phase 3 — Add the UI Tree XML parser
        ↓  (the adapter hands the XML to the Phase 3 parser)
Phase 4 — Add the Dump UI use case and Android adapter
        ↓  (the Tool exposes the Phase 4 use case)
Phase 5 — Connect ui_dump to the server
```

```mermaid
graph TD
  p0["Record uiautomator dump Captures (capture-uiautomator-dump)"]
  p1["Measure XML parsing options and node dropping (probe-xml-parsing-and-dump-shape)"]
  p0 --> p1
  p2["Add the UI Tree XML parser (ui-tree-xml-parser)"]
  p1 --> p2
  p3["Add the Dump UI use case and Android adapter (dump-ui-slice)"]
  p2 --> p3
  p4["Connect ui_dump to the server (wire-ui-dump)"]
  p3 --> p4
```

### Phase 1 — Record uiautomator dump Captures

Technical ID: `capture-uiautomator-dump` · Device Automation · cross-cutting · medium blast radius

**Goal** — Find out, on the real API 36.1 emulator, exactly what the two commands behind `ui_dump` print, return and cost in time — `adb shell uiautomator dump <device file>` (writes the UI Tree as XML to a file on the Device) and `adb exec-out cat <device file>` (reads that file back) — on light screens and on one heavy real-app screen, and commit that evidence as Captures (fixture files holding the exact command line, stdout, stderr and exit code) before any parser or adapter exists.

**Why** — Nobody has ever recorded what the dump command prints, how it fails mid-boot or how long it takes; only hand-run notes exist. Every later phase (parser, error mapping, timeout) must be built from recorded facts, not guesses, and the project rule is that Captures come before any parser. The heavy screen matters most for timing: a small test app says nothing about whether a busy real screen fits the 30 s limit.

**Changes**

- Before touching any file, create the baseline snapshot ref: `git update-ref refs/baselines/horizon-18 HEAD` (later phases prove adb.ts, the Command Runner and existing Tool files are unchanged by diffing against it). Note its hash.
- Pick one fixed device file path for the dump (for example /sdcard/emulator-mcp-ui-dump.xml) and use it in every Capture; record the path in decisions.md.
- By hand (the repo has no recording script), on the Booted emulator Medium_Phone_API_36.1 with the existing tap-target test app in front (`tools/test-apk/build.sh --with-tap-target`), run the dump step and then the cat step and save each as `<command>.success-tap-target.{stdout,stderr,exitcode}.txt`; the cat step's stdout file is the raw XML, byte for byte.
- Record a second success pair with a system screen in front — open Settings with `adb shell am start -a android.settings.SETTINGS` — as `success-settings`. This is the Capture that proves the `id` field: no test-app variant carries a resource-id, so confirm by grep that this XML holds at least one non-empty `resource-id="..."` and note in the probe JSON which nodes carry one (also note whether the tap-target Capture's system nodes do). Do NOT add a new test-app variant.
- Record a third success pair, `success-escapes`, with the existing text-field variant in front after typing a text that contains a double quote, `&`, `<` and `>` (all allowed by `ui_type`), so the XML shows an attribute delimited by single quotes and named escapes.
- Record a fourth success pair, `success-heavy`, on a busy screen of an app already on the emulator image — no sign-in and no new install. Try the Play Store home and the full Settings list scrolled, count the `<node` tags in each dump, and keep the one with the most nodes. Write in the probe JSON which screen was kept, how it was opened, and the node count of both candidates.
- Record the failure shapes: both steps against an Address that is not running (`device-not-running`); both steps during the boot window of a cold start (`mid-boot`) — if the window cannot be hit after three cold starts, write that it is unproven in the probe JSON instead of inventing output; and the cat step on a path that does not exist (`missing-file`). Save any other non-success shape met while recording (for example a screen that never goes idle) as its own scenario; do not manufacture one.
- Write `uiautomator-dump-probe.json` answering from observation: does the dump step overwrite an existing device file; after a failed dump step is an older file still there (stale-read risk); does the dump step ever exit 0 while printing an error; and, for each success Capture, the `rotation` value and the root node's bounds, with a plain yes/no on whether those root bounds equal the emulator's real Screen Size (later phases read `screenSize` from the root bounds). Captures are taken in the orientation the emulator is found in; if the root bounds do not equal the Screen Size, or would not under rotation as far as the recorded values show, note what the root bounds and `rotation` show and stop there — build nothing for rotation.
- Time at least five runs of each step on the tap-target screen, on the Settings screen and on the heavy screen, and write `uiautomator-dump.timing.txt` as a TSV with header `scenario	wall_clock_s	command`, ending with the rule line: slowest run x3, rounded up to the next 5 s, compared with the fixed 30 s Adb limit per step and the 60 s MCP client limit for both steps together. The slowest run is expected to come from the heavy screen; it is the timing that decides whether the 30 s limit holds.
- If the rule result exceeds 30 s for either step, or a failure shape can only be handled by changing adb.ts or the Command Runner, STOP and report a replan — do not edit those files.
- Append to decisions.md: the device file path, the timeout result, and the error mapping. The codes themselves are already settled by the user: a Device that is not running or still booting gives DEVICE_NOT_BOOTED, a timeout gives COMMAND_TIMEOUT, and a dump step that reports failure, a missing device file, or output that is not a UI tree always gives the new code UI_DUMP_FAILED (as screen_screenshot uses SCREENSHOT_FAILED). The Captures are the evidence for how the DEVICE_NOT_BOOTED shapes and the timeouts look, so cite for each failure Capture which of these codes it falls under. Update the open blocker in blockers.md (what `uiautomator dump` prints and how long it takes) in place as resolved, citing the Capture files.
- Leave the emulator as found: remove the device file, force-stop Settings and the heavy-screen app, uninstall any variant app installed for recording. Run `npm run check`.

**Files / areas**

- src/infrastructure/android/__fixtures__/uiautomator-dump.{success-tap-target,success-settings,success-escapes,success-heavy,mid-boot,device-not-running}.{stdout,stderr,exitcode}.txt (new)
- src/infrastructure/android/__fixtures__/uiautomator-cat.{success-tap-target,success-settings,success-escapes,success-heavy,missing-file,mid-boot,device-not-running}.{stdout,stderr,exitcode}.txt (new)
- src/infrastructure/android/__fixtures__/uiautomator-dump.timing.txt (new)
- src/infrastructure/android/__fixtures__/uiautomator-dump-probe.json (new)
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/blockers.md

**How to verify**

- **Every planned scenario has a full Capture triple** — `ls src/infrastructure/android/__fixtures__/uiautomator-dump.* src/infrastructure/android/__fixtures__/uiautomator-cat.*` shows a `.stdout.txt`, `.stderr.txt` and `.exitcode.txt` file for success-tap-target, success-settings, success-escapes, success-heavy and device-not-running on both steps, and for missing-file on the cat step.
- **Success Captures hold the real XML each later test needs** — `grep -c '<hierarchy' src/infrastructure/android/__fixtures__/uiautomator-cat.success-*.stdout.txt` prints 1 for each of the four files.
- **Probe JSON answers the behaviour questions from observation** — `jq . src/infrastructure/android/__fixtures__/uiautomator-dump-probe.json` parses and holds explicit answers to: does the dump step overwrite an existing device file; does an older file survive a failed dump; does the dump step ever exit 0 while printing an error.
- **Timing file proves the 30 s limit from the heavy screen** — `head -1 src/infrastructure/android/__fixtures__/uiautomator-dump.timing.txt` prints `scenario\twall_clock_s\tcommand`.
- **Only fixture files were added and the emulator-free gate stays green** — `git rev-parse refs/baselines/horizon-18` prints a commit hash.

**Done when** — A committed Capture set for the dump step and the cat step under src/infrastructure/android/__fixtures__/ (four success screens — one whose XML holds a non-empty resource-id and one heavy real-app screen — the failure shapes, timing including the heavy screen, and a probe JSON that records root bounds and `rotation`), with the timeout and error-mapping conclusions written down from it. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g3: only .txt and .json fixture files are added under src/infrastructure/android/__fixtures__/; no TypeScript file is created or edited, so no import can cross toward src/interface.
- g5: no source or test file changes; `npm run check` is run by hand at the end and must stay green with the emulator shut down.

**Rollback** — Delete the new fixture files and `git update-ref -d refs/baselines/horizon-18`; revert the appended decisions.md and blockers.md lines.

<details><summary>Reference — full rubric (used by execute/verify)</summary>

**capture-set-complete** (min score 7) — Each scenario of the dump step and the cat step is committed as stdout, stderr and exitcode files, or is stated as unproven; 8 = all four success screens plus device-not-running and missing-file are present and mid-boot is either captured or declared unproven, 10 = additionally every extra non-success shape met while recording has its own scenario.

Pass criteria:
- `ls src/infrastructure/android/__fixtures__/uiautomator-dump.* src/infrastructure/android/__fixtures__/uiautomator-cat.*` shows a `.stdout.txt`, `.stderr.txt` and `.exitcode.txt` file for success-tap-target, success-settings, success-escapes, success-heavy and device-not-running on both steps, and for missing-file on the cat step.
- Either the mid-boot triples exist for both steps, or `jq . src/infrastructure/android/__fixtures__/uiautomator-dump-probe.json` shows a field saying mid-boot is unproven after three cold starts.
- Every `.exitcode.txt` file holds one integer and nothing else (`cat` each one).

Failure examples:
- The stderr file is skipped for success scenarios because it was empty, so the triple is incomplete and a later test cannot script the fake runner from it.
- Mid-boot could not be hit and the files are simply absent, with nothing in the probe JSON saying it is unproven.
- A mid-boot Capture is typed from memory of an earlier horizon instead of being recorded.

**raw-xml-evidence** (min score 8) — The cat step's stdout files are the raw device XML and each one contains the specific thing it was recorded to prove; 8 = all four greps below hit, 10 = the files are also byte-exact (no trailing newline added, no CRLF conversion, declaration line intact).

Pass criteria:
- `grep -c '<hierarchy' src/infrastructure/android/__fixtures__/uiautomator-cat.success-*.stdout.txt` prints 1 for each of the four files.
- `grep -o 'resource-id="[^"]\+"' …/uiautomator-cat.success-settings.stdout.txt | head` prints at least one non-empty resource-id.
- `grep -E "&amp;|&lt;|&gt;|&quot;|='" …/uiautomator-cat.success-escapes.stdout.txt` shows the typed text with named escapes and, if the device used them, a single-quoted attribute.
- `grep -o '<node' …/uiautomator-cat.success-heavy.stdout.txt | wc -l` prints a number larger than the same count for the tap-target and Settings Captures, and equals the node count written in the probe JSON.

Failure examples:
- The XML was pasted through an editor that reformatted it or appended a newline, so it is no longer what `adb exec-out cat` returned.
- The escapes Capture was taken with a text that has `&` but no double quote, so the single-quote attribute case is never shown.
- The heavy Capture is the same Settings screen unscrolled, with no second candidate counted.

**probe-answers-observed** (min score 7) — uiautomator-dump-probe.json states an observed answer to every question a later phase reads from it; 8 = every answer below is present as an explicit value, 10 = each answer also names the Capture or command that showed it.

Pass criteria:
- `jq . src/infrastructure/android/__fixtures__/uiautomator-dump-probe.json` parses and holds explicit answers to: does the dump step overwrite an existing device file; does an older file survive a failed dump; does the dump step ever exit 0 while printing an error.
- For each of the four success Captures it records the `rotation` value, the root node's bounds, and a yes/no on whether those bounds equal the emulator's real screen size.
- It names the heavy screen kept, how it was opened, and the node count of both candidates tried.
- It lists which nodes carry a non-empty resource-id in the Settings Capture and whether any do in the tap-target Capture.

Failure examples:
- The stale-file question is answered 'no' by reasoning, without a failed dump having been run with an older file in place.
- Root bounds are recorded but not compared with the real screen size, leaving the later `screenSize` rule unproven.
- Only the kept heavy screen is counted, so nobody can tell it was the heavier of two.

**timing-rule-holds** (min score 7) — uiautomator-dump.timing.txt is a TSV in the existing timing-file pattern whose rule line is arithmetically right; 8 = five runs per step per screen and a correct rule line, 10 = the rule line also shows both steps together against the 60 s client limit and names which run was slowest.

Pass criteria:
- `head -1 src/infrastructure/android/__fixtures__/uiautomator-dump.timing.txt` prints `scenario\twall_clock_s\tcommand`.
- `grep -c` per scenario shows at least five rows for each step on the tap-target, Settings and heavy screens (30 rows or more).
- The last line states slowest run x3 rounded up to the next 5 s, and recomputing it by hand from the rows gives the same number, which is 30 s or less for each step.

Failure examples:
- The slowest run is taken from the tap-target rows while a heavy-screen row is slower.
- Only the dump step is timed and the cat step is assumed instant.
- The rule result is rounded to the nearest 5 s instead of up.

**fixtures-only-footprint** (min score 7) — This phase is evidence only: the baseline ref exists and nothing under src except .txt and .json fixtures changed; 8 = both checks below are clean, 10 = the file names also follow the existing `<command>.<scenario>.<stream>.txt` pattern with no stray scratch files.

Pass criteria:
- `git rev-parse refs/baselines/horizon-18` prints a commit hash.
- `git diff --name-only refs/baselines/horizon-18 -- src tools package.json` and `git status --porcelain -- src tools package.json` list only files under `src/infrastructure/android/__fixtures__/` ending in `.txt` or `.json`.
- `npm run check` passes with the emulator shut down.

Failure examples:
- A small recording shell script or a new test-app variant is committed under tools/ to produce the Captures.
- The baseline ref is created after the fixture files were committed, so later diffs against it hide them.
- A scratch `window_dump.xml` pulled from the device is left in the repo root.

Healer hint: The usual miss is a Capture that lacks what it was recorded to prove (no resource-id, no single-quoted attribute, heavy screen not the heaviest) — re-record that one scenario on the emulator and update its node count in the probe JSON.

</details>

### Phase 2 — Measure XML parsing options and node dropping

Technical ID: `probe-xml-parsing-and-dump-shape` · Device Automation · cross-cutting · small blast radius

**Goal** — Give the user measured facts to choose (a) how the dump XML is parsed — a library or a small hand-written parser — and (b) the node-dropping rule of the Trimmed Dump — keep every node, or drop nodes with empty text and empty id — then record both answers in a committed probe record before any src or package.json edit. The rest of the Trimmed Dump shape is already settled and is not asked again.

**Why** — The project pins exactly three runtime dependencies and has no XML parser, so adding one is the user's call, made after a measurement (the horizon 16 precedent). The Trimmed Dump shape is settled by the user (a flat list of UI Elements plus the Screen Size); the one open point is which nodes are dropped, and that is best chosen with real node counts and JSON sizes in view, above all those of the heavy screen.

**Changes**

- In a temp folder OUTSIDE the repo, write a throwaway script that parses the four success XML Captures from phase capture-uiautomator-dump (tap-target, Settings, escapes, heavy) with each candidate: a hand-written parser of roughly 60-100 lines, and two libraries installed only in that temp folder (for example fast-xml-parser and saxes). No file under src/ and no package.json or package-lock.json is touched in this phase.
- For each candidate measure and tabulate in docs/smoke/horizon-18-xml-parsing-probe.md: correct node count per Capture; correct reading of the single-quoted XML declaration, of attributes delimited by single quotes, of named escapes and numeric character references (`&#10;`), and of the `[l,t][r,b]` bounds form; parse time per Capture, the heavy Capture included; install size and number of packages added; lines of code the repo would own.
- In the same record, state the settled Trimmed Dump shape as a concrete JSON example produced from the tap-target Capture and the Settings Capture: `{ screenSize: { width, height }, elements: [ { bounds: { left, top, right, bottom }, text, type, id } ] }` — a flat list of UI Elements, camelCase, real screen pixels, with `screenSize` read from the dump's root node bounds so an agent can tap a bound with `ui_tap`. This is shown as decided, not as a question: list-vs-tree, field names and Screen Size are not offered as choices.
- In the same record, tabulate the node-dropping measurement for every success Capture, the heavy Capture included: node count and trimmed-JSON byte size with all nodes kept, and the same two numbers with nodes that have empty text and empty id dropped. Note for the tap-target and Settings Captures whether any element an agent would want to tap is lost by dropping.
- STOP and ask the user the two questions — parsing method; node-dropping rule (keep all nodes, or drop nodes with empty text and empty id) — with the tables above, heavy-Capture numbers and per-candidate parse times in view. Do not continue on a default.
- Record the user's answers verbatim in a 'Decision' section at the end of the probe record, together with the heavy Capture's element count under the chosen rule (the parser test asserts this number), and append two lines to decisions.md (parsing method with exact version pin if a library; the settled Trimmed Dump shape with the chosen node-dropping rule).
- If the chosen method cannot read one of the Captures correctly, say so in the record and stop for a replan rather than choosing for the user.

**Files / areas**

- docs/smoke/horizon-18-xml-parsing-probe.md (new)
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**

- **Each parsing candidate is measured on all four real Captures** — The record has one table row per candidate (hand-written plus two named libraries with versions) and columns for node count on each of the four Captures, parse time on each including the heavy one, install size, packages added and lines of code the repo would own.
- **Node-dropping table shows counts and JSON bytes both ways** — A table lists, for each of the four success Captures, node count and trimmed-JSON byte size with all nodes kept, and the same two numbers with empty-text-and-empty-id nodes dropped.
- **Trimmed Dump shape is shown as a concrete, decided example** — `grep -n 'screenSize' docs/smoke/horizon-18-xml-parsing-probe.md` finds a JSON example with `screenSize: { width, height }` and a flat `elements` list whose items have only `bounds { left, top, right, bottom }`, `text`, `type`, `id`.
- **User's choice is recorded and no repo code preceded it** — `grep -n '^## Decision' docs/smoke/horizon-18-xml-parsing-probe.md` finds a final section stating the user's chosen parsing method (with exact version if a library) and node-dropping rule.

**Done when** — docs/smoke/horizon-18-xml-parsing-probe.md — a measured comparison of the parsing candidates on the real Captures, plus node counts and trimmed-JSON byte sizes with and without node dropping for every Capture including the heavy one, ending with a Decision section that states the user's chosen parsing method and node-dropping rule. Every check under *How to verify* passes its bar.

**Depends on** — Record uiautomator dump Captures

**Guards**

- g5: nothing under src/ and no package.json change; candidates are installed only in a temp folder outside the repo, so `npm run check` is unaffected.

<details><summary>Reference — full rubric (used by execute/verify)</summary>

**candidates-measured-on-captures** (min score 7) — docs/smoke/horizon-18-xml-parsing-probe.md compares one hand-written parser and two libraries with measured numbers, not opinions; 8 = every cell below is filled for every candidate, 10 = a wrong reading by any candidate is shown with the offending input and output.

Pass criteria:
- The record has one table row per candidate (hand-written plus two named libraries with versions) and columns for node count on each of the four Captures, parse time on each including the heavy one, install size, packages added and lines of code the repo would own.
- The node count per Capture in the table equals `grep -o '<node' <capture> | wc -l` for that Capture, or the difference is explained.
- For each candidate the record states pass or fail on: single-quoted XML declaration, single-quoted attributes, named escapes, `&#10;` numeric references, and the `[l,t][r,b]` bounds form.

Failure examples:
- Parse time is given only for the tap-target Capture, so the heavy-screen cost that drives the choice is missing.
- A library's default settings leave `&#10;` undecoded and the table marks it correct because the node count matched.
- Install size is quoted from the npm web page rather than measured in the temp folder.

**node-dropping-numbers** (min score 7) — The record lets the user choose the dropping rule from real sizes; 8 = both numbers both ways for all four Captures, 10 = it also names the exact tappable elements lost by dropping on the tap-target and Settings screens, or states none are lost.

Pass criteria:
- A table lists, for each of the four success Captures, node count and trimmed-JSON byte size with all nodes kept, and the same two numbers with empty-text-and-empty-id nodes dropped.
- The 'all kept' node count for each Capture matches the `<node` count of that Capture file.
- A sentence for the tap-target and for the Settings Capture says whether any element an agent would tap is lost by dropping.

Failure examples:
- Byte size is measured on pretty-printed JSON while the Tool will return compact JSON, overstating the cost.
- The heavy Capture row is missing because the script was written before that Capture existed.
- The record says dropping is safe without checking that 'Tap me' and the rows survive it.

**settled-shape-shown** (min score 7) — The record shows the settled result shape as real JSON produced from the Captures and does not reopen it; 8 = examples from the tap-target and Settings Captures with exactly the agreed fields, 10 = the example values can be traced to the Capture XML line by line.

Pass criteria:
- `grep -n 'screenSize' docs/smoke/horizon-18-xml-parsing-probe.md` finds a JSON example with `screenSize: { width, height }` and a flat `elements` list whose items have only `bounds { left, top, right, bottom }`, `text`, `type`, `id`.
- The tap-target example includes 'Tap me' with bounds 0,210,420,336, and the Settings example includes an element with a non-empty id.
- The record asks the user exactly two questions (parsing method, node-dropping rule) and offers no choice about list-vs-tree, field names or Screen Size.

Failure examples:
- The example is hand-written with made-up bounds instead of produced from the Capture.
- The example adds `contentDesc` or `clickable` as a 'suggestion', reopening a settled shape.
- `screenSize` is copied from `wm size` rather than read from the root node bounds.

**decision-before-any-code** (min score 7) — The record ends with the user's own answers and the repo holds no parser or dependency change from this phase; 8 = Decision section complete and diff clean, 10 = the answers are quoted verbatim and the library version pin is exact.

Pass criteria:
- `grep -n '^## Decision' docs/smoke/horizon-18-xml-parsing-probe.md` finds a final section stating the user's chosen parsing method (with exact version if a library) and node-dropping rule.
- The Decision section gives the heavy Capture's element count under the chosen rule as a single number.
- `git diff --stat refs/baselines/horizon-18 -- package.json package-lock.json` prints nothing and `git status --porcelain -- src` shows no `.ts` file added or changed.
- `ls` of the repo shows no throwaway probe script or `node_modules` change from the candidates.

Failure examples:
- The Decision section records the recommended option as chosen, with no statement that the user picked it.
- The heavy Capture element count is left out, so the parser test in the next phase has no number to assert.
- A candidate library was installed in the repo 'just to measure' and package-lock.json changed.

Healer hint: Most failures are a missing heavy-Capture column or element count — rerun the temp-folder script on uiautomator-cat.success-heavy.stdout.txt and add the numbers to the tables and the Decision section.

</details>

### Phase 3 — Add the UI Tree XML parser

Technical ID: `ui-tree-xml-parser` · Device Automation · infrastructure · medium blast radius

**Goal** — Turn the XML text of a dump into the settled Trimmed Dump form — a flat list of UI Elements, each with Bounds as four whole numbers in real screen pixels, text, type (the node's class) and id (the node's resource-id), plus the Screen Size read from the root node's bounds — as a pure function tested against the committed Captures.

**Why** — This is the one piece of the Tool where a mistake gives silently wrong text or tap positions, so it is built and reviewed on its own against real recorded output. It is kept separate from the rest of the slice because it is the largest and least certain part.

**Changes**

- Create src/domain/ui/ui-tree.ts with plain types only, named from the glossary: `Bounds` (`{ left, top, right, bottom }`, whole numbers, real screen pixels), `UiElement` (`{ bounds, text, type, id }`, text and id being strings that are empty when the device reports none) and `UiTree` (`{ screenSize: { width, height }, elements: UiElement[] }` — a flat list, not a nested tree; reuse the existing Screen Size type if the domain already has one). No XML or parsing word appears in this file. If the rule the user chose is to drop nodes with empty text and empty id, write it here as a pure function with its own test; if the user chose to keep all nodes, write no such function.
- Create src/infrastructure/android/ui-tree-xml-parser.ts exporting one function that takes the XML string and returns a `UiTree`, using the method the user chose. If a library: add it to package.json dependencies with the exact version recorded in decisions.md (no caret) and run `npm install`; import it only in this file. If hand-written: handle the single-quoted declaration, both attribute delimiters, the five named escapes, decimal and hex numeric character references, and non-ASCII text.
- Parse `bounds="[l,t][r,b]"` into four whole numbers; map `class` to `type` and `resource-id` to `id`; keep nothing else the device reports. List the elements flat in document order, applying the node-dropping rule the user chose. Set `screenSize` from the width and height of the root node's bounds (the top node under `<hierarchy>`), read before any dropping. Do not read `rotation` and build nothing for rotation.
- When the input is empty, is not XML, or has no `<hierarchy>` root, return a clear 'not a UI tree' outcome (a thrown DomainError or a null the adapter turns into one — follow the style of adb-install-parser.ts) carrying no raw XML. The adapter in phase dump-ui-slice reports this outcome as UI_DUMP_FAILED.
- Write ui-tree-xml-parser.test.ts in the style of adb-install-parser.test.ts, reading the Captures with `readFileSync(new URL('./__fixtures__/...', import.meta.url))`: tap-target Capture gives 'Tap me' with bounds 0,210,420,336 and 'Row 1' at 0,407,1080,617, and a `screenSize` equal to the root bounds noted in the probe JSON; the Settings Capture gives at least one element with a non-empty id equal to the value noted in the probe JSON; the escapes Capture gives the typed text back with the double quote and `& < >` restored; the heavy Capture gives an element count equal to the count recorded for it in the probe record's Decision section; empty input and a non-XML string give the 'not a UI tree' outcome. Any case no Capture contains (hex character reference, non-ASCII) uses a short string in the test, labelled as synthetic.
- Add GLOSSARY.md entries in the existing bold-term plus _Avoid_ format under Device Automation: UI Tree, UI Element, Bounds (defined in terms of the existing Screen Size and Screen Point), Trimmed Dump.
- Run `npm run check`; then `grep -rn` to confirm the XML library (if any) is imported nowhere outside src/infrastructure.

**Files / areas**

- src/domain/ui/ui-tree.ts (new)
- src/domain/ui/ui-tree.test.ts (new, only if the user chose to drop nodes)
- src/infrastructure/android/ui-tree-xml-parser.ts (new)
- src/infrastructure/android/ui-tree-xml-parser.test.ts (new)
- package.json and package-lock.json (only if the user chose a library)
- GLOSSARY.md

**How to verify**

- **Parser output matches the recorded screens exactly** — `npx vitest run src/infrastructure/android/ui-tree-xml-parser.test.ts` passes and the file reads the Captures via `new URL('./__fixtures__/...', import.meta.url)` (`grep -n '__fixtures__' src/infrastructure/android/ui-tree-xml-parser.test.ts`).
- **Escapes, quote styles and non-ASCII text are read back as typed** — A test on the escapes Capture asserts the element text equals the typed string with `"`, `&`, `<` and `>` restored.
- **Bad input gives one clear outcome that carries no XML** — Tests assert the 'not a UI tree' outcome for an empty string, a non-XML string, and XML with no `<hierarchy>` root.
- **Domain types are plain and XML knowledge lives in one file** — `grep -n -i 'xml\|parse\|resource-id\|uiautomator' src/domain/ui/ui-tree.ts` prints nothing, and the file exports `Bounds`, `UiElement` and `UiTree`.

**Done when** — src/infrastructure/android/ui-tree-xml-parser.ts — a tested function that turns the recorded dump XML into a flat list of UI Elements (`{ bounds, text, type, id }`) plus `screenSize`, including a non-empty id from the Settings Capture and the recorded element count on the heavy Capture, with `npm run check` green and no emulator running. Every check under *How to verify* passes its bar.

**Depends on** — Measure XML parsing options and node dropping

**Guards**

- g1: src/domain/ui/ui-tree.ts holds plain types (and at most one pure function) importing only from src/domain; no fs, no XML library.
- g3: the parser imports only src/domain and, if chosen, the XML library; nothing from src/interface. Its test reads fixtures with node:fs, which is allowed in src/infrastructure.
- g4: no console.* call is added.
- g5: tests read committed Captures only and never call adb; `npm run check` is run by hand.

**Rollback** — Delete the new files; if a library was added, remove it from package.json and run `npm install` to restore package-lock.json; remove the four glossary entries.

<details><summary>Reference — full rubric (used by execute/verify)</summary>

**parses-real-captures** (min score 8) — The parser turns each committed success Capture into the right flat list; 8 = every assertion below is in the test file and passes, 10 = the tests also assert document order and the full element count on all four Captures.

Pass criteria:
- `npx vitest run src/infrastructure/android/ui-tree-xml-parser.test.ts` passes and the file reads the Captures via `new URL('./__fixtures__/...', import.meta.url)` (`grep -n '__fixtures__' src/infrastructure/android/ui-tree-xml-parser.test.ts`).
- The test asserts 'Tap me' at bounds 0,210,420,336 and 'Row 1' at 0,407,1080,617 from the tap-target Capture, with `screenSize` equal to the root bounds in the probe JSON.
- The test asserts a named non-empty `id` from the Settings Capture and an element count on the heavy Capture equal to the number in the probe record's Decision section.
- Each element in the result has exactly the keys `bounds`, `text`, `type`, `id`, with bounds as four integers (asserted, not just typed).

Failure examples:
- `screenSize` is taken from the first kept element after dropping, which is wrong when the root node has empty text and id.
- The heavy-Capture test asserts `length > 100` instead of the recorded count.
- Bounds are parsed with a pattern that fails on a negative coordinate present in the heavy Capture and silently yields NaN.

**text-decoding-correct** (min score 8) — Attribute text is decoded exactly once and in every form the device can emit; 8 = the escapes Capture case and the synthetic cases below pass, 10 = a double-escape case such as `&amp;lt;` is also asserted to give `&lt;`.

Pass criteria:
- A test on the escapes Capture asserts the element text equals the typed string with `"`, `&`, `<` and `>` restored.
- Tests cover a decimal (`&#10;`) and a hex (`&#x41;`) character reference and a non-ASCII string; any input not taken from a Capture is labelled `synthetic` in the test name (`grep -n -i 'synthetic' …/ui-tree-xml-parser.test.ts`).
- A test covers an attribute delimited by single quotes that contains a double quote.

Failure examples:
- Escapes are replaced in sequence with `&amp;` first, so `&amp;lt;` becomes `<`.
- The attribute pattern assumes double quotes only and truncates a single-quoted value at the first inner quote.
- A synthetic snippet is presented as if it were recorded device output.

**not-a-ui-tree-outcome** (min score 7) — Empty, non-XML and root-less input all give the same 'not a UI tree' outcome in the style of adb-install-parser.ts; 8 = the three inputs are tested and the outcome carries no input text, 10 = truncated XML (cut mid-node) is tested too.

Pass criteria:
- Tests assert the 'not a UI tree' outcome for an empty string, a non-XML string, and XML with no `<hierarchy>` root.
- A test asserts the outcome's message does not contain the input text (for example feeds a marker string and checks it is absent).
- A `<hierarchy>` with zero `<node>` children is tested and its result is stated (empty list, not a crash).

Failure examples:
- A device error line such as 'ERROR: could not get idle state' is returned as an empty element list instead of the failure outcome.
- The thrown error message includes the first 200 characters of the XML 'for debugging'.
- A library parse exception escapes unwrapped with its own stack and message.

**xml-stays-in-infrastructure** (min score 7) — src/domain/ui/ui-tree.ts speaks only the glossary's language and all XML handling sits in the parser file; 8 = the greps below are clean, 10 = the domain file also reuses the existing Screen Size type rather than redeclaring width and height.

Pass criteria:
- `grep -n -i 'xml\|parse\|resource-id\|uiautomator' src/domain/ui/ui-tree.ts` prints nothing, and the file exports `Bounds`, `UiElement` and `UiTree`.
- If a library was chosen, `grep -rn "from '<library>'" src` matches only `src/infrastructure/android/ui-tree-xml-parser.ts`, and its package.json entry has no `^` or `~` (`jq .dependencies package.json`).
- A node-dropping function exists in `src/domain/ui/` with its own test only if the Decision section chose dropping; otherwise no such function exists.
- `grep -n 'rotation' src/infrastructure/android/ui-tree-xml-parser.ts` prints nothing, and `grep -n 'UI Tree\|UI Element\|Bounds\|Trimmed Dump' GLOSSARY.md` finds all four terms with an _Avoid_ line each.

Failure examples:
- The dropping rule is written inline in the parser, so a domain rule is hidden in infrastructure.
- `UiElement` gains `resourceId` or `className` fields that mirror the XML instead of `id` and `type`.
- The library is added as `^x.y.z` by a plain `npm install`.

Healer hint: The likeliest failure is a decoding or screenSize edge (double unescape, single-quoted attribute, screenSize read after dropping) — add the failing case as a test first, then fix the one function in ui-tree-xml-parser.ts.

</details>

### Phase 4 — Add the Dump UI use case and Android adapter

Technical ID: `dump-ui-slice` · Device Automation · cross-cutting · medium blast radius

**Goal** — Make a working, emulator-free slice that reads the UI Tree of a Booted Device: a small domain port (an interface the use case depends on), the Dump UI use case that looks the Device up and returns the Trimmed Dump, and the Android adapter that runs the two adb commands, hands the XML to the parser and reports a dump that did not work as the new error code UI_DUMP_FAILED.

**Why** — This is one small feature cut across three layers — a six-line port, a use case of about twenty lines and an adapter of about forty — and no piece is used by another phase on its own, so it is one phase rather than three. It copies the shape of the existing tap slice. The new error code is added here because the adapter is the first code that emits it.

**Changes**

- Create the port src/domain/ui/ui-tree-reader.ts: `read(device: BootedDevice): Promise<UiTree>`, modelled on src/domain/input/screen-tapper.ts.
- Create src/application/dump-ui.ts modelled on tap-screen.ts: take `readonly DeviceCatalog[]` and the port, call `lookUpBootedDevice(this.catalogs, input.device)` first (this already gives DEVICE_NOT_FOUND and DEVICE_NOT_BOOTED with the hint 'call device_boot first'), then return the Trimmed Dump as a plain camelCase object: `{ screenSize: { width, height }, elements: [ { bounds: { left, top, right, bottom }, text, type, id } ] }` — a flat list in real screen pixels, with nodes dropped only by the rule the user chose. Test it with a fake port: success, unknown Device, Running but not Booted Device, and an error from the port passing through.
- Create src/infrastructure/android/android-ui-tree-reader.ts taking only `Adb`: call `adb.shell(serial, ['uiautomator','dump', <device file path from decisions.md>])`, check its result exactly as the success Capture shows success looks, then `adb.execOut(serial, ['cat', <path>])`, decode the bytes as UTF-8 and call the parser from phase ui-tree-xml-parser.
- Add `UI_DUMP_FAILED` to the ErrorCode union in src/domain/shared/errors.ts — unconditionally, as one added union member, the same way SCREENSHOT_FAILED exists for screen_screenshot.
- Map failures as settled: a Device that is not running or is still booting gives DEVICE_NOT_BOOTED (already produced by adb.ts where its rules match; otherwise classified here with `adb.commandFailed`-style code as other adapters do, using the device-not-running and mid-boot Captures as the evidence for what those shapes look like); a timeout stays COMMAND_TIMEOUT; a dump step that reports failure, a missing device file, or output that is not a UI tree (empty, not XML, no hierarchy root) ALWAYS gives UI_DUMP_FAILED with a 'try again' style hint, modelled on how the screenshot adapter raises SCREENSHOT_FAILED. Record in decisions.md the hint text and which Capture each mapping rests on.
- Build a stale-file guard (for example deleting the device file first) ONLY if uiautomator-dump-probe.json shows an older file can survive a failed dump; otherwise build nothing and say so in decisions.md.
- Never put raw XML or a stack trace in an error message or hint.
- Write android-ui-tree-reader.test.ts with `new Adb(new FakeCommandRunner(), {...})`: script `respondWith` for the shell step and `respondWithBytes` for the cat step from the Capture files; assert `runner.calls` equals the exact argv and timeoutMs; cover success on the tap-target and Settings Captures (the result carries `screenSize` and the flat `elements` list), device-not-running and mid-boot (if captured) giving DEVICE_NOT_BOOTED, missing-file and empty output giving UI_DUMP_FAILED, a dump step that reports failure giving UI_DUMP_FAILED (from a Capture if one was recorded, otherwise a short output labelled as synthetic), and `failTimeout` on each step giving COMMAND_TIMEOUT.
- Prove the fixed files are untouched: `git diff --stat refs/baselines/horizon-18 -- src/infrastructure/android/adb.ts src/infrastructure/command src/interface/mcp` prints nothing. If the adapter needs a change to adb.ts or the Command Runner (for example a per-call timeout), STOP and report a replan.
- Run `npm run check`.

**Files / areas**

- src/domain/ui/ui-tree-reader.ts (new)
- src/application/dump-ui.ts (new)
- src/application/dump-ui.test.ts (new)
- src/infrastructure/android/android-ui-tree-reader.ts (new)
- src/infrastructure/android/android-ui-tree-reader.test.ts (new)
- src/domain/shared/errors.ts
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**

- **Each failure shape maps to the settled error code** — `npx vitest run src/infrastructure/android/android-ui-tree-reader.test.ts` passes with cases for: device-not-running and (if captured) mid-boot giving DEVICE_NOT_BOOTED; missing-file, empty output and a failing dump step giving UI_DUMP_FAILED; `failTimeout` on each of the two steps giving COMMAND_TIMEOUT.
- **Tests pin the exact adb commands and timeouts** — `grep -n 'runner.calls' src/infrastructure/android/android-ui-tree-reader.test.ts` shows an equality assertion on the whole call list, including `uiautomator dump <path>` and `cat <path>` with the same device file path.
- **Dump UI use case checks the Device before reading** — `npx vitest run src/application/dump-ui.test.ts` passes with cases for success, unknown Device (DEVICE_NOT_FOUND), Running-but-not-Booted Device (DEVICE_NOT_BOOTED with the 'call device_boot first' hint), and an error from the port passing through unchanged.
- **Port stays pure and the fixed files are untouched** — `git diff --stat refs/baselines/horizon-18 -- src/infrastructure/android/adb.ts src/infrastructure/command src/interface/mcp` prints nothing.
- **Errors never carry XML or a stack trace** — A test in android-ui-tree-reader.test.ts feeds non-tree output containing a marker string and asserts the marker is in neither the error message nor the hint.

**Done when** — A working Dump UI slice — the `DumpUi` use case plus the `AndroidUiTreeReader` adapter — whose tests pass against the recorded Captures through a faked Command Runner with no emulator running, with `UI_DUMP_FAILED` in the ErrorCode union and returned for a failed dump step, a missing device file and output that is not a UI tree. Every check under *How to verify* passes its bar.

**Depends on** — Add the UI Tree XML parser

**Guards**

- g1: ui-tree-reader.ts is a pure interface importing only domain types (BootedDevice, UiTree); the errors.ts edit is one added union member, UI_DUMP_FAILED.
- g2: dump-ui.ts imports only src/domain and src/application/device-lookup.ts; the Android adapter and the parser are not imported here.
- g3: android-ui-tree-reader.ts imports only src/domain, the sibling adb.ts and the sibling parser; nothing from src/interface.
- g4: no console.* call is added.
- g5: all tests run from committed Captures with the fake runner; `npm run check` is run by hand with the emulator shut down.

**Rollback** — Delete the five new files and revert the UI_DUMP_FAILED line added to the errors.ts union.

<details><summary>Reference — full rubric (used by execute/verify)</summary>

**error-mapping-per-capture** (min score 8) — The adapter classifies every recorded failure as settled and each mapping is proven by a test driven from a Capture; 8 = all cases below tested, 10 = each test also asserts the hint text and that the dump step's failure stops the cat step from running.

Pass criteria:
- `npx vitest run src/infrastructure/android/android-ui-tree-reader.test.ts` passes with cases for: device-not-running and (if captured) mid-boot giving DEVICE_NOT_BOOTED; missing-file, empty output and a failing dump step giving UI_DUMP_FAILED; `failTimeout` on each of the two steps giving COMMAND_TIMEOUT.
- `grep -n 'UI_DUMP_FAILED' src/domain/shared/errors.ts` shows it as one added member of the ErrorCode union, and `git diff refs/baselines/horizon-18 -- src/domain/shared/errors.ts` shows no other change.
- The UI_DUMP_FAILED error carries a 'try again' style hint, asserted in a test.
- Any test input not read from a Capture file is labelled `synthetic` in its name.

Failure examples:
- A dump step that exits 0 while printing an error is treated as success, and the adapter reads back an older file.
- The timeout is tested on the cat step only.
- The parser's 'not a UI tree' outcome surfaces as a generic COMMAND_FAILED because the adapter does not translate it.

**exact-commands-asserted** (min score 7) — The adapter's two commands are fixed by assertion, not by inspection; 8 = `runner.calls` is compared with the full argv and timeoutMs for both steps on the success path, 10 = the failure-path tests also assert how many calls were made.

Pass criteria:
- `grep -n 'runner.calls' src/infrastructure/android/android-ui-tree-reader.test.ts` shows an equality assertion on the whole call list, including `uiautomator dump <path>` and `cat <path>` with the same device file path.
- The success tests script the fake runner from the Capture files (`respondWith` for the dump step, `respondWithBytes` for the cat step) for both the tap-target and Settings Captures and assert `screenSize` and the flat `elements` list.
- The adapter's constructor takes only `Adb` (`grep -n 'constructor' src/infrastructure/android/android-ui-tree-reader.ts`).

Failure examples:
- The test uses `toContain('uiautomator')` so a changed path or missing serial would still pass.
- The cat step's bytes are scripted from a string literal instead of the Capture, losing the non-ASCII and escape cases.
- The dump path differs between the two steps and no test notices.

**use-case-lookup-first** (min score 7) — `DumpUi` follows the tap-screen pattern and returns the plain Trimmed Dump; 8 = the four cases below are tested with a fake port, 10 = the tests also assert the port is never called when the lookup fails.

Pass criteria:
- `npx vitest run src/application/dump-ui.test.ts` passes with cases for success, unknown Device (DEVICE_NOT_FOUND), Running-but-not-Booted Device (DEVICE_NOT_BOOTED with the 'call device_boot first' hint), and an error from the port passing through unchanged.
- The success case asserts the result is exactly `{ screenSize: { width, height }, elements: [ { bounds, text, type, id } ] }` with no extra keys.
- `grep -n 'lookUpBootedDevice' src/application/dump-ui.ts` shows it is called before the port.

Failure examples:
- The use case re-wraps a port error into a new code, hiding UI_DUMP_FAILED from the agent.
- The not-Booted case is covered only in the adapter test, not in the use case test.
- The use case re-applies or re-implements the node-dropping rule that the parser already applied.

**slice-boundaries-and-fixed-files** (min score 7) — The slice adds files without changing the fixed ones and keeps device detail out of the inner layers; 8 = the diff and greps below are clean, 10 = the port file is a single interface of about six lines with no adb or XML word in it.

Pass criteria:
- `git diff --stat refs/baselines/horizon-18 -- src/infrastructure/android/adb.ts src/infrastructure/command src/interface/mcp` prints nothing.
- `grep -n -i 'adb\|xml\|uiautomator\|sdcard' src/domain/ui/ui-tree-reader.ts src/application/dump-ui.ts` prints nothing.
- A stale-file guard (such as removing the device file first) exists in the adapter only if `jq . src/infrastructure/android/__fixtures__/uiautomator-dump-probe.json` shows an older file survives a failed dump; if it exists, its command appears in the asserted `runner.calls`.

Failure examples:
- A per-call timeout option is added to `Adb.shell` to make the adapter work, instead of stopping for a replan.
- A defensive `rm` of the device file is added although the probe shows no stale-read risk, adding an untested third command.
- The device file path appears as a constant in the application layer.

**no-raw-output-in-errors** (min score 7) — What reaches the agent on failure is a code, a short message and a hint only; 8 = a test proves the device output is absent from message and hint for the UI_DUMP_FAILED cases, 10 = the same is proven for the dump step's own stderr text.

Pass criteria:
- A test in android-ui-tree-reader.test.ts feeds non-tree output containing a marker string and asserts the marker is in neither the error message nor the hint.
- `grep -n 'stack\|\.stdout\|\.stderr' src/infrastructure/android/android-ui-tree-reader.ts` shows no device output or stack being put into an error message.

Failure examples:
- The message reads 'unexpected output: <first line of XML>', leaking screen text to the agent.
- The dump step's stderr is appended to the hint to be helpful.
- Leak-freedom is assumed from reading the code, with no test.

Healer hint: The usual gap is an untested failure branch (dump exits 0 with an error line, or timeout on the first step) — add the missing case from its Capture to android-ui-tree-reader.test.ts and map it in the adapter.

</details>

### Phase 5 — Connect ui_dump to the server

Technical ID: `wire-ui-dump` · Device Automation · interface · medium blast radius

**Goal** — Offer the slice to agents as the seventeenth MCP Tool, `ui_dump`, taking `{ device }` and returning the Trimmed Dump (the Screen Size plus a flat list of UI Elements), and prove it on the real emulator — including one heavy real-app screen — with a written smoke record.

**Why** — Until the Tool is registered and described, no agent can call it. A real-emulator run with predictions written beforehand is the project's proof that the Tool does what its tests say.

**Changes**

- Create src/interface/mcp/dump-tools.ts (a new group file; ui-tools.ts and the other existing Tool files are NOT edited) exporting `dumpTools({ dumpUi: Pick<DumpUi,'execute'> }): ToolDefinition[]` built with `defineTool({ name: 'ui_dump', description, inputShape: { device }, run })`, following gesture-tools.ts.
- Write the description as prose like its neighbours: the result shape field by field (`screenSize: { width, height }` and `elements`, a flat list where each element is `{ bounds: { left, top, right, bottom }, text, type, id }`), that bounds are real screen pixels, which nodes are left out under the rule the user chose, how to tap an element (pass the centre of its bounds to `ui_tap` with image size and screen size both set to the `screenSize` this result returns), that a screen the device cannot read returns few or no elements, and every error code the Tool can return: DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, COMMAND_TIMEOUT and UI_DUMP_FAILED (the dump did not produce a UI tree — try again).
- In src/interface/main.ts construct `AndroidUiTreeReader` and `DumpUi` and spread `...dumpTools({ dumpUi })` LAST in `createServer([...])`, after gestureTools.
- In src/interface/mcp/tool-definitions.test.ts update the order test title and array to seventeen names with `ui_dump` last, add it to `realDefinitions()`, add the required-arguments line `['device']` and a description-keyword row (include UI_DUMP_FAILED and screenSize among the keywords). server.test.ts needs no edit.
- Run `npm run check`, then `git diff --stat refs/baselines/horizon-18 -- src/infrastructure/android/adb.ts src/infrastructure/command src/interface/mcp/{device,app,ui,permission,text,screen,gesture}-tools.ts` and confirm it prints nothing.
- Create docs/smoke/horizon-18-ui-dump-smoke.md with the four sections of the horizon 17 record. Fill the header (AVD, Address, screen size, baseline ref and hash, app in front, build and client) and the '## Predictions (written before the first call)' table BEFORE making any call: tools/list shows seventeen names with ui_dump last; on the tap-target app 'Tap me' has bounds 0,210,420,336 and 'Row 1' 0,407,1080,617, and `screenSize` equals the emulator's real Screen Size; on the Settings screen at least one element has a non-empty id; a `ui_tap` at the centre of the 'Tap me' bounds, with image size and screen size set to the returned `screenSize`, changes the label to 'taps: 1' in a second `ui_dump`; on the heavy screen recorded in phase capture-uiautomator-dump one `ui_dump` call succeeds, with predicted elapsed ms and JSON size taken from the timing file and the probe record; a shut-down Device gives DEVICE_NOT_BOOTED; an unknown Device gives DEVICE_NOT_FOUND.
- Run `npm run build` and drive `node dist/interface/main.js` with a throwaway MCP stdio client kept outside the repo; fill '## Results' with the raw result, elapsed ms and JSON size per call — including the one `ui_dump` call on the heavy screen, with its elapsed ms, JSON size and element count set beside the prediction — and list anything that could not be reproduced.
- Fill '## Limits and device state left behind': remove the dump file from the device, uninstall the variant app, force-stop Settings and the heavy-screen app, and state the emulator is as found; note unproven limits (rotation, very large third-party screens).
- Append to decisions.md the `ui_dump` input and result contract and the group file name.

**Files / areas**

- src/interface/mcp/dump-tools.ts (new)
- src/interface/main.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/smoke/horizon-18-ui-dump-smoke.md (new)
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**

- **Tool description lets an agent use the result without guessing** — `grep -n 'screenSize\|elements\|bounds\|left\|top\|right\|bottom\|text\|type\|id' src/interface/mcp/dump-tools.ts` shows the description naming every result field and saying bounds are real screen pixels.
- **ui_dump is listed last and the sixteen others are untouched** — `npx vitest run src/interface/mcp/tool-definitions.test.ts` passes with an order test of seventeen names ending in `ui_dump`, a required-arguments entry `['device']`, and `ui_dump` present in `realDefinitions()`.
- **Smoke record states predictions, then real results beside them** — `grep -n '^## ' docs/smoke/horizon-18-ui-dump-smoke.md` shows the four sections of the horizon 17 record, with '## Predictions (written before the first call)' above '## Results', and a header naming the AVD, Address, screen size and baseline ref hash.
- **One heavy-screen call is measured against its prediction** — The Predictions table has a heavy-screen row with predicted elapsed ms and JSON size, and the screen named matches the one in `jq . src/infrastructure/android/__fixtures__/uiautomator-dump-probe.json`.
- **Device state and repo are clean after the smoke run** — '## Limits and device state left behind' states the dump file was removed from the device, the variant app uninstalled, and Settings and the heavy-screen app force-stopped, each with its command.

**Done when** — docs/smoke/horizon-18-ui-dump-smoke.md — a real-emulator record, predictions first, showing `ui_dump` listed seventeenth and returning `screenSize` plus correct bounds, text, type and a non-empty id, with a tap made from a dumped bound landing on its control and one heavy-screen call recorded with its elapsed ms and JSON size. Every check under *How to verify* passes its bar.

**Depends on** — Add the Dump UI use case and Android adapter

**Guards**

- g3: no infrastructure file is edited in this phase; dump-tools.ts and main.ts are interface files, which may import inward.
- g4: dump-tools.ts and main.ts add no console.* call other than existing console.error use; the Tool result goes through the server's result mapper, never stdout directly.
- g5: `npm run check` is run by hand with the emulator shut down before the smoke run; the smoke client lives outside the repo and adds no test that needs an emulator.

**Rollback** — Remove the `...dumpTools(...)` spread and wiring from main.ts, restore tool-definitions.test.ts to sixteen names, and delete dump-tools.ts and the smoke record.

<details><summary>Reference — full rubric (used by execute/verify)</summary>

**description-usable-by-agent** (min score 7) — The `ui_dump` description states the result, the tap recipe, the left-out nodes and every error code in prose like its neighbours; 8 = all bullets below hold, 10 = an agent could tap an element correctly from the description alone, including the unreadable-screen caveat.

Pass criteria:
- `grep -n 'screenSize\|elements\|bounds\|left\|top\|right\|bottom\|text\|type\|id' src/interface/mcp/dump-tools.ts` shows the description naming every result field and saying bounds are real screen pixels.
- The description says how to tap: pass the centre of an element's bounds to `ui_tap` with image size and screen size both set to the returned `screenSize`.
- The description names DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, COMMAND_TIMEOUT and UI_DUMP_FAILED, states which nodes are left out under the chosen rule, and says an unreadable screen returns few or no elements.
- The keyword row for `ui_dump` in `src/interface/mcp/tool-definitions.test.ts` includes `UI_DUMP_FAILED` and `screenSize`.

Failure examples:
- The description tells the agent to tap the bounds but omits that image size and screen size must both be the returned `screenSize`.
- The node-dropping rule is not mentioned, so an agent reads a missing container as a missing screen.
- Only three of the four error codes are listed.

**registered-seventeenth** (min score 7) — The Tool is wired through a new group file only; 8 = the order test and the diff below are clean, 10 = main.ts changes are limited to the two constructions and one spread line.

Pass criteria:
- `npx vitest run src/interface/mcp/tool-definitions.test.ts` passes with an order test of seventeen names ending in `ui_dump`, a required-arguments entry `['device']`, and `ui_dump` present in `realDefinitions()`.
- `git diff --stat refs/baselines/horizon-18 -- src/infrastructure/android/adb.ts src/infrastructure/command src/interface/mcp/{device,app,ui,permission,text,screen,gesture}-tools.ts` prints nothing.
- `grep -n 'dumpTools' src/interface/main.ts` shows `...dumpTools({ dumpUi })` as the last spread in `createServer([...])`, after gestureTools.
- `grep -n 'console\.\|process.stdout' src/interface/mcp/dump-tools.ts` prints nothing.

Failure examples:
- `ui_dump` is added inside ui-tools.ts because the name starts with `ui_`, editing a fixed file.
- The order array is updated but the test title still says sixteen.
- `dumpTools` takes the concrete `DumpUi` class instead of `Pick<DumpUi,'execute'>`, so the test needs a real adapter.

**smoke-predictions-first** (min score 7) — docs/smoke/horizon-18-ui-dump-smoke.md follows the horizon 17 record and every prediction has a matching observed result; 8 = all predicted rows below have a result with raw output, 10 = each mismatch or unreproducible item is listed and explained rather than omitted.

Pass criteria:
- `grep -n '^## ' docs/smoke/horizon-18-ui-dump-smoke.md` shows the four sections of the horizon 17 record, with '## Predictions (written before the first call)' above '## Results', and a header naming the AVD, Address, screen size and baseline ref hash.
- Results show `tools/list` with seventeen names and `ui_dump` last, 'Tap me' at 0,210,420,336, 'Row 1' at 0,407,1080,617, `screenSize` equal to the real screen size, and a Settings element with a non-empty id.
- Results show a `ui_tap` at the centre of the 'Tap me' bounds followed by a second `ui_dump` whose label reads 'taps: 1'.
- Results show DEVICE_NOT_BOOTED for a shut-down Device and DEVICE_NOT_FOUND for an unknown one, each with the raw Tool Result.

Failure examples:
- The predictions table is filled in after the run and matches the results to the millisecond.
- The tap round-trip is confirmed by a screenshot instead of a second `ui_dump`, so the dump is never shown reflecting a change.
- Results are summarised as 'as predicted' with no raw result, elapsed ms or JSON size.

**heavy-screen-call-recorded** (min score 7) — The record proves the Tool on the heavy screen named in the probe JSON; 8 = elapsed ms, JSON size and element count are set beside predictions taken from the timing file and probe record, 10 = the elapsed time is also compared with the 30 s step limit and the 60 s client limit in one line.

Pass criteria:
- The Predictions table has a heavy-screen row with predicted elapsed ms and JSON size, and the screen named matches the one in `jq . src/infrastructure/android/__fixtures__/uiautomator-dump-probe.json`.
- Results give that call's elapsed ms, JSON byte size and element count next to the predicted values, with `ok: true`.
- A difference in element count from the probe record's Decision number is stated and explained (the live screen may differ) rather than left silent.

Failure examples:
- The heavy call is run on the Settings top screen because the Play Store needed a network connection, without saying so.
- Elapsed time is recorded but JSON size is not, so the size risk stays unmeasured.
- The prediction row quotes numbers that appear in neither the timing file nor the probe record.

**emulator-left-as-found** (min score 7) — The run leaves no trace on the Device or in the repo and names what stays unproven; 8 = every cleanup below is stated with the command used, 10 = each cleanup is followed by a check command and its output (for example `adb shell ls` showing the file gone).

Pass criteria:
- '## Limits and device state left behind' states the dump file was removed from the device, the variant app uninstalled, and Settings and the heavy-screen app force-stopped, each with its command.
- The same section names rotation and very large third-party screens as unproven limits.
- `git status --porcelain` shows no smoke client script, `dist` output or scratch file added to the repo, and `npm run check` passes with the emulator shut down.

Failure examples:
- The tap-target app is uninstalled but the dump file is left on /sdcard.
- The throwaway MCP stdio client is committed under tools/.
- Cleanup is asserted in one sentence with no commands.

Healer hint: The most common failure is a smoke record missing a predicted row's result or a cleanup step — rerun that single call or cleanup command on the emulator and paste its raw output into the Results or Limits section.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Template slice: horizon 17 ui_tap | Slice sizes: src/domain/input/screen-tapper.ts 6 lines (port `tap(device: BootedDevice, point: ScreenPoint): Promise<void>`), src/application/tap-screen.ts 31, src/infrastructure/android/android-screen-tapper.ts 13 (+86-line test), src/interface/mcp/gesture-tools.ts 94. The use case takes `readonly DeviceCatalog[]` plus the port, calls `lookUpBootedDevice(this.catalogs, input.device)` first and returns a plain object. | src/application/tap-screen.ts | ui_dump copies this shape: a small domain port taking BootedDevice, a use case of about 20 lines, an adapter taking only `Adb`. Device lookup already yields DEVICE_NOT_FOUND and DEVICE_NOT_BOOTED (hint 'call device_boot first') from src/application/device-lookup.ts (27 lines), so no new lookup code. |
| Adapter tests: faking the Command Runner | Adapter tests build `new Adb(new FakeCommandRunner(), {adbPath, commandTimeoutMs})`, load Captures with `readFileSync(new URL('./__fixtures__/<cmd>.<case>.{exitcode,stdout,stderr}.txt', import.meta.url))`, and assert `runner.calls` equals exact argv plus timeoutMs. The fake (85 lines) has respondWith, respondWithSequence, failNotFound, failTimeout and a separate respondWithBytes map for runBytes; an unscripted command rejects. | src/infrastructure/command/fake-command-runner.ts | A two-step dump test scripts `respondWith` for the shell call and `respondWithBytes` for the exec-out cat call, with no fake changes. A timeout on exec-out is already supported (runBytes falls back to a scripted error). The XML Capture must be stored so the test can feed it as bytes. |
| adb.ts: shell and execOut contracts | `shell(serial, args): Promise<CommandOutput>` and `execOut(serial, args): Promise<Uint8Array>` (145 lines). Neither takes a per-call timeout; both use config.commandTimeoutMs (30_000 in main.ts). Only `install` accepts timeoutMs. shell returns non-zero exits to the caller; execOut throws COMMAND_FAILED on any non-zero exit. The Node runner sets no maxBuffer, only a SIGKILL timer raising COMMAND_TIMEOUT. | src/infrastructure/android/adb.ts | `shell(['uiautomator','dump',path])` then `execOut(['cat',path])` works with adb.ts untouched, and the adapter must decode the Uint8Array as UTF-8 itself. Each step has a fixed 30 s limit, so two steps can total 60 s, which equals the MCP client limit. If the timing Capture needs a shorter or longer per-call limit, that is a stop-and-replan. |
| adb.ts: error shapes already mapped | shell maps stderr exactly `adb: device '<serial>' not found` to DEVICE_NOT_BOOTED 'is not running', and exit 20 + empty stdout + `cmd: Can't find service: <word>` to DEVICE_NOT_BOOTED 'has not finished booting'. execOut maps exit 255 with `error: device '<serial>' not found` or `error: device offline` to DEVICE_NOT_BOOTED. shell has no 'device offline' rule. | src/infrastructure/android/adb.ts | `uiautomator` is not a `cmd` service call, so its mid-boot shape is unlikely to match the exit-20 rule; the mid-boot Capture decides. An unmapped mid-boot shape must be classified in the new adapter (as other adapters do with `adb.commandFailed`) or raised as a stop-and-replan, not fixed by editing adb.ts. |
| No uiautomator Capture of the dump command itself | No `uiautomator*` file exists among the 251 files in __fixtures__. The only real XML is embedded as `rawReadbackOutput` strings in text-field-readback-control.json (lines 324, 367, 400). The string 'hierchary' / 'dumped to' appears nowhere in src, docs/smoke, tools or roadmap memory, and no stdout, stderr or exit code of the dump step was ever recorded, nor any timing. | src/infrastructure/android/__fixtures__/text-field-readback-control.json | The Capture phase is real work, not a formality: dump-step stdout/stderr/exit for success, mid-boot and not-running, plus timing, are all unknown. The blocker at docs/roadmaps/emulator-mcp/blockers.md lines 58 and 64 stays open until then. Do not write the expected stdout text into the plan as fact. |
| What the hand-run read-back does show | Device path used was /sdcard/mcp-readback.xml. XML starts `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0"><node index=... text resource-id class package content-desc checkable checked clickable enabled focusable focused scrollable long-clickable password selected bounds="[0,0][1080,2400]" drawing-order=...`. Escapes seen: `&gt;`, `&#10;`. An attribute containing a double quote is written with single-quote delimiters (horizon-12 smoke line 876). | docs/smoke/horizon-12-ui-type-smoke.md | The parser must handle a single-quoted XML declaration, both attribute delimiters, named and numeric character references, and the `[l,t][r,b]` bounds form. The root carries `rotation`, which bears on the bounds-versus-tap risk. The embedded text-field XML can seed a parser test but is not a Capture of the command. |
| Tool registration and pinned order | src/interface/main.ts is 121 lines; `createServer([...])` spreads seven groups in order deviceTools(4), appTools(6), uiTools(1: ui_press_key), permissionTools(1), textTools(1), screenTools(1), gestureTools(2) = 16 Tools. src/interface/mcp/tool-definitions.test.ts (216 lines) pins the names in `it('lists the sixteen Tools in the order agents see them')`, rebuilds the list in its own `realDefinitions()`, and pins required arguments and description keywords per Tool. | src/interface/mcp/tool-definitions.test.ts | One phase must edit main.ts and tool-definitions.test.ts together: the title, the order array, `realDefinitions()`, a required-arguments line (['device']) and a description-keyword row. server.test.ts (214 lines) uses its own fake definitions and pins no count, so it needs no edit. |
| Tool group file choice | An existing file src/interface/mcp/ui-tools.ts (26 lines) holds only ui_press_key and is spread third. Horizons 12 and 17 each added a new group file (text-tools.ts 28 lines, gesture-tools.ts 94) rather than extending it. Group functions take `{ name: Pick<UseCase,'execute'> }` and return `ToolDefinition[]` built with `defineTool({name, description, inputShape, run})`; plain-object results are wrapped by the server. | src/interface/mcp/ui-tools.ts | Adding ui_dump to ui-tools.ts would put it fourth-from-middle and break 'registered last'. A new group file spread after gestureTools is needed; it cannot be named ui-tools.ts, so pick a distinct name. Descriptions are long prose strings listing result shape and every error code, and tests check keywords in them. |
| Capture naming and recording procedure | Captures are `<command>.<scenario>.{stdout,stderr,exitcode}.txt` (for example input-tap.success/mid-boot/device-not-running) plus `<command>.timing.txt`, a TSV with header `scenario wall_clock_s command`. Binary output used `screencap.<scenario>.summary.json` instead. Probes are `*-probe.json`. No recording script exists in the repo (no scripts/ folder, no .sh or .mjs outside tools/test-apk); Captures were recorded by hand. | src/infrastructure/android/__fixtures__/input-tap.timing.txt | The Capture phase is hand-run with no script to reuse. It needs two command families (the dump step and the cat step), each with success, mid-boot and device-not-running scenarios, and the success XML stored as a file. Name them consistently, for example uiautomator-dump.* and a separate prefix for the cat read. |
| Timeout rule and timing.txt footer | screencap.timing.txt ends with a line stating the limit, the rule and the result: 'slowest run 0.768 s x3 = 2.3 s, rounded up to the next 5 s = 5 s ... under 30 s, so the Adb default fits'. decisions.md records the same rule per Tool (lines 92, 93, 110, 196). Only install has its own timeout (35_000, set in main.ts via the adapter config). | src/infrastructure/android/__fixtures__/screencap.timing.txt | The timing Capture must time both steps and end with the same rule line. The outcome is either 'default 30 s fits' or a stop-and-replan, because Adb.shell and Adb.execOut accept no timeout argument. Timing should include a screen heavier than the test app, since the existing runs note a loaded emulator is unmeasured. |
| Test APK variants carry no resource-id | tools/test-apk/build.sh has five variants: default com.example.testapp, --no-launcher .nolauncher, --with-permission .permission, --with-text-field .textfield, --with-tap-target .taptarget. `aapt2 link` runs with only the manifest, no res folder. No MainActivity.java calls setId or setContentDescription; views are created in code with setText only. The recorded XML shows `resource-id=""` and `content-desc=""`. | tools/test-apk/build.sh | No existing variant can prove the `id` field non-empty. System nodes in the same dump (android:id/content, status bar) may carry ids, which the success Capture will show. Otherwise the plan needs either a Capture of a system screen such as Settings or the launcher, or a new variant; `View.setId(int)` without resources will not give a named resource-id. |
| Smoke target facts | The tap-target variant has known values on the 1080x2400 API 36.1 emulator: button 'Tap me' at bounds [0,210][420,336] and the only clickable="true" node, label 'taps: 0', 60 rows 'Row 1'..'Row 60' with Row 1 at [0,407][1080,617]. The build script's usage message and the README sentence 'all four can be installed at once' are out of date for five variants. | tools/test-apk/README.md | The tap-target variant gives ready predictions for bounds, text and type in the smoke, and a scrolled list shows which off-screen rows uiautomator reports. It gives nothing for `id`. The AVD is Medium_Phone_API_36.1, the only one on this machine. |
| Dependencies: no XML parser present | package.json pins exactly three runtime dependencies: @modelcontextprotocol/sdk 1.31.0, sharp 0.35.5, zod 4.6.5. Dev dependencies use caret ranges (eslint, typescript 6, typescript-eslint, vitest 5, @types/node). Searching node_modules to depth 4 for xml, sax, htmlparser2, parse5, entities and txml directories found none, top-level or nested. Node engine is >=24. | package.json | There is no transitive parser to reuse for free: a library means a real fourth exact-pinned dependency and an install, and Node has no built-in XML parser. The probe must install candidates outside the repo (the horizon-16 shrink probe is the precedent, docs/smoke/horizon-16-shrink-probe.md) so no package.json edit precedes the user's choice. |
| Spec ui_dump content | docs/emulator_mcp.md (2132 lines) has no input/output schema for ui_dump. It lists the name (lines 183, 1306, 1815), gives `adb shell uiautomator dump /sdcard/window_dump.xml` then `adb pull` (814-815, 1422), a sample node with text, resource-id, content-desc, clickable, enabled, bounds (lines 820-830), UI_DUMP_FAILED and ELEMENT_NOT_FOUND in section 25 (line 1630), and a risk note 'can be slow or fail' with retry and brief caching (1977-1985). | docs/emulator_mcp.md | The Trimmed Dump shape is not defined by the spec at all, so it is purely the user's preview decision. The spec reads the file with `adb pull` to the host; the repo's proven route is `exec-out cat`, which writes no host file. Retry and caching are spec suggestions only and are not required by this task. |
| ErrorCode list | src/domain/shared/errors.ts (24 lines) defines nine codes: ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, APP_INSTALL_FAILED, SCREENSHOT_FAILED. UI_DUMP_FAILED is absent. The file's header says each Tool adds the codes it first emits, named from spec section 25. SCREENSHOT_FAILED is raised by the adapter when bytes are not a PNG, with hint 'try again'. | src/domain/shared/errors.ts | The screenshot adapter is the direct precedent for 'output is not what was asked for': android-screen-capturer.ts (27 lines) checks the content and raises a Tool-specific code. Adding UI_DUMP_FAILED is a one-line union edit in the domain, allowed by the file's own rule if a Capture or the not-a-UI-tree check justifies it. |
| Domain folders and glossary | src/domain has app, device, input, permission, screen, shared; there is no `ui` folder. GLOSSARY.md (153 lines, one context 'Device Automation') defines Screenshot, Shown Size, Screen Size, Image Point, Screen Point, Tap, Swipe; it has no UI tree, UI Element, bounds or Trimmed Dump term. Screen Point lists 'screen point, coordinate, position' under Image Point's avoid list. | GLOSSARY.md | The plan must choose where the port and the element type live: a new src/domain/ui folder or the existing src/domain/screen. New glossary terms are needed for the tree, an element and its bounds, written in the existing bold-term plus _Avoid_ format, and bounds should be defined in terms of the existing Screen Size and Screen Point. |
| Bounds versus ui_tap input space | ui_tap does not take Screen Points. Its inputs are x, y as an Image Point plus image_width, image_height, screen_width, screen_height, all required; the server maps to the real screen with toScreenPoint. The horizon-17 smoke shows a tap with image size equal to screen size (1080x2400) passes through unchanged: imagePoint {210,273} gives screenPoint {210,273}. | src/interface/mcp/gesture-tools.ts | An agent tapping from ui_dump bounds must pass both sizes as the real Screen Size, and ui_dump with only the four fields does not tell it that size. The ui_dump description should say how to tap a bound, and the root node's bounds (or a screen size field) is the only source in the dump; raise this at the shape preview. |
| guard g1/g2: layer import rules on the new slice | eslint.config.js applies no-restricted-imports by layer: domain and application files may not import infrastructure, interface, child_process or fs. Fixture-reading tests therefore live beside the adapters in src/infrastructure/android, using node:fs. Interface files may import domain constants directly, as gesture-tools.ts imports IMAGE_POINT_RULE from the domain. | eslint.config.js | The XML parser, and any XML library import, must sit in src/infrastructure/android next to its Capture-driven test, in the style of adb-install-parser.ts (43 lines + 127-line test). The domain holds only the port and the plain element type; no XML or parsing vocabulary may appear in src/domain or src/application. |
| guard g5: check runs with no emulator, no hook or CI | `npm run check` is typecheck, eslint and `vitest run`, run by hand only; there is no git hook and no CI. Every existing test runs from committed fixtures with the fake runner. One file in the template slice, android-screen-capturer.ts, uses double quotes while the rest use single quotes, so no formatter is enforced by lint. | package.json | All parser and adapter tests must read committed Captures and never call adb. Each phase's exit check is `npm run check` run by hand. Missing guard: there is no formatter or quote-style rule and no automated gate, so style consistency rests on following the neighbouring files. |
| Baseline ref convention | `git for-each-ref refs/baselines` lists horizon-09 through horizon-17; there is no horizon-18 ref. refs/baselines/horizon-17 points at d0f099b (the 'Horizon 16' commit); HEAD is 46002dd 'Horizon 17'. The rule is in decisions.md line 101: unchanged-file checks compare against a baseline snapshot ref taken before the first edit, not HEAD. The working tree currently has uncommitted roadmap-file moves and an edited discoveries.md, no src changes. | docs/roadmaps/emulator-mcp/decisions.md | The first phase must create refs/baselines/horizon-18 before any edit, and the 'adb.ts, Command Runner and existing Tool files unchanged' criterion is checked with `git diff refs/baselines/horizon-18 -- <paths>`. The procedure is documented only as that one decision line; the smoke record states the ref and its hash in its header. |
| Smoke record structure | docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md has a header block (AVD, Address, screen size, baseline ref and hash, app in front, build and client used), then '## Predictions (written before the first call)' as a table, '## Results' as a table with raw result, read-back and elapsed ms, and '## Limits and device state left behind'. The client is an ad hoc MCP SDK StdioClientTransport script kept outside the repo, spawning `node dist/interface/main.js` after `npm run build`. | docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md | There is no smoke script in the repo to reuse; the smoke phase writes a throwaway client outside the repo and records the same four sections in docs/smoke/horizon-18-ui-dump-smoke.md. Earlier smokes covered tools/list count, a shut-down Device and an unknown Device, and listed what could not be reproduced. The left-as-found section must cover the installed variant and the file left on /sdcard. |

## Repo guards this plan works under

| Guard | What it enforces | When it fires | Where defined | Phases and how they comply |
|---|---|---|---|---|
| g1 | Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 3: src/domain/ui/ui-tree.ts holds plain types (and at most one pure function) importing only from src/domain; no fs, no XML library.; Phase 4: ui-tree-reader.ts is a pure interface importing only domain types (BootedDevice, UiTree); the errors.ts edit is one added union member, UI_DUMP_FAILED. |
| g2 | Files under src/application may not import from src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 4: dump-ui.ts imports only src/domain and src/application/device-lookup.ts; the Android adapter and the parser are not imported here. |
| g3 | Files under src/infrastructure may not import from src/interface (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: only .txt and .json fixture files are added under src/infrastructure/android/__fixtures__/; no TypeScript file is created or edited, so no import can cross toward src/interface.; Phase 3: the parser imports only src/domain and, if chosen, the XML library; nothing from src/interface. Its test reads fixtures with node:fs, which is allowed in src/infrastructure.; Phase 4: android-ui-tree-reader.ts imports only src/domain, the sibling adb.ts and the sibling parser; nothing from src/interface.; Phase 5: no infrastructure file is edited in this phase; dump-tools.ts and main.ts are interface files, which may import inward. |
| g4 | console.* is an error everywhere except console.error, because stdout carries the MCP protocol (no-console); type-aware typescript-eslint recommended rules also apply. | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 3: no console.* call is added.; Phase 4: no console.* call is added.; Phase 5: dump-tools.ts and main.ts add no console.* call other than existing console.error use; the Tool result goes through the server's result mapper, never stdout directly. |
| g5 | npm run check (strict tsc --noEmit, eslint, vitest run) must pass with no emulator running. | run by hand / by VERIFY as the automated gate; no git hook or CI runs it | package.json (scripts.check) + docs/roadmaps/emulator-mcp/decisions.md | Phase 1: no source or test file changes; `npm run check` is run by hand at the end and must stay green with the emulator shut down.; Phase 2: nothing under src/ and no package.json change; candidates are installed only in a temp folder outside the repo, so `npm run check` is unaffected.; Phase 3: tests read committed Captures only and never call adb; `npm run check` is run by hand.; Phase 4: all tests run from committed Captures with the fake runner; `npm run check` is run by hand with the emulator shut down.; Phase 5: `npm run check` is run by hand with the emulator shut down before the smoke run; the smoke client lives outside the repo and adds no test that needs an emulator. |

## Out of Scope

- `ui_tap` by selector — next horizon in the agreed build order; this horizon only produces the UI tree it will later search.
- Selector value object and selector matching (by text, id, content-desc) — no Tool in this horizon consumes a selector, so building it now would be speculative.
- `ui_wait_for` and `ui_assert` — later horizons; they need selectors and polling, neither of which `ui_dump` requires.
- The spec's selector argument on `ui_type` — deferred in horizon 12 until a selector exists; a UI tree read alone does not deliver it.
- `open_url` — third in the agreed order; its quoting probe and URL-handler test target are untouched here.
- iOS `ui_dump` and the UNSUPPORTED_ON_IOS_SIMCTL path — no iOS driver exists yet and the user decided against iOS before the Android pipeline works end to end.
- Saving the raw XML or the JSON as a file under the Artifacts Directory — the task asks for trimmed JSON returned to the agent; a file store for dumps is unrequested.
- Filtering, searching, paging or depth-limiting options on `ui_dump` — beyond the fixed Trimmed Dump shape; size handling for large trees is recorded as a risk, not built.
- Retry, UI-tree caching or idle-wait logic around `uiautomator dump` (spec section on slow dumps) — no Capture yet shows it is needed; one call, one dump.
- Mapping bounds to a Shown Size or reading `wm size` — bounds stay in real screen pixels; horizon 17 already decided the server is stateless about image sizes.
- `screen_info`, `screen_wait_for_change`, `device_demo_mode` and UI tree fingerprinting — later items of the dataset build order, each its own horizon.
- "Boot port and Ownership" refactoring from docs/architecture-backlog.md — carried forward; due only when a horizon next touches device lifecycle.
- An ESLint rule forbidding image-library, node:zlib or XML-library imports outside src/infrastructure — a guard change is its own phase and only when the user asks; it stays a grep check.
- Changes to adb.ts, the Command Runner or the sixteen existing Tools — standing decisions keep them fixed; a real need is a stop-and-replan.
- Proving bounds under rotation, `wm size` override or cutouts, and observing whether the MCP client rescales the Inline Image — open unknowns that this Tool neither depends on nor resolves.
- The older open questions (ui_type clipboard paste, adb uninstall refusal text, real .apk install timing, monkey exit 137, logcat output, configurable artifacts_dir, partial .png after a failed write) — unrelated to reading the UI tree.
- Selector value object and selector matching (by text, id, content-desc) plus `ui_tap` by selector — fails 'needed by this slice': no Tool in this horizon consumes a selector; it is the next horizon in the agreed build order.
- `ui_wait_for` and `ui_assert` — fail 'needed by this slice': they need selectors and polling, which `ui_dump` does not.
- Retry, idle-wait or UI Tree caching around `uiautomator dump` — fails 'evidence of need': built only if a Capture shows the dump failing or stalling; the capture phase records any such shape for the next horizon.
- Filtering, paging, depth-limit or max-size options on `ui_dump` — fail 'requested by the task': the task fixes one Trimmed Dump shape; large-tree size is recorded as a limit in the smoke record.
- Extra element fields (content-desc, clickable, enabled, package) — fail 'requested by the task' unless the user adds them at the shape confirmation; the task names bounds, text, type, id only.
- Saving the raw XML or JSON under the Artifacts Directory — fails 'requested by the task': the task asks for JSON returned inline; a dump file store is unrequested.
- A new test-app variant carrying a named resource-id — fails 'simpler alternative exists': a Capture and smoke call on the Settings system screen prove the id field; revisit only if no system screen yields a resource-id.
- A separate domain phase for the UI Element types and port — fails 'worth its own phase': the types are a few lines and ride with the parser; the port rides with the slice (small-slice rule).
- A per-call timeout on Adb.shell / Adb.execOut — fails 'evidence of need' and is forbidden by standing decisions: only a timing Capture over the 30 s limit would raise it, and then as a stop-and-replan.
- A stale-device-file guard or unique per-call device file name (concurrent dumps on one Device) — fails 'evidence of need' as a planned phase: built inside the slice only if the probe JSON shows an older file surviving a failed dump.
- Mapping Bounds to a Shown Size, reading `wm size`, or proving bounds under rotation or a size override — fail 'needed by this slice': bounds stay in real screen pixels and the server is stateless about image sizes (horizon 17 decision).
- An ESLint rule forbidding XML-library imports outside src/infrastructure — fails 'requested by the task': a guard change is its own phase only when the user asks; a grep check is used instead.
- iOS `ui_dump` and the UNSUPPORTED_ON_IOS_SIMCTL path — fail 'needed by this slice': no iOS driver exists and the user decided against iOS for now.
- 'Boot port and Ownership' refactor from docs/architecture-backlog.md — fails 'needed by this slice': `ui_dump` touches no device lifecycle; carried into the next Planning Brief.
- Fixing the out-of-date usage text in tools/test-apk/build.sh and README ('all four can be installed at once') — fails 'requested by the task': unrelated tidy-up, noted for a later horizon.

## Success Criteria

- All of the following are observable. (1) An MCP client over stdio lists seventeen Tools, with `ui_dump` registered last; the sixteen existing Tools keep their names, order, inputs and results. (2) Against a Booted Android emulator showing a known test-app screen, `ui_dump` with a validated { device } input returns a Tool Result {ok:true,...} whose UI Elements each carry bounds as four whole numbers in real screen pixels (the Screen Point space `ui_tap` already uses), text, type (the node's class) and id (the node's resource-id), in a flat list, beside the real Screen Size (screenSize), and nothing outside that settled Trimmed Dump shape; XML escapes are undone and attribute values delimited by single quotes are read correctly (horizon 12 discovery). (3) Captures of the real command output on API 36.1 (success, mid-boot, Device not running, plus timing) are committed under src/infrastructure/android/__fixtures__/ before any parser or adapter code exists, and the parser's tests run against them. (4) Failures map to existing or newly justified error codes with a hint: unknown Device gives DEVICE_NOT_FOUND, a Running but not Booted Device gives DEVICE_NOT_BOOTED, a timeout gives COMMAND_TIMEOUT, and a dump step that reports failure, a missing device file, or output that is empty or not a UI tree always gives the new code UI_DUMP_FAILED with a 'try again' hint; no stack trace or raw XML reaches the agent on failure. (5) The XML parsing method (library or small hand-written parser) is chosen by the user after a measured probe, and no src or package.json edit precedes that choice; the node-dropping rule is chosen by the user from the same measurements, including one heavy real-app screen, and both choices are recorded in the probe record. (6) The command timeout is set from the timing Capture by the slowest-x3-rounded-up-to-5-s rule and fits the Adb limits; adb.ts, the Command Runner and the existing Tool files are unchanged against the horizon-18 baseline ref, or any needed change was surfaced as a stop-and-replan. (7) `npm run check` (typecheck, lint with layer import rules, tests) is green with no emulator running, with unit tests covering command construction, XML and bounds parsing, trimming, and every error path through a faked Command Runner. (8) A manual real-emulator smoke run with predictions written before observation is recorded at docs/smoke/horizon-18-ui-dump-smoke.md, and the emulator is left as found. (9) GLOSSARY.md gains the new terms, and the open blocker on what `uiautomator dump` prints and how long it takes is resolved in place.
- Record uiautomator dump Captures: A committed Capture set for the dump step and the cat step under src/infrastructure/android/__fixtures__/ (four success screens — one whose XML holds a non-empty resource-id and one heavy real-app screen — the failure shapes, timing including the heavy screen, and a probe JSON that records root bounds and `rotation`), with the timeout and error-mapping conclusions written down from it.
- Measure XML parsing options and node dropping: docs/smoke/horizon-18-xml-parsing-probe.md — a measured comparison of the parsing candidates on the real Captures, plus node counts and trimmed-JSON byte sizes with and without node dropping for every Capture including the heavy one, ending with a Decision section that states the user's chosen parsing method and node-dropping rule.
- Add the UI Tree XML parser: src/infrastructure/android/ui-tree-xml-parser.ts — a tested function that turns the recorded dump XML into a flat list of UI Elements (`{ bounds, text, type, id }`) plus `screenSize`, including a non-empty id from the Settings Capture and the recorded element count on the heavy Capture, with `npm run check` green and no emulator running.
- Add the Dump UI use case and Android adapter: A working Dump UI slice — the `DumpUi` use case plus the `AndroidUiTreeReader` adapter — whose tests pass against the recorded Captures through a faked Command Runner with no emulator running, with `UI_DUMP_FAILED` in the ErrorCode union and returned for a failed dump step, a missing device file and output that is not a UI tree.
- Connect ui_dump to the server: docs/smoke/horizon-18-ui-dump-smoke.md — a real-emulator record, predictions first, showing `ui_dump` listed seventeenth and returning `screenSize` plus correct bounds, text, type and a non-empty id, with a tap made from a dumped bound landing on its control and one heavy-screen call recorded with its elapsed ms and JSON size.

## Alignment Preview

Three concerns were raised with the first preview, and the user settled each in one round (one redirect round used):

- The JSON shape was only going to be decided mid-plan → user chose **flat list plus screen size** now; only the node-dropping rule waits for measurements.
- The rule for adding `UI_DUMP_FAILED` was ambiguous → user chose **always `UI_DUMP_FAILED`** for a dump that did not produce a UI tree.
- Only small screens were measured → user chose to **add one heavy real-app screen** to the recording, the measurements and the smoke run.

## Quality Gate

- Path: full (one review pass, as designed).
- Blockers: 0 raised, 0 discarded on evidence, 0 downgraded, 0 confirmed. No verification call was needed.
- 1 major issue, fixed: the success wording still described `UI_DUMP_FAILED` as conditional and the shape as undecided, contradicting the user's preview choices. Fixed directly in `analysis.successDefinition`, `successCriteria[0]` and two assumptions (a wording fix with one right answer, so no healer call was spent).
- Accepted debt (minor, not fixed):
  - Phase 3 is labelled `infrastructure` although it also creates the plain domain types in `src/domain/ui`.
  - Phase 3 says "reuse the existing Screen Size type if the domain already has one"; none exists in `src/domain` today, so `UiTree` declares `{ width, height }` itself and that rubric's "10" anchor cannot be reached.
  - The parser rubric names a negative-coordinate bounds failure but has no pass bullet for it.
  - `requiredMaterials` is empty although Phase 2 waits on a user answer and installs npm candidates in a temp folder.
  - The Out of Scope list repeats several items in two wordings (from the analysis and from the phase breakdown).
  - Phase 5 carries both the Tool registration and the smoke record; split the smoke out if it grows.
  - "Screen Size" is used in phases but is not in this horizon's term list (it is in GLOSSARY.md).
- Verdict: passed with the one major fixed and 7 minor items accepted as debt.

## Cost

7 agent calls against a stated budget of 8–10: analysis, repo discovery, phase breakdown, preview review, one re-cut after the user's preview answers, verification checks, quality review. No stage overran. No next-horizon preparation call ran because nothing was cut for size; the brief was written by hand.

## Full analysis

**Domain shape:** business — decisions.md fixes the project as business-shaped with one bounded context (Device Automation), and this horizon adds a domain concept an agent and a QA engineer would name — the UI tree of a Device and its elements — with the XML reading confined to the infrastructure layer.

| Term | Meaning |
|---|---|
| Device | An emulator an agent can act on, known by its Name and, while Running, its Address; `ui_dump` requires it to be Booted. |
| Booted | A Running Device that is ready to take app commands, which is the state a UI tree can be read in. |
| Tool | One operation this server offers to an agent; `ui_dump` becomes the seventeenth. |
| Capture | A committed fixture holding the exact command line, stdout, stderr and exit code of a command run on the real emulator, recorded before any parser is written. |
| UI Tree | The hierarchy of everything a Booted Device's screen currently shows, as reported by the device at one moment. |
| UI Element | One node of the UI Tree, described to the agent by its Bounds, text, type (class) and id (resource-id). |
| Bounds | The rectangle a UI Element occupies on the real device screen, in the same pixel space as Screen Size and Screen Point. |
| Trimmed Dump | The JSON form of the UI Tree that `ui_dump` returns, keeping only the agreed fields of each UI Element and dropping everything else the device reports; reading it is the Dump UI use case. |

**Assumptions**

- This is horizon 18 of the existing emulator-mcp project and extends existing code; horizon 17 (ui_tap and ui_swipe by coordinates) is completed with sixteen Tools registered (state.md).
- Scope is exactly one new Tool, `ui_dump`, Android only, following the build order agreed with the user on 2026-10-03 (ui_dump, then ui_tap by selector, then open_url); the one-Tool-per-horizon rule is back in force after horizon 17's one-off exception.
- The standing quality bar applies: production quality, `npm run check` green with no emulator, Captures recorded before any parser is written, and a manual real-emulator smoke run recorded under docs/smoke/.
- XML parsing method is an open decision settled the horizon-16 way: a measured probe of the candidates on real Captures, then a user choice, before any src or package.json edit.
- The Trimmed Dump shape is settled by the user at the horizon 18 preview: { screenSize: { width, height }, elements: [ { bounds: { left, top, right, bottom }, text, type, id } ] } — a flat list, camelCase, real screen pixels; only the node-dropping rule (keep all, or drop nodes with empty text and empty id) is still open and is chosen after the measurements.
- Bounds are reported in real screen pixels, the same space as Screen Size and Screen Point; horizon 17 proved screenshot pixels equal `input tap` coordinates on the default portrait emulator, so no mapping to a Shown Size is built into `ui_dump`.
- The dump is obtained by the mechanism already proven by hand in the horizon 12 and 17 smokes (`adb shell uiautomator dump <device file>` then `adb exec-out cat <device file>`), using the existing Adb.shell and Adb.execOut methods without editing adb.ts; the Captures decide whether this holds.
- Input is { device } only, validated through Device lookup requiring Booted, as every other Tool does; inputs follow the task wording in snake_case, results are camelCase.
- The Tool lives in a new group file under src/interface/mcp/ spread last in main.ts (seventeenth), and existing Tool files are not edited, following the horizon 12 and 17 precedent.
- The UI tree is returned inline in the Tool Result as JSON; no file is written to the Artifacts Directory, because the task asks for trimmed JSON and the spec's XML artifact paths are not requested.
- UI_DUMP_FAILED is added unconditionally, first emitted by the Android UI tree adapter for a failed dump step, a missing device file or output that is not a UI tree (user choice at the horizon 18 preview, mirroring SCREENSHOT_FAILED); no other new code is added.
- An existing tools/test-apk variant (text field, or the horizon-17 tap/scroll variant) is a sufficient smoke target with known text and ids; a new variant is added only if the Captures show none carries a resource-id.
- "Boot port and Ownership" from docs/architecture-backlog.md is carried forward into the next brief and not scheduled here, because `ui_dump` touches no device lifecycle.
- domainShape stays business with the single bounded context Device Automation and the four enforced layers, as fixed in decisions.md.

**Risks**

- `uiautomator dump` behaviour on API 36.1 is known only from smoke-level notes: it may exit 0 while printing an error (for example 'could not get idle state' on an animating screen), fail mid-boot in a shape Adb does not yet map, or take long enough to press on the 30 s Adb timeout and the 60 s MCP client timeout.
- The parsing-method choice can stall or reshape the horizon: a library adds a fourth runtime dependency to a project that pins exactly three, while a hand-written parser must correctly handle both quote delimiters, XML escapes, numeric character references and non-ASCII text; a wrong parser yields silently wrong text or bounds.
- The Trimmed Dump shape is a user decision not yet made; if the preview choice differs from the planned default (tree instead of list, extra fields), parser, use-case and smoke phases change.
- A real third-party app screen (the Mobbin-style dataset use) can produce a very large tree; the trimmed JSON may still be too big for the agent's context or the client, and the small test app will not reveal this.
- The dump writes a file on the Device (/sdcard/...): a stale file from an earlier call could be read back as a fresh dump if the dump step fails quietly, and concurrent calls on one Device would overwrite each other.
- The mechanism may need something Adb does not offer (a per-call timeout on shell, or a different exit-code rule); decisions keep adb.ts and the Command Runner fixed, so this would be a stop-and-replan, not a quiet edit.
- Bounds equal tap coordinates only as proven on the default portrait emulator; rotation, a `wm size` override or cutouts are unproven, so bounds could be misleading there.
- Conflict with the spec, not reopened: the spec shows device_id, snake_case artifact paths for XML dumps and a UI_DUMP_FAILED code; standing decisions (camelCase results, { device } input, codes added only with Capture evidence, server-named files) win, so the Tool will deliberately differ from the spec text.
- Screens that uiautomator cannot read (FLAG_SECURE windows, WebView or game surfaces, a keyguard) return an empty or near-empty tree that is valid output; reporting it as success may mislead an agent.
- Recording a mid-boot Capture needs hitting a short window; earlier horizons sometimes had to record it as unproven, which would leave the not-ready path resting on Adb's existing exit-20 rule only.
- The smoke run can leave the emulator changed (installed variant app, leftover dump file on /sdcard), which has caused grade failures on the left-as-found bar before.
