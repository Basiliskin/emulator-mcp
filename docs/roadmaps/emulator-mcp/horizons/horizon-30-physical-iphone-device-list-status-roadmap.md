# Horizon 30 — Physical iPhone in device_list and device_status

## 🎯 What are we trying to achieve?
The first iPhone Tools. With the spare iPhone plugged in by USB, `device_list` shows it (its UDID as `id`, its owner's name as `name`, `type: physical`) and `device_status` reports it as `booted`, meaning connected. The phone is found with Xcode's `devicectl` command, so no Appium is needed yet.

## 🧠 Why does this change need to happen?
The Mobbin-style dataset needs App Store apps, which only run on a real iPhone. The setup proof showed Appium can drive the phone, but nothing in the server knows a phone exists. Listing it is the smallest step that is provable on the real device and gives every later iPhone Tool a Device to act on.

## At a glance
- Phases: 3
- Complexity: Low–Medium (one model change, one small parser and catalog, wiring and docs)
- Main risk: devicectl's name field is deprecated by Apple and may vanish in a later Xcode; the parser falls back to the marketing name
- Testing focus: a real devicectl capture as the fixture, only connected iPhones listed, failures classified, other Tools unchanged, a hand-run smoke on the real phone

## Order of work
```
Phase 1 — Add Physical Device to the Device model
        ↓  (the catalog needs a place to put a phone)
Phase 2 — List connected iPhones with devicectl
        ↓  (the Tools need a catalog that finds the phone)
Phase 3 — Show the iPhone in device_list and device_status
```

```mermaid
graph TD
  A["Add Physical Device to the Device model (model-physical-device)"] --> B["List connected iPhones with devicectl (list-connected-iphones)"]
  B --> C["Show the iPhone in device_list and device_status (wire-iphone-into-device-tools)"]
```

## Implementation plan

### Phase 1 — Add Physical Device to the Device model
Technical ID: model-physical-device · Device · domain · small

**Goal** — Teach the Device model that a Device can be a Physical Device (a real iPhone) with a display name that may contain spaces, and make the device DTO report it. Expected: The Device model can represent a booted ios/physical device with a free-text display name, and toDeviceDto reports it with that name and type 'physical'.

**Why** — Today a Device is only an emulator or simulator, and a Device's name must be a safe identifier with no spaces. A real iPhone has a name its owner chose (for example 'Sergey Phone') and is identified by its UDID, a hardware id. The model has to be able to say this before any code can list a phone, and it must do so without loosening the safe-id check that protects every command built from a device id.

**Changes**
- In device.ts widen the `type` of DeviceKind to `'emulator' | 'simulator' | 'physical'` and add an optional `displayName?: string` to RunningDevice with a comment: the free-text name the phone's owner gave it, shown to the agent and never used to build a command. Add `isPhysical(device)` next to `isRemote`. Do not change DeviceId or its regex, and do not touch `bootedAt` or `shutDown` (only emulators reach them).
- In device-dto.ts make `name` resolve as `displayName ?? name ?? address` for a running device (keep `nameOrAddress` for the other callers unchanged, or add the display name there only if no caller treats its result as a DeviceId). `type` already flows through, so a Physical Device reports `type: 'physical'`, `platform: 'ios'`.
- Add tests: a running ios/physical device with displayName 'Sergey Phone' and a UDID address produces `{id: <udid>, platform: 'ios', name: 'Sergey Phone', state: 'booted', type: 'physical'}`; without displayName the name falls back to the UDID; Android emulator DTOs and the `remote` flag are unchanged; `isPhysical` is true only for type 'physical'.

**Files / areas**
- `src/domain/device/device.ts`
- `src/domain/device/device.test.ts`
- `src/application/device-dto.ts`
- `src/application/device-dto.test.ts`

**How to verify**
- A phone is representable: `npx vitest run src/domain/device src/application/device-dto.test.ts` passes and has a test with displayName 'Sergey Phone' asserting name 'Sergey Phone' and id equal to the UDID.
- The safe-id check is not weakened: `git diff` shows no change to src/domain/device/device-id.ts or its test.
- Emulator and Remote Device output is unchanged: `npm run typecheck && npm test` passes with no edited expectation for existing emulator or remote cases.

**Done when** — The Device model can represent a booted ios/physical device with a free-text display name, and toDeviceDto reports it with that name and type 'physical', and every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g1: device.ts is domain and imports nothing from application, infrastructure or interface; device-dto.ts is application and imports only domain
- g3: DeviceId's safe-id regex is not loosened; displayName is never passed to a command

**Rollback** — Revert the four files with git checkout; nothing else depends on them until phase 2.

### Phase 2 — List connected iPhones with devicectl
Technical ID: list-connected-iphones · Device · infrastructure · medium

**Goal** — Add a device catalog that finds the iPhone connected over USB by running Xcode's `xcrun devicectl list devices` and turns each connected phone into a Physical Device. Expected: IosPhysicalDeviceCatalog returns the connected iPhone as a booted ios/physical Device with its UDID as address and its owner's name as displayName, and an empty list when no phone is connected or xcrun is missing.

**Why** — Appium cannot list phones, and the setup proof found the phone's UDID with Xcode's devicectl tool. The Mac already has it. Running it with a fixed argument list and reading its JSON gives the phone's UDID, the name its owner gave it, and whether it is connected, with no Appium session needed. That is all device_list and device_status need.

**Changes**
- Capture the fixtures first: run `xcrun devicectl list devices --quiet --json-output -` (confirm that `-` writes the JSON to stdout with --quiet; if it does not, have the catalog run with `--json-output <file under the artifacts temp area>` through the existing file helpers instead and say so in notes). Save one capture with the phone connected, trimmed to the keys the parser reads plus the entries the parser must skip (a simulated device with reality 'simulated'), and one with an empty `devices` list. Remove serial number, ECID and tunnel address from the saved files.
- Create devicectl-parser.ts exporting `parseDevicectlDevices(json: string): ConnectedPhone[]` (UDID, name, marketing name). Keep only entries where `hardwareProperties.reality === 'physical'` (or `properties.hardware.reality`), `properties.hardware.deviceType === 'iPhone'` and `properties.connection.state === 'connected'`. Real shape observed 2026-10-08 with Xcode 27: UDID at `hardwareProperties.udid` / `properties.hardware.udid`; the owner's name at `deviceProperties.name` (listed by Apple as deprecated, so fall back to `properties.hardware.marketingName` when absent); the `properties` dictionary has no name field. Throw DomainError COMMAND_FAILED with a hint on JSON that does not parse or lacks `result.devices`; never include the raw output in the message.
- Create ios-physical-device-catalog.ts implementing `DeviceCatalog`: run `xcrun devicectl list devices --quiet --json-output -` through the CommandRunner (argument array, timeout 15 s), parse, and return running Devices `{platform:'ios', type:'physical', name: undefined, address: DeviceId.parse(udid), displayName, state:'booted'}`. A missing `xcrun` (CommandNotFoundError) returns an empty list so device_list still works on a machine without Xcode; a timeout or non-zero exit is mapped to COMMAND_TIMEOUT / COMMAND_FAILED the way the Android catalog maps them. A UDID that fails DeviceId.parse is skipped.
- Tests with FakeCommandRunner and the two fixtures: one connected phone, none, a simulated device and a disconnected paired phone being skipped, xcrun missing, malformed JSON, non-zero exit, and the argument list asserted exactly.

**Files / areas**
- `src/infrastructure/ios/devicectl-parser.ts`
- `src/infrastructure/ios/devicectl-parser.test.ts`
- `src/infrastructure/ios/ios-physical-device-catalog.ts`
- `src/infrastructure/ios/ios-physical-device-catalog.test.ts`
- `src/infrastructure/ios/__fixtures__/devicectl-list-devices.connected.json`
- `src/infrastructure/ios/__fixtures__/devicectl-list-devices.none.json`

**How to verify**
- Only connected iPhones are listed: `npx vitest run src/infrastructure/ios` passes, with a fixture-backed test where the capture contains a physical iPhone and a simulated device and only the iPhone is returned.
- Failures are classified, not leaked: Tests cover xcrun missing (empty list), timeout (COMMAND_TIMEOUT), non-zero exit (COMMAND_FAILED) and malformed JSON (COMMAND_FAILED).
- The command is safe and verified on the real phone: The test asserts the argument list `['devicectl','list','devices','--quiet','--json-output','-']` (or the file variant, stated in notes) and the 15 s timeout.

**Done when** — IosPhysicalDeviceCatalog returns the connected iPhone as a booted ios/physical Device with its UDID as address and its owner's name as displayName, and an empty list when no phone is connected or xcrun is missing, and every check under *How to verify* passes its bar.

**Depends on** — Add Physical Device to the Device model

**Guards**
- g1: new code lives in src/infrastructure/ios and imports domain only; no interface import
- g2/g3: fixtures are trimmed captures with serial number, ECID and tunnel address removed; the phone's UDID and name already appear in committed docs
- g4: the command is built as an argument array with no shell and has a timeout

**Rollback** — Delete src/infrastructure/ios; nothing registers the catalog until phase 3.

### Phase 3 — Show the iPhone in device_list and device_status
Technical ID: wire-iphone-into-device-tools · Device · interface · medium

**Goal** — Register the iPhone catalog for device_list and device_status only, update their descriptions and the server instructions, and prove it with a hand-run smoke on the real phone. Expected: device_list and device_status report the connected iPhone as a booted Physical Device, the other Tools are unchanged, descriptions say what booted means for a phone, and a smoke document records a real-phone run or says it was not run.

**Why** — With the model and the catalog in place, the two Tools still only see Android emulators. They have to ask both catalogs. The other Tools deliberately keep asking only the Android catalog for now, so they say DEVICE_NOT_FOUND for the phone until the next horizon gives them a specific refusal; the descriptions must say so, so an agent is not misled. A hand-run smoke on the real phone is the only proof that devicectl output matches the fixture.

**Changes**
- In main.ts construct `new IosPhysicalDeviceCatalog(runner, { commandTimeoutMs: 15_000 })` and pass `[catalog, iosCatalog]` to `ListDevices` and `GetDeviceStatus` only; every other use case keeps `[catalog]`. Do not add an Appium URL setting yet; no code in this horizon talks to Appium.
- In device-tools.ts change DEVICE_LIST_DESCRIPTION to say it lists Android emulators and the iPhone connected by USB (a Physical Device: `id` is its UDID, `name` is the name its owner gave it, `type` is 'physical', it is never booted or shut down by this server) and DEVICE_STATUS_DESCRIPTION to say `booted` for a Physical Device means connected over USB, not unlocked. State in the list description that other Tools do not accept a Physical Device yet. Update the matching phrase assertions in tool-definitions.test.ts. In server-instructions.ts replace 'drives an Android emulator through adb' with a sentence that includes listing a connected iPhone, and keep 'UI Tools support Android only.'
- Add use-case tests with two fake catalogs: device_list merges an emulator and a phone in catalog order; device_status finds the phone by UDID and does not find it by its display name (the display name is not a lookup key); a phone found by UDID is reported `booted`.
- Create docs/smoke/horizon-30-physical-iphone-device-list-status-smoke.md in the layout of horizon-29-ui-type-secret-totp-smoke.md (Predictions, then Results): with the iPhone attached by USB, run device_list and device_status through the built server (for example with the MCP inspector or a one-line stdio client), then unplug and repeat. Predictions: phone listed with its UDID and 'Sergey Phone', `type: 'physical'`, `state: 'booted'`; unplugged: absent and device_status says DEVICE_NOT_FOUND. Run it on the real phone as part of this phase and fill Results honestly; if the phone is not attached, leave Results as 'not run' and say so. Replace the last line of docs/physical-iphone-setup.md that names this horizon as next with a link to the smoke document.

**Files / areas**
- `src/interface/main.ts`
- `src/interface/mcp/device-tools.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `src/interface/mcp/server-instructions.ts`
- `src/application/list-devices.test.ts`
- `src/application/get-device-status.test.ts`
- `docs/smoke/horizon-30-physical-iphone-device-list-status-smoke.md`
- `docs/physical-iphone-setup.md`

**How to verify**
- Both Tools see the phone and nothing else changed: `grep -n 'iosCatalog\|IosPhysicalDeviceCatalog' src/interface/main.ts` shows it passed only to ListDevices and GetDeviceStatus.
- Descriptions say what is true: `grep -n 'Physical Device\|UDID' src/interface/mcp/device-tools.ts` finds both Tool descriptions, and tool-definitions.test.ts asserts those phrases.
- The smoke run is real or says it was not run: The document lists at least four predictions (listed, UDID and name, `booted`, absent after unplug) each with a Result line.

**Done when** — device_list and device_status report the connected iPhone as a booted Physical Device, the other Tools are unchanged, descriptions say what booted means for a phone, and a smoke document records a real-phone run or says it was not run, and every check under *How to verify* passes its bar.

**Depends on** — List connected iPhones with devicectl

**Guards**
- g1: main.ts is the composition root and may import infrastructure; use cases stay free of infrastructure imports
- g2/g3: the smoke document contains the UDID and name already in committed docs and no passcode, Apple ID or token

**Rollback** — Revert main.ts to pass [catalog] to the two use cases; the Tool descriptions revert with git checkout.

## Discovery Findings

| Area | Finding | Path | Implication |
|---|---|---|---|
| Catalog wiring | Every use case receives `[catalog]` (one AndroidDeviceCatalog); ListDevices merges all catalogs, lookUpDevice scans them in order and matches name or, when running, address. | src/interface/main.ts; src/application/device-lookup.ts | Passing a second catalog to ListDevices and GetDeviceStatus only gives exactly the scoped behaviour with no change to other use cases. |
| Device model | DeviceKind.type is 'emulator'|'simulator'; RunningDevice.name is DeviceId|undefined and DeviceId rejects spaces; DTO name is `name ?? address`. | src/domain/device/device.ts; src/domain/device/device-id.ts; src/application/device-dto.ts | A phone name with spaces cannot be a DeviceId, so a separate displayName field is added. |
| Precedent | Remote Device (horizon 27) added a catalog branch, a flag on RunningDevice, DTO field, and a smoke doc in the Predictions/Results layout. | src/infrastructure/android/android-device-catalog.ts; docs/smoke/horizon-29-ui-type-secret-totp-smoke.md | Phases 1-3 follow the same shape. |
| devicectl capture | On 2026-10-08 `xcrun devicectl list devices --json-output <file>` returned the iPhone 13 Pro with `hardwareProperties.reality`='physical', `properties.connection.state`='connected', UDID 00008110-000C65C82132801E, the owner's name only in deprecated `deviceProperties.name`, and also a 'simulated' device. Deprecated fields are flagged in the output itself. | live capture, not a repo file | Parser must filter by reality and state and fall back for the name. |
| Tooling | CommandRunner takes an argument array and a mandatory timeout; FakeCommandRunner records calls; no HTTP client exists and no Appium code exists. | src/infrastructure/command/command-runner.ts | The catalog uses the existing runner; Appium client is a later horizon. |
| Error taxonomy | No ErrorCode for unsupported-on-physical exists; DEVICE_NOT_MANAGED is the nearest. | src/domain/shared/errors.ts | Refusals are the next horizon's decision, not this one's. |
| Descriptions | device_list description says Android emulators only; server instructions say 'drives an Android emulator through adb'. | src/interface/mcp/device-tools.ts; src/interface/mcp/server-instructions.ts | Both must change in phase 3 with their test assertions. |

## Repo guards this plan works under

| Enforces | When | Defined in |
|---|---|---|
| Domain may not import application, infrastructure, interface, child_process or fs; application may not import infrastructure, interface, child_process or fs; infrastructure may not import interface | npm run lint (part of npm run check) | eslint.config.js |
| .mcp.json, /dataset/, dist and node_modules are git-ignored; nothing secret may be placed in tracked files | on git add | .gitignore |
| Agent-supplied values are validated by value objects before reaching a command; the device-id check is not loosened | planning and review | docs/roadmaps/emulator-mcp/decisions.md |
| External commands are spawned as argument arrays with no shell and have a timeout | planning and review | docs/roadmaps/emulator-mcp/vision.md |

## Out of Scope

- Any Appium client, Appium URL environment variable or session handling — left for later iPhone horizons (refusals, screenshot, UI, text, apps)
- Lock-state detection
- Clean refusals for boot, shutdown, connect, install, clear data, permissions and Keys
- Screenshot, UI tree, tap, swipe, type, press key, wait, app and open-URL Tools on the iPhone
- More than one phone at a time, wireless pairing, iPad or other Apple devices
- The iOS simulator
- Changes to the Dataset skill

## Success Criteria

- Done when: (1) the Device model represents a running ios/physical Device with a free-text display name and DeviceId's safe-id check is unchanged; (2) IosPhysicalDeviceCatalog lists exactly the connected physical iPhones from `xcrun devicectl list devices`, tested against a real capture, and returns an empty list when xcrun is missing; (3) device_list and device_status use it and every other Tool still uses the Android catalog only; (4) the Tool descriptions and server instructions say that `booted` means connected, not unlocked, and that other Tools do not accept a Physical Device yet; (5) a smoke document records a real-phone run or states it was not run; (6) npm run check passes and no recorded decision is reopened.
- Add Physical Device to the Device model: The Device model can represent a booted ios/physical device with a free-text display name, and toDeviceDto reports it with that name and type 'physical'
- List connected iPhones with devicectl: IosPhysicalDeviceCatalog returns the connected iPhone as a booted ios/physical Device with its UDID as address and its owner's name as displayName, and an empty list when no phone is connected or xcrun is missing
- Show the iPhone in device_list and device_status: device_list and device_status report the connected iPhone as a booted Physical Device, the other Tools are unchanged, descriptions say what booted means for a phone, and a smoke document records a real-phone run or says it was not run

## Alignment Preview

Two questions were put to the user before planning: lock state (answer: connected means Booted) and the phone source (answer: devicectl). No preview round was needed.

## Quality Gate

Lite path. The critic/healer gate was not run; stages were done inline, as in horizons 26 and 29. Mechanical checks (dependencies, layer direction, plain names, oversize, stylesheet, guards) were run by the planner. Accepted debt: rubrics have not been scored by a critic — run `review` on this roadmap if that matters.

## Cost

1 Agent call (Discovery, Explore). Budget for the lite path was 5–7; the rest was done inline.

## Full analysis

Domain shape: business — Devices, their Name, Address and Running/Booted states are glossary terms with rules; this extends the existing Device context.

**Assumptions**
- devicectl is the phone source (agreed with the user 2026-10-08); no Appium session or URL setting is needed for these two Tools.
- Connected means Booted: lock state needs an Appium session, so it arrives with the screenshot horizon (agreed 2026-10-08).
- One phone at a time, USB only; a paired phone that is not connected is not listed.
- The phone's UDID is the Address and the id; the owner's name is shown but is never a lookup key.
- The other Tools keep failing with DEVICE_NOT_FOUND for the phone until the refusals horizon; this is deliberate and stated in the descriptions.

**Risks**
- devicectl's name field `deviceProperties.name` is marked deprecated by Apple and may disappear in a later Xcode; the parser falls back to the marketing name and the fixture was captured on Xcode 27 only.
- A hung devicectl would delay device_list for Android too, up to the 15 s timeout, because the catalogs are queried in turn.
- The `--json-output -` form was not tried on this Mac before planning; phase 2 verifies it first and falls back to a temp file.
