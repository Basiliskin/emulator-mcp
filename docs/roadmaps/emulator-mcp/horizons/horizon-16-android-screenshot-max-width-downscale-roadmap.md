# Horizon 16 — Add a max_width shrink option to screen_screenshot

## Executive Summary

### 🎯 What are we trying to achieve?

The `screen_screenshot` Tool gets an optional `max_width` input, so the agent can ask for a narrower inline image instead of the full 1080x2400 screenshot. The aspect ratio is kept, the image is never enlarged, and the file saved on disk always stays full size. Every successful result also reports the size of the image shown and the real screen size, so a later tap Tool can map a point on the image back to the device.

### 🧠 Why does this change need to happen?

A full-size emulator screenshot is about 1.4 MB (1.86 MB once encoded for the agent), which is costly to send on every call when an agent walks through many app screens. The project has no image library today, and nothing in the source reads a PNG's width and height, so both the shrinking and the size reporting are new. Because each way of shrinking has a different cost (a new dependency, a native binary, or hand-written PNG code), the work opens with a measured comparison and stops for the user to choose before any source file changes.

### At a glance

- **Phases:** 5
- **Complexity:** Medium
- **Main risk:** the shrink method is not chosen until the end of phase 1; if the choice makes the shrink adapter clearly more than one reviewable piece (for example a hand-written decoder, resizer and encoder), phase 3 is a stop-and-replan.
- **Quality target:** `npm run check` green after every phase with no emulator running; a real-emulator smoke record; each call well inside the 60 s client limit.
- **Testing focus:** evidence written before the run; refusal of bad values before any device call; save-before-shrink order; no re-encode when nothing is shrunk; image code only under `src/infrastructure`; untouched shared files proven against a baseline ref.

## Implementation plan

Terms: a *phase* is one reviewable step with a single deliverable; a *horizon* is one small roadmap in the project's chain of roadmaps; a *guard* is a rule the repository already enforces (lint, checks); a *rubric* is the list of checks a finished phase is graded against.

### Order of work
```
Phase 1 — Compare Shrink methods on a real Screenshot
        ↓  (Phase 2 may not touch source until the method is chosen and the baseline ref exists)
Phase 2 — Add the Max Width domain files
        ↓  (Phase 3 implements the contract Phase 2 defines)
Phase 3 — Add the PNG Shrink adapter
        ↓  (Phase 4 wires the real adapter Phase 3 built)
Phase 4 — Connect Max Width to the screenshot Tool
        ↓  (Phase 5 exercises the finished Tool on a real emulator)
Phase 5 — Test Max Width on a real emulator
```

```mermaid
graph TD
  shrink_probe["Compare Shrink methods on a real Screenshot (shrink-probe)"]
  max_width_domain["Add the Max Width domain files (max-width-domain)"]
  png_shrinker_adapter["Add the PNG Shrink adapter (png-shrinker-adapter)"]
  max_width_end_to_end["Connect Max Width to the screenshot Tool (max-width-end-to-end)"]
  max_width_smoke["Test Max Width on a real emulator (max-width-smoke)"]
  shrink_probe --> max_width_domain
  shrink_probe --> png_shrinker_adapter
  max_width_domain --> png_shrinker_adapter
  png_shrinker_adapter --> max_width_end_to_end
  max_width_domain --> max_width_end_to_end
  max_width_end_to_end --> max_width_smoke
```

### Phase 1 — Compare Shrink methods on a real Screenshot

Technical ID: `shrink-probe` · Device Automation · cross-cutting · small blast radius

**Goal** — Measure at least three ways to Shrink a real 1080x2400 emulator Screenshot into a narrower PNG, write the numbers down, then stop so the user can choose one before any product code or dependency changes.

**Why** — Nobody knows yet which Shrink method is fast enough, small enough and keeps small text readable, and each one has a different cost (a new library, a native binary, or hand-written PNG code we must own). Measuring first on a real Screenshot lets the user choose on evidence. The git snapshot taken here is also what later phases compare against to prove untouched files stayed untouched.

**Changes**

- Before anything else, create the snapshot ref: `git update-ref refs/baselines/horizon-16 HEAD` (a named pointer to the commit as it is now; later 'unchanged file' checks compare against it).
- Create docs/smoke/horizon-16-shrink-probe.md and write, BEFORE running anything, a predictions section (expected time, output bytes and readability per method and width) and a stop rule (for example: stop a candidate if one Shrink takes longer than 5 seconds or its output is not a valid PNG; stop the phase after the table is filled and do not start building).
- Record the measured Screenshot's identity: path (reuse /tmp/emulator-mcp/screenshots/emulator-5554-20261004-063835.png, or take a fresh one from the API 36.1 emulator if it is gone), byte count, and the five PNG header fields (width, height, bit depth, colour type, interlace).
- In the scratch folder outside the repository, install the candidates and write the comparison scripts: (a) a small pure-JavaScript PNG library such as pngjs, (b) a native library such as sharp, (c) hand-written decode, resize and encode using only Node's built-in node:zlib. Nothing from the scratch folder is committed.
- For each candidate, at widths 360, 540 and 720 (heights by the rule round(2400 * width / 1080)), record: median time of five runs in milliseconds, output PNG bytes and base64 length, whether small text (clock, app labels about 30 to 40 px tall in the original) is still readable (a stated human judgement per width), and which resampling filter was used.
- For each candidate record install weight: number of packages added, size on disk, native binaries yes or no, and whether extra type packages are needed for strict TypeScript.
- Add the line `git diff refs/baselines/horizon-16 -- src package.json package-lock.json` with its (empty) output to the record, proving no product file or dependency changed.
- STOP and show the table to the user. Do not edit any file under src/, package.json or package-lock.json in this phase.
- After the user answers, append one line to docs/roadmaps/emulator-mcp/decisions.md in the existing format (`- <date> | horizon 16 | <decision> — because <reason>`) naming the chosen Shrink method, the resampling filter, and the exact library version if a library was chosen.

**Files / areas**

- `docs/smoke/horizon-16-shrink-probe.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **Predictions and stop rule are provably written before any measurement** — Open docs/smoke/horizon-16-shrink-probe.md: the predictions section and the stop rule appear above the results table.
- **The three methods are measured on the same input in the same way** — The record states the measured Screenshot's path, its byte count and the five PNG header fields (width, height, bit depth, colour type, interlace), and the header says 1080x2400.
- **Install weight and upkeep cost are recorded for every candidate** — For each library candidate the record gives: exact version measured, number of packages added (including transitive ones), size on disk, native binaries yes or no, and whether a separate type package is needed for strict TypeScript.
- **Nothing in the product changed and the phase stopped for the user** — `git rev-parse refs/baselines/horizon-16` prints a commit hash, and the record quotes that hash.

**Done when** — docs/smoke/horizon-16-shrink-probe.md exists with predictions and stop rule written first, a filled comparison table for three Shrink methods, the empty baseline diff, and the user's chosen method recorded in decisions.md. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g5: no file under src/ and no dependency changes, so `npm run check` stays green as it was; probe scripts stay in the scratch folder so eslint never sees them.

**Rollback** — Delete the snapshot ref with `git update-ref -d refs/baselines/horizon-16` and remove the scratch folder with the candidate installs.

<details><summary>Reference — full rubric</summary>

#### Predictions and stop rule are provably written before any measurement (`predictions-provably-first`, minScore 8)

The record file itself must let a reader confirm that the predictions and the stop rule existed before the first Shrink was run, and that they were not edited afterwards to match. 10 = an independent proof of order (a hash or timestamp of the predictions section captured before the first run and quoted in the record) plus every prediction compared to its measurement with misses called out; 8 = predictions are numeric per method and width, sit above the results, carry a recorded time earlier than the first run, and misses are left visible; below 7 = order rests only on the author's word or predictions are vague.

Pass criteria:
- Open docs/smoke/horizon-16-shrink-probe.md: the predictions section and the stop rule appear above the results table.
- Each prediction is a number or a yes/no, not a phrase like 'fast enough': an expected time in ms, expected output bytes and expected readability for each of the three methods at each of 360, 540 and 720.
- The record contains a written time (or a file hash) for the predictions section and a written time for the first measurement run, and the predictions time is earlier.
- The record has a prediction-versus-measured comparison, and at least the rows where the measurement differs from the prediction are marked as a miss in words (a record where every prediction matches exactly must explain why that is believable).
- The stop rule names a concrete threshold (for example a time limit per Shrink and 'output is not a valid PNG') and says the phase ends when the table is filled.

Failure examples:
- Plausible: the developer writes the predictions first in good faith but records no time or hash, so the file looks the same as one written after the run and the order cannot be verified from the record.
- Plausible: predictions are given per method but not per width ('pngjs about 300 ms'), so two thirds of the measured cells have nothing to be compared with.
- Plausible: after measuring, the predictions are tidied to the measured values 'to fix a typo', leaving a record with zero misses and no explanation.
- The stop rule only says 'stop when done' with no threshold for abandoning a slow or broken candidate.

#### The three methods are measured on the same input in the same way (`like-for-like-measurement`, minScore 8)

The comparison must be fair and complete enough for the user to choose on it, whichever method comes out ahead (the winner is not graded). 10 = every cell filled or explicitly marked not measured with the reason, output dimensions verified from each output file's PNG header, the filter difference between candidates discussed as a confound, and the five raw timings shown beside the median; 8 = full 3x3 table with median of five, bytes, base64 length, filter and readability per cell on one identified input; below 7 = cells missing silently, or candidates measured on different inputs or with unstated filters.

Pass criteria:
- The record states the measured Screenshot's path, its byte count and the five PNG header fields (width, height, bit depth, colour type, interlace), and the header says 1080x2400.
- The table has a row or cell for each of three methods (a pure-JavaScript library, a native library, hand-written on node:zlib) at each of widths 360, 540 and 720, with target heights 800, 1200 and 1600.
- Every filled cell gives: median of five runs in ms, output PNG bytes, base64 length, and the resampling filter by name.
- The record shows the output width and height were read back from each output file's PNG header, not assumed from the request.
- Readability is a stated human judgement per width naming what was looked at (for example the clock and app labels) and what was seen; a cell that could not be judged or measured says 'not measured' or 'not observable' with the reason and is not counted as a pass.
- A candidate abandoned under the stop rule stays in the table marked as stopped, with the reading that triggered the stop.

Failure examples:
- Plausible: the library candidates use their default bilinear or Lanczos filter while the hand-written one uses nearest-neighbour, and the record compares their readability and bytes without naming the filters, so the comparison is really of filters.
- Plausible: time is a single run or a mean including the first cold run (module load), reported as 'median of five'.
- Plausible: readability is recorded once per method ('text readable') instead of once per width, hiding that 360 is unreadable.
- Plausible: base64 length is omitted because 'it is just bytes times 4/3', although it is the number that reaches the agent.
- A candidate that failed to install is silently dropped, leaving two methods.

#### Install weight and upkeep cost are recorded for every candidate (`cost-of-ownership-recorded`, minScore 7)

The user chooses between a new dependency and code the project must own, so each candidate's cost must be on the page. 10 = measured figures with the command that produced them, plus the hand-written candidate's line count and its list of unsupported PNG shapes; 8 = packages added, size on disk, native binaries yes/no and type-package need for each candidate, and a stated upkeep note for the hand-written one; below 7 = figures quoted from memory or missing for a candidate.

Pass criteria:
- For each library candidate the record gives: exact version measured, number of packages added (including transitive ones), size on disk, native binaries yes or no, and whether a separate type package is needed for strict TypeScript.
- The hand-written candidate has its own entry (zero packages) stating roughly how many lines it took and which PNG shapes it does not handle.
- The figures are tied to something reproducible: the command used or the folder measured is written beside them.

Failure examples:
- Plausible: package count is given as 1 for a library because only the top-level package was counted, ignoring transitive packages in node_modules.
- Plausible: the hand-written row says 'no install weight' and nothing else, hiding that it only handles 8-bit non-interlaced RGBA and that the project must maintain the decoder.
- Plausible: the library version is written as 'latest', so the later decisions.md line cannot name an exact version that was actually measured.

#### Nothing in the product changed and the phase stopped for the user (`no-product-change-and-real-stop`, minScore 8)

This is an evidence phase: no product source or dependency may change, and the method must be the user's choice, not the executor's. 10 = baseline ref recorded with its commit hash, empty diff recorded and reproducible, repo status shows only the two allowed files, and the decisions line is visibly dated after the table and worded as the user's choice; 8 = empty diff recorded and reproducible, scratch files outside the repo, one correctly formatted decisions line added after the stop; below 7 = any src or dependency change, or a decisions line written without a user answer.

Pass criteria:
- `git rev-parse refs/baselines/horizon-16` prints a commit hash, and the record quotes that hash.
- After `git add -N .`, `git diff refs/baselines/horizon-16 -- src package.json package-lock.json` prints nothing, and the record contains this command with its empty output.
- After `git add -N .`, `git diff --stat refs/baselines/horizon-16` lists docs/smoke/horizon-16-shrink-probe.md and docs/roadmaps/emulator-mcp/decisions.md from this phase and no probe script, candidate node_modules or PNG file.
- docs/roadmaps/emulator-mcp/decisions.md has exactly one new line of the form `- <date> | horizon 16 | <decision> — because <reason>` that names the chosen Shrink method, the resampling filter, and the exact library version if a library was chosen (no version needed if the hand-written method was chosen).
- The record ends with the table shown to the user and the user's answer noted; it does not say or imply the executor picked the method.

Failure examples:
- Plausible: the probe scripts are written in a scripts/ or tmp/ folder inside the repo 'for convenience' and left untracked, so `git add -N .` exposes them.
- Plausible: a candidate is tried with `npm install` in the project root and then uninstalled, leaving package-lock.json reordered or with changed metadata.
- Plausible: the decisions line is appended in the same pass as the table, before the user replied, phrased as 'chose pngjs because it was fastest'.
- Plausible: the decisions line names the method but leaves out the resampling filter, which the adapter phase needs.
- The baseline ref was created after the record was started, pointing at a commit that already includes the record.

**Healer hint:** Most likely failure is that predictions cannot be shown to predate the run, so add the recorded time or hash of the predictions section and an explicit predicted-versus-measured column with misses marked, without changing any measured number.

</details>

### Phase 2 — Add the Max Width domain files

Technical ID: `max-width-domain` · Device Automation · domain · small blast radius

**Goal** — Add the two domain files for this feature: one that checks a raw `max_width` number and works out the Shown Size (the pixel size of the image the agent will get) from the real Screen Size and an optional Max Width, and one that holds the contract (a 'port': an interface the inner code calls without knowing who implements it) for reading a PNG's pixel size and Shrinking a PNG.

**Why** — This repo validates every Tool input with a small domain type that throws a clear error with a hint, so the agent gets `INVALID_ARGUMENT` plus advice instead of a bare failure. The size arithmetic is pure maths with no image involved, so it can be fully tested alone, and horizon 17 (tap by coordinates) will reuse the same rule. The Shrinker contract is only an interface with no logic, so it travels with the rule it shares the `PixelSize` type with; writing it before the image code keeps node:zlib and any image library out of the inner layers.

**Changes**

- Create src/domain/screen/max-width.ts exporting a `PixelSize` type (`{ readonly width: number; readonly height: number }`), a branded `MaxWidth` type with `MaxWidth.parse(raw: number): MaxWidth`, and an exported rule sentence `MAX_WIDTH_RULE` for reuse in the Tool description — follow the pattern of src/domain/text/typed-text.ts and src/domain/permission/permission-action.ts.
- `MaxWidth.parse` throws `DomainError('INVALID_ARGUMENT', message, hint)` for zero, negative numbers, non-integers (1.5), NaN and Infinity; the hint says to pass a whole number of pixels of 1 or more, or leave max_width out.
- Add the pure function `shownSizeFor(screenSize: PixelSize, maxWidth: MaxWidth | undefined): PixelSize`: when Max Width is absent or is equal to or larger than the real width, return the Screen Size unchanged (never enlarge); otherwise width = Max Width and height = max(1, Math.round(realHeight * maxWidth / realWidth)). This single rounding rule is stated in a comment.
- Add src/domain/screen/max-width.test.ts covering: each refused value with its code and hint; accepted 1 and 1080; shownSizeFor for omitted, 1080 and 2000 on 1080x2400 (unchanged), 540 (540x1200), 400 (400x889), and a very wide flat size where the height floor of 1 applies.
- Create src/domain/screen/screenshot-shrinker.ts exporting `interface ScreenshotShrinker { readSize(png: Uint8Array): PixelSize; shrink(png: Uint8Array, target: PixelSize): Promise<Uint8Array>; }`, importing `PixelSize` from ./max-width.js — same style as the neighbouring screen-capturer.ts and screenshot-store.ts.
- Document the contract in comments in screenshot-shrinker.ts: `readSize` reads width and height from the PNG header and throws `DomainError('SCREENSHOT_FAILED', ...)` with a hint when the header is missing or cut short; `shrink` returns a new valid PNG of `target` width and height, never changes the input bytes, and throws `DomainError('SCREENSHOT_FAILED', ...)` with a hint whenever it cannot produce that image.
- Add four GLOSSARY.md entries in the existing three-line format (`**Term**:` + one sentence + `_Avoid_:` line): Max Width, Shown Size, Screen Size, and Shrink (producing a narrower PNG copy of a Screenshot for the Inline Image without changing the saved file). Do not use the avoided word 'thumbnail'.
- Run `npm run check`; it must be green.

**Files / areas**

- `src/domain/screen/max-width.ts`
- `src/domain/screen/max-width.test.ts`
- `src/domain/screen/screenshot-shrinker.ts`
- `GLOSSARY.md`

**How to verify**

- **Every bad Max Width value is refused with code and hint, and the test pins both** — In src/domain/screen/max-width.test.ts there is an assertion for each of 0, a negative number, 1.5, NaN and Infinity that the thrown error has code `INVALID_ARGUMENT`.
- **Shown Size rule: one rounding rule, never enlarged, height at least 1** — The test asserts on a 1080x2400 Screen Size: Max Width omitted gives 1080x2400; 1080 gives 1080x2400; 2000 gives 1080x2400; 540 gives 540x1200; 400 gives 400x889.
- **The two new domain files hold no image, zlib or outer-layer concern** — `grep -nE "^import" src/domain/screen/max-width.ts` shows only an import of the shared errors file (src/domain/shared/errors.js).
- **The Shrinker contract states what an implementer must guarantee** — The interface is named `ScreenshotShrinker` with `readSize(png: Uint8Array): PixelSize` (synchronous) and `shrink(png: Uint8Array, target: PixelSize): Promise<Uint8Array>`.
- **Four glossary entries added in the house format without touching existing ones** — GLOSSARY.md has new entries for Max Width, Shown Size, Screen Size and Shrink, each as `**Term**:` then one sentence then an `_Avoid_:` line.

**Done when** — The Max Width rule and the Screenshot Shrinker contract exist in src/domain/screen and the Max Width test passes under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Compare Shrink methods on a real Screenshot

**Guards**

- g1: max-width.ts imports only src/domain/shared/errors.js and screenshot-shrinker.ts imports only ./max-width.js — no application, infrastructure, interface, fs or child_process import, and no PNG, zlib or library code.
- g5: nothing else calls the new files yet, so the whole project still compiles and all existing tests are untouched.

<details><summary>Reference — full rubric</summary>

#### Every bad Max Width value is refused with code and hint, and the test pins both (`refused-values-pinned`, minScore 8)

`MaxWidth.parse` must refuse every non-positive-whole number and the test must prove it per value. 10 = each refused value has its own named test case asserting code and hint text, negative infinity and a negative fraction are included, and the hint wording matches `MAX_WIDTH_RULE`; 8 = zero, a negative, 1.5, NaN and Infinity each asserted for `INVALID_ARGUMENT` and for the hint, plus accepted 1 and 1080; below 7 = a listed value untested or the hint never asserted.

Pass criteria:
- In src/domain/screen/max-width.test.ts there is an assertion for each of 0, a negative number, 1.5, NaN and Infinity that the thrown error has code `INVALID_ARGUMENT`.
- For those same values the test also asserts the hint (not only the code), and the hint tells the caller to pass a whole number of pixels of 1 or more or to leave max_width out.
- The test asserts that 1 and 1080 are accepted and come back usable as a number.
- The thrown value is a `DomainError` (the test checks the class or the `code` field), not a plain `Error` or `RangeError`.

Failure examples:
- Plausible: the check is written as `raw <= 0 || raw % 1 !== 0`, which lets NaN through (both comparisons are false for NaN) and no test catches it because NaN was grouped with 'non-integers' and only 1.5 was tested.
- Plausible: the tests use `toThrow(DomainError)` only, so a wrong code or a missing hint would still pass.
- Plausible: the hint says 'must be a positive integer' but does not tell the agent it may simply leave max_width out.
- Plausible: `parse` returns silently clamped values (0 becomes 1) instead of throwing.

#### Shown Size rule: one rounding rule, never enlarged, height at least 1 (`shown-size-arithmetic`, minScore 8)

`shownSizeFor` must give the exact sizes the plan lists and be unambiguous at the boundaries. 10 = the listed cases plus a tested exact-half rounding case and a tested case one pixel below the real width, with the rounding rule in a comment; 8 = all listed cases asserted with exact numbers and the rounding rule stated once in a comment; below 7 = a boundary (equal width, larger width, height floor) untested or returning a different object shape.

Pass criteria:
- The test asserts on a 1080x2400 Screen Size: Max Width omitted gives 1080x2400; 1080 gives 1080x2400; 2000 gives 1080x2400; 540 gives 540x1200; 400 gives 400x889.
- The test has a case with a very wide, flat Screen Size where the computed height would round to 0 and asserts the height is 1.
- src/domain/screen/max-width.ts has one comment that states the rounding rule in words (round to nearest, floor of 1), and the code uses that single rule in one place.
- The returned width never exceeds the Screen Size width in any asserted case, and both returned numbers are whole numbers.

Failure examples:
- Plausible: `Math.floor` is used instead of `Math.round`, so 400 gives 400x888; the developer's test asserts 888 because it was copied from the implementation's output.
- Plausible: the comparison is `maxWidth > realWidth` for the unchanged branch, so 1080 on a 1080 screen goes down the Shrink branch (still 1080x2400, so the size test passes, but a later phase would re-encode); only a test asserting the equal case returns the input size object unchanged, or a code read, reveals it.
- Plausible: the height floor of 1 is forgotten because no realistic phone hits it, and the flat-size test is skipped as 'unrealistic'.
- Plausible: the rounding rule is stated in the test file but not in the source comment.

#### The two new domain files hold no image, zlib or outer-layer concern (`domain-stays-pure`, minScore 8)

This is a domain deliverable: maths and a contract only. The lint rules do not stop node:zlib or an image library in src/domain, so this is checked by hand. 10 = additionally the port file has zero runtime statements and neither file mentions a library, PNG chunk names or adb in code; 8 = imports are exactly as planned and no Buffer, zlib or library reference exists; below 7 = any image or platform code in src/domain/screen.

Pass criteria:
- `grep -nE "^import" src/domain/screen/max-width.ts` shows only an import of the shared errors file (src/domain/shared/errors.js).
- `grep -nE "^import" src/domain/screen/screenshot-shrinker.ts` shows only an import of `PixelSize` from ./max-width.js.
- `grep -rnE "node:zlib|from 'zlib'|pngjs|sharp|Buffer|DataView" src/domain` prints nothing.
- src/domain/screen/screenshot-shrinker.ts contains an `interface` and comments only: no function body, class or constant.
- `PixelSize` is declared in exactly one place (`grep -rn "PixelSize =\|interface PixelSize" src` shows one declaration).

Failure examples:
- Plausible: a helper such as `readPngSize` is added to max-width.ts 'because it is only a few DataView reads', pulling PNG header knowledge into the domain.
- Plausible: `PixelSize` is redeclared in screenshot-shrinker.ts instead of imported, giving two structurally equal types that drift later.
- Plausible: the port's comment says 'implemented with pngjs' or names a resampling filter, tying the contract to one adapter.
- Plausible: the port gains a third method (for example `isPng`) not in the contract.

#### The Shrinker contract states what an implementer must guarantee (`shrinker-contract-is-complete`, minScore 7)

The interface is only useful if its comments tell an implementer the failure behaviour, since no test exercises it in this phase. 10 = the comments also say that `readSize` does no decoding beyond the header and that `shrink` may be given any target smaller than the source; 8 = the signature matches exactly and the comments cover both failure cases, the error code, the hint requirement and input immutability; below 7 = bare signatures or a different signature.

Pass criteria:
- The interface is named `ScreenshotShrinker` with `readSize(png: Uint8Array): PixelSize` (synchronous) and `shrink(png: Uint8Array, target: PixelSize): Promise<Uint8Array>`.
- A comment on `readSize` says it reads width and height from the PNG header and throws a `DomainError` with code `SCREENSHOT_FAILED` and a hint when the header is missing or cut short.
- A comment on `shrink` says it returns a new valid PNG of the target width and height, never changes the input bytes, and throws `DomainError` `SCREENSHOT_FAILED` with a hint whenever it cannot produce that image.
- No new error code is introduced: `git diff refs/baselines/horizon-16 -- src/domain/shared/errors.ts` prints nothing.

Failure examples:
- Plausible: `readSize` is declared as returning a Promise 'for symmetry', which forces an await into the later no-Shrink path and changes the planned function shape.
- Plausible: the comments describe the happy path only, so the adapter author has no stated duty to convert a library exception into `SCREENSHOT_FAILED`.
- Plausible: the comment says shrink 'may return the input if no change is needed', contradicting the rule that the caller decides when not to Shrink.

#### Four glossary entries added in the house format without touching existing ones (`glossary-terms-added-cleanly`, minScore 7)

The four new terms must read as the business would say them and leave later-phase entries alone. 10 = each definition is one sentence a non-developer could read, consistent with `MAX_WIDTH_RULE`, with a useful `_Avoid_` line; 8 = four entries in the three-line format with correct meanings and no other entry changed; below 7 = a term missing, defined in implementation terms, or an existing entry rewritten early.

Pass criteria:
- GLOSSARY.md has new entries for Max Width, Shown Size, Screen Size and Shrink, each as `**Term**:` then one sentence then an `_Avoid_:` line.
- The Shrink entry says it makes a narrower PNG copy for the Inline Image and that the saved file is not changed.
- The word 'thumbnail' does not appear in any definition sentence (it may appear only inside an `_Avoid_:` line).
- `git diff refs/baselines/horizon-16 -- GLOSSARY.md` shows only added lines: the existing Inline Image and Take Screenshot entries are unchanged in this phase.
- The exported `MAX_WIDTH_RULE` sentence in max-width.ts agrees with the Max Width glossary entry (whole number of 1 or more, aspect ratio kept, never enlarged).

Failure examples:
- Plausible: the Inline Image entry is rewritten here because it 'obviously' needs to change, describing behaviour that does not exist until the connect phase.
- Plausible: Screen Size is defined as 'the value from wm size', which is not where the number comes from (it is read from the Screenshot).
- Plausible: Shown Size is defined as 'the requested size' rather than the size of the image actually returned.
- Plausible: `MAX_WIDTH_RULE` says 'positive number' while parse refuses fractions.

**Healer hint:** Most likely failure is a refused value (usually NaN or Infinity) or its hint not being asserted, so add one explicit test per refused value checking both `code` and `hint` and fix the guard to use `Number.isInteger(raw) && raw >= 1`.

</details>

### Phase 3 — Add the PNG Shrink adapter

Technical ID: `png-shrinker-adapter` · Device Automation · infrastructure · medium blast radius

**Goal** — Add the one infrastructure class that implements the ScreenshotShrinker contract: it reads a PNG's size from its header and Shrinks a PNG, implemented with the method the user chose in the Shrink probe.

**Why** — This is the only place allowed to hold real image code, so the rest of the project stays free of zlib and library imports. It is built and tested on its own, against a tiny PNG made in code, before anything calls it — so a mistake in image handling is caught here and not inside a Tool call. Accepted risk: how big this phase really is depends on the method the user picks in the probe; if the pick makes it clearly more than one reviewable deliverable (for example a hand-written decoder plus resizer plus encoder), stop and replan the horizon instead of squeezing it all through this phase.

**Changes**

- First read the horizon 16 line in docs/roadmaps/emulator-mcp/decisions.md to see which Shrink method and resampling filter the user chose. Several steps below have two branches — 'If a library was chosen' and 'If the hand-written method was chosen' — follow only the one that applies.
- Create the new folder src/infrastructure/image/ with png-screenshot-shrinker.ts exporting `class PngScreenshotShrinker implements ScreenshotShrinker`.
- `readSize` (same in both branches): hand-written, no library — check the 8-byte PNG signature and that the first chunk is IHDR, then read width and height as big-endian 32-bit numbers at bytes 16 to 23 (use DataView/Buffer read methods because the project's strict indexing setting makes `bytes[i]` possibly undefined). If the bytes are too short or the chunk is not IHDR, throw `DomainError('SCREENSHOT_FAILED', message, hint)`.
- `shrink` (both branches): implement with the chosen method and the recorded resampling filter. It must return a valid PNG whose header says the target width and height, and leave the input bytes untouched.
- `shrink` — If a library was chosen: do NOT restrict which PNG shapes are accepted and add no shape checks of your own; let the library handle whatever it supports. Wrap the library call so that any exception it throws becomes `DomainError('SCREENSHOT_FAILED', message, hint)`, so it never surfaces as a hint-less COMMAND_FAILED.
- `shrink` — If the hand-written method was chosen: accept only the shape the emulator produces (8-bit, colour type 6 RGBA, not interlaced) and throw `DomainError('SCREENSHOT_FAILED', ...)` with the hint for any other shape; also turn any node:zlib exception into that same DomainError.
- Use one hint text for all these failures: try again, and if max_width was given, call again without max_width. (The Take Screenshot use case later replaces this hint with one that also says the full-size file was saved; the adapter itself knows nothing about saving.)
- Dependencies — If a library was chosen: add it to `dependencies` in package.json pinned to an exact version (no caret), commit the package-lock.json change, and add its type package as a devDependency if strict TypeScript needs one. If the hand-written method was chosen: package.json and package-lock.json stay unchanged.
- Write the test with a small synthetic PNG built in code (for example 8x6 pixels, 8-bit RGBA, not interlaced, assembled from signature + IHDR + IDAT + IEND with node:zlib deflate and crc32) — no PNG file is committed. Cases in BOTH branches: readSize returns 8x6; shrink to 4x3 gives bytes with a PNG signature and a header saying 4x3; the input array is unchanged after shrink; a truncated header gives SCREENSHOT_FAILED with the hint.
- Extra test cases — If a library was chosen: none; do not add shape-rejection tests. If the hand-written method was chosen: an interlaced PNG and a 16-bit or palette PNG each give SCREENSHOT_FAILED with the hint.
- Append one decisions.md line: a Shrink failure or unreadable PNG header reuses the existing SCREENSHOT_FAILED code with a hint, and no tenth error code is added.
- Verify by `grep -rnE "node:zlib|from 'zlib'|pngjs|sharp" src` that these imports appear only under src/infrastructure, and by `git diff refs/baselines/horizon-16 -- src/infrastructure/android src/infrastructure/artifact src/domain/shared/errors.ts` being empty (the screen capturer, the file store and the error-code list are untouched).
- Run `npm run check`; it must be green.

**Files / areas**

- `src/infrastructure/image/png-screenshot-shrinker.ts`
- `src/infrastructure/image/png-screenshot-shrinker.test.ts`
- `package.json`
- `package-lock.json`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **readSize refuses anything that is not a PNG header, with the right error** — The test builds a PNG in code (no .png file is committed: `git ls-files '*.png'` shows none added) and asserts `readSize` returns width 8 and height 6 (or the sizes the test built).
- **shrink returns a decodable PNG of the target size and leaves the input alone** — The test Shrinks the synthetic PNG to 4x3 and asserts the result starts with the PNG signature and its header says width 4 and height 3.
- **Every Shrink failure surfaces as SCREENSHOT_FAILED with the one hint** — One hint text is used for all adapter failures (defined once), saying to try again and, if max_width was given, to call again without max_width; it does not mention that a file was saved.
- **Image code lives only in the new infrastructure folder and nothing else moved** — `grep -rnE "node:zlib|from 'zlib'|pngjs|sharp" src` lists only files under src/infrastructure (replace the library names with the chosen library's name if it is a different one).
- **Dependencies change exactly as the chosen method requires** — If a library was chosen: package.json lists it under `dependencies` with an exact version (no `^` or `~`) equal to the version in the horizon 16 line of decisions.md, and package-lock.json has changed accordingly.

**Done when** — src/infrastructure/image/png-screenshot-shrinker.ts exists and its colocated test, run against a synthetic PNG built in code, passes under `npm run check`. Every check under *How to verify* passes its bar.

**Depends on** — Compare Shrink methods on a real Screenshot, Add the Max Width domain files

**Guards**

- g3: the adapter imports only src/domain types plus node:zlib or the chosen library; it does not import anything from src/interface.
- g1: no domain file changes; the error-code list in src/domain/shared/errors.ts stays at nine codes.
- g5: nothing constructs the adapter yet, so main.ts and every existing test compile and pass unchanged.

**Rollback** — If a library was added, remove it with `npm uninstall <name>` so package.json and package-lock.json match the baseline ref again.

<details><summary>Reference — full rubric</summary>

#### readSize refuses anything that is not a PNG header, with the right error (`header-read-refuses-bad-bytes`, minScore 8)

`readSize` must return the true size for a real PNG and turn every malformed input into `SCREENSHOT_FAILED` with a hint, never a raw RangeError or a wrong number. 10 = separate tests for empty input, input shorter than 24 bytes, a wrong signature and a first chunk that is not IHDR; 8 = correct 8x6 read plus a truncated-header test asserting code and hint, with signature and IHDR checks present in the code; below 7 = a missing check or a test that only asserts 'throws'.

Pass criteria:
- The test builds a PNG in code (no .png file is committed: `git ls-files '*.png'` shows none added) and asserts `readSize` returns width 8 and height 6 (or the sizes the test built).
- The test passes a cut-short byte array and asserts the error code is `SCREENSHOT_FAILED` and that a hint is present.
- Reading src/infrastructure/image/png-screenshot-shrinker.ts: `readSize` checks all 8 signature bytes and that the first chunk type is IHDR before reading width and height, and checks the length before reading.
- `readSize` uses no library call in either branch (it reads the bytes itself with DataView or Buffer read methods).

Failure examples:
- Plausible: length is checked as `< 8` (signature only), so a 20-byte input reaches `getUint32(16)` and throws a RangeError, which surfaces as a hint-less failure.
- Plausible: only the signature is checked, so a file with a valid signature followed by a non-IHDR chunk returns garbage numbers as a size.
- Plausible: the DataView is built from `png.buffer` without `byteOffset` and `byteLength`, so a Uint8Array that is a view into a larger buffer reads the wrong bytes; the synthetic test never uses such a view.
- Plausible: the truncated test asserts `toThrow()` without checking the code or hint.

#### shrink returns a decodable PNG of the target size and leaves the input alone (`shrunk-output-is-a-real-png`, minScore 8)

A header that says 4x3 is not enough: the bytes must be an image a decoder accepts, made with the filter the user chose. 10 = the test also decodes the output's pixel data and checks a known colour survives (for example a solid-colour source stays that colour); 8 = signature, header size, input-unchanged and filter-matches-decision all hold, and the output is shown to be more than a header (ends with an IEND chunk, has an IDAT chunk); below 7 = only the header is checked or the filter differs from the recorded one.

Pass criteria:
- The test Shrinks the synthetic PNG to 4x3 and asserts the result starts with the PNG signature and its header says width 4 and height 3.
- The test keeps a copy of the input bytes before calling `shrink` and asserts the input is byte-for-byte equal to the copy afterwards.
- The test (or a second assertion) shows the output is a complete PNG: it contains an IDAT chunk and ends with an IEND chunk, or its pixel data is inflated successfully.
- The resampling filter used in the source matches the filter named in the horizon 16 line of docs/roadmaps/emulator-mcp/decisions.md.
- `shrink` returns a new array object, not the input object.

Failure examples:
- Plausible: the input-unchanged test compares the array to itself (`expect(png).toEqual(png)`) rather than to a copy taken before the call, so mutation would not be detected.
- Plausible: in the hand-written branch the chunk CRCs are computed over the data only (omitting the 4-byte chunk type), giving a file whose header reads 4x3 but which every strict decoder rejects; a header-only test passes.
- Plausible: the library's default filter is used although the probe recorded and the user chose a different one.
- Plausible: `shrink` returns a Node Buffer that shares memory with a library-internal pool rather than an owned copy.

#### Every Shrink failure surfaces as SCREENSHOT_FAILED with the one hint (`failures-become-screenshot-failed`, minScore 8)

No exception from the image code may escape as anything but `DomainError('SCREENSHOT_FAILED', message, hint)`, in whichever branch was chosen. 10 = a test feeds corrupt pixel data (valid header, broken IDAT) and asserts code and hint, and all failure paths share one hint constant; 8 = the chosen branch's required behaviour is implemented and its required tests exist; below 7 = a failure path can still produce a raw error or a different code.

Pass criteria:
- One hint text is used for all adapter failures (defined once), saying to try again and, if max_width was given, to call again without max_width; it does not mention that a file was saved.
- If a library was chosen: the library call inside `shrink` is wrapped so a thrown exception or a rejected promise becomes `DomainError` `SCREENSHOT_FAILED` with that hint, and there are no checks of bit depth, colour type or interlace in `shrink` and no tests rejecting PNG shapes.
- If the hand-written method was chosen: `shrink` refuses anything other than 8-bit, colour type 6, non-interlaced with `SCREENSHOT_FAILED` and the hint; the test has one interlaced case and one 16-bit or palette case asserting code and hint; a node:zlib exception is also converted.
- An error that is already a `DomainError` is not double-wrapped into a different code.
- `grep -n "COMMAND_FAILED" src/infrastructure/image` prints nothing.

Failure examples:
- Plausible (library branch): a `try/catch` surrounds a call that returns a promise or uses an event/callback API, without `await`, so the rejection or 'error' event escapes the catch and reaches the agent as a hint-less failure.
- Plausible (hand-written branch): bit depth and colour type are checked but the interlace byte is not, so an interlaced PNG is decoded as if it were not and returns a scrambled image as a success.
- Plausible: the developer adds shape checks in the library branch 'to be safe', rejecting PNGs the library could have handled.
- Plausible: the hint is written twice with slightly different wording in `readSize` and `shrink`.

#### Image code lives only in the new infrastructure folder and nothing else moved (`image-code-stays-in-infrastructure`, minScore 8)

This is an infrastructure deliverable: the only home of zlib or an image library, with the capturer, the file store, the domain and the error list untouched and nothing wired up yet. 10 = additionally the adapter's imports are only domain types plus zlib or the chosen library, and no export beyond the one class; 8 = the grep and baseline diffs come out as required and main.ts is unchanged; below 7 = an image import outside src/infrastructure or an unrelated file changed.

Pass criteria:
- `grep -rnE "node:zlib|from 'zlib'|pngjs|sharp" src` lists only files under src/infrastructure (replace the library names with the chosen library's name if it is a different one).
- After `git add -N .`, `git diff refs/baselines/horizon-16 -- src/infrastructure/android src/infrastructure/artifact src/domain/shared/errors.ts` prints nothing.
- After `git add -N .`, `git diff --stat refs/baselines/horizon-16 -- src/application src/interface` prints nothing (the adapter is not constructed or called anywhere yet).
- src/infrastructure/image/png-screenshot-shrinker.ts declares `class PngScreenshotShrinker implements ScreenshotShrinker` and imports the contract from src/domain/screen.
- The adapter contains no file-system read or write and no mention of the screenshots folder.

Failure examples:
- Plausible: a shared PNG-building helper for the test is placed in src/domain/screen or a top-level test-utils folder, importing node:zlib outside src/infrastructure.
- Plausible: the developer wires the adapter into src/interface/main.ts now 'since it is one line', breaking the build order this phase relies on or pre-empting the next phase.
- Plausible: a tenth error code such as `SHRINK_FAILED` is added to errors.ts.
- Plausible: the domain port file is edited to add a parameter the adapter turned out to need.

#### Dependencies change exactly as the chosen method requires (`dependency-footprint-matches-choice`, minScore 8)

The dependency list must reflect the user's choice and nothing more. 10 = the diff of package.json is a single added line (plus a type package only if needed) and the lock change contains only that package's tree; 8 = exact pin matching the decided version in the library branch, or zero change in the hand-written branch, and the decisions line about reusing SCREENSHOT_FAILED is present; below 7 = a caret range, a version different from the decision, or a stray dependency change.

Pass criteria:
- If a library was chosen: package.json lists it under `dependencies` with an exact version (no `^` or `~`) equal to the version in the horizon 16 line of decisions.md, and package-lock.json has changed accordingly.
- If a library was chosen: any type package added is under `devDependencies`, and no other dependency version in package.json changed (`git diff refs/baselines/horizon-16 -- package.json` shows only the added lines).
- If the hand-written method was chosen: `git diff refs/baselines/horizon-16 -- package.json package-lock.json` prints nothing.
- docs/roadmaps/emulator-mcp/decisions.md has a new line stating that a Shrink failure or an unreadable PNG header reuses `SCREENSHOT_FAILED` with a hint and that no tenth error code is added.

Failure examples:
- Plausible: `npm install <name>` is run without `--save-exact`, writing `^x.y.z` to package.json.
- Plausible: the installed version is newer than the one measured in the probe and named in decisions.md, because the install took 'latest'.
- Plausible: the type package is added to `dependencies` instead of `devDependencies`.
- Plausible (hand-written branch): a lockfile is regenerated by an incidental `npm install`, changing package-lock.json although no dependency was added.

**Healer hint:** Most likely failure is a Shrink failure path that escapes as a raw exception (an un-awaited library promise, or an unchecked interlace or short-buffer case), so await the call inside the try block or add the missing shape or length check and add a test that asserts both `code` and `hint`.

</details>

### Phase 4 — Connect Max Width to the screenshot Tool

Technical ID: `max-width-end-to-end` · Device Automation · interface · medium blast radius

**Goal** — Make the `screen_screenshot` Tool accept the optional `max_width` input and report Shown Size and Screen Size on every success: the Tool passes the value in, Take Screenshot validates it, saves the full-size file, then prepares the Inline Image through a small new function, and main.ts supplies the real Shrink adapter.

**Why** — TypeScript checks the whole project at once, so the new Take Screenshot constructor argument, the main.ts line that supplies the real adapter, and the Tool input must change together or the build is red between phases. The only new logic — when to send the captured bytes untouched and when to Shrink — is kept as one small function with its own test using a fake shrinker, so it is checked without real image code even though it lands in the same step. Because this step constructs the real adapter it is the outermost (interface) step, and it also updates the documents that describe the behaviour it switches on.

**Changes**

- First read the horizon 16 line in docs/roadmaps/emulator-mcp/decisions.md to see which Shrink method the user chose. Two steps below have branches — 'If a library was chosen' and 'If the hand-written method was chosen' — follow only the one that applies.
- Create src/application/inline-image.ts exporting `prepareInlineImage(png: Uint8Array, maxWidth: MaxWidth | undefined, shrinker: ScreenshotShrinker): Promise<{ png: Uint8Array; shownSize: PixelSize; screenSize: PixelSize }>`. Step 1: `screenSize = shrinker.readSize(png)` — the real Screen Size comes from the captured PNG's own header, with no extra adb call. Step 2: `target = shownSizeFor(screenSize, maxWidth)`; if target equals screenSize (Max Width omitted, or equal to or larger than the real width) return the very same `png` object with shownSize = screenSize and do NOT call `shrinker.shrink` — no re-encode. Step 3: otherwise `shrunk = await shrinker.shrink(png, target)` and `shownSize = shrinker.readSize(shrunk)` (one cheap header read, done in both branches, so the reported Shown Size is always the real size of the bytes sent); return `shrunk`, that shownSize and screenSize.
- prepareInlineImage step 3 size check — If a library was chosen: do NOT compare the read-back size with the target and do not throw on a difference; just report the read-back size. If the hand-written method was chosen: if the read-back size differs from target, throw `DomainError('SCREENSHOT_FAILED', ...)` with the hint to call again without max_width.
- Write src/application/inline-image.test.ts with an inline fake shrinker that records calls (same style as fakeCapturer/fakeStore in take-screenshot.test.ts). Cases in BOTH branches: Max Width omitted → same object returned (`toBe`), shrink not called, both sizes equal the fake's 1080x2400; Max Width 1080 and 2000 → same; Max Width 540 → shrink called once with 540x1200, returned bytes are the fake's output, shownSize is what the fake's readSize reports for those output bytes, screenSize 1080x2400; fake readSize or shrink throws a DomainError → it passes through unchanged. If a library was chosen: add a case where the fake's output reads back as a size different from the target → no error, and shownSize equals the read-back size. If the hand-written method was chosen: that same case → SCREENSHOT_FAILED with the hint.
- src/application/take-screenshot.ts: add a fourth constructor parameter `shrinker: ScreenshotShrinker`; change `execute` input to `{ device: string; maxWidth?: number | undefined }`. Order inside execute (SAVE BEFORE SHRINK): (1) if maxWidth is given, `MaxWidth.parse` it FIRST — before the device lookup and before any capture, so a bad value costs no adb call and saves no file; (2) look up the Booted Device as today; (3) capture; (4) `store.save(device, capturedPng)` with the FULL-SIZE captured bytes; (5) `prepareInlineImage(capturedPng, maxWidth, shrinker)`; (6) return `{ screenshot: { path, sizeBytes, shownSize: { width, height }, screenSize: { width, height } }, png: inlineImageBytes }`. `path` and `sizeBytes` keep describing the saved full-size file.
- take-screenshot.ts failure after saving: wrap step 5 so that a `DomainError` with code SCREENSHOT_FAILED coming out of `prepareInlineImage` is rethrown as `DomainError('SCREENSHOT_FAILED', <same message>, <hint>)` where the hint says plainly: the full-size Screenshot file was saved in the screenshots folder; and, when max_width was given, calling again without max_width returns the image (when max_width was omitted, say to call again). The error Tool Result carries no `path` field, which is why the hint must say the file was saved. Nothing is deleted: a Shrink failure or an unreadable PNG header leaves the full-size file on disk.
- Meaning of 'identical to horizon 15 when max_width is omitted' (state it in a comment above execute): the returned image bytes are the same object as the captured bytes (no re-encode) and the existing fields `path` and `sizeBytes` are unchanged, PLUS the two new fields `shownSize` and `screenSize` on every success. Because those two fields need the PNG header, an unreadable header fails the call with SCREENSHOT_FAILED even when max_width is omitted — the file is already saved by then.
- src/application/take-screenshot.test.ts: add a fake shrinker and pass it in the helper; make the fakes write to one shared call log so order can be checked; update the exact `screenshot` expectation to include `shownSize` and `screenSize`; keep the identity pin (omitted maxWidth → `result.png` is the same object as captured, store gets the same object). Add: maxWidth 0, -5 and 1.5 → INVALID_ARGUMENT with zero device-lookup, capturer, store and shrinker calls; maxWidth below real width → store receives the full-size captured bytes while `result.png` is the shrunk bytes, and the store call comes before the first shrinker call in the log; shrinker `shrink` failure → SCREENSHOT_FAILED AND store WAS called exactly once with the full-size bytes AND the hint says the full-size file was saved and to call again without max_width; shrinker `readSize` failure with maxWidth omitted → SCREENSHOT_FAILED AND store was called once with the full-size bytes.
- src/interface/main.ts: import `PngScreenshotShrinker` from src/infrastructure/image, construct it next to `screenCapturer` (line 82 area), and pass it as the fourth argument of `new TakeScreenshot(...)` (line 102).
- src/interface/mcp/screen-tools.ts: add `max_width: z.number().optional()` to the input shape (deliberately loose, so zero, negative and fractional numbers reach the domain check and come back as an INVALID_ARGUMENT Tool Result with a hint); call `execute({ device: input.device, maxWidth: input.max_width })`; keep returning `new ToolOutputWithPng({ screenshot }, png)`.
- Rewrite SCREEN_SCREENSHOT_DESCRIPTION: replace 'same full-size image' and 'it is not downscaled' with: the inline image is full-size unless `max_width` is given; with `max_width` it is narrowed to that width with aspect ratio kept and never enlarged; the saved file is always full-size; the JSON is `{ screenshot: { path, sizeBytes, shownSize: { width, height }, screenSize: { width, height } } }`; reuse `MAX_WIDTH_RULE`; say SCREENSHOT_FAILED may mean the image could not be narrowed, that the full-size file is still saved in the screenshots folder in that case, and to call again without max_width. Keep every phrase the existing test pins and do not use the word 'thumbnail'.
- src/interface/mcp/tool-definitions.test.ts: keep the fourteen-Tool order pin and `requiredArguments` = ['device']; add a pin that `max_width` is in the JSON schema properties as an optional number; add 'max_width', 'shownSize', 'screenSize' to the pinned description phrases; update the call pin to `{ device: 'Pixel_9', maxWidth: undefined }` when omitted and add one with `max_width: 540` → `maxWidth: 540`; update the pinned output data to include the two sizes.
- src/interface/mcp/server.test.ts ('the screen_screenshot Tool' block only): update the fake's returned `screenshot` to include the two sizes, and add a case that `max_width: '400'` (a non-number) is refused by the MCP SDK itself as plain text 'Input validation error', NOT as a `{ ok: false, error }` Tool Result — this is the second of the two refusal kinds.
- GLOSSARY.md: rewrite the Inline Image entry (it carries the full-size Screenshot, or a narrower copy when Max Width is given) and the Take Screenshot entry (saves the full-size file, then hands back path, size, the two image sizes and the bytes).
- decisions.md: add lines that (a) amend the horizon 13 and 2026-10-04 horizon 15 entries — input is now `{ device, max_width? }` and the JSON gains `shownSize` and `screenSize` without renaming `path`/`sizeBytes`; (b) the snake_case input `max_width` sits beside camelCase result fields; (c) Max Width is parsed before the device lookup, and the full-size file is saved BEFORE Shrink, so a Shrink failure or unreadable PNG header returns SCREENSHOT_FAILED while the full-size file stays on disk, and the hint says so because error results carry no path; (d) 'identical to horizon 15 when max_width is omitted' means the same image bytes (same object, no re-encode) and the same `path` and `sizeBytes`, plus `shownSize` and `screenSize` on every success, and an unreadable PNG header now fails the call even when max_width is omitted; (e) Shown Size is always read from the bytes actually sent, and the 'differs from target → fail' check exists only if the hand-written Shrink method was chosen.
- Verify `git diff refs/baselines/horizon-16 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/interface/mcp/tool-result-mapper.ts src/application/tool-result.ts src/infrastructure/android src/infrastructure/artifact` is empty, and that `git diff --stat refs/baselines/horizon-16 -- src` lists no other Tool's source or test file.
- Run `npm run check`; it must be green.

**Files / areas**

- `src/application/inline-image.ts`
- `src/application/inline-image.test.ts`
- `src/application/take-screenshot.ts`
- `src/application/take-screenshot.test.ts`
- `src/interface/main.ts`
- `src/interface/mcp/screen-tools.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `src/interface/mcp/server.test.ts`
- `GLOSSARY.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**

- **The full-size file is saved before any Shrink, and survives a Shrink failure** — In src/application/take-screenshot.test.ts the fakes write to one shared call log, and a test with maxWidth below the real width asserts the store call comes before the first shrinker call.
- **An invalid max_width is refused before anything touches the device or disk** — In take-screenshot.test.ts, maxWidth 0, -5 and 1.5 each give `INVALID_ARGUMENT` and the test asserts zero calls to the device lookup, the capturer, the store and the shrinker.
- **No re-encode when nothing needs Shrinking, and Shown Size is read from the bytes sent** — src/application/inline-image.test.ts asserts, for Max Width omitted, 1080 and 2000 on a 1080x2400 fake, that the returned bytes are the same object as the input (`toBe`), that `shrink` was not called, and that shownSize and screenSize are both 1080x2400.
- **The Tool's input, result shape and description tell the agent the truth** — The success JSON is `{ screenshot: { path, sizeBytes, shownSize: { width, height }, screenSize: { width, height } } }`, pinned by an exact-object expectation in take-screenshot.test.ts and in the Tool definition test's output pin.
- **The real adapter is wired only in main.ts and shared code is untouched** — `grep -rnE "node:zlib|from 'zlib'|pngjs|sharp|infrastructure/image" src/application src/domain` prints nothing (use the chosen library's name if different).
- **Glossary and decisions describe the shipped behaviour, including the amended rules** — decisions.md has new horizon 16 lines covering: (a) the horizon 13 and horizon 15 entries are amended, input is now `{ device, max_width? }` and the JSON gains `shownSize` and `screenSize` without renaming `path` or `sizeBytes`; (b) snake_case input beside camelCase result fields; (c) Max Width parsed before the device lookup and full-size file saved before Shrink, with the hint saying so because error results carry no path; (d) what 'identical when omitted' means, including that an unreadable PNG header now fails even when max_width is omitted; (e) Shown Size is read from the bytes actually sent.

**Done when** — The `screen_screenshot` Tool accepts `max_width` end to end: `npm run check` is green with the new Inline Image test and the updated Take Screenshot, Tool definition and server tests, and the baseline diff of the shared files is empty. Every check under *How to verify* passes its bar.

**Depends on** — Add the PNG Shrink adapter, Add the Max Width domain files

**Guards**

- g2: inline-image.ts and take-screenshot.ts import only src/domain types (and take-screenshot.ts imports ./inline-image.js); neither imports the adapter in src/infrastructure/image, node:zlib, any image library, fs or child_process — the shrinker arrives as a parameter and is imported only in src/interface/main.ts.
- g3: no file under src/infrastructure is edited in this phase.
- g4: no console call is added.
- g5: the constructor change, the main.ts argument and the Tool input land together, so tsc over the whole project passes at the end of the phase.

<details><summary>Reference — full rubric</summary>

#### The full-size file is saved before any Shrink, and survives a Shrink failure (`save-before-shrink-proven`, minScore 8)

The order capture, save full-size, then prepare the Inline Image must be proven by tests that observe call order, and a failure after saving must tell the agent the file exists. 10 = one shared call log asserted as an exact sequence for the success case, and the failure hint text differs correctly between max_width given and omitted, both asserted; 8 = the order, the full-size-bytes-to-store and both after-save failure cases are asserted; below 7 = order inferred only from reading the code or the hint not asserted.

Pass criteria:
- In src/application/take-screenshot.test.ts the fakes write to one shared call log, and a test with maxWidth below the real width asserts the store call comes before the first shrinker call.
- That test asserts the store received the full-size captured bytes (the same object as captured) while `result.png` is the shrunk bytes.
- A test where the fake shrinker's `shrink` throws asserts: error code `SCREENSHOT_FAILED`, the store was called exactly once with the full-size bytes, and the hint says the full-size file was saved and to call again without max_width.
- A test where the fake's `readSize` throws with maxWidth omitted asserts `SCREENSHOT_FAILED` and that the store was called once with the full-size bytes.
- `path` and `sizeBytes` in the success result describe the saved full-size file (the test's expected values come from the fake store, not from the shrunk bytes).

Failure examples:
- Plausible: `shrinker.readSize(capturedPng)` is called before `store.save` to 'fail fast on a bad PNG', so an unreadable header leaves no file on disk; the order test only compares store versus `shrink` and misses it.
- Plausible: each fake keeps its own call list, so the test can show both were called but not which came first.
- Plausible: the rethrow keeps the adapter's hint unchanged, so the agent is never told the file was saved; the test asserts only the code.
- Plausible: `sizeBytes` is computed from the bytes returned to the agent, so it shrinks when max_width is given.

#### An invalid max_width is refused before anything touches the device or disk (`bad-max-width-costs-nothing`, minScore 8)

A bad value must cost no adb call and save no file, and the two refusal kinds must be distinct and both pinned. 10 = the zero-call assertion covers the device lookup, capturer, store and shrinker for each of 0, -5 and 1.5, and a server-level test shows the numeric refusal arriving as an error Tool Result with a hint; 8 = zero-call assertions for the three values and the non-number SDK refusal test exist; below 7 = parse happens after the device lookup or the schema refuses values the domain should refuse.

Pass criteria:
- In take-screenshot.test.ts, maxWidth 0, -5 and 1.5 each give `INVALID_ARGUMENT` and the test asserts zero calls to the device lookup, the capturer, the store and the shrinker.
- In src/application/take-screenshot.ts the `MaxWidth.parse` call is the first thing `execute` does when maxWidth is given, above the device lookup.
- In src/interface/mcp/screen-tools.ts the input shape has `max_width` as an optional plain number with no integer, positive or minimum constraint.
- src/interface/mcp/tool-definitions.test.ts asserts `max_width` is present in the JSON schema properties as a number and that the required list is still exactly ['device'].
- src/interface/mcp/server.test.ts has a case sending `max_width: '400'` (a string) and asserting the reply is the plain text 'Input validation error' and not an `{ ok: false, error }` Tool Result.

Failure examples:
- Plausible: the schema is written `z.number().int().positive().optional()` because it looks more correct, so 0 and 1.5 are refused by the SDK as plain text with no hint and never reach the domain check.
- Plausible: the zero-call test checks the capturer and store but not the device lookup, and parse sits after the lookup, so a bad value still costs an adb call (and an unknown device masks the real error).
- Plausible: `maxWidth: 0` is treated as 'not given' by a truthiness check (`if (input.maxWidth)`), so zero silently returns a full-size image as a success.
- Plausible: the server test for '400' asserts only that `isError` is true, which both refusal kinds satisfy.

#### No re-encode when nothing needs Shrinking, and Shown Size is read from the bytes sent (`no-reencode-and-true-shown-size`, minScore 8)

`prepareInlineImage` must hand back the very same bytes object whenever the target equals the Screen Size, and must report the size of what it actually returns. 10 = identity asserted with `toBe` for omitted, 1080 and 2000 at both the function and the use-case level, with the shrink-call count asserted as zero, and the read-back case for the chosen branch asserted; 8 = identity and zero shrink calls asserted in inline-image.test.ts, the 540 case asserts the target passed and the read-back Shown Size, and the chosen branch's mismatch case exists; below 7 = equality checked by value only, or Shown Size taken from the target.

Pass criteria:
- src/application/inline-image.test.ts asserts, for Max Width omitted, 1080 and 2000 on a 1080x2400 fake, that the returned bytes are the same object as the input (`toBe`), that `shrink` was not called, and that shownSize and screenSize are both 1080x2400.
- For Max Width 540 the test asserts `shrink` was called once with 540x1200, the returned bytes are the fake's output, and shownSize equals what the fake's `readSize` reports for those output bytes.
- If a library was chosen: a test where the fake's output reads back as a different size than the target asserts no error and shownSize equal to the read-back size, and the source has no comparison of read-back size with target.
- If the hand-written method was chosen: that same case asserts `SCREENSHOT_FAILED` with the hint to call again without max_width.
- A test asserts a `DomainError` thrown by the fake's `readSize` or `shrink` comes out of `prepareInlineImage` unchanged (same code and message).
- A comment above `execute` in take-screenshot.ts states what 'identical to horizon 15 when max_width is omitted' means (same bytes object, same `path` and `sizeBytes`, plus `shownSize` and `screenSize`).

Failure examples:
- Plausible: the fake's `readSize` returns a fixed 1080x2400 for any input, so in the 540 test shownSize 'read from the output' is indistinguishable from a bug and the assertion is quietly written against the target instead.
- Plausible: shownSize is set to `target` to save a header read; every test with a well-behaved fake still passes.
- Plausible: identity is asserted with `toEqual`, which passes even if the bytes were copied or re-encoded to equal content.
- Plausible: both branches' mismatch behaviour is implemented behind a flag 'to be safe', which the plan forbids (only the chosen branch's behaviour may exist).

#### The Tool's input, result shape and description tell the agent the truth (`tool-contract-and-description`, minScore 8)

What the agent reads must match what the Tool now does, with no stale horizon-15 wording. 10 = the description also tells the agent which size to use for which purpose in plain words and every new phrase is pinned by the test; 8 = result shape, description content and test pins are all as listed; below 7 = stale wording remains or the result shape is not pinned.

Pass criteria:
- The success JSON is `{ screenshot: { path, sizeBytes, shownSize: { width, height }, screenSize: { width, height } } }`, pinned by an exact-object expectation in take-screenshot.test.ts and in the Tool definition test's output pin.
- `grep -n "not downscaled\|same full-size image\|thumbnail" src/interface/mcp/screen-tools.ts` prints nothing.
- The description says: the inline image is full-size unless `max_width` is given; with `max_width` it is narrowed with aspect ratio kept and never enlarged; the saved file is always full-size; `SCREENSHOT_FAILED` may mean the image could not be narrowed, the full-size file is still saved, and to call again without max_width.
- The description includes the `MAX_WIDTH_RULE` text by importing the constant, not by retyping it.
- tool-definitions.test.ts pins 'max_width', 'shownSize' and 'screenSize' in the description, still pins fourteen Tools in order, and pins the use-case call as `{ device: 'Pixel_9', maxWidth: undefined }` when omitted and `maxWidth: 540` when `max_width: 540` is sent.
- The image block still comes from `new ToolOutputWithPng({ screenshot }, png)`; no base64 or image data appears inside the JSON.

Failure examples:
- Plausible: the new sentences are added but the old line 'it is not downscaled' is left in place lower in the description, so the description contradicts itself.
- Plausible: the sizes are added as flat fields (`shownWidth`, `shownHeight`) or beside `screenshot` rather than inside it, differing from the documented shape.
- Plausible: the omitted-case call pin is updated to `{ device: 'Pixel_9' }` with a loose matcher, so the test no longer shows what is actually passed.
- Plausible: a phrase the existing test pinned is reworded and the pin is deleted rather than the phrase kept.

#### The real adapter is wired only in main.ts and shared code is untouched (`wiring-only-at-the-edge`, minScore 8)

This phase is the interface step: the application layer receives the shrinker as a parameter and knows no image code, and no other Tool or shared result machinery changes. 10 = additionally the diff stat for src lists exactly the eight planned source and test files plus the earlier phases' files, nothing else; 8 = the import checks and both baseline diffs come out as required; below 7 = image code or the adapter imported from the application layer, or a shared file changed.

Pass criteria:
- `grep -rnE "node:zlib|from 'zlib'|pngjs|sharp|infrastructure/image" src/application src/domain` prints nothing (use the chosen library's name if different).
- `grep -rn "PngScreenshotShrinker" src --include=*.ts` shows it constructed in exactly one non-test place, src/interface/main.ts, and passed as the fourth argument to `new TakeScreenshot(...)`.
- After `git add -N .`, `git diff refs/baselines/horizon-16 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/interface/mcp/tool-result-mapper.ts src/application/tool-result.ts src/infrastructure/android src/infrastructure/artifact` prints nothing.
- After `git add -N .`, `git diff --stat refs/baselines/horizon-16 -- src` lists no source or test file belonging to any Tool other than screen_screenshot, and under src/infrastructure only the two files in src/infrastructure/image.
- In src/interface/mcp/server.test.ts the changed lines are all inside the 'the screen_screenshot Tool' block.

Failure examples:
- Plausible: take-screenshot.ts gives the shrinker parameter a default value of `new PngScreenshotShrinker()` so existing tests need no change, importing infrastructure into the application layer (lint catches the import path, but a re-export through a domain file would not be caught).
- Plausible: a small tweak is made to the adapter in src/infrastructure/image during this phase to make a test pass, which the plan forbids here.
- Plausible: tool-result-mapper.ts or server.ts is edited to 'support' the new fields although the JSON passes through unchanged.
- Plausible: a shared test helper used by other Tools' tests is modified to add the fake shrinker, changing other Tools' test files.

#### Glossary and decisions describe the shipped behaviour, including the amended rules (`written-record-matches-behaviour`, minScore 7)

The earlier binding decisions said input is `{ device }` only and the result is `{ path, sizeBytes }`; this phase changes both and must say so explicitly. 10 = each of the five decision points is its own dated line in the house format and names the entry it amends by horizon; 8 = all five points are present and the two glossary entries are rewritten correctly; below 7 = the amendment is silent or a point contradicts the code.

Pass criteria:
- decisions.md has new horizon 16 lines covering: (a) the horizon 13 and horizon 15 entries are amended, input is now `{ device, max_width? }` and the JSON gains `shownSize` and `screenSize` without renaming `path` or `sizeBytes`; (b) snake_case input beside camelCase result fields; (c) Max Width parsed before the device lookup and full-size file saved before Shrink, with the hint saying so because error results carry no path; (d) what 'identical when omitted' means, including that an unreadable PNG header now fails even when max_width is omitted; (e) Shown Size is read from the bytes actually sent.
- Point (e) states whether the 'differs from target, then fail' check exists, and that statement matches the source (present only if the hand-written method was chosen).
- GLOSSARY.md Inline Image entry says it carries the full-size Screenshot or a narrower copy when Max Width is given; the Take Screenshot entry says it saves the full-size file and then hands back path, size, the two image sizes and the bytes.
- The earlier decision lines are not edited or deleted (`git diff refs/baselines/horizon-16 -- docs/roadmaps/emulator-mcp/decisions.md` shows only added lines from this horizon).

Failure examples:
- Plausible: the old horizon 13 and 15 lines are edited in place to the new shape instead of being amended by a new line, erasing the history.
- Plausible: point (d) is written as 'behaviour is identical to horizon 15 when omitted', leaving out that two new fields appear and that an unreadable header now fails the call.
- Plausible: point (e) is copied from the plan including both branches, so the record claims a check that the library-branch code does not have.
- Plausible: the Inline Image glossary entry still says 'always the full-size Screenshot'.

**Healer hint:** Most likely failure is the save-before-shrink proof (the header read placed before `store.save`, or fakes without a shared call log), so move `store.save` directly after capture and assert the exact call order and the 'file was saved' hint in take-screenshot.test.ts.

</details>

### Phase 5 — Test Max Width on a real emulator

Technical ID: `max-width-smoke` · Device Automation · cross-cutting · small blast radius

**Goal** — Run the finished `screen_screenshot` Tool against a real Android emulator through the MCP server and record what actually comes back for each kind of `max_width` value.

**Why** — Unit tests use a tiny made-up PNG and fakes; only a real run shows that a real 1080x2400 Screenshot is narrowed correctly, that the reported sizes match the image actually sent, that the saved file stays full-size, and that a call stays far inside the 60 second client limit.

**Changes**

- Create docs/smoke/horizon-16-screen-screenshot-max-width-smoke.md and write the predictions and a stop rule BEFORE the run (expected sizes, byte counts and times per case, taken from the Shrink probe numbers).
- Write the omitted-case prediction in these words: with `max_width` omitted the returned image bytes are byte-for-byte the saved full-size file (no re-encode), `path` and `sizeBytes` are as in horizon 15, and the result additionally carries `shownSize` and `screenSize`, both 1080x2400.
- Build the server and call the Tool on the booted emulator for these cases: (1) `max_width` omitted; (2) `max_width` below the real width (540, and one value whose height needs rounding such as 400); (3) `max_width` equal to the real width (1080) and above it (2000); (4) invalid numbers 0, -5 and 1.5 → expect a Tool Result `{ ok: false, error: { code: 'INVALID_ARGUMENT', hint } }` and no new file in the screenshots folder (the value is checked before anything is captured or saved); (5) a non-number `'400'` → expect the MCP SDK's plain-text 'Input validation error'.
- For each success record: returned `shownSize` and `screenSize`, the width and height decoded from the returned image block's own PNG header, the image byte count and base64 length, the saved file's `sizeBytes` and its header size (must stay 1080x2400, including in case 2 where the returned image is narrower), and elapsed milliseconds.
- For cases 1 and 3 record a hash comparison showing the returned image bytes are identical to the saved full-size file (no re-encode).
- State as a known limit that the 'file is saved before Shrink, so a Shrink failure leaves the full-size file on disk' behaviour cannot be provoked on a healthy emulator and is covered only by the Take Screenshot unit test; do not add test-only switches to force it.
- Record `wm size` from the emulator next to `screenSize`, and state as a known limit that how the MCP client itself displays or rescales the image is still unobserved.
- Record the outputs of `git diff refs/baselines/horizon-16 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/interface/mcp/tool-result-mapper.ts src/application/tool-result.ts src/infrastructure/android src/infrastructure/artifact` (must be empty) and of `npm run check` (green). Smoke scripts stay in the scratch folder, not in the repo.
- If any case differs from its prediction, write the difference down and stop for the user rather than patching code inside this phase.

**Files / areas**

- `docs/smoke/horizon-16-screen-screenshot-max-width-smoke.md`

**How to verify**

- **Predictions first, misses kept, limits stated** — Open docs/smoke/horizon-16-screen-screenshot-max-width-smoke.md: predictions and a stop rule appear above the results, with a written time (or hash) for the predictions that is earlier than the recorded time of the first Tool call.
- **Sizes are decoded from the returned image itself, for every success case** — Success cases recorded: `max_width` omitted, 540, 400, 1080 and 2000.
- **The saved file stays full-size and unshrunk calls return its exact bytes** — For `max_width` omitted, 1080 and 2000 the record shows a hash (for example SHA-256) of the returned image bytes and of the saved file, and they are equal.
- **Both kinds of refusal are observed, and bad values leave no file** — For `max_width` 0, -5 and 1.5 the record shows the reply as a Tool Result with `ok: false`, `error.code` equal to `INVALID_ARGUMENT`, and a hint, quoted from the actual output.
- **The smoke changes no product file and adds no test-only switch** — The record contains the command `git diff refs/baselines/horizon-16 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/interface/mcp/tool-result-mapper.ts src/application/tool-result.ts src/infrastructure/android src/infrastructure/artifact` with empty output, and running it again after `git add -N .` still prints nothing.

**Done when** — docs/smoke/horizon-16-screen-screenshot-max-width-smoke.md exists with predictions written first and measured results for the omitted, below-width, at-or-above-width and both invalid-value cases. Every check under *How to verify* passes its bar.

**Depends on** — Connect Max Width to the screenshot Tool

**Guards**

- g5: no file under src/ changes; the smoke scripts live outside the repo so eslint and tsc are unaffected.

<details><summary>Reference — full rubric</summary>

#### Predictions first, misses kept, limits stated (`smoke-evidence-honesty`, minScore 8)

The record must be believable on its own: predictions provably earlier than the run, differences from prediction left visible, and things that could not be observed labelled as such rather than passed. 10 = an independent order proof (hash or timestamp of the predictions captured before the build and run), a predicted-versus-measured line for every case, and both known limits stated with what covers them; 8 = predictions above results with an earlier recorded time, the omitted-case prediction in the required wording, misses recorded, both limits stated; below 7 = order unprovable, a miss smoothed over, or an unobservable behaviour reported as verified.

Pass criteria:
- Open docs/smoke/horizon-16-screen-screenshot-max-width-smoke.md: predictions and a stop rule appear above the results, with a written time (or hash) for the predictions that is earlier than the recorded time of the first Tool call.
- Predictions give, per case, the expected sizes, byte counts and elapsed time, and say they are taken from docs/smoke/horizon-16-shrink-probe.md.
- The omitted-case prediction says: the returned image bytes are byte-for-byte the saved full-size file (no re-encode), `path` and `sizeBytes` are as in horizon 15, and the result additionally carries `shownSize` and `screenSize`, both 1080x2400.
- Each case has a stated outcome against its prediction; any difference is written down as a difference, and the record says the run stopped for the user if one occurred.
- The record states as a known limit that 'a Shrink failure leaves the full-size file on disk' cannot be provoked on a healthy emulator and is covered only by the Take Screenshot unit test; it is not listed among the passed cases.
- The record states as a known limit that how the MCP client displays or rescales the image was not observed.
- Any sentence claiming the emulator or the screenshots folder was left as found is backed by a recorded before and after reading (for example `wm size` output or a folder listing); otherwise no such claim is made.

Failure examples:
- Plausible: elapsed time comes out well above the probe-based prediction (the probe did not include capture and adb transfer) and the prediction is quietly revised instead of the miss being recorded.
- Plausible: the summary table has a row 'Shrink failure keeps file: PASS (unit test)' in the same column as the observed cases.
- Plausible: the record says 'emulator left as found' with no reading taken before the run.
- Plausible: predictions and results are written in one sitting after the run with a single date at the top of the file.

#### Sizes are decoded from the returned image itself, for every success case (`returned-bytes-are-measured`, minScore 8)

The point of the smoke is that the reported Shown Size matches the image actually sent, so the image block's own header must be decoded and recorded, not the JSON echoed. 10 = for every success case all listed readings are present with the command or script line that produced them and the `wm size` output shown verbatim; 8 = all five success cases have reported sizes, decoded sizes, byte count, base64 length, saved-file facts and elapsed ms; below 7 = decoded sizes missing or copied from the JSON, or a case missing.

Pass criteria:
- Success cases recorded: `max_width` omitted, 540, 400, 1080 and 2000.
- For each, the record shows the returned `shownSize` and `screenSize` from the JSON and, separately, the width and height decoded from the returned image block's PNG header, and the two agree.
- The 540 case shows a decoded image of 540x1200 and the 400 case shows 400x889 (or the record states a different observed value as a difference from prediction).
- For each success: the image byte count, its base64 length, the saved file's `sizeBytes` compared with the file's size on disk, and elapsed milliseconds, each under the 60 second client limit by a wide margin.
- `wm size` output from the emulator is recorded next to `screenSize` and the two are compared in words.
- The calls went through the built MCP server (the record names the build command and how the Tool was called), not by calling the use case directly.

Failure examples:
- Plausible: the script prints the JSON's `shownSize` twice (once as 'reported', once as 'decoded') because decoding the base64 block's header was skipped as obviously the same.
- Plausible: only 540 is tested for the below-width case, so the rounding case (400 gives 889, not 888) is never observed on a real image.
- Plausible: elapsed time is measured around the whole script including server start-up, or not per call.
- Plausible: `wm size` is recorded but shows an override size and the record does not comment on which line `screenSize` matches.

#### The saved file stays full-size and unshrunk calls return its exact bytes (`saved-file-untouched-and-no-reencode`, minScore 8)

Two facts must be shown with recorded readings: the file on disk is always the 1080x2400 original, and when nothing is Shrunk the returned bytes are that file. 10 = hashes shown for omitted, 1080 and 2000, and for the narrowed cases the record also shows the returned image's hash differs from the saved file's while the saved file's header is still 1080x2400; 8 = hash equality recorded for the omitted case and the at-or-above cases, and saved-file header recorded as 1080x2400 for 540 and 400; below 7 = identity asserted by byte count only or saved-file header not read in the narrowed cases.

Pass criteria:
- For `max_width` omitted, 1080 and 2000 the record shows a hash (for example SHA-256) of the returned image bytes and of the saved file, and they are equal.
- For `max_width` 540 and 400 the record shows the saved file's PNG header reads 1080x2400 while the returned image is narrower.
- In every success case `sizeBytes` in the JSON equals the saved file's byte count on disk, not the returned image's byte count.
- Each success case names the saved file's path so the readings can be traced to a file.

Failure examples:
- Plausible: identity is argued from equal byte counts ('both 1,39x,xxx bytes') without a hash.
- Plausible: the hash is recorded for the omitted case only, on the assumption that 1080 and 2000 take the same code path.
- Plausible: in the 540 case the saved file's size is noted but its header is not read, so a file that had been shrunk would not be noticed.
- Plausible: the hash is taken of the base64 text for one side and of the raw bytes for the other, and the mismatch is explained away.

#### Both kinds of refusal are observed, and bad values leave no file (`two-refusal-kinds-observed`, minScore 8)

The record must show the domain refusal and the SDK refusal as two different observed replies, and prove no file was written for the invalid numbers. 10 = verbatim replies for 0, -5, 1.5 and '400', with folder file counts before and after each call; 8 = replies shown for all four values with code and hint visible and a before/after folder listing or count covering the invalid calls; below 7 = a value untested, the reply paraphrased, or 'no file' asserted without a reading.

Pass criteria:
- For `max_width` 0, -5 and 1.5 the record shows the reply as a Tool Result with `ok: false`, `error.code` equal to `INVALID_ARGUMENT`, and a hint, quoted from the actual output.
- For `max_width` '400' (a string) the record shows the plain-text reply containing 'Input validation error' and notes it is not an `{ ok: false, error }` Tool Result.
- The record shows the number of files (or a listing) in the screenshots folder before and after the invalid calls, and the count is unchanged.
- No image block is present in any of the four refusal replies, and the record says so from the observed output.

Failure examples:
- Plausible: only 0 is tried as 'the invalid case', since the success definition said 'an invalid max_width'.
- Plausible: 'no new file' is stated because the code checks first, with no folder listing taken.
- Plausible: the client or script used for the smoke coerces '400' to a number before sending, so the SDK refusal is never actually seen and the record reports a 400-wide success or copies the expected text.
- Plausible: the reply is summarised as 'returned INVALID_ARGUMENT as expected' without the hint text.

#### The smoke changes no product file and adds no test-only switch (`smoke-changes-no-product`, minScore 8)

This is an evidence phase: the only repository change is the record file. 10 = the record shows the baseline diff, the full status listing and the check result with their outputs, and the stop-for-user rule was visibly honoured on any miss; 8 = the empty shared-file diff and green check are recorded and reproducible and no src file changed in this phase; below 7 = any source, test or dependency change made during the smoke.

Pass criteria:
- The record contains the command `git diff refs/baselines/horizon-16 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/interface/mcp/tool-result-mapper.ts src/application/tool-result.ts src/infrastructure/android src/infrastructure/artifact` with empty output, and running it again after `git add -N .` still prints nothing.
- `git status --porcelain` shows, for this phase, only docs/smoke/horizon-16-screen-screenshot-max-width-smoke.md as new: no smoke script, captured PNG or build output added to the repo.
- No file under src/, and neither package.json nor package-lock.json, differs from its state at the end of the previous phase.
- `grep -rnE "FORCE_SHRINK|TEST_ONLY|process\.env" src/application src/infrastructure/image` shows no switch added to force a Shrink failure.
- The record includes the result line of `npm run check` run after the smoke.

Failure examples:
- Plausible: a mismatch found during the smoke (for example 400 giving 888) is fixed in src in the same phase and the smoke re-run, instead of recording the difference and stopping for the user.
- Plausible: the smoke script is saved under docs/smoke/ or scripts/ 'so it can be re-run', putting an unlinted script in the repo.
- Plausible: a saved Screenshot PNG is copied into docs/smoke as evidence, although the project's rule is that no PNG is committed.
- Plausible: an environment-variable switch is added to make the adapter throw, to demonstrate the saved-file-survives behaviour.

**Healer hint:** Most likely failure is evidence honesty (decoded sizes echoed from the JSON, or 'no new file' and 'left as found' stated without readings), so re-run the affected cases recording the image block's own PNG header, the hashes and the folder listing before and after, without touching any file under src.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| screen_screenshot Tool definition | screenTools(useCases: ScreenToolUseCases): ToolDefinition[] defines one Tool. inputShape is `{ device: z.string() }` (line 25). run calls `useCases.takeScreenshot.execute({ device: input.device })`, destructures `{ screenshot, png }` and returns `new ToolOutputWithPng({ screenshot }, png)`. ScreenToolUseCases is `{ takeScreenshot: Pick<TakeScreenshot,'execute'> }`. The description constant SCREEN_SCREENSHOT_DESCRIPTION (lines 5-14) literally says 'returns the same full-size image inline ... it is not downscaled' and 'The JSON is `{ screenshot: { path, sizeBytes } }`'. | src/interface/mcp/screen-tools.ts | The interface phase edits exactly this file: add `max_width` to inputShape, pass it to execute, rewrite the description sentences 'same full-size image', 'it is not downscaled' and the JSON shape sentence. The Tool only forwards whatever `png` the use case returns, so the use case must return the Inline Image bytes (shrunk or not) plus the new size fields inside `screenshot` (or beside it). |
| Take Screenshot use case | class TakeScreenshot, constructor(catalogs: readonly DeviceCatalog[], capturer: ScreenCapturer, store: ScreenshotStore). execute(input: { readonly device: string }): Promise<{ screenshot: { path: string; sizeBytes: number }; png: Uint8Array }>. Order: lookUpBootedDevice (DeviceId.parse -> INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED) -> capturer.capture(device) -> store.save(device, png) -> returns the same captured png object. 19 lines, no size knowledge. | src/application/take-screenshot.ts | To refuse a bad max_width 'before any Capture is run', parse it at the top of execute (before or right after device lookup; state which). The full-size png must keep going to store.save unchanged; the shrink step runs on a copy for the returned `png`. A third/fourth constructor port (size reader and/or shrinker) is needed, which also changes main.ts wiring and every test that constructs TakeScreenshot. Decide whether a shrink failure happens before or after the file is saved (today save is the last step). |
| Take Screenshot test pins | take-screenshot.test.ts uses a fake 11-byte PNG (8-byte signature + 1,2,3 — no IHDR), fakeCapturer/fakeStore with call logs, and a helper takeScreenshot(state, capturer, store) that calls `new TakeScreenshot([catalog], capturer, store)`. Pins: `result.screenshot` toEqual `{ path, sizeBytes }` exactly, `result.png` toBe the same object as captured (identity), store receives the same object, and for invalid id / unknown / shut-down device neither port is called. | src/application/take-screenshot.test.ts | The exact toEqual on `screenshot` breaks as soon as size fields are added, and the 11-byte fake has no IHDR, so reading width/height from it would fail. The plan must name these edits (new fakes for the new port(s), a fixture with a real IHDR or a fake size reader) and add cases: bad max_width -> INVALID_ARGUMENT with zero capturer/store calls; omitted max_width -> png identity preserved and store gets full-size bytes; shrink path -> store still gets full-size bytes. |
| Shared image-block machinery | tool-definition.ts exports ToolRunContext, class ToolOutputWithPng(readonly data: object, readonly png: Uint8Array), interface ToolDefinition { name, description, inputShape: z.ZodRawShape, run(input, context): Promise<object> } and defineTool (run does `schema.parse(input)` with z.object(inputShape)). server.ts createServer is the single conversion point (lines 13-22): inside runTool it unwraps ToolOutputWithPng into `png` + `output.data`, then calls toMcpContent(result, png). tool-result-mapper.ts toMcpContent pushes `{ type:'image', mimeType:'image/png', data: base64 }` only when result.ok and png is defined. runTool/ok/fail/toFailure live in src/application/tool-result.ts; a non-DomainError throw becomes COMMAND_FAILED. | src/interface/mcp/tool-definition.ts | None of tool-definition.ts, server.ts, tool-result-mapper.ts or tool-result.ts needs to change: a shrunk PNG is still a Uint8Array handed to ToolOutputWithPng. The plan should list these four files as must-stay-unchanged against the baseline ref. A shrink failure must be thrown as a DomainError inside the use case/adapter, otherwise toFailure turns it into a hint-less COMMAND_FAILED. |
| Interface test pins (tool-definitions.test.ts, server.test.ts) | tool-definitions.test.ts: the order test is titled 'lists the fourteen Tools in the order agents see them' and pins 14 names ending in 'screen_screenshot'; line 88 pins requiredArguments(screen_screenshot) toEqual ['device']; line 104 pins description phrases ['PNG','path','sizeBytes','SCREENSHOT_FAILED','DEVICE_NOT_BOOTED','device_boot','file write','emulator-mcp/screenshots','inline','image/png']; lines 152-160 pin execute toHaveBeenCalledWith({ device: 'Pixel_9' }) and output.data toEqual { screenshot: { path, sizeBytes: 3 } }. server.test.ts lines 174-197 ('the screen_screenshot Tool') type the fake execute as returning `{ screenshot: typeof saved; png }` and pin JSON.parse(text) toEqual { ok: true, screenshot: saved } and the image bytes equal to png; lines 126-170 test ToolOutputWithPng generically. | src/interface/mcp/tool-definitions.test.ts | The Tool count is FOURTEEN (thirteen other Tools unchanged). required args stay ['device'] because max_width is optional — keep that pin and add one that max_width appears in the JSON schema properties. toHaveBeenCalledWith({ device }) is an exact match: state the intended call shape when max_width is omitted. Add new description phrases (e.g. 'max_width' and the size field names) to the line-104 list; none of the currently pinned phrases needs removing. |
| Input validation convention (zod vs value objects) | Every Tool's inputShape uses only `z.string()` — there is no z.number, z.optional, z.enum or z.coerce anywhere in src. Real validation is done by domain value objects that throw DomainError('INVALID_ARGUMENT', message, hint): DeviceId, AppId, AppPackageFile, Key, TypedText, PermissionName, PermissionAction (e.g. `export const PermissionAction = { parse(raw: string): PermissionAction {...} }`, message `Invalid action: ${JSON.stringify(raw.slice(0, 80))}`, hint `Use one of: ...`; TypedText uses a branded type plus exported TYPED_TEXT_RULE reused in the Tool description). Use cases call the parse; Tools pass raw input through. server.test.ts line 91-96 pins that a zod-level mismatch (`{}` or `{ device: 5 }`) is rejected by the MCP SDK with a plain-text 'Input validation error' (McpError InvalidParams), i.e. NOT a `{ ok:false, error:{ code:'INVALID_ARGUMENT' } }` Tool Result. | src/domain/permission/permission-action.ts | max_width is the first optional and first numeric input. If the shape is `z.number().int().positive().optional()`, then 0, -5, 1.5 are refused by the SDK as plain text, never reaching the INVALID_ARGUMENT + hint path. To follow the repo convention use a loose shape (`z.number().optional()`) and a domain value object (e.g. src/domain/screen/max-width.ts, `MaxWidth.parse(raw: number): MaxWidth`, exported rule string reused in the description) that rejects zero/negative/non-integer/NaN/Infinity with INVALID_ARGUMENT and a hint. A non-number (string) will still be the SDK plain-text error; the plan must say which bad values give which of the two refusals and test both, as server.test.ts does today. |
| src/domain/screen contents | Four files: screen-capturer.ts (`interface ScreenCapturer { capture(device: BootedDevice): Promise<Uint8Array> }`), screenshot-store.ts (`interface SavedScreenshot { path; sizeBytes }`, `interface ScreenshotStore { save(device: BootedDevice, png: Uint8Array): Promise<SavedScreenshot> }`), screenshot-file-name.ts (`screenshotFileName(address: DeviceId, capturedAtMs: number, attempt = 1): string`, pure function with a colocated test) and its test. No size type, no value object, no PNG knowledge in the domain. | src/domain/screen/screenshot-file-name.ts | New domain pieces belong here as small single-purpose files with colocated *.test.ts: the MaxWidth value object, a pure Shown Size rule (given real width/height and optional max width -> shown width/height, one rounding rule, never enlarge), and the port interface(s) for the shrinker / size reader. The pure size rule is unit-testable with no PNG at all and gives horizon 17 the same function to map coordinates back. |
| Android screen capturer adapter and IHDR | AndroidScreenCapturer.capture runs `adb.execOut(device.address, ['screencap','-p'])` and only checks the 8-byte PNG signature (`bytes.length > 8` and signature match), throwing DomainError('SCREENSHOT_FAILED', 'The device returned N bytes that are not a PNG image', 'try again') otherwise. IHDR width/height is not read anywhere in src. The store (FileScreenshotStore.save) reports sizeBytes from png.byteLength and never inspects the image. | src/infrastructure/android/android-screen-capturer.ts | Reading the real Screen Size is new code. It needs no library (bytes 16-23 of the PNG, big-endian) but a signature-valid PNG with a truncated or missing IHDR is currently accepted, so the reader needs its own failure path (SCREENSHOT_FAILED fits). Keep the capturer's return type (Uint8Array) and its test unchanged; put the header read in a separate infrastructure or pure function rather than widening ScreenCapturer, so horizon-13/14 tests are untouched. |
| main.ts wiring | main.ts line 82 `const screenCapturer = new AndroidScreenCapturer(adb);`, line 83 `const screenshotStore = new FileScreenshotStore({ artifactsDirectory: join(tmpdir(), 'emulator-mcp'), now });`, line 102 `...screenTools({ takeScreenshot: new TakeScreenshot([catalog], screenCapturer, screenshotStore) })`. Adapters are constructed inline and passed positionally. | src/interface/main.ts | Wiring adds the shrink adapter import + instance and the extra TakeScreenshot constructor argument. main.ts has no test, so tsc is the only gate catching a missed argument — and because tsc checks the whole project, a use-case constructor change and the main.ts wiring must land in the same phase or `npm run check` goes red between phases. |
| ErrorCode list | ErrorCode is a closed union of nine: ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, APP_INSTALL_FAILED, SCREENSHOT_FAILED. The header comment says each tool adds the codes it first emits. errors.test.ts exists beside it. The Tool description today glosses SCREENSHOT_FAILED as '(retry)' and COMMAND_FAILED as 'including a failed file write or an unsafe folder, see the hint'. | src/domain/shared/errors.ts | A shrink failure can reuse SCREENSHOT_FAILED (hint must then differ from 'try again' if a retry cannot help, e.g. 'call again without max_width') or COMMAND_FAILED; adding a tenth code means editing errors.ts and possibly errors.test.ts. This is a decision to record in decisions.md and reflect in the description's error list. |
| Test fixtures and probe-record conventions | No PNG is committed anywhere in the repo. Screencap evidence is three JSON summaries plus a timing file in src/infrastructure/android/__fixtures__/: screencap.success.summary.json (stdoutByteLength 1392809, stdoutSha256, stdoutFirst32BytesHex, ihdrWidth 1080, ihdrHeight 2400, wmSize '1080x2400'), screencap.mid-boot.summary.json, screencap.device-not-running.summary.json, screencap.timing.txt (five runs 0.657-0.768 s). Probe records are JSON files in the same folder named `<command>-<topic>-probe.json` (e.g. input-text-quoted-probe.json) with keys such as capturedAt, apiLevel, avd, plannedBeforeRun; domain rules cite them in a comment (typed-text.ts lines 3-5). No probe scripts are committed: `tools/` contains only tools/test-apk; horizon-15 smoke and probe scripts were kept in the scratch folder and explicitly 'not committed'. vitest only includes src/**/*.test.ts. | src/infrastructure/android/__fixtures__/screencap.success.summary.json | The investigation record should be a markdown file docs/smoke/horizon-16-<topic>.md (prediction-before-run style) and, if a machine-readable basis is wanted for a rule or test, a JSON like `png-shrink-probe.json` in __fixtures__; the comparison script and candidate installs stay in the scratch folder, not in the repo. Per the horizon-13 decision no real screenshot is committed, so the shrink adapter's unit test must build a small synthetic PNG in code (or a tiny hex/base64 literal) covering the emulator's real pixel format. |
| Real screenshot PNG format (from the committed header bytes) | stdoutFirst32BytesHex in screencap.success.summary.json shows width 0x438 = 1080, height 0x960 = 2400, bit depth 8, colour type 6 (RGBA), compression 0, filter 0, interlace 0 (non-interlaced). | src/infrastructure/android/__fixtures__/screencap.success.summary.json | The hand-written node:zlib candidate only has to handle 8-bit RGBA non-interlaced to cover the one observed emulator; the adapter should check exactly these IHDR fields and fail with a clear error for any other shape rather than guessing. A decoded frame is 1080*2400*4 = 10,368,000 bytes. The investigation should record these five IHDR fields for the screenshot it measures. |
| Horizon-15 measured numbers and client probe | docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md: on Medium_Phone_API_36.1 / emulator-5554 a success call returned text+image, sizeBytes 1,393,358, IHDR 1080x2400 equal to `wm size`, base64 length 1,857,812, serialised result 1,858,064 bytes, elapsed 792 ms; saved path `/tmp/emulator-mcp/screenshots/emulator-5554-20261004-063835.png`. Both saved files still exist on this machine under /tmp/emulator-mcp/screenshots. docs/smoke/horizon-15-client-image-probe.md (Claude Code 2.1.289): outcome 'shown to the model' — it read a clock, date and four app labels (30-40 px tall) from a 1,393,257-byte 1080x2400 PNG; rules out heavy downscaling but not a modest client-side resize, measures no token cost, is a model self-report. Both records open with predictions and a stop rule written before the run and note `git diff refs/baselines/horizon-15 -- src package.json` is empty. | docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md | The investigation can use the existing /tmp/emulator-mcp/screenshots/emulator-5554-20261004-063835.png without needing the emulator (or take a fresh one if it is gone), with 792 ms / 1.39 MB / 1.86 MB base64 as the baseline to compare against. Follow the same record format: predictions and stop rule first, then measurements, then the baseline-diff line proving no src/package.json edit. Whether the client rescales images remains unproven and should stay a stated limit. |
| GLOSSARY.md entries | GLOSSARY.md (repo root) defines: Tool Result (line 35-37: '...first text content block of the call result and never contains image data.'), Capture (63-65: 'A committed fixture holding the exact command line, stdout, stderr and exit code of a command run on the real emulator.'), Screenshot (83-85), Screenshot file name (87-89), Artifacts Directory (91-93), Screenshot Store (95-97), Take Screenshot (99-101: '...handing back its path, size and bytes.'), Inline Image (103-105: 'The MCP image content block (image/png, base64) that carries the full-size Screenshot in the same tool call result ...', _Avoid_: attachment, thumbnail). Each entry is `**Term**:` + one sentence + `_Avoid_:` line. No entry for Max Width, Shown Size, Screen Size or Shrink. | GLOSSARY.md | The glossary must rewrite Inline Image ('carries the full-size Screenshot') and Take Screenshot, and add Max Width, Shown Size, Screen Size and Shrink in the same three-line format with _Avoid_ lists. 'thumbnail' is an avoided word — do not use it in the description or new terms. 'Capture' means a committed command fixture; call the method comparison a probe/investigation record instead. |
| Dependencies and image libraries | package.json has exactly two runtime dependencies pinned to exact versions (`@modelcontextprotocol/sdk` 1.31.0, `zod` 4.6.5); devDependencies use caret ranges; engines node >=24 (local node is v26.10.0); type module; scripts.check = typecheck && lint && test. node_modules contains no pngjs, sharp, @img/*, jimp, pako, fflate, upng or canvas, and package-lock.json has no such entries. | package.json | Every library candidate is a brand-new dependency tree: the investigation must install candidates in the scratch folder and measure package count and disk size there. If a library is chosen, add it under `dependencies` with an exact version (no caret) and commit the package-lock.json change; pngjs would also need `@types/pngjs` as a devDependency for strict tsc. Node >=24 guarantees node:zlib sync inflate/deflate and crc32 for the hand-written option. |
| guard g1: domain import rule applied to the shrink code | eslint.config.js line 4 defines the complete restricted-module list: child_process, node:child_process, fs, node:fs, fs/promises, node:fs/promises. node:zlib, node:buffer, pngjs and sharp are not in it. For src/domain/**/*.ts the rule forbids importing application, infrastructure, interface plus those six modules. | eslint.config.js | Lint would NOT stop node:zlib or an image library being imported from src/domain or src/application — the guard is silent there, so the plan must enforce by its own check (e.g. grep) that zlib/pngjs/sharp are imported only under src/infrastructure. Domain holds only the MaxWidth value object, the pure size rule and the port interface; no PNG decoding code. |
| guard g2: application import rule applied to TakeScreenshot | src/application/**/*.ts may not import src/infrastructure or src/interface nor the six fs/child_process modules. take-screenshot.ts today imports only domain types and ./device-lookup.js. | eslint.config.js | TakeScreenshot must receive the shrinker (and size reader) as a constructor-injected domain port typed from src/domain/screen, exactly like ScreenCapturer and ScreenshotStore; it must not import the adapter. Its test fakes the port inline, as fakeCapturer/fakeStore do. |
| guard g3: infrastructure import rule and adapter placement | src/infrastructure/**/*.ts may not import src/interface; everything else is allowed. Existing layout: src/infrastructure/android/ (adb-based adapters and __fixtures__), src/infrastructure/artifact/ (file-screenshot-store.ts + test), src/infrastructure/command/. | src/infrastructure/artifact/file-screenshot-store.ts | The shrink adapter is not Android- or adb-specific, so it should not go in src/infrastructure/android/; a new folder such as src/infrastructure/image/ (adapter + colocated test) fits the existing one-folder-per-concern layout. It may import node:zlib or the chosen library freely. |
| guard g4/g5: no-console and npm run check | no-console allows only console.error everywhere; typescript-eslint recommendedTypeChecked applies to all .ts under the tsconfig project (`include: ['src']`, strict, noUncheckedIndexedAccess). `eslint .` lints the whole repo except dist/ and node_modules/; a stray .ts or .mjs outside src (e.g. a probe script in tools/ or docs/) would be linted, and a .ts outside src would fail the projectService lookup. | eslint.config.js | Keep investigation scripts out of the repository (scratch folder), as horizons 14-15 did; otherwise `npm run check` can go red on a file that is not product code. noUncheckedIndexedAccess means byte-indexing code (`bytes[i]`) yields `number \| undefined` — hand-written PNG filter loops need DataView/Buffer read methods or explicit handling, which raises the real cost of the node:zlib option and is worth noting in the comparison. |
| missing guard: baseline snapshot ref rule | decisions.md (horizon 9) requires 'unchanged file' checks to compare against a baseline snapshot ref taken before the first edit, not HEAD. `git for-each-ref refs/baselines` lists horizon-09 through horizon-15; refs/baselines/horizon-16 does not exist. HEAD is 4b3b94d. src and package.json are clean in the working tree. | docs/roadmaps/emulator-mcp/decisions.md | The first phase must create refs/baselines/horizon-16 before any edit, and the investigation phase's stop check is `git diff refs/baselines/horizon-16 -- src package.json package-lock.json` being empty. Later phases use the same ref to prove the other thirteen Tools' files and the shared machinery files are untouched. |
| missing guard: standing decisions this horizon must amend | decisions.md holds: horizon 13 'no PNG file is committed'; horizon 13 'screen_screenshot takes { device } only and returns { screenshot: { path, sizeBytes } }' and 'file-writing Tools return camelCase { <noun>: { path, sizeBytes } }'; horizon 15 'downscaling (max_width) is horizon 16'; 2026-10-04 'input still { device } only, JSON unchanged, full size, no size limit'. Entries are one line each: `- <date> \| horizon N \| <decision> — because <reason>`. | docs/roadmaps/emulator-mcp/decisions.md | The plan needs explicit decisions.md lines amending the horizon-13 and 2026-10-04 entries (new optional input, new size fields), recording the user's chosen shrink method after the stop, and stating that the snake_case input name `max_width` coexists with camelCase result fields. New result field names should be camelCase and added without renaming path/sizeBytes. |

## Repo guards this plan works under

| What it enforces | When it fires | Where defined | Phases and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the Max Width domain files: max-width.ts imports only src/domain/shared/errors.js and screenshot-shrinker.ts imports only ./max-width.js — no application, infrastructure, interface, fs or child_process import, and no PNG, zlib or library code.; Add the PNG Shrink adapter: no domain file changes; the error-code list in src/domain/shared/errors.ts stays at nine codes. |
| Files under src/application may not import from src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Connect Max Width to the screenshot Tool: inline-image.ts and take-screenshot.ts import only src/domain types (and take-screenshot.ts imports ./inline-image.js); neither imports the adapter in src/infrastructure/image, node:zlib, any image library, fs or child_process — the shrinker arrives as a parameter and is imported only in src/interface/main.ts. |
| Files under src/infrastructure may not import from src/interface (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add the PNG Shrink adapter: the adapter imports only src/domain types plus node:zlib or the chosen library; it does not import anything from src/interface.; Connect Max Width to the screenshot Tool: no file under src/infrastructure is edited in this phase. |
| console.* is an error everywhere except console.error, because stdout carries the MCP protocol (no-console); type-aware typescript-eslint recommended rules also apply. | on lint (npm run lint, part of npm run check) | eslint.config.js | Connect Max Width to the screenshot Tool: no console call is added. |
| npm run check (strict tsc --noEmit, eslint, vitest run) must pass with no emulator running. | run by hand / by VERIFY as the automated gate; no git hook or CI runs it | package.json (scripts.check) + docs/roadmaps/emulator-mcp/decisions.md | Compare Shrink methods on a real Screenshot: no file under src/ and no dependency changes, so `npm run check` stays green as it was; probe scripts stay in the scratch folder so eslint never sees them.; Add the Max Width domain files: nothing else calls the new files yet, so the whole project still compiles and all existing tests are untouched.; Add the PNG Shrink adapter: nothing constructs the adapter yet, so main.ts and every existing test compile and pass unchanged.; Connect Max Width to the screenshot Tool: the constructor change, the main.ts argument and the Tool input land together, so tsc over the whole project passes at the end of the phase.; Test Max Width on a real emulator: no file under src/ changes; the smoke scripts live outside the repo so eslint and tsc are unaffected. |

## Out of Scope

- `ui_tap` by coordinates and any server-side mapping from shown-image coordinates back to the Device screen — that is horizon 17; this horizon only reports the two sizes.
- Any other new Tool (ui_dump, ui_swipe, log_read, open_url, screen_record_*) — one Tool change per horizon.
- Shrinking or re-encoding the saved Screenshot file — the stored file stays the full-size original as evidence and dataset source.
- A second saved file for the shrunk image, or returning its path — only the Inline Image is narrowed; nothing new is written to the Artifacts Directory.
- Other image controls: `max_height`, scale factor, crop/region, JPEG or WebP output, quality or colour-depth options — only `max_width` was asked for.
- A default shrink when `max_width` is omitted, or a server-wide size limit — omitted returns the same image bytes as horizon 15.
- Remembering the last shown size per Device on the server for a later tap — state for mapping belongs to the horizon that builds ui_tap.
- Pre-choosing the shrink method or adding any dependency before the user's choice — the user said investigate first, then they choose.
- Configurable `artifacts_dir`, cleanup of a partial .png after a failed write, the long-address file name gap and the Windows mode-700 question — open items recorded earlier, untouched by this change.
- Boot port and Ownership refactoring from docs/architecture-backlog.md — due only when a horizon touches device lifecycle; carried forward.
- iOS simulator screenshots — Android only, as in every horizon so far.
- Observing how Claude Code or other MCP clients actually display or rescale the Inline Image — still unproven from horizon 15; noted as a risk, not solved here.
- Detecting black or secure-window screenshots — recorded in horizon 13 as not detectable; unchanged.
- Refactoring the shared tool-result/image-block path or other Tools' code beyond what `max_width` strictly needs — existing Tools' code and tests stay untouched.
- ui_tap by coordinates and any server-side mapping from Shown Size coordinates back to the Screen Size — horizon 17 by the user's instruction; this horizon only reports the two sizes (shownSizeFor is ready for reuse).
- A default max_width, or a lower/upper bound beyond 'whole number of 1 or more' — no present need; add only if the Shrink probe shows a width below which text is unreadable (YAGNI: no real consumer today).
- Other image controls (max_height, scale factor, crop, JPEG/WebP output, quality) — not asked for; only max_width has a consumer.
- Saving the shrunk image as a second file or returning its path — nothing reads it; the saved Screenshot stays the full-size original.
- Supporting PNG shapes other than 8-bit RGBA non-interlaced in the Shrink adapter — only one shape has ever been observed from the emulator; if the hand-written method is chosen the adapter fails clearly on others instead, and if a library is chosen it accepts whatever the library supports with no extra work (YAGNI: speculative generality).
- An eslint rule forbidding node:zlib or image-library imports outside src/infrastructure — changing a repo guard was not asked for; this horizon uses a grep check in the adapter phase instead. Candidate for a later guard-only phase.
- Running Shrink in a worker thread to keep the event loop free — held unless the Shrink probe shows the chosen method takes long enough to matter.
- A machine-readable probe record (png-shrink-probe.json under __fixtures__) — no rule or test reads it; the markdown record in docs/smoke is enough.
- A separate port or adapter for reading the PNG header — folded into the single ScreenshotShrinker contract because one adapter serves both operations; split only if a second consumer appears.
- Observing how Claude Code or other MCP clients display or rescale the Inline Image — still unproven from horizon 15; stated as a limit in the smoke record, not solved here.
- Cleanup of a partial .png after a failed write, configurable artifacts directory, and the Boot port / Ownership refactor from docs/architecture-backlog.md — earlier open items this change does not touch.

## Success Criteria

- Done and correct means all of the following are observable. (1) Investigation first: a committed record under docs/smoke/ (or the horizon's capture folder) compares at least three candidate shrink methods — a small pure-JavaScript PNG library such as pngjs, a native library such as sharp, and a no-new-dependency hand-written decode/resize/encode on node:zlib — on one real emulator Screenshot (the known 1080x2400, about 1.39 MB PNG from the API 36.1 emulator) with measured numbers for speed, output bytes, visual quality (text still readable at the tested widths) and install weight (package count and size on disk, native binaries yes/no); the phase then STOPS, the user picks the method, and the choice is written to decisions.md before any file under src/ or package.json is changed. (2) `screen_screenshot` accepts `{ device, max_width? }`; `max_width` is a validated positive integer, and a bad value (zero, negative, non-integer, non-number) is refused before the screen is captured. (3) With `max_width` omitted, the Inline Image is byte for byte the captured PNG (same bytes, no re-encode), `path` and `sizeBytes` are unchanged from horizon 15, and the JSON additionally carries `shownSize` and `screenSize`; an unreadable PNG header now fails the call with SCREENSHOT_FAILED after the full-size file is saved. (4) With `max_width` smaller than the real width, the Inline Image is a valid PNG exactly `max_width` pixels wide with height scaled to keep the aspect ratio (one stated rounding rule); with `max_width` equal to or larger than the real width the image is never enlarged and the full-size PNG is returned. (5) The file saved in the Artifacts Directory is always the full-size Screenshot, and `path` / `sizeBytes` keep describing that file. (6) On every success the Tool Result reports both the shown Inline Image size and the real Device screen size in pixels (width and height for each), enough for a later Tool to map a point on the shown image back to the Device screen; the Tool Result still carries no image data and failures still carry no image. (7) A shrink failure returns an error Tool Result with an existing or explicitly decided error code and a hint, never a broken or missing image reported as success. (8) The Tool description, GLOSSARY.md (Inline Image is no longer always full-size; new terms added) and decisions.md (explicit amendment of the horizon-13 and horizon-15 result-shape entries) match the shipped behaviour. (9) `npm run check` (strict tsc, eslint including the layer-import guards, vitest) is green with no emulator running, with unit tests for the size rule, the shrink step against a fixture PNG, the use case and the Tool definition; any new runtime dependency is pinned to an exact version like the existing two. (10) A manual smoke run on a real emulator is saved as docs/smoke/horizon-16-*.md, recording for at least: no `max_width`, a `max_width` below the real width, a `max_width` at or above it, and an invalid `max_width` — the returned sizes, the decoded Inline Image dimensions, byte counts and elapsed time, with each call well inside the 60 s MCP client limit. (11) The other thirteen Tools' behaviour and tests are unchanged, and the Tool count stays at fourteen: no new Tool is added.
- Compare Shrink methods on a real Screenshot: docs/smoke/horizon-16-shrink-probe.md exists with predictions and stop rule written first, a filled comparison table for three Shrink methods, the empty baseline diff, and the user's chosen method recorded in decisions.md.
- Add the Max Width domain files: The Max Width rule and the Screenshot Shrinker contract exist in src/domain/screen and the Max Width test passes under `npm run check`.
- Add the PNG Shrink adapter: src/infrastructure/image/png-screenshot-shrinker.ts exists and its colocated test, run against a synthetic PNG built in code, passes under `npm run check`.
- Connect Max Width to the screenshot Tool: The `screen_screenshot` Tool accepts `max_width` end to end: `npm run check` is green with the new Inline Image test and the updated Take Screenshot, Tool definition and server tests, and the baseline diff of the shared files is empty.
- Test Max Width on a real emulator: docs/smoke/horizon-16-screen-screenshot-max-width-smoke.md exists with predictions written first and measured results for the omitted, below-width, at-or-above-width and both invalid-value cases.

## Alignment Preview

Two redirect rounds were available; one was used. The first preview had 7 phases and five concerns were raised:

1. Seven phases with two thin ones — resolved: re-cut to 5 (port folded into the domain phase, the preparation function into the connect phase).
2. The adapter phase's real size depends on the method chosen — accepted by the user as a possible stop-and-replan, written into that phase's rationale.
3. "Identical to horizon 15 when max_width is omitted" was not literally true — resolved: defined as same image bytes, same `path` and `sizeBytes`, plus the two size fields; an unreadable header fails the call.
4. A failed shrink saved no file — resolved: the full-size file is saved before shrinking.
5. Format restriction and size re-check were overkill for a library — resolved: they apply only if the hand-written method is chosen.

The user accepted the second preview. The critique call was not repeated on the second round.

## Quality Gate

Path: full (one gate pass). The critic scored 11 dimensions: 10 passed, 1 failed.

- **Raised:** 0 blockers, 1 major (`success-coverage`, 6 against a bar of 7): success item (3) still said the omitted-`max_width` call was identical to horizon 15, contradicting the phases.
- **Fixed:** item (3) and the matching out-of-scope line were reworded to the meaning the phases use. This was applied as a direct text edit by the orchestrator rather than through a healer call, because the fix was one sentence the critic supplied and the user had already decided its content at the preview. The critic was not re-run.
- **Discarded on evidence:** none. **Verification call:** not run (no blockers).
- **Accepted debt (minor, not fixed):**
  - Phase 4 is at the one-deliverable limit (10 files); its expected result lists test files rather than the observable outcome, and it has no stop-and-replan note of its own.
  - Phase 2's inputs do not show why it depends on phase 1 (the stop gate and the baseline ref).
  - The domain contract's comment mentions the PNG header, a file-format detail.
  - The out-of-scope list repeats several items in two wordings.
  - One rubric check pins a call shape (`maxWidth: undefined`) that vitest cannot tell apart from the key being absent.
  - A booted emulator and npm registry access are needed but are not listed as required materials.
  - The probe does not explicitly ask for the strict-indexing code cost of the hand-written option.
  - Phases 2 and 3 have no no-console guard note.
- **Verdict:** passed after one fix.

## Cost

Budget stated before Stage 1: 8–10 Agent calls. Actual: 7 (analysis, discovery, phase breakdown, preview critique, phase re-cut after the redirect, rubrics, critic). No healer, verification, patch or next-horizon-brief call was made; the next-horizon brief was written by the orchestrator.

## Full analysis

**Domain shape:** business — The vision and the horizon 1 and horizon 6 decisions fix the project as business-shaped with one bounded context (Device Automation), and this horizon changes a domain rule an agent-facing user would name — what a Screenshot's Inline Image is and how its size relates to the Device screen.

| Term | Meaning |
|---|---|
| Screenshot | A PNG image of what a Booted Device's screen shows at one moment, saved full-size as a file in the Artifacts Directory and also returned to the agent as an Inline Image. |
| Inline Image | The image/png content block returned after the Tool Result in the same call; from this horizon it is either the full-size Screenshot or a narrower copy when Max Width is given. |
| Max Width | The optional `max_width` input of screen_screenshot: the largest width in pixels the agent wants the Inline Image to have, with the aspect ratio kept and no enlarging. |
| Shown Size | The width and height in pixels of the Inline Image actually returned to the agent. |
| Screen Size | The real width and height in pixels of the Device screen, equal to the full-size Screenshot's dimensions. |
| Shrink | Producing a narrower PNG copy of a Screenshot for the Inline Image without changing the saved file. |
| Tool Result | The JSON answer in the first text content block of a Tool call — data or an error with code, message and hint — which reports path, size and the two image sizes but never contains image data. |
| Shrink probe | The recorded, measured comparison of candidate Shrink methods on a real emulator Screenshot, written with predictions first, that the user chooses a method from before any source edit. |

**Assumptions**

- The horizon-15 decision line "downscaling (max_width) is horizon 16" is the standing permission to amend the horizon-13/15 rule "input { device } only, full size"; the amendment is recorded explicitly in decisions.md, not made silently.
- The input is named `max_width` in snake_case as the task and decisions.md write it, even though result fields are camelCase (horizon-13 rule covers results only); the investigation-stop preview is where the user can object.
- Only the Inline Image is shrunk; the stored Screenshot file stays full-size because earlier files are the agent's evidence (horizon 14) and the Mobbin-style dataset needs the original pixels.
- The shown-size and real-size numbers go into the JSON Tool Result as new fields inside or beside `screenshot`, added without renaming or removing `path` and `sizeBytes`; the exact field names are settled in the plan and shown at preview. Numbers about an image are not image data, so the glossary rule "Tool Result never contains image data" holds.
- Sizes are reported on every success, including when `max_width` is omitted, so the later tap Tool never has to guess; this requires reading width and height from the PNG header (IHDR) even on the full-size path, which needs no image library.
- The real Device screen size is taken from the captured PNG's own dimensions (the horizon-14 smoke showed IHDR 1080x2400 equal to `wm size`); no extra adb call is added.
- `max_width` at or above the real width returns the full-size image and is not an error; there is no upscaling.
- No default `max_width` is applied and no lower/upper bound beyond 'positive integer' is invented unless the investigation shows one is needed (for example a minimum below which text is unreadable).
- Width-only control is enough: no `max_height`, scale factor, JPEG output or quality option in this horizon.
- The shrink step sits behind a port in the domain/application layers with its adapter in src/infrastructure, so the eslint layer guards (domain and application may not import infrastructure or fs) stay green whichever method the user picks.
- The investigation may install candidate libraries only in a throwaway location outside the project's package.json (for example the scratch folder), so the repo's dependency list is untouched until the user chooses.
- The investigation reuses an existing saved full-size Screenshot or takes a fresh one from the API 36.1 emulator the earlier smokes used; a running emulator is available on the user's machine for the investigation and the smoke.
- Domain shape stays business with one bounded context (Device Automation), as fixed by the horizon 1 and horizon 6 decisions.
- Boot port and Ownership (docs/architecture-backlog.md) is carried forward unchanged because this horizon does not touch device lifecycle.

**Risks**

- Decision conflict: the 2026-10-04 horizon-15 entry says "input still { device } only, JSON unchanged, full size, no size limit" and the horizon-13 entry fixes the result as `{ screenshot: { path, sizeBytes } }`. Horizon 16 necessarily changes both input and JSON. If the amendment is not written to decisions.md and shown to the user at preview, the plan contradicts binding decisions.
- The user's choice is unknown at planning time, so every phase after the investigation depends on it: a native library (sharp) brings prebuilt binaries and platform install issues; a pure-JavaScript library may be slow on a 1080x2400 image; a hand-written node:zlib path means owning PNG filter/decode/encode correctness (colour types, bit depths, interlace, alpha). The plan must be written method-neutral behind a port, or it needs a replan after the stop.
- A hand-written decoder that only handles the one PNG shape the API 36.1 emulator produces can fail or produce a corrupt image on another emulator, API level or colour type; the failure path and the supported-shape check must be explicit.
- A shrunk PNG is not guaranteed to be much smaller in bytes: resampled screenshots compress worse than flat originals, so the cost saving may be less than expected or need a specific resampling filter; the investigation must measure bytes, not assume.
- Quality: nearest-neighbour or poor filtering makes small UI text unreadable, defeating the purpose for an agent that must read the screen; quality has no numeric gate and rests on a recorded human judgement.
- Coordinate mapping for horizon 17 can be subtly wrong if height rounding is unspecified, if the reported real size differs from the Device's input coordinate space (rotation, display override via `wm size`, cutouts), or if the reported shown size is computed rather than read from the bytes actually sent.
- Shrinking adds CPU time and memory (a decoded 1080x2400 RGBA frame is about 10 MB) inside a tool call; a slow method could push a call toward the 60 s MCP client limit or block the event loop.
- Existing tests pin the current shape (take-screenshot.test.ts asserts the exact returned object; tool-definitions.test.ts pins description words; the description currently says "it is not downscaled"); they must be updated deliberately, and no other Tool's test may change.
- The image block path (ToolOutputWithPng and the single conversion point in server.ts) is shared machinery; a careless change there could alter all fourteen Tools' results.
- A new runtime dependency widens the supply-chain surface of a server that executes on the user's machine; an unpinned or transitive-heavy package breaks the project's two-dependency, exact-pin habit.
- Open from horizon 15: real Claude Code display of the Inline Image was never observed, so whether the client itself rescales images (which would change what 'the image shown' means for tap coordinates) is still unproven.
- The unit tests need a fixture PNG; the horizon-13 decision says no PNG file is committed as evidence, so a tiny synthetic fixture (generated in the test or a few bytes) must be used instead of a real screenshot.
- The investigation phase produces no source change, so the usual gates pass trivially; if its stop is not enforced, a method could be built before the user chooses, breaking the user's explicit instruction.
