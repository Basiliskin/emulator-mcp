# Horizon 42 — Type stored login Secrets on the iPhone

**What and why.** `ui_type_secret` answers `DEVICE_NOT_FOUND` on the iPhone because the server wires it for Android only. Apps that need sign-up or login need it on the phone. The server reads the Secret from its own environment and types it through Appium; the agent never sees the value.

**Modelled on horizon 41** (iphone-dataset-skill-rules) as a template (`plan --like`), confirmed by the user on 2026-10-08.

## Phase 1 — Record how iPhone text and secure fields behave

Technical ID: `iphone-secret-field-probe` · Secrets · cross-cutting · small

**Goal.** Observe on the real iPhone, with throwaway fields and a dummy value, how the existing Tools see and fill a focused text field and a secure field, so the Secret implementation is based on what the phone does.

**Why.** Nothing here has been observed with a text field or a SecureTextField on the phone. The existing focus, editable and foreground checks were written for Android, and the iPhone reader marks every text input as focused while the keyboard is up, so the checks might refuse a correct screen or type into the wrong one.

**Changes**
- Record the current answer of ui_type_secret on the iPhone (expected DEVICE_NOT_FOUND) as request and result, without a real Secret set
- Tap the Settings search field and record ui_dump: element type, focused, password and value attributes of the field, with the keyboard up and down
- On a screen with two fields and the keyboard up, record how many ui_dump elements have focused true and which one is actually receiving input
- Record screen_info.package with the throwaway app in front, right after app_launch and again after one tap, and whether it equals the bundle id
- Type the dummy value with ui_type into the text field, then into a secure field if one exists, and record the result and what ui_dump shows afterwards (value masked, length, or empty)
- Mark every case not run (no secure field available, keyboard behaviour) as not run with the reason
- Write a Decisions section: the focused rule, the editable rule and the foreground rule the iPhone needs, or that the Tool cannot work on a secure field, each citing a request number

**Files**
- `docs/smoke/horizon-42-iphone-secret-field-probe.md`

**How to verify**
- Every claim comes from a request on the phone: The ui_dump attributes of the focused text field and of the secure field (or a not run note for the secure field) are shown from real output
- Only a dummy value is typed and none is recorded as a Secret: Every ui_type request targets a Settings search field or a named throwaway app field
- The three check inputs are measured: screen_info.package is recorded with the app in front, right after app_launch and after one tap
- Decisions tell phase 2 what to build: Decisions cover focused rule, editable rule, foreground rule and whether ui_type reaches a secure field

**Done when.** docs/smoke/horizon-42-iphone-secret-field-probe.md holds numbered request and result tables for the cases above and a Decisions section that tells phase 2 which focused, editable and foreground rule to implement; no real account was used and the dummy value is the only text typed.

**Depends on.** nothing

## Phase 2 — Type Secrets on the iPhone

Technical ID: `iphone-secret-typing-route` · Secrets · application · medium

**Goal.** Make ui_type_secret work for an iPhone device id by routing its UI reader, foreground reader and typer by platform and applying the probe's focused, editable and foreground rules.

**Why.** Today TypeSecret is built with the Android catalog, UI reader, foreground reader and typer only, so an iPhone id answers DEVICE_NOT_FOUND. Its focused and editable checks are written for Android type names and must follow what the probe saw on the phone.

**Changes**
- Add a PlatformTextTyper (or reuse the existing platform-router pattern) that sends iPhone ids to IosTextTyper and others to the Android typer, with a test for both routes
- Build TypeSecret in main.ts with [catalog, iosCatalog], the PlatformUiTreeReader, PlatformForegroundAppReader and the platform typer
- Apply the probe's focused rule so a correct login form with two fields and the keyboard up does not fail, and the Secret still goes only into one editable field
- Apply the probe's editable rule so iOS text and secure field types count and a non-field element does not; keep the Android behaviour unchanged
- Apply the probe's foreground rule for the iPhone, including the right-after-app_launch case, and still refuse when a different app is in front
- Update the ui_type_secret description to cover the iPhone
- Add TypeSecret tests on the iPhone path with fake ports for success (length only) and for SECRET_NOT_SET, WRONG_FOREGROUND_APP, FIELD_NOT_READY, INVALID_ARGUMENT for a bad value, INVALID_ARGUMENT for a bad TOTP seed and COMMAND_FAILED
- If the probe decided the Tool cannot reach a secure field on the phone, stop and report; do not add a workaround

**Files**
- `src/interface/main.ts`
- `src/application/type-secret.ts`
- `src/application/type-secret.test.ts`
- `src/infrastructure/input/platform-text-typer.ts`
- `src/infrastructure/input/platform-text-typer.test.ts`
- `src/infrastructure/ios/ios-ui-tree-xml-parser.ts`
- `src/interface/mcp/secret-tools.ts`

**How to verify**
- No rule in the entry point and no I/O in domain: git diff of src/interface/main.ts contains construction only, no condition on the platform or on an element type
- Each failure path has a real assertion on the iPhone path: Tests exist for SECRET_NOT_SET, WRONG_FOREGROUND_APP, FIELD_NOT_READY, INVALID_ARGUMENT (value), INVALID_ARGUMENT (seed) and COMMAND_FAILED, each on an iPhone id
- The Secret value appears nowhere outside the typer call: A test asserts the result equals {ok:true,length}
- The rules match the probe's Decisions: Each new rule has a comment-free test named after the probe observation it covers

**Done when.** ui_type_secret on an iPhone device id types the Secret through IosTextTyper and returns {ok,length}; each failure path is asserted on the iPhone path and the Android tests pass unchanged; npm run check passes.

**Depends on.** iphone-secret-field-probe

## Phase 3 — Update rules, skill and docs for iPhone Secrets

Technical ID: `iphone-secret-rules-skill-docs` · Agent guidance · interface · medium

**Goal.** Make the server instructions, the dataset skill, the glossary and the agent docs say that ui_type_secret works on the iPhone and what stays a Handover.

**Why.** Agents read the instructions and the skill; today both say there is no Secret on the iPhone and every login is a Handover, which would stop them using the new path. The supported-Tool list is pinned by a test.

**Changes**
- Add ui_type_secret to the iPhone supported list in the server instructions and update the pinned sentence in the test in the same change
- Add one line: on the iPhone use ui_type_secret for the app's login; take no screenshot or ui_dump between typing and the sign-in tap; Handover when no Secret is set, for SMS or email codes, and for payments
- Keep ui_type_secret named exactly once if the test still requires it, and stay within the length cap by tightening; any cap change is stated in the report
- In skills/app-dataset/SKILL.md replace the line that no Secret exists on the iPhone with the Secret path (focus the field with ui_tap_element, ui_type_secret, then sign in) and keep Handover when no Secret is set; keep the Android sections and the rules unchanged
- Update the GLOSSARY.md Secret and Handover entries to say the Secret is available on both platforms and when Handover still applies
- Update docs/agent-skills.md for the iPhone Secret path

**Files**
- `src/interface/mcp/server-instructions.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `skills/app-dataset/SKILL.md`
- `GLOSSARY.md`
- `docs/agent-skills.md`

**How to verify**
- Supported list and rules are in the instructions and pinned by a test: The pinned iPhone Tool list sentence in the test equals the one in server-instructions.ts
- An agent can follow the iPhone Secret path: The old line that no Secret exists on the iPhone is gone from the skill and the glossary
- Credentials never go through chat or arguments: The skill and instructions say the Secret is set in the server environment by the person
- Documents state only what the code and probe show: Statements about secure fields, foreground timing and two-field forms match the probe Decisions

**Done when.** The instructions, tests, skill, glossary and docs agree that the iPhone supports ui_type_secret, with Handover kept for no Secret, SMS or email codes and payments; npm run check passes.

**Depends on.** iphone-secret-typing-route

## Phase 4 — Hand-run Secret typing smoke on the iPhone

Technical ID: `iphone-secret-smoke` · Secrets · cross-cutting · small

**Goal.** Run the finished ui_type_secret on the phone with a dummy Secret and a throwaway field, and record that only the length comes back.

**Why.** Phase 2 uses fake ports; only a run through the built server shows that the real Appium typer, reader and foreground check work together. This phase is optional: skip it if the probe Decisions and the phase 2 tests already cover every case the person cares about.

**Changes**
- Run ui_type_secret for a user kind and a pass kind against a throwaway field and record each request and the {ok,length} result
- Record one refusal each for SECRET_NOT_SET (variable unset) and WRONG_FOREGROUND_APP (another app in front)
- Confirm the dummy value appears in no recorded result, log line or document
- Mark cases not run (secure field, TOTP, two-field form) as not run with the reason

**Files**
- `docs/smoke/horizon-42-iphone-secret-typing-smoke.md`

**How to verify**
- Results show length only: A grep of the document for the dummy value finds nothing
- Only throwaway targets and dummy values are used: The target is a Settings or throwaway app field
- Cases run and not run are separated: The two refusals are recorded with their error codes

**Done when.** docs/smoke/horizon-42-iphone-secret-typing-smoke.md records the requests and results, shows length-only answers and no Secret value, and lists cases not run.

**Depends on.** iphone-secret-typing-route, iphone-secret-rules-skill-docs

## Out of scope
- Credentials passed as Tool arguments, asked for in chat, or a new Tool for sign-in
- Google account or Apple ID sign-in, SMS or email codes, and payments: they stay a Handover
- iPhone support for ui_press_key back/enter/delete, screen_record, set_permission or app_install
- Server-side allowlists or any Tool that blocks a tap on a button label (horizon 41 decision)
- iOS simulator support
- A real dataset capture of an app on the iPhone using the new Secret path
- Storing Secrets anywhere except server env, or a Secret store UI
- A real dataset capture of an iPhone app using the Secret path — it is the next use of the finished skill, not part of enabling the Tool
- iPhone support for ui_press_key back/enter/delete — not needed for typing a Secret and a separate Tool decision
- Google account or Apple ID sign-in through a Secret — decided earlier to stay a Handover (horizons 27)

## Quality gate

None ran (template path). The plan rests on horizon 41 having worked and on the user's confirmation on 2026-10-08. Run `review` for an independent read before executing.

## Cost

1 planning Agent call.
