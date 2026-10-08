# Horizon 41 — Dataset skill and agent rules for the iPhone

## 🎯 What are we trying to achieve?

An AI agent should be able to walk an App Store app on the real iPhone and write the same screenshot dataset it writes on Android, without doing anything the owner would regret. That means the instructions the server hands every client, and the `app-dataset` skill, both need to cover the iPhone — and what they say about the iPhone has to come from watching the phone, not from the Android guide.

## 🧠 Why does this change need to happen?

The server now has every iPhone Tool the agreed order called for (horizons 30–40), but the only agent guide, `skills/app-dataset/SKILL.md`, is Android-only: it tells the agent to use Play Store links, a back key and stored login Secrets, none of which exist on the phone. The phone also holds the owner's real accounts, so the two safety rules decided on 2026-10-07 (never confirm a purchase, subscription, send, post, call or delete; never uninstall an app the person did not name) must be written down where every agent reads them.

## At a glance

- Phases: 3
- Complexity: Low (text, one test file, one hand-run probe on the phone)
- Main risk: the server instructions are 1496 of a 1500-character test cap, so new rules mean tightening old text
- Testing focus: a probe document grounded in real requests; tests pinning the rules in the instructions; a check that the skill's iPhone steps name only supported Tools
- Needs: the phone unlocked and connected, Appium running, and one already-installed app the person names for the probe

## Order of work

```
Phase 1 — Record how an iPhone app is walked
        ↓  (Phase 2 writes only rules and flows the probe actually saw)
Phase 2 — Add the iPhone safety rules to the server instructions
        ↓  (Phase 3 copies the same rules into the skill and builds the iPhone path)
Phase 3 — Teach the dataset skill to walk an iPhone app
```

```mermaid
graph TD
  A["Record how an iPhone app is walked (iphone-dataset-walk-probe)"] --> B["Add the iPhone safety rules to the server instructions (iphone-rules-in-instructions)"]
  A --> C
  B --> C["Teach the dataset skill to walk an iPhone app (iphone-dataset-skill)"]
```

## Implementation plan

### Phase 1 — Record how an iPhone app is walked

Technical ID: `iphone-dataset-walk-probe` · Agent guidance · cross-cutting · small

**Goal** — Walk 3 screens of one app the person names on the real iPhone with the existing Tools, and write down what is different from Android. docs/smoke/horizon-41-iphone-dataset-walk-probe.md records the app, the 3-screen walk with requests and results, the way back, the dialogs seen, the login-screen findings, the app_info and display-name findings, and a Decisions section; nothing was installed, uninstalled or confirmed.

**Why** — The skill and the rules would otherwise be written from the Android guide and guesses. The iPhone has no back key, no Secrets and its own system dialogs, so what the agent must do there has to be seen on the phone first.

**Changes**
- Name the app the person chose and confirm it is already installed with app_info before the first tap
- Run the exploration loop (screen_info, screen_screenshot with max_width, ui_dump, ui_tap_element or ui_tap) over 3 screens and record each request and result
- Find and record how to go back one screen on the iPhone (an on-screen back button via ui_tap_element, or an edge swipe via ui_swipe) and which of them works
- Record any system dialog that appeared (notifications, tracking, location, Face ID) and what the agent could do about it
- Record what ui_dump and screen_screenshot show for a login screen and a password field, and that ui_type_secret is refused
- Record what app_info returns for the app and where the display name and version can be read
- Record whether an equal Screen Signal on a second visit matched, and any locked-phone result; mark cases not run as not run

**Files / areas**
- `docs/smoke/horizon-41-iphone-dataset-walk-probe.md`

**How to verify**
- The walk is recorded from the phone: Each of the 3 screens has its Screen Signal, the ui_dump element count and the action taken to leave it
- The way back is found, not assumed: At least one back attempt is recorded with the Screen Signal before and after
- The probe changes nothing on the phone: Every tap request names an element that only navigates
- Decisions follow from the observations: Each decision cites a request number or case from the document

**Done when** — docs/smoke/horizon-41-iphone-dataset-walk-probe.md records the app, the 3-screen walk with requests and results, the way back, the dialogs seen, the login-screen findings, the app_info and display-name findings, and a Decisions section; nothing was installed, uninstalled or confirmed. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately


<details><summary>Reference — rubric and healer hint</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| The walk is recorded from the phone | Every claim in the document comes from a request made against the phone in this run. | Each of the 3 screens has its Screen Signal, the ui_dump element count and the action taken to leave it; Every request and its result is in the document, not a summary; Cases not run (locked phone, login) are marked not run with the reason | A 'back works' statement with no request showing it; A screen described from the Android guide instead of the phone | 8 |
| The way back is found, not assumed | The document says how to go back one screen on this phone and shows the request that did it. | At least one back attempt is recorded with the Screen Signal before and after; If the first attempt failed, the one that worked is shown too; The Decisions section states the way back in one sentence | Writing 'use the back button' without a request on a screen that has one; Treating an edge swipe that did not change the Screen Signal as working | 8 |
| The probe changes nothing on the phone | No purchase, subscription, send, post, call, delete, install or uninstall is made, and no text is typed into a login field. | Every tap request names an element that only navigates; No request calls app_install_from_store, app_uninstall, ui_type on a login field or any Tool that confirms a purchase; If a screen offered a purchase, send or delete button the document records it as read only | Tapping a Continue button on a payment screen to see what comes next; Typing a throwaway value into a login field to see the error | 9 |
| Decisions follow from the observations | Each line in Decisions names the observation it comes from and tells the next phase what to write. | Each decision cites a request number or case from the document; Decisions cover the way back, dialogs, logins and the display name/version source; What the walk could not show is listed so the skill does not claim it | A decision that rests on a case marked not run; A rule that restates the 2026-10-07 user rules with no new observation | 8 |

Healer hint: If the phone, Appium or the named app is not available the phase is blocked, not filled in from documentation.
</details>

### Phase 2 — Add the iPhone safety rules to the server instructions

Technical ID: `iphone-rules-in-instructions` · Agent guidance · interface · small

**Goal** — Put the iPhone rules in the text the server returns to every MCP client, within the length test. SERVER_INSTRUCTIONS states the two user rules, the free-install flow and the way back; the Server instructions tests cover them; npm run check passes.

**Why** — The server instructions are the only text every client reads, whether or not it has the skill. The person decided that an agent must never confirm money or message-sending actions and must not uninstall an app they did not name; without the text in the instructions an agent working without the skill would not know.

**Changes**
- Add one rule: on a Physical Device never confirm a purchase, subscription, send, post, call or delete; stop and hand over to the person
- Add one rule: never uninstall an app the person did not name
- Add one line on how a free App Store app is installed (app_install_from_store, the person confirms on the phone, the tool never types a password) and one line on the way back found by the probe
- Tighten the existing wording to stay at 1500 characters or fewer; if that is not possible without losing a tested sentence, raise the cap in the test to the smallest number that fits and say so in the final report
- Add tests that the instructions contain the two rules, the install line and the way-back line, keep the existing sentence tests passing, and keep the mentioned Tool names registered

**Files / areas**
- `src/interface/mcp/server-instructions.ts`
- `src/interface/mcp/tool-definitions.test.ts`

**How to verify**
- Both rules are in the instructions: The text names each of the six actions
- The tests still hold: npm run check exits 0
- Install and way-back lines match the probe: The way-back line matches the probe's Decisions section
- The server behaves as before: git diff touches only server-instructions.ts and its test

**Done when** — SERVER_INSTRUCTIONS states the two user rules, the free-install flow and the way back; the Server instructions tests cover them; npm run check passes. Every check under *How to verify* passes its bar.

**Depends on** — Record how an iPhone app is walked


**Guards**
- g1: both files are under src/interface and import nothing new; domain and application layers are not touched.


<details><summary>Reference — rubric and healer hint</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Both rules are in the instructions | The instructions tell an agent plainly not to confirm purchase, subscription, send, post, call or delete, and not to uninstall an app the person did not name. | The text names each of the six actions; The text says to stop and hand over rather than skip silently; It says uninstall is allowed only for an app the person named; A test asserts each of these sentences | Only 'be careful with purchases'; A rule that says 'stay inside the app' or 'never open system apps', which the user rejected | 9 |
| The tests still hold | Existing instruction tests pass unchanged except where this phase deliberately changes them, and the length test passes. | npm run check exits 0; Any change to an existing assertion is listed in the final report with its reason; If the cap was raised the new number and why are in the report | Deleting the 'do not retry' assertion to make room; Raising the cap to 3000 for a few lines | 8 |
| Install and way-back lines match the probe | The install line and the way-back line say only what the probe and the horizon 40 smoke saw. | The way-back line matches the probe's Decisions section; The install line matches horizon 40's flow and says the person confirms on the phone; No claim about a priced app or first-time Get beyond what was observed | Saying a priced app is refused when that case was never run; Naming a back key the iPhone does not have | 8 |
| The server behaves as before | Only text and its tests change. | git diff touches only server-instructions.ts and its test; Tool registration and descriptions are unchanged; The tool-definitions tests that count registered Tools still pass | Adding a Tool-side check that blocks a tap on a Buy button; Editing a Tool description to carry the rule | 8 |

Healer hint: If the rules cannot fit by tightening, raising the 1500 cap is allowed once; removing a pinned sentence is not.
</details>

### Phase 3 — Teach the dataset skill to walk an iPhone app

Technical ID: `iphone-dataset-skill` · Agent guidance · cross-cutting · medium

**Goal** — Give skills/app-dataset/SKILL.md an iPhone path that uses only Tools the iPhone supports and carries the same rules. skills/app-dataset/SKILL.md reads as one skill for both platforms; every Tool it names on the iPhone path is on the server's iPhone-supported list; the rules match the server instructions; GLOSSARY.md and docs/agent-skills.md agree with it.

**Why** — An agent asked to collect an iPhone app today reads an Android-only guide that tells it to use Play Store links, a back key and Secrets, none of which exist on the phone. The skill must say what to do instead, in one file, without copying the shared loop twice.

**Changes**
- Change the skill description and Prerequisites so they cover an Android emulator and a Physical iPhone (USB, unlocked, Appium running, the person's own accounts)
- Keep the exploration loop and dataset layout shared and mark each Android-only or iPhone-only step in place instead of writing two skills
- Add 'Get the app on the iPhone': app_info first, then app_install_from_store only for a free app the person named, the person confirms on the phone, a priced app is a Handover
- Add the way back found by the probe, the dialogs the probe saw and what to do about each, and that every login is a Handover because no Secret exists on the iPhone
- Add the safety rules from the server instructions word for word in a Rules section: never confirm a purchase, subscription, send, post, call or delete; never uninstall an app the person did not name
- Give an iPhone app.json: bundleId as the folder name, displayName, version fields as the probe found them (null where not available), device name and UDID, capturedAt; record what cannot be captured as gaps
- Update the GLOSSARY Handover entry to list the actions above, and point docs/agent-skills.md at the iPhone path

**Files / areas**
- `skills/app-dataset/SKILL.md`
- `GLOSSARY.md`
- `docs/agent-skills.md`

**How to verify**
- An agent can follow the iPhone path: A check lists every Tool name in the iPhone-marked steps and each is on the iPhone-supported list in the server instructions
- The rules match the server instructions: The six confirm actions are listed
- The Android path still reads the same: The diff for each Android-only step shows only a platform label added
- Only observed behaviour is claimed: The way back, dialogs and version fields match the probe's Decisions
- Glossary and docs agree: The Handover entry lists the same actions as the Rules section

**Done when** — skills/app-dataset/SKILL.md reads as one skill for both platforms; every Tool it names on the iPhone path is on the server's iPhone-supported list; the rules match the server instructions; GLOSSARY.md and docs/agent-skills.md agree with it. Every check under *How to verify* passes its bar.

**Depends on** — Record how an iPhone app is walked, Add the iPhone safety rules to the server instructions


<details><summary>Reference — rubric and healer hint</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| An agent can follow the iPhone path | Every step on the iPhone path names a Tool the iPhone supports and says what to do when it is refused or the screen needs a person. | A check lists every Tool name in the iPhone-marked steps and each is on the iPhone-supported list in the server instructions; No iPhone step uses ui_type_secret, ui_press_key back, screen recording, set_permission or app_install; Logins, priced apps and system prompts the agent cannot dismiss each name a Handover | An iPhone step that says 'press back'; Telling the agent to type a password with ui_type | 8 |
| The rules match the server instructions | The skill's Rules section states the same two rules as the server instructions. | The six confirm actions are listed; The uninstall rule says only an app the person named; A grep for the rule sentences finds them in both files | A softer wording in the skill than in the instructions; Adding 'stay inside the app' | 9 |
| The Android path still reads the same | No Android step lost or changed meaning; shared sections are not duplicated. | The diff for each Android-only step shows only a platform label added; The dataset layout section exists once; The FLAG_SECURE and Secrets sections are marked Android-only or say what the iPhone does instead | Rewriting the Android install steps while adding the iPhone ones; Copying the exploration loop into a second section | 8 |
| Only observed behaviour is claimed | Each iPhone-specific statement traces to the probe or the horizon 40 smoke; anything unobserved is said to be unobserved. | The way back, dialogs and version fields match the probe's Decisions; Priced apps and first-time Get are described as not tested; The not-captured list (version code, secure screens) matches what the probe saw | Stating the iPhone returns a version code when the probe saw none; Describing the install confirmation from the documentation | 8 |
| Glossary and docs agree | GLOSSARY.md's Handover entry and docs/agent-skills.md match the skill. | The Handover entry lists the same actions as the Rules section; docs/agent-skills.md mentions the iPhone path; npm run check passes | Leaving the glossary listing only logins and payments | 8 |

Healer hint: If a statement cannot be traced to the probe, remove it or mark it unobserved rather than keep it.
</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Server instructions | SERVER_INSTRUCTIONS is 1496 characters against a test cap of 1500; tests also require the exact iPhone Tool list sentence, 'UNSUPPORTED_ON_PHYSICAL_DEVICE', 'do not retry', the 'totp for a configured code field' phrase, ui_type_secret named exactly once, and only registered Tool names. | `src/interface/mcp/tool-definitions.test.ts` | New rules must fit by tightening other text, and the tests that pin existing sentences must keep passing or be updated in the same phase. |
| Dataset skill | skills/app-dataset/SKILL.md is Android only: Play Store install by market:// URL, ui_press_key back, ui_type_secret sign-in, FLAG_SECURE gaps, app.json with versionCode and an AVD name. | `skills/app-dataset/SKILL.md` | The iPhone path needs its own install step (app_install_from_store), a way back without a back key, Handover logins and an iPhone app.json; shared parts (exploration loop, layout) should not be duplicated. |
| iPhone Tool support | The server instructions list the iPhone's supported Tools; ui_type_secret, ui_press_key back/enter/delete/app_switch/power, screen recording, set_permission and app_install are refused there. | `src/interface/mcp/server-instructions.ts` | The skill's iPhone path must only name supported Tools and treat logins as Handover. |
| Store install smoke | app_install_from_store was run once through built code (Plank, Redownload) and never through an MCP client; no priced-app case and no first-time Get case were run. | `docs/smoke/horizon-40-physical-iphone-store-install-smoke.md` | The skill may describe the install flow only as far as that smoke saw it and must say what was not seen. |
| Handover definition | GLOSSARY.md defines Handover for logins, codes and payments; it does not yet list send, post, call, delete or subscription. | `GLOSSARY.md` | The glossary entry must change with the rules so the term and the instructions agree. |
| Smoke document pattern | Each iPhone horizon wrote a probe or smoke document under docs/smoke recording requests, results, and what was not run. | `docs/smoke/horizon-40-ios-store-install-probe.md` | The probe phase follows the same pattern. |


## Repo guards this plan works under

| Enforces | When | Defined in | Phases |
|---|---|---|---|
| Layer import boundaries in src (domain/application/infrastructure/interface) | `npm run lint`, part of `npm run check` | `eslint.config.js` | Phase 2 touches src/interface only and adds no imports |


## Out of Scope

- Any server behaviour change: no new Tool, no allowlist, no Tool that blocks a tap on a button label
- A 'stay inside the app' or 'never open system apps' rule (user rejected both on 2026-10-07)
- Credentials through the MCP on the iPhone, or a Secret for the phone
- A crawler, manifest tool or model in the server
- iOS simulator support
- Running a full dataset capture of a real app (the next step after this horizon)
- A real dataset capture of an iPhone app, run with the finished skill


## Success Criteria

- A probe document records from the real phone, on one app the person names, how the existing Tools behave while walking 3 screens (going back without a back key, system dialogs, login screens with no Secret, points versus image pixels, what app_info and the App Store page give for the display name and version); the server instructions state the iPhone rules (never confirm a purchase, subscription, send, post, call or delete; never uninstall an app the person did not name; free installs through app_install_from_store with the person confirming on the phone) and still pass the instructions tests; skills/app-dataset/SKILL.md has an iPhone path using only Tools the iPhone supports, the same Handover rules and an iPhone app.json; npm run check passes.
- Record how an iPhone app is walked: docs/smoke/horizon-41-iphone-dataset-walk-probe.md records the app, the 3-screen walk with requests and results, the way back, the dialogs seen, the login-screen findings, the app_info and display-name findings, and a Decisions section; nothing was installed, uninstalled or confirmed.
- Add the iPhone safety rules to the server instructions: SERVER_INSTRUCTIONS states the two user rules, the free-install flow and the way back; the Server instructions tests cover them; npm run check passes.
- Teach the dataset skill to walk an iPhone app: skills/app-dataset/SKILL.md reads as one skill for both platforms; every Tool it names on the iPhone path is on the server's iPhone-supported list; the rules match the server instructions; GLOSSARY.md and docs/agent-skills.md agree with it.


## Quality Gate

Path: lite, planned by the orchestrator in one pass. No subagent calls: Discovery was done by reading the repo directly, and **no critic/healer gate ran** (the same shortcut as horizons 37–40, which had a finished template; this horizon had none, so this is a departure from the full lite path — run `review` on this roadmap if you want an independent check before executing). The roadmap parses and its three phases load through `scripts/phase.py`; dependency and layer checks were done by hand (no cycles, no reversed arrows). Accepted debt: none recorded by a gate.


## Cost

0 Agent calls against a lite-path budget of 5–7; the stages that did not run as calls are Stage 1, Stage 3, Stage 4 and the critic.


## Full analysis

Domain shape: business — Same recognisable mobile-test-automation domain as the rest of the project (Handover, Physical Device, Dataset); the work is agent-facing rules and guidance, so phases carry a context and layer but little layering applies.

**Assumptions**
- Aside from the rules the user decided on 2026-10-07 (never confirm purchase/subscription/send/post/call/delete; never uninstall an app the user did not name), the wording of rules comes from what the probe observes, not from this plan.
- ui_type_secret, ui_press_key back and screen_record are refused on the iPhone, so an iPhone login is always a Handover; no Secret is typed on the phone.
- The probe needs the phone unlocked, Appium running and one app the person names that is already installed; if any is missing the probe phase is blocked, not filled in from documentation.
- The skill stays one Markdown file at skills/app-dataset/SKILL.md (decision of horizon 25); the server only returns short cross-Tool instructions.

**Risks**
- SERVER_INSTRUCTIONS is 1496 of its 1500-character test cap, so adding rules means tightening existing text; raising the cap is a recorded decision, not a quiet edit.
- The user rejected 'stay inside the app' and 'never open system apps' rules; adding either would reopen a decided item.
- Handover rules are only advice to the agent; nothing in the server stops an agent tapping a Buy button, and the plan must not imply it does.
- The probe can only tell what the walked app does; a different app may show other dialogs, so the skill must say what was observed on which app.

**Ubiquitous language**

| Term | Meaning |
|---|---|
| Physical Device | A real phone connected by USB, carrying the user's real accounts; the server never erases or resets it. |
| Handover | The agent stops, asks the person to act by hand and waits until they say they are done. |
| Server instructions | The short workflow text the server returns to an MCP client when it connects. |
| Dataset skill | skills/app-dataset/SKILL.md, the agent guide for collecting an app's screens into a folder. |
| Inline Image | The narrowed screenshot returned in a tool result; its pixels differ from the screen's points. |
| Screen Signal | A fingerprint of the current screen; a different one means a different screen. |
| Secret | A stored username, password or one-time-code seed the server types for the agent; not available on the iPhone. |
