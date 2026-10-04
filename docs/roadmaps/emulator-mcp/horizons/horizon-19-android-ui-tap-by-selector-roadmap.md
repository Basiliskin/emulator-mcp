# Horizon 19 — `ui_tap_element`: tap a UI Element by its text or id

## 🎯 What are we trying to achieve?

An agent can already read the Android screen (`ui_dump`) and tap a point (`ui_tap`). This horizon adds an eighteenth Tool, `ui_tap_element`, that does both in one call: the agent names a UI Element by its exact text, its exact id, or both, and the server reads the screen fresh, finds the one element that matches and taps its centre. When nothing matches, or several elements match, it taps nothing and says why.

## 🧠 Why does this change need to happen?

Today the agent must call `ui_dump`, work out the centre of an element's bounds itself and pass it to `ui_tap`. That is three steps and easy to get wrong, and real screens contain elements whose bounds are inverted, where a computed centre lands on something else. Doing the match and the centre on the server makes the common tap one safe call. Selector tap is also the next item in the build order agreed on 2026-10-03.

## At a glance

- **Phases:** 2
- **Complexity:** Low — no new device command, no new adapter, no new dependency
- **Main risk:** The screen can change between the dump and the tap (about 2 s apart: animation, scroll, a dialog appearing), so the tap may land on a different Element; the server cannot detect this and success only means the tap command was accepted.
- **Testing focus:** exact matching, the three refusals tap nothing, centre rounding and untappable bounds, the Tool file holds no rule, a real-emulator smoke run with predictions written first

## Order of work

```
Phase 1 — Add Selector matching and the TapElement use case
        ↓  (the Tool needs the tested use case, the Selector rule text and the new error codes)
Phase 2 — Add the ui_tap_element Tool to the server
```

```mermaid
graph TD
  p0["Add Selector matching and the TapElement use case (tap-element-core)"]
  p1["Add the ui_tap_element Tool to the server (wire-ui-tap-element)"]
  p0 --> p1
```

### Phase 1 — Add Selector matching and the TapElement use case

Technical ID: `tap-element-core` · Device Automation · cross-cutting · medium blast radius

**Goal** — Give the server the tested logic that turns a Selector (a text, an id, or both, each of which must EQUAL a UI Element's value exactly) into one tap: look the Device up, read a fresh UI Tree, keep the UI Elements that Match, and tap the centre of the single Match's Bounds as a Screen Point - or refuse without tapping when no UI Element or several UI Elements match, or when the single Match has no tappable area on screen.

**Why** — Today an agent can only tap by coordinates, so it must read ui_dump, work out the centre of a UI Element's Bounds itself and call ui_tap; this phase adds the rule that does this safely on the server. It is one small slice across two layers (a pure domain rule plus a thin use case over two ports that already exist), none of it shared with other features, so it is planned as one phase instead of one phase per layer. No device command is new, so the whole phase is proven by unit tests with no emulator.

**Changes**

- Before the first edit run `git update-ref refs/baselines/horizon-19 HEAD` and confirm it with `git rev-parse refs/baselines/horizon-19`; this ref is the 'before' picture every later unchanged-files check compares against.
- In src/domain/shared/errors.ts append two members to the ErrorCode union, ELEMENT_NOT_FOUND and ELEMENT_NOT_UNIQUE, and change nothing else in the file (DomainError keeps its code, message, hint shape).
- Create src/domain/ui/selector.ts following the value-object pattern of src/domain/input/typed-text.ts: export SELECTOR_MAX_LENGTH = 500, export SELECTOR_RULE (one sentence: give text, id, or both; each 1 to 500 characters; each must equal the UI Element's value exactly, case-sensitive; id is the full resource id as ui_dump returns it), and `Selector.parse({ text?: string | undefined, id?: string | undefined })`. parse throws DomainError INVALID_ARGUMENT with a hint containing SELECTOR_RULE when neither field is given, when a given field is the empty string, or when a given field is longer than 500 characters; the message echoes the raw value cut to 80 characters. Add `matches(element: UiElement): boolean` - true when every given field is strictly equal (===) to the UI Element's field; a field that was not given is ignored.
- Create src/domain/ui/tap-target.ts exporting a pure function `resolveTapTarget(tree: UiTree, selector: Selector): { element: UiElement; screenPoint: ScreenPoint }`. It filters tree.elements with selector.matches and then: zero Matches -> throw DomainError ELEMENT_NOT_FOUND, message naming the Selector, hint 'Call ui_dump to see what is on screen; this Tool neither scrolls nor waits.'; two or more Matches -> throw DomainError ELEMENT_NOT_UNIQUE whose message carries the Match count and the first 5 Matches, each as text (cut to 80 characters), id and Bounds written `[left,top][right,bottom]`, with hint 'Give both text and id, or tap the centre of the wanted Bounds with ui_tap.'; exactly one Match -> compute the centre x = Math.floor((left + right) / 2), y = Math.floor((top + bottom) / 2).
- In the same function reject an untappable single Match before returning: if right <= left, or bottom <= top, or the centre is outside 0..screenSize.width-1 / 0..screenSize.height-1, throw DomainError ELEMENT_NOT_FOUND with a distinct message saying the UI Element has no tappable area on screen (and the same ui_dump hint). The size check on the Bounds is required in addition to the screen-range check, because real dumps contain inverted Bounds whose centre still lies on screen.
- Create src/application/tap-element.ts with class TapElement, constructor (catalogs: readonly DeviceCatalog[], reader: UiTreeReader, tapper: ScreenTapper) and `execute({ device: string; text?: string | undefined; id?: string | undefined })`. Order, each step only if the previous one did not throw: (1) lookUpBootedDevice(catalogs, device) from ./device-lookup.js, once; (2) Selector.parse; (3) reader.read(device) - a fresh UI Tree on every call; (4) resolveTapTarget; (5) tapper.tap(device, screenPoint), once; (6) return { element: { bounds, text, type, id }, screenPoint: { x, y } }. Catch nothing: errors from the reader and tapper keep their existing codes. Do not call or import DumpUi or TapScreen.
- Write src/domain/ui/selector.test.ts and src/domain/ui/tap-target.test.ts with hand-built UiTree literals (values copied from the recorded dumps as constants, no file reading): text only, id only, both (AND), case and surrounding-space differences do not match; 'Tap me' Bounds [0,210][420,336] -> 210,273; 'Search Settings' Bounds [189,143][578,214] -> 383,178 (half-pixel rounds down); zero Matches; ten UI Elements sharing id android:id/title -> ELEMENT_NOT_UNIQUE with the count 10 and exactly 5 listed; two UI Elements sharing a text; inverted Bounds [221,294][350,145] ('Modes') -> ELEMENT_NOT_FOUND with the no-tappable-area message; a centre outside screenSize; Selector with neither field, with an empty field, and with 501 characters -> INVALID_ARGUMENT whose hint contains SELECTOR_RULE.
- Write src/application/tap-element.test.ts with local hand-written fakes (a catalog, a fake UiTreeReader and a fake ScreenTapper that push into one shared call log - copy the style of dump-ui.test.ts and tap-screen.test.ts, do not import them): happy path returns the UI Element and Screen Point and the log is exactly [read, tap]; unknown Device plus an invalid Selector reports DEVICE_NOT_FOUND; a not-booted Device reports DEVICE_NOT_BOOTED; an invalid Selector makes no read and no tap; zero, several and untappable Matches make one read and no tap; a reader failure (UI_DUMP_FAILED) makes no tap and keeps its code; a tapper failure (COMMAND_FAILED) keeps its code.
- In GLOSSARY.md add two entries in the existing format with their _Avoid_ lines: Selector (the agent's description of the UI Element to tap: a text, an id, or both, each equal to the UI Element's value exactly) and Match (a UI Element for which every given Selector field equals its value; a tap happens only for exactly one Match).
- Finish with `npm run check` (typecheck, eslint with the layer rules, vitest) green and with `git diff --name-only refs/baselines/horizon-19 -- src/interface src/infrastructure src/application/tap-screen.ts src/application/dump-ui.ts src/application/tool-result.ts src/application/device-lookup.ts src/domain/ui/ui-tree.ts src/domain/ui/ui-tree-reader.ts src/domain/input` printing nothing.

**Files / areas**

- `src/domain/ui/selector.ts (new)`
- `src/domain/ui/selector.test.ts (new)`
- `src/domain/ui/tap-target.ts (new)`
- `src/domain/ui/tap-target.test.ts (new)`
- `src/domain/shared/errors.ts`
- `src/application/tap-element.ts (new)`
- `src/application/tap-element.test.ts (new)`
- `GLOSSARY.md`

**How to verify**

- **Selector accepts only well-formed input and matches by strict equality** — In src/domain/ui/selector.ts, Selector.parse({}) throws a DomainError with code INVALID_ARGUMENT, and so does Selector.parse({ text: '' }) and Selector.parse({ text: '', id: 'android:id/title' }) - an empty string that was given is refused, not treated as 'not given'.
- **The Screen Point is the floor centre and untappable Bounds are refused** — In src/domain/ui/tap-target.test.ts, Bounds [0,210][420,336] give the Screen Point 210,273 and Bounds [189,143][578,214] give 383,178 (the half pixel rounds down).
- **Zero and several Matches are refused with an answer an agent can act on** — With ten UI Elements sharing the id android:id/title, the error code is ELEMENT_NOT_UNIQUE, the message contains the number 10 and lists exactly 5 UI Elements (asserted in src/domain/ui/tap-target.test.ts).
- **The use case only orders the steps; the rules live in the domain and the domain does no I/O** — `grep -nE 'Math\.|\.filter\(|\.find\(|\.length|catch|ELEMENT_NOT|INVALID_ARGUMENT' src/application/tap-element.ts` prints nothing.
- **Every refusal test asserts the error code and that nothing was tapped** — The happy-path test asserts the call log is exactly [read, tap], that the tapper received the same device and the Screen Point that was returned, and that the returned element equals the matching UI Element.

**Done when** — The TapElement use case in src/application/tap-element.ts exists and its unit tests pass under `npm run check`: with fake ports it taps the centre of the single matching UI Element once after one fresh UI Tree read, and taps nothing on an invalid Selector, zero Matches, several Matches or an untappable Match. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g1: the new files under src/domain/ui (and their tests) import only ../shared/errors.js, ./ui-tree.js, ./selector.js and the ScreenPoint type from ../input/screen-point.js - nothing from application, infrastructure or interface, and no fs, so tests build UiTree literals by hand instead of reading fixture files.
- g2: src/application/tap-element.ts and its test import only domain ports and types plus ./device-lookup.js; the test uses hand-written fake ports and does not import FakeCommandRunner, Adb or the dump parser from src/infrastructure.
- g4: no console.* call is added.
- g5: the phase is done only when `npm run check` passes with no emulator running.

**Rollback** — The only effect outside the working tree is the local git ref; if the horizon is abandoned remove it with `git update-ref -d refs/baselines/horizon-19` and discard the working-tree changes.

<details><summary>Reference — full rubric</summary>

**Selector accepts only well-formed input and matches by strict equality** (`selector-exact-equality`, minScore 8) — Selector.parse in src/domain/ui/selector.ts must refuse every malformed Selector and Selector.matches must compare with === only, never normalising. 8 = all three refusals and the AND rule are right and tested at the stated boundaries; 10 = additionally the 500/501 and 1-character boundaries, the 'one field empty while the other is valid' case and the 'UI Element has an empty text or id' case are each pinned by a test; below 8 = any normalisation or any falsy-check shortcut.

Pass criteria:
- In src/domain/ui/selector.ts, Selector.parse({}) throws a DomainError with code INVALID_ARGUMENT, and so does Selector.parse({ text: '' }) and Selector.parse({ text: '', id: 'android:id/title' }) - an empty string that was given is refused, not treated as 'not given'.
- A 500-character text is accepted and a 501-character text throws INVALID_ARGUMENT; the same holds for id (see src/domain/ui/selector.test.ts).
- `grep -nE 'trim\(|toLowerCase\(|toUpperCase\(|includes\(|startsWith\(|endsWith\(|RegExp|localeCompare' src/domain/ui/selector.ts` prints nothing.
- src/domain/ui/selector.test.ts shows that 'tap me' and ' Tap me ' do not match a UI Element whose text is 'Tap me', and that a Selector with both text and id does not match a UI Element where only one of the two is equal.
- A Selector with only an id matches a UI Element with that id whatever its text is, including an empty text.
- GLOSSARY.md has an entry for Selector and an entry for Match, each with an _Avoid_ line, in the same format as the neighbouring entries.

Failure examples:
- parse checks `if (!text && !id)` and then `if (text) ...`, so { text: '', id: 'x' } is silently accepted as an id-only Selector instead of being refused.
- The length check uses `>= 500`, so a 500-character value is refused; the test only tries 501 and never notices.
- matches() trims or lower-cases 'to be helpful', so 'tap me' taps the 'Tap me' button.
- A Selector with only text fails to match because the not-given id (undefined) is compared with the UI Element's id.

**The Screen Point is the floor centre and untappable Bounds are refused** (`tap-target-geometry`, minScore 8) — resolveTapTarget in src/domain/ui/tap-target.ts must return the floor centre of the single Match's Bounds and must throw ELEMENT_NOT_FOUND for a Match with no tappable area. 8 = floor centre, inverted Bounds and off-screen centre are all correct and tested; 10 = the exact edges are also pinned by tests (right == left, bottom == top, centre x == screenSize.width, centre y == screenSize.height, a negative centre); below 8 = any one of the size check or the screen-range check is missing or off by one.

Pass criteria:
- In src/domain/ui/tap-target.test.ts, Bounds [0,210][420,336] give the Screen Point 210,273 and Bounds [189,143][578,214] give 383,178 (the half pixel rounds down).
- Inverted Bounds [221,294][350,145] throw a DomainError with code ELEMENT_NOT_FOUND whose message says the UI Element has no tappable area, and that message differs from the zero-Matches message.
- A Match with zero width (right equal to left) or zero height (bottom equal to top) is refused the same way, even when its centre lies on screen.
- A Match whose centre x equals screenSize.width, or whose centre y equals screenSize.height, is refused; a centre of width-1 / height-1 is tapped.
- `grep -n 'Math.round\|Math.ceil\|Math.trunc' src/domain/ui/tap-target.ts` prints nothing.

Failure examples:
- Only the screen-range check is written; inverted Bounds [221,294][350,145] have a centre of 285,219 that is on screen, so the function returns a Screen Point and the tap lands on something else.
- The range check is `x > screenSize.width`, so a centre exactly on the width passes.
- The size check uses `right < left`, so a zero-width UI Element is tapped.
- Math.round is used; the 'Tap me' case still passes and only the half-pixel case would show it, but that test was left out.

**Zero and several Matches are refused with an answer an agent can act on** (`ambiguity-refusal-content`, minScore 8) — The ELEMENT_NOT_FOUND and ELEMENT_NOT_UNIQUE errors must carry enough for an agent to pick its next call without another guess. 8 = right code, full Match count, at most 5 listed with text, id and Bounds, both hints present; 10 = long texts are cut to 80 characters, exactly 2 and exactly 5 Matches are covered as well as 10, and the INVALID_ARGUMENT message cuts the raw value to 80 characters; below 8 = count or listing is wrong, or a hint is missing.

Pass criteria:
- With ten UI Elements sharing the id android:id/title, the error code is ELEMENT_NOT_UNIQUE, the message contains the number 10 and lists exactly 5 UI Elements (asserted in src/domain/ui/tap-target.test.ts).
- Each listed UI Element shows its text, its id and its Bounds written as [left,top][right,bottom].
- With two Matches the message lists both and contains the number 2.
- The ELEMENT_NOT_UNIQUE hint tells the agent to give both text and id or to use ui_tap; the ELEMENT_NOT_FOUND hint names ui_dump and says the Tool neither scrolls nor waits.
- The zero-Matches message names the Selector that was asked for (the text and/or id values).
- An INVALID_ARGUMENT error from Selector.parse has a hint containing the exported SELECTOR_RULE text, and a 501-character value appears in the message cut to 80 characters.
- `git diff refs/baselines/horizon-19 -- src/domain/shared/errors.ts` shows only the two added codes ELEMENT_NOT_FOUND and ELEMENT_NOT_UNIQUE and no removed or reworded line.

Failure examples:
- The message reports the count as 5 (the length of the cut list) instead of 10.
- The listing shows text and Bounds but drops the id, so the agent cannot build a text + id Selector from the answer.
- A UI Element with a 2,000-character text is pasted whole into the message.
- The test asserts only `toThrow()` or only the code, so a wrong count or a list of 10 would still pass.

**The use case only orders the steps; the rules live in the domain and the domain does no I/O** (`rule-in-domain-not-use-case`, minScore 8) — src/application/tap-element.ts must be a thin sequence over existing ports, with every matching, counting and geometry rule in src/domain/ui, and the domain functions must be synchronous and port-free. 8 = no rule in the use case, no I/O in the domain, existing files untouched; 10 = the use case body is the six steps and nothing else (no try/catch, no branching on the UI Tree, no re-mapping of error codes) and returns plain data; below 8 = any rule duplicated or moved into the use case, or a port reached from the domain.

Pass criteria:
- `grep -nE 'Math\.|\.filter\(|\.find\(|\.length|catch|ELEMENT_NOT|INVALID_ARGUMENT' src/application/tap-element.ts` prints nothing.
- `grep -nE 'DumpUi|TapScreen|dump-ui|tap-screen' src/application/tap-element.ts` prints nothing.
- `grep -nE 'async|await|Promise|UiTreeReader|ScreenTapper' src/domain/ui/selector.ts src/domain/ui/tap-target.ts` prints nothing - resolveTapTarget takes a UI Tree it was handed and returns a value.
- TapElement's constructor takes the catalogs, a UiTreeReader and a ScreenTapper, and execute returns exactly { element: { bounds, text, type, id }, screenPoint: { x, y } }.
- `git diff --name-only refs/baselines/horizon-19 -- src/interface src/infrastructure src/application/tap-screen.ts src/application/dump-ui.ts src/application/tool-result.ts src/application/device-lookup.ts src/domain/ui/ui-tree.ts src/domain/ui/ui-tree-reader.ts src/domain/input` prints nothing.

Failure examples:
- The use case checks `matches.length === 0` itself and throws, while resolveTapTarget only handles the single-Match case - the rule is split across two layers.
- resolveTapTarget is made async and takes the UiTreeReader 'to save a step', so the domain rule now performs the read.
- The use case wraps the reader in try/catch and rethrows a UI_DUMP_FAILED as ELEMENT_NOT_FOUND, hiding the real cause.
- A small centre-of-Bounds helper is added to src/domain/ui/ui-tree.ts, changing a file the horizon promised to leave alone.

**Every refusal test asserts the error code and that nothing was tapped** (`refusals-proven-tapless`, minScore 8) — src/application/tap-element.test.ts must prove, through one shared call log, both what was refused and what was not called. 8 = every refusal path asserts its code and the exact call log; 10 = the order-of-checks cases are pinned too (unknown Device with an invalid Selector, invalid Selector before any read) and the happy path asserts the device and the exact Screen Point handed to the tapper; below 8 = any refusal test that only checks that something threw.

Pass criteria:
- The happy-path test asserts the call log is exactly [read, tap], that the tapper received the same device and the Screen Point that was returned, and that the returned element equals the matching UI Element.
- The zero-Matches, several-Matches and untappable-Match tests each assert the error code AND that the log holds one read and no tap.
- The invalid-Selector test asserts INVALID_ARGUMENT AND an empty call log (no read, no tap).
- An unknown Device together with an invalid Selector asserts DEVICE_NOT_FOUND AND an empty call log; a not-booted Device asserts DEVICE_NOT_BOOTED AND an empty call log.
- A reader failure asserts the code UI_DUMP_FAILED AND no tap; a tapper failure asserts the code COMMAND_FAILED.
- `grep -c 'toThrow()' src/application/tap-element.test.ts` prints 0 - no refusal is asserted without its code.
- The fakes are written in the test file itself: `grep -n 'dump-ui.test\|tap-screen.test\|infrastructure' src/application/tap-element.test.ts` prints nothing.

Failure examples:
- Refusal tests assert `rejects.toMatchObject({ code: 'ELEMENT_NOT_UNIQUE' })` and stop there; an implementation that taps the first Match and then throws would pass.
- The reader and the tapper record into two separate arrays, so the test cannot show that the read came before the tap.
- The 'no tap' assertion is `expect(tapper.tap).not.toHaveBeenCalledWith(point)`, which passes even if a different point was tapped.
- Two calls to execute are never tried, so a use case that caches the UI Tree between calls is not caught.

Healer hint: The most likely miss is a refusal test that checks only the error code, so add an `expect(log).toEqual([...])` line with the exact expected calls to every refusal test in src/application/tap-element.test.ts and re-run `npm run check`.

</details>

### Phase 2 — Add the ui_tap_element Tool to the server

Technical ID: `wire-ui-tap-element` · Device Automation · interface · small blast radius

**Goal** — Make the TapElement use case callable by an agent as the eighteenth Tool, `ui_tap_element`, taking { device, text?, id? } and answering in the usual Tool Result envelope, and prove on a real Android emulator that it taps the UI Element a Selector names and refuses when no UI Element or several UI Elements match.

**Why** — The logic from the previous phase is unreachable until a Tool exposes it, and the user decided it must be a new separate Tool in its own file so the coordinate ui_tap and ui_dump stay untouched. Unit tests cannot show that a tap computed from a real UI Tree lands on the right UI Element, so this phase also records one run against a real emulator.

**Changes**

- Create src/interface/mcp/element-tools.ts in the shape of dump-tools.ts: export interface ElementToolUseCases { tapElement: Pick<TapElement, 'execute'> }, a description constant, and `elementTools(useCases): ToolDefinition[]` returning one defineTool with name 'ui_tap_element', inputShape { device: z.string(), text: z.string().optional(), id: z.string().optional() } (no min, no refine - the Selector value object does the rule checks so a bad Selector becomes INVALID_ARGUMENT after the Device lookup), and run passing device, text and id to tapElement.execute and returning its result unchanged.
- Write the description so it stands alone, because the ui_tap and ui_dump descriptions cannot be edited to point here: it taps the one UI Element whose text and/or id equals the given value exactly; include SELECTOR_RULE (imported from src/domain/ui/selector.ts); say it reads the screen fresh on every call and neither scrolls nor waits; say no Match returns ELEMENT_NOT_FOUND (call ui_dump), several Matches return ELEMENT_NOT_UNIQUE with the matching UI Elements and their Bounds and nothing is tapped; say to use ui_tap for a tap by coordinates.
- In src/interface/main.ts add the two imports (elementTools, TapElement) and one spread after dumpTools: `...elementTools({ tapElement: new TapElement([catalog], uiTreeReader, screenTapper) })`, reusing the existing uiTreeReader and screenTapper constants; build no new adapter.
- In src/interface/mcp/tool-definitions.test.ts add the new group to realDefinitions() with a vi.fn fake spread last; rename the order test to eighteen Tools and append 'ui_tap_element' after 'ui_dump'; add a required-arguments row expecting ['device'] only; add a key-phrase row for the description (at least 'ui_dump', 'ui_tap for a tap by coordinates', 'ELEMENT_NOT_UNIQUE' and the SELECTOR_RULE text); add a 'hands ui_tap_element its arguments' test covering text only, id only and both.
- Run `npm run check` green, then confirm `git diff --name-only refs/baselines/horizon-19 -- src/interface/mcp/gesture-tools.ts src/interface/mcp/dump-tools.ts src/interface/mcp/ui-tools.ts src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/infrastructure src/application/tap-screen.ts src/application/dump-ui.ts src/application/tool-result.ts` prints nothing.
- Write docs/smoke/horizon-19-ui-tap-element-smoke.md in the form of docs/smoke/horizon-18-ui-dump-smoke.md, with each prediction written BEFORE its call, against a hand-started emulator (not one booted through device_boot, which the server stops on exit): (a) tools/list shows eighteen Tools with ui_tap_element last; (b) on the tap-target test app, text 'Tap me' -> ok, screenPoint equal to the floor centre of the Bounds ui_dump shows, and ui_dump afterwards reads 'taps: N+1'; (c) on the Settings screen a tap by a unique id and a tap by text + id, values taken from a ui_dump of that emulator at run time, each confirmed by the screen changing; (d) a text that is not on screen -> ELEMENT_NOT_FOUND and the screen unchanged; (e) id android:id/title on Settings -> ELEMENT_NOT_UNIQUE listing at most 5 UI Elements with Bounds and the screen unchanged; (f) unknown Device with an empty Selector -> DEVICE_NOT_FOUND. Record actual output next to each prediction and state any mismatch.

**Files / areas**

- `src/interface/mcp/element-tools.ts (new)`
- `src/interface/main.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `docs/smoke/horizon-19-ui-tap-element-smoke.md (new)`

**How to verify**

- **The Tool file passes arguments through and decides nothing** — `grep -nE '\.min\(|\.max\(|\.refine\(|\.superRefine\(|\.trim\(|\.regex\(|\.nonempty\(|\.transform\(|\.default\(' src/interface/mcp/element-tools.ts` prints nothing.
- **The Tool description tells an agent everything without reading other Tools** — The description says the text and/or id must equal the UI Element's value exactly and contains the full SELECTOR_RULE text.
- **The Tool is registered eighteenth and reuses the existing adapters** — `git diff refs/baselines/horizon-19 -- src/interface/main.ts` shows two added import lines and one added `...elementTools(...)` spread placed after the dumpTools spread, and no removed line.
- **The Tool tests pin exactly what reaches the use case and what comes back** — There is a 'hands ui_tap_element its arguments' test with three cases: text only, id only, and text plus id.
- **The emulator record shows each tap landing on the named UI Element** — The file docs/smoke/horizon-19-ui-tap-element-smoke.md exists and `grep -c 'ui_tap_element' docs/smoke/horizon-19-ui-tap-element-smoke.md` is at least 6.
- **The emulator record shows each refusal with its code and an unchanged screen** — `grep -c 'ELEMENT_NOT_FOUND' docs/smoke/horizon-19-ui-tap-element-smoke.md` and `grep -c 'ELEMENT_NOT_UNIQUE' docs/smoke/horizon-19-ui-tap-element-smoke.md` are each at least 2 (the prediction and the actual output).

**Done when** — The smoke record docs/smoke/horizon-19-ui-tap-element-smoke.md shows the server listing ui_tap_element as the eighteenth Tool and, with predictions written first, a real tap by text, by id and by text + id plus the ELEMENT_NOT_FOUND and ELEMENT_NOT_UNIQUE refusals, with `npm run check` green. Every check under *How to verify* passes its bar.

**Depends on** — Add Selector matching and the TapElement use case

**Guards**

- g4: the new group file and main.ts add no console.* call; results travel only through the Tool Result envelope.
- g5: `npm run check` must pass with no emulator running; the emulator is needed only for the hand-run smoke record, which is not part of the automated gate.

**Rollback** — The smoke run only taps on a test emulator (opens Settings screens, raises the test app's tap counter); press Back or restart the emulator to return it to its starting screen. Nothing persistent is changed outside the working tree.

<details><summary>Reference — full rubric</summary>

**The Tool file passes arguments through and decides nothing** (`tool-file-holds-no-rule`, minScore 8) — src/interface/mcp/element-tools.ts must only declare the input shape, describe the Tool and hand the arguments to the use case; no Selector rule may live there. 8 = plain schema, straight pass-through, result returned unchanged, SELECTOR_RULE imported; 10 = additionally nothing is defaulted, renamed or reshaped on the way in or out and the file depends on TapElement only through its execute method; below 8 = any length, emptiness or 'at least one field' check in the schema or in run.

Pass criteria:
- `grep -nE '\.min\(|\.max\(|\.refine\(|\.superRefine\(|\.trim\(|\.regex\(|\.nonempty\(|\.transform\(|\.default\(' src/interface/mcp/element-tools.ts` prints nothing.
- `grep -nE 'DomainError|ELEMENT_NOT|throw |\.length|\?\?|\|\|' src/interface/mcp/element-tools.ts` shows no hit inside the run function (hits inside the description text are fine).
- The input shape is exactly device (required string), text (optional string) and id (optional string).
- SELECTOR_RULE is imported from src/domain/ui/selector.ts and used in the description; its sentence is not typed out a second time in the file.
- Calling the Tool with an empty text and a valid device reaches the use case (the schema does not reject it), so the answer is INVALID_ARGUMENT from the Selector and, for an unknown device, DEVICE_NOT_FOUND.

Failure examples:
- `text: z.string().min(1).optional()` is added 'for safety'; an empty Selector on an unknown Device now fails schema validation instead of answering DEVICE_NOT_FOUND.
- A `.refine(v => v.text || v.id)` duplicates the 'at least one field' rule in the Tool file.
- run turns a missing text into '' or drops the id when text is present before calling the use case.
- run wraps the result in a new object (`{ tapped: result.element }`), so the Tool's answer no longer matches what the use case returns.

**The Tool description tells an agent everything without reading other Tools** (`description-stands-alone`, minScore 8) — An agent that reads only the ui_tap_element description must know how matching works, what each refusal means and which Tool to call next. 8 = every fact below is present and correct; 10 = each fact is also pinned by a key-phrase row in src/interface/mcp/tool-definitions.test.ts and the text contains no claim the Tool does not keep; below 8 = a missing refusal, a missing pointer, or a wrong claim about matching.

Pass criteria:
- The description says the text and/or id must equal the UI Element's value exactly and contains the full SELECTOR_RULE text.
- It says the screen is read fresh on every call and that the Tool neither scrolls nor waits.
- It names ELEMENT_NOT_FOUND for no Match and tells the agent to call ui_dump.
- It names ELEMENT_NOT_UNIQUE for several Matches, says the answer lists the matching UI Elements with their Bounds, and says nothing is tapped.
- It points to ui_tap for a tap by coordinates.
- The key-phrase test in src/interface/mcp/tool-definitions.test.ts checks at least 'ui_dump', 'ui_tap for a tap by coordinates', 'ELEMENT_NOT_UNIQUE' and the SELECTOR_RULE text for this Tool.
- `git diff --name-only refs/baselines/horizon-19 -- src/interface/mcp/gesture-tools.ts src/interface/mcp/dump-tools.ts src/interface/mcp/ui-tools.ts` prints nothing - the ui_tap and ui_dump descriptions were not edited to point here.

Failure examples:
- The description says the Tool 'finds' or 'searches for' an element by text, which reads as a partial or case-insensitive match.
- ELEMENT_NOT_UNIQUE is mentioned but not the fact that nothing was tapped, so an agent cannot tell whether to undo a tap.
- The key-phrase row checks 'ui_tap', which also passes on the Tool's own name 'ui_tap_element', and nothing checks that the coordinate Tool is really pointed to.
- The id is described as a short name, while ui_dump returns the full resource id such as android:id/title.

**The Tool is registered eighteenth and reuses the existing adapters** (`wired-once-with-shared-adapters`, minScore 8) — src/interface/main.ts must register ui_tap_element once, last, built from the same UI Tree reader and Screen Tapper instances the other Tools use. 8 = one spread after dumpTools, existing constants reused, order test updated to eighteen; 10 = the main.ts diff is exactly two imports plus one spread and the order test lists all eighteen names in order; below 8 = a second adapter instance, a wrong position, or other Tools' files changed.

Pass criteria:
- `git diff refs/baselines/horizon-19 -- src/interface/main.ts` shows two added import lines and one added `...elementTools(...)` spread placed after the dumpTools spread, and no removed line.
- The spread passes the existing uiTreeReader and screenTapper constants; `git diff refs/baselines/horizon-19 -- src/interface/main.ts | grep -n '^+.*new '` shows `new TapElement(` and no other `new`.
- The order test in src/interface/mcp/tool-definitions.test.ts expects eighteen Tool names with 'ui_tap_element' last, directly after 'ui_dump'.
- The required-arguments test expects exactly ['device'] for ui_tap_element.
- `git diff --name-only refs/baselines/horizon-19 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/infrastructure src/application/tap-screen.ts src/application/dump-ui.ts src/application/tool-result.ts` prints nothing.

Failure examples:
- main.ts builds a second UI Tree reader or Screen Tapper just for this Tool, so two adapter instances now drive the same Device.
- The spread is put next to the gesture Tools, so ui_tap_element is listed fifteenth and every later Tool shifts.
- The order test is changed to check only the length 18 and that the list contains 'ui_tap_element', so a wrong position passes.
- TapElement is given the DumpUi and TapScreen use cases instead of the ports.

**The Tool tests pin exactly what reaches the use case and what comes back** (`argument-handoff-tests-not-vacuous`, minScore 8) — src/interface/mcp/tool-definitions.test.ts must show the exact argument object the use case receives for each Selector form and that the Tool's answer is the use case's answer. 8 = text only, id only and both are each asserted with the exact arguments; 10 = the tests also assert the fake was called exactly once, that a not-given field is not turned into an empty string, and that an ELEMENT_NOT_UNIQUE thrown by the fake comes out as a failed Tool Result with that code; below 8 = the fake is only checked for having been called.

Pass criteria:
- There is a 'hands ui_tap_element its arguments' test with three cases: text only, id only, and text plus id.
- Each case asserts the fake's call arguments with an exact match (`toHaveBeenCalledWith` with the full object, or `toEqual` on the recorded call), including the device.
- In the text-only case the id that reaches the use case is absent or undefined, not '' (and the same for text in the id-only case).
- Each case asserts the fake was called exactly once.
- At least one case asserts that run returns the fake's value unchanged, and one that a DomainError thrown by the fake propagates out of run.
- The fake for the new group is added to the shared realDefinitions() helper, so the order, required-arguments and description tests run against the real elementTools() output.

Failure examples:
- The tests assert `expect(tapElement.execute).toHaveBeenCalled()`; a run function that passes text in the id slot would pass.
- `toHaveBeenCalledWith(expect.objectContaining({ device }))` is used, so text and id are never checked.
- Only the 'both' case is written; a run function that drops id whenever text is given is not caught.
- The new Tool is tested through a hand-copied definition object instead of the one elementTools() returns.

**The emulator record shows each tap landing on the named UI Element** (`smoke-taps-land`, minScore 8) — docs/smoke/horizon-19-ui-tap-element-smoke.md must show, with real output, that taps by text, by id and by text + id each hit the intended UI Element. 8 = all three taps recorded with a prediction before the call, the real answer after it and proof of the effect; 10 = the Screen Point in each answer is shown equal to the floor centre of the Bounds from a ui_dump in the same record, and every prediction/actual pair is marked match or mismatch; below 8 = an effect is asserted without evidence, or a Selector form is missing.

Pass criteria:
- The file docs/smoke/horizon-19-ui-tap-element-smoke.md exists and `grep -c 'ui_tap_element' docs/smoke/horizon-19-ui-tap-element-smoke.md` is at least 6.
- It shows the tools/list result with eighteen Tools and ui_tap_element last.
- For the tap-target test app it shows a ui_dump before the tap with 'Tap me' and its Bounds, the ui_tap_element answer with a screenPoint equal to the floor centre of those Bounds, and a ui_dump after the tap whose counter is one higher ('taps: N' then 'taps: N+1').
- For the Settings screen it shows one tap by a unique id and one tap by text + id, with the Selector values visible in a ui_dump taken in the same record, and a ui_dump or screenshot after each tap showing a different screen.
- In every case the prediction is written above the recorded call and its output, and the record says whether the actual output matched.
- The record states the emulator was started by hand (not through device_boot) and names the emulator image or API level used.

Failure examples:
- The record shows `ok: true` for the 'Tap me' tap but no ui_dump afterwards, so nothing proves the counter went up.
- The Settings Selector values are copied from the repo fixture files; on the emulator used they do not exist or are not unique, and the case is quietly replaced by a different one without saying so.
- The text + id case uses a text that is already unique on its own, and the record does not show that both fields were sent.
- Predictions are written as a summary table after all the outputs, so they cannot have been made before the calls.

**The emulator record shows each refusal with its code and an unchanged screen** (`smoke-refusals-tap-nothing`, minScore 8) — The same smoke record must show that each refusal returned the right code AND left the screen as it was. 8 = all three refusals recorded with their code and before/after evidence for the two on-screen ones; 10 = the ELEMENT_NOT_UNIQUE answer is shown in full with its count and at most 5 listed UI Elements with Bounds, and the unchanged screen is shown by the test app's tap counter or by identical ui_dump output rather than by a sentence; below 8 = a code without unchanged-screen evidence, or a refusal missing.

Pass criteria:
- `grep -c 'ELEMENT_NOT_FOUND' docs/smoke/horizon-19-ui-tap-element-smoke.md` and `grep -c 'ELEMENT_NOT_UNIQUE' docs/smoke/horizon-19-ui-tap-element-smoke.md` are each at least 2 (the prediction and the actual output).
- A text that is not on screen returns ELEMENT_NOT_FOUND, and the record shows a ui_dump before and after the call with the same screen.
- The id android:id/title on the Settings screen returns ELEMENT_NOT_UNIQUE; the recorded answer shows the Match count, lists no more than 5 UI Elements each with Bounds, and a ui_dump after the call shows the Settings screen still open.
- An unknown Device with an empty Selector returns DEVICE_NOT_FOUND (not INVALID_ARGUMENT and not a schema validation error).
- The recorded answers are the raw Tool Result text, including the hint, not a paraphrase.

Failure examples:
- The ELEMENT_NOT_UNIQUE case records only the error code line; nobody can see whether the list was cut to 5 or whether Bounds were included.
- The screen is called 'unchanged' in prose with no ui_dump after the call, so a tap on the first Match followed by an error would look the same in the record.
- The unknown-Device case is run with a valid Selector, so it never shows that the Device is checked before the Selector.
- The not-on-screen text is tried on the launcher, where the before/after dump differs anyway because of the clock, and no stable marker is pointed out.

Healer hint: The most likely miss is a smoke record that shows the refusal codes but no ui_dump after each refused call, so re-run cases (d) and (e) on the hand-started emulator and paste the before and after ui_dump output next to each.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| UI Tree types and UiTreeReader port | src/domain/ui/ holds only ui-tree.ts (interfaces Bounds{left,top,right,bottom}, UiElement{bounds,text,type,id}, UiTree{screenSize:{width,height},elements}) and ui-tree-reader.ts (`UiTreeReader.read(device: BootedDevice): Promise<UiTree>`); there are no domain tests or logic in that folder yet. The type is named UiElement and GLOSSARY.md says 'UI Element' (Avoid: node, view, widget), not 'Element'. | src/domain/ui/ui-tree.ts | New Selector value object, match function and centre calculation go in new files under src/domain/ui/ with their own .test.ts; use the term 'UI Element'/UiElement in code and docs, and leave ui-tree.ts and ui-tree-reader.ts unedited. |
| DumpUi use case and Device lookup | `DumpUi(catalogs: readonly DeviceCatalog[], reader: UiTreeReader).execute({device})` calls `lookUpBootedDevice(catalogs, input.device)` from src/application/device-lookup.ts, then `reader.read(device)`; it catches nothing. lookUpBootedDevice throws DomainError DEVICE_NOT_FOUND (hint 'Call device_list to see available devices.') or DEVICE_NOT_BOOTED (hint 'call device_boot first'), and DeviceId.parse can throw first for a malformed device string. | src/application/dump-ui.ts | The new use case takes (catalogs, UiTreeReader, ScreenTapper), calls lookUpBootedDevice itself once and passes the same BootedDevice to both ports; it must not call DumpUi or TapScreen (that would look the Device up twice and TapScreen demands image sizes). |
| ScreenTapper, ScreenPoint and TapScreen | `ScreenTapper.tap(device: BootedDevice, point: ScreenPoint): Promise<void>`; ScreenPoint is a plain interface {x,y} with no parse/validation of its own - only ImagePoint.parse(x,y,imageSize) validates (whole number, 0..size-1) and toScreenPoint clamps. TapScreen order is lookUpBootedDevice, parseSize image, parseSize screen, ImagePoint.parse, toScreenPoint, tapper.tap, returning {imagePoint, screenPoint}; a test pins 'reports DEVICE_NOT_FOUND first when the coordinates are also invalid'. | src/domain/input/screen-point.ts | Nothing existing checks a real-screen point against screenSize, so the plan must add its own centre check (integer, 0..width-1 / 0..height-1 of UiTree.screenSize) in a new domain file; do not edit screen-point.ts, and mirror the 'DEVICE_NOT_FOUND first' test for a bad Selector. |
| AndroidScreenTapper and AndroidUiTreeReader adapters | AndroidScreenTapper runs `adb.shell(address, ['input','tap',String(x),String(y)])` and throws adb.commandFailed on non-zero exit; AndroidUiTreeReader runs three steps (shell rm -f, shell uiautomator dump, exec-out cat of /sdcard/emulator-mcp-ui-dump.xml) and maps failures to DEVICE_NOT_BOOTED or UI_DUMP_FAILED (hint 'try again'). Both are already constructed in main.ts as `screenTapper` and `uiTreeReader`. | src/infrastructure/android/android-ui-tree-reader.ts | No new infrastructure file is needed; the horizon has no infrastructure phase, and a selector tap is four adb calls in the order rm, dump, cat, input tap. |
| Adding a Tool end to end | The composition root is src/interface/main.ts (not src/main.ts): it builds adapters, then passes `createServer([...deviceTools, ...appTools, ...uiTools, ...permissionTools, ...textTools, ...screenTools, ...gestureTools, ...dumpTools({ dumpUi: new DumpUi([catalog], uiTreeReader) })])`. A group file (dump-tools.ts) exports a `XxxToolUseCases` interface typed `Pick<UseCase,'execute'>`, a description constant, and `xxxTools(useCases): ToolDefinition[]` using `defineTool({name, description, inputShape, run})` with snake_case input fields. | src/interface/main.ts | Fix the analysis path to src/interface/main.ts; the wiring phase adds one new group file, one import pair and one spread line after dumpTools in main.ts, reusing the existing `screenTapper` and `uiTreeReader` constants. |
| Test pinning Tool count and order | src/interface/mcp/tool-definitions.test.ts builds `realDefinitions()` by spreading every group file with vi.fn fakes and asserts `it('lists the seventeen Tools in the order agents see them')` with `toEqual([... 'ui_tap','ui_swipe','ui_dump'])`; it also pins `requiredArguments(...)` per Tool, an `it.each` of key phrases each description must contain, and 'hands <tool> its arguments' tests. server.test.ts uses its own fake tools and pins no real count. | src/interface/mcp/tool-definitions.test.ts | The wiring phase edits this one test file: import the new group, add a fake use case and spread it last, rename to 'eighteen' and append the new name, and add a requiredArguments row (expected ['device'] only, since text and id are optional), a key-phrase row and a hand-off test. |
| Tool name collision | A Tool named `ui_tap` already exists in gesture-tools.ts (coordinates), and the ui_dump description tells agents to tap an element by passing the centre of its bounds to `ui_tap`. dump-tools.ts must stay unchanged, so that sentence will not mention the new Tool. | src/interface/mcp/dump-tools.ts | The plan must fix a distinct name (e.g. ui_tap_element) and file name, and the new Tool's own description must carry the full guidance (when to use it versus ui_tap, and the ui_dump fallback), because the ui_dump and ui_tap descriptions cannot be edited to point at it. |
| ErrorCode and DomainError | ErrorCode is a string-literal union of ten codes (ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, APP_INSTALL_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED) and `DomainError(code, message, hint?)` carries nothing else. A code is added by appending a union member (the header comment says each tool adds the codes it first emits); errors.test.ts has optional 'accepts X as a code' tests but none was added for UI_DUMP_FAILED. | src/domain/shared/errors.ts | Adding ELEMENT_NOT_FOUND is a one-line edit to errors.ts in the phase that first throws it (the domain or application phase, as horizon 18 did in its slice phase, not the wiring phase); spec section 25 lists ELEMENT_NOT_FOUND but no code for 'several matches', so that code choice needs a decision. |
| Tool Result envelope has no structured details | src/application/tool-result.ts defines `ToolFailure = { ok:false, error:{ code, message, hint? } }`; `toFailure` copies only code/message/hint from a DomainError and turns any other thrown value into COMMAND_FAILED, and `runTool` is called once in src/interface/mcp/server.ts around every Tool's run, with tool-result-mapper.ts JSON-stringifying the result and setting isError. There is no details/data field anywhere on the failure path. | src/application/tool-result.ts | With errors.ts limited to a new code and tool-result.ts/server.ts unchanged, the several-matches list can only travel as text inside message or hint of a thrown DomainError (capped in length); a structured list would mean editing DomainError, tool-result.ts and its tests, which all seventeen Tools share - the plan must pick one and say so. |
| Zod input shape versus INVALID_ARGUMENT | defineTool runs `z.object(inputShape).parse(input)` and the MCP SDK also validates inputSchema before the handler; a zod failure is not a DomainError, so it never becomes INVALID_ARGUMENT with a hint (toFailure would map a thrown ZodError to COMMAND_FAILED). Existing Tools keep zod loose (`z.string()`, `z.number()`, `.optional()` for max_width) and do rule checks in domain value objects. | src/interface/mcp/tool-definition.ts | Declare `text` and `id` as `z.string().optional()` with no min/refine, and let the Selector value object reject neither-given, empty and over-long values with INVALID_ARGUMENT after the Device lookup; a zod-level 'at least one' rule would break both the code and the rule order. |
| Value object and *_RULE convention | src/domain/input/typed-text.ts is the model: `export const TYPED_TEXT_MAX_LENGTH`, `export const TYPED_TEXT_RULE = '1 to 40 printable ASCII ...'`, and `TypedText.parse(raw)` throwing `new DomainError('INVALID_ARGUMENT', `Invalid text: ${JSON.stringify(raw.slice(0, 80))}`, `Use ${TYPED_TEXT_RULE}, e.g. ...`)`; the Tool group file imports the rule constant into its description. IMAGE_POINT_RULE in screen-point.ts follows the same shape. | src/domain/input/typed-text.ts | Selector should be `Selector.parse(...)` plus an exported SELECTOR_RULE (and max-length constant) reused in the hint and in the Tool description, with the echoed raw value truncated. |
| Application test conventions | Application tests use hand-written fakes that record calls, not vi.fn: `catalog(devices)` returning `{listDevices}`, `device(state)` built with DeviceId.parse (NAME 'Medium_Phone_API_36.1', SERIAL 'emulator-5554'), `fakeReader(result: UiTree \| Error)` with `calls: string[]` (dump-ui.test.ts) and `fakeTapper()` with `calls: {address, point}[]` (tap-screen.test.ts). These helpers are local to each test file, not shared, and errors are asserted with `rejects.toMatchObject({code, hint})`. | src/application/dump-ui.test.ts | The new use-case test re-declares the same local fakes (copying, not importing) and proves call order with one shared call log across reader and tapper; 'no tap on refusal' is `tapper.calls` equal to []. |
| Fake Command Runner | `FakeCommandRunner` lives in src/infrastructure/command/fake-command-runner.ts with `respondWith`, `respondWithSequence`, `respondWithBytes`, `failNotFound`, `failTimeout` and a `calls: RecordedCall[]` log; android-ui-tree-reader.test.ts shows the pattern with `dumpCapture(kase)`/`catCapture(kase)` helpers and exact arg arrays for rm, dump and cat. It is under src/infrastructure, so application and domain tests cannot import it (guard g2 applies to test files under src/application too). | src/infrastructure/command/fake-command-runner.ts | A test that drives real fixtures through reader + tapper with the Fake Command Runner must live under src/infrastructure or src/interface, not src/application; the use-case test uses fake ports only. |
| Dump fixtures and concrete test values | Fixtures are named `uiautomator-cat.<case>.stdout.txt` (the XML) and `uiautomator-dump.<case>.*` (the dump step) for cases success-tap-target (21 nodes), success-settings (78), success-heavy (90), success-escapes (7). In tap-target every text is unique: 'Tap me' Button [0,210][420,336] id '' (centre 210,273), 'taps: 0' [0,336][1080,407], 'Test App' [42,101][253,172], and ids android:id/content and android:id/action_bar occur once each; in settings 'Search Settings' has unique id com.android.settings:id/search_bar_title [189,143][578,214] (centre 383.5,178.5 - a half-pixel case), android:id/title, android:id/summary and android:id/icon occur 10 times each (12 in heavy), and 'Notifications' + android:id/title [221,1214][460,1271] is a unique text+id pair. | src/infrastructure/android/__fixtures__/uiautomator-cat.success-settings.stdout.txt | No fixture has a repeated non-empty text, so the several-matches-by-text case needs a hand-built UiTree in the unit test, while several-matches-by-id can use android:id/title (10 matches, which also exercises the list cap); the Search Settings bounds force the plan to state the rounding rule. |
| Inverted bounds in fixtures | No fixture node has zero-area bounds, but success-settings has 2 inverted nodes ([0,2391][1080,2337] id '' and [189,2391][1038,2337] id com.android.settings:id/text_frame) and success-heavy has 9, including selectable ones: text 'Modes' id android:id/title [221,294][350,145] and android:id/summary [221,2386][873,2337]. Their centres still fall inside the 1080x2400 screen (e.g. Modes -> 285,219), so a screen-range check alone would not catch them. | src/infrastructure/android/__fixtures__/uiautomator-cat.success-heavy.stdout.txt | The usable-Bounds rule must explicitly require right > left and bottom > top in addition to the centre-in-screen check, and text 'Modes' in the heavy fixture is a ready unit-test value for the unusable-Bounds refusal. |
| Horizon-18 ledger: files per phase | The status JSON has no touched-files field, only `unplannedFiles` and free-text `notes`: the slice phase (dump-ui-slice) changed ui-tree-reader.ts, dump-ui.ts + test, android-ui-tree-reader.ts + test, errors.ts and decisions.md; the wiring phase (wire-ui-dump) changed dump-tools.ts (new), src/interface/main.ts (+5), tool-definitions.test.ts, docs/smoke/horizon-18-ui-dump-smoke.md (new) and decisions.md; GLOSSARY.md (+4 terms) was touched in the parser phase. The only recorded unplanned file was docs/roadmaps/emulator-mcp/discoveries.md. | docs/roadmaps/emulator-mcp/horizons/horizon-18-android-ui-dump-trimmed-json-roadmap.status.json | Name up front per phase: errors.ts in the phase that first throws ELEMENT_NOT_FOUND, GLOSSARY.md (Selector, Match) in the domain phase, and main.ts, tool-definitions.test.ts and docs/smoke/horizon-19-*.md in the wiring phase, plus decisions.md and discoveries.md as memory files every phase may append to. |
| Docs: no README | There is no README.md at the repo root (root holds GLOSSARY.md, docs, src, tools, package.json, configs); outside docs/roadmaps, `ui_dump` is mentioned only in GLOSSARY.md, docs/emulator_mcp.md (the spec) and docs/smoke/horizon-18-ui-dump-smoke.md. GLOSSARY.md already defines UI Tree, UI Element, Bounds, Trimmed Dump, Screen Point and Tap, but not Selector or Match. | GLOSSARY.md | Drop any 'README tool list' step from the plan; the doc edits are GLOSSARY.md (add Selector and Match with _Avoid_ lines in the existing format) and the new smoke record only. |
| Baseline ref convention | `git for-each-ref refs/baselines` lists horizon-09 through horizon-18 and no horizon-19; refs/baselines/horizon-18 is 46002dd (the Horizon 17 commit), HEAD is abfe33f (the Horizon 18 commit), and the tree is dirty only in docs/roadmaps (decisions.md, discoveries.md, a renamed status file, untracked .tmp/). Horizon 18 created its ref with `git update-ref refs/baselines/horizon-18 HEAD` before any edit and checked with `git rev-parse refs/baselines/horizon-18`, `git diff --name-only refs/baselines/horizon-18 -- <paths>` and `git status --porcelain -- <paths>`; rollback is `git update-ref -d`. | docs/roadmaps/emulator-mcp/decisions.md | Phase 1 starts with `git update-ref refs/baselines/horizon-19 HEAD`, and each phase's unchanged check is `git diff --name-only refs/baselines/horizon-19 -- <fixed files>` printing nothing plus `git status --porcelain` for untracked files; the correct fixed path is src/interface/main.ts and the Command Runner is src/infrastructure/command/. |
| guard g1: domain layer imports | eslint no-restricted-imports blocks src/domain/**/*.ts (tests included) from importing application, infrastructure, interface, child_process or fs. The Selector, match and centre files sit in src/domain/ui and may import only ../shared/errors.js, ./ui-tree.js and ../input/screen-point.js (type ScreenPoint). | eslint.config.js | Domain tests must build UiTree literals by hand; they cannot read the __fixtures__ XML (needs fs and the infrastructure parser), so fixture-derived values are copied in as constants. |
| guard g2: application layer imports | src/application/**/*.ts may not import src/infrastructure or src/interface; existing use cases import only domain ports and ./device-lookup.js. The new use case needs DeviceCatalog, UiTreeReader, ScreenTapper, the new domain Selector/match functions and lookUpBootedDevice, all of which are allowed. | eslint.config.js | The use-case file and its test stay on domain ports with hand-written fakes; no FakeCommandRunner, Adb or parseUiTree import in src/application. |
| guard g5: npm run check | `npm run check` (strict tsc --noEmit, eslint, vitest run) is the only automated gate and must pass with no emulator; strict TypeScript settings make `hint` and optional fields exactOptional-style (DomainError assigns hint only when defined, and screen_screenshot passes `maxWidth: undefined` explicitly). No git hook or CI runs it. | package.json | Every phase ends with `npm run check` green; the use-case input type should declare `text?: string \| undefined` / `id?: string \| undefined` (or the Tool must omit absent keys) so passing optional zod values type-checks. |

## Repo guards this plan works under

| Enforces | Fires | Defined in | Phases |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: the new files under src/domain/ui (and their tests) import only ../shared/errors.js, ./ui-tree.js, ./selector.js and the ScreenPoint type from ../input/screen-point.js - nothing from application, infrastructure or interface, and no fs, so tests build UiTree literals by hand instead of reading fixture files. |
| Files under src/application may not import from src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: src/application/tap-element.ts and its test import only domain ports and types plus ./device-lookup.js; the test uses hand-written fake ports and does not import FakeCommandRunner, Adb or the dump parser from src/infrastructure. |
| Files under src/infrastructure may not import from src/interface (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | applies repo-wide; no phase-specific note |
| console.* is an error everywhere except console.error, because stdout carries the MCP protocol (no-console); type-aware typescript-eslint recommended rules also apply. | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: no console.* call is added.; Phase 2: the new group file and main.ts add no console.* call; results travel only through the Tool Result envelope. |
| npm run check (strict tsc --noEmit, eslint, vitest run) must pass with no emulator running. | run by hand / by VERIFY as the automated gate; no git hook or CI runs it | package.json (scripts.check) + docs/roadmaps/emulator-mcp/decisions.md | Phase 1: the phase is done only when `npm run check` passes with no emulator running.; Phase 2: `npm run check` must pass with no emulator running; the emulator is needed only for the hand-run smoke record, which is not part of the automated gate. |

## Out of Scope

- Changing the coordinate ui_tap, ui_swipe or gesture-tools.ts in any way (including adding a selector argument to ui_tap) — the user chose a separate Tool and existing Tool files stay unchanged.
- Contains, prefix, case-insensitive or regex matching — the user chose exact equality only.
- A content-desc (accessibility label) selector, or selecting by type/class — ui_dump does not return content-desc, and adding fields means editing the ui_dump slice.
- An index or 'nth match' argument, or picking the first/topmost/clickable match — the user chose refuse-and-list; nothing is tapped by guess.
- Adding fields to ui_dump (clickable, enabled, content-desc, visible) or changing its node-keeping rule or parser — ui_dump is horizon 18's finished Tool and stays byte-identical.
- Accepting Bounds or a dump the agent already holds, or caching a UI Tree between calls — the server is stateless and every selector tap takes a fresh dump.
- Waiting or retrying until the Element appears, and scrolling to find it — that is ui_wait_for and a later horizon; this Tool makes one dump and one decision.
- ui_wait_for and ui_assert over the UI Tree — separate Tools in the vision, one Tool per horizon.
- A selector argument for ui_type (focus a field then type) or selector-based swipe — different Tools, not asked for.
- A read-back after the tap to prove it had an effect — success means the device accepted the command, as for ui_tap and ui_type.
- open_url — next in the agreed build order after this Tool, with its own open quoting question and missing test target.
- Any iOS behaviour, including an UNSUPPORTED_ON_IOS_SIMCTL path for this Tool — Android only this horizon; no iOS catalog or driver exists yet.
- Reading the screen size with wm size, or handling rotation, wm size overrides and cutouts — horizon 18 decided screenSize comes from the root node Bounds and builds nothing for rotation.
- Editing adb.ts, the Command Runner or adding a per-call timeout — earlier decisions keep them fixed; needing such an edit is a stop-and-replan.
- Widening the Tool Result envelope for all Tools (for example a structured details field on errors) as a general refactoring — it would change code every existing Tool uses; only what this Tool strictly needs is decided in the plan.
- Extracting a shared helper from the existing tap, dump or lookup use cases, or merging the new Tool into ui-tools.ts — existing Tool code is not changed and the 'One place to define a Tool' work is already delivered.
- A new tools/test-apk variant carrying resource ids, and fixing the README/usage text that still says four variants — the id selector is proven on the Settings screen; the doc fix is unrelated housekeeping.
- The 'Boot port and Ownership' backlog refactoring — this horizon does not touch device lifecycle; it is carried forward in the next brief.
- An eslint rule forbidding image-library, XML-library and node:zlib imports outside src/infrastructure — still a grep check; this horizon adds no library.
- New runtime dependencies or new device Captures — no new device command is introduced; the dump and input tap Captures from horizons 17 and 18 are reused.
- A separate phase per layer (domain rule, then use case) - not a YAGNI failure but the small-slice rule: the Selector, the Match rule and TapElement are one small slice consumed only by the Tool, so they are one phase.
- A capture/probe phase recording real device behaviour - fails gate 'is it needed now': no new device command is run; the uiautomator dump and input tap Captures from horizons 17 and 18 are reused.
- A new infrastructure adapter or port for selector taps - fails gate 'does it already exist': AndroidUiTreeReader and AndroidScreenTapper already do the dump and the tap and are reused unedited.
- A fixture-driven test that runs the recorded dump XML through the real reader and tapper with the Fake Command Runner (rm, dump, cat, input tap order) - fails gate 'is it needed now': both adapters are already tested against those fixtures, the use-case test pins read-before-tap with fake ports, and the real-emulator smoke proves the chain end to end; add it only if the smoke shows a gap.
- A structured details field on the error envelope (DomainError / tool-result.ts) to carry the Match list as data - fails gate 'smallest change that works': it would edit code all seventeen existing Tools share; the list travels as capped text in the message (decision already made).
- Contains / case-insensitive / regex matching, a content-desc or type Selector field, and an index or 'first match' argument - fail gate 'was it asked for': the user chose exact text and/or id and refuse-and-list.
- Waiting, retrying or scrolling until the UI Element appears, and a read-back proving the tap had an effect - fail gate 'was it asked for': that is ui_wait_for / ui_assert in a later horizon; this Tool makes one dump and one decision.
- Editing the ui_tap and ui_dump descriptions to mention ui_tap_element, or extracting a shared helper from TapScreen / DumpUi - fails gate 'smallest change that works' and breaks the fixed decision that gesture-tools.ts, dump-tools.ts and the existing use cases stay unchanged.
- A new tools/test-apk variant with resource ids and repeated texts for the smoke - fails gate 'is it needed now': the Settings screen already gives a unique id, a text + id pair and a repeated id.
- An 'accepts ELEMENT_NOT_FOUND as a code' test in errors.test.ts - fails gate 'is it needed now': the codes are exercised by the domain and use-case tests, and horizon 18 added none for UI_DUMP_FAILED.
- A per-call timeout so a hanging device cannot exceed the 60 s MCP client limit - fails gate 'is it needed now' and would edit adb.ts, which earlier decisions keep fixed; a normal call is about 3 s.

## Required Materials

| Name | Kind | Why | How to get it |
|---|---|---|---|
| A hand-started, booted Android emulator with adb on PATH and the tap-target test app installed | tool | The manual smoke run of the phase that adds the ui_tap_element Tool must prove a real tap by text, by id and by both, plus the two refusals. | Start an AVD by hand (not through device_boot, which the server stops on exit) and install the tap-target variant built by tools/test-apk/build.sh. |

## Success Criteria

- Done and correct means all of the following are observable. (1) An MCP client lists eighteen Tools, the new one last, defined in its own new Tool group file under src/interface/mcp/ and spread last in src/interface/main.ts; the test that pins Tool count and order is updated to eighteen. (2) Input is the Device plus a Selector carrying text, id, or both; a Selector with neither field, or with an empty field, returns INVALID_ARGUMENT with a hint, and the Device lookup runs before Selector validation (unknown Device plus bad Selector reports DEVICE_NOT_FOUND). (3) Each call takes a fresh UI Tree through the existing UI Tree Reader port, keeps the Elements where every given field EQUALS the Element's value exactly (case-sensitive, whole string, both fields must hold when both are given), and then: exactly one match -> its Bounds centre is computed as a Screen Point in real screen pixels and tapped once through the existing Screen Tapper port, and the result is ok:true with the matched Element (bounds, text, type, id) and the tapped Screen Point; zero matches -> ok:false with the new code ELEMENT_NOT_FOUND and a hint to call ui_dump, nothing tapped; two or more matches -> ok:false with the new code ELEMENT_NOT_UNIQUE, nothing tapped, with the match count and the first 5 matching UI Elements and their Bounds listed in the message. (4) A centre that falls outside the UI Tree's screenSize, or Bounds with no area, is never sent to the device; the call fails with a classified error. (5) Failures of the dump or the tap keep their existing codes (DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, UI_DUMP_FAILED, COMMAND_FAILED, COMMAND_TIMEOUT); when the dump fails no tap command is run. (6) ELEMENT_NOT_FOUND and ELEMENT_NOT_UNIQUE are added to ErrorCode in src/domain/shared/errors.ts by this horizon and are emitted by this Tool. (7) Unit tests with fake ports, needing no emulator, cover: Selector validation, matching by text only / id only / both, zero / one / several matches, centre calculation (including the known 'Tap me' Bounds 0,210,420,336 -> 210,273), the unusable-Bounds case, call order (dump before tap, no tap on refusal), with the Tool's argument hand-off covered in src/interface/mcp/tool-definitions.test.ts. (8) `npm run check` (typecheck, eslint with layer rules, vitest) is green. (9) A diff against the baseline ref refs/baselines/horizon-19 (taken before the first edit) shows gesture-tools.ts, dump-tools.ts, ui-tools.ts, adb.ts, the Command Runner, tap-screen.ts, dump-ui.ts, android-screen-tapper.ts and android-ui-tree-reader.ts unchanged; the only existing files edited are those every new Tool edits (main.ts, errors.ts, the Tool count/order test, GLOSSARY.md). (10) A real-emulator smoke record docs/smoke/horizon-19-*.md shows, with predictions written first: a tap by text on the tap-target app ('Tap me', label goes from 'taps: N' to 'taps: N+1' as read by ui_dump), a tap by id and by text+id on the Settings screen, a no-match call returning ELEMENT_NOT_FOUND, and a several-matches call returning the refusal list with the screen unchanged.
- Add Selector matching and the TapElement use case: The TapElement use case in src/application/tap-element.ts exists and its unit tests pass under `npm run check`: with fake ports it taps the centre of the single matching UI Element once after one fresh UI Tree read, and taps nothing on an invalid Selector, zero Matches, several Matches or an untappable Match.
- Add the ui_tap_element Tool to the server: The smoke record docs/smoke/horizon-19-ui-tap-element-smoke.md shows the server listing ui_tap_element as the eighteenth Tool and, with predictions written first, a real tap by text, by id and by text + id plus the ELEMENT_NOT_FOUND and ELEMENT_NOT_UNIQUE refusals, with `npm run check` green.

## Alignment Preview

Lite path: the preview was shown in chat and planning continued without a confirmation round. The user was not asked to confirm four choices the plan fixed after discovery: the Tool name `ui_tap_element`; the new code `ELEMENT_NOT_UNIQUE` for several matches, with the count and first 5 matches as text in the message; `ELEMENT_NOT_FOUND` for a single match with no tappable area; the centre rounded down. Changing any of them before execution is a REPLAN amendment, not a new horizon.

## Quality Gate

- **Path:** lite — one critic pass, no verification call, no healer call.
- **Raised:** 0 blockers, 1 major, 10 passing dimensions (lowest score 7, `testable-rubrics`).
- **Healed (by the orchestrator, as text edits; the critic was not re-run):** `success-coverage` scored 6 because the success definition still asked for Fake Command Runner tests the plan defers, named only one of the two new error codes, and did not name the several-matches code. The success definition now says fake ports, names `ELEMENT_NOT_FOUND` and `ELEMENT_NOT_UNIQUE`, and states the first-5 cap.
- **Also fixed from minor notes:** the phase name quoted in phase 2's inputs; the vocabulary term 'Element' renamed 'UI Element'; the hand-off check reworded so it can be shown in the test file (run returns the fake's value, a thrown DomainError propagates); the description key phrase changed to 'ui_tap for a tap by coordinates', which the Tool's own name cannot satisfy.
- **Accepted debt (3):** phase 1's test lists may push it past the rough 250-changed-line guide; several out-of-scope entries repeat the same exclusion; one failure example in phase 2 ('two calls to execute') has no matching pass criterion.
- **Verdict:** passed after healing one major issue.

## Cost

5 Agent calls against a budget of 5–7 (analysis, discovery, phase breakdown, rubrics, critic). No stage overran. One earlier `plan --like` call in the same session returned 'does not fit' and is not counted here.

## Full analysis

**Domain shape:** business — The objective is about the mobile-automation domain itself — a Selector that identifies an Element in the UI Tree and the rule for when a tap is allowed or refused — and vision.md plus the horizon 1 and horizon 6 decisions fix the project as business-shaped with one bounded context.

| Term | Meaning |
|---|---|
| Tool | One named operation the MCP server offers to an agent, defined by defineTool with a validated input shape and always answering in the Tool Result envelope. |
| Device | An Android emulator the agent names by Name or Address; this Tool needs a Booted Device, found through the Device lookup. |
| UI Tree | The flat list of Elements plus the screenSize that the UI Tree Reader returns for the screen currently shown, in real screen pixels. |
| UI Element | One node of the UI Tree, carrying Bounds, text, type and id exactly as ui_dump returns them. |
| Bounds | The left, top, right and bottom edges of an Element in real screen pixels. |
| Selector | The agent's description of the Element to tap: a text, an id, or both, each of which must equal the Element's value exactly. |
| Match | An Element for which every field given in the Selector equals the Element's value; a tap happens only when there is exactly one Match, otherwise the Tool refuses. |
| Screen Point | An x, y position in real screen pixels; here the centre of the matched Element's Bounds, handed to the Screen Tapper to tap. |

**Assumptions**

- Horizon 18 completed as planned: ui_dump is the seventeenth Tool, refs/baselines/horizon-18 exists and no horizon-19 ref exists yet (checked), and src/domain/ui/ui-tree.ts already defines UiTree { screenSize, elements[{ bounds{left,top,right,bottom}, text, type, id }] } with the UiTreeReader port.
- Tool shape is decided: a new separate Tool in a new group file; the coordinate ui_tap and gesture-tools.ts are not edited. The final Tool name and file name are fixed in the plan (working name ui_tap_element).
- Matching is decided: text and/or id, exact equality only, AND when both are given; no contains/regex mode, no content-desc, no index argument.
- Several matches is decided: refuse, tap nothing, list the matching Elements with their Bounds.
- No match returns the new code ELEMENT_NOT_FOUND (a spec section 25 name), added to ErrorCode by this Tool because it is the first to emit it (orchestrator assumption, consistent with the horizon 1 decision).
- The server stays stateless: every call takes a fresh dump (dump, match, compute centre, tap); the Tool never accepts a dump or Bounds the agent already holds (orchestrator assumption, consistent with the horizon 17 stateless decision).
- The tap reuses the existing ScreenTapper port and AndroidScreenTapper with a Screen Point in real screen pixels; no Image Point, image size or screen size arguments are needed because ui_dump Bounds are already real screen pixels and horizon 17 proved screenshot pixels equal input tap coordinates.
- The dump reuses the existing UiTreeReader port and AndroidUiTreeReader as they are; a new application use case composes the two ports, and the existing DumpUi and TapScreen use-case files are not edited.
- The Selector is a new domain value object and the match is a pure domain function, placed in src/domain/ui/ beside the UI Tree types; neither imports anything outside the domain.
- Selector values are only compared in memory against the UI Tree and never reach a command line, so no shell whitelist is needed; the value object still rejects a missing-both Selector, an empty field and an over-long value (cap fixed in the plan) with INVALID_ARGUMENT.
- An empty string is not a valid Selector field, because most Elements have text "" or id "" and an empty value would match almost everything.
- The id field is matched against the full resource id exactly as ui_dump returns it (for example com.android.settings:id/..., android:id/content); no short-name form is accepted.
- The centre is the whole-pixel midpoint of the Bounds ((left+right)/2, (top+bottom)/2, rounded by one stated rule), matching the spec's centre formula and the horizon 17 probe that tapped 'Tap me' at its centre.
- Only one new error code is added. The several-matches refusal and the unusable-Bounds failure reuse an existing code or ELEMENT_NOT_FOUND with a distinct message and hint; which one is fixed in the plan, with the match list carried in the error text inside the unchanged { code, message, hint } envelope and capped in length.
- Rule order follows the other input Tools: Device lookup first, then Selector validation, then dump, match, tap.
- Success means the device accepted the tap command; the Tool does no read-back to prove the tap had an effect (as ui_tap and ui_type).
- Result fields are camelCase and the Tool takes { device, ... } with device = name or adb serial, as every device Tool does.
- Timing fits: ui_dump took about 2.2 s on the heaviest measured screen and input tap under 1 s, so a normal selector tap is about 3 s, well inside the 60 s MCP client limit; the 30 s Adb default is kept and adb.ts is not edited.
- Smoke targets exist without new build work: the tap-target test app proves a tap by text ('Tap me', Bounds 0,210,420,336, id empty), and the Settings system screen proves id and text+id (64 of 78 Elements carry an id) and gives repeated values for the several-matches case; no new tools/test-apk variant is built.
- Lite planning path: about three phases; no capture or probe phase is needed because no new device command is run (dump and input tap Captures already exist).
- Domain shape stays business with the one bounded context Device Automation, as vision.md and the horizon 1 and horizon 6 decisions fix.
- Fixed by the plan, not yet confirmed by the user: the Tool is named ui_tap_element; several matches return the new code ELEMENT_NOT_UNIQUE with the count and the first 5 matches as text in the message; a single match with no tappable area returns ELEMENT_NOT_FOUND; the centre is rounded down.

**Risks**

- The screen can change between the dump and the tap (about 2 s apart: animation, scroll, a dialog appearing), so the tap may land on a different Element; the server cannot detect this and success only means the tap command was accepted.
- Exact matching on text or id is often ambiguous on real screens (list rows sharing android:id/title, repeated labels), so the refusal path may be hit often; with no index argument the agent's only fallbacks are giving both fields or tapping the listed Bounds with the coordinate ui_tap.
- The refusal list has no place in the current error envelope ({ code, message, hint }); putting many Elements in the text can be long, and widening the envelope would edit application code that all seventeen existing Tools use, which conflicts with 'existing Tool code stays unchanged'. The plan must fix the form and a cap.
- The error code for the several-matches refusal is not decided: ELEMENT_NOT_FOUND is misleading for 'found too many', a new code is not in spec section 25, and INVALID_ARGUMENT blurs input errors with screen state. A poor choice makes agents react wrongly.
- Real dumps contain inverted or empty Bounds (bottom < top, for example [0,2391][1080,2337]) and ui_dump keeps every node; a centre computed from such Bounds can be off screen, and horizon 17 showed an off-screen tap exits 0 and silently does nothing. The Tool must check the centre itself or it reports a false success.
- ui_dump does not return clickable, enabled or visibility, so the single match may be a non-clickable label, a disabled control or an Element covered by another window; the tap is accepted but nothing happens.
- A parent and its child can both carry the same text or id (or one visual control appears as two nodes), turning a tap the agent sees as unambiguous into a refusal.
- Exact equality is strict about case, surrounding spaces, and decoded characters such as a newline (&#10;) in text; an agent copying text from a screenshot rather than from ui_dump may get ELEMENT_NOT_FOUND for an Element it can see.
- The target may be off screen (needs scrolling) or not yet drawn; the Tool neither scrolls nor waits, so it returns ELEMENT_NOT_FOUND and the hint must say so plainly.
- screenSize comes from the dump's root node Bounds and is unproven under rotation, a wm size override or cutouts (open question from horizon 18); the centre bounds check inherits that uncertainty.
- Worst-case duration is not bounded at 60 s: the dump adapter makes three adb calls and the tap one, each with the 30 s Adb default, so a hanging device could exceed the MCP client limit before COMMAND_TIMEOUT is returned.
- The Fake Command Runner tests prove matching and call order, not behaviour on a device; an id selector can only be proven on the Settings screen, whose content differs between emulator images and may not give stable smoke predictions.
- Spec divergence: docs/emulator_mcp.md describes selector tap as an argument of ui_tap with { type, value } and a content_desc type; this horizon ships a separate Tool with text/id fields, so the vision's wording 'ui_tap (coordinates and selector)' is met by two Tools, and the Tool descriptions must make the split clear to agents.
- The 'existing files unchanged' rule can be broken by accident when wiring (main.ts, errors.ts and the Tool count test must change; gesture-tools.ts, dump-tools.ts, adb.ts and existing use cases must not); the baseline ref refs/baselines/horizon-19 must be taken before the first edit or the check is meaningless.
- The smoke run boots or reuses an emulator; server exit cleanup stops an emulator the server booted through device_boot, so a hand-started emulator is needed for a stable smoke (recorded in horizon 17).
