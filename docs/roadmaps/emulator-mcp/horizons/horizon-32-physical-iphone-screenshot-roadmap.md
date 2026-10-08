# Horizon 32 — Screenshot on the Physical iPhone

## 🎯 What are we trying to achieve?
An agent calling screen_screenshot on the plugged-in iPhone gets the real screen back, saved and shown the same way as on an emulator. It goes through Appium, the helper server you start yourself.

## 🧠 Why does this change need to happen?
The iPhone is listed (horizon 30) and unsafe Tools refuse it (horizon 31), but nothing can see its screen yet. Without that, no later iPhone Tool (tap, type, UI tree) can be checked, and the app-walking dataset needs the real phone.

## At a glance
- Phases: 3
- Complexity: Medium (first HTTP client; first Appium session)
- Main risk: the first session builds WebDriverAgent and can take minutes, longer than a Tool call may wait
- Testing focus: fake Appium in unit tests, one hand run on the real phone

## Order of work
```
Phase 1 — Add an Appium client that opens a session and returns a screenshot
        ↓  (the capturer needs the client)
Phase 2 — Take screenshots of the Physical iPhone through Appium
        ↓  (wiring needs the capturer to exist)
Phase 3 — Wire the iPhone screenshot into the server, describe it, and smoke-test on the phone
```

## Implementation plan

### Phase 1 — Add an Appium client that opens a session and returns a screenshot
Technical ID: appium-screenshot-client · Device · infrastructure · medium

**Goal** — A small infrastructure class that, given a Physical Device, reads the Appium URL and signing settings from environment variables, opens (and reuses) an Appium session for that phone, and returns the screen as PNG bytes.

**Why** — The iPhone can only be seen through Appium, a separate server the user starts (ADR 0002). Nothing in this repo speaks HTTP to it yet, so before any Tool can use it we need one place that knows the URL, how to start a session for one phone, how to read a screenshot, and what to say when Appium is not running.

**Changes**
- In errors.ts add the ErrorCode `APPIUM_UNAVAILABLE` (one code for 'URL not set' and 'Appium did not answer'; the hint tells which).
- appium-settings.ts: `readAppiumSettings(env)` returns { url, teamId, wdaBundleId } from `APPIUM_URL`, `APPIUM_XCODE_ORG_ID`, `APPIUM_WDA_BUNDLE_ID`; any of the three unset throws APPIUM_UNAVAILABLE naming the missing variable and pointing to docs/physical-iphone-setup.md. It is read per call, not at start-up, so servers without an iPhone are unaffected.
- appium-session.ts: class `AppiumSession` taking an injected `fetch`-shaped function and the settings reader. `screenshot(udid)` opens a session with the capabilities used in the setup proof (platformName iOS, automationName XCUITest, udid, xcodeOrgId, xcodeSigningId 'Apple Development', updatedWDABundleId, allowProvisioningDeviceRegistration true, wdaLaunchTimeout 180000), keeps the session id per UDID in memory, calls GET /session/<id>/screenshot, base64-decodes `value`. A reply of 'invalid session id' drops the cached id and retries once. A network failure or non-2xx becomes APPIUM_UNAVAILABLE or SCREENSHOT_FAILED with the Appium message. Never deletes or resets anything on the phone.
- Tests with a fake fetch: first call posts /session then GET screenshot; second call reuses the session; invalid session id re-opens once; unset variable and connection refused give APPIUM_UNAVAILABLE; the posted capabilities contain no value outside the list above.

**Files / areas**
- `src/infrastructure/ios/appium-session.ts`
- `src/infrastructure/ios/appium-session.test.ts`
- `src/infrastructure/ios/appium-settings.ts`
- `src/infrastructure/ios/appium-settings.test.ts`
- `src/domain/shared/errors.ts`

**How to verify**
- Session is opened once and recovered once: A test asserts the fake fetch saw one POST /session for two screenshots.
- Missing setup is named, not generic: A test per variable asserts the message names that variable.
- Nothing but session and screenshot is sent: `grep -nE 'fullReset|noReset|enforceAppInstall|app:' src/infrastructure/ios/appium-*.ts` finds nothing outside tests that assert absence.

**Done when** — AppiumSession returns PNG bytes for a UDID from a faked Appium, reuses and recovers its session, and every setup failure is APPIUM_UNAVAILABLE with a hint, and every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g1: src/application may import only src/domain; src/domain imports nothing outward; infrastructure may not import interface — eslint.config.js, run by npm run lint; the new files import only domain and node built-ins, not application or interface

**Rollback** — Revert the phase's commit; no data or device state is touched.

### Phase 2 — Take screenshots of the Physical iPhone through Appium
Technical ID: ios-screen-capturer-routing · Device · infrastructure · medium

**Goal** — screen_screenshot works on the USB iPhone: the Tool finds the phone, captures through AppiumSession, saves and returns the image like it does for an emulator.

**Why** — Take Screenshot already saves the file, shrinks and returns the image; only the capture step differs by device. The phone must be found (it is only in the iPhone catalog) and its capture must go to Appium rather than to adb screencap, which would fail against a phone's UDID.

**Changes**
- ios-screen-capturer.ts: `IosScreenCapturer implements ScreenCapturer`; capture(device) calls AppiumSession.screenshot(device.address) and checks the PNG signature the same way AndroidScreenCapturer does (reuse the helper, do not copy it: move `isPng` to a shared file if needed).
- platform-screen-capturer.ts: `PlatformScreenCapturer implements ScreenCapturer` choosing IosScreenCapturer when `isPhysical(device)` and AndroidScreenCapturer otherwise. This keeps TakeScreenshot unchanged apart from its catalog list.
- Lock check: before the screenshot, ask Appium for the lock state (`mobile: isLocked` via execute/sync). When locked, throw SCREENSHOT_FAILED with the hint 'The iPhone is locked; unlock it by hand. This server never types a passcode.' Whether this call works is probed first on the phone; if it does not, drop the check and record that in discoveries.md.
- Tests: a Physical Device goes to the iOS capturer and an Android one to the Android capturer (fake capturers record calls); non-PNG bytes give SCREENSHOT_FAILED; a locked phone gives the hint and no screenshot request.

**Files / areas**
- `src/infrastructure/ios/ios-screen-capturer.ts`
- `src/infrastructure/ios/ios-screen-capturer.test.ts`
- `src/infrastructure/screen/platform-screen-capturer.ts`
- `src/infrastructure/screen/platform-screen-capturer.test.ts`

**How to verify**
- Each device kind reaches its own capturer: A test for each of emulator, Remote Device and Physical Device asserts which fake capturer was called.
- The PNG signature check exists once: `grep -rn '0x89' src` matches one file.
- A locked phone says so: A test with a fake Appium reporting locked asserts SCREENSHOT_FAILED and the hint text, and that no screenshot request was made.

**Done when** — a PlatformScreenCapturer sends a Physical Device to Appium and every other device to adb, with a refusal for a locked phone, and every check under *How to verify* passes its bar.

**Depends on** — Add an Appium client that opens a session and returns a screenshot

**Guards**
- g1: src/application may import only src/domain; src/domain imports nothing outward; infrastructure may not import interface — eslint.config.js, run by npm run lint

**Rollback** — Revert the phase's commit; no data or device state is touched.

### Phase 3 — Wire the iPhone screenshot into the server, describe it, and smoke-test on the phone
Technical ID: wire-describe-smoke-screenshot · Device · interface · medium

**Goal** — screen_screenshot is given the iPhone catalog and Appium capturer, the docs and descriptions say how to use it, and a smoke document records a real-phone run or says it was not run.

**Why** — Without wiring, the Tool still answers DEVICE_NOT_FOUND for the phone. Agents also need to know that Appium must be running and which variables to set, and the project rule is that each Tool is verified on the real phone separately.

**Changes**
- main.ts: build `new AppiumSession(fetch, () => readAppiumSettings(process.env))`, `IosScreenCapturer`, `PlatformScreenCapturer`; give TakeScreenshot `[catalog, iosCatalog]` and the platform capturer. No other use case changes.
- screen-tools.ts: add to the screen_screenshot description: works on a Physical iPhone when Appium is running (APPIUM_URL, APPIUM_XCODE_ORG_ID, APPIUM_WDA_BUNDLE_ID set); the image is in pixels, which are three times the point coordinates a later tap will use. Add or update the description test.
- GLOSSARY.md: add **Appium Session** (one signed-in Appium connection to one Physical Device, kept in memory) and extend **Take Screenshot** to say it also covers a Physical Device. docs/physical-iphone-setup.md: add a short 'Environment variables the server reads' section.
- Smoke document: on the real phone run device_list, screen_screenshot, then screen_screenshot with the screen locked, and with Appium stopped; record results and the image file path. If the phone is not reachable, write 'not run' and why, like horizon 31's smoke document did.

**Files / areas**
- `src/interface/main.ts`
- `src/interface/mcp/screen-tools.ts`
- `src/interface/mcp/screen-tools.test.ts`
- `GLOSSARY.md`
- `docs/physical-iphone-setup.md`
- `docs/smoke/horizon-32-physical-iphone-screenshot-smoke.md`

**How to verify**
- Only TakeScreenshot gains the iPhone catalog: `git diff src/interface/main.ts` shows iosCatalog added to one constructor.
- Description and setup doc state the real requirements: `grep -c APPIUM_URL docs/physical-iphone-setup.md src/interface/mcp/screen-tools.ts` finds both files.
- Smoke record says what was run: The file exists and each of device_list, screenshot, locked, Appium-stopped is marked ran with a result or not run with a reason.

**Done when** — screen_screenshot lists the iPhone catalog, is described for the iPhone, and a smoke document records a real run or states it was not run, and every check under *How to verify* passes its bar.

**Depends on** — Take screenshots of the Physical iPhone through Appium

**Guards**
- g1: src/application may import only src/domain; src/domain imports nothing outward; infrastructure may not import interface — eslint.config.js, run by npm run lint; main.ts is the only place that builds infrastructure objects

**Rollback** — Revert the phase's commit; no data or device state is touched.

## Discovery Findings
| Area | Finding | File | Implication |
|---|---|---|---|
| Screenshot flow | TakeScreenshot takes catalogs, a ScreenCapturer, store and shrinker; only capturer.capture(device) is device-specific. main.ts passes [catalog] today. | src/application/take-screenshot.ts; src/interface/main.ts:137 | Routing between adb and Appium belongs in a capturer, not in the use case. |
| Android capturer | AndroidScreenCapturer runs `screencap -p` through adb and checks the PNG signature privately. | src/infrastructure/android/android-screen-capturer.ts | The iPhone capturer needs the same check; share it. |
| Environment access | Only main.ts reads process.env (EnvironmentSecretStore); no HTTP code or Appium client exists. | src/interface/main.ts:144; docs/physical-iphone-setup.md | The Appium client is new; settings are passed in, not read from process.env inside infrastructure. |
| Setup proof | Session capabilities and the screenshot GET returning base64 `value` were proven by hand on 2026-10-07. | docs/physical-iphone-setup.md sections 4–6 | Phase 1 copies exactly those capabilities. |

## Out of Scope
- ui_dump, tap, swipe, type, press key, wait, launch, terminate, app info, open URL and uninstall on the iPhone
- Starting Appium for the user
- Session deletion or any reset of the phone
- Point-to-pixel conversion (the tap horizon)

## Success Criteria
- Done when: (1) an AppiumSession client reads APPIUM_URL, APPIUM_XCODE_ORG_ID and APPIUM_WDA_BUNDLE_ID, opens and reuses one session per phone, and returns PNG bytes; (2) screen_screenshot on the phone's UDID returns the saved path, sizes and inline image through the unchanged TakeScreenshot flow; (3) missing setup, unreachable Appium and a locked phone each give a specific error and hint; (4) only screen_screenshot gained the iPhone catalog; (5) the description, glossary and setup doc say how to use it; (6) a smoke document records a real-phone run or states it was not run; (7) npm run check passes and no recorded decision is reopened.
- Add an Appium client that opens a session and returns a screenshot: AppiumSession returns PNG bytes for a UDID from a faked Appium, reuses and recovers its session, and every setup failure is APPIUM_UNAVAILABLE with a hint
- Take screenshots of the Physical iPhone through Appium: a PlatformScreenCapturer sends a Physical Device to Appium and every other device to adb, with a refusal for a locked phone
- Wire the iPhone screenshot into the server, describe it, and smoke-test on the phone: screen_screenshot lists the iPhone catalog, is described for the iPhone, and a smoke document records a real run or states it was not run

## Quality Gate
Lite path; critic gate not run, stages done inline (as in horizons 30 and 31). Mechanical checks passed: dependencies resolve, no cycles, layer order infrastructure → infrastructure → interface, no bookkeeping-only phase, plain names, no stylesheets, repo guard g1 noted per phase.

## Cost
Agent calls: 0 (all stages inline).

## Full analysis
- Domain shape: business — Same Device context as horizons 30–31; the project is classified business in vision.md.
- Assumptions:
  - Appium returns the screenshot as a base64 PNG in `value`, as shown in the 2026-10-07 setup proof, so the artifact store and Inline Image path accept it unchanged (answers the brief's second unknown).
  - Three environment variables, APPIUM_URL, APPIUM_XCODE_ORG_ID and APPIUM_WDA_BUNDLE_ID (answers the brief's first unknown); the server cannot start a session without the signing ones because the free Apple ID needs them.
  - Sessions are created lazily and kept in memory; the server never deletes a session, so a restart of the server starts a new one (YAGNI: no persistence).
  - Lock state is read through `mobile: isLocked`, unverified; the second phase probes it on the phone and drops the check if it fails.
  - The iPhone Key set question in blockers.md stays open; it belongs to the press-key horizon.
- Risks:
  - The first session builds WebDriverAgent and can take minutes, which can exceed the Tool's timeout; the hint must say to retry.
  - `mobile: isLocked` may not exist in this driver version.
  - Real-phone smoke may not run if the phone is offline, as in horizon 31.
