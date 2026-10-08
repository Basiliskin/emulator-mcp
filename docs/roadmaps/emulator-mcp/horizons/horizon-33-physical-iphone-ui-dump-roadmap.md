# Horizon 33 — ui_dump on the Physical iPhone

## Summary

**What we are doing:** make `ui_dump` work on the USB iPhone. Appium can hand back the screen as XML ("page source"); we record a real sample first, then turn it into the same element list ui_dump gives for an emulator.

**Why:** the iPhone is the only place App Store apps can be walked, and ui_dump is the next Tool in the agreed order. Nothing in the repo records what the phone's XML looks like, so guessing would repeat earlier corrections.

**At a glance:** 4 phases · complexity Medium · main risk: the real XML differs from what the plan expects (fix by phase amendment or REPLAN) · testing focus: fixtures, error codes, routing, honest smoke record.

**Planned on the lite path.** No critic/healer gate ran; quality rests on discovery of the real code and your confirmation of the four-phase split. REVIEW mode is available before executing.

## Order of work

1. Record the iPhone page source as a fixture
2. Add a page-source read to the Appium client
3. Turn iPhone page source into the UI Tree  (after: Record the iPhone page source as a fixture)
4. Let ui_dump read the iPhone and smoke-test it  (after: Add a page-source read to the Appium client, Turn iPhone page source into the UI Tree)

Phase 1 is a hand step: it needs the phone plugged in and Appium running, and blocks if they are not.

## Implementation plan

### Phase 1 — Record the iPhone page source as a fixture

Technical ID: `ios-page-source-fixture` · Device · cross-cutting · small

**Goal:** Real Appium page-source XML from the Physical iPhone is saved in the repo and described, so the mapper is built on what the phone actually returns.

**Why:** Nothing in the repo records what Appium returns for an iPhone screen (the Android parser reads a different XML). Building the mapper on a guessed shape would repeat the guesses earlier horizons had to correct, so a real capture comes first. This is a hand step: it needs the phone plugged in and Appium running.

**Changes:**
- Start a session by hand with the same capabilities AppiumSession uses (docs/physical-iphone-setup.md), then `curl GET <APPIUM_URL>/session/<id>/source` for two screens: the iPhone home screen, and a screen with a text field and an on-screen keyboard (a search field is enough).
- Save each response body (the `value` string, unmodified apart from redaction) as the two fixture files. Before saving, replace any personal text (names, messages, account details, notifications) with neutral text by hand and say so in the probe doc; choose screens that need little of this.
- Probe doc (modelled on docs/smoke/horizon-18-xml-parsing-probe.md): date, phone model and iOS version, Appium version, the curl commands, a captures table (file, bytes, element count, seconds the call took), then the facts the mapper needs: root element, which attributes appear on elements (type, name, label, value, x, y, width, height, visible, enabled, focused), whether elements are nested or flat, how the screen size can be read, whether off-screen or hidden elements appear, and how a secure text field looks. State the unit of x/y/width/height (points) next to the 960x2078 pixel screenshot of the same screen.
- If the phone is offline, stop at this phase as blocked with the reason; do not write a fixture from memory or documentation.

**Files / areas:**
- src/infrastructure/ios/__fixtures__/appium-page-source.home.xml (new)
- src/infrastructure/ios/__fixtures__/appium-page-source.text-field.xml (new)
- docs/smoke/horizon-33-ios-page-source-probe.md (new)

**How to verify:**
- The fixtures are real captures: `grep -c XCUIElementType src/infrastructure/ios/__fixtures__/appium-page-source.*.xml` shows at least 10 matches in each file.
- No personal data in the repo: The probe doc lists what was redacted, and `grep -n -i -E '@|passcode|apple id'` over the fixtures finds nothing identifying.
- The probe doc answers what the mapper needs: The doc states root element, attribute list, nesting, unit of the frame values, how screen size is read, hidden/off-screen elements, and the secure-text-field type, each with a short quoted line from a fixture.
- A missing phone is reported, not papered over: Either both fixtures exist as real captures, or the phase is recorded blocked with the reason and no fixture file exists.

**Done when:** two real, redacted page-source XML files and a probe doc listing the attributes, nesting and units the mapper will rely on, and every check under *How to verify* passes its bar.

**Depends on:** nothing — can start immediately

**Rollback:** Delete the new fixture and doc files; no device state is touched.

### Phase 2 — Add a page-source read to the Appium client

Technical ID: `ios-page-source-client` · Device · infrastructure · small

**Goal:** AppiumSession can return the page-source XML string of the iPhone screen for a UDID, reusing its session and failing with a specific error.

**Why:** The Appium client built for screenshots can open and reuse a session but cannot ask for the screen's element tree. Page source is one more read on the same session, so it belongs in the same client, with a failure code that names ui_dump instead of screenshots.

**Changes:**
- appium-session.ts: add `pageSource(udid): Promise<string>` using the existing withSession and read helpers with `GET /source`; accept only a string `value`, otherwise fail.
- Generalize the hard-coded SCREENSHOT_FAILED in the shared failure helper so each read names its own code (SCREENSHOT_FAILED for screenshot, UI_DUMP_FAILED for page source); APPIUM_UNAVAILABLE stays for unset or unreachable Appium. Make the retry hint say 'try again' without the word screenshot. Update the class comment, which says the client sends only session creation and screenshot reads.
- Tests with the existing scripted fake fetch: page source returns the XML text; the session is reused between a screenshot and a page-source call; an `invalid session id` reply opens a new session once; a non-string value gives UI_DUMP_FAILED; an unreachable Appium gives APPIUM_UNAVAILABLE. Existing screenshot tests pass unchanged.

**Files / areas:**
- src/infrastructure/ios/appium-session.ts
- src/infrastructure/ios/appium-session.test.ts
- src/domain/shared/errors.ts (only if UI_DUMP_FAILED is not already allowed for the Appium failure type)

**How to verify:**
- One session serves both reads: A test asserts that a screenshot followed by a page source opens one session (one POST /session).
- Each failure has the right code: Tests assert the code and a non-empty hint for: non-string value, HTTP error from /source, unreachable Appium, and unset settings.
- Layer boundaries and comments hold: `npm run lint` passes (g1).
- Failure tests would fail if the code were wrong: Removing the string check in pageSource makes at least one test fail.

**Done when:** AppiumSession.pageSource(udid) returns the XML text from a faked Appium, reuses and recovers its session, and fails with UI_DUMP_FAILED or APPIUM_UNAVAILABLE, and every check under *How to verify* passes its bar.

**Depends on:** nothing — can start immediately

**Guards:**
- g1: src/domain and src/application import nothing outward and no node I/O modules; infrastructure may not import interface — eslint.config.js, run by npm run lint

**Rollback:** Revert the phase's commit; no data or device state is touched.

### Phase 3 — Turn iPhone page source into the UI Tree

Technical ID: `ios-ui-tree-mapper` · Device · infrastructure · medium

**Goal:** An IosUiTreeReader turns the recorded page-source XML into the same UI Tree shape Android produces, from a faked Appium.

**Why:** ui_dump returns a flat list of elements with bounds, text, type and id. The iPhone returns a different XML (element names like XCUIElementTypeButton, frames as x/y/width/height) so the Android parser cannot read it; a second parser maps it to the same shape so later tools can treat both phones alike.

**Changes:**
- ios-ui-tree-xml-parser.ts: parse with saxes (already a dependency). For each element, `type` = the tag name, `id` = the `name` attribute (empty when absent), `text` = `label`, else `value`, else empty, `bounds` = {left:x, top:y, right:x+width, bottom:y+height} in the phone's points, `focused` from the `focused` attribute, `password` true for XCUIElementTypeSecureTextField. `screenSize` = the width and height of the XCUIElementTypeApplication element. Elements the fixture shows as not visible are left out; if the probe doc shows that drops on-screen elements, keep them. Return the same {kind:'tree'|'not-a-ui-tree'} outcome as the Android parser.
- ios-ui-tree-reader.ts: `IosUiTreeReader implements UiTreeReader` over a small `PhonePageSource` port ({pageSource(udid), isLocked(udid)}, structurally satisfied by AppiumSession). A locked phone fails with UI_DUMP_FAILED and the hint 'The iPhone is locked; unlock it by hand. This server never types a passcode.'; non-tree output fails with UI_DUMP_FAILED and a try-again hint.
- Tests read the two fixtures through the fixture helper (infrastructure tests only; domain and application tests never read files): element counts, one known button's type/id/text/bounds, a search or text field marked focused, a secure field marked password, screenSize equal to the application frame, malformed XML and non-hierarchy XML give not-a-ui-tree, a locked phone is refused without a page-source request.
- Do not change the Android parser or its tests.

**Files / areas:**
- src/infrastructure/ios/ios-ui-tree-xml-parser.ts (new)
- src/infrastructure/ios/ios-ui-tree-xml-parser.test.ts (new)
- src/infrastructure/ios/ios-ui-tree-reader.ts (new)
- src/infrastructure/ios/ios-ui-tree-reader.test.ts (new)
- src/infrastructure/ios/appium-page-source-fixture.ts (new, loads the two fixtures for tests)

**How to verify:**
- Output has the existing UI Tree shape: A test compares the mapped fixture to expected elements for at least three named elements (a button, a text field, a static text) including bounds.
- The mapper follows the recorded XML: Each attribute the parser reads appears in at least one fixture element (checked with grep in the review).
- Bad input and a locked phone are classified: Tests assert not-a-ui-tree for malformed and wrong-root XML, and UI_DUMP_FAILED plus the unlock hint for a locked phone with no pageSource call made.
- Layers hold and Android is untouched: `npm run lint` passes (g1).

**Done when:** IosUiTreeReader returns a UiTree with correct elements and screen size from the recorded page source, refuses a locked phone, and reports unreadable XML as UI_DUMP_FAILED, and every check under *How to verify* passes its bar.

**Depends on:** Record the iPhone page source as a fixture

**Guards:**
- g1: src/domain and src/application import nothing outward and no node I/O modules; infrastructure may not import interface — eslint.config.js, run by npm run lint; fixture files are read only by infrastructure tests or helpers, never by domain or application code

**Rollback:** Revert the phase's commit; no data or device state is touched.

### Phase 4 — Let ui_dump read the iPhone and smoke-test it

Technical ID: `ios-ui-dump-wiring` · Device · cross-cutting · medium

**Goal:** ui_dump on the iPhone's UDID returns its UI Tree through the unchanged DumpUi flow, the descriptions say so, and a smoke document records a real run or states it was not run.

**Why:** DumpUi already reads a tree through a port; only the device lookup (the iPhone is not in its catalog) and the reader (adb-only) differ. One router picks the reader by device kind, as the screenshot router does, so ui_dump needs no new rules and the other UI tools stay Android-only.

**Changes:**
- platform-ui-tree-reader.ts: `PlatformUiTreeReader implements UiTreeReader` sending a Physical Device (isPhysical) to IosUiTreeReader and every other device to AndroidUiTreeReader; test both routes with fake readers.
- main.ts: build one IosUiTreeReader over the existing AppiumSession and give DumpUi `[catalog, iosCatalog]` with the router. Leave TapElement, WaitForScreenChange, GetScreenInfo and TypeSecret on `[catalog]` and the Android reader, so the iPhone still gets DEVICE_NOT_FOUND there.
- dump-ui.test.ts: a case where the device is found only in the second catalog. dump-tools.ts description: iPhone supported, bounds and screenSize in points for the iPhone and screen pixels on Android, errors now include APPIUM_UNAVAILABLE and the locked-phone message. server-instructions.ts: remove 'UI Tools support Android only' wording that is now false for ui_dump while keeping UNSUPPORTED_ON_PHYSICAL_DEVICE in the text; update the keyword list in tool-definitions.test.ts to match.
- docs/physical-iphone-setup.md: say ui_dump now works. Smoke doc modelled on horizon 32's: ui_dump on the phone's UDID returns elements and a screenSize in points, a locked phone gives the unlock message, Appium down gives APPIUM_UNAVAILABLE, and an unrelated Tool such as ui_tap_element still says DEVICE_NOT_FOUND. If the phone is offline, record 'not run' with the reason instead of results.

**Files / areas:**
- src/infrastructure/ui/platform-ui-tree-reader.ts (new)
- src/infrastructure/ui/platform-ui-tree-reader.test.ts (new)
- src/interface/main.ts
- src/application/dump-ui.test.ts
- src/interface/mcp/dump-tools.ts
- src/interface/mcp/server-instructions.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/physical-iphone-setup.md
- docs/smoke/horizon-33-physical-iphone-ui-dump-smoke.md (new)

**How to verify:**
- Each device kind gets its own reader: A test for an emulator, a Remote Device and a Physical Device asserts which fake reader was called.
- Only ui_dump gained the iPhone: `git diff src/interface/main.ts` shows the iosCatalog added to DumpUi only (plus the new reader wiring).
- Descriptions match behaviour: ui_dump's description says the iPhone is supported and in which units bounds are given.
- The smoke record is truthful: The smoke document exists; each row has a call, expected and result, or the whole document states 'not run' with the reason.
- Wiring tests would fail if the wiring were wrong: Removing iosCatalog from DumpUi in main.ts makes a test or the smoke row fail.

**Done when:** ui_dump accepts the iPhone's UDID and returns its UI Tree, other UI Tools are unchanged for the phone, descriptions are accurate, and a smoke document records a real run or says it was not run, and every check under *How to verify* passes its bar.

**Depends on:** Add a page-source read to the Appium client, Turn iPhone page source into the UI Tree

**Guards:**
- g1: src/domain and src/application import nothing outward and no node I/O modules; infrastructure may not import interface — eslint.config.js, run by npm run lint; main.ts is in interface and may import infrastructure, application code may not

**Rollback:** Revert the phase's commit; no data or device state is touched.

## Discovery findings

| Area | Finding | Where |
|---|---|---|
| ui_dump today | DumpUi.execute looks up a booted device in [catalog], reads a UiTree from a UiTreeReader port and returns screenSize plus elements {bounds,text,type,id}; the iPhone is not in its catalog. | src/application/dump-ui.ts; src/interface/mcp/dump-tools.ts |
| UI Tree shape | UiTree = {screenSize, elements[]}; UiElement = {bounds{left,top,right,bottom}, text, type, id, focused?, password?}, flat with no parent fields. | src/domain/ui/ui-tree.ts |
| Android parser | ui-tree-xml-parser.ts uses saxes and requires a <hierarchy> root with <node bounds="[l,t][r,b]">; the port is UiTreeReader.read(BootedDevice). | src/infrastructure/android/ui-tree-xml-parser.ts; src/domain/ui/ui-tree-reader.ts |
| Appium client | AppiumSession has screenshot(udid) and isLocked(udid) over a cached session per UDID with one invalid-session retry; no page-source read and no '/source' anywhere in src; the failure helper hard-codes SCREENSHOT_FAILED. | src/infrastructure/ios/appium-session.ts |
| Routing | PlatformScreenCapturer picks IosScreenCapturer when isPhysical(device); only tools given [catalog, iosCatalog] reach the phone; TapElement, WaitForScreenChange, GetScreenInfo, TypeSecret get [catalog]. | src/infrastructure/screen/platform-screen-capturer.ts; src/interface/main.ts:113-150 |
| Recorded iOS XML | No iOS page source exists in the repo; src/infrastructure/ios/__fixtures__ holds only devicectl JSON. | src/infrastructure/ios/__fixtures__ |
| Fixtures and layering | Android fixtures are raw captures under __fixtures__ read by infrastructure tests; lint rule g1 forbids domain and application from importing fs or outward layers. | eslint.config.js:5-47 |
| Descriptions | SERVER_INSTRUCTIONS says UI Tools support Android only and ui_dump bounds are real screen pixels; tool-definitions.test.ts pins ui_dump keywords and still requires UNSUPPORTED_ON_PHYSICAL_DEVICE. | src/interface/mcp/server-instructions.ts; src/interface/mcp/tool-definitions.test.ts |

## Repo guards this plan works under

| Enforces | Fires | Defined in | Phases |
|---|---|---|---|
| Layer import boundaries (domain/application may not import outward or node I/O) | `npm run lint` | eslint.config.js | all code phases; fixtures are read only by infrastructure tests |

## Required materials

| Name | Why | How |
|---|---|---|
| Real Appium page-source capture | mapper must rest on real XML | hand step, phone on USB, redact personal text |

## Out of scope

- ui_tap, ui_swipe, ui_tap_element, ui_wait_for, ui_assert, screen_info, screen_wait_for_change on the iPhone
- Point-to-pixel conversion and tapping
- Typing on the iPhone
- Selector matching on iPhone element ids (the selector rule text still shows an Android example)
- Starting Appium for the user
- Any reset of the phone

## Success criteria

- Done when: (1) real page-source XML from the iPhone is saved as redacted fixtures with a probe doc; (2) AppiumSession returns the page-source XML for a UDID; (3) a mapper turns the fixtures into the existing UI Tree (type, id, text, bounds, focused, password, screenSize) in points; (4) ui_dump on the phone's UDID returns that tree, a locked phone and missing Appium give specific errors, other UI Tools still do not accept the phone, and a smoke document records a real run or says it was not run.
- Record the iPhone page source as a fixture: two real, redacted page-source XML files and a probe doc listing the attributes, nesting and units the mapper will rely on
- Add a page-source read to the Appium client: AppiumSession.pageSource(udid) returns the XML text from a faked Appium, reuses and recovers its session, and fails with UI_DUMP_FAILED or APPIUM_UNAVAILABLE
- Turn iPhone page source into the UI Tree: IosUiTreeReader returns a UiTree with correct elements and screen size from the recorded page source, refuses a locked phone, and reports unreadable XML as UI_DUMP_FAILED
- Let ui_dump read the iPhone and smoke-test it: ui_dump accepts the iPhone's UDID and returns its UI Tree, other UI Tools are unchanged for the phone, descriptions are accurate, and a smoke document records a real run or says it was not run

## Alignment preview

The user confirmed the four-phase split with the hand-recorded fixture as its own phase (2026-10-08).

## Quality gate

None ran (lite path; stages done inline). Discovery (1 Explore call) grounded the plan. A first attempt with `plan --like 32` correctly stopped with fits:false because the iOS XML shape was unrecorded.

## Cost

Agent calls: 3 (the `--like` attempt, Discovery, nothing else; decomposition and rubrics were written inline). Project-memory compaction was not run this time (see summary).

## Full analysis

Domain shape: business — Same Device context as horizons 30-32; the project is classified business in vision.md.

**Assumptions**
- Appium's W3C `GET /session/{id}/source` returns the XML string in `value` (documented behaviour; confirmed by the fixture phase before anything depends on it).
- The iOS XML cannot share the Android parser (root, element names and frame attributes differ), so a separate infrastructure parser maps it to the same UiTree (answers the brief's first unknown).
- Bounds and screenSize on the iPhone are in points, the unit taps will use later; the 960x2078-pixel screenshot is about 2.46x the 390x844-point screen (answers the brief's second unknown, conversion itself is the tap horizon).
- The iPhone Key set question in blockers.md stays open; it belongs to the press-key horizon.
- The first phase is a hand step needing the phone and Appium; if offline it blocks rather than invents a capture.
- Planned with the lite path: critic gate not run; stages done inline.

**Risks**
- No iOS page source has ever been recorded here; its real shape may differ from the plan, which would need a phase amendment or REPLAN.
- The fixture can leak personal data from a phone with real accounts.
- A page-source call on a big screen may be slow or time out; timing is recorded in the probe doc.
- Real-phone smoke may not run if the phone is offline, as in horizons 31 and 32.
