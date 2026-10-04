# Horizon 24 — Extend app_info with version, display name and icon

## 🎯 What are we trying to achieve?

Extend the Android `app_info` Tool so that for an installed app it also returns display name, version name, version code and an icon, using only values a real-emulator probe proves obtainable deterministically through adb, so an agent can name and identify third-party apps for a screenshot dataset. Done means the probe's verdicts are recorded, the shipped fields are tested without an emulator, and a real-emulator smoke shows them.

## 🧠 Why does this change need to happen?

`app_info` today only says whether an app is installed. An agent building a screenshot dataset of third-party apps needs to name and identify each app. Nobody has recorded whether adb alone can give a display name or icon, so a probe decides before any code is written.

## At a glance

- Phases: 3
- Complexity: Medium
- Main risk: Label and icon may be unobtainable via adb alone; 'version only' is a legitimate success.
- Testing focus: parser against committed Captures, adapter with the Fake Command Runner, Tool test pinning exact keys, real-emulator smoke

## Order of work

```
Phase 1 — Measure adb sources for app version, label and icon
        ↓
Phase 2 — Add version and verdict-gated fields to GetAppInfo
        ↓
Phase 3 — Update app_info Tool description, docs and smoke
```

### Phase 1 — Measure adb sources for app version, label and icon

Technical ID: probe-app-metadata-sources · App Info · cross-cutting · small

**Goal** — Record, on a real emulator, what each adb-only source prints for an installed app's version name, version code, display name and icon, and write a per-field supported or unsupported verdict into decisions.md before any source file is edited. Result: app-info-extended-probe.json committed with predictions written before the run, observed output per source, and the per-field supported/unsupported verdict also recorded in decisions.md, backed by the dumpsys-package Captures.

**Why** — Nobody has recorded whether adb alone can give an app's display name or icon, and the version output is a long, version-dependent text dump. Earlier horizons (18, 20, 21, 22) record real output first so code is written from evidence. Here the evidence also decides which fields ship at all: 'version only' is a valid outcome.

**Changes**

- Write timestamped predictions for version name, version code, label and icon into app-info-extended-probe.json before the first adb call.
- Take a baseline git ref before any edit, because horizon 23 changes in main.ts and the memory files are still uncommitted.
- Capture the full 'dumpsys package <id>' output for the test apk (com.example.testapp) and a system app (com.android.settings), plus the absent-app and mid-boot shapes, using the existing stdout/stderr/exitcode naming.
- Try adb-only routes for the display name (for example 'cmd package resolve-activity --brief', 'pm dump', label fields in 'dumpsys package') and for the icon (for example the apk path from 'pm path' read with a device-side command or 'adb exec-out'), and record each route's raw output or failure. Do not use host-side aapt, a model or OCR.
- Record the byte size, file type and whether the icon is a plain PNG or an adaptive/vector icon in the probe JSON summary; commit a binary icon only if small, otherwise a summary.
- Time each route across repeated runs into app-info-extended-probe.timing.txt.
- Write one decisions.md entry giving a supported or unsupported verdict for each of version name, version code, label and icon, the chosen source and parse rule for each supported field, the omitted-versus-null rule for versionName (the test apk has none), and the mid-boot classification. A field with no adb-only route is recorded as a gap with its reason. Surface the verdict to the user for confirmation before the next phase.

**Files / areas**

- src/infrastructure/android/__fixtures__/dumpsys-package.<case>.{stdout,stderr,exitcode}.txt (new, one set per app and per absent-app or mid-boot case)
- src/infrastructure/android/__fixtures__/app-info-extended-probe.json (new)
- src/infrastructure/android/__fixtures__/app-info-extended-probe.timing.txt (new)
- docs/smoke/horizon-24-app-info-probe.md (new)
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**

- Predictions are recorded before any observation: The file src/infrastructure/android/__fixtures__/app-info-extended-probe.json exists and parses with `node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" <path>`.
- Raw dumpsys captures cover every case the parser will meet: For each of the four cases (com.example.testapp, com.android.settings, an absent app id, a mid-boot device) there is a matching trio src/infrastructure/android/__fixtures__/dumpsys-package.<case>.stdout.txt, .stderr.txt and .exitcode.txt, checked with `ls src/infrastructure/android/__fixtures__/dumpsys-package.*`.
- Label and icon routes are tried and recorded, adb-only: The probe JSON has a routes list for label and a routes list for icon, each entry holding the exact command, its exit code and the raw output (or output size) that came back.
- Source timing is measured over repeated runs: The file src/infrastructure/android/__fixtures__/app-info-extended-probe.timing.txt exists and lists, for each route in the probe JSON, at least 3 elapsed-time samples in milliseconds.
- Phase adds evidence only and leaves source untouched: The probe JSON records a baseline git ref (a commit hash) taken before the first edit.

**Done when** — app-info-extended-probe.json committed with predictions written before the run, observed output per source, and the per-field supported/unsupported verdict also recorded in decisions.md, backed by the dumpsys-package Captures. Every check under How to verify passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g2: only fixture and doc files are added, nothing enters tsc, eslint or vitest.
- g3: npm run check stays green with no emulator; adb.ts and the Command Runner are not edited.

**Rollback** — Delete the new fixture files, the probe doc and the decisions.md entry; no source file is touched.

<details><summary>Reference: full rubric</summary>

- **Predictions are recorded before any observation** (`predictions-precede-observations`, min 7): The probe file must show that predictions for version name, version code, label and icon were written before the first adb observation, so the run is a real test of expectations. 10 means every prediction carries a timestamp earlier than every observation, each prediction is specific enough to be wrong, and each is paired with a match or mismatch note. 8 is the expected score for a complete, honest file. minScore is the bar for acceptable.
- **Raw dumpsys captures cover every case the parser will meet** (`raw-captures-cover-all-shapes`, min 7): Committed captures must be unedited adb output for the installed test apk, an installed system app, an absent app and a mid-boot device, using the repo's stdout/stderr/exitcode naming. 10 means every case has all three files, the test apk capture shows the absent versionName, and nothing was hand-trimmed. 8 means all four cases are present and raw. minScore is the bar for acceptable.
- **Label and icon routes are tried and recorded, adb-only** (`label-icon-routes-evidenced`, min 7): For display name and for icon, the probe must try more than one adb-only route and record each route's raw output or failure, ending in a per-field supported or unsupported verdict backed by that output. 'Unsupported' is a valid, fully scored outcome if the evidence shows it. 10 means at least three label routes and two icon routes with raw results, an icon summary with byte size, file type and adaptive-or-plain, and verdicts that follow from the data. 8 is two routes per field. minScore is the bar for acceptable.
- **Source timing is measured over repeated runs** (`timing-measured-repeatedly`, min 6): Each route that a later phase may depend on must have timings from several runs, so the use case's latency is known. 10 means at least five runs per shipped-candidate route with min, median and max, and a note for any outlier. 8 means at least three runs per route. minScore is the bar for acceptable.
- **Phase adds evidence only and leaves source untouched** (`phase-leaves-no-source-changes`, min 7): This phase must only add fixture and doc files. It must not change any TypeScript source or test, and it must record a baseline ref first, because uncommitted horizon 23 edits sit in the tree. 10 means the baseline ref is recorded, the diff against it shows only added fixture and probe doc files, and the probe doc explains how to rerun the probe. 8 is the expected score for a clean evidence-only phase. minScore is the bar for acceptable.

Healer hint: The usual miss is that label and icon are declared unsupported after one failed route, so retry with at least two more adb-only commands per field and record each raw result in app-info-extended-probe.json.

</details>

### Phase 2 — Add version and verdict-gated fields to GetAppInfo

Technical ID: add-app-details-slice · App Info · cross-cutting · medium

**Goal** — Extend the AppInspector port, its Android adapter, a pure parser and the GetAppInfo use case so that an installed app also returns versionName and versionCode, plus display name and icon only for fields the probe verdict marks supported. Result: GetAppInfo returning versionName and versionCode (and label or icon only where the verdict is supported) for an installed app, with the parser tested against every Capture, the adapter tested with FakeCommandRunner, the use case tested with fakes, and npm run check green.

**Why** — One small slice across layers (a port with a new value type, a parser and adapter, and the use case); no other phase consumes its pieces except the Tool wiring. Version fields are expected from 'dumpsys package' and are definite. Label and icon ship only if the probe proved an adb-only route, so a missing route ends as a recorded gap, not guessed code.

**Changes**

- Add an app details value type in src/domain/app and grow the AppInspector port to read it, importing nothing from outer layers; keep the existing installed check ('pm path') as the first call so a missing app stays ok:true, installed:false with no extra adb calls.
- Write the pure parser from the committed Captures, citing each Capture in a source comment; it reads the versionName and versionCode lines the probe pinned, maps a missing versionName to the omitted-or-null form the decision chose, and throws COMMAND_FAILED on an unrecognised shape instead of guessing.
- Extend the adapter to run the details command only when the app is installed, map exit 0 with empty output and the 'adb: device offline' exit-1 shape to DEVICE_NOT_BOOTED locally in the adapter, leaving adb.ts and the Command Runner unedited.
- Ship the display name only if the probe verdict is supported; otherwise record the gap and leave the field out of the type, parser and result.
- Ship the icon only if the probe verdict is supported, in the form the user confirmed; otherwise record the gap. Do not add a store or an image shrinker in this phase.
- Extend GetAppInfo to return app { id, installed } plus the new fields as additive camelCase keys when installed, keeping app.id and app.installed unchanged.
- Update the fake inspectors in get-app-info.test.ts and the adapter tests with FakeCommandRunner and the Captures, covering test apk, system app, absent app and mid-boot.
- Add App Info, Display Name, Version Name and Version Code, App Icon (only if shipped) and App Inspector entries to GLOSSARY.md.
- Update every other test fake of AppInspector that stops compiling when the port grows (for example the one behind the app_info case in src/interface/mcp/tool-definitions.test.ts), changing only the fake so `npm run check` is green at the end of this phase; the Tool description and result mapping stay for the next phase.

**Files / areas**

- src/domain/app/app-inspector.ts (port gains a details read; new value type)
- src/infrastructure/android/app-details-parser.ts (new, pure)
- src/infrastructure/android/app-details-parser.test.ts (new)
- src/infrastructure/android/android-app-inspector.ts
- src/infrastructure/android/android-app-inspector.test.ts
- src/application/get-app-info.ts
- src/application/get-app-info.test.ts
- GLOSSARY.md
- src/interface/mcp/tool-definitions.test.ts (only the AppInspector fake, so tsc stays green after the port changes)

**How to verify**

- Layer boundaries and lint guards hold for the new slice: `npm run lint` passes, and `grep -rn 'eslint-disable' src/domain/app src/application/get-app-info.ts src/infrastructure/android/app-details-parser.ts src/infrastructure/android/android-app-inspector.ts` prints nothing new.
- Pure parser is correct against every committed capture: `npx vitest run src/infrastructure/android/app-details-parser.test.ts` passes, and the test reads dumpsys-package.*.stdout.txt files from __fixtures__ rather than inline strings.
- Adapter keeps the installed check first and maps device failures locally: `npx vitest run src/infrastructure/android/android-app-inspector.test.ts` passes using FakeCommandRunner with captured stdout/stderr/exitcode files.
- Only fields the probe proved supported appear in the type, parser and result: For each field with verdict 'unsupported' in src/infrastructure/android/__fixtures__/app-info-extended-probe.json, `grep -rniw '<field>' src/domain/app src/infrastructure/android/app-details-parser.ts src/application/get-app-info.ts` finds no declaration of it.
- GetAppInfo stays backward compatible and tested with fakes: `npx vitest run src/application/get-app-info.test.ts` passes using fake inspectors only.

**Done when** — GetAppInfo returning versionName and versionCode (and label or icon only where the verdict is supported) for an installed app, with the parser tested against every Capture, the adapter tested with FakeCommandRunner, the use case tested with fakes, and npm run check green. Every check under How to verify passes its bar.

**Depends on** — Measure adb sources for app version, label and icon

**Guards**

- g1: the value type and port sit in src/domain/app and import only from the domain; GetAppInfo imports ports only; parser and adapter stay in infrastructure; no fs or child_process in domain or application.
- g2: no console calls; errors use the existing typed errors (COMMAND_FAILED, DEVICE_NOT_BOOTED).
- g3: parser tests read committed fixtures and the adapter uses FakeCommandRunner, so npm run check is green with no emulator.

**Rollback** — Revert the listed source and test files and the GLOSSARY.md entries; the committed Captures stay.

<details><summary>Reference: full rubric</summary>

- **Layer boundaries and lint guards hold for the new slice** (`respects-repo-guards`, min 8): The app details value type and port must live in src/domain/app and import only domain code. GetAppInfo may depend on ports only. The parser and adapter stay in src/infrastructure. 10 means no import crosses a layer inward-to-outward, no console call other than console.error appears, and the lint guard passes with no disable comments. 8 is a clean pass of both. minScore is the bar for acceptable.
- **Pure parser is correct against every committed capture** (`parser-matches-committed-captures`, min 7): The parser must turn each committed dumpsys capture into the right versionName and versionCode, return the agreed form for an absent versionName, and throw COMMAND_FAILED on an unrecognised shape. 10 means every capture is a test input with exact expected values taken from the manifest or the probe verdict, multiple versionName lines are handled as the probe decided, and each parse rule cites its capture in a source comment. 8 means all captures pass with exact values. minScore is the bar for acceptable.
- **Adapter keeps the installed check first and maps device failures locally** (`adapter-call-flow-and-failure-mapping`, min 7): The adapter must call 'pm path' first, run the details command only when the app is installed, and map the mid-boot shapes to DEVICE_NOT_BOOTED inside the adapter without editing adb.ts or the Command Runner. 10 means the call sequence is asserted exactly for installed, absent and mid-boot cases and both mid-boot shapes (exit 0 with empty output, and the 'adb: device offline' exit-1 shape) are covered. 8 is installed, absent and one mid-boot shape. minScore is the bar for acceptable.
- **Only fields the probe proved supported appear in the type, parser and result** (`fields-gated-by-probe-verdict`, min 7): Display name and icon must exist in the app details type, parser and use case result only if the probe verdict marks them supported, in the form the user confirmed. versionName and versionCode must ship per their verdict. 10 means the shipped fields match the verdict table exactly, with no placeholder, null-filled or TODO field for an unsupported one, and no store or image shrinker added. 8 means an exact match. minScore is the bar for acceptable.
- **GetAppInfo stays backward compatible and tested with fakes** (`use-case-additive-and-installed-contract-unchanged`, min 7): GetAppInfo must keep app.id and app.installed unchanged, add the new fields as camelCase keys only when the app is installed, and leave the missing-app result exactly as it was. 10 means every installed, absent and error case has a fake-based test with exact result shapes. 8 covers installed and absent. minScore is the bar for acceptable.

Healer hint: The most likely failure is a parser regex that matches the wrong package section or a fixture hand-trimmed to pass, so rerun the parser test against the untouched dumpsys-package capture files and anchor on the target package block.

</details>

### Phase 3 — Update app_info Tool description, docs and smoke

Technical ID: update-app-info-tool-with-smoke · App Info · interface · small

**Goal** — Expose the extended result through the existing app_info Tool, update its description and docs/emulator_mcp.md to state exactly which fields ship and which are recorded gaps, and record a real-emulator smoke. Result: docs/smoke/horizon-24-app-info-smoke.md recording the extended app_info results for the test apk, a system app and an absent app from a booted emulator, with the Tool description and docs/emulator_mcp.md matching the shipped fields and npm run check green.

**Why** — The Tool wrapper and its description are what an agent actually sees, so they must match the fields that shipped. A smoke run on a real device proves the wiring that unit tests with fakes cannot, and the memory files must record the shipped result and the gaps for the next horizon.

**Changes**

- Update APP_INFO_DESCRIPTION in app-tools.ts to list the shipped fields and say label or icon is not returned where the probe verdict was unsupported; keep the 'installed: false' and 'DEVICE_NOT_BOOTED' substrings tool-definitions.test.ts asserts.
- Map the new use case result fields through the Tool as additive camelCase keys, keep input { device, appId } and keep the Tool count at 21.
- Add a Tool test covering an installed app with the new fields, an app with no versionName, and the unchanged installed:false result for a missing app.
- Update the app_info section of docs/emulator_mcp.md to match the shipped result shape and record each unsupported field as a gap with its reason.
- Write docs/smoke/horizon-24-app-info-smoke.md in the horizon 22 shape (header, Method, predictions written before the run, Results, Verdicts, Limits) for the test apk, a system app and an absent app on a real emulator, with expected values from the manifest and probe Captures, not from the output under test.
- Append the state.md, decisions.md and discoveries.md entries for this horizon, including the icon pipeline deferral and any label or icon gap, as a step of this phase.

**Files / areas**

- src/interface/mcp/app-tools.ts
- src/interface/mcp/tool-definitions.test.ts
- src/interface/main.ts (only if constructor wiring changes; uncommitted horizon 23 edits there must not be clobbered)
- docs/emulator_mcp.md
- docs/smoke/horizon-24-app-info-smoke.md (new)
- docs/roadmaps/emulator-mcp/state.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**

- Interface layer stays thin and inward-only, without clobbering horizon 23 edits: `npm run lint` passes with no new eslint-disable comments in src/interface.
- Tool output and description match exactly what shipped: `npx vitest run src/interface/mcp/tool-definitions.test.ts` passes and still asserts the 'installed: false' and 'DEVICE_NOT_BOOTED' substrings of APP_INFO_DESCRIPTION.
- docs/emulator_mcp.md matches the shipped result and states gaps: The app_info section of docs/emulator_mcp.md contains a JSON example whose keys equal the keys asserted in the Tool test.
- Smoke run on a real emulator is recorded with independent expected values: The file docs/smoke/horizon-24-app-info-smoke.md exists and has sections for Method, Predictions, Results, Verdicts and Limits.

**Done when** — docs/smoke/horizon-24-app-info-smoke.md recording the extended app_info results for the test apk, a system app and an absent app from a booted emulator, with the Tool description and docs/emulator_mcp.md matching the shipped fields and npm run check green. Every check under How to verify passes its bar.

**Depends on** — Add version and verdict-gated fields to GetAppInfo

**Guards**

- g1: the interface layer imports inward only; the Tool wrapper contains no parsing.
- g2: no console calls in app-tools.ts or main.ts.
- g3: the Tool test uses fakes, so npm run check is green with no emulator.

**Rollback** — Revert the app-tools.ts, test and docs edits; the previous result { app: { id, installed } } is still produced by the unchanged use case fields.

<details><summary>Reference: full rubric</summary>

- **Interface layer stays thin and inward-only, without clobbering horizon 23 edits** (`respects-repo-guards`, min 8): The Tool wrapper must only map the use case result to Tool output, with no parsing, adb text handling or type decisions, and must import inward only. main.ts must change only if constructor wiring changes, and horizon 23's uncommitted edits there must be intact. 10 means app-tools.ts has no parsing logic, and the main.ts diff against its pre-phase state contains only the wiring needed. 8 is clean boundaries with a minimal main.ts diff. minScore is the bar for acceptable.
- **Tool output and description match exactly what shipped** (`tool-contract-and-description-match-shipped-fields`, min 7): The app_info Tool must return additive camelCase keys for exactly the fields the previous phase shipped, keep input { device, appId }, keep the Tool count at 21, and have a description that lists the shipped fields and says label or icon is not returned where unsupported. 10 means the Tool test pins the exact output keys for installed, no-versionName and missing-app cases and the description is asserted to contain the required substrings. 8 is the shipped fields tested for installed and missing. minScore is the bar for acceptable.
- **docs/emulator_mcp.md matches the shipped result and states gaps** (`docs-describe-shipped-shape-and-gaps`, min 7): The app_info section of docs/emulator_mcp.md must show the real result shape, field types and the omitted-or-null rule for versionName, and must list each unsupported field as a gap with its reason from the probe. 10 means a reader can write a correct consumer from the doc alone and every example value comes from the real smoke run. 8 means the shape and gaps are correct. minScore is the bar for acceptable.
- **Smoke run on a real emulator is recorded with independent expected values** (`real-emulator-smoke-with-independent-expectations`, min 7): docs/smoke/horizon-24-app-info-smoke.md must record a real run of the built app_info Tool against the test apk, a system app and an absent app, with predictions written before the run and expected values taken from the manifest and the probe captures, not from the output under test. 10 means all three apps, with raw Tool output pasted, predictions timestamped before results, and each verdict a match or mismatch against an independent source. 8 is all three apps with raw output and independent expectations. minScore is the bar for acceptable.

Healer hint: The most likely failure is a Tool description or doc that names a field the Tool does not return (or omits a gap), so diff the keys in the tool-definitions test against the app_info section of docs/emulator_mcp.md and the smoke doc's raw JSON, then fix whichever disagrees.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| guard g1: layer boundaries | Lint blocks domain->outer layers and fs/child_process in domain/application. App slice: domain/app/app-inspector.ts (port) -> application/get-app-info.ts -> infrastructure/android/android-app-inspector.ts -> interface/mcp/app-tools.ts. | eslint.config.js | New value types live in domain/app and return through the AppInspector port; parsers stay in infrastructure/android; no fs/sharp in the use case. |
| guard g2/g3: strict lint and gate | typescript-eslint recommendedTypeChecked and no-console apply to all .ts; npm run check is the manual gate with no CI/git hooks. |  | Tests run from committed __fixtures__ with FakeCommandRunner; live adb only in probe and smoke. |
| existing app_info slice | AppInspector has one method isInstalled(device, app): Promise<boolean>. GetAppInfo returns { app: { id, installed } }. AndroidAppInspector runs `pm path <id>`; parsePmPath maps exit 0 + 'package:' line to installed, exit 1 with empty output to not-installed, else error -> adb.commandFailed. | src/infrastructure/android/android-app-inspector.ts | Port must grow (read-details method or changed return); fakes in get-app-info.test.ts and the tool test change. Keep pm path first; extra adb calls only when installed. |
| Tool wiring and count | app_info is first in appTools in src/interface/mcp/app-tools.ts with { device, appId } and APP_INFO_DESCRIPTION; tool-definitions.test.ts asserts description substrings 'installed: false' and 'DEVICE_NOT_BOOTED'. main.ts:117 wires new GetAppInfo([catalog], inspector). 21 Tools exist. | src/interface/main.ts | Single extended Tool keeps count 21; a new app_icon Tool would make 22. main.ts has uncommitted horizon-23 edits; do not clobber. |
| adb class and mid-boot mapping | Adb.shell maps 'device not found' and exit 20 + strict 'cmd: Can't find service' to DEVICE_NOT_BOOTED; other output raw. execOut returns bytes and maps 255 offline to DEVICE_NOT_BOOTED. dumpsys window precedent: exit 1 'device offline', and exit 0 empty stdout with Can't find service stderr. | src/infrastructure/android/adb.ts | dumpsys package mid-boot is unrecorded; probe must capture it; adapter maps exit 0 empty stdout to DEVICE_NOT_BOOTED. adb.ts not edited. |
| horizon 22 precedent | AndroidForegroundAppReader runs dumpsys, throws DEVICE_NOT_BOOTED for offline/closed/no-service, commandFailed on non-zero exit, else parses. Test uses capture(kase) reading <tool>.<case>.{exitcode,stdout,stderr}.txt, FakeCommandRunner.respondWith, fixed TIMEOUT_MS, runner.calls assertions, it.each over mid-boot cases. | src/infrastructure/android/android-foreground-app-reader.test.ts | Copy this shape for the new reader and parser tests. |
| probe and fixture conventions | __fixtures__ has per-case triples, <tool>.timing.txt (TSV), probe summary JSON, screencap.*.summary.json for binary. Smoke docs: docs/smoke/horizon-NN-<name>-smoke.md with header, Method, Predictions written before run, Results, Verdicts; horizons 18 and 22 have a separate probe doc. | src/infrastructure/android/__fixtures__ | Probe output: dumpsys-package.*, app-info-extended-probe.json + .timing.txt, docs/smoke/horizon-24-app-info-probe.md; binary icon recorded as summary JSON. |
| fact: version from device | On the live API 36 emulator, dumpsys package com.android.settings prints versionCode=36 and versionName=16 (first version line near 2654 of thousands). Test apk gives versionCode=0 and versionName=null. No label/icon lines found in dumpsys package. | tools/test-apk/AndroidManifest.xml | Version is parseable by pinned prefixes; versionName=null must map to omitted/null. Label and icon likely gaps unless another adb source proves out. |
| test apk facts | Manifest has android:label="Test App", no versionName/versionCode, no icon. Variants: default com.example.testapp, .nolauncher, .permission, .textfield, .taptarget, .urlview, .delayedchange; all built locally in git-ignored build/. | tools/test-apk/build.sh | Known label is 'Test App' from the manifest. A known version needs a manifest/build.sh edit or accepting 0/null. |
| screenshot delivery precedent (icon) | TakeScreenshot saves PNG via ScreenshotStore into the Artifacts Directory and returns Inline Image; sharp only in infrastructure/image behind ScreenshotShrinker. GLOSSARY lacks App Info, Display Name, Version Name, App Icon, App Inspector. | src/application/take-screenshot.ts | Icon can reuse the store/inline image only if adb yields a PNG; otherwise unsupported. Add glossary terms. |
| docs and decision memory | docs/emulator_mcp.md app_info section at line 429. decisions.md pins result { app: { id, installed } }, missing app ok:true installed:false, Boot Completion required. discoveries line ~102 notes dumpsys-package-permission.* captures exist (stdout only). | docs/roadmaps/emulator-mcp/decisions.md | Update the docs section with the slice; per-field verdicts go to decisions.md before src edits. |
| environment now | emulator-5554 is booted (API 36) with com.example.testapp and com.android.settings. `cmd package resolve-activity --brief` works (gives component, not label). aapt/aapt2 are not on PATH. |  | Probe can run now; host aapt is out of scope. |
| working tree | Horizon 23 code is uncommitted over 9 files; baseline refs exist up to horizon-20. | docs/roadmaps/emulator-mcp/state.md | Take a baseline ref before the first edit; keep this slice's edits disjoint. |

## Repo guards this plan works under

| Enforces | Fires | Defined in |
|---|---|---|
| src/domain must not import application, infrastructure or interface and no child_process/fs; src/application must not import infrastructure or interface or child_process/fs; src/infrastructure must not import interface | on lint (npm run lint) | eslint.config.js |
| no-console except console.error; typescript-eslint recommendedTypeChecked rules apply to all .ts | on lint | eslint.config.js |
| npm run check (tsc --noEmit, eslint, vitest run) must pass; no CI or git hooks exist | manual gate | package.json scripts.check |

## Out of Scope

- iOS app_info extension - iOS is out until Android works end to end.
- Store-listing data - decided against.
- Host-side aapt/apk parsing - new toolchain dependency.
- Any model/OCR to read label or icon - server stays deterministic.
- Package listing/search Tool - one Tool per horizon.
- Play Store installs and Google sign-in - outside the MCP.
- device_demo_mode, Boot port refactoring, dataset skill - separate horizons.
- Changing missing-app semantics or adding APP_NOT_INSTALLED to app_info.
- Edits to adb.ts or the Command Runner.
- Icon post-processing beyond probe need (densities, dark variants).
- Other app metadata (permissions, SDK, signing, size).
- Icon delivery pipeline (artifact store, shrinker, adaptive-icon handling) — only needed if the probe finds an adb-only icon route; planned by the next horizon with the probe evidence

## Success Criteria

- (1) A committed real-emulator probe (Captures under __fixtures__ + JSON summary + timing) records for at least two apps what each adb source prints for version, label and icon, plus absent-app/mid-boot shapes, with a per-field supported/unsupported verdict recorded in decisions.md BEFORE any src edit. (2) A field ships only if adb-only deterministic access is proven; others are omitted/null with documented reason. (3) Existing behaviour preserved: input { device, appId }; missing app is ok:true installed:false; app.id/app.installed unchanged; new fields additive camelCase. (4) An icon is shipped only if the probe proves an adb-only route AND it can be delivered without a new store or image shrinker; otherwise it is recorded as a gap or a deferred follow-up with the probe evidence; unobtainable icon recorded as unsupported. (5) Pure parsers tested on committed captures; adapter tested with Fake Command Runner; use case and Tool tested; Tool description and docs/emulator_mcp.md updated; layer boundaries hold; npm run check passes without an emulator. (6) docs/smoke/horizon-24-app-info-smoke.md records the test apk, a system app and an absent app on a real emulator. (7) Memory updated.
- Measure adb sources for app version, label and icon: app-info-extended-probe.json committed with predictions written before the run, observed output per source, and the per-field supported/unsupported verdict also recorded in decisions.md, backed by the dumpsys-package Captures.
- Add version and verdict-gated fields to GetAppInfo: GetAppInfo returning versionName and versionCode (and label or icon only where the verdict is supported) for an installed app, with the parser tested against every Capture, the adapter tested with FakeCommandRunner, the use case tested with fakes, and npm run check green.
- Update app_info Tool description, docs and smoke: docs/smoke/horizon-24-app-info-smoke.md recording the extended app_info results for the test apk, a system app and an absent app from a booted emulator, with the Tool description and docs/emulator_mcp.md matching the shipped fields and npm run check green.

## Quality Gate

Path: lite. One critic pass: 0 blockers, 1 major (phase 1 left the AppInspector fake in the Tool test uncovered, so tsc would fail before the green gate) — healed by adding that fake to phase 1. Minor, accepted: phase 2 bundles Tool wiring, docs, smoke and memory appends; success criterion 4 and a smoke rubric wording slip were fixed in place. Final verdict: passed after heal (not re-scored).

## Cost

Agent calls: 6 (analysis, discovery, decomposition, rubrics, critic, plus one to file the rubrics) against a lite budget of 5–7.

## Full analysis

Domain shape: business — The objective is about the App entity in the mobile-test-automation domain, extending an existing bounded context, and the project fixed the shape as business.

Assumptions:

- Extension happens inside existing seams: AppInspector port, AndroidAppInspector, GetAppInfo use case, app_info Tool in src/interface/mcp/app-tools.ts.
- Single Tool (extended app_info); no new app_icon Tool unless the probe forces a split the user chooses at the preview.
- Version name/code likely from dumpsys package; label and icon are the uncertain fields, probed adb-only; host apk parse and models are excluded, so label/icon may end as recorded gaps.
- adb.ts and the Command Runner are not edited; a need to change them is stop-and-replan.
- Android only; iOS out.
- Test apk provides known label/version for assertions; a system app is used for the second sample.
- Which fields ship and the icon delivery form are confirmed by the user after the probe, per the horizon 16/18/20 precedent.
- Result shape additive: app { id, installed, versionName?, versionCode?, label?, icon? }; omitted vs null fixed from the probe.
- Adb 30 s default timeout kept.

Risks:

- Label and icon may be unobtainable via adb alone; 'version only' is a legitimate success.
- Host-side apk parse is rejected even if the only route.
- Existing app_info semantics (missing app = ok:true installed:false) are binding.
- dumpsys package output is large, version-dependent and has several versionName lines; parser must be pinned to captures and fail with COMMAND_FAILED on unrecognised shape.
- dumpsys mid-boot may exit 0 with empty output; must map to DEVICE_NOT_BOOTED.
- Icon delivery (non-PNG adaptive/vector icons, size limits) may widen the slice or force deferral.
- Uncommitted horizon 23 changes in main.ts and memory files must not be clobbered; baseline ref needed.
- Smoke expectations must come from a known source, not the output under test.
