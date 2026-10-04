# Horizon 17 — Android ui_tap and ui_swipe by coordinates

## 🎯 What are we trying to achieve?

Add two Tools (operations the server offers an agent) for Android: `ui_tap` and `ui_swipe`. The agent picks points on the screenshot it received, which may be a shrunk copy of the screen, and passes that image's size and the real screen size with each call. The server scales the points to real screen pixels and runs `adb shell input tap` / `input swipe`. Done means: real-emulator recordings exist first, 16 Tools are listed with these two last, `npm run check` is green, no existing Tool changed, and a written smoke record shows taps from a full-size and a shrunk screenshot landing on the same button and a swipe scrolling a list.

## 🧠 Why does this change need to happen?

An agent can see the screen (`screen_screenshot`) and press keys or type, but cannot touch a point on the screen. Tap and swipe are the next two steps of the build order agreed on 2026-10-03. Nothing has yet recorded what `input tap` and `input swipe` actually print on this emulator, and no test app screen can prove where a tap landed, so both come first.

## At a glance

- **Phases:** 6
- **Complexity:** Medium
- **Main risk:** a wrong or swapped size passed by the agent gives a tap that reports success but lands in the wrong place; the Tools cannot detect it.
- **Testing focus:** tests load the real recordings from disk; every failure path asserted by error code; literal expected numbers for the mapping; additions-only diff against a baseline; honest smoke evidence.

## Order of work

```
Phase 1 — Add a tap and scroll test app variant
        ↓
Phase 2 — Record input tap and swipe Captures
        ↓
Phase 3 — Add the image point to screen point rule
        ↓
Phase 4 — Add the tap use case and Android adapter
        ↓
Phase 5 — Add the swipe use case and Android adapter
        ↓
Phase 6 — Connect ui_tap and ui_swipe to the server
```

```mermaid
graph TD
  test-apk-tap-target-variant["Add a tap and scroll test app variant (test-apk-tap-target-variant)"]
  capture-input-tap-swipe["Record input tap and swipe Captures (capture-input-tap-swipe)"]
  image-point-mapping-rule["Add the image point to screen point rule (image-point-mapping-rule)"]
  tap-slice["Add the tap use case and Android adapter (tap-slice)"]
  swipe-slice["Add the swipe use case and Android adapter (swipe-slice)"]
  wire-ui-tap-ui-swipe["Connect ui_tap and ui_swipe to the server (wire-ui-tap-ui-swipe)"]
  test-apk-tap-target-variant --> capture-input-tap-swipe
  capture-input-tap-swipe --> image-point-mapping-rule
  image-point-mapping-rule --> tap-slice
  capture-input-tap-swipe --> tap-slice
  image-point-mapping-rule --> swipe-slice
  capture-input-tap-swipe --> swipe-slice
  tap-slice --> swipe-slice
  tap-slice --> wire-ui-tap-ui-swipe
  swipe-slice --> wire-ui-tap-ui-swipe
  image-point-mapping-rule --> wire-ui-tap-ui-swipe
  test-apk-tap-target-variant --> wire-ui-tap-ui-swipe
```

### Phase 1 — Add a tap and scroll test app variant

Technical ID: `test-apk-tap-target-variant` · Device Automation · cross-cutting · small

**Goal** — Give the horizon an on-screen target that proves where a Tap landed and whether a Swipe scrolled: a new build variant of the project's small Android test app with one button that changes a label and one long scrollable list.

**Why** — A tap or swipe command exits 0 with no output even when nothing on screen reacts, so the only way to prove a point landed is a screen that visibly changes. None of the four existing test app variants has a button or scrollable content. Both the coordinate probe in the next phase and the final real-emulator smoke need this target, so it is built first.

**Changes**
- Before any edit, take the baseline snapshot ref refs/baselines/horizon-17 of `src` and `tools` (the project's rule for later 'existing files unchanged' checks).
- Add a `--with-tap-target` variant to tools/test-apk/build.sh, following the existing `--with-text-field` variant: its own source directory src-tap-target/, its own package name (com.example.testapp.taptarget) and a launcher entry. Do not change what the four existing variants build.
- Write src-tap-target/MainActivity.java with views built in Java code (no layout resources, as in the other variants): a Button with the text 'Tap me' near the top, a TextView label that starts as 'taps: 0' and shows 'taps: N' after N clicks, and below them a ScrollView holding about 60 numbered rows ('Row 1' ... 'Row 60') so that a vertical Swipe changes which rows are visible.
- Add a row for the new variant to tools/test-apk/README.md: flag, package name, what is on screen, and how to read the label and visible rows back with `adb shell uiautomator dump` (the read-back already documented there for the text-field variant).
- Build the variant once, install it on the API 36.1 emulator by hand, and check that a finger/mouse click on the button changes the label and that the list scrolls.
- Run `npm run check` to confirm nothing under src is affected (tools/ is outside TypeScript, ESLint and Vitest).

**Files / areas**
- tools/test-apk/build.sh
- tools/test-apk/src-tap-target/MainActivity.java (new)
- tools/test-apk/README.md

**How to verify**
- A Tap leaves a countable, machine-readable trace — `tools/test-apk/build.sh --with-tap-target` exits 0 and `adb install` of the produced apk succeeds on the API 36.1 emulator.
- A Swipe changes which rows a dump reports — `src-tap-target/MainActivity.java` builds about 60 rows as separate TextViews with texts 'Row 1' to 'Row 60' inside a ScrollView.
- The four existing variants build exactly as before — `git diff refs/baselines/horizon-17 -- tools/test-apk/build.sh` shows only added lines.
- README row lets a newcomer build and read the screen back — `grep -n 'with-tap-target' tools/test-apk/README.md` finds the variant's row.

**Done when** — `tools/test-apk/build.sh --with-tap-target` produces an installable test app whose button changes a label and whose list scrolls, documented in tools/test-apk/README.md. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

<details><summary>Reference — full rubric</summary>

**A Tap leaves a countable, machine-readable trace** (`tap-proof-readable`, minScore 8) — The variant's screen must let a command prove exactly how many Taps landed on the button and that a Tap beside it landed nowhere; 8 = button, counting label and a dead zone all readable from a uiautomator dump, 10 = the README states the button's bounds as dumped on the API 36.1 emulator so a point can be picked without guessing.

Pass criteria:
- `tools/test-apk/build.sh --with-tap-target` exits 0 and `adb install` of the produced apk succeeds on the API 36.1 emulator.
- After launch, `adb shell uiautomator dump` shows one clickable node with text 'Tap me' and one separate non-clickable node with text 'taps: 0'.
- Clicking the button three times makes the dumped label read 'taps: 3', showing the label counts rather than flips once.
- The button does not fill the screen width or height, so at least one point next to it changes nothing when clicked.
- The label and button stay in place when the list below them is scrolled.

Failure examples:
- The label switches from 'not tapped' to 'tapped' once, so two landed Taps cannot be told from one.
- The button uses MATCH_PARENT width, leaving no point 'just outside the button' on the same row for the coordinate probe.
- The click listener is set on the whole root layout, so a Tap anywhere increments the label.
- The button and label sit inside the ScrollView and scroll off screen after the first Swipe.

**A Swipe changes which rows a dump reports** (`scroll-proof-readable`, minScore 8) — The list must make a vertical Swipe visible as a change in the set of row texts a uiautomator dump returns; 8 = separate numbered row nodes that overflow the screen, 10 = rows are tall enough that a default-length swipe shifts the visible range by several rows and the README says roughly how many.

Pass criteria:
- `src-tap-target/MainActivity.java` builds about 60 rows as separate TextViews with texts 'Row 1' to 'Row 60' inside a ScrollView.
- A uiautomator dump at launch lists 'Row 1' but not 'Row 60'.
- After dragging the list upward by hand, a second dump lists a different set of row texts than the first.
- The file uses no layout resource files, matching the other variants (`ls tools/test-apk/src-tap-target` shows only Java source).

Failure examples:
- All 60 rows are one TextView with newline-separated text, so the dump returns the same single node before and after scrolling.
- Only 15 rows are added and they fit on the 1080x2400 screen, so nothing scrolls.
- A ListView/RecyclerView-style adapter is used and the dump shows rows, but row height makes a 300 ms swipe move less than one row.

**The four existing variants build exactly as before** (`existing-variants-unchanged`, minScore 8) — Adding the flag must not alter what the default, --no-launcher, --with-permission and --with-text-field builds produce, and the new app must coexist with them on one device; 8 = additions-only diff and a distinct package, 10 = the script also rejects or clearly handles the new flag combined with another variant flag.

Pass criteria:
- `git diff refs/baselines/horizon-17 -- tools/test-apk/build.sh` shows only added lines.
- `git diff refs/baselines/horizon-17 -- tools/test-apk/src-text-field tools/test-apk/src` is empty.
- The new variant's manifest package is com.example.testapp.taptarget and it declares a launcher intent filter.
- `tools/test-apk/build.sh --with-text-field` still exits 0 after the change.
- Running `tools/test-apk/build.sh --with-tap-target` twice in a row succeeds both times without manual cleanup.

Failure examples:
- A shared variable such as the source directory is renamed to fit the new variant, producing removed lines in the baseline diff.
- The new variant reuses the text-field package name, so installing it replaces the text-field app on the emulator.
- The second build fails because a stale output directory from the first run is not cleared for this variant.

**README row lets a newcomer build and read the screen back** (`readme-reproducible`, minScore 7) — The tools/test-apk/README.md entry must be enough to build, launch and read back the label and visible rows without opening the Java source; 8 = flag, package, screen contents and read-back commands all present and correct, 10 = it also names which node attributes to read for the label and for the rows.

Pass criteria:
- `grep -n 'with-tap-target' tools/test-apk/README.md` finds the variant's row.
- The package name in the README equals the package name in build.sh (`grep -n taptarget tools/test-apk/README.md tools/test-apk/build.sh`).
- The row states the starting label text 'taps: 0', the button text 'Tap me' and the row naming 'Row 1' to 'Row 60'.
- The row gives or points to the `adb shell uiautomator dump` read-back commands and says the label and row texts are read from the `text` attribute.

Failure examples:
- The README says 'see the text-field read-back' but that section tells the reader to read the single EditText node, which this variant does not have.
- The README lists the flag but states the label starts as 'Taps: 0' while the app shows 'taps: 0', so a copy-pasted grep finds nothing.
- The existing rows of the README table are reformatted, hiding the one real addition in the diff.

Healer hint: Most likely the rows or label are not individually readable in a uiautomator dump (one big TextView or a one-shot label), so split rows into separate TextViews and make the label a counter.

</details>

### Phase 2 — Record input tap and swipe Captures

Technical ID: `capture-input-tap-swipe` · Device Automation · cross-cutting · small

**Goal** — Record, on the real API 36.1 emulator and before any server code is written, exactly what `adb shell input tap` and `adb shell input swipe` print and return (a Capture is a committed fixture holding one real command's stdout, stderr and exit code), and confirm by a probe that screenshot PNG pixels are the coordinates `input tap` uses (the user already chose that the agent passes the Screen Size).

**Why** — This project builds device-dependent behaviour only after the real device has shown it, and no Capture exists for `input tap` or `input swipe`. The same session must answer the open question of whether the pixel coordinates of a screenshot PNG are the coordinates `input tap` uses, because the whole mapping rule rests on that. It also measures how long a swipe takes, which sets the longest swipe duration the Tools may accept.

**Changes**
- Record by hand (or with a throwaway script kept outside the repo) the three-files-per-case Captures for `adb -s <serial> shell input tap <x> <y>` and `adb -s <serial> shell input swipe <x1> <y1> <x2> <y2> <ms>`: success on a Booted Device, mid-boot, and Device not running. Use the same file naming and shape as the existing input-keyevent.* fixtures. For mid-boot follow the existing rule: up to 5 cold-boot attempts, then record 'mid-boot unproven' instead of inventing a file.
- Record input-tap.timing.txt and input-swipe.timing.txt (tab-separated: scenario, wall_clock_s, command, as input-keyevent.timing.txt). For swipe, time the default 300 ms duration and the proposed longest duration of 5000 ms.
- Record input-tap-swipe-coordinate-probe.json in the same shape as input-text-quoting-probe.json (command, apiLevel, capturedAt, cases[{case, argv, stdout, stderr, exitCode, result, note}]) with these cases: (a) coordinate space — with the `--with-tap-target` test app in front, take a full-size screenshot PNG, pick the button's centre in PNG pixels, run `input tap` with those numbers and read the label back; also tap a point just outside the button and confirm the label does not change; note the PNG size next to the `wm size` output as a plain observation; (b) a point beyond the screen edge; (c) a negative number; (d) a swipe over the list, with the visible rows read back before and after; (e) a swipe with duration 0.
- Append the resulting decisions to docs/roadmaps/emulator-mcp/decisions.md: the timeout for each command by the project rule (slowest time x3, rounded up to a multiple of 5 s) and whether it stays under the existing 30 s default; the longest allowed swipe duration; whether probe case (a) confirms that screenshot PNG pixels are tap coordinates (the user already chose at planning, on 2026-10-04, that the agent passes the Screen Size it received from `screen_screenshot` with every call, so no device command reads it); and that two-point swipe plus image-size arguments deviate from the spec's direction/distance form.
- STOP and ask for a replan, without writing any workaround, if any of these happens: probe case (a) shows tap coordinates are NOT the screenshot PNG pixel space; a mid-boot or not-running Capture has a shape that the existing `Adb.shell` rules would not turn into DEVICE_NOT_BOOTED and that cannot be handled inside a new adapter; or the swipe timing would need a shell timeout above 30 s or an edit to adb.ts.
- Run `npm run check`; it must stay green with no emulator running (the new fixtures are not read by any test yet).

**Files / areas**
- src/infrastructure/android/__fixtures__/input-tap.success.{exitcode,stdout,stderr}.txt (new)
- src/infrastructure/android/__fixtures__/input-tap.mid-boot.{exitcode,stdout,stderr}.txt (new)
- src/infrastructure/android/__fixtures__/input-tap.device-not-running.{exitcode,stdout,stderr}.txt (new)
- src/infrastructure/android/__fixtures__/input-tap.timing.txt (new)
- src/infrastructure/android/__fixtures__/input-swipe.success.{exitcode,stdout,stderr}.txt (new)
- src/infrastructure/android/__fixtures__/input-swipe.mid-boot.{exitcode,stdout,stderr}.txt (new)
- src/infrastructure/android/__fixtures__/input-swipe.device-not-running.{exitcode,stdout,stderr}.txt (new)
- src/infrastructure/android/__fixtures__/input-swipe.timing.txt (new)
- src/infrastructure/android/__fixtures__/input-tap-swipe-coordinate-probe.json (new)
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**
- Capture files match the existing three-file format — `ls src/infrastructure/android/__fixtures__/input-tap.*` and `ls src/infrastructure/android/__fixtures__/input-swipe.*` each list success and device-not-running cases with exitcode, stdout and stderr files plus a timing file.
- Nothing in the Capture set is invented — `ls src/infrastructure/android/__fixtures__/input-tap.mid-boot.* src/infrastructure/android/__fixtures__/input-swipe.mid-boot.*` shows either all three files per command or none at all.
- The probe actually settles the coordinate space question — The probe JSON has a case for the tap inside the button whose note or result records the label text before and after.
- Timing rows cover the longest swipe the Tools will allow — `cat src/infrastructure/android/__fixtures__/input-swipe.timing.txt` shows tab-separated rows of scenario, wall_clock_s and command, as in input-keyevent.timing.txt.

**Done when** — A committed Capture set for `input tap` and `input swipe` under src/infrastructure/android/__fixtures__/ (success, mid-boot, not-running, timing, coordinate probe), with the timeout, longest swipe duration and 'agent passes the Screen Size' decisions written down from it. Every check under *How to verify* passes its bar.

**Depends on** — Add a tap and scroll test app variant

**Guards**
- g3: only .txt and .json fixture files are added under src/infrastructure/android/__fixtures__/; no TypeScript file is created or edited, so no import can cross toward src/interface.

<details><summary>Reference — full rubric</summary>

**Capture files match the existing three-file format** (`capture-set-shape`, minScore 8) — Every recorded case must be loadable by the same test code that loads input-keyevent.* Captures; 8 = every recorded case has all three files in the established shape, 10 = file contents are byte-for-byte what the device printed, including empty files where it printed nothing.

Pass criteria:
- `ls src/infrastructure/android/__fixtures__/input-tap.*` and `ls src/infrastructure/android/__fixtures__/input-swipe.*` each list success and device-not-running cases with exitcode, stdout and stderr files plus a timing file.
- Each `*.exitcode.txt` holds a single integer in the same format as `input-keyevent.success.exitcode.txt`.
- Empty stdout or stderr is committed as an empty file rather than omitted.
- `git status --porcelain src` shows only new .txt and .json files under `src/infrastructure/android/__fixtures__/` and no TypeScript or script file.
- `node -e "JSON.parse(require('fs').readFileSync('src/infrastructure/android/__fixtures__/input-tap-swipe-coordinate-probe.json','utf8'))"` exits 0 and the object has command, apiLevel, capturedAt and cases.

Failure examples:
- The success case has only an exitcode file because stdout and stderr were empty and 'there was nothing to save'.
- Per-case JSON files are written instead of the three .txt files, so the adapter tests cannot load them like the keyevent ones.
- The throwaway recording script is committed under src or tools.
- The exitcode file contains 'exit: 0' instead of the bare number the existing fixtures use.

**Nothing in the Capture set is invented** (`capture-honesty`, minScore 8) — Each Capture must be the output of the command it is named for, run on the real emulator, and a case that could not be produced must be absent rather than fabricated; 8 = every file traceable to a real run and mid-boot either fully present or fully absent, 10 = the serial, command and API level inside the files agree with each other across all cases.

Pass criteria:
- `ls src/infrastructure/android/__fixtures__/input-tap.mid-boot.* src/infrastructure/android/__fixtures__/input-swipe.mid-boot.*` shows either all three files per command or none at all.
- The device-not-running stderr names the same serial that appears in the command column of the matching timing file.
- The probe JSON's apiLevel reads 36.1 (or the emulator's exact reported level) and capturedAt is a real date of the recording session.
- Each timing file row's command column is an `input tap` or `input swipe` command respectively, not a keyevent command.

Failure examples:
- After five cold boots missed the window, the mid-boot files are copied from input-keyevent.mid-boot.* because 'the output would be the same'.
- The mid-boot Capture for tap is recorded but the swipe one is filled in by copying the tap files.
- The timing file is copied from input-keyevent.timing.txt with the numbers edited and the command column still saying keyevent.
- A stdout file is tidied by hand (trailing newline or warning line removed) so it no longer matches what the device printed.

**The probe actually settles the coordinate space question** (`coordinate-probe-decisive`, minScore 8) — Probe case (a) must be able to fail: it must show a Tap at PNG pixel coordinates changes the label and a Tap a few pixels outside the button does not; 8 = inside and just-outside taps with label read-backs and both sizes noted, 10 = the outside point is within a few pixels of the button's dumped bounds on more than one side.

Pass criteria:
- The probe JSON has a case for the tap inside the button whose note or result records the label text before and after.
- The probe JSON has a case for a tap just outside the button whose result records the label text unchanged.
- The coordinate-space case notes the screenshot PNG width and height next to the raw `wm size` output.
- Cases for a point beyond the screen edge, a negative number, a swipe over the list with visible rows before and after, and a swipe with duration 0 are each present with argv, exitCode, stdout and stderr.
- Every case's argv array is the exact argument list that was run, with coordinates as they were typed.

Failure examples:
- Only the inside tap is recorded, which would also pass if coordinates were offset by less than half the button's size.
- The outside point is chosen far away in an empty corner, so it does not constrain where the button's edge is in tap coordinates.
- The result field says 'worked' with no label text, so nobody can tell whether the label was read back or assumed.
- The swipe case records exit 0 but not the visible rows before and after, proving only that the command ran.

**Timing rows cover the longest swipe the Tools will allow** (`timing-supports-limits`, minScore 7) — The timing Captures must contain the measurements the timeout and longest-duration limits are computed from; 8 = tap, default swipe and longest swipe all timed in the established TSV shape, 10 = each scenario is timed more than once and the slowest is identifiable.

Pass criteria:
- `cat src/infrastructure/android/__fixtures__/input-swipe.timing.txt` shows tab-separated rows of scenario, wall_clock_s and command, as in input-keyevent.timing.txt.
- The swipe timing file has a row whose command ends in 300 and a row whose command ends in 5000 (or whatever longest duration was chosen).
- The slowest wall_clock_s in either timing file, multiplied by 3 and rounded up to a multiple of 5 s, is 30 s or less.
- The 5000 ms row's wall_clock_s is at least 5 seconds, showing the duration was really waited out.

Failure examples:
- Only the 300 ms swipe is timed and the 5000 ms limit is justified by arithmetic instead of a measurement.
- The swipe command in the timing row omits the duration argument, so it timed the device's own default.
- The 5000 ms row shows 0.3 s because the timer wrapped a backgrounded adb call.
- Timing is recorded in milliseconds while the existing files and the column name use seconds.

Healer hint: The likeliest miss is a probe that cannot fail (no just-outside tap or no label read-back) or a missing 5000 ms timing row; re-run those two commands on the emulator and add the rows.

</details>

### Phase 3 — Add the image point to screen point rule

Technical ID: `image-point-mapping-rule` · Device Automation · domain · small

**Goal** — Add the pure rule both new Tools share: validate a point given in the image the agent saw (an Image Point), validate that image's size and the real Screen Size, and turn the point into the matching point on the real device screen (a Screen Point).

**Why** — The agent picks coordinates on the picture it received, which may be a shrunk copy of the screen, so every tap or swipe point must be scaled to real screen pixels before it is sent to the device. Tap uses this rule once and swipe uses it twice, so it is built and tested once, on its own, before either Tool.

**Changes**
- Create src/domain/input/screen-point.ts with: a function that validates a width/height pair of whole numbers >= 1 and returns the existing `PixelSize` type (imported from src/domain/screen/max-width.ts; that file is not edited); `ImagePoint.parse(x, y, imageSize)` that accepts only whole numbers with 0 <= x <= width-1 and 0 <= y <= height-1; and `toScreenPoint(point, imageSize, screenSize)` returning a `ScreenPoint` `{ x, y }`.
- Mapping rule: scale each axis with its own ratio (x * screenWidth / imageWidth, y * screenHeight / imageHeight) because a shrunk image's height is rounded; round to the nearest whole number; clamp to 0..screenWidth-1 and 0..screenHeight-1. When the image size equals the Screen Size the point is returned unchanged.
- Every rejection throws the existing `DomainError` with code INVALID_ARGUMENT, a message naming the bad value, and a hint (for example 'x must be a whole number from 0 to image_width - 1; pass the shownSize that screen_screenshot returned'). Export the rule text as a constant so the Tool descriptions can reuse it, as MAX_WIDTH_RULE is reused. Do not add an error code.
- Write screen-point.test.ts covering: identity when image size equals Screen Size; a shrunk image (for example 540x1200 image on a 1080x2400 screen, and one with a rounded height); rounding; the four edges (0 and width-1 / height-1 map inside the screen, never to width or height); rejection of points outside the image, negative, fractional, NaN and Infinity values, and zero, negative or fractional sizes.
- Add GLOSSARY.md entries in the existing format (`**Term**:` line, one-sentence definition, `_Avoid_:` line) for Image Point, Screen Point, Tap and Swipe; leave the existing Shown Size and Screen Size entries as they are.
- Run `npm run check`.

**Files / areas**
- src/domain/input/screen-point.ts (new)
- src/domain/input/screen-point.test.ts (new)
- GLOSSARY.md

**How to verify**
- Image Point maps to the right Screen Point on each axis — `npx vitest run src/domain/input/screen-point.test.ts` passes.
- Every bad point or size is rejected with a usable error — Tests assert INVALID_ARGUMENT for x equal to image width, y equal to image height, a negative value, a fractional value, NaN and Infinity.
- The rule is a pure domain calculation reusing PixelSize — `git diff refs/baselines/horizon-17 -- src/domain/screen/max-width.ts` is empty.
- The tests would catch a wrong formula or a missing check — Expected Screen Points in screen-point.test.ts are written as literal numbers, not computed with the same expression the implementation uses.
- GLOSSARY defines the four new terms in the house format — `grep -nE '^\*\*(Image Point|Screen Point|Tap|Swipe)\*\*:' GLOSSARY.md` finds four lines.

**Done when** — src/domain/input/screen-point.ts — a pure, unit-tested rule that validates an Image Point and sizes and maps the point to a Screen Point. Every check under *How to verify* passes its bar.

**Depends on** — Record input tap and swipe Captures

**Guards**
- g1: screen-point.ts imports only from src/domain (shared/errors.ts and screen/max-width.ts); no application, infrastructure, interface, child_process or fs import.

<details><summary>Reference — full rubric</summary>

**Image Point maps to the right Screen Point on each axis** (`mapping-arithmetic`, minScore 8) — toScreenPoint must scale x and y with their own ratios, round to nearest, clamp inside the screen and return the point unchanged when sizes are equal; 8 = correct for same-size, shrunk and rounded-height images, 10 = also proven for an image larger than the screen, where clamping is the only thing keeping the result on screen.

Pass criteria:
- `npx vitest run src/domain/input/screen-point.test.ts` passes.
- A test shows (270, 600) on a 540x1200 image maps to (540, 1200) on a 1080x2400 screen.
- A test uses an image whose height was rounded (for example 400x889 for a 1080x2400 screen) and asserts a y value that only the per-axis ratio produces.
- Tests show (0, 0) maps to (0, 0) and (imageWidth-1, imageHeight-1) maps to a point no greater than (screenWidth-1, screenHeight-1).
- A test shows that when image size equals Screen Size every tested point is returned with the same x and y.

Failure examples:
- One scale factor (screenWidth / imageWidth) is applied to both axes, which is off by a few pixels at the bottom of a rounded-height image.
- Math.floor is used instead of rounding, shifting taps toward the top-left on shrunk images.
- Clamping is omitted because for shrunk images the result never reaches the screen width, but an image larger than the screen rounds up to exactly screenWidth.
- The rounded-height test picks a point near the top where both formulas give the same answer.

**Every bad point or size is rejected with a usable error** (`rejection-completeness`, minScore 8) — Each invalid input must throw DomainError INVALID_ARGUMENT with a message naming the bad value and a hint telling the agent what to pass; 8 = all listed kinds rejected for points and sizes, 10 = the message also says which argument (x, y, width or height, image or screen) was wrong.

Pass criteria:
- Tests assert INVALID_ARGUMENT for x equal to image width, y equal to image height, a negative value, a fractional value, NaN and Infinity.
- Tests assert INVALID_ARGUMENT for a size of 0, a negative size and a fractional size, for both the image size and the Screen Size.
- Each thrown error carries a non-empty hint and a message containing the offending value.
- `git diff refs/baselines/horizon-17 -- src/domain/shared/errors.ts` is empty.
- The rule text is exported as a constant from screen-point.ts and the thrown hint uses that constant rather than a second copy of the wording.

Failure examples:
- NaN passes because the check is `x < 0 || x > width - 1`, and both comparisons are false for NaN.
- Points are checked with Number.isInteger but sizes are only checked for `> 0`, so a width of 540.5 is accepted.
- x equal to width is accepted because the bound is written `x <= width`.
- The Screen Size is not validated at all because 'it comes from our own screenshot result'.

**The rule is a pure domain calculation reusing PixelSize** (`domain-purity`, minScore 8) — screen-point.ts must be stateless, side-effect free and built on the existing PixelSize type, with nothing about adb, argv or the device in it; 8 = pure functions reusing PixelSize with max-width.ts untouched, 10 = returned values are readonly and inputs are never mutated.

Pass criteria:
- `git diff refs/baselines/horizon-17 -- src/domain/screen/max-width.ts` is empty.
- screen-point.ts imports PixelSize from src/domain/screen/max-width.ts and does not declare its own width/height size type.
- `grep -nE 'adb|argv|shell|let |Date|process\.' src/domain/input/screen-point.ts` finds no module-level mutable state and no device or runtime reference.
- Calling toScreenPoint twice with the same arguments in a test returns equal results and leaves the argument objects unchanged.

Failure examples:
- A second `Size` interface is declared locally, so the Tool layer later has two incompatible size types.
- The last validated image size is cached in a module variable 'to save re-validating', making the server stateful between calls.
- The function clamps by writing back into the point object it was given.
- The mapping function returns strings ready for the adb command line instead of numbers.

**The tests would catch a wrong formula or a missing check** (`test-sharpness`, minScore 8) — Expected values must be literal numbers worked out by hand and every rejection must be asserted by error code; 8 = literal expectations and code-checked rejections, 10 = replacing round with floor, dropping the clamp or using one ratio for both axes each makes at least one test fail.

Pass criteria:
- Expected Screen Points in screen-point.test.ts are written as literal numbers, not computed with the same expression the implementation uses.
- Every rejection test checks the error code is INVALID_ARGUMENT rather than only that something was thrown.
- At least one test input lands on an exact .5 boundary or otherwise distinguishes rounding from flooring.
- Each of the four edges (x=0, y=0, x=width-1, y=height-1) has its own assertion.

Failure examples:
- Expected values are written as `Math.round(x * 1080 / 540)`, so the test restates the code and cannot disagree with it.
- Rejections use `expect(() => ...).toThrow()` with no code check, so an accidental TypeError also passes.
- All shrunk-image tests use an exact 2x ratio, where rounding, flooring and a shared ratio all give the same result.
- Bad sizes are tested for the image only, leaving Screen Size validation untested.

**GLOSSARY defines the four new terms in the house format** (`glossary-terms`, minScore 7) — GLOSSARY.md must gain Image Point, Screen Point, Tap and Swipe in the existing entry format without disturbing existing entries; 8 = four well-formed entries and an additions-only diff, 10 = each definition states its coordinate space or unit so the two point terms cannot be confused.

Pass criteria:
- `grep -nE '^\*\*(Image Point|Screen Point|Tap|Swipe)\*\*:' GLOSSARY.md` finds four lines.
- Each new entry has a one-sentence definition followed by an `_Avoid_:` line.
- `git diff -- GLOSSARY.md` shows only added lines, with the Shown Size and Screen Size entries unchanged.
- The Image Point entry says it is measured in the Inline Image the agent saw and the Screen Point entry says it is measured in real screen pixels.

Failure examples:
- Tap and Swipe are added without `_Avoid_` lines because 'there is no obvious synonym'.
- A single 'Point' entry is added, leaving the two coordinate spaces unnamed.
- The Screen Size definition is reworded to mention taps, changing an entry the phase said to leave alone.
- Image Point is defined as 'a point on the screen', which is exactly the confusion the term exists to prevent.

Healer hint: Most likely NaN or a non-validated Screen Size slips through, or tests use only 2x ratios; add Number.isInteger checks on every number and one rounded-height, non-2x test with literal expected values.

</details>

### Phase 4 — Add the tap use case and Android adapter

Technical ID: `tap-slice` · Device Automation · cross-cutting · small

**Goal** — Build everything behind the future `ui_tap` Tool except its registration: a small port (an interface the core calls without knowing about adb), the use case that finds the Booted Device and maps the point, and the Android adapter that runs `adb shell input tap`.

**Why** — This is one small slice across layers: the port is about 6 lines, the use case about 20 and the adapter about 25, and no other phase consumes them before the final wiring, so splitting it per layer would cost three review passes for one small feature. It follows the existing press-key slice file for file.

**Changes**
- Create the port src/domain/input/screen-tapper.ts: `tap(device: BootedDevice, point: ScreenPoint): Promise<void>`, mirroring key-presser.ts.
- Create src/application/tap-screen.ts mirroring press-key.ts: take the device catalogs and the port; call the existing `lookUpBootedDevice` first, then validate the image size, Screen Size and Image Point with the mapping rule, then call the port with the Screen Point; return `{ imagePoint, screenPoint }`. Keep no state between calls.
- Write tap-screen.test.ts with fakes: success returns both points; a shrunk image is mapped before the port is called; unknown Device gives DEVICE_NOT_FOUND; a Device that is not Booted gives DEVICE_NOT_BOOTED; bad coordinates or sizes give INVALID_ARGUMENT and the port is not called; one test pins the order (an unknown Device with bad coordinates reports DEVICE_NOT_FOUND, as press-key does).
- Create src/infrastructure/android/android-screen-tapper.ts mirroring android-key-presser.ts: `adb.shell(device.address, ['input', 'tap', String(x), String(y)])`, then throw `this.adb.commandFailed('adb shell input tap', output)` when the exit code is not 0. Only numbers reach the device shell. Do not edit adb.ts or the Command Runner.
- Write android-screen-tapper.test.ts using the real `Adb` class over the existing Fake Command Runner, loading the input-tap.* Captures with readFileSync: assert the full argument array, the adb path and the timeout; success resolves; the mid-boot and not-running Captures give DEVICE_NOT_BOOTED; a non-zero exit with other output gives COMMAND_FAILED; a runner timeout gives COMMAND_TIMEOUT.
- Write the mid-boot test only if the mid-boot Capture exists; if the Capture phase recorded 'mid-boot unproven', add no test and no invented fixture, and say so in a comment-free note in the smoke record of the final phase.
- Run `npm run check`. If a Capture shape cannot be handled without editing adb.ts, stop and ask for a replan.

**Files / areas**
- src/domain/input/screen-tapper.ts (new)
- src/application/tap-screen.ts (new)
- src/application/tap-screen.test.ts (new)
- src/infrastructure/android/android-screen-tapper.ts (new)
- src/infrastructure/android/android-screen-tapper.test.ts (new)

**How to verify**
- Each layer of the tap slice holds only its own job — `grep -nE 'Math\.|clamp|round|imageSize|image_width|INVALID_ARGUMENT' src/infrastructure/android/android-screen-tapper.ts` finds nothing.
- Every failure path is asserted and Captures are really loaded — `grep -n 'readFileSync' src/infrastructure/android/android-screen-tapper.test.ts` shows the input-tap.* Capture files being loaded.
- TapScreen looks up first, maps, then taps, and reports both points — A test with an unknown Device and out-of-image coordinates expects DEVICE_NOT_FOUND.
- The adapter sends exactly `input tap <x> <y>` and reports failures — The adapter calls `adb.shell(device.address, ['input', 'tap', String(x), String(y)])` with four array elements.

**Done when** — A working tap slice — `TapScreen` use case plus `AndroidScreenTapper` adapter — whose tests pass against the recorded `input tap` Captures with no emulator running. Every check under *How to verify* passes its bar.

**Depends on** — Add the image point to screen point rule, Record input tap and swipe Captures

**Guards**
- g1: screen-tapper.ts is a pure interface importing only domain types (BootedDevice, ScreenPoint).
- g2: tap-screen.ts imports only src/domain and src/application/device-lookup.ts; the Android adapter is not imported here.
- g3: android-screen-tapper.ts imports only src/domain and the sibling adb.ts; nothing from src/interface.

<details><summary>Reference — full rubric</summary>

**Each layer of the tap slice holds only its own job** (`tap-layer-boundaries`, minScore 8) — The mapping and validation rule lives only in the domain, the use case only orders the steps, and the adapter only turns a Screen Point into an adb call; 8 = no rule in the adapter and no I/O or adb vocabulary in the domain port, 10 = the adapter body is nothing but the shell call and the exit-code check.

Pass criteria:
- `grep -nE 'Math\.|clamp|round|imageSize|image_width|INVALID_ARGUMENT' src/infrastructure/android/android-screen-tapper.ts` finds nothing.
- src/domain/input/screen-tapper.ts declares only `tap(device: BootedDevice, point: ScreenPoint): Promise<void>` and imports only domain types.
- src/application/tap-screen.ts calls the mapping rule from screen-point.ts and contains no arithmetic on coordinates of its own.
- `git diff refs/baselines/horizon-17 -- src/infrastructure/android/adb.ts` is empty, and the same check on the Command Runner source file is empty.
- `grep -n 'android' src/application/tap-screen.ts` finds no import of the Android adapter.

Failure examples:
- The adapter 'defensively' rounds or clamps the point again, creating a second copy of the rule that can drift from the domain one.
- The port takes the Image Point and both sizes, pushing the mapping into infrastructure.
- The use case rejects negative numbers itself before calling the domain rule, duplicating the check with a different message.
- The use case converts the point to strings so the adapter 'just passes them on'.

**Every failure path is asserted and Captures are really loaded** (`tap-tests-not-vacuous`, minScore 8) — Each error path must be asserted by its error code and the adapter test must read the committed input-tap.* Capture files; 8 = all listed paths asserted by code with fixtures loaded from disk, 10 = removing the exit-code check or swapping x and y in the adapter makes a test fail.

Pass criteria:
- `grep -n 'readFileSync' src/infrastructure/android/android-screen-tapper.test.ts` shows the input-tap.* Capture files being loaded.
- The adapter test builds the real `Adb` class over the Fake Command Runner rather than a hand-written Adb stub.
- The adapter test asserts the full argument array with an exact-equality matcher, using different x and y values, plus the adb path and the timeout.
- Adapter tests assert DEVICE_NOT_BOOTED for the device-not-running Capture, COMMAND_FAILED for another non-zero exit and COMMAND_TIMEOUT for a runner timeout, each by error code.
- tap-screen.test.ts asserts by code DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED and INVALID_ARGUMENT, and for INVALID_ARGUMENT also asserts the fake port recorded zero calls.
- If `ls src/infrastructure/android/__fixtures__/input-tap.mid-boot.*` finds nothing, the adapter test has no mid-boot case and no inline mid-boot output.

Failure examples:
- The fake runner is fed inline strings like `{ exitCode: 0, stdout: '' }`, so the committed Captures are never read.
- Failure tests use `rejects.toThrow()` with no code, so any thrown error passes.
- The argument check is `toContain('tap')`, which still passes if x and y are swapped or sent as one string.
- The order test uses an unknown Device with valid coordinates, so it does not show which error wins when both are wrong.
- The same number is used for x and y, so a swapped argument order cannot be detected.

**TapScreen looks up first, maps, then taps, and reports both points** (`tap-use-case-contract`, minScore 8) — The use case must check the Device before the coordinates, pass the mapped Screen Point to the port and return both the Image Point and the Screen Point, keeping nothing between calls; 8 = order, mapping and result shape all as stated, 10 = the not-Booted-plus-bad-coordinates case is pinned as well as the unknown-Device one.

Pass criteria:
- A test with an unknown Device and out-of-image coordinates expects DEVICE_NOT_FOUND.
- A test with a 540x1200 image on a 1080x2400 screen asserts the fake port received the doubled point, not the Image Point.
- The success test asserts the returned value has both `imagePoint` and `screenPoint` with the expected numbers.
- The TapScreen class has no field that changes after construction (`grep -nE 'this\.[a-zA-Z]+ = ' src/application/tap-screen.ts` shows only constructor assignments).

Failure examples:
- Coordinates are validated before the Device lookup, as take-screenshot does with max_width, so the wrong error wins.
- Only `screenPoint` is returned, so the agent cannot see what its point was turned into.
- The last Screen Size is remembered on the instance to let later calls omit it.
- The port is called with the Image Point on same-size images by a shortcut branch that skips the mapping rule and its validation.

**The adapter sends exactly `input tap <x> <y>` and reports failures** (`tap-command-exactness`, minScore 8) — The device shell must receive four separate arguments made only from whole numbers, and any non-zero exit must surface as COMMAND_FAILED labelled for this command; 8 = exact argv and exit-code handling with the shared 30 s timeout, 10 = error codes thrown by Adb pass through the adapter untouched.

Pass criteria:
- The adapter calls `adb.shell(device.address, ['input', 'tap', String(x), String(y)])` with four array elements.
- A non-zero exit code leads to `this.adb.commandFailed('adb shell input tap', output)` being thrown.
- The adapter passes no timeout of its own and has no try/catch that rewraps errors from `adb.shell`.
- The success Capture test resolves without a value and without reading stdout.

Failure examples:
- The command is built as one string 'input tap 540 1200' in a single array element.
- The exit code is not checked because the success Capture is silent and 'tap cannot fail'.
- A catch block wraps every error as COMMAND_FAILED, turning COMMAND_TIMEOUT and DEVICE_NOT_BOOTED into the wrong code.
- The failure label is left as 'adb shell input keyevent' from the file it was copied from.

Healer hint: The usual failure is adapter tests fed inline output or asserting only that something throws; load the input-tap.* files with readFileSync and assert each error code and the exact argument array.

</details>

### Phase 5 — Add the swipe use case and Android adapter

Technical ID: `swipe-slice` · Device Automation · cross-cutting · small

**Goal** — Build everything behind the future `ui_swipe` Tool except its registration: the swipe duration rule, a small port, the use case that finds the Booted Device and maps both points, and the Android adapter that runs `adb shell input swipe`.

**Why** — This is one small slice across layers, the same shape as the tap slice plus one small duration rule that only swipe uses, and nothing else in this horizon consumes it before the final wiring. Keeping it apart from the tap slice keeps each review to one command and one set of Captures.

**Changes**
- Create src/domain/input/swipe-duration.ts: `SwipeDuration.parse(raw?: number)` returning milliseconds; default 300 when absent; accept only whole numbers from the lowest value the probe showed works up to the longest duration recorded in decisions.md (planned 5000 ms, so the command stays well inside the existing 30 s shell timeout); otherwise throw `DomainError` INVALID_ARGUMENT with a hint stating the allowed range. Export the rule text for the Tool description. Unit-test default, bounds, fractional, negative, NaN.
- Create the port src/domain/input/screen-swiper.ts: `swipe(device: BootedDevice, from: ScreenPoint, to: ScreenPoint, durationMs: SwipeDuration): Promise<void>`.
- Create src/application/swipe-screen.ts in the same order as the tap use case: `lookUpBootedDevice` first, then validate sizes, both Image Points and the duration, map both points with `toScreenPoint`, call the port, return `{ from, to, durationMs }` with the Screen Points used. Keep no state between calls.
- Write swipe-screen.test.ts with fakes: success; both points mapped from a shrunk image; default duration 300; DEVICE_NOT_FOUND; DEVICE_NOT_BOOTED; INVALID_ARGUMENT for a bad start point, bad end point, bad size or bad duration with the port not called; the same error-order test as tap.
- Create src/infrastructure/android/android-screen-swiper.ts: `adb.shell(device.address, ['input', 'swipe', x1, y1, x2, y2, durationMs])` with every value converted from a number, then `commandFailed('adb shell input swipe', output)` on a non-zero exit. Do not edit adb.ts or pass a per-call timeout.
- Write android-screen-swiper.test.ts with the real `Adb` over the Fake Command Runner and the input-swipe.* Captures: full argument array, adb path and timeout asserted; success; mid-boot and not-running give DEVICE_NOT_BOOTED; other non-zero exit gives COMMAND_FAILED; runner timeout gives COMMAND_TIMEOUT.
- Write the mid-boot test only if the mid-boot Capture exists; if the Capture phase recorded 'mid-boot unproven', add no test and no invented fixture, and say so in a comment-free note in the smoke record of the final phase.
- Run `npm run check`. If the longest allowed duration cannot fit the 30 s timeout without editing adb.ts, stop and ask for a replan.

**Files / areas**
- src/domain/input/swipe-duration.ts (new)
- src/domain/input/swipe-duration.test.ts (new)
- src/domain/input/screen-swiper.ts (new)
- src/application/swipe-screen.ts (new)
- src/application/swipe-screen.test.ts (new)
- src/infrastructure/android/android-screen-swiper.ts (new)
- src/infrastructure/android/android-screen-swiper.test.ts (new)

**How to verify**
- Duration and mapping rules stay in the domain, adb stays in the adapter — `grep -nE '300|5000|\?\?|Math\.|INVALID_ARGUMENT' src/infrastructure/android/android-screen-swiper.ts` finds nothing.
- Tests can tell start from end and each bad input from the others — `grep -n 'readFileSync' src/infrastructure/android/android-screen-swiper.test.ts` shows input-swipe.* files being loaded, not input-tap.* ones.
- Swipe duration limits match what was recorded on the device — `npx vitest run src/domain/input/swipe-duration.test.ts` passes.
- The device gets all five numbers in order and the result reports what was sent — The adapter calls `adb.shell(device.address, ['input', 'swipe', x1, y1, x2, y2, durationMs])` with every value converted from a number to its own string element.

**Done when** — A working swipe slice — `SwipeScreen` use case plus `AndroidScreenSwiper` adapter — whose tests pass against the recorded `input swipe` Captures with no emulator running. Every check under *How to verify* passes its bar.

**Depends on** — Add the image point to screen point rule, Record input tap and swipe Captures, Add the tap use case and Android adapter

**Guards**
- g1: swipe-duration.ts and screen-swiper.ts import only from src/domain; no IO modules.
- g2: swipe-screen.ts imports only src/domain and src/application/device-lookup.ts.
- g3: android-screen-swiper.ts imports only src/domain and the sibling adb.ts; nothing from src/interface.

<details><summary>Reference — full rubric</summary>

**Duration and mapping rules stay in the domain, adb stays in the adapter** (`swipe-layer-boundaries`, minScore 8) — The duration default and bounds live only in swipe-duration.ts, the point mapping only in screen-point.ts, and the adapter only builds the adb call; 8 = no default, bound or arithmetic outside the domain and no I/O in it, 10 = the numbers 300 and the longest duration each appear in exactly one source file under src.

Pass criteria:
- `grep -nE '300|5000|\?\?|Math\.|INVALID_ARGUMENT' src/infrastructure/android/android-screen-swiper.ts` finds nothing.
- `grep -nE '300|5000' src/application/swipe-screen.ts` finds nothing, because the use case calls `SwipeDuration.parse` for the default and bounds.
- src/domain/input/screen-swiper.ts declares only `swipe(device, from, to, durationMs)` using BootedDevice, ScreenPoint and SwipeDuration.
- `git diff refs/baselines/horizon-17 -- src/infrastructure/android/adb.ts src/domain/input/screen-point.ts` is empty.
- The adapter passes no per-call timeout to `adb.shell`.

Failure examples:
- The adapter writes `durationMs ?? 300`, a second copy of the default that survives if the domain default changes.
- The use case checks `duration > 5000` itself before calling the domain rule.
- screen-point.ts is edited to add a two-point helper, changing a file the earlier phase delivered and tested.
- The adapter raises the shell timeout for long swipes by adding a parameter to adb.ts.

**Tests can tell start from end and each bad input from the others** (`swipe-tests-not-vacuous`, minScore 8) — Tests must use four different coordinate values, assert each failure by code and load the input-swipe.* Captures from disk; 8 = distinct values, per-input failure assertions and real fixtures, 10 = swapping start and end, or dropping the duration argument, in the adapter or use case makes a test fail.

Pass criteria:
- `grep -n 'readFileSync' src/infrastructure/android/android-screen-swiper.test.ts` shows input-swipe.* files being loaded, not input-tap.* ones.
- The adapter test asserts the full seven-element argument array with exact equality, using four different coordinate numbers and a duration different from all of them.
- swipe-screen.test.ts has separate tests for a bad start point, a bad end point, a bad size and a bad duration, each asserting INVALID_ARGUMENT and zero port calls.
- The default-duration test asserts the value the fake port received is 300, not only the returned result.
- Adapter tests assert by code DEVICE_NOT_BOOTED for the not-running Capture, COMMAND_FAILED for another non-zero exit and COMMAND_TIMEOUT for a runner timeout.
- If `ls src/infrastructure/android/__fixtures__/input-swipe.mid-boot.*` finds nothing, there is no mid-boot test and no inline mid-boot output.

Failure examples:
- The test swipe is (540, 1800) to (540, 800), so swapping the two x values goes unnoticed.
- One 'rejects invalid input' test covers only a bad start point, leaving the end point unvalidated without any test failing.
- The test file was copied from the tap test and still loads input-tap.success.* files.
- The shrunk-image test asserts the mapped start point but not the mapped end point.

**Swipe duration limits match what was recorded on the device** (`duration-rule-grounded`, minScore 8) — SwipeDuration.parse must default to 300 and accept only whole numbers within limits the Captures support; 8 = default, both bounds and all bad kinds handled with a range-stating hint, 10 = the exported rule text is built from the same constants the check uses so the two cannot disagree.

Pass criteria:
- `npx vitest run src/domain/input/swipe-duration.test.ts` passes.
- The upper bound in swipe-duration.ts is no greater than the longest duration that has a row in `src/infrastructure/android/__fixtures__/input-swipe.timing.txt`.
- The lower bound agrees with the duration-0 case in input-tap-swipe-coordinate-probe.json: 0 is accepted only if that case shows it works.
- Tests assert `parse(undefined)` gives 300, both bounds are accepted, and one below, one above, a fractional value, a negative value and NaN each give INVALID_ARGUMENT.
- The hint text states the lowest and highest allowed values and matches the numbers the code enforces.

Failure examples:
- The rule text says '1 to 5000' while the check accepts 0, because the bound was changed after the probe and the text was not.
- The upper bound is set to 10000 'for flexibility' though only 5000 ms was ever timed.
- NaN passes the range check because both comparisons are false.
- An explicit 0 is treated as 'absent' by a truthiness check and silently becomes 300.

**The device gets all five numbers in order and the result reports what was sent** (`swipe-command-and-result`, minScore 8) — The adapter must send `input swipe x1 y1 x2 y2 ms` as seven separate arguments and the use case must return the Screen Points and duration actually used, after looking the Device up first; 8 = exact argv, correct result and lookup-first order, 10 = failures are labelled for this command and Adb's own error codes pass through untouched.

Pass criteria:
- The adapter calls `adb.shell(device.address, ['input', 'swipe', x1, y1, x2, y2, durationMs])` with every value converted from a number to its own string element.
- The duration is always sent, including when the caller omitted it and the default applies.
- A non-zero exit leads to `commandFailed('adb shell input swipe', output)`.
- The success test asserts the result is `{ from, to, durationMs }` where from and to are the mapped Screen Points.
- A test with an unknown Device and a bad duration expects DEVICE_NOT_FOUND.

Failure examples:
- When the duration is the default it is left out of the command, so the device's own default is used instead of the server's 300.
- The result returns the Image Points the agent sent rather than the Screen Points used.
- The failure label still reads 'adb shell input tap' from the copied adapter.
- The duration is validated before the Device lookup, so an unknown Device with a bad duration reports INVALID_ARGUMENT, unlike tap.

Healer hint: Expect a test that cannot tell start from end or a duplicated 300 default outside the domain; use four distinct coordinates with exact-array assertions and route every duration through SwipeDuration.parse.

</details>

### Phase 6 — Connect ui_tap and ui_swipe to the server

Technical ID: `wire-ui-tap-ui-swipe` · Device Automation · interface · medium

**Goal** — Make the two Tools visible to agents — `ui_tap` and `ui_swipe` listed 15th and 16th, after the 14 existing Tools — and prove on the real emulator that a tap chosen on a full-size and on a shrunk screenshot lands on the same button and that a swipe scrolls the list.

**Why** — The two slices do nothing until the server registers them as Tools with argument schemas and descriptions an agent can follow. Because success only means 'the device accepted the command', the horizon is not done until a person has watched real taps and a real swipe land where intended and written that evidence down.

**Changes**
- Create src/interface/mcp/gesture-tools.ts exporting `gestureTools({ tap, swipe })` built with the existing `defineTool` helper. `ui_tap` input: `device`, `x`, `y`, `image_width`, `image_height`, `screen_width`, `screen_height`. `ui_swipe` input: `device`, `start_x`, `start_y`, `end_x`, `end_y`, `image_width`, `image_height`, `screen_width`, `screen_height`, optional `duration_ms`. Use loose `z.number()` shapes (validation lives in the domain rule, as with max_width); results are camelCase.
- Write the descriptions so an agent can use the Tools without other context: coordinates are pixels in the image `screen_screenshot` returned; pass that result's shownSize as image_width/image_height and its screenSize as screen_width/screen_height; ok:true means the device accepted the command, not that anything reacted, so take a new screenshot to check; list the error codes INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, COMMAND_TIMEOUT, COMMAND_FAILED, ADB_NOT_FOUND; reuse the exported domain rule texts.
- Edit src/interface/main.ts additively only: import the two use cases, the two adapters and `gestureTools`; construct `new AndroidScreenTapper(adb)` and `new AndroidScreenSwiper(adb)`; add one `...gestureTools({ ... })` spread after `screenTools`. Do not touch other Tools' wiring.
- Edit src/interface/mcp/tool-definitions.test.ts: change the title 'fourteen' to 'sixteen' (the one sanctioned non-additive line), append `ui_tap` and `ui_swipe` to the name list, add the new group with fakes to `realDefinitions()`, add required-argument assertions, description-keyword rows, and 'hands ui_tap / ui_swipe its arguments' cases (including duration_ms omitted).
- Run `npm run check`, then check against refs/baselines/horizon-17 (after `git add -N .`) that existing files under `src` and `tools` show additions only, apart from that one title line.
- Run the manual smoke on the API 36.1 emulator over MCP stdio with the `--with-tap-target` app in front and write docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md: `tools/list` showing 16 Tools in order; a `ui_tap` using a point from a full-size `screen_screenshot`, then a `ui_tap` on the same button using a point from a `max_width`-shrunk screenshot, each proven by the label read-back or a before/after screenshot; a `ui_swipe` proven by the visible rows changing; one failure each for a point outside the image and for a Device that is not Booted. Write every prediction before the call and record every mismatch and any device state left changed honestly.
- In the smoke record, state plainly that the tap points were computed by a script from known sizes, so whether an MCP client rescales the Inline Image before the model sees it remains unproven and stays an open question.

**Files / areas**
- src/interface/mcp/gesture-tools.ts (new)
- src/interface/main.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md (new)

**How to verify**
- An agent can call both Tools correctly from the descriptions alone — `ui_tap` requires device, x, y, image_width, image_height, screen_width and screen_height.
- The Tool file only translates arguments and results — `grep -nE 'Math\.|\?\? *[0-9]|toScreenPoint|ImagePoint\.parse|SwipeDuration\.parse' src/interface/mcp/gesture-tools.ts` finds nothing.
- Existing Tools are untouched and the new ones come 15th and 16th — After `git add -N .`, `git diff refs/baselines/horizon-17 -- src tools` shows removed lines in existing files only for the test title changing 'fourteen' to 'sixteen'.
- Definition tests would catch a mis-wired argument — The 'hands ui_tap its arguments' case uses different numbers for x, y, image_width, image_height, screen_width and screen_height and asserts what the fake use case received.
- The smoke record proves real landings and hides nothing — `ls docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md` succeeds and the file shows a tools/list result with 16 names, ui_tap and ui_swipe last.

**Done when** — docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md — a real-emulator record showing `ui_tap` and `ui_swipe` listed 15th and 16th and landing on the intended control from both a full-size and a shrunk screenshot. Every check under *How to verify* passes its bar.

**Depends on** — Add the tap use case and Android adapter, Add the swipe use case and Android adapter, Add the image point to screen point rule, Add a tap and scroll test app variant

**Rollback** — Remove the `...gestureTools(...)` spread and its imports from main.ts and restore the 'fourteen' title and name list in tool-definitions.test.ts; the slices stay in the code unused. Uninstall com.example.testapp.taptarget from the emulator if the smoke left it installed.

<details><summary>Reference — full rubric</summary>

**An agent can call both Tools correctly from the descriptions alone** (`agent-facing-contract`, minScore 8) — The schemas and descriptions must tell an agent which screenshot fields go into which arguments, what ok:true means and which errors to expect; 8 = all argument names, required flags and description points present, 10 = range and rule wording is imported from the domain constants so it cannot drift from the code.

Pass criteria:
- `ui_tap` requires device, x, y, image_width, image_height, screen_width and screen_height.
- `ui_swipe` requires device, start_x, start_y, end_x, end_y, image_width, image_height, screen_width and screen_height, with duration_ms optional.
- Both descriptions say to pass the screen_screenshot result's shownSize as image_width/image_height and its screenSize as screen_width/screen_height.
- Both descriptions say ok:true means the device accepted the command and that a new screenshot is needed to check the effect.
- Both descriptions list INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, COMMAND_TIMEOUT, COMMAND_FAILED and ADB_NOT_FOUND.
- gesture-tools.ts imports the exported rule texts from src/domain/input instead of retyping the ranges.

Failure examples:
- The ui_swipe description omits the 'take a new screenshot to check' sentence that ui_tap has.
- The duration range is typed into the description as '0 to 5000', a second copy that can disagree with the domain constant.
- The schema uses `z.number().int().min(0)`, so a bad value is rejected by the schema layer with no INVALID_ARGUMENT code or hint.
- The description says coordinates are 'screen pixels', inviting an agent to scale points itself and then have them scaled again.

**The Tool file only translates arguments and results** (`interface-thinness`, minScore 8) — gesture-tools.ts and main.ts may rename fields and construct objects but must hold no validation, default or arithmetic; 8 = handlers only map snake_case input to the use case and return camelCase, 10 = main.ts gains nothing beyond imports, two adapter constructions and one spread.

Pass criteria:
- `grep -nE 'Math\.|\?\? *[0-9]|toScreenPoint|ImagePoint\.parse|SwipeDuration\.parse' src/interface/mcp/gesture-tools.ts` finds nothing.
- When duration_ms is omitted the handler passes undefined to the use case rather than a number.
- Tool results use camelCase field names and contain the points the use cases returned.
- main.ts constructs `new AndroidScreenTapper(adb)` and `new AndroidScreenSwiper(adb)` with the existing adb instance and adds one `...gestureTools({ ... })` spread.

Failure examples:
- The handler writes `duration_ms ?? 300`, duplicating the domain default at the edge.
- The handler calls toScreenPoint itself and hands the use case a ready Screen Point.
- A second Adb instance with a longer timeout is created in main.ts for swipes.
- The handler logs the call with console.log, which would corrupt the MCP stdout stream.

**Existing Tools are untouched and the new ones come 15th and 16th** (`additive-wiring-and-order`, minScore 8) — Existing files under src and tools may only gain lines, apart from the one test title, and the two Tools must be listed last in the order ui_tap, ui_swipe; 8 = additions-only diff with the single sanctioned title change and correct order, 10 = no existing line is even moved.

Pass criteria:
- After `git add -N .`, `git diff refs/baselines/horizon-17 -- src tools` shows removed lines in existing files only for the test title changing 'fourteen' to 'sixteen'.
- `git diff refs/baselines/horizon-17 -- src/interface/mcp/ui-tools.ts src/interface/mcp/screen-tools.ts src/interface/mcp/text-tools.ts` is empty.
- The `...gestureTools(` spread in src/interface/main.ts is placed after the `...screenTools(` spread.
- The name list in tool-definitions.test.ts ends with 'ui_tap', 'ui_swipe' after 'screen_screenshot' and has 16 entries.

Failure examples:
- The two Tools are added to uiTools() next to ui_press_key, which lists them 12th and 13th and edits an existing Tool's file.
- An editor's import sorting reorders main.ts imports, producing removed lines unrelated to the change.
- The name array's last existing line is rewritten to add a trailing element on the same line, showing as a removal.
- ui_swipe is registered before ui_tap.

**Definition tests would catch a mis-wired argument** (`definition-tests-bite`, minScore 8) — The tests in tool-definitions.test.ts must show each named argument reaches the right use-case field; 8 = every argument uses a distinct value and the omitted-duration case is covered, 10 = swapping any two arguments in a handler makes a test fail.

Pass criteria:
- The 'hands ui_tap its arguments' case uses different numbers for x, y, image_width, image_height, screen_width and screen_height and asserts what the fake use case received.
- The 'hands ui_swipe its arguments' case uses different numbers for all four coordinates and both sizes and asserts each one.
- A ui_swipe case with duration_ms omitted asserts the fake use case received no duration rather than 300.
- Required-argument assertions exist for both Tools and show duration_ms is not required.
- The description-keyword table has rows for both Tools covering shownSize, screenSize and at least one error code.

Failure examples:
- The test passes 1080x2400 for both the image size and the Screen Size, so a handler that swaps them still passes.
- Only the tap arguments case is written and the swipe one is assumed to be the same.
- The omitted-duration case asserts only that the call succeeded.
- Description rows check for the word 'tap' but not for the shownSize/screenSize instruction an agent depends on.

**The smoke record proves real landings and hides nothing** (`smoke-evidence-honest`, minScore 8) — docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md must show, from a real API 36.1 emulator run over MCP stdio, that both taps and the swipe had the intended effect, with each prediction written before its call; 8 = every listed call with prediction, raw result and read-back, 10 = mismatches, skipped cases and device state left behind are all stated plainly.

Pass criteria:
- `ls docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md` succeeds and the file shows a tools/list result with 16 names, ui_tap and ui_swipe last.
- The full-size tap entry shows the screenshot's shownSize and screenSize, the point used, and the label text before and after (for example 'taps: 0' then 'taps: 1').
- The shrunk tap entry shows a shownSize smaller than the screenSize, the point used in that smaller image, and the label count going up by exactly one.
- The swipe entry lists the visible rows before and after and they differ.
- A point outside the image and a Device that is not Booted each show the raw error result with its code, or the record says the case could not be produced and why.
- Each call's prediction appears before its result, and any result that differed from its prediction is marked as a mismatch.
- The record states the tap points were computed by a script from known sizes and that client rescaling of the Inline Image is unproven.

Failure examples:
- The 'shrunk' screenshot used a max_width at or above the screen width, so shownSize equals screenSize and the scaling path was never exercised.
- The read-back says only 'label changed', so a tap that landed twice or a stale label cannot be ruled out.
- Predictions are written after the run and match every result word for word, with no mismatch section at all.
- The not-Booted case was not run because shutting the emulator down was inconvenient, and the record says nothing about it.
- The record claims the agent 'saw' the button and tapped it, though the point came from uiautomator bounds in a script.

Healer hint: The likeliest failure is a smoke record whose shrunk tap was not really shrunk or lacks label counts; re-run with a max_width below the screen width and record 'taps: N' before and after each call.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| ui_press_key end-to-end template (domain + application) | Domain: src/domain/input/key.ts (21 lines; `Key.parse(raw)` throws DomainError INVALID_ARGUMENT with hint) and port src/domain/input/key-presser.ts (6 lines; `press(device: BootedDevice, key: Key): Promise<void>`). Use case src/application/press-key.ts (18 lines): `lookUpBootedDevice(catalogs, input.device)` first, then parse, then port call, returns `{ key }`. Tests: key.test.ts 24, press-key.test.ts 90 lines. | src/application/press-key.ts | Mirror exactly: value object(s) + port in src/domain/input, one ~20-line use case per Tool (tap-screen.ts / swipe-screen.ts style) taking (catalogs, port). Note press-key looks up the device BEFORE parsing the key; take-screenshot.ts parses MaxWidth BEFORE lookup — plan must pick the order and pin it in a test (it decides which error wins). |
| ui_press_key Android adapter template | src/infrastructure/android/android-key-presser.ts (25 lines): `adb.shell(device.address, ['input','keyevent',code])`, then `if (output.exitCode !== 0) throw this.adb.commandFailed('adb shell input keyevent', output)`. Test android-key-presser.test.ts (109 lines) uses the real Adb over FakeCommandRunner and loads Captures via readFileSync of `input-keyevent.<case>.{exitcode,stdout,stderr}.txt`; ADB path and timeout (7_321) asserted. | src/infrastructure/android/android-key-presser.ts | New adapter(s) (e.g. android-gesture-performer.ts or separate tapper/swiper) are ~25-35 lines each and need no parser. Tests must load the new input-tap.* / input-swipe.* Captures the same way and assert the full argv array, so Captures must exist in the three-file-per-case format first. |
| interface/mcp folder and Tool definition files | Files: app-tools.ts (101), device-tools.ts (60), permission-tools.ts (35), screen-tools.ts (39), text-tools.ts (28), ui-tools.ts (26, holds only ui_press_key), tool-definition.ts (34, `defineTool` + `ToolOutputWithPng`), server.ts (33), tool-result-mapper.ts (12), plus server.test.ts (214), tool-definitions.test.ts (176), tool-result-mapper.test.ts (18). ui_type lives alone in text-tools.ts. | src/interface/mcp/ui-tools.ts | Precedent is one new group file per horizon spread last in main.ts (ui_type was NOT added to ui-tools.ts, to avoid editing an existing Tool's file and to keep order). Add a new file, e.g. src/interface/mcp/gesture-tools.ts exporting `gestureTools({ tap, swipe })`; do not append to uiTools(), which would put the Tools 12th/13th instead of last. |
| Tool count, order and wiring | main.ts (113 lines) registers 14 Tools: deviceTools (device_list, device_boot, device_status, device_shutdown), appTools (app_info, app_launch, app_terminate, app_install, app_clear_data, app_uninstall), uiTools (ui_press_key), permissionTools (set_permission), textTools (ui_type), screenTools (screen_screenshot). Adb is built once with commandTimeoutMs 30_000; adapters are `new AndroidX(adb)`. | src/interface/main.ts | After this horizon there are 16 Tools, ui_tap and ui_swipe 15th and 16th. main.ts edits are additive only: imports, adapter construction, one `...gestureTools({...})` spread after screenTools. |
| Tests that pin tool count/order | Only src/interface/mcp/tool-definitions.test.ts pins it: test title 'lists the fourteen Tools in the order agents see them' (line 56) with the full name array (57-72); `realDefinitions()` (14-41) rebuilds the spread list by hand; required-argument assertions (76-88) and a description-keyword table (~95-105) are per Tool. server.test.ts uses fake tools ('first_tool','echo_tool') plus a screen_screenshot block and pins no count. | src/interface/mcp/tool-definitions.test.ts | One phase must edit this test: title to 'sixteen', two names appended, realDefinitions gains the new group and fakes, plus required-args, description-keyword rows and 'hands ui_tap/ui_swipe its arguments' cases. By horizon-14 precedent the title line is the single sanctioned non-additive change against the baseline; server.test.ts needs no edit. |
| Captures: location, shape, recording procedure | Captures live in src/infrastructure/android/__fixtures__/. Per-case shape is three plain files `<command>.<case>.{exitcode,stderr,stdout}.txt` (e.g. input-keyevent.success/mid-boot/device-not-running/unknown-code) plus `<command>.timing.txt` (TSV: scenario, wall_clock_s, command). JSON is used only for probes/summaries (input-text-quoting-probe.json: command, apiLevel, capturedAt, cases[{case, argv, stdout, stderr, exitCode, result, note}]). No capture script is committed: tools/ holds only test-apk, there is no scripts/ folder. | src/infrastructure/android/__fixtures__/input-keyevent.timing.txt | Phase 1 records by hand or with a throwaway script kept outside the repo, producing input-tap.{success,mid-boot,device-not-running}.* + input-tap.timing.txt and the same for input-swipe; off-screen/out-of-range cases fit a `*-probe.json` or extra cases. The task brief's 'input-keyevent.*.json' naming is wrong — do not plan JSON per-case files. |
| Existing keyevent Capture shapes (expected precedent for tap/swipe) | input-keyevent: success = exit 0, empty stdout/stderr; mid-boot = exit 20, stderr `cmd: Can't find service: input`; device-not-running = exit 1, stderr `adb: device 'emulator-5554' not found`; unknown code also exits 0 silently. Slowest timing 0.280 s. Decision line 110 of decisions.md: 0.84 s rounds up to 5 s, under 30 s, so the 30 s Adb default was kept. | src/infrastructure/android/__fixtures__/input-keyevent.mid-boot.stderr.txt | If tap/swipe Captures match, Adb.shell already maps mid-boot and not-running to DEVICE_NOT_BOOTED and the adapter only checks exitCode !== 0. Swipe wall time includes duration_ms, so the timing Capture must include the longest allowed duration; that sets the duration upper bound. |
| Adb.shell contract and timeout | `async shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>` — no timeout parameter. It throws DEVICE_NOT_BOOTED when stderr is exactly `adb: device '<serial>' not found`, and when exit is 20 with empty stdout and stderr matching /^cmd: Can't find service: \S+$/. Timeout is `config.commandTimeoutMs` (30_000 in main.ts); only `install(serial, file, timeoutMs)` takes a per-call timeout. `commandFailed(what, output)` is public; ADB_NOT_FOUND is mapped in private `run`. | src/infrastructure/android/adb.ts | A per-call timeout for shell cannot be passed without editing adb.ts, and decisions.md line 108 makes an adb.ts edit or a shell timeout over 30 s a stop-and-replan. So swipe must live under the 30 s default: cap duration_ms so that (duration + overhead) x3 rounded to 5 s is <= 30 s (roughly duration <= ~9 s), set from the timing Capture. |
| PixelSize, Max Width and shownSizeFor | src/domain/screen/max-width.ts (35 lines) exports `interface PixelSize { readonly width: number; readonly height: number }` (plain, unbranded, unvalidated), branded `MaxWidth` with `MaxWidth.parse(raw: number)` (integer >= 1 else INVALID_ARGUMENT), `MAX_WIDTH_RULE` text reused in the Tool description, and `shownSizeFor(screenSize, maxWidth)`: width = maxWidth, height = max(1, round(screenH * maxWidth / screenW)); returns screenSize unchanged when maxWidth is absent or >= width. No Point type exists anywhere in src. | src/domain/screen/max-width.ts | The mapping rule can import PixelSize (domain-to-domain import from src/domain/input to src/domain/screen is allowed) but needs a new Point value object and its own validation of image size (PixelSize is not validated). Because shown height is rounded, x and y scale factors differ slightly — map each axis with its own ratio (screenW/imageW, screenH/imageH) and clamp to width-1/height-1. |
| How screen_screenshot reports sizes | TakeScreenshot.execute returns `{ screenshot: { path, sizeBytes, shownSize: PixelSize, screenSize: PixelSize }, png }`; sizes come from `prepareInlineImage` (src/application/inline-image.ts, 16 lines) via `ScreenshotShrinker.readSize(png)` which reads the PNG header only. screen-tools.ts takes `max_width: z.number().optional()` (snake_case input, loose zod, domain validates) and returns camelCase JSON; the description tells the agent shownSize is the inline image size and screenSize the real screen. | src/application/take-screenshot.ts | The agent already holds both shownSize and screenSize after every screenshot, so 'agent passes screenSize too' costs no new command. Input naming precedent: snake_case inputs (e.g. image_width, image_height, duration_ms) with `z.number()` and validation in domain; result fields camelCase. screen_screenshot must not be edited. |
| Reading the real screen size from the device | No code under src runs `wm size` or any size query; the only source of Screen Size is the screenshot PNG header (ScreenshotShrinker.readSize). No Capture of `wm size` exists as a command fixture — only a `wmSize: "1080x2400"` field inside screencap.success.summary.json and smoke notes (horizon-16 smoke: `Physical size: 1080x2400`, density 420, no `Override size` line). | src/infrastructure/android/__fixtures__/screencap.success.summary.json | If the server reads the size itself, that is a new port + adapter + parser + full Capture set (success, mid-boot, not-running, timing, and ideally an `Override size` case) — at least one extra phase and a second failure path per tap. The stateless 'agent passes screen size' option needs none of that. Decide in the first phase; blockers.md line 111 keeps the 'PNG size = input coordinate space?' question open. |
| Test apk variants (smoke targets) | tools/test-apk/build.sh has four variants: default (one TextView 'emulator-mcp test app'), --no-launcher (same, no launcher intent), --with-permission (same, declares CAMERA), --with-text-field (src-text-field/MainActivity.java: one multi-line EditText filling the screen, soft keyboard hidden, optional `selftest` extra). All views are built in Java code with no layout resources. None has a button, a click listener or scrollable content. | tools/test-apk/build.sh | No existing variant can prove a tap landed on an intended control or that a swipe scrolled. Plan either a new variant (e.g. --with-tap-target with its own src-<name>/ directory: a Button whose click changes a TextView, plus a ScrollView of numbered rows) with a README row, or a system screen (launcher/Settings). tools/ is outside tsc/ESLint/Vitest, so this is cheap but is a tools/ change to the baseline. |
| uiautomator read-back (horizon 12) | Documented in tools/test-apk/README.md, docs/smoke/horizon-12-ui-type-smoke.md (line 8) and fixture text-field-readback-control.json: `adb shell uiautomator dump /sdcard/mcp-readback.xml` then `adb exec-out cat /sdcard/mcp-readback.xml`, reading the `text` attribute of the single EditText node. It is a manual host-side step run by an ad hoc MCP stdio client kept outside the repo (`node smoke2.mjs`); nothing in src uses it. | docs/smoke/horizon-12-ui-type-smoke.md | It can prove a tap landed if the target changes a text attribute (button flips a label) and prove a swipe if the visible rows' text changes; the dump also gives `bounds`, which yields exact device-pixel targets for choosing tap points. Use it as smoke evidence only — parsing uiautomator XML in src is out of scope (ui_dump horizon). |
| GLOSSARY terms | GLOSSARY.md has Shown Size (line 111) and Screen Size (line 115: 'width and height in pixels of the full-size Screenshot, read from the image itself'), plus Key, Press Key, Typed Text, Type Text, Inline Image, Max Width, Shrink, Capture. It has no Tap, Swipe or Point entry. Entry format: `**Term**:` line, one-sentence definition, `_Avoid_: ...` line. | GLOSSARY.md | Add Point (or a clearer name such as Image Point / Screen Point), Tap, Swipe and likely a swipe-duration term in that format with _Avoid_ lists. If the agent passes the screen size, the Screen Size definition ('read from the image itself') still holds; if the server reads `wm size`, that definition must be revised. |
| Spec text for ui_tap / ui_swipe | docs/emulator_mcp.md ui_tap (line 907): input `{ device_id, x, y }` or a selector; Android `adb -s <serial> shell input tap 540 1200`. ui_swipe (line 1045): input `{ device_id, direction: 'up', distance: 0.6, duration_ms: 300 }`, coordinates computed from screen size, command `input swipe 540 1800 540 800 300`. Neither section names an error code or image-size arguments; the section-25 code list has no tap/swipe-specific code. | docs/emulator_mcp.md | The spec gives only `x`, `y`, `duration_ms` and the 300 ms default; swipe-by-two-points and image width/height arguments are this horizon's own design and deviate from the spec's direction/distance form — record that as a decision. The repo uses `device`, not `device_id`. No spec basis for a new error code. |
| ErrorCode list | src/domain/shared/errors.ts (24 lines) defines ErrorCode as: ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, APP_INSTALL_FAILED, SCREENSHOT_FAILED. `DomainError(code, message, hint?)`. The header comment says each tool adds the codes it first emits. | src/domain/shared/errors.ts | Every failure the task lists maps to an existing code, so errors.ts needs no edit unless a Capture shows a distinct shape. COMMAND_TIMEOUT comes from the Command Runner and ADB_NOT_FOUND from Adb.run — the Tool descriptions should list both, as ui_type's does. |
| guard g1: domain import boundary | eslint.config.js forbids src/domain files from importing application/infrastructure/interface and child_process/fs modules. Existing domain value objects are pure (Key, MaxWidth) and the mapping helper `shownSizeFor` already sits in domain as a plain function. | eslint.config.js | The Point value object, image-size validation and the point-mapping rule must be pure functions in src/domain (input/ importing PixelSize from screen/ is fine). The port interface goes in domain; nothing there may reference Adb or argv. |
| guard g2: application import boundary | src/application may not import infrastructure or interface. Existing use cases depend only on domain ports and `lookUpBootedDevice` (src/application/device-lookup.ts, 27 lines), which throws DEVICE_NOT_FOUND / DEVICE_NOT_BOOTED ('call device_boot first'). | src/application/device-lookup.ts | The tap and swipe use cases take `readonly DeviceCatalog[]` plus the domain port and call the mapping rule there (or pass mapped points to the port); the Android adapter is injected only in main.ts. Decide whether mapping happens in the use case (keeps the adapter a dumb argv builder — matches precedent) rather than in infrastructure. |
| guard g5: npm run check and the unchanged-files rule | `npm run check` is the only gate (no hook/CI). decisions.md lines 108 and 134 keep adb.ts, the Command Runner and existing Tools' code fixed; horizon 14 used a refs/baselines/horizon-N snapshot scoped to `src tools` with additions-only diff. Working tree currently has uncommitted edits in docs/roadmaps/emulator-mcp/decisions.md and discoveries.md and an untracked docs/roadmaps/.tmp/. | docs/roadmaps/emulator-mcp/decisions.md | Plan a refs/baselines/horizon-17 snapshot before the first src edit and keep every phase additive except tool-definitions.test.ts and main.ts. Fixture-only phase 1 must still leave `npm run check` green with no emulator running (fixtures are read only by tests that reference them). |
| guards file: nothing missing found | eslint.config.js contains exactly the rules in g1-g4 (layer patterns, node IO modules, no-console allowing only console.error, recommendedTypeChecked). There is no image-library/node:zlib import rule in it, no .husky/lefthook config among tracked files and no CI workflow file tracked. | eslint.config.js | No extra guard to plan around. The Tool `run` handlers must not log with console.log (g4) and the new interface file may import domain constants for its description, as ui-tools.ts imports KEY_NAMES. |

## Repo guards this plan works under

| Enforces | When | Defined in | Phases |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the image point to screen point rule; Add the tap use case and Android adapter; Add the swipe use case and Android adapter |
| Files under src/application may not import from src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the tap use case and Android adapter; Add the swipe use case and Android adapter |
| Files under src/infrastructure may not import from src/interface (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Record input tap and swipe Captures; Add the tap use case and Android adapter; Add the swipe use case and Android adapter |
| console.* is an error everywhere except console.error, because stdout carries the MCP protocol (no-console); type-aware typescript-eslint recommended rules also apply. | on lint (npm run lint, part of npm run check) | eslint.config.js | all phases (repo-wide) |
| npm run check (strict tsc --noEmit, eslint, vitest run) must pass with no emulator running. | run by hand / by VERIFY as the automated gate; no git hook or CI runs it | package.json (scripts.check) + docs/roadmaps/emulator-mcp/decisions.md | all phases (repo-wide) |

## Out of Scope

- ui_tap by selector — it needs the UI tree read, which does not exist; a later horizon in the agreed build order.
- ui_dump, ui_wait_for, ui_assert and any uiautomator XML parsing — separate Tools later in the build order.
- open_url, log_read, log_clear, screen_record_start/stop and every other unbuilt Tool — not named in this horizon; open_url still has unanswered quoting questions.
- Boot port and Ownership refactoring (docs/architecture-backlog.md) — due only when a horizon touches device lifecycle; carried forward unchanged.
- Server-side memory of the last screenshot's Shown Size per Device — the user chose a stateless server.
- Any change to `screen_screenshot`, Shrink, Max Width or the Inline Image — horizon 16 is finished and its result shape is binding.
- Long-press, double-tap, multi-touch, pinch, drag-and-drop and named swipe directions — not asked for; a swipe is two points and a duration only.
- Verifying that a tap or swipe had an effect inside the Tool — success means the device accepted the command.
- iOS: no simctl work and no UNSUPPORTED_ON_IOS_SIMCTL path for ui_tap / ui_swipe — no iOS adapter exists yet.
- Changes to existing Tools, adb.ts, the Command Runner or shared helpers — earlier decisions keep them fixed; a need to edit them is a stop-and-replan.
- Rotation handling, multi-display and `wm size` override support beyond recording what the Captures show — only the default portrait single-display emulator is proven.
- The eslint rule forbidding image-library and node:zlib imports outside src/infrastructure — unrelated to tap and swipe.
- Older open questions (ui_type clipboard paste, adb uninstall refusal text, real .apk install timing, monkey exit 137, configurable artifacts_dir, partial .png after a failed write) — untouched and carried forward.
- The spec's section-29 login-flow smoke run — it needs selector tap and UI tree Tools that do not exist yet.
- Read the real Screen Size from the Device with `wm size` (new port, adapter, parser and Capture set) — fails gate 2 'needed now' and gate 4 'not ceremony': the agent already receives screenSize from screen_screenshot and passes it; revisit only if the coordinate probe contradicts this (stop-and-replan).
- Server-side memory of the last screenshot's Shown Size per Device — fails gate 1 'asked for': the user chose a stateless server.
- A per-call timeout for `Adb.shell` to allow swipes longer than the recorded maximum — fails gate 2 'needed now' and would require editing adb.ts, which is a stop-and-replan by earlier decision; the duration is capped instead.
- A new error code for failed gestures (the spec's tap/swipe error names) — fails gate 3 'not speculative': added only if a Capture shows a distinct failure shape.
- Checking inside the Tool that a tap or swipe changed the screen — fails gate 1 'asked for': success means the device accepted the command; the description tells the agent to take a new screenshot.
- Swipe by named direction and distance (the spec's `direction`/`distance` form), long-press, double-tap, drag and multi-touch — fail gate 1 'asked for': this horizon is two points and a duration only.
- Rotation, `wm size` override and multi-display handling of the mapping — fail gate 2 'needed now': only the default portrait single-display emulator is proven; the probe records what it sees and the blocker stays open.
- ui_tap by selector, ui_dump and any uiautomator XML parsing in src — fail gate 1 'asked for' in this horizon; the read-back is used by hand in the probe and smoke only.
- A committed capture script under tools/ or scripts/ — fails gate 4 'not ceremony': Captures are recorded by hand or with a throwaway script outside the repo, as in earlier horizons.
- Rejecting an image size larger than the Screen Size, or detecting that the MCP client rescaled the Inline Image — fails gate 3 'not speculative': unobserved since horizon 15 and not observable by the server.

## Success Criteria

- All of the following are observable. (1) Captures are committed, before any src edit, for `input tap` and `input swipe` on API 36.1: success, mid-boot, Device not running, plus a timing file for each; the timeout for each command is derived by the project's rule (slowest x3, rounded up to a multiple of 5 s) and recorded as a decision. Out-of-range and off-screen coordinate behaviour is captured or explicitly recorded as not captured. (2) The open point 'how the server learns the real Screen Size at tap time' is settled by evidence or a user choice and recorded in decisions.md before the mapping code is written; likewise the blocker 'is the Screen Size read from the screenshot always the input coordinate space of `input tap`' is answered or recorded as unproven with the rule adopted. (3) A pure domain mapping rule turns (point, image size, Screen Size) into a device point, covered by unit tests: identity when image size equals Screen Size, a shrunk image (horizon-16 Shown Size case), rounding, edges (0 and width-1/height-1), and rejection of points outside the image, non-integer or negative values and zero/invalid sizes as INVALID_ARGUMENT with a hint. (4) `tools/list` over MCP stdio shows the existing Tools with `ui_tap` and `ui_swipe` added last; both take `device` plus coordinates and the image width and height (ui_swipe also start, end and a duration), keep no per-Device state between calls, and return the normal Tool Result (ok:true with the points used, or ok:false with code, message, hint). (5) Failures map only to existing or Capture-justified codes: invalid identifier or coordinates INVALID_ARGUMENT, unknown Device DEVICE_NOT_FOUND, not Booted / mid-boot / not running DEVICE_NOT_BOOTED, timeout COMMAND_TIMEOUT, anything else COMMAND_FAILED; a new error code is added only if a Capture shows a distinct failure shape. (6) Command building is tested with the Fake Command Runner under the real Adb: argument array, numbers only, no agent text reaching the device shell. (7) `npm run check` (strict TypeScript, ESLint including the import-boundary rule, Vitest) is green with no emulator running, and no existing Tool's behaviour or expected JSON changes (checked against a refs/baselines/horizon-17 snapshot). (8) A manual real-emulator smoke record at docs/smoke/horizon-17-*.md shows: a tap from a full-size screenshot and from a `max_width`-shrunk screenshot landing on the same intended control, and a swipe producing a visible scroll or page change, each proven by a before/after `screen_screenshot` or the existing read-back, with every prediction mismatch written down honestly. (9) GLOSSARY.md gains the new terms.
- Add a tap and scroll test app variant: `tools/test-apk/build.sh --with-tap-target` produces an installable test app whose button changes a label and whose list scrolls, documented in tools/test-apk/README.md.
- Record input tap and swipe Captures: A committed Capture set for `input tap` and `input swipe` under src/infrastructure/android/__fixtures__/ (success, mid-boot, not-running, timing, coordinate probe), with the timeout, longest swipe duration and 'agent passes the Screen Size' decisions written down from it.
- Add the image point to screen point rule: src/domain/input/screen-point.ts — a pure, unit-tested rule that validates an Image Point and sizes and maps the point to a Screen Point.
- Add the tap use case and Android adapter: A working tap slice — `TapScreen` use case plus `AndroidScreenTapper` adapter — whose tests pass against the recorded `input tap` Captures with no emulator running.
- Add the swipe use case and Android adapter: A working swipe slice — `SwipeScreen` use case plus `AndroidScreenSwiper` adapter — whose tests pass against the recorded `input swipe` Captures with no emulator running.
- Connect ui_tap and ui_swipe to the server: docs/smoke/horizon-17-ui-tap-ui-swipe-smoke.md — a real-emulator record showing `ui_tap` and `ui_swipe` listed 15th and 16th and landing on the intended control from both a full-size and a shrunk screenshot.

## Alignment Preview

Accepted on the first preview, no redirect (2026-10-04). Four concerns were raised:
- The agent also passes the real screen size on every call — put to the user, who chose it.
- Six phases against the usual 3–5 — the user kept six.
- Mid-boot may not be recordable — fixed: the tap and swipe phases write the mid-boot test only if the Capture exists.
- The smoke is script-driven — fixed: the smoke record must state that client rescaling of the image stays unproven.

## Quality Gate

Full path, one critic pass. 11 dimensions scored, 10 passed. No blockers raised (0 discarded, 0 downgraded, 0 confirmed); no verification call.
- **Fixed (major, valid-dependencies):** the swipe phase used the tap phase's files as its pattern without depending on it; `tap-slice` was added to its dependencies. This was a one-line mechanical fix made by the orchestrator, so no healer call ran and the fix was not re-scored.
- **Fixed (minor):** a risk and the Capture phase goal still called the screen-size source undecided; Image Point and Screen Point were missing from the language list.
- **Accepted as debt (minor, not fixed):** the Out of Scope list repeats some items; the last phase's deliverable names only the smoke record, not the registration; the GLOSSARY diff check has no named comparison point after a commit; no Swipe Duration glossary term is planned; the last phase does not list the ad hoc MCP stdio client as an input; the last phase has no note for the no-console.log rule; the swipe phase may exceed the ~250-line guide (split by replan if it does).

Verdict: passed with 1 major fixed and 7 minor items accepted as debt.

## Cost

6 Agent calls (analysis, discovery, decomposition, preview critique, rubrics, critic) against a stated budget of 8–10. No stage overran; no patch, verify or heal call was needed.

## Full analysis

**Domain shape:** business — Fixed by the horizon 1 and horizon 6 decisions and vision.md: one bounded context, Device Automation, and this horizon adds domain rules (points in an image, mapping to the Screen Size, tap and swipe gestures on a Booted Device) that a mobile test engineer would name.

| Term | Meaning |
|---|---|
| Tool | One operation this server offers to an agent; this horizon adds `ui_tap` and `ui_swipe`. |
| Capture | A committed fixture holding the exact command line, stdout, stderr and exit code of a command run on the real emulator, recorded before any parser or adapter is written. |
| Booted | A Running Device that is ready to take commands; both new Tools require it through Device lookup. |
| Inline Image | The PNG image block returned by `screen_screenshot` that the agent looks at when choosing where to tap or swipe. |
| Shown Size | The width and height in pixels of the Inline Image the agent received, which is the size the agent passes with each tap or swipe. |
| Screen Size | The width and height in pixels of the full-size Screenshot, taken as the real device screen the mapped point must land on. |
| Image Point | A point in pixels inside the Inline Image the agent saw, before mapping. |
| Screen Point | The matching point in real device screen pixels, after mapping; what Tap and Swipe send to the device. |

**Assumptions**
- Horizon 16 is complete as state.md says: `screen_screenshot` reports shownSize and screenSize, and `shownSizeFor` / `PixelSize` in src/domain/screen/max-width.ts exist and can be reused or mirrored by the mapping rule.
- Android only; the two Tools are added after the existing ones — the exact count is confirmed by counting the registered definitions.
- The agent passes the image width and height with every call (user's scoping answer); the server is stateless and never remembers the last Shown Size per Device.
- Both Tools require a Booted Device through the existing Device lookup, and mid-boot / not-running shapes are expected to match Adb's existing shell rules (exit 20 and `device not found`), as `input keyevent` did in horizon 10; a different shape is handled inside the new adapter, not by editing adb.ts.
- Success means 'the device accepted the command' (exit 0), as for ui_press_key and ui_type; the Tools do not verify that anything on screen reacted.
- Coordinates and sizes are whole numbers validated by a domain value object behind a loose zod number shape, following the max_width precedent; numbers cannot carry shell text, so no quoting probe is needed.
- Following precedent, the new Tools go in a new or existing interface group file spread last in main.ts without editing other Tools' code; input field naming follows the task and spec wording (snake_case such as duration_ms), results stay camelCase.
- Swipe duration is optional with a spec-like default (300 ms) and an upper bound set from the timing Capture so that a swipe stays inside the command timeout.
- The user knowingly set aside the one-Tool-per-horizon habit for this horizon; the plan still has to fit the usual phase ceiling, so capture work and shared pieces (point, mapping rule, adapter) are shared between the two Tools.
- User decision at planning (2026-10-04): the agent passes the real Screen Size (screen_width, screen_height) with every call, copied from the screen_screenshot result; the server runs no device command to read it.

**Risks**
- Decided at planning: the agent passes the real Screen Size with every call. A wrong or swapped value gives a tap that reports success but lands in the wrong place; the Capture phase's probe only confirms that screenshot PNG pixels are the tap coordinate space, and a contradiction there is a stop-and-replan.
- Open blocker: the MCP client may itself rescale the Inline Image, so the size the model sees is not the Shown Size the server reported. Passing the image size per call reduces this only if the agent reports the size it really sees; unobserved since horizon 15 and may stay unobservable.
- Open blocker: the Screen Size read from the screenshot PNG may not be the coordinate space of `input tap` under rotation, a `wm size` override, or display cutouts; if they differ, mapped taps land in the wrong place while reporting success.
- Silent wrong success: `input tap` and `input swipe` very likely exit 0 with empty output even for off-screen points or when nothing reacts, so ok:true cannot mean 'something was tapped'; the Tool description and success wording must say so.
- Two Tools in one horizon raises the chance of exceeding the phase ceiling or producing a phase too large to review, which by precedent is a stop-and-replan.
- Mid-boot is hard to hit: the horizon-4 rule applies (5 cold-boot attempts, then record 'mid-boot unproven' and build no readiness mechanism).
- A Capture may show a shape that would need an adb.ts edit or a per-call timeout over 30 s (long swipe durations); by the horizon-10 decision that is a stop-and-replan.
- Swipe duration interacts with the timeout rule and the 60 s MCP client limit; an unbounded duration_ms could turn every long swipe into COMMAND_TIMEOUT.
- Rounding in the mapping can put a point one pixel outside the screen at the right or bottom edge unless the rule clamps or is tested at the edges.
- Proving a tap or swipe landed needs an on-screen target: the existing test-app variants may not offer a clear tap target or scrollable content, so the smoke may need a new tools/test-apk variant or a system screen.
- The spec's error names for failed gestures are not added without a distinct captured failure shape.
- The real-emulator smoke is manual and depends on a working local AVD on API 36.1; device state left changed must be recorded honestly.
