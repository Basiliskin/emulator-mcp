# Horizon 31 — Clean refusals for the Physical iPhone

## 🎯 What are we trying to achieve?
When an agent asks to boot, shut down, install an app on, erase data on, grant a permission on, or press an unsupported Key on the plugged-in iPhone, the server says exactly why it will not, and what to do instead. Today it says 'device not found' or would run Android commands against the phone.

## 🧠 Why does this change need to happen?
The iPhone is now listed (horizon 30) but every other Tool still treats it as unknown. Before any Tool is made to really work on the phone, the ones that must never work need a clear refusal, so an agent stops trying and a real phone with real accounts is never touched by a wrong command.

## At a glance
- Phases: 3
- Complexity: Low–Medium (one new error, six small checks, wiring and docs)
- Main risk: the iPhone Key set (home, volume_up, volume_down) is assumed from Appium's documentation and not verified here
- Testing focus: port calls equal [] for a Physical Device, existing emulator and Remote Device tests unchanged, a hand run on the real phone

## Order of work
```
Phase 1 — Refuse boot and shutdown on a Physical Device
        ↓  (the next phase reuses the new error and refusal helper)
Phase 2 — Refuse install, clear data, permissions and unsupported Keys on a Physical Device
        ↓  (the server wiring and descriptions need all six refusals to exist)
Phase 3 — Wire the refusals into the server, describe them, and smoke-test on the phone
```

```mermaid
graph TD
  A["Refuse boot and shutdown on a Physical Device (refuse-boot-shutdown-physical)"]
  B["Refuse install, clear data, permissions and unsupported Keys on a Physical Device (refuse-install-clear-permission-key)"]
  C["Wire the refusals into the server, describe them, and smoke-test on the phone (wire-refusals-and-docs)"]
  A --> B
  A --> C
  B --> C
```

## Implementation plan

### Phase 1 — Refuse boot and shutdown on a Physical Device
Technical ID: refuse-boot-shutdown-physical · Device · application · small

**Goal** — Add a dedicated error for 'this Tool does not work on a Physical Device' and make device_boot and device_shutdown refuse a Physical Device with it before any port call. Expected: device_boot and device_shutdown refuse a Physical Device with UNSUPPORTED_ON_PHYSICAL_DEVICE and a tool-specific hint before any port call.

**Why** — The server never powers a real phone on or off, and today it would say 'device not found' or, worse, hand the phone's UDID to the Android emulator starter. An agent needs a message that says what is wrong and what to do instead. This phase creates the error and a small shared refusal helper that the next phase reuses.

**Changes**
- In errors.ts add `'UNSUPPORTED_ON_PHYSICAL_DEVICE'` to the ErrorCode union (one new code for all refusals in this horizon; DEVICE_NOT_MANAGED stays for Remote Devices only).
- In device-lookup.ts add `refuseOnPhysicalDevice(device: Device, tool: string, hint: string): void` that throws DomainError('UNSUPPORTED_ON_PHYSICAL_DEVICE', `${tool} does not work on ${nameOrAddress(device)}, a Physical Device`, hint) when `isPhysical(device)`, and does nothing otherwise.
- In boot-device.ts and shutdown-device.ts call it right after lookUpDevice, next to the existing Remote Device refusal and before any port call. Hints: boot 'A phone is never powered on by this server; unlock it and plug it in by USB.'; shutdown 'A phone is never powered off by this server; use the phone itself.'
- Tests: for BootDevice and ShutdownDevice, a catalog containing a Physical Device (ios/physical, UDID address, displayName 'Sergey Phone') rejects with code UNSUPPORTED_ON_PHYSICAL_DEVICE, a message containing the tool name and 'Physical Device', the hint, and the fake booter/stopper `calls` equal []. Add a device-lookup test: helper throws for a physical device and returns for an emulator and a Remote Device. Existing Remote Device and emulator tests are unchanged.

**Files / areas**
- `src/domain/shared/errors.ts`
- `src/application/device-lookup.ts`
- `src/application/device-lookup.test.ts`
- `src/application/boot-device.ts`
- `src/application/boot-device.test.ts`
- `src/application/shutdown-device.ts`
- `src/application/shutdown-device.test.ts`

**How to verify**
- The refusal happens before anything touches the phone: `npx vitest run src/application/boot-device.test.ts src/application/shutdown-device.test.ts src/application/device-lookup.test.ts` passes and contains tests asserting `calls` equals [] for a Physical Device.
- Emulators and Remote Devices behave as before: `git diff` shows no edited assertion in the existing emulator or Remote Device cases of the boot and shutdown tests.
- Application code imports only the domain: `npm run lint` passes with no new disable comment.

**Done when** — device_boot and device_shutdown refuse a Physical Device with UNSUPPORTED_ON_PHYSICAL_DEVICE and a tool-specific hint before any port call, and every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g1: src/application may import only src/domain (no infrastructure, interface, child_process, fs); src/domain imports nothing outward — eslint.config.js, run by npm run lint

**Rollback** — Revert the phase's commit; no data or device state is touched.

<details><summary>Reference — rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| The refusal happens before anything touches the phone | boot and shutdown throw UNSUPPORTED_ON_PHYSICAL_DEVICE for a Physical Device and call neither the booter nor the stopper. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | `npx vitest run src/application/boot-device.test.ts src/application/shutdown-device.test.ts src/application/device-lookup.test.ts` passes and contains tests asserting `calls` equals [] for a Physical Device.; Each message names the Tool and says 'Physical Device'; each hint tells the agent what to do instead. | The refusal is placed after the `!isRunning` early return so a Physical Device in some state reaches the port.; One generic hint for both Tools that does not say what to do. | 7 |
| Emulators and Remote Devices behave as before | No existing expectation for an emulator or a Remote Device changes. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | `git diff` shows no edited assertion in the existing emulator or Remote Device cases of the boot and shutdown tests.; `npm run typecheck && npm run lint && npm test` passes. | isPhysical check written as `!isRemote` so a plain emulator is refused.; DEVICE_NOT_MANAGED for a Remote Device replaced by the new code. | 7 |
| Application code imports only the domain | Changes in src/application import only src/domain and sibling application files. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | `npm run lint` passes with no new disable comment.; errors.ts gains exactly one union member. | The helper imports something from infrastructure to format the name.; An eslint-disable added to silence a boundary error. | 7 |

</details>

### Phase 2 — Refuse install, clear data, permissions and unsupported Keys on a Physical Device
Technical ID: refuse-install-clear-permission-key · Device · application · medium

**Goal** — Make app_install, app_clear_data, set_permission and ui_press_key refuse a Physical Device the same way, and record which Keys an iPhone has. Expected: the four Tools refuse a Physical Device with UNSUPPORTED_ON_PHYSICAL_DEVICE and never call their port, and the iPhone's Key set is a tested domain constant.

**Why** — These four Tools would otherwise run Android commands against a phone's UDID, or erase an app's data on a phone that holds real accounts. Keys are different: an iPhone has some hardware buttons and not others, and the agreed rule is that a missing Key is refused, never imitated by another action.

**Changes**
- In key.ts export `PHYSICAL_DEVICE_KEY_NAMES = ['home','volume_up','volume_down'] as const` with a comment: the hardware buttons Appium's iOS driver can press on a real iPhone; back, enter, delete, app_switch and power have no equivalent and are refused. Add a helper `isOnPhysicalDevice(key)` (name your choice) that tells whether a parsed Key is in that list. Do not change KEY_NAMES or Key.parse.
- In install-app.ts, clear-app-data.ts and set-permission.ts call `refuseOnPhysicalDevice` right after lookUpBootedDevice and before any value-object parsing, with tool-specific hints: install 'Install the app from the App Store on the phone by hand.'; clear data 'Erasing app data is never done on a phone with real accounts; delete the app only with app_uninstall, if the user named it.' (adjust wording to the repo's tone); set_permission 'Answer the permission prompt on the phone by hand, or ask the user.'
- In press-key.ts, after Key.parse: for a Physical Device, a Key outside PHYSICAL_DEVICE_KEY_NAMES is refused with a hint listing the Keys an iPhone has; a Key inside the list is refused too, saying 'ui_press_key on a Physical Device is not available yet' (the Appium press arrives in a later horizon). Either way the presser is never called.
- Tests per use case: a Physical Device rejects with UNSUPPORTED_ON_PHYSICAL_DEVICE and the fake port `calls` equal []; for press-key, `it.each` over KEY_NAMES asserts the message differs between a lacking Key and a supported one and neither calls the presser. An invalid key string still gives INVALID_ARGUMENT. Existing tests unchanged.

**Files / areas**
- `src/domain/input/key.ts`
- `src/domain/input/key.test.ts`
- `src/application/install-app.ts`
- `src/application/install-app.test.ts`
- `src/application/clear-app-data.ts`
- `src/application/clear-app-data.test.ts`
- `src/application/set-permission.ts`
- `src/application/set-permission.test.ts`
- `src/application/press-key.ts`
- `src/application/press-key.test.ts`

**How to verify**
- None of the four Tools calls its port for a Physical Device: `npx vitest run` for the four use-case tests passes, each with an assertion that the fake port `calls` equal [] for a Physical Device.
- The iPhone Key set is explicit and tested: A key.test.ts test asserts PHYSICAL_DEVICE_KEY_NAMES is a subset of KEY_NAMES and excludes 'back' and 'power'.
- Android and Remote Device paths do not change: `npm run typecheck && npm run lint && npm test` passes; `git diff` shows only added test cases in the existing test files.

**Done when** — the four Tools refuse a Physical Device with UNSUPPORTED_ON_PHYSICAL_DEVICE and never call their port, and the iPhone's Key set is a tested domain constant, and every check under *How to verify* passes its bar.

**Depends on** — Refuse boot and shutdown on a Physical Device

**Guards**
- g1: src/application may import only src/domain (no infrastructure, interface, child_process, fs); src/domain imports nothing outward — eslint.config.js, run by npm run lint

**Rollback** — Revert the phase's commit; no data or device state is touched.

<details><summary>Reference — rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| None of the four Tools calls its port for a Physical Device | install, clear data, set_permission and press_key throw before the installer, clearer, setter or presser is called. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | `npx vitest run` for the four use-case tests passes, each with an assertion that the fake port `calls` equal [] for a Physical Device.; The refusal runs before AppId/PermissionName/AppPackageFile parsing, shown by a test that passes a bad value and still gets UNSUPPORTED_ON_PHYSICAL_DEVICE. | The refusal sits after value-object parsing, so a bad path gives INVALID_ARGUMENT instead.; press_key refuses only lacking Keys and lets 'home' reach the adb presser. | 7 |
| The iPhone Key set is explicit and tested | PHYSICAL_DEVICE_KEY_NAMES is a subset of KEY_NAMES, every other Key is refused with a message that lists the supported ones. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | A key.test.ts test asserts PHYSICAL_DEVICE_KEY_NAMES is a subset of KEY_NAMES and excludes 'back' and 'power'.; press-key.test.ts covers every name in KEY_NAMES on a Physical Device via it.each. | 'back' mapped to a swipe or 'enter' to typed text.; The list names a Key that is not in KEY_NAMES and nothing fails. | 7 |
| Android and Remote Device paths do not change | Existing assertions pass unedited and the layer rule holds. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | `npm run typecheck && npm run lint && npm test` passes; `git diff` shows only added test cases in the existing test files.; KEY_NAMES and Key.parse are untouched in `git diff`. | A Remote Device now hits the Physical branch.; An existing hint text edited to fit the new style. | 7 |

</details>

### Phase 3 — Wire the refusals into the server, describe them, and smoke-test on the phone
Technical ID: wire-refusals-and-docs · Device · interface · medium

**Goal** — Give the six refusing use cases the iPhone catalog so a plugged-in phone is found and refused, describe the refusals to the agent, and run a hand check on the real phone. Expected: a plugged-in iPhone is refused by all six Tools through the real server wiring, the descriptions and instructions say so, and a smoke document records the real run or states it was not run.

**Why** — Until the use cases can see the phone they keep saying 'device not found', which hides the real reason. Passing the iPhone catalog to exactly these six makes the refusal reachable; all other Tools keep the Android catalog only. The Tool descriptions and server instructions must tell an agent up front which Tools do not work on the phone, and a hand run is the only proof the message reaches a real client.

**Changes**
- In main.ts pass `[catalog, iosCatalog]` to BootDevice, ShutdownDevice, InstallApp, ClearAppData, SetPermission and PressKey. Do not change any other use case's catalog list.
- Edit the descriptions of device_boot, device_shutdown, app_install, app_clear_data, set_permission and ui_press_key (they say 'booted Android device' today) to add one sentence: on a Physical Device it is refused with UNSUPPORTED_ON_PHYSICAL_DEVICE. For ui_press_key also list the three Keys an iPhone has. Add a sentence to device_connect: it connects Android devices by host:port and cannot connect an iPhone; plug the phone in by USB (device_connect needs no code change, because it takes no device id and has nothing to refuse).
- Update server-instructions.ts with a short paragraph: a Physical Device is listed by device_list but most Tools refuse it until their own support lands; do not retry a refused Tool, and do not look for another way. Update tool-definitions.test.ts to assert the new substrings for the six Tools and device_connect.
- In GLOSSARY.md add `UNSUPPORTED_ON_PHYSICAL_DEVICE` wherever error codes or the Physical Device term are explained, one sentence.
- Write docs/smoke/horizon-31-physical-iphone-refusals-smoke.md with the hand steps: plug the iPhone in, call device_list for its UDID, then call each of the six Tools with that UDID and record the returned code and hint; also call device_status (still works) and app_launch (still DEVICE_NOT_FOUND). If the phone is not available, the document says 'not run' and why — do not fabricate results.

**Files / areas**
- `src/interface/main.ts`
- `src/interface/mcp/device-tools.ts`
- `src/interface/mcp/app-tools.ts`
- `src/interface/mcp/permission-tools.ts`
- `src/interface/mcp/ui-tools.ts`
- `src/interface/mcp/connect-tools.ts`
- `src/interface/mcp/server-instructions.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `GLOSSARY.md`
- `docs/smoke/horizon-31-physical-iphone-refusals-smoke.md`

**How to verify**
- Exactly six use cases get the iPhone catalog: `git diff src/interface/main.ts` shows `iosCatalog` added to exactly six constructors; ListDevices and GetDeviceStatus unchanged.
- Descriptions and instructions state the refusals: tool-definitions.test.ts has assertions containing 'UNSUPPORTED_ON_PHYSICAL_DEVICE' for the six Tools and passes.
- The smoke document is real or says it was not run: The file exists and each row names a Tool, the code returned and the hint, or the whole file says 'not run' with a reason.

**Done when** — a plugged-in iPhone is refused by all six Tools through the real server wiring, the descriptions and instructions say so, and a smoke document records the real run or states it was not run, and every check under *How to verify* passes its bar.

**Depends on** — Refuse boot and shutdown on a Physical Device, Refuse install, clear data, permissions and unsupported Keys on a Physical Device

**Guards**
- g1: src/application may import only src/domain (no infrastructure, interface, child_process, fs); src/domain imports nothing outward — eslint.config.js, run by npm run lint

**Rollback** — Revert the phase's commit; no data or device state is touched.

<details><summary>Reference — rubric</summary>

| Dimension | Rule | Pass criteria | Failure examples | Min |
|---|---|---|---|---|
| Exactly six use cases get the iPhone catalog | main.ts passes the iPhone catalog to the six refusing use cases and no others. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | `git diff src/interface/main.ts` shows `iosCatalog` added to exactly six constructors; ListDevices and GetDeviceStatus unchanged.; `npm run typecheck && npm run lint && npm test` passes. | iosCatalog also given to LaunchApp or TapScreen, so an Android command reaches the phone.; One of the six forgotten, so it still says DEVICE_NOT_FOUND. | 7 |
| Descriptions and instructions state the refusals | Each of the six Tool descriptions, device_connect and the server instructions say what happens on a Physical Device. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | tool-definitions.test.ts has assertions containing 'UNSUPPORTED_ON_PHYSICAL_DEVICE' for the six Tools and passes.; The ui_press_key description names home, volume_up and volume_down. | Descriptions still say 'booted Android device' with no mention of the phone.; Instructions mention Appium URLs or settings that do not exist yet. | 7 |
| The smoke document is real or says it was not run | docs/smoke/horizon-31-... lists the actual code and hint per Tool from the phone, or states plainly it was not run and why. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable. | The file exists and each row names a Tool, the code returned and the hint, or the whole file says 'not run' with a reason.; No row claims a result the run did not produce. | Rows copied from the unit-test expectations and presented as a phone run.; A missing row for one of the six Tools. | 7 |

</details>

## Discovery Findings
| Area | Finding | File | Implication |
|---|---|---|---|
| Refusal pattern | Remote Device refusal is `isRemote(found)` right after lookUpDevice throwing DomainError('DEVICE_NOT_MANAGED', ...) with a docker hint, tested with port calls equal []. | src/application/boot-device.ts; src/application/shutdown-device.ts; src/application/boot-device.test.ts | The Physical Device refusal copies this placement and test style. |
| Catalog wiring | Only ListDevices and GetDeviceStatus receive [catalog, iosCatalog]; every other use case gets [catalog]. install, clear data, set_permission and press_key use lookUpBootedDevice. | src/interface/main.ts; src/application/device-lookup.ts | Adding iosCatalog makes the phone reachable by those use cases, so the refusal must precede any other work. |
| device_connect | ConnectDevice has no device lookup and takes host and port only. | src/application/connect-device.ts; src/interface/mcp/connect-tools.ts | No Physical Device can reach it; only its description can mention the phone. |
| Keys | KEY_NAMES has eight names; no file records which an iPhone has; the Android mapping is KEY_CODES in the adb presser. | src/domain/input/key.ts; src/infrastructure/android/android-key-presser.ts | The iPhone subset is a new domain constant. |
| Error codes and descriptions | ErrorCode is a union where each Tool adds the codes it first emits; tool-definitions.test.ts asserts description substrings. | src/domain/shared/errors.ts; src/interface/mcp/tool-definitions.test.ts | New code and description edits need test updates in the same horizon. |

## Repo guards this plan works under
| Enforces | When | Where | Phases |
|---|---|---|---|
| Layer import boundaries (domain / application / infrastructure / interface) | npm run lint | eslint.config.js | all three; refusals sit in application and use only domain |

## Out of Scope
- Appium client, Appium URL setting or session handling
- Screenshot, UI tree, tap, swipe, type, press key success path, wait, app launch, terminate, app info, open URL and uninstall on the iPhone
- Lock-state detection
- Changing DEVICE_NOT_MANAGED or the Remote Device refusals
- A server-side app allowlist
- The iOS simulator
- Changes to the Dataset skill

## Success Criteria
- Done when: (1) a new error code UNSUPPORTED_ON_PHYSICAL_DEVICE exists and device_boot, device_shutdown, app_install, app_clear_data, set_permission and ui_press_key throw it for a Physical Device before any port call; (2) the iPhone's Key set (home, volume_up, volume_down) is a tested domain constant and other Keys are refused, never imitated; (3) main.ts gives the iPhone catalog to exactly those six use cases; (4) the six descriptions, device_connect, the server instructions and the glossary say so; (5) a smoke document records a real-phone run or states it was not run; (6) npm run check passes and no recorded decision is reopened.
- Refuse boot and shutdown on a Physical Device: device_boot and device_shutdown refuse a Physical Device with UNSUPPORTED_ON_PHYSICAL_DEVICE and a tool-specific hint before any port call
- Refuse install, clear data, permissions and unsupported Keys on a Physical Device: the four Tools refuse a Physical Device with UNSUPPORTED_ON_PHYSICAL_DEVICE and never call their port, and the iPhone's Key set is a tested domain constant
- Wire the refusals into the server, describe them, and smoke-test on the phone: a plugged-in iPhone is refused by all six Tools through the real server wiring, the descriptions and instructions say so, and a smoke document records the real run or states it was not run

## Quality Gate
Lite path. Critic/healer gate **not run**; Stages 1, 3 and 4 were done inline by the orchestrator, one Explore discovery call made. Accepted risk: the rubrics and phase cut have had no independent critique. Run `review` on this file for a fresh read-only check.

## Cost
Agent calls: 1 (Discovery). Budget for lite path was 5–7; the inline stages undershot it deliberately, as in horizons 25, 26 and 29.

## Full analysis
Domain shape: business — Devices, Keys and per-platform capability rules are glossary terms with rules; this extends the existing Device context.

**Assumptions**
- One new error code for all refusals (the next-horizon brief asked: reuse DEVICE_NOT_MANAGED or add one). DEVICE_NOT_MANAGED stays Remote-Device-only because its hint points to Docker.
- The use cases receive the iPhone catalog so they can refuse; this is the answer to the brief's second unknown.
- The iPhone Key set (home, volume_up, volume_down) is the Appium xcuitest button set from memory of its documentation and is not verified in this repo; the press-key horizon must confirm it on the phone.
- device_connect takes host:port and no device id, so it cannot identify a Physical Device and has no code path to refuse; it gets a description sentence only. This departs from the 2026-10-07 list, which named device_connect among the refused Tools.
- ui_press_key on a Physical Device refuses even supported Keys for now, because the Appium press is a later horizon.
- The Appium URL environment variable is not introduced here (answer to the third unknown: the screenshot horizon).

**Risks**
- The assumed Key set may be wrong; the press-key horizon corrects a constant and a test.
- Passing the iPhone catalog to a use case makes lookUpBootedDevice return the phone, so any code placed before the refusal check would reach it; every refusal is placed first and tested with port calls equal to [].
- A devicectl failure now also breaks lookups in these six Tools, not only device_list.
