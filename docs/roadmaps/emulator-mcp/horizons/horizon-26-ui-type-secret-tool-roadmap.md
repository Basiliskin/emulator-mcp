# Horizon 26 — ui_type_secret Tool
## What are we trying to achieve?
An agent can sign in to an app without ever seeing the user name or password. The server reads them from its own environment, types them into the focused field of the named app, and returns only `{ ok, length }`.
## Why does this need to happen?
`ui_type` needs the text itself, so an agent that signs in would have to know the password, and it would land in the chat transcript. The dataset work needs logins for apps that show a sign-in screen first.
## At a glance
- Phases: 4 (secret lookup; the Tool; skill and instructions; real-emulator smoke)
- Complexity: Medium
- Main risk: a failed `adb input text` message can echo the typed text, so the Tool must not pass adb output through
- Testing focus: the value never appears in a result, error or log; refusals for wrong app or field
- Path: full-size plan written without the critic gate (grilling session settled the design first)
## Order of work
1. Read app Secrets from the environment
2. Add the ui_type_secret Tool — after: read-secrets-from-environment
3. Teach the skill and instructions to sign in — after: type-secret-into-focused-field
4. Run a real-emulator smoke of ui_type_secret — after: document-login-flow

### Phase 1 — Read app Secrets from the environment
Technical ID: read-secrets-from-environment · Secrets · domain · small

**Goal** — The server can turn an app id and a Secret kind into the right environment variable name and read its value, without the value ever being part of an error.

**Why** — A Secret has to come from somewhere the model cannot read. The server's own environment is outside the chat, so reading it in the server keeps the value out of the conversation. This phase adds only the lookup, so the Tool that uses it can stay small.

**Changes**
- SecretKey: from an app id and a kind (user or password) build the variable name APP_USER_<PACKAGE> / APP_PASS_<PACKAGE> (package upper-cased, dots to underscores); reject an unknown kind
- SecretStore port: read(key) returns the value or nothing; a missing or empty variable is 'not set'
- EnvironmentSecretStore: implements the port over an environment object passed in by the caller (no process.env inside src)
- Unit tests: name derivation for a normal and a hyphenated or numeric package, unknown kind, missing variable, empty variable; no test or error string contains a test Secret value

**Files / areas**
- src/domain/secret/secret-key.ts (new)
- src/domain/secret/secret-key.test.ts (new)
- src/domain/secret/secret-store.ts (new)
- src/infrastructure/environment/environment-secret-store.ts (new)
- src/infrastructure/environment/environment-secret-store.test.ts (new)

**How to verify**
- Variable names are derived exactly: com.example.app with password gives APP_PASS_COM_EXAMPLE_APP
- The value never appears in an error: A test sets a recognisable value and asserts it is absent from every thrown message
- Layer rules and gates hold: npm run check exits 0

**Done when** — SecretKey and SecretStore exist in the domain and an environment-backed store reads a value given an environment object, all covered by unit tests.

**Depends on** — nothing

**Guards**
- g1: domain/secret imports nothing from other layers or from fs; the adapter lives in infrastructure and receives the environment as an argument
- g2: npm run check passes

### Phase 2 — Add the ui_type_secret Tool
Technical ID: type-secret-into-focused-field · Secrets · application · medium

**Goal** — An agent can call ui_type_secret with an app id and a kind and the matching Secret is typed into the focused field of that app, returning only {ok, length}.

**Why** — ui_type needs the text itself, so the model would have to know the password. This Tool takes only the name of the Secret and does the typing on the server, so the value stays outside the conversation. It refuses in every case where typing could go to the wrong place or leak.

**Changes**
- UiElement gains focused and password flags read from the uiautomator XML; DumpUi returns elements without them so ui_dump output is unchanged (test pins this)
- TypeSecret use case: look up the booted device; refuse with a clear error if the foreground package is not app_id; read the Secret (refuse 'not set' naming only the variable name); refuse a value that breaks the ui_type rule with a message that does not contain the value; refuse unless exactly one element is focused and it is editable (password flag set or type contains EditText); type through the existing TextTyper; return { ok: true, length }
- If typing fails, rethrow COMMAND_FAILED with a fixed message that omits adb output
- secret-tools.ts: defineTool ui_type_secret with inputShape { device, app_id, kind: z.enum(['user','password']) } and a description that states: the value is never returned, appears in the host process list while typed, the field must already be focused, the app must be in the foreground, errors list
- main.ts builds EnvironmentSecretStore from process.env and registers the Tool; tool-definitions.test.ts pins 22 Tools including ui_type_secret
- Unit tests with stubbed ports for: success, wrong foreground app, missing variable, value breaks the rule, no focused element, focused element not editable, adb failure whose stderr contains the value; every test asserts the value is absent from results and errors

**Files / areas**
- src/domain/ui/ui-tree.ts
- src/infrastructure/android/ui-tree-xml-parser.ts
- src/infrastructure/android/ui-tree-xml-parser.test.ts
- src/application/dump-ui.ts
- src/application/dump-ui.test.ts
- src/application/type-secret.ts (new)
- src/application/type-secret.test.ts (new)
- src/interface/mcp/secret-tools.ts (new)
- src/interface/mcp/tool-definitions.test.ts
- src/interface/main.ts

**How to verify**
- The Secret value never leaves the server: Test with an adb failure that echoes the typed text shows the thrown message does not contain it
- Refuses to type into the wrong place: Tests for wrong foreground package, no focused field, two focused fields, focused non-editable element
- ui_dump output is unchanged: dump-ui test pins the element fields
- Layer rules and gates hold: npm run check exits 0

**Done when** — ui_type_secret is registered as the 22nd Tool, types the matching Secret into the focused editable field of the named foreground app, and every refusal case is pinned by a test that also proves the value never leaks.

**Depends on** — read-secrets-from-environment

**Guards**
- g1: the use case imports only domain ports; process.env is read only in main.ts; no console.log
- g2: npm run check passes
- g3: Tool is defined as data via defineTool; this is the only new Tool in the horizon

### Phase 3 — Teach the skill and instructions to sign in
Technical ID: document-login-flow · Agent guidance · cross-cutting · small

**Goal** — The dataset skill and server instructions tell an agent how to sign in with a Secret and when to hand over.

**Why** — The Tool is only safe if the agent uses it the right way: record the login screen before typing, never screenshot between typing and the sign-in tap, and leave Google sign-in and codes to the user. Those rules are agent guidance, so they go in the skill and the instructions.

**Changes**
- SKILL.md: add a Sign in section: record the login screen first; focus the user field with ui_tap_element, ui_type_secret kind user, focus the password field, ui_type_secret kind password, tap Sign in; no screenshot between the first typing and the tap; after sign-in record the next screen as usual
- SKILL.md: say how the user provides Secrets (APP_USER_<PACKAGE> and APP_PASS_<PACKAGE> in the server's environment, name rule with an example) and that a missing variable means a Handover
- SKILL.md and instructions: Google account sign-in, SMS and email codes and payment stay a Handover; replace 'never ask for credentials' with 'never ask for credentials in chat and never type them with ui_type'
- Instructions: add ui_type_secret to the loop in one sentence and keep the text at or under 1500 characters
- Keep the existing test that every Tool name in the instructions is registered; add ui_type_secret to the skill Tool-name check if one exists

**Files / areas**
- skills/app-dataset/SKILL.md
- src/interface/mcp/server-instructions.ts
- src/interface/mcp/tool-definitions.test.ts
- docs/agent-skills.md

**How to verify**
- Skill matches how the Tool really behaves: Variable names and kinds match the Tool exactly
- Handover and no-leak rules are present: Handover list present
- Instructions stay short and true: Length at or under 1500 characters, checked by the existing test

**Done when** — SKILL.md has a Sign in section and the Secret naming rule, and the instructions mention ui_type_secret within the length cap, with the tests passing.

**Depends on** — type-secret-into-focused-field

**Guards**
- g2: npm run check passes; the instructions constant stays in src/interface/mcp with its tests

### Phase 4 — Run a real-emulator smoke of ui_type_secret
Technical ID: smoke-type-secret-on-emulator · Agent guidance · cross-cutting · small

**Goal** — Prove on a real emulator that a Secret from the environment is typed into a real field, that refusals fire, and that the value is nowhere in the output.

**Why** — Unit tests use stubs; only a real device shows whether adb types the value, whether the focused-field flags are read correctly and whether anything leaks. Horizon 25's smoke also showed that docs can be wrong in ways tests cannot see.

**Changes**
- Build with npm run build; start the server over stdio with APP_USER_COM_ANDROID_SETTINGS and APP_PASS_COM_ANDROID_SETTINGS set to recognisable test values in the client's environment (not in the repo)
- Write predictions first. Then: focus an editable field in Settings (the search box; also a Wi-Fi 'Add network' password field if reachable), call ui_type_secret for user and password, read the field back with ui_dump
- Run the refusals: no variable set, wrong app_id, nothing focused, a non-editable element focused, a value outside the typing rule
- Search every raw output, the server's stderr and the smoke document for the test values and record the count (expected 0)
- List every mismatch between skill, instructions, description and behaviour, fix the wrong text in this phase and say what changed

**Files / areas**
- docs/smoke/horizon-26-ui-type-secret-smoke.md (new)
- skills/app-dataset/SKILL.md
- src/interface/mcp/secret-tools.ts

**How to verify**
- Run is on a real emulator: Date, AVD and build recorded
- The test values appear nowhere: Search command and zero count recorded
- Predictions first, findings fed back: Predictions table present before Results

**Done when** — A smoke record shows the Secret typed into a real field, each refusal producing its error, zero occurrences of the test values in any output, and any corrections applied.

**Depends on** — document-login-flow

**Guards**
- g2: npm run check passes after any correction
- g3: test values are throwaway strings; no real credentials are used or written to the repo

## Out of scope
- TOTP / one-time-code typing — horizon 27, a mode of ui_type_secret
- Google account sign-in, SMS and email codes — stay a Handover
- A real run on a Play Store app (com.caragulak.fb2editor and a login-requiring app) — after horizon 26
- Boot port and Ownership refactoring — due before the first iOS Booter adapter

## Quality gate
Not run: no critic or healer call. The design was settled question by question with the user first; run `review` on this file if you want a read-only check.

## Cost
0 Agent calls (analysis and discovery done by the orchestrator from the grilling session and direct repo reads).
