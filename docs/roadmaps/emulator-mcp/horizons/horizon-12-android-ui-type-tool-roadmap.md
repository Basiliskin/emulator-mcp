# Horizon 12 — Android ui_type Tool

_A "horizon" is one bounded slice of the emulator-mcp project; a "phase" is one reviewable step inside it; a "Capture" is a committed record of what a real command printed on a real emulator._

## Executive Summary

### 🎯 What are we trying to achieve?

Add `ui_type`, the thirteenth Tool: an agent sends text and it is typed into whatever field is focused on a booted Android emulator. Before any code is written, a test app with a readable text field and an experiment on a real emulator establish which texts actually arrive intact; the Tool accepts only those and rejects everything else with a clear error. It is done when `npm run check` is green without an emulator and a recorded real-emulator run shows every accepted text read back from the field byte for byte and every rejected text typing nothing.

### 🧠 Why does this change need to happen?

Text sent through `adb shell input text` is re-read twice on the device — by the device's shell and by the `input` command — so a space cuts the text, `$` expands, `;` runs a command and a non-ASCII letter crashes. `ui_type` was postponed in horizon 10 for exactly these reasons. The earlier experiment tried no quoting at all and never recorded how the typed text was observed, and no app on the emulator has a field the host can read, so today nobody can say which texts are safe. This horizon builds the measuring instrument first, then the rule, then the Tool.

### At a glance

- **Phases:** 5
- **Complexity:** Medium — two real-emulator evidence phases whose outcome sets the rule the three code phases implement; each of the first two can stop for a replan
- **Main risk:** no quoting form may survive, leaving a strict whitelist; the Tool would then reject spaces-related edge cases, a literal `%s`, non-ASCII and shell characters, and must say so openly
- **Quality target:** accepted text reads back byte for byte on a real emulator; no agent text reaches `adb shell` in a form the probe did not show to survive; unprobed characters are rejected
- **Testing focus:** evidence judged from the field read-back (never the exit code); probe-driven tests proving reject-or-proven-form; unchanged existing files against a baseline snapshot; honest smoke records with predictions written first

## Implementation plan

### Order of work

```
Phase 1 — Add a readable text field test app variant
        ↓  (the probe needs the text field and the proven read-back to judge anything)
Phase 2 — Record the quoting probe and Typed Text rule
        ↓  (the text rule the value object implements is recorded by the probe)
Phase 3 — Add Typed Text and Type Text use case
        ↓  (the adapter implements the port and delivery form fixed by the earlier phases)
Phase 4 — Add the Android text typing adapter
        ↓  (the Tool exposes the use case over the adapter, and the smoke needs the test app)
Phase 5 — Add the typing Tool and its smoke record
```

```mermaid
graph TD
  P0["1. Add a readable text field test app variant (text-field-variant-readback)"]
  P1["2. Record the quoting probe and Typed Text rule (quoting-probe-text-rule)"]
  P2["3. Add Typed Text and Type Text use case (typed-text-and-type-text-use-case)"]
  P3["4. Add the Android text typing adapter (android-text-typer)"]
  P4["5. Add the typing Tool and its smoke record (ui-type-tool-smoke)"]
  P0 --> P1
  P1 --> P2
  P2 --> P3
  P1 --> P3
  P3 --> P4
  P0 --> P4
```

### Phase 1 — Add a readable text field test app variant

Technical ID: `text-field-variant-readback` · Device Automation · cross-cutting · medium blast radius

**Goal** — Give the project a test app whose screen holds one focused text field, and prove with a Capture (a committed record of what a real command printed on a real emulator) that the host can read that field's content back byte for byte. Nothing about typing can be judged until this exists.

**Why** — The Tool being built types text into whatever field is focused, but today no app on the emulator has a text field whose content can be read from the host, so nobody can tell whether typed text arrived intact. Earlier evidence only has free-text notes like 'field showed a', with no record of how it was observed. This phase builds the target and the measuring instrument before anything is measured.

**Changes**
- Before any edit, create the local snapshot ref refs/baselines/horizon-12: run `git add -N .`, then build a tree in a temporary index (GIT_INDEX_FILE) covering only `src` and `tools`, commit it with `git commit-tree` and point the ref at it with `git update-ref` — the same recipe that made refs/baselines/horizon-11. Do not use stash, reset or clean. Confirm `git for-each-ref refs/baselines` lists horizon-12.
- Before editing build.sh, build the three existing variants (default, --no-launcher, --with-permission) and save, outside the repo, each one's `aapt2 dump badging`, `aapt2 dump xmltree --file AndroidManifest.xml` and the sha256 of its classes.dex.
- Add a fourth arm to the `case` in tools/test-apk/build.sh: `--with-text-field` -> package com.example.testapp.textfield, output test-app-text-field.apk. Replace the hard-coded Java source path on the javac line with a variable that defaults to the existing src/MainActivity.java and is set to src-text-field/MainActivity.java only by the new arm. Update the usage text for unknown arguments.
- Define the character list ONCE, in this phase: it is the single list of characters the whole horizon tests. It contains lower and upper case letters, digits, each of @ . - _ + = , : / ~ and the spec example `user@example.com`, as well as space, the two characters %s, é, ' " \ $ ` ; & | ( ) < > * ? # ! and a newline. It is recorded as a `characterList` field of text-field-readback-control.json (see below), and the later probe phase takes its cases from that field, adding none silently.
- Create tools/test-apk/src-text-field/MainActivity.java with the same class name (com.example.testapp.MainActivity) so the manifest template needs no change. It builds the screen in code (the build has no resource pipeline): one android.widget.EditText that requests focus on launch. When started with the boolean extra `selftest` set to true, it fills the field with a fixed built-in string containing every entry of the character list above (letters, digits, @ . - _ + = , : / ~, `user@example.com`, space, %s, é, ' " \ $ ` ; & | ( ) < > * ? # ! and a newline) — this is how a known difficult text gets into the field without passing through any shell.
- Rebuild the three existing variants and show their three dumps and classes.dex checksums are identical to the saved ones; build the new variant with the Android Studio JBR as JAVA_HOME and record build.sh's exit code, its 'built ...' line and `apksigner verify` output.
- On Medium_Phone_API_36.1, record the emulator's start state (`pm list packages | grep example`, `dumpsys window | grep mCurrentFocus`), install and launch the variant, and record that mCurrentFocus names the variant's activity.
- Choose the read-back mechanism by trying candidates in this order and adopting the first that passes both controls below: (1) `adb shell uiautomator dump` to a fixed device path, fetched with a fixed `adb exec-out cat`, reading the EditText node's text attribute after undoing XML escaping; (2) only if (1) fails a control, add to the variant's own source a change listener that logs the field content as hex-encoded UTF-8 under one fixed log tag, read with `adb logcat -d -s <tag>`. Every read-back command is a fixed argument list containing no probe text.
- Run two byte-exactness controls with the chosen mechanism: (a) type the plain word `hello` with the already-captured bare command and read back exactly `hello`; (b) launch with `selftest` true and read back exactly the built-in string, compared as UTF-8 bytes. Also record a read-back of the empty field.
- Write src/infrastructure/android/__fixtures__/text-field-readback-control.json: the mechanism name, the exact read-back argv, apiLevel, capture date, the `characterList` field (the one shared character list, one entry per character or example text, exactly what the built-in string contains), and per case (empty, control word, built-in string) the expected text, raw command output, decoded read-back text and whether they are equal; plus the emulator's start and end state.
- STOP AND REPLAN if neither candidate passes both controls: record the failure in blockers.md and do not start the probe phase. Do not try other mechanisms (debuggable build with run-as, clipboard, a helper keyboard) without a new plan.
- Uninstall the variant, record the end state, and update tools/test-apk/README.md (variant list and the sentence saying how variants differ).
- Append: one decisions.md line naming the chosen read-back mechanism and its fixture; pointer lines in discoveries.md; in blockers.md mark the 'what target proves ui_type success' question resolved for ui_type only (horizon-9, -10 and -11 copies) and restate the open_url half as still open.

**Files / areas**
- tools/test-apk/build.sh
- tools/test-apk/src-text-field/MainActivity.java (new)
- tools/test-apk/README.md
- src/infrastructure/android/__fixtures__/text-field-readback-control.json (new)
- docs/roadmaps/emulator-mcp/discoveries.md, decisions.md, blockers.md (lines appended)

**How to verify**
- **Evidence-only phase: old variants and all TypeScript unchanged** — `git for-each-ref refs/baselines` lists refs/baselines/horizon-12.
- **Read-back proven byte for byte on both controls** — text-field-readback-control.json has three cases (empty field, control word `hello`, built-in string), each with expected text, raw command output, decoded read-back text and an equality flag.
- **One shared character list, fully present in the app's built-in string** — `characterList` in text-field-readback-control.json has one entry per item: lower-case letters, upper-case letters, digits, each of @ . - _ + = , : / ~, the text `user@example.com`, space, the two characters %s, é, each of ' " \ $ ` ; & | ( ) < > * ? # ! and a newline.
- **Start, focus and end readings recorded as raw output** — The fixture's start state holds the raw output of `pm list packages | grep example` and of `dumpsys window | grep mCurrentFocus`, taken before install.
- **Decision and blocker lines name the mechanism and stay scoped** — decisions.md has a new line naming the adopted read-back mechanism and text-field-readback-control.json.

**Done when** — The committed Capture src/infrastructure/android/__fixtures__/text-field-readback-control.json, in which the content of the `--with-text-field` variant's field read back from the host equals the expected text byte for byte in both controls. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g3: the only file added under src/infrastructure is a .json fixture with no imports; no TypeScript under src/infrastructure is added or changed, so the rule against importing src/interface cannot be broken.
- g4: no TypeScript is added; tools/ is outside tsc, ESLint and Vitest, so acceptance is stated as build.sh exit code, apksigner output and dump comparisons rather than `npm run check`.

**Rollback** — Delete tools/test-apk/src-text-field/ and the fixture, restore build.sh and README.md from refs/baselines/horizon-12, uninstall com.example.testapp.textfield from the emulator, and undo the memory lines' effect by appending superseding lines to decisions.md and discoveries.md (both append-only) and one new open line to blockers.md restating the target question for ui_type (blockers.md lines are never deleted).

<details><summary>Reference — full rubric and healer hint</summary>

**existing-variants-and-source-untouched** — Evidence-only phase: old variants and all TypeScript unchanged (minScore 7)

- Rule: The phase adds a test-app variant and one JSON evidence file and changes nothing else. 8 = the baseline diff shows only the planned files and the three old variants are shown identical by recorded before/after checksums; 10 = additionally the build.sh diff is purely the new case arm, one source-path variable and the usage text, with the before/after dump comparison reproducible from recorded commands; below 7 = any old variant's output or any .ts file changed, or the 'unchanged' claim has no recorded readings.
- Pass criteria:
  - `git for-each-ref refs/baselines` lists refs/baselines/horizon-12.
  - After `git add -N .`, `git diff --stat refs/baselines/horizon-12 -- src tools` lists only tools/test-apk/build.sh, tools/test-apk/README.md, tools/test-apk/src-text-field/MainActivity.java and src/infrastructure/android/__fixtures__/text-field-readback-control.json; no .ts file appears.
  - tools/test-apk/src/MainActivity.java and the manifest template show no diff against the baseline.
  - In the build.sh diff, the javac line uses a variable whose default is src/MainActivity.java, and only the `--with-text-field` arm sets it to src-text-field/MainActivity.java.
  - The phase record (fixture or discoveries pointer) gives, for each of default, --no-launcher and --with-permission, the classes.dex sha256 before and after the build.sh edit, and the two values are equal for each variant; the badging and xmltree dumps are stated identical with the comparison command shown.
  - The record shows build.sh's exit code 0, its 'built ...' line for test-app-text-field.apk and the `apksigner verify` output for the new variant.
- Failure examples:
  - The source-path variable is set before the `case` in a way that the --with-permission arm also inherits the new path after a refactor, so that variant's classes.dex checksum changes and nobody re-ran the comparison after the final edit.
  - Only the 'after' checksums are recorded, so identity with the pre-edit build cannot be checked.
  - The manifest template was edited to add an input-mode attribute, which changes the xmltree dump of all three old variants.
  - The usage text for unknown arguments still lists three variants.

**readback-byte-exact-controls** — Read-back proven byte for byte on both controls (minScore 8)

- Rule: The fixture proves the chosen read-back returns the field content exactly, from raw output a reviewer can re-decode. 8 = empty, `hello` and built-in-string cases each carry expected text, raw command output and decoded text, and decoding the raw output by hand reproduces the expected text including é and the newline; 10 = the comparison is additionally shown as UTF-8 bytes (hex or byte length) and the fixture says which candidate mechanism was tried first and why it was kept or dropped; below 8 = equality is asserted but cannot be re-derived from the raw output.
- Pass criteria:
  - text-field-readback-control.json has three cases (empty field, control word `hello`, built-in string), each with expected text, raw command output, decoded read-back text and an equality flag.
  - Re-decoding each case's raw output by the stated mechanism (for a uiautomator dump: the EditText node's text attribute with XML escapes undone) gives exactly the recorded decoded text, and that equals the expected text.
  - The built-in string's decoded read-back contains é as the two UTF-8 bytes C3 A9 and contains the newline; the fixture shows this as bytes, hex or a byte count, not only as a rendered string.
  - The empty-field case shows an empty decoded text and its raw output, and does not show hint or placeholder text.
  - The read-back argv recorded in the fixture is a fixed argument list (one array element per argument) that contains none of the control texts.
  - The fixture names the mechanism and, if the uiautomator dump was not adopted, shows the control it failed.
- Failure examples:
  - The EditText is single-line, so the newline in the built-in string is dropped or turned into a space; the developer removes the newline from the built-in string to make the control pass.
  - The equality flag is true but the raw output still shows `&amp;` or `&#10;` and the decoded text was typed by hand rather than derived.
  - The field has a hint, and the empty-field read-back returns the hint text, which is recorded as 'empty'.
  - Comparison is done on JavaScript strings where a precomposed é and a decomposed e + combining accent are both printed as é, with no byte evidence.

**character-list-single-source** — One shared character list, fully present in the app's built-in string (minScore 7)

- Rule: The horizon's character list exists once, as the `characterList` field, and the test app's built-in string contains every entry. 8 = every required entry is a separate list item and each is found in the read-back of the built-in string; 10 = the fixture also maps each entry to its position or presence in the read-back so no entry needs hunting; below 7 = an entry is missing, merged into a blob, or present in the list but absent from the Java string.
- Pass criteria:
  - `characterList` in text-field-readback-control.json has one entry per item: lower-case letters, upper-case letters, digits, each of @ . - _ + = , : / ~, the text `user@example.com`, space, the two characters %s, é, each of ' " \ $ ` ; & | ( ) < > * ? # ! and a newline.
  - Every `characterList` entry occurs in the decoded read-back of the built-in-string case.
  - The string literal in tools/test-apk/src-text-field/MainActivity.java, after Java escape processing, contains a single backslash, a double quote, a literal %s and a newline (check the read-back, not the source text).
  - The built-in string is put into the field only when the activity is launched with the boolean extra `selftest` true; the recorded launch command contains that extra and none of the list's characters.
- Failure examples:
  - The Java literal writes `\\` and `%s` correctly but the list entry for backslash is recorded JSON-escaped twice, so the list says two backslashes and the field holds one.
  - The punctuation is recorded as one entry ';&|()<>*?#!' so the probe phase cannot take one case per character.
  - The newline is in the Java string but missing from `characterList`, so the probe never tests it and it is later treated as unprobed without anyone noticing the list was incomplete.
  - The built-in string is passed as a string extra on the `am start` command line, sending the difficult characters through the device shell.

**emulator-state-and-focus-readings** — Start, focus and end readings recorded as raw output (minScore 7)

- Rule: The emulator's state is shown by recorded readings, not by a statement. 8 = raw output of the package listing and focus line at start and at end, plus the focus line after launch naming the variant's activity; 10 = each reading carries the exact command and is taken at the point claimed (the end reading after the uninstall output); below 7 = any of the three readings is missing or is a paraphrase.
- Pass criteria:
  - The fixture's start state holds the raw output of `pm list packages | grep example` and of `dumpsys window | grep mCurrentFocus`, taken before install.
  - A recorded mCurrentFocus line taken after launch names com.example.testapp.textfield and its activity.
  - The fixture's end state holds the same two readings taken after uninstall, and com.example.testapp.textfield does not appear in the package listing.
  - The fixture states the API level (36.1) and the capture date.
  - Any package present at the end that was absent at the start is named, rather than the end state being summarised as 'clean'.
- Failure examples:
  - The end reading was taken before the uninstall, so it still lists the variant package while the notes say it was removed.
  - The focus line is recorded only for the `hello` control; the selftest relaunch was never checked and the soft keyboard window, not the activity, held focus.
  - The end state reads 'emulator left as found' with no command output.
  - A leftover package from an earlier horizon is present at start and end but the start reading was not recorded, so it looks like this phase installed it.

**memory-lines-scoped-to-ui-type** — Decision and blocker lines name the mechanism and stay scoped (minScore 7)

- Rule: The project-memory lines say exactly what was proven and no more. 8 = one appended decisions.md line naming the mechanism and fixture, appended pointer lines in discoveries.md, and the 'what target proves success' blocker resolved for ui_type by the repo's suffix on the existing line, with the open_url half restated as a new open line; 10 = all three copies of the blocker (horizons 9, 10, 11) each carry the ui_type-scoped suffix; below 7 = the blocker is closed outright (a suffix not scoped to ui_type, or no open_url line), or an earlier line of decisions.md or discoveries.md was edited.
- Pass criteria:
  - decisions.md has a new line naming the adopted read-back mechanism and text-field-readback-control.json.
  - discoveries.md gains pointer lines only (a file name and what it holds), each within the file's line-length cap, with no result tables.
  - In blockers.md each copy of the 'what target proves ui_type success' question (the horizon-9, -10 and -11 lines) ends with a ' — resolved <date> for ui_type [fixture]' suffix added to the existing line, as every other resolved line in that file does, and one new appended line restates the open_url half (what target proves open_url success) as still open.
  - `git diff` of decisions.md and discoveries.md shows added lines only, with no earlier line changed or removed. `git diff` of blockers.md shows exactly: the ' — resolved <date> for ui_type [fixture]' suffix added to the end of the horizon-9, -10 and -11 copies of the target question, with the rest of each line unchanged, plus one new appended open_url line; no other earlier line is changed and no line is removed.
  - tools/test-apk/README.md lists four variants and the sentence on how variants differ mentions the separate Java source directory.
- Failure examples:
  - The blocker is marked 'resolved' with no mention of open_url, which closes a question this horizon does not answer.
  - Only the horizon-11 copy of the blocker is addressed; the horizon-9 and horizon-10 copies still read as open.
  - The suffix added to the blocker line reads ' — resolved <date> [fixture]' without 'for ui_type', so the suffix closes the line without scoping it to ui_type, and no new line restates the open_url half as open.
  - README still says variants differ only by manifest.

Healer hint: The most likely failure is a built-in string or read-back that silently loses the newline or mis-escapes the backslash so equality cannot be re-derived from the raw output; fix by making the field multi-line, re-running the selftest control and recording the comparison as UTF-8 hex alongside the raw output.

</details>

### Phase 2 — Record the quoting probe and Typed Text rule

Technical ID: `quoting-probe-text-rule` · Device Automation · cross-cutting · medium blast radius

**Goal** — Find out on a real emulator which texts `adb shell input text` delivers intact and in which quoting form, judged by the text read back from the field, and fix the Typed Text rule (which characters are allowed, how they are delivered, the maximum length) from that evidence.

**Why** — Text sent through `adb shell` is re-parsed twice: by the device's shell and by the `input` command itself. The existing probe shows spaces cut the text, `$` expands, `;` runs commands and non-ASCII crashes, and it tried no quoting form at all. A rule chosen without this evidence would either run agent text as device commands or silently type the wrong thing.

**Changes**
- Do not edit the existing input-text-quoting-probe.json; create its sibling input-text-quoted-probe.json. Keep the existing `case` and `argv` keys and add fields.
- Before running anything, write down the list of quoting forms and cases. Forms: `bare` (text as one argument, the control), device-shell single quotes inside one argument, device-shell double quotes inside one argument, backslash before each special character, and each of these with a space sent as `%s`. No form is assumed to work.
- Cases come from the one shared character list, which is defined once in the first phase as the `characterList` field of text-field-readback-control.json; read it from there and add no character silently. Each case is a short harmless marker text: lower/upper letters and digits; each of @ . - _ + = , : / ~ and the spec example `user@example.com`; space; the literal two characters %s and a lone %; é; ' " \ $ `; `$HOME`-style and `$(...)`-style and backtick substitution; ; & | ( ) < > * ? # !; a newline. The multi-character cases (substitution patterns, the lone %, the email) are built only from characters on the list. Command-running cases use only an `echo` of a unique marker word, never anything that changes the device. A character that is not on the list is not probed here; if one is needed, first extend `characterList` and the test app's built-in string and re-run that control, and say so in decisions.md.
- Run the probe in two steps instead of every form against every case. Step A, a short pilot: run every candidate quoting form against only the hardest characters — space, literal %s, é, ' " \ $ ` ; & | and a newline — and record those rows. Step B: run the full case list only for the `bare` form (the control) and for the forms that passed the pilot, meaning no `mangled` or `executes` row among the characters that form is meant to protect. Take at most two such forms into Step B; if more pass, take the two simplest and state in the fixture which were dropped.
- For every row actually run, in either step: empty the field (force-stop and relaunch the variant), confirm the read-back is empty, run the command, then read the field with the mechanism from text-field-readback-control.json. Record: which step the row belongs to (pilot or full), case name, raw input text, form name, exact host argv (one element per array entry), stdout, stderr, exit code, the structured read-back text, and a class — `survives` (read-back equals input byte for byte and no marker appeared), `mangled`, or `executes` (the marker appeared in stdout or the device state changed). Classify from the read-back, never from the exit code. The fixture must also state which forms were eliminated at the pilot and why (the pilot rows that ruled each one out).
- Add a `timing` section: wall-clock seconds for typing texts only at lengths near the cap being considered (for example 100, 255 and one longer length of allowed characters) in the form being considered, with the read-back confirming full delivery. Do not time a ladder of lengths up to 1000.
- Record the emulator's start and end state in the fixture (`pm list packages | grep example`, the focus line, and a listing showing no stray files were created by `<` `>` cases) and uninstall the variant at the end.
- Decide the Typed Text rule from the fixture: an allowed character is one whose every probed case `survives` in one single adopted form that was run in full in Step B; every character not probed is rejected; the maximum length is the longest timed length whose time x3, rounded up to a multiple of 5 s, is at most 30 s. If no form is safe for a class, that class is rejected and the rule falls back to a strict whitelist of the characters that survive bare.
- If the rule adopts any quoting or translation form (rather than a pure whitelist sent bare), show the user the form and the fixture cases behind it and get confirmation before writing the decision — this project has only ever whitelisted, never escaped.
- STOP AND REPLAN if the only working delivery would need src/infrastructure/android/adb.ts or the Command Runner (the object that runs external programs as an argument array with a timeout) to change — for example stdin delivery or a shell timeout above 30 s. Record it in blockers.md; build no fallback.
- Append to decisions.md: one line stating the Typed Text rule (allowed characters, adopted form or none, how an accepted space is delivered, maximum length, fixture case names) and naming plainly which legitimate texts become untypable; one line that the spec's TEXT_INPUT_FAILED code is not added and COMMAND_FAILED is used; one line for the timeout arithmetic. Add pointer lines to discoveries.md. In blockers.md mark the 'does any quoting form deliver text intact' question resolved for ui_type only on every still-open copy — the horizon-11 line, the older horizon-10 copy ('still unprobed: any quoting form ...'), and any horizon-9 copy of the same question that is still open — by adding the repo's ' — resolved <date> for ui_type [fixture]' suffix to each existing line, and append one new line restating the open_url half (no quoting form has been probed for `am start -d`) as still open.

**Files / areas**
- src/infrastructure/android/__fixtures__/input-text-quoted-probe.json (new)
- docs/roadmaps/emulator-mcp/decisions.md, discoveries.md, blockers.md (lines appended)

**How to verify**
- **Evidence-only phase: one new fixture, nothing else in src or tools** — After `git add -N .`, `git diff --stat refs/baselines/horizon-12 -- src tools` shows, beyond the previous phase's files, only src/infrastructure/android/__fixtures__/input-text-quoted-probe.json.
- **Every row classified from the field read-back, with raw output** — Every row has: step (pilot or full), case name, raw input text, form name, argv array, stdout, stderr, exit code, read-back text and class.
- **Pilot eliminates forms on evidence; full step covers the whole list** — Pilot rows exist for each candidate form (bare, single quotes, double quotes, backslash, and each with space sent as %s) against each of: space, literal %s, é, ' " \ $ ` ; & | and a newline.
- **Command-running cases are harmless and device state is recorded** — Every case containing ; & | $( ) or backticks runs nothing but `echo` followed by a marker word that appears nowhere else in the fixture's inputs.
- **Typed Text rule derivable from the fixture rows it names** — decisions.md has one line stating: the allowed characters, the adopted form (or 'none, sent bare'), how an accepted space is delivered (or that space is rejected), the maximum length, and the fixture case names it rests on.

**Done when** — The committed Capture src/infrastructure/android/__fixtures__/input-text-quoted-probe.json holding every row actually run (each marked pilot or full, with its read-back and class), the forms eliminated at the pilot and why, and the timing section, with the Typed Text rule derived from it written as a decisions.md line. Every check under *How to verify* passes its bar.

**Depends on** — Add a readable text field test app variant

**Guards**
- g3: only a .json fixture is added under src/infrastructure; it has no imports and no TypeScript there is touched.
- g4: no TypeScript is added; `npm run check` stays green unchanged, and acceptance is the fixture's content.

**Rollback** — Delete the new fixture, uninstall the variant from the emulator, and append superseding lines to decisions.md and blockers.md reopening the question.

<details><summary>Reference — full rubric and healer hint</summary>

**probe-adds-one-evidence-file** — Evidence-only phase: one new fixture, nothing else in src or tools (minScore 7)

- Rule: The phase adds a single JSON Capture and project-memory lines (appended lines in decisions.md and discoveries.md; in blockers.md a ui_type-scoped resolved suffix on the existing quoting-form lines plus one new open_url line). 8 = the only src/tools change since the previous phase is the new input-text-quoted-probe.json; 10 = additionally the new file keeps the older probe's `case` and `argv` keys so both files can be read by one typed shape; below 7 = the older probe file, the control fixture, the test app or any .ts file changed without the stated re-run.
- Pass criteria:
  - After `git add -N .`, `git diff --stat refs/baselines/horizon-12 -- src tools` shows, beyond the previous phase's files, only src/infrastructure/android/__fixtures__/input-text-quoted-probe.json.
  - src/infrastructure/android/__fixtures__/input-text-quoting-probe.json shows no diff against the baseline.
  - Each row of the new fixture has a `case` key and an `argv` key that is an array with one element per host argument.
  - If `characterList` or the test app's built-in string changed in this phase, decisions.md says so and text-field-readback-control.json holds a re-run of the built-in-string control; otherwise both are unchanged from the previous phase.
  - No file under src with a .ts extension appears in the diff.
- Failure examples:
  - New fields were added to the existing input-text-quoting-probe.json instead of creating the sibling file.
  - A character was added to the probe cases and to MainActivity.java's built-in string, but the read-back control was not re-run, so the read-back is unproven for that character.
  - `argv` is recorded as one joined command string, losing the argument boundaries the later adapter test must compare against.
  - A capture helper script was committed under tools/ or src/.

**classified-from-readback** — Every row classified from the field read-back, with raw output (minScore 8)

- Rule: Each probe row's class follows from its recorded read-back and stdout, never from its exit code. 8 = every row has raw text, form, argv, stdout, stderr, exit code, read-back and class, and the class can be recomputed from those fields for every row; 10 = each row also records the empty-field read-back taken before the command, and the list of forms and cases written before the run is in the fixture with every planned row either present or listed as not run with a reason; below 8 = any `survives` row whose read-back differs from its input, or any row with no read-back.
- Pass criteria:
  - Every row has: step (pilot or full), case name, raw input text, form name, argv array, stdout, stderr, exit code, read-back text and class.
  - For every row classed `survives`, the read-back text equals the raw input text exactly and the marker word does not appear in stdout.
  - Every row whose exit code is 0 but whose read-back differs from the input is classed `mangled` or `executes`, not `survives`.
  - Every row classed `executes` shows the marker word in its stdout or names the device change observed.
  - The fixture holds the planned list of forms and cases, marked as written before the run; rows that were planned but not run are listed with the reason.
  - Each row, or a stated per-row procedure with at least the recorded pre-run readings, shows the field was empty before the command ran.
- Failure examples:
  - A row for the two characters %s is classed `survives` because the command exited 0 and something appeared in the field, but the read-back is a single space.
  - A crash row (exit 255, stack trace in stderr) has no read-back recorded because 'it obviously failed', so whether partial text was typed is unknown.
  - The field was not emptied between two rows, and the second row's read-back contains the first row's text; it is classed `mangled` for the wrong reason.
  - The substitution case shows the marker word in the field rather than in stdout and is classed `mangled`, hiding that a command ran on the device.
  - The planned-forms list was written after the run and matches the rows exactly, including the form dropped halfway.

**pilot-and-full-coverage** — Pilot eliminates forms on evidence; full step covers the whole list (minScore 7)

- Rule: The two-step probe covers what it claims. 8 = the pilot has a row for every candidate form against every hard character, the full step has a row for every `characterList` entry and every multi-character case in the bare form and in each carried form, and eliminated forms cite their pilot rows; 10 = a reviewer can confirm coverage from a per-form row count stated in the fixture, and dropped-but-passing forms are named with the reason; below 7 = a list entry has no full-step row in the adopted form, or a form was eliminated without a cited row.
- Pass criteria:
  - Pilot rows exist for each candidate form (bare, single quotes, double quotes, backslash, and each with space sent as %s) against each of: space, literal %s, é, ' " \ $ ` ; & | and a newline.
  - The fixture lists each form eliminated at the pilot together with the case names of the pilot rows that ruled it out.
  - At most two non-bare forms have full-step rows; if more passed the pilot, the fixture names the ones dropped.
  - For the bare form and for each carried form, a full-step row exists for every entry of `characterList` in text-field-readback-control.json, plus the lone %, `user@example.com`, and the $NAME-style, $(...)-style and backtick substitution cases.
  - No row's input text contains a character that is absent from `characterList`.
  - The fixture states its total row count.
- Failure examples:
  - The full step re-ran only the characters the form is 'meant to protect', so plain letters, digits and @ . - _ were never run in the adopted form and are assumed to survive.
  - The bare control was not re-run in the full step because the older probe 'already covers it', leaving no read-back for bare cases.
  - A form is listed as eliminated 'because it is complex' with no pilot row cited.
  - The newline case was sent as the two characters backslash-n rather than a real newline in the argv element, so the newline was never probed.

**harmless-payloads-and-device-readings** — Command-running cases are harmless and device state is recorded (minScore 8)

- Rule: Nothing the probe sent could change the device, and the fixture shows readings that support this. 8 = every command-capable case only echoes a unique marker word, and start and end readings (packages, focus line, a file listing) are recorded as raw output; 10 = the file listing is taken in the directory where a `<` or `>` redirect would actually have written, named in the fixture, both before and after; below 7 = a case runs anything other than echo, or the 'no stray files' claim has no listing.
- Pass criteria:
  - Every case containing ; & | $( ) or backticks runs nothing but `echo` followed by a marker word that appears nowhere else in the fixture's inputs.
  - The fixture's start and end state each hold the raw output of `pm list packages | grep example` and the mCurrentFocus line.
  - The fixture holds a device file listing taken after the `<` and `>` cases, names the directory listed, and that directory is the working directory of an `adb shell` command; any file created by a redirect is named in the fixture.
  - The end-state package listing does not include com.example.testapp.textfield.
  - Anything the probe could not observe (for example whether a background `&` job ran) is written as 'not observable', not as 'did not happen'.
- Failure examples:
  - The `>` case used a marker text like `a>b`, which creates a file named b in the shell's working directory; the listing was taken in /sdcard, so the stray file was not seen.
  - The marker word is `test`, which also appears in the package name, making 'marker appeared' ambiguous.
  - The `&` case's echo output arrives after the command returns and is not in the recorded stdout; the row is classed `mangled` and the fixture claims no command ran.
  - The end state is recorded but the variant was left installed 'for the next phase'.

**rule-follows-from-fixture** — Typed Text rule derivable from the fixture rows it names (minScore 8)

- Rule: The decisions.md rule line can be re-derived from the fixture by someone who was not there. 8 = every allowed character has only `survives` rows in the one adopted form's full step, the maximum length matches the timing arithmetic, and the untypable texts are named; 10 = the line names the fixture case behind each allowed class and each rejected class, and a recorded user confirmation exists if any quoting or translation form is adopted; below 8 = an allowed character has a non-surviving or missing row in the adopted form, or the rule mixes forms.
- Pass criteria:
  - decisions.md has one line stating: the allowed characters, the adopted form (or 'none, sent bare'), how an accepted space is delivered (or that space is rejected), the maximum length, and the fixture case names it rests on.
  - For every character the line allows, every full-step row in the adopted form whose input contains that character is classed `survives`; no allowed character lacks such a row.
  - The line allows no character that is absent from the fixture's cases, and says unprobed characters are rejected.
  - The fixture's `timing` section has wall-clock seconds for lengths near the cap (not a ladder up to 1000), each with a read-back confirming the full text arrived; the stated maximum is the longest timed length whose time x 3, rounded up to a multiple of 5 s, is at most 30 s, and a decisions.md line shows that arithmetic.
  - The line names in plain words which legitimate texts cannot be typed under the rule.
  - If a quoting or translation form is adopted, decisions.md records that the user confirmed it; if not, the rule is a whitelist of characters that survive bare.
  - decisions.md has a line that TEXT_INPUT_FAILED is not added and COMMAND_FAILED is used; in blockers.md every still-open copy of the quoting-form question (the horizon-11 line, the older horizon-10 copy, and any horizon-9 copy still open) ends with a ' — resolved <date> for ui_type [fixture]' suffix added to the existing line, and one new appended line restates the open_url half as open.
- Failure examples:
  - % is allowed because the lone % row survives, while the %s row in the same form is `mangled`; the rule lets an agent type %s and get a space.
  - Letters are taken from the bare form and space from the %s-translation form, so the rule rests on two forms and no single form was shown to deliver a text mixing both.
  - The maximum length is set to 255 from a timing row whose read-back was not recorded, so full delivery at that length is assumed.
  - A whole class ('printable ASCII punctuation') is allowed although only some of its members were probed.
  - The line says which characters are rejected but not which everyday texts (for example sentences with spaces, or non-English text) become untypable.

Healer hint: The most likely failure is an allowed character whose combined case (such as %s, a lone % or a text mixing space with other characters) is not `survives` in the single adopted form; fix by removing that character from the rule line (or running the missing row) so every allowed character maps to surviving full-step rows in one form.

</details>

### Phase 3 — Add Typed Text and Type Text use case

Technical ID: `typed-text-and-type-text-use-case` · Device Automation · application · small blast radius

**Goal** — Add Typed Text: the validated form of the text an agent asks to type; text that breaks the rule recorded by the probe phase is refused with INVALID_ARGUMENT and a hint stating the rule, before any device command can be built. And add Type Text: the application step that finds the Booted Device the agent named (a running emulator that has finished booting), then validates the text into a Typed Text, then asks a one-method port (an interface the Android code will implement later) to type it.

**Why** — Agent-supplied text ends up on a device command line, so it must be checked in one place that every later step can rely on. Putting the rule in a value object (a small type that can only be created through its own validating function) means unchecked text cannot reach the device by accident. Every Tool in this project checks the Device first and the other arguments second, so an agent always gets the same error order; this phase puts the rule, that order and the port's shape in place together, tested with in-file fakes and no emulator — the same single-phase pairing the user chose for the Key value object and the Press Key use case in horizon 10.

**Changes**
- Create src/domain/input/typed-text.ts in the same shape as src/domain/permission/permission-name.ts: a branded string type `TypedText` plus a same-named constant with `parse(raw: string): TypedText`.
- Implement exactly the rule recorded in decisions.md by the probe phase, written as a positive list of allowed characters and a maximum length held in literal constants in this file. Anything not on the list — including every character the probe did not test — is rejected. If the probe adopted no quoting form, this is the strict whitelist of characters that survive bare. Reject the empty string (input-text.rejected.* shows the device refuses a missing argument).
- Keep the value exactly as the agent sent it: do NOT translate a space into a device form such as %s here; that is the Android adapter's job.
- On rejection throw `new DomainError('INVALID_ARGUMENT', 'Invalid text: ' + JSON.stringify(raw.slice(0, 80)), hint)` where the hint states the allowed characters, the maximum length and one example.
- Export the constants the Tool description will need (maximum length and a one-sentence wording of the rule), as KEY_NAMES is exported from key.ts.
- Add a header comment naming the fixture cases in input-text-quoted-probe.json behind each part of the rule.
- Write typed-text.test.ts with a local `rejection(raw)` helper and `it.each` tables: one accepted row per allowed character class including `user@example.com` if the rule allows it; one rejected row per rejected class named in the decisions line; boundary tests at exactly the maximum and maximum + 1; empty text; a hint-content test; and a test that an oversized input is not echoed in full.
- Add a `**Typed Text**:` entry to GLOSSARY.md in the format of the `Key` entry, with an _Avoid_ list (input text, string, payload).
- Create src/domain/input/text-typer.ts exporting `interface TextTyper { type(device: BootedDevice, text: TypedText): Promise<void> }`, beside key-presser.ts. It is created here because this use case is its first consumer.
- Create src/application/type-text.ts with `class TypeText { constructor(catalogs: readonly DeviceCatalog[], typer: TextTyper); execute(input: { device: string; text: string }): Promise<{ text: string }> }`, copying the structure of src/application/press-key.ts.
- Inside execute: call `lookUpBootedDevice(this.catalogs, input.device)` first, then `TypedText.parse(input.text)`, then `typer.type(device, text)`, and return `{ text }` — the accepted text, mirroring ui_press_key's `{ key }`. Success means the port did not throw; nothing is read back.
- Write type-text.test.ts with in-file fake catalogs and a fake typer, one test per case used in press-key.test.ts: found by Name; found by Address; DEVICE_NOT_BOOTED for a shut-down Device; DEVICE_NOT_BOOTED first when the text is also invalid; invalid text on a Booted Device returns INVALID_ARGUMENT and the port is never called; invalid device text; DEVICE_NOT_FOUND; DomainError from the port passes through for DEVICE_NOT_BOOTED, COMMAND_TIMEOUT and COMMAND_FAILED; an unexpected error passes through.
- Add a `**Type Text**:` entry to GLOSSARY.md in the format of `Press Key`.
- Append a decisions.md line: Type Text returns `{ text }`, success means the device accepted the command and the field is not read back.
- Run `npm run check` and the baseline diff (`git add -N .` then `git diff refs/baselines/horizon-12 -- src tools`): additions only, with exactly these five new files added by this phase — src/domain/input/typed-text.ts, src/domain/input/typed-text.test.ts, src/domain/input/text-typer.ts, src/application/type-text.ts and src/application/type-text.test.ts.

**Files / areas**
- src/domain/input/typed-text.ts (new)
- src/domain/input/typed-text.test.ts (new)
- src/domain/input/text-typer.ts (new)
- src/application/type-text.ts (new)
- src/application/type-text.test.ts (new)
- GLOSSARY.md
- docs/roadmaps/emulator-mcp/decisions.md (line appended)

**How to verify**
- **TypedText.parse accepts exactly what the recorded rule allows** — The allowed characters and maximum length in src/domain/input/typed-text.ts are literal constants in that file and equal, character for character and number for number, the Typed Text rule line in decisions.md.
- **Length boundary, hint content and bounded echo** — A test accepts a text of exactly the maximum length and a test rejects a text of maximum + 1, both built from an allowed character.
- **Device lookup first, text second, port only for valid text** — In src/application/type-text.ts, `lookUpBootedDevice` is called before `TypedText.parse`, and `typer.type` after both.
- **Domain and application files carry no device delivery detail** — After `git add -N .`, `git diff --stat refs/baselines/horizon-12 -- src tools` shows this phase adding exactly: src/domain/input/typed-text.ts, typed-text.test.ts, text-typer.ts, src/application/type-text.ts and type-text.test.ts; no existing file under src is modified.

**Done when** — src/application/type-text.ts exporting the `TypeText` use case, which validates its text through `TypedText.parse`, with its tests (type-text.test.ts and typed-text.test.ts) passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Record the quoting probe and Typed Text rule

**Guards**
- g1: typed-text.ts imports only DomainError from src/domain/shared/errors.js; the rule is literal constants, the probe fixture is referenced by comment only and never read with fs, and the test file uses no fs either. text-typer.ts imports only the domain types BootedDevice and TypedText.
- g2: type-text.ts imports only domain modules and ./device-lookup.js; its test uses in-file fakes and reads no fixture, so no fs or infrastructure import is needed.
- g4: no console calls; no untyped values are introduced; the fakes are typed, no `any`.

**Rollback** — Delete the five new files and remove both GLOSSARY.md entries; append a superseding decisions.md line.

<details><summary>Reference — full rubric and healer hint</summary>

**rule-matches-decision-line** — TypedText.parse accepts exactly what the recorded rule allows (minScore 8)

- Rule: The validator is the decisions.md rule, no wider and no narrower. 8 = the allowed set and maximum length in typed-text.ts equal the rule line, written as a positive list in literal constants, with accepted and rejected test rows for every class the line names; 10 = additionally a test feeds a character that was never probed (for example a tab or an emoji) and shows it rejected, and the header comment's fixture case names all exist in input-text-quoted-probe.json; below 8 = any character accepted that the rule line does not allow.
- Pass criteria:
  - The allowed characters and maximum length in src/domain/input/typed-text.ts are literal constants in that file and equal, character for character and number for number, the Typed Text rule line in decisions.md.
  - The check is written as 'every character is on the allowed list' (an anchored positive match), not as a list of forbidden characters.
  - typed-text.test.ts has an accepted row for each allowed class in the rule line and a rejected row for each rejected class in the rule line; if the rule allows `user@example.com`, that exact text is an accepted row.
  - A test shows at least one character that appears nowhere in input-text-quoted-probe.json is rejected.
  - The empty string is rejected, and a test shows it.
  - The file's header comment names fixture cases, and each named case exists in input-text-quoted-probe.json.
- Failure examples:
  - The character class is written with a range such as `+-/`, which silently also admits `,` and `.` or another character between the endpoints that the rule does not allow.
  - `\s` is used for an allowed space, which also admits tab and newline.
  - The regular expression lacks an end anchor or uses a multi-line flag, so a text with an allowed first line and a newline followed by anything passes.
  - The text is trimmed before checking, so leading or trailing rejected whitespace passes and the stored value differs from what the agent sent.
  - Tests cover each rejected class with one character but none for an unprobed character, so a blacklist implementation would pass them.

**boundary-and-rejection-message** — Length boundary, hint content and bounded echo (minScore 7)

- Rule: A rejected agent learns the rule and never gets its oversized input echoed back. 8 = tests at exactly the maximum (accepted) and maximum + 1 (rejected), a hint that states allowed characters, the maximum and an example, and a message that echoes at most 80 characters; 10 = the hint's example is itself passed through `TypedText.parse` in a test, and the hint's number comes from the exported constant rather than a retyped literal; below 7 = no boundary test, or a hint with no rule in it.
- Pass criteria:
  - A test accepts a text of exactly the maximum length and a test rejects a text of maximum + 1, both built from an allowed character.
  - Rejection throws a DomainError with code INVALID_ARGUMENT whose message is 'Invalid text: ' followed by the JSON-quoted first 80 characters of the input.
  - A test passes an input far longer than 80 characters and asserts the message does not contain the full input.
  - The hint contains the allowed characters, the maximum length and one example text; a test checks all three.
  - The example text in the hint is accepted by `TypedText.parse`.
  - typed-text.ts exports the maximum length and a one-sentence wording of the rule as constants.
- Failure examples:
  - The hint's example contains a space or other character the recorded rule rejects, so an agent following the hint is rejected again.
  - The hint says 'max 255' as typed text while the constant was later changed, so the two disagree.
  - The oversized-input test only checks that the message is short, and passes even though the hint echoes the whole input.
  - The boundary test builds its long text from a character class the rule rejects, so it fails for the wrong reason and proves nothing about length.
  - The raw input is put into the message without JSON quoting, so a newline in a rejected text splits the error message into two lines.

**device-first-then-text-then-port** — Device lookup first, text second, port only for valid text (minScore 8)

- Rule: Type Text keeps the project's error order and never reaches the port with unvalidated text. 8 = execute calls the Booted Device lookup, then `TypedText.parse`, then the port, with a test where both device and text are bad and a test that the fake port recorded zero calls on invalid text; 10 = the test list mirrors every case in press-key.test.ts one for one and the pass-through tests assert the same error object is rethrown; below 8 = order unproven or the port can be reached with rejected text.
- Pass criteria:
  - In src/application/type-text.ts, `lookUpBootedDevice` is called before `TypedText.parse`, and `typer.type` after both.
  - type-text.test.ts has a test where the Device is shut down AND the text is invalid, and the result is DEVICE_NOT_BOOTED.
  - A test with a Booted Device and invalid text gets INVALID_ARGUMENT and asserts the fake typer's recorded calls are empty.
  - Tests exist for: found by Name, found by Address, DEVICE_NOT_FOUND, invalid device text, and port errors DEVICE_NOT_BOOTED, COMMAND_TIMEOUT and COMMAND_FAILED passing through, and an unexpected (non-DomainError) error passing through.
  - A success test asserts the result is `{ text }` equal to the text the agent sent and that the fake typer received the Booted Device's address and that same text.
  - decisions.md has a line that Type Text returns `{ text }` and success means the device accepted the command, with no read-back.
- Failure examples:
  - Parse runs before the lookup; every existing test still passes because each one has only one thing wrong, and the both-invalid test is missing.
  - The fake typer is a bare async function with no call record, so 'the port is never called' is asserted only by the absence of an exception.
  - A try/catch wraps the port call and rethrows a new COMMAND_FAILED, turning the port's COMMAND_TIMEOUT into a different code.
  - The use case returns the device name alongside the text, or returns nothing, diverging from `{ text }`.

**no-device-concern-in-domain-or-application** — Domain and application files carry no device delivery detail (minScore 7)

- Rule: The value object and use case know the rule and the order, not how Android receives text. 8 = the accepted value is the agent's text unchanged, no %s or quoting translation and no adb vocabulary in the five files, and the port has exactly one method; 10 = the rule lives only in typed-text.ts (the use case and port hold no character list, regex or length), and both GLOSSARY.md entries follow the neighbouring entries' format; below 7 = any translation of the text or duplicated rule outside typed-text.ts.
- Pass criteria:
  - After `git add -N .`, `git diff --stat refs/baselines/horizon-12 -- src tools` shows this phase adding exactly: src/domain/input/typed-text.ts, typed-text.test.ts, text-typer.ts, src/application/type-text.ts and type-text.test.ts; no existing file under src is modified.
  - A test shows `TypedText.parse(x)` returns a value strictly equal to `x` for an accepted text, including one containing a space if the rule allows spaces.
  - typed-text.ts contains no replacement or escaping of characters (no `.replace`, no '%s' used as a substitute, no added quotes or backslashes).
  - src/domain/input/text-typer.ts exports an interface with the single method `type(device: BootedDevice, text: TypedText): Promise<void>`.
  - src/application/type-text.ts contains no regular expression, character list or length number; its only validation is the call to `TypedText.parse`.
  - GLOSSARY.md has a `**Typed Text**:` entry with an _Avoid_ list (input text, string, payload) and a `**Type Text**:` entry.
- Failure examples:
  - An allowed space is converted to %s inside `TypedText.parse` 'so the adapter stays trivial', so the returned `{ text }` differs from what the agent sent.
  - The use case adds its own `text.length > 0` guard, duplicating part of the rule outside the value object.
  - The port takes a plain `string` instead of `TypedText`, so an adapter could be handed unvalidated text.
  - The hint mentions `adb shell` or 'device shell quoting', leaking the delivery mechanism into the domain message.
  - press-key.ts was edited to share a helper with the new use case.

Healer hint: The most likely failure is a character class in typed-text.ts that admits more than the rule line (a range, `\s`, a missing anchor); fix by rewriting it as an explicit anchored list copied from decisions.md and adding a rejected test row for an unprobed character.

</details>

### Phase 4 — Add the Android text typing adapter

Technical ID: `android-text-typer` · Device Automation · infrastructure · medium blast radius

**Goal** — Add the Android implementation of the text typing port: it turns a Typed Text into the exact `adb shell input text` argument the probe showed to arrive intact, runs it through the existing Adb object unchanged, and reports any device failure as a one-line COMMAND_FAILED.

**Why** — This is the only place where agent text meets a device command line, so it must send text in precisely the form real-emulator evidence proved safe and in no other. Tests driven by the probe file prove that every dangerous text is either refused before a command exists or sent in the proven form.

**Changes**
- Create src/infrastructure/android/android-text-typer.ts with `class AndroidTextTyper implements TextTyper { constructor(private readonly adb: Adb) }`, modelled on android-key-presser.ts. Do not edit adb.ts.
- Add a pure function in the same file that builds the single device argument from a Typed Text using exactly the form recorded in decisions.md by the probe phase (for example an accepted space sent as %s, or the text unchanged if the rule is a bare whitelist). Call `adb.shell(device.address, ['input', 'text', argument])` so the text is always one argument-array element.
- Read the outcome in the same file (no separate parser file): exit 0 with empty stdout and stderr is accepted; anything else throws COMMAND_FAILED built with a local first-message-line helper (skip lines starting with 'at ', cap at 200 characters) copied from android-permission-setter.ts, so no Java stack trace reaches the agent. Do not call adb.commandFailed. Mid-boot and not-running shapes are already turned into DEVICE_NOT_BOOTED by Adb.shell and are left alone. No new error code.
- Add a header comment naming the fixture behind each outcome and behind the argument form.
- Write android-text-typer.test.ts using the real Adb over FakeCommandRunner (the scripted stand-in for the Command Runner): exact argv for a plain text and for each translated character; input-text.success.* -> resolves; input-text.rejected.* and any non-zero probe row -> COMMAND_FAILED with a one-line message and no ' at ' frame; input-text.mid-boot.* and input-text.device-not-running.* -> DEVICE_NOT_BOOTED; runner timeout -> COMMAND_TIMEOUT with the configured timeout passed.
- Add a block 'TypeText over AndroidTextTyper and the quoting probes' copying the pattern in android-permission-setter.test.ts: load input-text-quoted-probe.json (typed with an explicit cast) and assert its row count; for every raw input text run the real TypeText use case over the real adapter and assert either INVALID_ARGUMENT with `runner.calls` equal to [] or exactly one call whose args equal the argv the fixture recorded for that text in the adopted form with class `survives`. Also feed every `argv.at(-1)` from the older input-text-quoting-probe.json whose class is mangled or executes and assert the same either/or. Include a control text that makes exactly one call.
- Run `npm run check` and the baseline diff scoped to `src tools`: additions only, with exactly these two new files added by this phase; adb.ts and every existing adapter unchanged.

**Files / areas**
- src/infrastructure/android/android-text-typer.ts (new)
- src/infrastructure/android/android-text-typer.test.ts (new)

**How to verify**
- **Every text is refused or sent in the exact argv the probe recorded** — android-text-typer.test.ts has a block that loads input-text-quoted-probe.json from disk and asserts its row count equals the count stated in the fixture.
- **Argument builder implements the recorded delivery form and nothing else** — A test asserts the exact argument array for a plain allowed text (letters and digits).
- **Silent success only; every other shape a one-line COMMAND_FAILED** — Tests load input-text.success.*, input-text.rejected.*, input-text.mid-boot.* and input-text.device-not-running.* from the fixtures directory (not inline copies) and assert: resolves; COMMAND_FAILED; DEVICE_NOT_BOOTED; DEVICE_NOT_BOOTED.
- **Two new files only; Adb and existing adapters untouched** — After `git add -N .`, `git diff --stat refs/baselines/horizon-12 -- src tools` shows this phase adding only src/infrastructure/android/android-text-typer.ts and android-text-typer.test.ts.

**Done when** — src/infrastructure/android/android-text-typer.ts exporting `AndroidTextTyper`, with android-text-typer.test.ts (including the probe-driven block) passing under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Add Typed Text and Type Text use case, Record the quoting probe and Typed Text rule

**Guards**
- g3: the adapter imports only domain types, ./adb.js and ../command/command-runner.js; the test additionally imports the application use case and node:fs, both allowed here; nothing from src/interface is imported.
- g4: JSON.parse of the fixtures is cast to a typed interface as the existing probe tests do; no console calls.

**Rollback** — Delete the two new files; nothing else references them until the Tool phase.

<details><summary>Reference — full rubric and healer hint</summary>

**only-probed-argv-reaches-adb** — Every text is refused or sent in the exact argv the probe recorded (minScore 8)

- Rule: No agent text reaches `adb shell` in a form the probe did not show to survive. 8 = the probe-driven test block runs every raw input text of input-text-quoted-probe.json and every mangled/executes argument of the older probe through the real TypeText over the real adapter and asserts 'INVALID_ARGUMENT with zero runner calls' or 'exactly one call whose args equal the fixture's recorded argv'; 10 = the block also asserts how many rows took each branch so neither branch can be empty unnoticed, and expected argv values come from the fixture, never from the adapter's own builder; below 8 = any row skipped or filtered, or expectations computed by the code under test.
- Pass criteria:
  - android-text-typer.test.ts has a block that loads input-text-quoted-probe.json from disk and asserts its row count equals the count stated in the fixture.
  - For every raw input text in that fixture the test asserts one of: the call rejects with INVALID_ARGUMENT and the Fake Command Runner's recorded calls equal []; or there is exactly one recorded call whose full argument array equals the argv the fixture recorded for that text in the adopted form on a row classed `survives`.
  - The expected argv in those assertions is read from the fixture row, not produced by calling the adapter's argument-building function.
  - The same either/or is asserted for the last argv element of every row classed mangled or executes in input-text-quoting-probe.json.
  - The block includes a control text that results in exactly one call, and asserts that at least one fixture text was sent and at least one was refused (or states with a count why one branch is legitimately empty).
  - In android-text-typer.ts the device command is `adb.shell(device.address, ['input', 'text', argument])` with the text as one array element; no string is built by joining 'input text' with the text.
- Failure examples:
  - The test filters the fixture to rows of the adopted form before looping, so texts that only have rows in other forms are never fed through.
  - The assertion compares only the last argument, so an extra element (for example a stray `--` or a split text) would pass.
  - Every probe text happens to be refused by the rule, the 'one call' branch never runs, and the argument builder is effectively untested by the block.
  - Expected argv is built with the same helper the adapter uses, so a wrong translation is compared with itself.
  - An INVALID_ARGUMENT row asserts the error code but not that the runner recorded no calls.

**translation-equals-decision-form** — Argument builder implements the recorded delivery form and nothing else (minScore 7)

- Rule: The pure argument-building function is the delivery form line in decisions.md. 8 = direct unit tests give the exact argv for a plain text and for each character the form translates, each matching a fixture row; 10 = a test also covers a text mixing several translated and untranslated characters and matches a fixture row for it, and the header comment names the fixture case behind the form; below 7 = a translation applied that the decision line does not state, or one it states left out.
- Pass criteria:
  - A test asserts the exact argument array for a plain allowed text (letters and digits).
  - For each character the decisions.md form line says is translated (if any), a test asserts the exact resulting argument; if the form is 'sent bare', a test asserts the argument equals the Typed Text unchanged.
  - The builder contains no translation, quoting or escaping that the decisions.md form line does not state.
  - The adapter contains no allowed-character list, regular expression or length check of its own; it accepts only the `TypedText` type.
  - The file's header comment names the fixture behind the argument form and behind each outcome, and each named file exists in src/infrastructure/android/__fixtures__/.
- Failure examples:
  - The builder wraps the argument in quotes 'to be safe' although the adopted form is bare, producing an argv no probe row recorded.
  - A translation uses `.replace(' ', '%s')`, which changes only the first space; the single-space test passes and a two-space text is sent half-translated.
  - The adapter re-validates with its own regex that drifts from typed-text.ts, creating a second rule.
  - The header comment cites input-text-quoted-probe.json generally but no case names, so the form cannot be traced.

**outcome-reading-and-one-line-errors** — Silent success only; every other shape a one-line COMMAND_FAILED (minScore 7)

- Rule: The adapter treats only 'exit 0, empty stdout, empty stderr' as accepted and never passes a Java stack trace to the agent. 8 = tests driven from the committed input-text.* files show success, rejected -> COMMAND_FAILED with a one-line message without frames, mid-boot and not-running -> DEVICE_NOT_BOOTED, timeout -> COMMAND_TIMEOUT; 10 = a test also covers exit 0 with non-empty stderr or stdout as COMMAND_FAILED and an output consisting only of frame lines still yields a non-empty message; below 7 = exit 0 treated as success whatever was printed.
- Pass criteria:
  - Tests load input-text.success.*, input-text.rejected.*, input-text.mid-boot.* and input-text.device-not-running.* from the fixtures directory (not inline copies) and assert: resolves; COMMAND_FAILED; DEVICE_NOT_BOOTED; DEVICE_NOT_BOOTED.
  - A test with exit code 0 and non-empty stdout or stderr asserts COMMAND_FAILED.
  - At least one non-zero row from the probe fixture that carries a stack trace is replayed and the resulting message is a single line, at most 200 characters, containing no line that starts with 'at '.
  - A runner timeout yields COMMAND_TIMEOUT, and the test asserts the timeout value passed to the runner is the configured one.
  - No new error code appears: the error codes used are only DEVICE_NOT_BOOTED, COMMAND_FAILED and COMMAND_TIMEOUT.
  - The adapter does not call `adb.commandFailed`.
- Failure examples:
  - Success is `exitCode === 0`; a delivery that printed a warning to stderr and exited 0 is reported as accepted.
  - The first-line helper returns an empty string when stderr begins with a blank line or holds only frame lines, giving the agent a COMMAND_FAILED with no message.
  - The 'no stack trace' test checks for the substring 'Exception' rather than for frame lines, and the full trace is in the message.
  - The mid-boot test builds its own stdout instead of loading the committed fixture, so it does not prove the real shape maps to DEVICE_NOT_BOOTED.

**adapter-contained-in-infrastructure** — Two new files only; Adb and existing adapters untouched (minScore 7)

- Rule: The adapter sits behind the port and changes no shipped code. 8 = the baseline diff shows exactly the two new files added by this phase with adb.ts and every existing adapter identical; 10 = the first-line helper is a local copy with no export and no parser or helper file was split out; below 7 = any pre-existing file under src changed, or the adapter is wired into main.ts early.
- Pass criteria:
  - After `git add -N .`, `git diff --stat refs/baselines/horizon-12 -- src tools` shows this phase adding only src/infrastructure/android/android-text-typer.ts and android-text-typer.test.ts.
  - `git diff refs/baselines/horizon-12 -- src/infrastructure/android/adb.ts src/infrastructure/android/android-permission-setter.ts src/infrastructure/android/android-key-presser.ts` prints nothing.
  - `AndroidTextTyper` is declared as implementing `TextTyper` and its constructor takes only an `Adb`.
  - The first-message-line helper is defined inside android-text-typer.ts and is not imported from another adapter.
  - src/interface/main.ts shows no diff against the baseline in this phase.
  - `npm run check` passes with no emulator running.
- Failure examples:
  - The message helper was exported from android-permission-setter.ts to avoid copying it, which edits a shipped adapter.
  - A per-call timeout argument was added to `Adb.shell` to allow long texts, changing adb.ts.
  - A separate input-text-outcome.ts parser file was created although the plan keeps the reading in the adapter file.
  - main.ts already constructs the adapter, so the Tool phase's 'additions only' diff can no longer be told apart from this phase's.

Healer hint: The most likely failure is a probe-driven test block that passes vacuously (rows filtered, one branch never taken, or expected argv produced by the adapter itself); fix by looping over every fixture row unfiltered, taking expected argv from the fixture and asserting the count of rows in each branch.

</details>

### Phase 5 — Add the typing Tool and its smoke record

Technical ID: `ui-type-tool-smoke` · Device Automation · interface · medium blast radius

**Goal** — Expose Type Text to agents as the MCP Tool named ui_type, taking { device, text } and returning the normal Tool Result, as the thirteenth and last Tool, and prove it on a real emulator with a written smoke record.

**Why** — Until the Tool is registered, agents cannot use any of the earlier work, and the automated tests only prove the command is built correctly, not that it types. A recorded real-emulator run, with predictions written first and the field read back, is the project's proof that the Tool does what its description says.

**Changes**
- Create a NEW group file src/interface/mcp/text-tools.ts exporting `interface TextToolUseCases { readonly typeText: Pick<TypeText, 'execute'> }` and `function textTools(useCases): ToolDefinition[]`, modelled on permission-tools.ts. src/interface/mcp/ui-tools.ts is NOT edited: placing ui_type there would make it twelfth and move set_permission, and the project rule is that shipped Tool files stay unchanged. The user confirmed this placement at the plan preview: ui_type lives in the new group file text-tools.ts, spread last in main.ts, and is the thirteenth and last Tool name.
- Define ui_type with `defineTool({ name: 'ui_type', description, inputShape: { device: z.string(), text: z.string() }, run })` — no `.max()` or regex on `text`, so rejection comes from Typed Text as INVALID_ARGUMENT with a hint.
- Write the description as a module constant built from the constants exported by typed-text.ts. It must state: it types into whatever field is already focused and does not focus, clear or verify; what `device` is; the text rule and which texts are rejected; the return shape; that success means the device accepted the command, not that the text appeared; the error codes; and 'call device_boot, then retry' for DEVICE_NOT_BOOTED.
- In src/interface/main.ts add two imports, `const textTyper = new AndroidTextTyper(adb);` and `...textTools({ typeText: new TypeText([catalog], textTyper) })` spread LAST, after permissionTools. Change nothing else in the file.
- In tool-definitions.test.ts: add a `typeText` fake and the textTools spread to `realDefinitions()`; retitle the order test to thirteen and add 'ui_type' as the last name; add required arguments ['device', 'text']; add a key-phrase row (INVALID_ARGUMENT, DEVICE_NOT_BOOTED, device_boot, focused, accepted); add a 'hands ui_type its device and text' test.
- Run `npm run check` with no emulator running, then the baseline diff scoped to `src tools` after `git add -N .`: text-tools.ts added; main.ts and tool-definitions.test.ts show additions plus the retitled test line only; ui-tools.ts, permission-tools.ts, adb.ts and every other pre-existing source file identical to refs/baselines/horizon-12.
- Write the predictions for every smoke step into the ad hoc MCP stdio client (kept outside the repo) before running it, then run against dist/interface/main.js on Medium_Phone_API_36.1 and write docs/smoke/horizon-12-ui-type-smoke.md in the structure of horizon-11-set-permission-smoke.md: start state; S0 `npm run build`; S1 tools/list with thirteen names, ui_type last; device_boot; install and launch the `--with-text-field` variant with focus proven by `dumpsys window | grep mCurrentFocus`.
- Smoke steps, each with Predicted, Observed and a device-side read-back using the mechanism from text-field-readback-control.json, emptying the field (force-stop and relaunch) between steps: one ui_type call per accepted text class including the spec example if allowed, with read-back equal to the input byte for byte; one call per rejected class returning INVALID_ARGUMENT with the field still empty; the longest allowed text; unknown device -> DEVICE_NOT_FOUND; shut-down Device -> DEVICE_NOT_BOOTED; a mid-boot poll attempt; then uninstall the variant, record the end state, and add Source diff check, Findings and 'Not reproducible in the smoke' sections.
- Append to decisions.md: 'ui_type: supported now', answering by name each reason it was deferred (space, literal %s, non-ASCII, shell execution) with the fixture and smoke step behind each answer; and a line that ui_type lives in the new group file text-tools.ts appended last, as the user confirmed at the plan preview. Add pointer lines only to discoveries.md, update state.md, and write the next-horizon brief keeping the 'Boot port and Ownership' note and the still-open open_url questions.

**Files / areas**
- src/interface/mcp/text-tools.ts (new)
- src/interface/main.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/smoke/horizon-12-ui-type-smoke.md (new)
- docs/roadmaps/emulator-mcp/ (state.md, decisions.md, discoveries.md, next-horizon-brief.md)

**How to verify**
- **ui_type is thirteenth, loosely typed, and honestly described** — The name-order test in src/interface/mcp/tool-definitions.test.ts lists thirteen names; the first twelve are in the same order as at refs/baselines/horizon-12 and the thirteenth is 'ui_type'.
- **New group file, last in main.ts, shipped Tool files identical** — After `git add -N .`, `git diff refs/baselines/horizon-12 -- src/interface/mcp/ui-tools.ts src/interface/mcp/permission-tools.ts src/infrastructure/android/adb.ts` prints nothing.
- **Smoke shows each accepted text read back and each rejected text typed nothing** — docs/smoke/horizon-12-ui-type-smoke.md has S0 `npm run build` output and S1 a raw tools/list response showing thirteen names with ui_type last.
- **Error codes observed over MCP; start and end state recorded; gaps stated** — The record holds the raw JSON response for an unknown device name with code DEVICE_NOT_FOUND and for a shut-down Device with code DEVICE_NOT_BOOTED, the latter's hint mentioning device_boot.
- **'Supported now' line answers each old deferral reason with evidence** — decisions.md has an appended line containing 'ui_type: supported now' that addresses each of: space, literal %s, non-ASCII, shell execution — each with a named fixture case and a named smoke step.

**Done when** — docs/smoke/horizon-12-ui-type-smoke.md recording a real-emulator run over MCP stdio in which tools/list shows thirteen Tools with ui_type last and every accepted text reads back byte for byte while every rejected text returns INVALID_ARGUMENT with nothing typed. Every check under *How to verify* passes its bar.

**Depends on** — Add the Android text typing adapter, Add a readable text field test app variant

**Guards**
- g4: the new group file and main.ts additions use no console calls and the test fakes are typed; src/interface is not under g1-g3 paths, and it imports inward only (application, infrastructure, domain).

**Rollback** — Delete text-tools.ts, restore main.ts and tool-definitions.test.ts from refs/baselines/horizon-12, uninstall the variant from the emulator, and append a superseding decisions.md line withdrawing 'ui_type: supported now'.

<details><summary>Reference — full rubric and healer hint</summary>

**tool-surface-and-description** — ui_type is thirteenth, loosely typed, and honestly described (minScore 7)

- Rule: Agents see ui_type last in the list with a description that tells the truth about what it does not do. 8 = the pinned name list has thirteen names with the first twelve in their old order and ui_type last, `text` is a plain string, and the description states focus, the rule, the return shape, 'accepted, not verified', the error codes and the device_boot retry; 10 = the rule wording and maximum length in the description come from the constants exported by typed-text.ts with no retyped number, and the key-phrase test row pins each phrase; below 7 = the description implies the text is verified or the field is focused or cleared by the Tool.
- Pass criteria:
  - The name-order test in src/interface/mcp/tool-definitions.test.ts lists thirteen names; the first twelve are in the same order as at refs/baselines/horizon-12 and the thirteenth is 'ui_type'.
  - The input shape of ui_type is `{ device: z.string(), text: z.string() }` with no `.min()`, `.max()` or `.regex()`; the required-arguments test lists ['device', 'text'].
  - The description is a module constant that uses the maximum length and rule sentence exported by src/domain/input/typed-text.ts; the maximum length number is not typed a second time in text-tools.ts.
  - The description says: it types into the field that is already focused; it does not focus, clear or verify; what `device` is; which texts are rejected; the return shape `{ text }`; that success means the device accepted the command, not that the text appeared; INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, COMMAND_FAILED and COMMAND_TIMEOUT; and 'call device_boot, then retry' for DEVICE_NOT_BOOTED.
  - A test asserts the description contains INVALID_ARGUMENT, DEVICE_NOT_BOOTED, device_boot, focused and accepted, and a test shows the Tool hands its `device` and `text` to the use case unchanged.
- Failure examples:
  - `text: z.string().min(1)` is added 'for safety', so an empty text fails schema validation with a generic error instead of INVALID_ARGUMENT and the rule hint.
  - The description says 'types text into the field' without stating that nothing is focused, cleared or verified, so an agent assumes the text arrived.
  - The description hard-codes the maximum length as a number, which disagrees with the constant after a later rule change.
  - The key-phrase test checks 'accept' loosely and passes on the word 'acceptable' in an unrelated sentence while 'not verified' wording is absent.
  - ui_type was added to the middle of the pinned list, moving set_permission.

**interface-wiring-additive-only** — New group file, last in main.ts, shipped Tool files identical (minScore 7)

- Rule: The Tool is wired by additions only and the interface file holds no rule or device logic. 8 = text-tools.ts is new, main.ts gains two imports, one adapter construction and one spread placed last, the test file shows additions plus one retitled line, and all other pre-existing source files are identical to the baseline; 10 = the main.ts diff has zero removed lines and text-tools.ts depends on the use case only through `Pick<TypeText, 'execute'>`; below 7 = any shipped Tool group file or adb.ts changed, or existing lines in main.ts were reordered.
- Pass criteria:
  - After `git add -N .`, `git diff refs/baselines/horizon-12 -- src/interface/mcp/ui-tools.ts src/interface/mcp/permission-tools.ts src/infrastructure/android/adb.ts` prints nothing.
  - `git diff refs/baselines/horizon-12 -- src/interface/main.ts` shows only added lines: two imports, `new AndroidTextTyper(adb)` and a `...textTools({ typeText: new TypeText([catalog], textTyper) })` spread that comes after the permissionTools spread.
  - `git diff refs/baselines/horizon-12 -- src/interface/mcp/tool-definitions.test.ts` shows added lines plus the retitled order test line; no existing assertion is removed or weakened.
  - src/interface/mcp/text-tools.ts exports `TextToolUseCases` with `typeText: Pick<TypeText, 'execute'>` and `textTools(useCases)`, and contains no character list, regular expression, length check or adb call.
  - `git diff --stat refs/baselines/horizon-12 -- src tools` lists no pre-existing source file other than main.ts and tool-definitions.test.ts as modified in this phase.
  - `npm run check` passes with no emulator running.
- Failure examples:
  - The editor's import sorter reordered existing imports in main.ts, so the diff shows removed and re-added lines and 'additions only' no longer holds.
  - The textTools spread was placed beside the UI tools for tidiness, making ui_type twelfth at runtime while the test's fake list still shows it last.
  - text-tools.ts pre-checks `text.length` to give a nicer message, duplicating the rule in the interface layer.
  - The test file's `realDefinitions()` builds the list in a different order from main.ts, so the order test passes without proving the real server's order.

**smoke-typed-text-read-back** — Smoke shows each accepted text read back and each rejected text typed nothing (minScore 8)

- Rule: The smoke record proves delivery with raw device read-backs, with predictions written first. 8 = for every accepted class in the rule line a step shows Predicted, the raw Tool response and a raw read-back equal to the input, and for every rejected class a step shows INVALID_ARGUMENT and a raw read-back of an empty field; 10 = each step also shows the empty read-back taken before the call, the longest-text step shows its duration, and the predictions carry evidence of being written before the run (the client script's prediction table quoted as it stood); below 8 = a read-back summarised as 'matches', or a rejected step with no read-back.
- Pass criteria:
  - docs/smoke/horizon-12-ui-type-smoke.md has S0 `npm run build` output and S1 a raw tools/list response showing thirteen names with ui_type last.
  - Each step has a Predicted entry and an Observed entry, and the record states the predictions were written into the client script before the run; any step where Observed differs from Predicted is listed under Findings rather than having its prediction changed.
  - For each accepted text class named in the decisions.md rule line (including `user@example.com` if allowed) there is a step with the raw JSON Tool response (`ok: true`, `{ text }`) and the raw output of the read-back command from text-field-readback-control.json, whose decoded text equals the input exactly.
  - For each rejected class named in the rule line there is a step with the raw INVALID_ARGUMENT response including its hint, followed by a raw read-back showing the field empty.
  - A step types a text of exactly the maximum length and its read-back shows the full text.
  - The record shows the field was emptied (force-stop and relaunch, with the mCurrentFocus line) between steps.
  - The run is over MCP stdio against dist/interface/main.js on Medium_Phone_API_36.1, and the record says so with the command used.
- Failure examples:
  - Accepted steps record the Tool response and the sentence 'field shows the text' with no read-back command output.
  - Rejected steps show INVALID_ARGUMENT but skip the read-back because 'no command was built', so 'nothing typed' is asserted, not shown.
  - The field is not emptied between steps and the second read-back contains both texts; the step is explained away instead of re-run.
  - The longest-text step uses a 50-character text because the full length was slow.
  - One accepted class from the rule line (for example the punctuation set) has no step because the email example was assumed to cover it.

**smoke-failure-paths-and-device-readings** — Error codes observed over MCP; start and end state recorded; gaps stated (minScore 7)

- Rule: The smoke shows the failure envelopes an agent would really get and states honestly what could not be reproduced. 8 = raw responses for unknown device (DEVICE_NOT_FOUND) and shut-down Device (DEVICE_NOT_BOOTED), a mid-boot attempt reported as observed or as not reproduced, start and end device readings as raw output, and a Source diff check section; 10 = no response in the record contains a stack-trace line, the mid-boot attempt shows its timestamps or poll output, and the 'Not reproducible in the smoke' section names each path covered only by unit tests (COMMAND_TIMEOUT, COMMAND_FAILED); below 7 = an error path claimed without its raw response, or the end state stated without readings.
- Pass criteria:
  - The record holds the raw JSON response for an unknown device name with code DEVICE_NOT_FOUND and for a shut-down Device with code DEVICE_NOT_BOOTED, the latter's hint mentioning device_boot.
  - The mid-boot step shows what was actually returned during boot polling; if the mid-boot window was missed, the step says 'not reproduced' and appears in the 'Not reproducible in the smoke' section.
  - The 'Not reproducible in the smoke' section lists every error code the Tool description names that the smoke did not observe, with the unit test or fixture that covers it.
  - The start state and end state sections each hold raw output of `pm list packages | grep example` and the mCurrentFocus line; the end reading is after the uninstall and does not list com.example.testapp.textfield; any difference from the start state is named.
  - The Source diff check section shows the `git diff --stat refs/baselines/horizon-12 -- src tools` output taken after `git add -N .`.
  - No Tool response quoted in the record contains a line starting with 'at ' or a Java exception class with frames.
- Failure examples:
  - The mid-boot step is written as 'DEVICE_NOT_BOOTED as expected' although the poll never caught the mid-boot window and the response came from an already-booted device.
  - The shut-down step was run against a device name that does not exist, so it actually shows DEVICE_NOT_FOUND twice.
  - The end state says 'emulator shut down and left as found' without the package listing, and the emulator the smoke booted was left running while the start state showed it stopped.
  - COMMAND_TIMEOUT is listed among observed codes on the strength of the unit test.

**supported-now-verdict-and-handover** — 'Supported now' line answers each old deferral reason with evidence (minScore 7)

- Rule: The project memory closes the ui_type deferral precisely and hands the next horizon what is still open. 8 = a decisions.md line 'ui_type: supported now' answers space, literal %s, non-ASCII and shell execution by name, each with a fixture case and a smoke step, plus the text-tools.ts placement line and a next-horizon brief keeping the 'Boot port and Ownership' note and the open_url questions; 10 = each answer says plainly whether that kind of text is now typable or is rejected, matching the rule line, and state.md's Tool count and horizon status agree with the smoke; below 7 = a deferral reason left unanswered or answered as 'solved' when the rule rejects it.
- Pass criteria:
  - decisions.md has an appended line containing 'ui_type: supported now' that addresses each of: space, literal %s, non-ASCII, shell execution — each with a named fixture case and a named smoke step.
  - For each of those four, the line's statement (typable, or rejected with INVALID_ARGUMENT) agrees with the Typed Text rule line and with the matching smoke step's observed result.
  - decisions.md has a line that ui_type lives in the new group file text-tools.ts, appended last, as confirmed by the user at the plan preview.
  - discoveries.md gains pointer lines only, each within the line-length cap; result tables live in the fixture and the smoke record.
  - The next-horizon brief still carries the 'Boot port and Ownership' note and lists the open_url quoting and target questions as open.
  - state.md records thirteen Tools and this horizon's phases; the diffs of decisions.md and discoveries.md show added lines only; in blockers.md the only changes to earlier lines are the ' — resolved <date> for ui_type [fixture]' suffixes on the older and horizon-11 copies of the two ui_type questions (quoting form; provable target), and the open_url half of each question stands as a new open line.
- Failure examples:
  - The line says the non-ASCII problem is 'resolved' when the rule rejects non-ASCII, without saying such text is untypable.
  - Shell execution is answered with 'validated in the domain' but no fixture case or smoke step is cited.
  - The open_url blockers are marked resolved along with the ui_type ones because they share the quoting question.
  - The next-horizon brief was rewritten from scratch and the 'Boot port and Ownership' note was dropped.
  - discoveries.md contains the full list of accepted and rejected smoke results, exceeding the pointer-only rule and the line cap.

Healer hint: The most likely failure is a smoke record that asserts outcomes (text 'matches', field 'still empty', mid-boot 'as expected') without the raw read-back or response; fix by re-running the affected steps and pasting the exact read-back command output and JSON response, moving anything not observed into the 'Not reproducible in the smoke' section.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Adb.shell signature and how the argument reaches the device | `async shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>` runs `this.run(['-s', serial, 'shell', ...args])`, so each element of `args` is its own host argv element after `shell`. There is no escaping and no per-call timeout parameter on shell (only `install` takes `timeoutMs`); the timeout is `AdbConfig.commandTimeoutMs`, set to 30_000 in main.ts. NodeCommandRunner spawns with `shell: false`, stdio ['ignore','pipe','pipe'] (no stdin), SIGKILL on timeout. Errors raised: DEVICE_NOT_BOOTED when stderr.trim() equals `adb: device '<serial>' not found` (hint NOT_READY_HINT = 'call device_boot and wait for it to return'); DEVICE_NOT_BOOTED when exit 20 + empty stdout + stderr matches /^cmd: Can't find service: \S+$/; ADB_NOT_FOUND on CommandNotFoundError; COMMAND_TIMEOUT passes through from the runner. Any other non-zero exit is returned raw. `commandFailed(what, output)` builds COMMAND_FAILED with the full trimmed stderr (stack trace included). | src/infrastructure/android/adb.ts | A quoting form can live entirely in the new adapter as the string it puts in the last element of the args array (e.g. ['input','text', quoted]) — no adb.ts edit needed. Because adb joins argv elements with spaces before the device shell parses them, the probe must record the exact host argv per form (one element vs several). A form needing stdin or exec-out is impossible without editing the runner/adb.ts (stdin is 'ignore') and is a stop-and-replan. The adapter should not use adb.commandFailed for exit 255, since it would put the Java stack trace in the message; copy the firstMessageLine pattern from android-permission-setter.ts instead. |
| Existing input-text quoting probe: content and gaps | input-text-quoting-probe.json (command `adb -s <serial> shell input text <argument>`, apiLevel 36.1, capturedAt 2026-10-03) has 26 cases, each { case, character, argv, stdout, stderr, exitCode, result, note }. All 26 pass the text as one bare argv element; no quoting form was tried. survives: asterisk (a*b), question-mark, hash, exclamation, percent-letters (a%xb). executes: dollar-subst, backtick, semicolon, ampersand, pipe, newline. mangled: space (only 'a' typed, exit 0), single-quote and double-quote (sh: no closing quote, exit 1), backslash (dropped, exit 0), dollar and dollar-home (expanded, exit 0), less-than / greater-than (redirect, exit 0), parentheses (syntax error, exit 1), asterisk-bare (glob-expanded to 'adb_keys'), percent and percent-s-literal (both argv a%sb, typed 'a b'), backslash-n, non-ascii (NullPointerException in InputShellCommand.sendText, exit 255), and space-as-percent-s (hello%sworld typed 'hello world', classed 'mangled' although it is the working space form). There is no read-back field: the observed text exists only inside the free-text `note` ('field showed a'), and neither the fixture nor discoveries.md records which field or which command read it. The horizon-10 roadmap planned 'Settings search field + uiautomator dump (a check, not a fixture)'. | src/infrastructure/android/__fixtures__/input-text-quoting-probe.json | The new probe fixture must add what the old one lacks: a structured per-case read-back value, the read-back command, and the quoting form name. Do not edit the existing file (existing fixtures are checked unchanged against the baseline); add a new sibling such as input-text-quoted-probe.json. The old classes cannot be trusted as byte-exact evidence since their observation method is unrecorded; re-run the bare form as the control row in the new probe. Note `*` and `?` survive only when no file matches, so an escaper/whitelist must treat glob characters as unsafe unless a quoting form is proven. |
| input-text.* outcome triples and timing | Four scenarios, three files each (.stdout.txt/.stderr.txt/.exitcode.txt): success (exit 0, both streams empty), rejected (exit 255, stderr `Exception occurred while executing 'text':` + `java.lang.IllegalArgumentException: Argument expected after "text"` + stack; this is `input text` with no argument), mid-boot (exit 20, stderr `cmd: Can't find service: input`), device-not-running (exit 1, stderr `adb: device 'emulator-5554' not found`). input-text.timing.txt is a TSV `scenario\twall_clock_s\tcommand`: mid-boot 0.054, rejected 0.109, success 0.889, device-not-running 0.029, all with text `hello` (5 chars). The horizon-10 roadmap flags that the success capture may have been taken without proof of a focused field. | src/infrastructure/android/__fixtures__/input-text.timing.txt | Mid-boot and not-running are already handled by Adb.shell, so the parser only needs: exit 0 + empty streams = accepted; anything else = COMMAND_FAILED (plus whatever the new probe shows, e.g. exit 255 NPE). Timing exists only for a 5-character word: a maximum-length rule needs a new timing capture for the longest allowed text (0.889 s for 5 chars suggests typing time may scale with length) against the 30 s Adb default and the slowest-x3-rounded-to-5-s rule. If the quoted form changes the command shape, a new success triple in that form is needed for the adapter test. |
| Fixture naming convention | All fixtures sit flat in src/infrastructure/android/__fixtures__/ with no README or index. Convention: `<command-slug>.<scenario>.{stdout,stderr,exitcode}.txt` triples, `<command-slug>.timing.txt` TSV, `<command-slug>-quoting-probe.json` for probes (adb-shell-, input-text-, am-start-view-, pm-grant-), and observation-only captures as a single `.stdout.txt` (dumpsys-package-permission.{initial,after-grant,after-revoke,not-declared-after-grant}.stdout.txt). Tests load them with `readFileSync(new URL('./__fixtures__/<file>', import.meta.url), 'utf8')`; pm-permission-parser.test.ts uses readdirSync to assert every captured case has an expectation. | src/infrastructure/android/__fixtures__ | Name new files in the same scheme (e.g. input-text-quoted-probe.json, input-text.<new-scenario>.*, and a read-back observation capture as `<observer-slug>.<scenario>.stdout.txt`). Keep the probe JSON shape compatible with the existing ProbeCase reader (`case`, `argv`) and add fields rather than rename them. |
| Tool order: ui_type cannot be both in ui-tools.ts and last | main.ts builds the list as `[...deviceTools(...), ...appTools(...), ...uiTools({ pressKey }), ...permissionTools({ setPermission })]`, and tool-definitions.test.ts builds the same order. Appending a ui_type definition inside uiTools() yields `..., ui_press_key, ui_type, set_permission` — ui_type would be twelfth and set_permission thirteenth. The analysis' success definition asks for 'thirteen names with ui_type last'. | src/interface/main.ts | The plan must pick one and state it: (a) append to ui-tools.ts and pin the list with ui_type between ui_press_key and set_permission (changes set_permission's position in tools/list); (b) a new group file (e.g. text-tools.ts) spread last in main.ts, keeping ui-tools.ts untouched and ui_type last — this matches the horizon-10/11 decisions 'new group file appended last because existing Tool files stay unchanged'; or (c) reorder the spreads in main.ts. This is a user-visible choice for the plan preview; the smoke's predicted tools/list must match it. |
| tool-definitions.test.ts pinned list and required edits | The test `'lists the twelve Tools in the order agents see them'` asserts `realDefinitions().definitions.map(d => d.name)` toEqual a literal 12-name array ending 'ui_press_key', 'set_permission'. `realDefinitions()` builds vi.fn fakes per use case and calls `uiTools({ pressKey })`. Other tests: required-arguments per tool via `z.toJSONSchema(z.object(inputShape)).required`, an `it.each` table of key phrases each description must contain, and a 'hands <tool> its ...' test per Tool asserting execute was called with the exact input and the result returned. server.test.ts uses its own stub definitions and pins no tool count. | src/interface/mcp/tool-definitions.test.ts | The Tool phase edits this test in four places: add a `typeText` fake (and pass it to uiTools or the new group), rename the title to 'thirteen' and add the name, add `requiredArguments(ui_type)` = ['device','text'], add a key-phrase row (e.g. INVALID_ARGUMENT, DEVICE_NOT_BOOTED, device_boot, 'focused', 'accepted'), and add a 'hands ui_type its device and text' test. If ui-tools.ts is chosen, `UiToolUseCases` gains a required `typeText` field, which also forces the main.ts call site to change in the same phase (typecheck). |
| Template: ui_press_key slice | Domain: src/domain/input/key.ts exports `KEY_NAMES` (as const), type `Key`, and const `Key = { parse(raw: string): Key }` raising `new DomainError('INVALID_ARGUMENT', `Invalid key: ${JSON.stringify(raw.slice(0, 80))}`, 'Use one of: ...')`; src/domain/input/key-presser.ts exports `interface KeyPresser { press(device: BootedDevice, key: Key): Promise<void> }`. Application: src/application/press-key.ts `class PressKey { constructor(catalogs: readonly DeviceCatalog[], presser: KeyPresser); execute(input: { device: string; key: string }): Promise<{ key: string }> }` — calls `lookUpBootedDevice` first, then `Key.parse`, then the port. Infrastructure: src/infrastructure/android/android-key-presser.ts `class AndroidKeyPresser implements KeyPresser { constructor(private readonly adb: Adb) }` calling `adb.shell(device.address, ['input','keyevent', code])`, non-zero exit -> `adb.commandFailed('adb shell input keyevent', output)`; no separate parser file. Interface: ui-tools.ts exports `interface UiToolUseCases { readonly pressKey: Pick<PressKey,'execute'> }` and `function uiTools(useCases): ToolDefinition[]` using `defineTool({ name, description, inputShape: { device: z.string(), key: z.string() }, run })`. Wiring: `const keyPresser = new AndroidKeyPresser(adb);` and `...uiTools({ pressKey: new PressKey([catalog], keyPresser) })`. | src/interface/mcp/ui-tools.ts | The new slice fits the existing src/domain/input/ folder: typed-text.ts (+test) and a one-method port (e.g. text-typer.ts) beside key.ts; src/application/type-text.ts; src/infrastructure/android/android-text-typer.ts; main.ts gains two imports, one const and one use-case construction. Return shape decision needed: PressKey echoes `{ key }`; echoing `{ text }` returns agent text verbatim — decide whether to echo the text, its length, or nothing. |
| Template: set_permission slice (parser + probe-driven safety test) | Files: src/domain/permission/{permission-name,permission-action,permission-setter}.ts; src/application/set-permission.ts (`SetPermission`, same constructor shape, lookUpBootedDevice first, then AppId.parse, PermissionName.parse, PermissionAction.parse); src/infrastructure/android/pm-permission-parser.ts exports `type PmPermissionOutcome = 'accepted'\|'not-installed'\|'unknown-permission'\|'error'` and `parsePmPermission(output: CommandOutput)`, with a header comment naming the fixture behind each outcome; android-permission-setter.ts maps outcomes to DomainErrors and builds a one-line COMMAND_FAILED via local `firstMessageLine` (skips lines starting 'at ') capped at MAX_MESSAGE_LINE = 200; src/interface/mcp/permission-tools.ts exports `PermissionToolUseCases` and `permissionTools()`. android-permission-setter.test.ts has a block 'SetPermission over AndroidPermissionSetter and the quoting probe' that loads pm-grant-quoting-probe.json, asserts `toHaveLength(23)`, and for every case's `argv.at(-1)` runs the real use case over the real adapter with a FakeCommandRunner and asserts INVALID_ARGUMENT plus `runner.calls` toEqual [], with a control case making exactly one call. | src/infrastructure/android/android-permission-setter.test.ts | Reuse this exact test pattern for success criterion (5): iterate the probe fixture(s) and, per case, assert either zero runner calls with INVALID_ARGUMENT or exactly one call whose args equal the argv the probe recorded as surviving. This requires the new probe JSON to carry, per case, the raw input text and the adopted argv so the test is fixture-driven rather than hand-copied. The 'accepted' rule (exit 0 and both streams empty, else error) is the parser precedent. |
| Test organisation | Tests are colocated `*.test.ts` beside each source file in every layer; Vitest; no shared test-helper module — each test file redefines `fixture()`, `rejection()`, a `device: BootedDevice` literal, `ADB = '/opt/sdk/platform-tools/adb'`, `TIMEOUT_MS = 7_321` and a `setup()` building `new Adb(new FakeCommandRunner(), { adbPath: ADB, commandTimeoutMs: TIMEOUT_MS })`. FakeCommandRunner (src/infrastructure/command/fake-command-runner.ts) has `calls: RecordedCall[]` ({command,args,timeoutMs}), `respondWith`, `respondWithSequence`, `failNotFound`, `failTimeout`; an unscripted call rejects with 'Unscripted command'. Use-case tests (press-key.test.ts) use in-file fake catalogs/ports and cover: found by Name and by Address, DEVICE_NOT_BOOTED on shut-down, 'DEVICE_NOT_BOOTED first when the value is also invalid', invalid value on a booted device without calling the port, invalid device text, DEVICE_NOT_FOUND, DomainError pass-through for DEVICE_NOT_BOOTED/COMMAND_TIMEOUT/COMMAND_FAILED, and unexpected error pass-through. | src/application/press-key.test.ts | Phase test lists can name these cases one-for-one. Do not plan a shared test helper (none exists; adding one edits the pattern). The order test 'DEVICE_NOT_BOOTED first when the text is also invalid' is the established check for lookup-before-validation. |
| Value object shape and rejection tests | Value objects are a branded string type plus a same-named const with a `parse(raw: string)` method (not classes): `declare const appIdBrand: unique symbol; export type AppId = string & { readonly [appIdBrand]: true }; export const AppId = { parse(raw) {...} }`. Rejection is `throw new DomainError('INVALID_ARGUMENT', `Invalid <thing>: ${JSON.stringify(raw.slice(0, MAX_ECHOED_LENGTH))}`, '<hint stating the rule and an example>')` with MAX_LENGTH = 255 and MAX_ECHOED_LENGTH = 80. Tests (permission-name.test.ts, app-id.test.ts) use a local `rejection(raw)` helper and `it.each` tables naming each shell character (space, quotes, backslash, $, $(), backtick, ;, &, \|, newline, <, >, (, ), *, ?, #, !, %, non-ASCII), boundary tests at exactly MAX and MAX+1, a hint-content test and a 'does not echo an oversized input in full' test. | src/domain/permission/permission-name.ts | TypedText should be `src/domain/input/typed-text.ts` with a brand and `TypedText.parse`. Because the echoed prefix is JSON.stringify of agent text, a rejected newline/control character is echoed escaped, which is safe; keep the 80-char echo cap. The hint must name the evidence-derived rule (allowed characters, max length). If spaces are accepted and delivered as %s, that translation is an Android delivery detail and belongs in the adapter, not in the domain value object. |
| Device lookup API and ErrorCode union | device-lookup.ts exports `lookUpDevice(catalogs: readonly DeviceCatalog[], rawDevice: string): Promise<Device>` (throws INVALID_ARGUMENT via DeviceId.parse, or DEVICE_NOT_FOUND 'No device named or addressed <id>' with hint 'Call device_list to see available devices.') and `lookUpBootedDevice(catalogs, rawDevice): Promise<BootedDevice>` (additionally DEVICE_NOT_BOOTED 'Device <name> is not running', hint 'call device_boot first'). ErrorCode today is exactly: ADB_NOT_FOUND \| COMMAND_TIMEOUT \| COMMAND_FAILED \| INVALID_ARGUMENT \| DEVICE_NOT_FOUND \| DEVICE_NOT_BOOTED \| APP_NOT_INSTALLED \| APP_INSTALL_FAILED. The file comment and a horizon-1 decision say a code is added only by the Tool that first emits it. Unknown throwables become COMMAND_FAILED with the message only (application/tool-result.ts `toFailure`). | src/application/device-lookup.ts | The use case calls `lookUpBootedDevice(this.catalogs, input.device)` first. All failure paths in the success definition map to existing codes; spec section 25 lists TEXT_INPUT_FAILED, which is not in the union — the plan should state explicitly that it is not added (COMMAND_FAILED is used) unless a Capture and the user say otherwise. errors.ts needs no edit. |
| Spec: ui_type section and related sections | docs/emulator_mcp.md line 987 `ui_type`: input `{ "device_id": "emulator-5554", "text": "user@example.com" }`, optional `selector: { type: 'resource_id', value: 'com.example.app:id/email_input' }` (tap to focus first via `input tap`), Android command `adb -s emulator-5554 shell input text "user@example.com"`, spaces as `"John%sDoe"`; iOS returns UNSUPPORTED_ON_IOS_SIMCTL. The section defines no output shape and names no Android error code. Section 9 (line 590) says 'Special characters can be unstable ... start with ASCII-only text and escape spaces'. Section 22 (line 1490): MVP rules 'support ASCII only; replace spaces with %s; escape shell-sensitive characters; avoid quotes where possible'; future option ADBKeyboard broadcast. Section 25 (line 1619) lists TEXT_INPUT_FAILED among error codes. | docs/emulator_mcp.md | The spec's own example text contains `@` and `.`, and neither was in the 26 probed cases — the new probe must cover `@ . - _ + = , : / ~` and digits, or a common e-mail cannot be shown to be typable. The spec's double quotes in its examples are host-shell quotes, not a device quoting form, so they are not evidence. The output shape is the project's to define; the spec's 'space -> %s' rule is the baseline the text rule should be compared against. |
| tools/test-apk build variants | build.sh takes one positional arg into a `case`: default -> package com.example.testapp, test-app.apk; `--no-launcher` -> com.example.testapp.nolauncher, test-app-no-launcher.apk, strip_launcher=1 (sed deletes the <intent-filter> block from the work copy of the manifest); `--with-permission` -> com.example.testapp.permission, test-app-permission.apk, add_permission=1 (sed inserts a <uses-permission CAMERA> before <application). Unknown arg prints usage and exits 2. The manifest template has `package="@PACKAGE@"` substituted by sed, minSdk 26 / targetSdk 36, one activity `com.example.testapp.MainActivity` (fixed class name, exported), no debuggable flag. Work dir is `build/work-${package##*.}`; output `tools/test-apk/build/<out_name>`; keystore build/test.keystore. Compile line is hard-coded: `javac --release 8 -classpath android.jar -d work/classes "$here/src/MainActivity.java"` (stderr discarded), then `d8 ... work/classes/com/example/testapp/*.class`, `aapt2 link --manifest` with no resources/-R, zip classes.dex, zipalign, apksigner sign+verify. Toolchain: ANDROID_HOME default ~/Library/Android/sdk, build-tools 36.1.0, platforms/android-36, JAVA_HOME forced to the Android Studio JBR unless TEST_APK_JAVA_HOME is set. tools/test-apk/.gitignore ignores build/. | tools/test-apk/build.sh | A text-field variant needs a new case arm (e.g. `--with-text-field` -> com.example.testapp.textfield, test-app-text-field.apk) plus a third flag. All variants share the single MainActivity.java, so the EditText must come from either a second Java source selected by the flag (javac line then needs a per-variant source path, and the manifest activity name or class must still resolve) or a manifest-driven switch read at runtime (e.g. a sed-inserted <meta-data>) — the plan must choose, and must prove the three existing variants build identically (compare `aapt2 dump` output or behaviour, since apks are not committed). README.md's variant list and its 'variants differ only in...' sentence need updating. A debuggable variant (sed-added android:debuggable) is possible in the same way if run-as read-back is chosen. |
| MainActivity today and how a field can be built without resources | src/MainActivity.java is a plain `android.app.Activity` whose onCreate creates `new TextView(this)`, `setText("emulator-mcp test app")`, `setContentView(view)`. There is no EditText, no layout XML, no res/ directory, no resource ids; aapt2 link is run with a manifest only. The view is built in code, which is the only UI mechanism the current build supports. | tools/test-apk/src/MainActivity.java | The field must be constructed programmatically (new EditText(this), requestFocus(), and likely `getWindow().setSoftInputMode(...)` so it holds focus on launch). With no resources there is no resource-id for the field, so a uiautomator read-back would have to locate it by class `android.widget.EditText` rather than by id (or the code calls setId with a constant, which gives no resource name). An app-side read-back alternative fits the code-only build: a TextWatcher that writes the content to logcat under a fixed tag, or to a file in the app's files dir read through run-as on a debuggable variant. |
| Read-back mechanisms available from the host | Nothing in src/ reads UI content: there is no uiautomator, screencap or logcat code, and no uiautomator Capture in __fixtures__ (blockers.md still lists 'What do uiautomator dump, input tap, logcat print and exit with on API 36.1' as open). The only device-side observation commands with recorded evidence are `dumpsys package <app> \| grep android.permission.CAMERA` (dumpsys-package-permission.* fixtures), `dumpsys window \| grep mCurrentFocus`, `dumpsys audio` and `pidof` (horizon-10/11 smoke). The horizon-8 run-as probe failed: `run-as com.example.testapp touch files/marker` -> exit 1 `run-as: package not debuggable: com.example.testapp` (discoveries.md:252, 267). The horizon-10 smoke marked enter and delete 'not observable: no text field is focused'. | docs/roadmaps/emulator-mcp/discoveries.md | There is no reusable, captured read-back. The test-app phase must select and prove one before any probe case is classified: candidates are `uiautomator dump` + reading the EditText `text=` attribute (uncaptured; XML-escapes characters and may differ for newline), logcat of a TextWatcher line, or run-as cat on a debuggable variant. Whichever is chosen needs its own Capture and a byte-exactness control (type a known plain word, read it back) and must itself pass text back to the host without going through an unquoted shell. `dumpsys window \| grep mCurrentFocus` is reusable to prove the variant's activity has window focus before typing. A plan step with 'if no mechanism works, stop and replan' is needed. |
| Smoke records: structure and how the server is driven | docs/smoke/ holds horizon-09-app-uninstall-smoke.md, horizon-10-ui-press-key-smoke.md (504 lines) and horizon-11-set-permission-smoke.md (360 lines). Structure: H1 'Horizon N — <tool> smoke run'; header lines Date / AVD Name / Address / APKs; a method paragraph; 'Start state'; numbered sections `## S0 — npm run build`, `## S1 — tools/list`, `## S2 — device_boot {...}`, then one `## S<n> — <call>` per step each with `Predicted:` and `Observed:` fenced blocks and, for effectful steps, a 'Device-side observation' block (exact adb command + raw output before/after, or 'not observable' with reason); then housekeeping steps (not Tool calls; uninstall and `pm list packages \| grep example`), `## Source diff check` (horizon 11), `## Findings`, `## Not reproducible in the smoke`. Both records state: 'Every call was made over MCP stdio against dist/interface/main.js with an ad hoc client kept outside the repo. Predicted results ... were written into the client before the run'. There is no scripts/ directory, no committed smoke or capture script, and package.json has only build/typecheck/lint/test/check. | docs/smoke/horizon-11-set-permission-smoke.md | Name the record docs/smoke/horizon-12-ui-type-smoke.md and reuse these sections, including shut-down, unknown-device and mid-boot-poll steps and a Source diff check. The smoke client stays ad hoc and outside the repo (a committed script is a deferred ride-along needing user acceptance). The smoke needs `npm run build` first (S0), and each typing step needs a field-clearing step between cases (reinstall/relaunch the variant, or app_clear_data + app_launch) because ui_type appends to existing content and no clear-field Tool exists. |
| Baseline refs, git state and horizon-11 status | `git for-each-ref refs/baselines` lists horizon-09, horizon-10 and horizon-11 (f52197d). refs/baselines/horizon-12 does not exist. HEAD is 'Horizon 11 — Android set_permission Tool' (facc4cf). `git status --short` has 4 entries, none in src/ or tools/: modified docs/roadmaps/emulator-mcp/discoveries.md, a deleted horizons/horizon-11-...status.json.last_good.json, untracked docs/roadmaps/.tmp/ and untracked archive/horizon-11-...last_good.json. state.md's last line records horizon 11 completed with all 5 phases verified. Root .gitignore ignores only node_modules and dist, so docs/roadmaps/.tmp/ is not ignored. | docs/roadmaps/emulator-mcp/state.md | Horizon 11 is committed, so nothing has to be finished first. The first phase must create refs/baselines/horizon-12 before any edit (temp-index recipe, after `git add -N .`), and the baseline-diff check should be scoped to `src tools` as horizon 11's was, so the pending docs/roadmaps changes and the untracked .tmp directory do not pollute it. |
| Recorded decisions that constrain this slice | decisions.md: line 48 (h5) 'Adb does no escaping ... anything from agent input must already be a validated value object'; line 32 (h4) App Identifier 'is a strict positive whitelist, never an escaper — because probe survivors like ? * # are not valid package characters'; line 108 (h10) 'A capture that would need an adb.ts edit or a per-call shell timeout over 30 s is a stop-and-replan'; line 107 (h10) and 120 (h11) new Tools live in a new group file appended last 'because existing Tool files stay unchanged'; line 111 (h10) 'ui_type: deferred because input text drops words after a space, cannot type a literal %s, throws on non-ASCII, and the shell runs ; & \| newline $()'; line 100 smoke evidence goes in full to docs/smoke with pointer lines only in discoveries.md (240-char cap); line 101/121 baseline-diff checks use the snapshot ref after `git add -N .` and assert additions only plus the phase's exact new files; line 127 shows the form of a superseding verdict ('set_permission: supported now; quoting reason answered by ... [fixture, smoke step]'). decisions.md is append-only, dated, one line per decision with a fixture name in brackets. | docs/roadmaps/emulator-mcp/decisions.md | Adopting an adapter-side quoting form is a new kind of decision for this project (every earlier value was whitelisted, never escaped), so it needs its own decisions.md line with the fixture cases behind it and a user confirmation at the text-rule phase. The 'ui_type: supported now' line must answer each of the four deferral reasons in line 111 by name (space, literal %s, non-ASCII, shell execution). Editing ui-tools.ts contradicts the stated reason for lines 107/120 and so needs an explicit decision line if chosen. |
| Open blockers this horizon closes | blockers.md has two open horizon-11 lines: line 79 'For ui_type and open_url: is rejecting shell-unsafe text the only safe rule, or does some quoting form deliver spaces, %s, non-ASCII and & ? ; = # intact? No quoting form has been probed for either command.' and line 80 'What target on the emulator proves ui_type and open_url success (a readable text field, a VIEW/URL intent filter)? No tools/test-apk variant has either'. Older duplicates of the same questions are open at horizon-10 lines 67 and 70 and horizon-9 line 58/60. Resolution style is an appended ' — resolved <date> [fixture names]' suffix on the line. next-horizon-brief.md repeats both questions and carries the 'Boot port and Ownership' note from docs/architecture-backlog.md (its only section). | docs/roadmaps/emulator-mcp/blockers.md | The memory phase must mark the lines resolved for ui_type only and re-state the open_url half as a still-open line (both lines name both Tools in one sentence, so a plain 'resolved' suffix would wrongly close open_url). The older duplicate lines (67, 70) need the same treatment. |
| GLOSSARY.md terms | GLOSSARY.md (repo root, single 'Device Automation' context) defines: Device, Name, Address, Running, Booted, Device lookup, Tool, Tool Result, Emulator Process, Ownership, Adb, Clear App Data, Uninstall App, App Package File, Capture, Key, Press Key, Runtime Permission, Permission Name, Grant / Revoke, Set Permission. Each entry is `**Term**:` + one sentence + `_Avoid_: ...`. There is no 'Typed Text', 'Type Text', 'Text', 'Quoting probe' or 'focused field' entry. 'Envelope' is listed as a term to avoid (use Tool Result); 'Serial' is to be avoided outside Android infrastructure. | GLOSSARY.md | Add 'Typed Text' and 'Type Text' entries in the same format in the phase that creates the value object / use case (Key and Press Key are the model, including an _Avoid_ list such as 'input text, string, payload'). Plan wording should say Tool Result, not envelope, and Address, not serial, outside the Android adapter. |
| guard g1: domain import rule | eslint.config.js applies `no-restricted-imports` to src/domain/**/*.ts forbidding **/application, **/infrastructure, **/interface and child_process / fs / fs/promises (with and without node:). Existing domain files import only from ../shared/errors.js and sibling domain folders. | eslint.config.js | typed-text.ts and the port file may import only DomainError and domain types (BootedDevice). The text rule (allowed characters, max length) must be literal constants in the domain file; it cannot read the probe fixture at runtime. Traceability to the fixture is by a comment and by tests in the infrastructure layer (which may use node:fs), not by a domain import. |
| guard g2: application import rule | src/application/**/*.ts may not import from infrastructure or interface, nor fs/child_process. press-key.ts and set-permission.ts import only domain modules and ./device-lookup.js. The use-case tests under src/application use in-file fakes; the probe-driven end-to-end test that needs fixtures and FakeCommandRunner lives in src/infrastructure/android/android-permission-setter.test.ts, which imports the application use case. | src/application/set-permission.ts | type-text.ts takes the port by its domain interface and never names the Android adapter. Any test that reads the probe JSON or uses FakeCommandRunner must sit in src/infrastructure/android (e.g. android-text-typer.test.ts), not in src/application/type-text.test.ts, or lint fails. |
| guard g3: infrastructure import rule | src/infrastructure/**/*.ts may not import from src/interface. Android adapters import domain types, `./adb.js` and `../command/command-runner.js` only. | src/infrastructure/android/android-key-presser.ts | The adapter and any quoting function it owns (e.g. a pure `toInputTextArgument(text: TypedText): string` in the adapter file or a sibling input-text-*.ts) stay in infrastructure and are wired only from src/interface/main.ts. The Tool description cannot be imported from infrastructure; constants the description needs (max length, allowed-character wording) must be exported from the domain value object, as KEY_NAMES and PERMISSION_ACTIONS are. |
| guard g4: no-console and type-aware lint; gate scope | `no-console` allows only console.error everywhere; typescript-eslint recommendedTypeChecked applies to all .ts with projectService. `npm run check` = `tsc --noEmit && eslint . && vitest run`. The README of tools/test-apk states tsc, ESLint and Vitest do not look at tools/. No guard beyond g1–g4 was found: there are no git hooks, no CI config and no lint rule covering fixtures or docs; the stage0 guards file is complete for what the repo enforces mechanically. | package.json | New TS code must be free of console.log and of unsafe-any patterns (JSON.parse of the probe fixture in tests needs an explicit cast to a typed interface, as the existing `as { cases: ProbeCase[] }` does). The test-app and capture phases are not covered by `npm run check`, so their acceptance must be stated as explicit commands and outputs (build.sh exit code and 'built ...' line, apksigner verify, aapt2 dump), not as 'check is green'. |
| Existing Tool description conventions | Descriptions are module-level string constants in the group file, built with interpolated domain constants, and each states: what the Tool does, what `device` is ('the AVD name or adb serial'), the return shape in backticks, the meaning of success ('Success means the device accepted ..., not that ...'), the error codes, and the DEVICE_NOT_BOOTED recovery ('call device_boot, then retry'). tool-definitions.test.ts checks descriptions by key phrases. Input fields are all `z.string()` with no zod-level constraints; validation happens in the use case via value objects. | src/interface/mcp/permission-tools.ts | The ui_type description must tell the agent the text rule (allowed characters, max length, which texts are rejected), that it types into whatever field is focused and does not focus, clear or verify, and that success means accepted. Keep `text: z.string()` without `.max()`/regex so rejection comes from TypedText with INVALID_ARGUMENT and a hint, not from a zod error that would surface as COMMAND_FAILED through toFailure. |

## Repo guards this plan works under

| What it enforces | When it fires | Where defined | Phases and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor from child_process or fs (with or without the node: prefix, including fs/promises). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 3: typed-text.ts imports only DomainError from src/domain/shared/errors.js; the rule is literal constants, the probe fixture is referenced by comment only and never read with fs, and the test file uses no fs either. text-typer.ts imports only the domain types BootedDevice and TypedText. |
| Files under src/application may not import from src/infrastructure or src/interface, nor from child_process or fs (with or without the node: prefix, including fs/promises). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 3: type-text.ts imports only domain modules and ./device-lookup.js; its test uses in-file fakes and reads no fixture, so no fs or infrastructure import is needed. |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: the only file added under src/infrastructure is a .json fixture with no imports; no TypeScript under src/infrastructure is added or changed, so the rule against importing src/interface cannot be broken. Phase 2: only a .json fixture is added under src/infrastructure; it has no imports and no TypeScript there is touched. Phase 4: the adapter imports only domain types, ./adb.js and ../command/command-runner.js; the test additionally imports the application use case and node:fs, both allowed here; nothing from src/interface is imported. |
| console.* calls other than console.error are lint errors everywhere, and type-aware typescript-eslint recommended rules apply to every .ts file (dist and node_modules ignored). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: no TypeScript is added; tools/ is outside tsc, ESLint and Vitest, so acceptance is stated as build.sh exit code, apksigner output and dump comparisons rather than `npm run check`. Phase 2: no TypeScript is added; `npm run check` stays green unchanged, and acceptance is the fixture's content. Phase 3: no console calls; no untyped values are introduced; the fakes are typed, no `any`. Phase 4: JSON.parse of the fixtures is cast to a typed interface as the existing probe tests do; no console calls. Phase 5: the new group file and main.ts additions use no console calls and the test fakes are typed; src/interface is not under g1-g3 paths, and it imports inward only (application, infrastructure, domain). |

## Out of Scope

- open_url Tool — the user chose ui_type only; its own quoting question and VIEW/URL intent-filter target stay open and its blockers are not marked resolved by this horizon.
- A set_permission verification read (dumpsys granted= line) — user decision at horizon 11 that device-accepted is success; changing it edits a shipped Tool and was not chosen.
- screen_screenshot, ui_dump, ui_tap, ui_swipe, ui_wait_for, ui_assert, log_read / log_clear — other Tool groups whose binary-stdout, artifacts-directory and output-shape questions have no Captures.
- The spec's optional `selector` argument of ui_type (tap/focus a field by resource id before typing) — it needs the UI tree (uiautomator dump + parser + selector matching), which does not exist; ui_type types into the already-focused field only.
- Verifying inside the Tool that the text arrived, or reporting 'nothing focused' as an error — no read-back mechanism is part of the Tool; success means the device accepted the command, as with ui_press_key and set_permission.
- Clearing or replacing existing field content, cursor movement, submit-after-type, or IME/keyboard management — not in the spec's ui_type and composable from ui_press_key.
- Delivery mechanisms other than `adb shell input text` through the unchanged Adb.shell (clipboard paste, a helper IME such as ADBKeyboard, per-character keyevents, stdin / exec-out) — each changes adb.ts or the test app's role and would be a stop-and-replan plus a user decision, not a fallback built in advance.
- Any edit to adb.ts, the Command Runner, Adb.commandFailed, or a per-call shell timeout — horizon-5 and horizon-10 decisions keep them fixed; a probe result needing one stops the horizon.
- Changing existing Tools' code or behaviour (ui_press_key, set_permission, the app and device Tools) and the deferred shared-code ride-alongs (shared APP_NOT_INSTALLED helper, stack-trace trimming in Adb.commandFailed, `adb install -g`, committed capture/smoke script) — each needs separate user acceptance.
- 'Boot port and Ownership' refactoring from docs/architecture-backlog.md — ui_type touches no device lifecycle, so it is carried forward in the next brief, not scheduled and not reopened.
- iOS ui_type (UNSUPPORTED_ON_IOS_SIMCTL path) and every other iOS work — no simctl module exists yet and no iOS phase is planned.
- Physical Android devices and other API levels — Adb lists emulators only and all Captures are from API 36.1; no cross-version claim is made.
- Resolving the unrelated open blockers (adb uninstall refusal output, real-size .apk install timing and rejection shapes, monkey exit 137 on a Booted Device, binary stdout, artifacts directory) — untouched by this Tool and left open with their reasons.
- Committing the test .apk binary or changing the existing default / --no-launcher / --with-permission variants — the horizon-6 decision keeps the apk rebuilt on demand, and the permission variant was deliberately kept free of a text field.
- Committing, pushing or tagging the work — refs/baselines/horizon-12 is a local snapshot ref made with the temp-index recipe; no stash, reset or clean.
- open_url Tool (quoting probe for `am start -a VIEW`, a test app variant with a URL intent filter, the slice) — out of this horizon by user decision (ui_type only); its two blockers stay open and are restated when the ui_type halves are resolved.
- The spec's optional `selector` argument of ui_type (focus a field by resource id before typing) — fails YAGNI 'needed now and buildable now': it needs a UI tree read (uiautomator dump parser and selector matching) that does not exist; ui_type types into the already-focused field only.
- Reading the field back inside the Tool, or reporting 'nothing focused' as an error — held: the project's standing rule is that success means the device accepted the command; the read-back exists only in the test app, the probe and the smoke.
- A separate parser file for `input text` output — fails YAGNI 'simplest thing': the only outcomes are accepted (exit 0, empty) and COMMAND_FAILED, which fit in the adapter file as in the key press adapter; split out only if the probe shows a third classified outcome.
- A new ErrorCode TEXT_INPUT_FAILED — held by decision: no Capture shows a failure distinct from COMMAND_FAILED; add only if a Capture and the user say so.
- Other delivery mechanisms (clipboard paste, a helper keyboard app such as ADBKeyboard, per-character key events, stdin or exec-out delivery) and any edit to adb.ts, the Command Runner or a per-call shell timeout — evidence-dependent and never built in advance; a probe result needing one is a stop-and-replan written into the probe phase.
- Typing texts the probe classes as undeliverable (likely non-ASCII, and whatever else fails every form) — rejected by the Typed Text rule this horizon and named as untypable in decisions.md; a later horizon may revisit with a different mechanism.
- Appending ui_type to the existing ui-tools.ts so it sits beside ui_press_key — not planned: it edits a shipped Tool file and moves set_permission in tools/list; the user confirmed at the plan preview that ui_type lives in the new group file src/interface/mcp/text-tools.ts, spread last in main.ts, as the thirteenth and last Tool name.
- A shared test helper module (fixture loader, rejection helper, device literal) — fails YAGNI 'no speculative abstraction': every test file defines its own today and adding one changes the established pattern.
- A committed capture or smoke script under scripts/ — needs separate user acceptance; the smoke client stays ad hoc and outside the repo.
- A debuggable test app variant with run-as file read-back — only a possible subject of a replan if both read-back candidates in the first phase fail; not built in advance.
- Clearing or replacing field content, cursor movement, submit after typing, keyboard management — not in the spec's ui_type and composable from ui_press_key.
- iOS ui_type, physical Android devices and other API levels — no simctl module exists and all Captures are from API 36.1 emulators; no cross-version claim is made.
- 'Boot port and Ownership' work from docs/architecture-backlog.md — ui_type touches no device lifecycle; carried forward as a note in the next-horizon brief.
- A set_permission verification read and the other shared-code ride-alongs (shared APP_NOT_INSTALLED helper, stack-trace trimming in Adb.commandFailed) — each changes shipped Tool code and needs separate user acceptance.

## Success Criteria

- Done and correct means all of the following are observable in the repo at /Users/dimitrykatz/workspace/Projects/emulator-mcp. (1) Quoting probe: a committed Capture (new fixture beside src/infrastructure/android/__fixtures__/input-text-quoting-probe.json, which today contains no quoting form) records, for every candidate quoting form, a row per pilot character (space, literal %s, non-ASCII, ' " \ $ ` ; & | newline), and, for the bare form and each form carried past the pilot, a row per entry of the shared character list (the `characterList` field of text-field-readback-control.json, which includes ( ) < > * ? #); each row holds the exact argv, stdout, stderr, exit code and the text actually read back from the field and is classed survives / mangled / executes; forms eliminated at the pilot are listed with the pilot rows that ruled them out; no injected command ran on the device in any form that is later adopted. (2) Test app: tools/test-apk/build.sh gains a new variant (own package id, own output apk, existing default / --no-launcher / --with-permission variants byte-for-byte unchanged in behaviour) whose activity shows a focusable text field whose content can be read back from the host by a recorded observation command; the read-back method is itself proven in a Capture. (3) Text rule: a decisions.md line fixes the Typed Text rule from the probe evidence, naming the fixture cases it rests on — which characters are delivered and by which quoting form (or none), which are rejected, the maximum length — and states which legitimate texts become untypable; the horizon-10 'ui_type: deferred' verdict is superseded by an explicit 'ui_type: supported now' line. (4) Slice: a Typed Text value object in src/domain validated before any command is built (INVALID_ARGUMENT with a hint naming the rule on rejection); a one-method domain port created by its consuming phase; a Type Text use case that runs Device lookup (Booted) first and then text validation, in the same order as the other Tools; an Android adapter over the unchanged Adb.shell with fixture-traceable outcome reading in the adapter file; ui_type added as a ToolDefinition taking { device, text } with z.string() fields and returning the normal envelope, registered so that the pinned name list in tool-definitions.test.ts has exactly thirteen names with ui_type last. (5) Safety, tested: for every character the probe classed 'executes' or 'mangled', a unit test proves the value is either rejected before any command is built or reaches the Fake Command Runner in exactly the argv form the probe showed to survive; no test or code path sends agent text to adb shell in an unprobed form; the host side stays an argument array through the Command Runner with a timeout. (6) Failure paths: unknown device -> DEVICE_NOT_FOUND, shut-down / offline / mid-boot Device -> DEVICE_NOT_BOOTED (via Adb's existing rules), rejected text -> INVALID_ARGUMENT, other device failures -> COMMAND_FAILED, timeout -> COMMAND_TIMEOUT; no raw stack trace reaches the agent; no new ErrorCode unless a Capture shows a distinct failure and the user accepts it. (7) Gates: `npm run check` (strict tsc, ESLint incl. the import-boundary rule, Vitest) is green with no emulator running; a diff against a new refs/baselines/horizon-12 snapshot (taken before the first edit, after `git add -N .`) shows additions only plus the planned new files, with ui_type defined in the new group file src/interface/mcp/text-tools.ts (ui-tools.ts untouched) and the only edits to existing source being its wiring lines in main.ts and the pinned list in tool-definitions.test.ts. (8) Smoke: docs/smoke/horizon-12-ui-type-smoke.md records, in full, a real-emulator run over MCP stdio on Medium_Phone_API_36.1 in which each accepted text class is typed into the variant app's field and the field content read back equals the input byte for byte, each rejected class returns INVALID_ARGUMENT with nothing typed, and the not-booted and unknown-device paths return their codes; discoveries.md gets pointer lines only; the emulator's end state is recorded. (9) Memory: the two open ui_type blockers (quoting form; provable target) are marked resolved for ui_type and explicitly left open for open_url; state.md, decisions.md, discoveries.md, blockers.md and a next-horizon brief (still carrying the 'Boot port and Ownership' note) are updated.
- Add a readable text field test app variant: The committed Capture src/infrastructure/android/__fixtures__/text-field-readback-control.json, in which the content of the `--with-text-field` variant's field read back from the host equals the expected text byte for byte in both controls.
- Record the quoting probe and Typed Text rule: The committed Capture src/infrastructure/android/__fixtures__/input-text-quoted-probe.json holding every row actually run (each marked pilot or full, with its read-back and class), the forms eliminated at the pilot and why, and the timing section, with the Typed Text rule derived from it written as a decisions.md line.
- Add Typed Text and Type Text use case: src/application/type-text.ts exporting the `TypeText` use case, which validates its text through `TypedText.parse`, with its tests (type-text.test.ts and typed-text.test.ts) passing under `npm run check`.
- Add the Android text typing adapter: src/infrastructure/android/android-text-typer.ts exporting `AndroidTextTyper`, with android-text-typer.test.ts (including the probe-driven block) passing under `npm run check`.
- Add the typing Tool and its smoke record: docs/smoke/horizon-12-ui-type-smoke.md recording a real-emulator run over MCP stdio in which tools/list shows thirteen Tools with ui_type last and every accepted text reads back byte for byte while every rejected text returns INVALID_ARGUMENT with nothing typed.

## Alignment Preview

One redirect round. Five advisory concerns were raised on the first six-phase preview:

- Four of the six phases (the text check, the use case, the Android adapter and the Tool) are written as "implement whatever rule the emulator experiment produces", so their detailed plans will be generated before anyone knows whether the Tool can type spaces, punctuation or only plain letters and digits, and the first two phases each carry a "stop and replan" exit that would throw that planning away. _Cheapest fix: Either plan only the two emulator-evidence phases now and plan the code phases once the text rule is recorded, or accept up front that the finished Tool may be a narrow letters-digits-and-a-few-symbols typer and that a stop in phase 1 or 2 means replanning the rest._
- The emulator experiment is planned as roughly eight quoting styles times about forty test texts, each needing an app restart and a field read-back, plus timing runs up to 1000 characters — several hundred manual device runs driven by a throwaway script that is not kept in the repo. _Cheapest fix: Run the full list of test texts only for the plain form and for the one or two quoting styles that pass a short pilot of the hardest characters, and time only the lengths near the cap being considered._
- The text check (two new files) and the use case (three new files) are two separate small phases that both copy existing patterns and need no emulator, which is what pushes the plan to six phases. _Cheapest fix: Merge the Typed Text value object and the Type Text use case into one phase, giving five phases with nothing lost._
- The task's own definition of done says ui_type is appended to the existing ui-tools.ts file, but the plan instead puts it in a new file called text-tools.ts so it stays last in the Tool list and no shipped file is edited; the two disagree, and a Tool named ui_type will live outside the UI group file. _Cheapest fix: Pick one placement at the preview (new file listed last, or beside ui_press_key with set_permission moving to thirteenth) and make the definition of done and the final phase say the same thing._
- The first phase says the test app's built-in self-test string contains every character the later experiment will test, but its list leaves out the characters the second phase adds (@ . - _ + = , : / ~ and digits), so the read-back method would not be proven for the e-mail-style text the spec uses as its example. _Cheapest fix: Make the first phase's built-in string and the second phase's character list the same list, including the spec example user@example.com._

The user chose to build all of ui_type now with three of the fixes applied — a pilot-then-full probe, the value object and use case merged into one phase (five phases), and one shared character list — and confirmed that ui_type lives in a new group file listed last. The first concern (code phases planned before the text rule is known) was accepted as a known risk: a stop in phase 1 or 2 means replanning the rest.

## Quality Gate

- Path: full, one gate iteration.
- Critic: 9 of 11 dimensions passed; 0 blockers raised (0 discarded, 0 downgraded, 0 confirmed); no verification call.
- Healed (major): `success-coverage` — the success definition demanded a probe row for every quoting form and every character, contradicting the confirmed pilot-then-full probe; item (1) rewritten to match, and item (4) now says the outcome reading lives in the adapter file.
- Healed (major): `grounded-in-discovery` — rubrics in phases 1, 2 and 5 treated blockers.md as add-only; they now follow the repo convention (a ui_type-scoped resolved suffix on the existing line plus a new open open_url line), and phase 2 names the older copies of the quoting-form question.
- The healer returned 11 targeted replacements that were spliced in mechanically (verified: no phase id, order, name, layer, dependency, file list, guard note, guard or deferred entry changed) instead of a full rewrite of the roadmap.
- Accepted debt (minor, not healed): phase 2's expected result names the probe fixture plus the decisions line; phase 3 is labelled application although it also creates two domain files (the user-confirmed merge); the analysis says "envelope" where the glossary prefers "Tool Result"; the out-of-scope list repeats some items in two wordings; "characters that form is meant to protect" in the probe pilot rule is not defined per form, and phase 4's full-argv comparison does not state that the test device address must equal the fixture's serial.
- The healed roadmap was not re-scored (by design). Verdict: passed after healing.

## Cost

Budget stated before Stage 1: 8–10 agent calls plus at most 2 patch calls. Actual: 10 — analysis, discovery, decomposition, preview concerns, decomposition re-run (the user's redirect), next-horizon brief, rubrics, critic, healer; 0 patch calls, 0 verification calls. The re-run decomposition is the one call beyond the base path.

## Full analysis

**Domain shape:** business — vision.md and the horizon-1 and horizon-6 decisions fix the project as business-shaped with one bounded context (Device Automation), and this horizon adds a domain value object, port and use case to that context even though its opening phases are capture work.

| Term | Meaning |
|---|---|
| Tool | One MCP-callable operation defined as a ToolDefinition (name, description, zod shape, run) whose result is always the normalized envelope; ui_type is the thirteenth. |
| Device lookup | Finding the one Device the agent named by Name or Address, here in its Booted form that raises DEVICE_NOT_FOUND or DEVICE_NOT_BOOTED before any text is validated or command built. |
| Booted | A Running Device that has finished booting and can take app and input commands; the only state in which ui_type runs. |
| Typed Text | The new value object for the text an agent asks to type: validated against the evidence-derived text rule before any command is built, rejected with INVALID_ARGUMENT otherwise. |
| Type Text | The new use case of sending one Typed Text to the focused field of a Booted Device through a one-method domain port, with success meaning the device accepted the command. |
| Quoting probe | A Capture-only phase that runs candidate quoting forms of `adb shell input text` on a real emulator and classes each character case as survives, mangled or executes from the text read back, not from the exit code. |
| Capture | A committed fixture of what a real command printed and exited with on a real emulator, which every parser, rule and verdict must trace to by name. |
| Adb | The Android-only infrastructure object that runs adb through the Command Runner as an argument array with a timeout, maps not-running and mid-boot shapes to DEVICE_NOT_BOOTED, and does no escaping of its own. |

**Assumptions**
- Horizon 11 landed in full: state.md records it completed with all 5 phases verified, permission-tools.ts and the permissionTools wiring line exist in main.ts, and refs/baselines/horizon-11 resolves — so nothing from horizon 11 has to be finished first.
- The spec's ui_type (docs/emulator_mcp.md line ~987) input is { device_id, text } plus an optional selector; this project's fixed argument convention is `device` (name or adb serial), so the Tool takes { device, text } and the optional selector is not built (it needs ui_dump, which does not exist).
- ui_type success means 'the device accepted the input text command', in line with ui_press_key and set_permission ('accepted, not verified'); the Tool itself does no read-back of the field — the read-back exists only in the probe and the smoke.
- ui_type goes into a NEW group file src/interface/mcp/text-tools.ts spread last in main.ts, so it is the thirteenth and last Tool name and ui-tools.ts stays untouched — confirmed by the user at the plan preview, in line with the horizon-10/11 'new group file appended last' decisions.
- The existing input-text.* outcome triples already cover mid-boot (exit-20 shape, mapped by Adb) and device-not-running, and input-text.timing.txt supports keeping the 30 s Adb default by the slowest-x3-rounded-to-5-s rule; they are re-read, not re-captured, unless a quoting form changes the command shape.
- Quoting, if adopted, is done by the Android adapter (or a function it owns) producing the argument string handed to the unchanged Adb.shell; Adb itself still does no escaping and adb.ts is not edited, consistent with the horizon-5 and horizon-10 decisions.
- The opening phases are capture-only (probe + test-app variant); the text rule and any quoting mechanism are built only after those Captures exist, per the horizon-3 decision that evidence-dependent mechanisms are never built in advance.
- The test-app variant follows the horizon-11 mechanics (one positional arg into build.sh's case, own package id, apk rebuilt on demand, build/ git-ignored, not committed) and is built with the JBR JAVA_HOME; a plain EditText with a host-readable value (e.g. via a dumpsys/uiautomator-free mechanism chosen in the probe phase) is achievable with aapt2/d8/apksigner alone.
- The emulator used is the one all prior Captures used (Medium_Phone_API_36.1, API 36.1); results are claimed for that API level only.
- Five phases, confirmed by the user at the plan preview: test-app text-field variant with read-back control; quoting probe (pilot, then full run for surviving forms) + text rule decision; Typed Text + Type Text use case in one phase; Android adapter; ui_type Tool + smoke.
- Domain shape stays business with the single Device Automation bounded context, fixed by vision.md and the horizon-1 / horizon-6 decisions.

**Risks**
- No quoting form may survive: every form probed could still mangle or execute for some class, leaving a strict whitelist as the only safe rule; the Tool would then reject spaces-as-typed edge cases, a literal %s, non-ASCII and all shell metacharacters, and the plan must state those untypable texts openly rather than ship a Tool that looks general.
- Two re-parsing layers, not one: the device shell splits and expands, and `input text` itself rewrites %s to a space and throws an NPE (exit 255) on é. A shell quoting form can fix the first and not the second, so 'quoted correctly' can still deliver wrong text or crash; the probe must judge by the text read back, never by exit code.
- Silent wrong success: the existing probe shows mangled deliveries exiting 0 with empty output (space, backslash, $). Since the Tool reports 'accepted, not verified', any character class not rejected and not proven by read-back becomes an ok:true that typed the wrong thing.
- Running a probe of ; & | $ ( ) ` newline against a real emulator executes commands on the device if a form fails; probe payloads must be harmless (echo-style markers) and the emulator's end state recorded, or the horizon-10/11 'capture-only and device restored' grade failure repeats.
- The read-back target may not be host-observable: with no ui_dump Tool and a non-debuggable test app, reading the field content needs a mechanism (uiautomator dump, a logged value, a debuggable variant with run-as) that has no Capture yet; if none works, success is 'not observable' and the probe cannot classify anything.
- Focus is a precondition the Tool cannot establish: ui_type types into whatever is focused, and there is no ui_tap. The variant must take focus on launch (and the soft keyboard / IME state may alter delivery); typing with nothing focused likely exits 0 silently and cannot be reported as an error.
- Conflict with recorded decisions if quoting needs more than an adapter-local string: 'Adb does no escaping' (horizon 5) and 'a capture needing an adb.ts edit or a per-call shell timeout over 30 s is a stop-and-replan' (horizon 10). The decisions are kept; a probe result that needs adb.ts changed (e.g. exec-out or stdin delivery) is a stop-and-replan, not a quiet edit.
- The 'existing Tools' code is not changed' rule: ui_type is added through a new group file, but main.ts and the pinned twelve-name test list are still edited; the baseline-diff check must be written to allow exactly those additive edits and nothing else.
- Vision invariant (5) says text for adb shell is 'escaped/whitelisted'; a scoping answer of 'probe quoting first' could tempt a later phase to adopt an escaper on thin evidence (one API level, a handful of cases). An escaper proven on a finite case list is weaker than a whitelist; unprobed characters must default to rejected.
- Long or multi-line text: argument-length limits, slow typing of long strings against the 30 s Adb timeout and the 60 s MCP client timeout, and newline handling are unmeasured; a length cap chosen without a timing Capture is a guess.
- Non-ASCII may be undeliverable by `input text` on API 36.1 at all (NPE), so users expecting to type e-mail-like ASCII get a working Tool while any localized text is rejected — a visible gap against the spec's generic `text` field.
- Toolchain fragility: the apk build depends on the JBR JAVA_HOME and aapt2/d8/apksigner; adding a layout or EditText without the full Gradle resource pipeline may need programmatic view construction, and a broken build blocks every later phase.
- Evidence truncation and honesty: discoveries.md lines are capped (240 chars) and past horizons failed grades on smoke-evidence completeness; probe tables and smoke results must live in fixtures and docs/smoke, with predictions written before the run.
