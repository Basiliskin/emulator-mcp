# Horizon 35 — Typing and button presses on the Physical iPhone

## 🎯 What are we trying to achieve?
Let an agent type text into a field on the real iPhone (`ui_type`) and press its home and volume buttons (`ui_press_key`), through Appium, the same way taps and swipes already work. Any character may be typed (up to 40); the five keys an iPhone does not have stay refused.

## 🧠 Why does this change need to happen?
The iPhone can already be seen (screenshot, `ui_dump`) and tapped (horizon 34), but it still answers "device not found" to `ui_type`, and `ui_press_key` refuses every key — even the three the phone has. Without typing, the agent cannot search or fill a field in an App Store app.

## At a glance
- Phases: 4 (a hand probe on the phone, then rules, adapters, wiring + smoke)
- Complexity: Medium
- Main risk: the probe needs the phone online and unlocked; if not, phase 1 blocks and the rest wait.
- Testing focus: Android behaviour unchanged, exact request bodies, honest smoke notes.

## Order of work
```
Phase 1 — Record how the iPhone accepts typing and buttons
        ↓  (the rules and adapters use the commands the phone really accepted)
Phase 2 — Add the iPhone text rule and key routing
        ↓  (the Appium adapters implement the ports Phase 2 defines)
Phase 3 — Send typing and button presses to Appium
        ↓  (wiring needs the adapters to exist)
Phase 4 — Wire and smoke-test ui_type and ui_press_key
```
```mermaid
graph TD
  A["Record how the iPhone accepts typing and buttons (ios-input-probe)"] --> B["Add the iPhone text rule and key routing (physical-input-rules)"]
  A --> C["Send typing and button presses to Appium (appium-input-adapters)"]
  B --> C
  C --> D["Wire and smoke-test ui_type and ui_press_key (ios-input-wiring-smoke)"]
```

### Phase 1 — Record how the iPhone accepts typing and buttons
Technical ID: `ios-input-probe` · Physical Device input · cross-cutting · small

**Goal** — Capture, from the real phone, the Appium commands that type text and press home, volume up and volume down, before any code assumes them. (docs/smoke/horizon-35-ios-typing-key-probe.md exists with, for typing and for each of the three buttons, the request sent and Appium's real reply)

**Why** — Nothing in the repo shows how Appium types text or presses a button on this phone, and the Key set was only assumed from Appium's documentation. Writing code from a guess is how horizon 33 nearly shipped a wrong page-source mapper, so the real replies are recorded first.

**Changes**
- Start Appium and a session as in docs/physical-iphone-setup.md; open Settings and tap its search field so the keyboard shows
- Send each candidate typing command by hand (curl to the session) with the text 'Ab1 @' and then 'é日本 ✓'; write down the request body and Appium's reply, then read the field's value with ui_dump to see what was typed
- Send the same typing command with no field focused and record the reply
- Send mobile: pressButton with home, volumeUp, volumeDown and one unknown name; record each reply and what the phone did
- State at the end the one chosen command for typing, the exact button spellings, and whether the Key set home, volume_up, volume_down is right

**Files / areas**
- docs/smoke/horizon-35-ios-typing-key-probe.md (new)

**How to verify**
- Captures come from the phone — Each case shows the request body and Appium's reply verbatim
- Failure cases are covered — A no-focus typing case with its reply
- Chosen commands are stated — The typing command and button spellings are named in one place

**Done when** — docs/smoke/horizon-35-ios-typing-key-probe.md exists with, for typing and for each of the three buttons, the request sent and Appium's real reply, and every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Captures come from the phone | Every request and reply in the document was produced by a run on the phone, not written from documentation. | Each case shows the request body and Appium's reply verbatim; The document gives the date, device and Appium version; Typed text is shown next to the field value read back with ui_dump | A case filled in from Appium docs without being run; A reply paraphrased as 'worked' with no body | 8 |
| Failure cases are covered | The document records what Appium answers when nothing is focused and when a button name is unknown. | A no-focus typing case with its reply; An unknown button name case with its reply | Only the success path recorded, so the INPUT_FAILED hint has nothing real to be written from; Both failure cases listed as 'not tried' without saying the phone was unavailable | 8 |
| Chosen commands are stated | The document ends with the one command per action and the answer to the Key set question, so later phases need no guesswork. | The typing command and button spellings are named in one place; The Key set question is answered yes or no with the evidence | The document lists three typing commands and never says which one phase 3 should use | 7 |

Healer hint: If the phone is not available the phase is blocked, not filled in from documentation.
</details>

### Phase 2 — Add the iPhone text rule and key routing
Technical ID: `physical-input-rules` · Physical Device input · application · small

**Goal** — The ui_type and ui_press_key use cases accept a Physical Device: text is checked against an iPhone-only rule and sent through its own port, and the three supported Keys go on to a presser. (TypeText and PressKey tests prove the phone gets PhoneText and its own port while the Android path is unchanged)

**Why** — Android text is restricted to safe ASCII because adb re-parses it; an iPhone has no such need and the decision is 'any character, length only'. Giving it a separate type and port keeps the Android safety rule exactly as strict as before.

**Changes**
- Add PhoneText, a branded string type, whose parse accepts 1 to 40 characters of any kind (counted as characters, not UTF-16 units) and otherwise throws INVALID_ARGUMENT with a hint naming the rule
- Add the PhoneTextTyper port: type(device, text: PhoneText)
- Give TypeText a second port, PhoneTextTyper; after the device lookup a Physical Device is parsed with PhoneText and sent to the phone typer, any other device follows the unchanged Android path
- Change PressKey so a Physical Device with home, volume_up or volume_down goes on to the presser, and the other five Keys still throw UNSUPPORTED_ON_PHYSICAL_DEVICE with the existing hint
- Tests: Android text with a quote is still rejected on Android; the same text is accepted for the phone; a phone never reaches the Android typer or presser fakes (calls equal []); over-length and empty phone text are rejected

**Files / areas**
- src/domain/input/phone-text.ts (new)
- src/domain/input/phone-text.test.ts (new)
- src/domain/input/phone-text-typer.ts (new)
- src/application/type-text.ts
- src/application/type-text.test.ts
- src/application/press-key.ts
- src/application/press-key.test.ts

**How to verify**
- Android behaviour is unchanged — Existing TypeText and PressKey tests pass without edits to their expectations
- The iPhone rule is length only — Tests cover accented letters, CJK, an emoji, a quote and a newline accepted
- Other Keys stay refused — A test per refused Key with presser calls equal []
- Layers point inward — No import of infrastructure or node:fs from domain or application

**Done when** — TypeText and PressKey tests prove the phone gets PhoneText and its own port while the Android path is unchanged, and every check under *How to verify* passes its bar.

**Depends on** — Record how the iPhone accepts typing and buttons

**Guards**
- g1: domain files import only domain; the use cases import domain and application only, as the existing ones do

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Android behaviour is unchanged | Typing and key presses on Android devices behave exactly as before this phase. | Existing TypeText and PressKey tests pass without edits to their expectations; An Android device given text with a single quote is still rejected before the typer; npm run check (typecheck, lint, tests) passes | TypedText loosened so the iPhone text passes; The Android typer fake receives a call for a phone | 8 |
| The iPhone rule is length only | PhoneText accepts any character and rejects only the empty string and more than 40 characters. | Tests cover accented letters, CJK, an emoji, a quote and a newline accepted; Tests cover empty and 41 characters rejected with INVALID_ARGUMENT and a hint | Length counted in UTF-16 units so an emoji counts twice; The brand is the same as TypedText so adb can receive it | 8 |
| Other Keys stay refused | back, enter, delete, app_switch and power on a Physical Device throw UNSUPPORTED_ON_PHYSICAL_DEVICE before any port call. | A test per refused Key with presser calls equal []; The hint still lists home, volume_up, volume_down | Refusal moved after the presser call; All Keys now pass through to the presser | 8 |
| Layers point inward | New files respect the lint boundary rule. | No import of infrastructure or node:fs from domain or application; npm run lint passes | The use case importing the Appium class | 7 |

Healer hint: Keep PhoneText a separate brand; do not widen TypedText.
</details>

### Phase 3 — Send typing and button presses to Appium
Technical ID: `appium-input-adapters` · Physical Device input · infrastructure · medium

**Goal** — AppiumSession types text and presses buttons using the commands phase 1 recorded, and the iPhone typer, iPhone key presser and a router send each device kind to its own implementation. (AppiumSession, IosTextTyper, IosKeyPresser and PlatformKeyPresser exist with tests that fail if a request body, a button name or the routing is wrong)

**Why** — The use cases now hand the phone its own ports, but nothing talks to Appium for typing yet. The existing Appium session already handles opening a session and retrying a lost one, so typing and buttons reuse it and add one error code whose hint talks about the phone, not adb.

**Changes**
- Add ErrorCode INPUT_FAILED
- Add AppiumSession.typeText(udid, text) and AppiumSession.pressButton(udid, name), sending exactly the requests phase 1 recorded, through the same session, lost-session retry and APPIUM_UNAVAILABLE path as the reads; failures map to INPUT_FAILED with a hint to unlock the phone, tap into a text field and try again
- Add IosTextTyper (implements PhoneTextTyper) and IosKeyPresser (implements KeyPresser) with a total map from home, volume_up, volume_down to the Appium button names phase 1 recorded
- Add PlatformKeyPresser, which sends a Physical Device to the iPhone presser and every other device to the Android presser
- Tests with a faked Appium: exact request bodies, a lost session retried once, INPUT_FAILED and APPIUM_UNAVAILABLE, the key-name map, and the router reaching the right implementation

**Files / areas**
- src/infrastructure/ios/appium-session.ts
- src/infrastructure/ios/appium-session.test.ts
- src/domain/shared/errors.ts
- src/infrastructure/ios/ios-text-typer.ts (new)
- src/infrastructure/ios/ios-text-typer.test.ts (new)
- src/infrastructure/ios/ios-key-presser.ts (new)
- src/infrastructure/ios/ios-key-presser.test.ts (new)
- src/infrastructure/input/platform-key-presser.ts (new)
- src/infrastructure/input/platform-key-routing.test.ts (new)

**How to verify**
- Requests match the recorded probe — A test asserts the typing body and each button body byte for byte
- Failures use the right code — Tests for each failure with the hint text
- Every supported Key maps — A test per Key
- Each device kind reaches its own presser — A routing test with both fakes recording calls

**Done when** — AppiumSession, IosTextTyper, IosKeyPresser and PlatformKeyPresser exist with tests that fail if a request body, a button name or the routing is wrong, and every check under *How to verify* passes its bar.

**Depends on** — Record how the iPhone accepts typing and buttons, Add the iPhone text rule and key routing

**Guards**
- g1: infrastructure imports domain and application ports only; nothing here imports src/interface

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Requests match the recorded probe | The request bodies in tests equal those recorded on the phone in phase 1. | A test asserts the typing body and each button body byte for byte; Text with quotes, accents and a newline is passed through JSON unchanged | A command invented from documentation that differs from the probe; Text trimmed or escaped before sending | 8 |
| Failures use the right code | A refused typing or button command is INPUT_FAILED, an unreachable Appium is APPIUM_UNAVAILABLE, and the existing reads keep their codes. | Tests for each failure with the hint text; Existing appium-session tests pass without edits | INPUT_FAILED reusing the gesture hint; A typing failure surfacing as SCREENSHOT_FAILED | 8 |
| Every supported Key maps | Each of home, volume_up and volume_down maps to one recorded button name and no other Key can reach the phone presser. | A test per Key; The map is typed so a missing Key fails compilation | volume_up mapped to the wrong spelling; A default branch that sends an unmapped Key as-is | 8 |
| Each device kind reaches its own presser | PlatformKeyPresser sends a Physical Device to the iPhone presser and any other device to the Android one. | A routing test with both fakes recording calls; npm run check (typecheck, lint, tests) passes | Both device kinds sent to the iPhone presser | 7 |

Healer hint: Take request bodies from the probe document, never from memory of the Appium docs.
</details>

### Phase 4 — Wire and smoke-test ui_type and ui_press_key
Technical ID: `ios-input-wiring-smoke` · Physical Device input · interface · medium

**Goal** — ui_type and ui_press_key accept the iPhone's UDID and are described for it, and a smoke document records a real run. (ui_type and ui_press_key work on the phone as documented, and the smoke document records a real run or states it was not run)

**Why** — Until the server builds the use cases with the iPhone catalog and the new adapters, the phone still answers DEVICE_NOT_FOUND to ui_type. The agent also reads the Tool descriptions and server instructions, which still say text goes to 'an Android device' and that the iPhone supports only screenshots and ui_dump.

**Changes**
- Build TypeText with [catalog, iosCatalog], the Android typer and IosTextTyper; build PressKey with PlatformKeyPresser; leave TypeSecret and every other use case unchanged
- Rewrite the ui_type description: Android text rule and the iPhone rule (any character, 1 to 40), appended not replaced; add INPUT_FAILED and APPIUM_UNAVAILABLE to its errors
- Update ui_press_key's description: home, volume_up and volume_down work on the iPhone; the others are refused
- Rewrite SERVER_INSTRUCTIONS line 12 to list what the iPhone really supports (screenshot, ui_dump, ui_tap, ui_tap_element, ui_swipe, ui_type, ui_press_key) and that the others are refused
- Extend tool-definitions.test.ts to pin the new keywords; add the typing and button steps to docs/physical-iphone-setup.md
- Run the smoke cases on the phone (Settings search field only): type ASCII, type accented and CJK text, press home, volume_up, volume_down, press back (refused), over-length text (rejected), nothing focused, Appium down; write the results, marking any case not run and why

**Files / areas**
- src/interface/main.ts
- src/interface/mcp/text-tools.ts
- src/interface/mcp/ui-tools.ts
- src/interface/mcp/server-instructions.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/physical-iphone-setup.md
- docs/smoke/horizon-35-physical-iphone-type-press-key-smoke.md (new)

**How to verify**
- Wiring is narrow — The main.ts diff touches only those two constructions and imports
- Descriptions and instructions are true — tool-definitions.test.ts pins the new keywords
- The smoke document is honest — Each ran case has timing and what ui_dump showed afterwards

**Done when** — ui_type and ui_press_key work on the phone as documented, and the smoke document records a real run or states it was not run, and every check under *How to verify* passes its bar.

**Depends on** — Send typing and button presses to Appium

<details><summary>Reference — full rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Wiring is narrow | Only TypeText and PressKey get the iPhone catalog and adapters; every other use case is constructed as before. | The main.ts diff touches only those two constructions and imports; ui_type_secret still takes [catalog] | TypeSecret given the phone typer; WaitForScreenChange given iosCatalog | 8 |
| Descriptions and instructions are true | The Tool descriptions, server instructions and setup doc say what the code does, with no claim the iPhone cannot meet. | tool-definitions.test.ts pins the new keywords; Line 12 lists exactly the Tools that accept the phone; npm run check (typecheck, lint, tests) passes | Instructions still say the iPhone supports only screenshot and ui_dump; Description says any text works on Android | 8 |
| The smoke document is honest | Every case is marked ran or not run with a reason; no result is written for a case that did not run. | Each ran case has timing and what ui_dump showed afterwards; Not-run cases give the reason | A case reported as ran with no observed screen; Locked-phone case claimed from fakes | 7 |

Healer hint: Keep the diff to main.ts, two tool files, instructions, one test, docs.
</details>

## Discovery Findings
| Area | Finding | File | Implication |
|---|---|---|---|
| Text rule | TypedText.parse accepts only a printable-ASCII whitelist of at most 40 characters because adb shell re-parses the text; AndroidTextTyper and TypeSecret both take that brand. | src/domain/input/typed-text.ts | The iPhone needs its own branded type and port, so the shell-safety guarantee of TypedText never loosens. |
| Routing | TypeText is built with [catalog] only, so the iPhone gets DEVICE_NOT_FOUND from ui_type today. | src/interface/main.ts | TypeText must get [catalog, iosCatalog] and branch on isPhysical after lookup. |
| Key refusal | PressKey refuses every Key on a Physical Device, with the hint 'not available yet' for home, volume_up and volume_down. | src/application/press-key.ts | Supported Keys must go on to a presser; only the other five stay refused, with the existing hint. |
| Appium client | AppiumSession already has a private gesture() helper that posts to /execute/sync; its failure-code type allows SCREENSHOT_FAILED, UI_DUMP_FAILED and GESTURE_FAILED only. | src/infrastructure/ios/appium-session.ts | Typing and button presses reuse the same session and retry-on-lost-session path and add INPUT_FAILED. |
| Routing pattern | Horizon 34 routed taps and swipes with an Ios adapter, a Platform router in src/infrastructure/input and a routing test, wired in main.ts. | src/infrastructure/input/platform-screen-tapper.ts | The key presser follows the same shape; the text typer does not need a router because its port differs. |
| Instructions | SERVER_INSTRUCTIONS line 12 still says an iPhone supports screen_screenshot and ui_dump only, although horizon 34 added ui_tap, ui_tap_element and ui_swipe. | src/interface/mcp/server-instructions.ts | The wiring phase rewrites that line to the real list. |
| Open question | blockers.md holds the horizon 31 question whether the iPhone Key set (home, volume_up, volume_down) is right; it was assumed from Appium docs. | docs/roadmaps/emulator-mcp/blockers.md | Phase 1 answers it on the phone. |

## Repo guards this plan works under
| Enforces | Fires | Defined in | Phases |
|---|---|---|---|
| Layer import boundaries (domain / application / infrastructure / interface) | `npm run lint` (in `npm run check`) | eslint.config.js | Phases 2 and 3 (see their Guards notes) |

## Out of Scope
- ui_type_secret, ui_wait_for, ui_assert, screen_info and screen_wait_for_change on the iPhone — held for the next Planning Horizon (the next-horizon brief names screen_info and screen_wait_for_change first)
- app_launch, app_terminate, app_info, open_url, app_uninstall and the Dataset skill on the iPhone — later horizons in the agreed order
- The iPhone keys back, enter, delete, app_switch, power — never imitated (decision, horizon 31)
- Clearing a field before typing — not asked for; the agent can select and delete with taps
- Starting Appium for the user; any reset of the phone — decided against

## Success Criteria
- Done when: (1) a probe document records, from the real phone, which Appium commands type text and press the three buttons; (2) a PhoneText rule accepts 1 to 40 of any characters and a separate port keeps it away from adb; (3) AppiumSession types text and presses buttons and fails with INPUT_FAILED or APPIUM_UNAVAILABLE; (4) ui_type and ui_press_key accept the iPhone's UDID and are described for it, and a smoke document records a real run or says it was not run; Android behaviour and the refusal of back, enter, delete, app_switch and power on the iPhone are unchanged.
- Record how the iPhone accepts typing and buttons: docs/smoke/horizon-35-ios-typing-key-probe.md exists with, for typing and for each of the three buttons, the request sent and Appium's real reply
- Add the iPhone text rule and key routing: TypeText and PressKey tests prove the phone gets PhoneText and its own port while the Android path is unchanged
- Send typing and button presses to Appium: AppiumSession, IosTextTyper, IosKeyPresser and PlatformKeyPresser exist with tests that fail if a request body, a button name or the routing is wrong
- Wire and smoke-test ui_type and ui_press_key: ui_type and ui_press_key work on the phone as documented, and the smoke document records a real run or states it was not run

## Quality Gate
Path: lite-style, stages run inline by the orchestrator (no subagent calls), four phases as horizon 33 had. The critic/healer gate was **not run**; the mechanical checks were: dependencies exist, no cycles, layer direction valid (the probe is cross-cutting so the application phase may depend on it), plain-name rewrite of three over-long names, 3-6 rubric dimensions each, no phase touches more than 10 files. Accepted debt: rubrics are unscored by an independent critic; run REVIEW if wanted.

## Cost
Agent calls: 0 (budget for lite was 5-7; Discovery was read directly from the repo, the same as horizons 30-34).

## Full analysis
- Domain shape: business — Same bounded context as horizons 30-34: devices, input and the per-platform capability matrix, with a rule a QA engineer would name (what text a device accepts).
- Assumptions
- The 40-character limit from the Android rule is reused for the iPhone; the decision says 'max length only' without a number, and one limit keeps the Tool schema simple.
- A new error code INPUT_FAILED (not GESTURE_FAILED) is used because the GESTURE_FAILED hint talks about gestures; the user can redirect before execution.
- Appium's `mobile: pressButton` names are home, volumeUp, volumeDown and some Appium command types into the focused field; both are unverified until phase 1 runs on the phone, and phase 1's capture decides the exact commands.
- ui_type_secret keeps its Android-only routing: it shares the Android typer and is out of scope here.
- Planned with the lite path: critic gate not run; stages done inline, as in horizons 30-34.
- Risks
- Phase 1 needs the phone online, unlocked and with Appium running; if it is not, the phase blocks as in horizon 33 and the other phases wait.
- Typing into a real phone can reach a real account; the probe and smoke use only Settings' search field, and the Handover rule stays in the instructions.
- Typed text containing a newline may act as the Return key and submit a form; the smoke records what happens.
- Appium may accept a typing or button command and do nothing visible; success means accepted, as on Android.
- Ubiquitous language
- **Physical Device** — The real iPhone connected by USB, driven through Appium.
- **Key** — A named hardware button press; an iPhone has only home, volume_up and volume_down.
- **Typed Text** — The text ui_type sends to the focused field; Android restricts it to safe ASCII because adb re-parses it, the iPhone only limits its length.
- **Handover** — The agent stops and asks the user before confirming a purchase, send, post, call or delete.
