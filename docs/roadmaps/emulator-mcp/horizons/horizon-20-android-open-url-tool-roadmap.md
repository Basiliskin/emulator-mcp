# Horizon 20 — Android `open_url` Tool

## 🎯 What are we trying to achieve?

Deliver the Android `open_url` Tool (nineteenth Tool) that opens a URL on a booted Android Device via `am start -a android.intent.action.VIEW -d <url>`, with its accepted/rejected URL characters decided by a recorded real-emulator quoting probe and its success proven by reading the received URL back from a new test-apk variant.

Done means: the URL rule comes from a recorded real-emulator test, a new test app shows the URL it received, and `open_url` is the 19th Tool.

## 🧠 Why does this need to happen?

An agent asking the emulator to open a URL passes it through the phone's shell, which cuts, rewrites or even runs parts of it (`; & | $ \`` and more). The earlier probe only tried the unquoted form, and no test app can show which URL actually arrived. This horizon settles both before the Tool exists.

**At a glance:** 6 phases · complexity Medium · main risk: no quoting form is safe, so URLs with a query string would be refused · testing focus: exact adb arguments, every failure path asserted, real-emulator read-back.

*Modelled on:* ordinary planning (not a template). *Quality gate:* one critic pass, 0 blockers, 0 major, 4 minor items (2 fixed, 2 accepted as debt: thin `requiredMaterials`, phase 3 at the 10-file limit).

## Order of work

Phase 1 — Add URL-showing variant to test app
        ↓
Phase 2 — Test URL quoting forms on emulator
        ↓
Phase 3 — Add URL rule value object
        ↓
Phase 4 — Add Open Url use case and Android adapter
        ↓
Phase 5 — Register open_url Tool
        ↓
Phase 6 — Smoke-test open_url on emulator

## Phases

### Phase 1 — Add URL-showing variant to test app

Technical ID: `add-url-view-test-variant` · test-apk fixture app · cross-cutting · small

**Goal** — Create the refs/baselines/horizon-20 safety ref, then add a sixth tools/test-apk variant whose activity receives a VIEW intent (an Android request to show a web or custom-scheme URL) and draws the received URL as on-screen text. Prove ui_dump can read that text back byte for byte.

**Why** — The quoting probe and the final smoke both need an app on the Device that shows exactly which URL it received. Without it, the only evidence is am's echo of scheme and host, which hides the path, query and fragment. The baseline ref is the rollback point earlier horizons also used.

**Changes**
- First step: create refs/baselines/horizon-20 the way earlier horizons did. Run git add -N ., build a tree from a temporary GIT_INDEX_FILE covering src and tools, run commit-tree, then update-ref. Do not use git stash, reset or clean.
- Add a sixth case arm to tools/test-apk/build.sh (for example --with-url-view). It uses package com.example.testapp.urlview and java_src_dir src-url-view, and injects a VIEW intent filter with a custom scheme into the shared manifest via sed before </activity>.
- Write tools/test-apk/src-url-view/MainActivity.java. It draws a TextView in code (there is no resource pipeline) showing getDataString() in onCreate and again in onNewIntent after setIntent. It uses singleTop launch mode and shows a sentinel text when no data was received.
- Fix the stale usage line in build.sh and change README.md from 'four variants' to the real count, documenting the new variant.
- Prove the five existing variants are unchanged: compare aapt2 badging and the classes.dex sha256 before and after the edit.
- On the real emulator (emulator-5554, API 36.1, started by hand): build and install the variant, send a plain URL with am start, read it with ui_dump or uiautomator dump, and commit the control fixture. Record the control result in discoveries.md.

**Files / areas**
- tools/test-apk/build.sh
- tools/test-apk/src-url-view/MainActivity.java
- tools/test-apk/README.md
- src/infrastructure/android/__fixtures__/url-view-readback-control.json
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**
- URL Test Variant builds and shows the received URL: Run `bash tools/test-apk/build.sh --with-url-view` (JAVA_HOME set to the Android Studio JBR): it exits 0 and produces an APK; `aapt2 dump badging <apk>` shows package name com.example.testapp.urlview.
- Five existing variants are byte-identical after the edit: For each of the five existing flags, build before and after the edit and compare: `diff <(aapt2 dump badging before.apk) <(aapt2 dump badging after.apk)` prints nothing.
- Control fixture proves ui_dump reads the URL back byte for byte: The file src/infrastructure/android/__fixtures__/url-view-readback-control.json exists and `jq . <file>` parses it.
- refs/baselines/horizon-20 exists without destructive git: `git rev-parse --verify refs/baselines/horizon-20` exits 0.

**Done when** — build.sh --with-url-view produces an installable URL Test Variant APK, and a committed control fixture shows a sent URL read back unchanged from its screen. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g5: tools/ sits outside tsc, eslint and vitest, so npm run check stays green with no emulator; the variant is verified by the control fixture and the before/after badging and sha256 comparison.
- g4: no TypeScript is added, so console.* is not touched.

**Rollback** — Delete the new build.sh arm, src-url-view/ and the control fixture; refs/baselines/horizon-20 is a ref only and can stay or be deleted with update-ref -d.

### Phase 2 — Test URL quoting forms on emulator

Technical ID: `probe-url-quoting-forms` · Android open_url quoting probe · infrastructure · small

**Goal** — Run a real-emulator probe that sends special URL characters through adb shell am start -d in the single-quote-wrapped form (and any other form worth testing) and records each character as survives, mangled or executes. Write the resulting URL rule into decisions.md before any rule code is written.

**Why** — Characters like & ? ; = # % and space behave differently once adb and the device shell have both parsed the command, and some of them execute as shell code. The existing probe covers only the unquoted form. A recorded experiment decides which URLs the Tool may accept safely.

**Changes**
- Follow the Horizon 12 probe template. Run a pilot of each quoting form on the hardest characters, then the full list for the bare control plus at most two surviving forms. Force-stop and relaunch the URL Test Variant between rows.
- Cover & ? ; = # % space $ and ' (plus backslash, backtick and newline). For command-running cases use only an echo of a unique marker. Class a row 'survives' only when ui_dump reads it back from the variant byte for byte.
- Write the new fixture am-start-view-quoted-probe.json beside the old am-start-view-quoting-probe.json without editing the old one. Include a PROBE_RAN-style marker and a machine-readable rule object (form, basis.allowedAllSurvive, rejectedNotSurviving, rejectedNotProbed).
- Append the chosen URL rule (or the strict-rejection fallback if no form works) to decisions.md as '[fixture rule.basis]'. Record the probe's side effects and that the Device was left as found in discoveries.md.

**Files / areas**
- src/infrastructure/android/__fixtures__/am-start-view-quoted-probe.json
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**
- Probe fixture classifies every required character from real runs: `jq . <file>` parses, and `jq '[.rows[].char]'` (adapt to real field names) covers & ? ; = # % space $ ' backslash backtick and newline.
- Command-running cases are non-destructive and attributable: `grep -ciE "(^|[^a-z])rm +-|reboot|pm uninstall|settings put" <fixture>` prints 0 (no destructive payload in any row).
- Fixture carries a rule object that matches its own rows: `jq -e '.rule.form and .rule.basis.allowedAllSurvive != null and (.rule.basis.rejectedNotSurviving|type=="array") and (.rule.basis.rejectedNotProbed|type=="array")' <fixture>` exits 0 (adapt path if nested differently).
- Probe leaves the Device clean and touches no source code: `adb -s emulator-5554 shell pm list packages | grep com.example.testapp` returns nothing (or only packages that were present before, per the pre-run listing), and `adb -s emulator-5554 shell dumpsys activity activities | grep urlview` shows no running activity.

**Done when** — The committed am-start-view-quoted-probe.json holds a per-character classification and a rule object, and decisions.md records the URL rule it supports. Every check under *How to verify* passes its bar.

**Depends on** — add-url-view-test-variant

**Guards**
- g5: only JSON fixtures and docs change, so npm run check stays green with no emulator.
- g4: no TypeScript is added, so console.* is not touched.

**Rollback** — Revert the new fixture and the decisions.md and discoveries.md entries; uninstall the variant and force-stop the apps on the emulator.

### Phase 3 — Add URL rule value object

Technical ID: `add-url-rule-value-object` · URL value object · domain · small

**Goal** — Add a Url value object that accepts exactly the characters the quoting probe showed arrive intact and rejects everything else (including empty and over-length input) with a structured INVALID_ARGUMENT error.

**Why** — The URL is typed by an agent and ends up inside a device shell command, so a whitelist rule is the only safe way to stop injection. The rule must come from the recorded probe, not from guesses.

**Changes**
- Create src/domain/url/url.ts modelled on src/domain/input/typed-text.ts. It holds a branded string, an ALLOWED character pattern, MAX_LENGTH, an exported URL_RULE string for the Tool description, and parse() throwing DomainError('INVALID_ARGUMENT', ..., hint). A header comment cites am-start-view-quoted-probe.json.
- Derive ALLOWED and URL_RULE from the fixture's rule object only. If the probe found no safe quoting form, implement the strict-rejection fallback instead.
- Write url.test.ts with one case per probed character (allowed ones accepted, others rejected), including the characters that execute, an empty string and an over-length string. A domain test cannot read fixtures through fs, so embed the table in the test.
- Add URL Rule and Open URL entries to GLOSSARY.md in the existing bold-term format with _Avoid_ lists. Add a one-line entry to decisions.md naming src/domain/url/ as the home.

**Files / areas**
- src/domain/url/url.ts
- src/domain/url/url.test.ts
- GLOSSARY.md
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**
- Allowed set equals the fixture's recorded rule: For each character in the fixture's rule.basis.allowedAllSurvive, `npx vitest run src/domain/url/url.test.ts` includes an accepting case; for each in rejectedNotSurviving and rejectedNotProbed, a rejecting case.
- Parse rejects bad input with a structured INVALID_ARGUMENT: `npx vitest run src/domain/url/url.test.ts` passes and its assertions check `code === 'INVALID_ARGUMENT'` (grep the test for the code string) and that hint is a non-empty string.
- Domain value object stays pure and handles the no-safe-form fallback: `npm run lint` exits 0 and `grep -nE "from '(\.\./)+(application|infrastructure|interface)|node:fs|child_process" src/domain/url/*.ts` prints nothing.
- GLOSSARY.md explains URL Rule and Open URL for users: `grep -n '^\*\*URL Rule\*\*\|^\*\*Open URL\*\*' GLOSSARY.md` finds both entries (match the surrounding file's exact bold-term style).

**Done when** — src/domain/url/url.ts exports a Url parse function whose unit tests pass for every probed character, empty and over-length input. Every check under *How to verify* passes its bar.

**Depends on** — probe-url-quoting-forms

**Guards**
- g1: src/domain/url imports nothing from application, infrastructure or interface and no fs or child_process; the fixture table is embedded in the test.
- g5: npm run check must pass with no emulator.

**Rollback** — Delete src/domain/url/ and revert the GLOSSARY.md and decisions.md entries; nothing consumes it yet.

### Phase 4 — Add Open Url use case and Android adapter

Technical ID: `add-open-url-use-case-and-adapter` · Android open_url · cross-cutting · medium

**Goal** — Add the UrlOpener port, the Open Url use case and an Android adapter that runs am start -a android.intent.action.VIEW -d with the probe-chosen quoting. Map every committed am-start-view Capture to a Tool result or error.

**Why** — This is one small slice across layers: the port, use case, adapter and output parser together stay well under the size limit and give open_url its working behaviour. The adapter must reproduce the quoting the probe validated, so adapter tests assert the exact adb arguments.

**Changes**
- Add the UrlOpener port in src/domain/url/url-opener.ts.
- Add the OpenUrl use case in src/application/open-url.ts following type-text.ts. It calls lookUpBootedDevice first (unknown Device gives DEVICE_NOT_FOUND before INVALID_ARGUMENT), then parses the Url, then calls the port. Test it with a hand-written recording fake.
- Add the am-start-view parser. Exit 0 with 'Starting: Intent' is success, and a 'Warning:' line is not a failure. Exit 1 with 'unable to resolve Intent' means no handler. Test it against the committed am-start-view.* Captures.
- Add AndroidUrlOpener, which calls adb.shell(address, ['am','start','-a','android.intent.action.VIEW','-d', <quoted url>]) using the probe's form. Its tests assert the exact argv; not-running and mid-boot results come from the existing Adb.shell mapping.
- Add a new ErrorCode for the no-handler outcome. Check docs/emulator_mcp.md section 25 for the name first (for example URL_NOT_HANDLED, otherwise COMMAND_FAILED). Update errors.test.ts if it pins the union, and record the choice in decisions.md.

**Files / areas**
- src/domain/url/url-opener.ts
- src/application/open-url.ts
- src/application/open-url.test.ts
- src/infrastructure/android/android-url-opener.ts
- src/infrastructure/android/android-url-opener.test.ts
- src/infrastructure/android/am-start-view-parser.ts
- src/infrastructure/android/am-start-view-parser.test.ts
- src/domain/shared/errors.ts
- src/domain/shared/errors.test.ts
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**
- Adapter argv and quoting match the probe-validated form exactly: `npx vitest run src/infrastructure/android/android-url-opener.test.ts` passes and uses `toEqual([...])` (or equivalent) on the full argv array recorded by a fake Adb, including the `-a` and `android.intent.action.VIEW` elements in order.
- Every failure outcome is tested against a committed Capture: `npx vitest run src/infrastructure/android/am-start-view-parser.test.ts` passes and reads the committed `am-start-view.success.*` and `am-start-view.no-handler.*` Captures; `npx vitest run src/infrastructure/android/android-url-opener.test.ts` drives the `am-start-view.mid-boot.*` and `am-start-view.device-not-running.*` Captures through a fake Adb and asserts DEVICE_NOT_BOOTED and DEVICE_NOT_FOUND respectively (those two are mapped inside Adb.shell, not by the parser).
- New ErrorCode is chosen from the spec and fully wired: `grep -n 'URL_NOT_HANDLED\|COMMAND_FAILED' src/domain/shared/errors.ts` shows the chosen code in the ErrorCode union.
- Port, use case and adapter respect layer rules: `npm run lint` exits 0 (covers the domain/application/infrastructure import guards) and `npm run check` exits 0 with no emulator running.

**Done when** — Open Url runs end to end against a fake Adb, with passing tests for success, no-handler, not-running, mid-boot and rejected URL. Every check under *How to verify* passes its bar.

**Depends on** — add-url-rule-value-object

**Guards**
- g1: the port in src/domain/url imports no outer layer or fs.
- g2: the use case in src/application imports only domain code, not infrastructure.
- g3: the adapter in src/infrastructure imports nothing from src/interface.
- g5: tests use the committed Captures offline, so npm run check passes with no emulator.

**Rollback** — Revert the new files and the ErrorCode addition; the Tool is not registered yet, so no behaviour is exposed.

### Phase 5 — Register open_url Tool

Technical ID: `register-open-url-tool` · Android open_url · interface · small

**Goal** — Expose Open Url as the nineteenth MCP Tool, open_url, with a zod schema (device address plus url) and a description that states the URL rule. Rejected URLs return a structured error without running adb.

**Why** — The use case needs an MCP entry point before an agent can call it. Existing Tool files must not change; only a new group file is added and wired in last.

**Changes**
- Add src/interface/mcp/url-tools.ts with defineTool for open_url. The schema takes device and url. The description includes URL_RULE and says success means the Device accepted the intent, not that a page loaded. The result echoes { url }.
- Import the group in src/interface/main.ts and append it after elementTools. Do not edit the existing group files.
- Update tool-definitions.test.ts in each place it pins the Tool list: the count to nineteen, the order list, requiredArguments ['device','url'], a per-Tool run test, and the realDefinitions fake for the new group.
- Add url-tools.test.ts, which asserts that a rejected URL returns a structured error and that the fake Adb saw no call.

**Files / areas**
- src/interface/mcp/url-tools.ts
- src/interface/mcp/url-tools.test.ts
- src/interface/main.ts
- src/interface/mcp/tool-definitions.test.ts

**How to verify**
- open_url registered last with the correct schema: `npx vitest run src/interface/mcp/tool-definitions.test.ts` passes and its source pins the count 19, an order list ending in open_url, and requiredArguments ['device','url'] (`grep -n "open_url" src/interface/mcp/tool-definitions.test.ts`).
- Rejected URLs return a structured error with zero adb calls: `npx vitest run src/interface/mcp/url-tools.test.ts` passes; a test calls the Tool handler with a URL containing an executing character from the fixture and asserts `isError` true and the error code is INVALID_ARGUMENT.
- Tool description tells an agent the URL rule and what success means: `grep -n 'URL_RULE' src/interface/mcp/url-tools.ts` shows the constant interpolated into the description rather than a retyped copy.

**Done when** — tools/list shows nineteen Tools with open_url last, and npm run check is green. Every check under *How to verify* passes its bar.

**Depends on** — add-open-url-use-case-and-adapter

**Guards**
- g3: the interface layer may import infrastructure; no inward layer imports it back.
- g4: no console.log, because stdout carries the MCP protocol.
- g5: npm run check must pass with no emulator.

**Rollback** — Remove the url-tools.ts import from main.ts and revert the tool-definitions.test.ts pins to eighteen.

### Phase 6 — Smoke-test open_url on emulator

Technical ID: `smoke-open-url-on-emulator` · Android open_url · cross-cutting · small

**Goal** — Write docs/smoke/horizon-20-open-url-smoke.md from a real run: install the URL Test Variant, call open_url, read the URL back with ui_dump and compare it with what was sent. Also record the no-handler, rejected-URL and Device-not-running outcomes, each with a prediction and an observation.

**Why** — Unit tests use committed Captures. Only a real emulator shows that the shipped Tool delivers a URL unchanged and fails the way the adapter expects.

**Changes**
- Follow the docs/smoke/horizon-19-ui-tap-element-smoke.md shape. Write a header (date, AVD, Address, API, screen, baseline ref, apk flag), the method (npm run build, spawn node dist/interface/main.ts, an ad hoc StdioClient kept outside the repo), and a Predictions table before the first call.
- Predict and then observe: tools/list shows 19 with open_url last; a URL with query and fragment reaches the variant and ui_dump reads it back equal to what was sent; an unhandled scheme gives the no-handler error; a rejected URL gives INVALID_ARGUMENT; an unknown Device gives DEVICE_NOT_FOUND; a shut-down Device gives the not-running error.
- Record mismatches as mismatches, add findings to discoveries.md, append to state.md, and add to blockers.md only if something is open. Leave the Device as found: uninstall the variant and force-stop apps.

**Files / areas**
- docs/smoke/horizon-20-open-url-smoke.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/blockers.md

**How to verify**
- Smoke document shows the read-back URL equal to the sent URL from a real run: The file docs/smoke/horizon-20-open-url-smoke.md exists, and `grep -n 'open_url' docs/smoke/horizon-20-open-url-smoke.md` finds the calls made.
- Each outcome has a prior prediction and an honest observation: `grep -c '^|' docs/smoke/horizon-20-open-url-smoke.md` shows a table with at least six outcome rows, each with non-empty Prediction and Observation cells.
- Run used the built server and left the emulator as found: The doc's Method section names `npm run build` and the dist entry (`node dist/interface/main.js` or the path the repo emits) and `npm run check` still exits 0 afterwards (docs only; no src change in this phase: `git diff --name-only -- src tools` prints nothing).

**Done when** — docs/smoke/horizon-20-open-url-smoke.md exists with a predictions-versus-observations table showing the read-back URL equal to the sent URL. Every check under *How to verify* passes its bar.

**Depends on** — register-open-url-tool

**Guards**
- g5: documentation only, so npm run check stays green; the real emulator is needed only for the run.

**Rollback** — Delete the smoke document and revert the discoveries.md and state.md entries; uninstall the variant from the emulator.

## Out of scope

- iOS xcrun simctl openurl — iOS is not built yet; Android only.
- Auto-encoding or percent-escaping the agent's URL — silent rewriting delivers a different URL than asked.
- Verifying a specific app rendered the page or waiting for page load — that is screen_wait_for_change, the next Tool.
- Non-VIEW intents, explicit components (-n), package targeting (-p), extras or flags — each is a separate Tool or decision.
- Clipboard or helper-app delivery of URLs no quoting form carries — deferred by the user for ui_type already.
- The Boot port and Ownership refactoring and other architecture-backlog items — scheduled for the horizon that touches device lifecycle.
- Other Tools in the build order (screen_wait_for_change, screen_info, device_demo_mode) — one Tool per horizon.
- Changes to existing Tool files, shared Adb or CommandRunner behaviour beyond registering the Tool and adding an Adb method the adapter needs.
- Older open questions (real .apk install timing, adb uninstall refusal text, monkey exit 137, artifacts_dir, partial .png, MCP client image rescaling) — unrelated to open_url.
- Scheme allow-listing and URL length limits beyond the probed rule — no evidence yet

## Success criteria

- (1) PROBE: a real-emulator probe of the single-quote-wrapped URL form (plus any other form the planner names) is recorded as a committed fixture beside am-start-view-quoting-probe.json, covering & ? ; = # % space $ and ' with a PROBE_RAN-style marker, each character classed survives/mangled/executes; the result is written into decisions.md before any rule code. (2) URL RULE: a domain value object accepts exactly what the probe shows is delivered intact and rejects everything else; unit tests cover every probed character, empty and over-length. (3) TEST APP: tools/test-apk gains a variant with a VIEW intent filter whose activity shows the received data URL as on-screen text, built by build.sh; usage text and README updated (README still says four variants). (4) USE CASE AND ADAPTER: an Open Url use case plus an Android adapter map the committed am-start-view Captures (exit 0 + 'Starting: Intent' success; exit 1 no handler to a new non-colliding error; not-running and mid-boot to existing codes). (5) TOOL: open_url registered with a zod schema (device address plus url), description states the URL rule, rejected URLs return a structured error without running adb; existing Tool files change only to register it. (6) SMOKE: docs/smoke/horizon-20-open-url-smoke.md on a real emulator installs the variant, calls open_url, reads the URL back with ui_dump equal to what was sent, and records no-handler, rejected URL and Device-not-running with prediction vs observation; Device left as found. (7) npm run check is green.
- Add URL-showing variant to test app: build.sh --with-url-view produces an installable URL Test Variant APK, and a committed control fixture shows a sent URL read back unchanged from its screen.
- Test URL quoting forms on emulator: The committed am-start-view-quoted-probe.json holds a per-character classification and a rule object, and decisions.md records the URL rule it supports.
- Add URL rule value object: src/domain/url/url.ts exports a Url parse function whose unit tests pass for every probed character, empty and over-length input.
- Add Open Url use case and Android adapter: Open Url runs end to end against a fake Adb, with passing tests for success, no-handler, not-running, mid-boot and rejected URL.
- Register open_url Tool: tools/list shows nineteen Tools with open_url last, and npm run check is green.
- Smoke-test open_url on emulator: docs/smoke/horizon-20-open-url-smoke.md exists with a predictions-versus-observations table showing the read-back URL equal to the sent URL.

## Alignment preview

The user accepted the 6-phase preview at the first round; no redirect. The Stage 3.4 concerns call was skipped to save cost (not run).

## Quality gate

Full path, one critic iteration. 0 blockers, 0 major. Minor: a duplicated deferred list (fixed), a loose `grep rm ` pattern (fixed), a parser-test criterion that could not reach the mid-boot and not-running Captures (fixed), empty `requiredMaterials` for the emulator and SDK toolchain (accepted debt). The healer did not run.

## Cost

Agent calls: 6 (analysis, discovery, decomposition, next-horizon brief, rubrics, critic) against a budget of 8–10; the concerns, verification and healer calls did not run.

## Full analysis

Domain shape: **technical** — The task is a device-automation adapter (adb command, shell quoting, a test APK and a smoke) with no business entities or workflow rules a domain expert would recognise.

- **Open URL** — The Tool and use case that asks a Device to show a URL by dispatching an Android VIEW intent through am start.
- **URL Rule** — The whitelist of URL characters the Tool accepts, fixed only after the quoting probe.
- **Quoting Probe** — The recorded real-emulator experiment sending each special character, bare and in a quoting form, through adb shell am start -d and classing it survives, mangled or executes.
- **VIEW Intent** — The Android intent (android.intent.action.VIEW with a data URL) that am start sends to an app declaring a matching filter.
- **No Handler** — The outcome where no app handles the URL: exit 1 with an error on stderr, mapped to a distinct Tool error.
- **URL Test Variant** — The new tools/test-apk variant with a VIEW intent filter whose activity shows the received URL as on-screen text.
- **Read-back** — Using ui_dump to read the URL text off the URL Test Variant's screen and compare it with what open_url sent.
- **Capture** — A committed fixture of real adb output (stdout, stderr, exit code) that adapter tests run against.

Assumptions:
- Horizon 19 completed; refs/baselines shows horizon-19 and no horizon-20.
- Android emulator, adb and the test-apk toolchain (aapt2/d8/apksigner, explicit JAVA_HOME) are available as in earlier horizons.
- The existing probe shows for a bare URL: ; & | newline $() and backticks execute; space, quotes, backslash, $ and % are mangled; ? and # cut the host. A single-quote wrapping form is untested; that is the gap the probe fills.
- Success is the shape of exit and stdout (exit 0 with 'Starting: Intent'); the Tool result says the intent was dispatched, not that a page loaded.
- The default 30 s Adb timeout fits am start.
- If the probe shows a quoting form delivers & ? ; = # % intact, adopting it is recorded in decisions.md; if none works, strict rejection is the fallback rule and the horizon still completes.
- Open Url follows the Press Key / Type Text / Tap Screen use case shape; the adapter sits in src/infrastructure/android.
- The URL Test Variant receives the intent through a custom or http scheme the smoke chooses, so the smoke never depends on an installed browser.

Risks:
- No quoting form may be safe for & ; $ or ', so the Tool would reject every URL with a query string; the Tool description must state the rule.
- Host-side quoting is ignored but device-side quoting is not: adapter and tests must assert the exact argv or probe and production diverge.
- A URL that executes shell code on the device is a command-injection path; the rule must be a whitelist and tests must include the probe's executing characters.
- The test-apk build has no resource pipeline; the activity must draw its text in code, use a distinct package name, and ui_dump must expose its text (text-field variant is the model).
- A long URL may be wrapped or dropped by ui_dump's node filter; the smoke must confirm a byte-equal read-back for the permitted set.
- No-handler vs success depends on apps the image ships; the no-handler Capture stays the committed one.
- am start can exit 0 with a Warning line; the adapter must not treat Warning as failure.
- The probe sends executing characters to a real emulator and may leave side effects; it cleans up and records the Device left as found.
- Scope creep: scheme allow-listing, URL length, percent-encoding on the agent's behalf and iOS parity each need their own evidence.
- Registering a nineteenth Tool changes Tool-count tests, which must be updated without editing other Tool definitions.

