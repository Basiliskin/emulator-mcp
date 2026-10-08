# Horizon 34 — ui_tap and ui_swipe on the Physical iPhone

## Summary

**What we are doing:** let the agent tap and swipe on the USB iPhone. The server already sees the phone's screen (screenshot, ui_dump); this adds the two commands that change it, sent through Appium in the phone's own screen unit (points).

**Why:** the iPhone is the only place App Store apps can be walked, and tap/swipe is the next Tool in the agreed order. The existing tap math already converts screenshot pixels to screen units; the agent just has to pass the screen size from ui_dump.

**At a glance:** 3 phases · complexity Low–Medium · main risk: the phone may reject the Appium tap/swipe command (fixed by a phase amendment) · testing focus: exact request bodies, routing by device kind, honest smoke record.

**Planned on the lite path.** No critic/healer gate ran; stages done inline, as in horizons 30–33. REVIEW mode is available before executing.

## Order of work

```
Phase 1 — Add tap and swipe commands to the Appium client
        ↓  (the iPhone classes call these commands)
Phase 2 — Send taps and swipes on the iPhone through Appium
        ↓  (wiring needs the router to exist)
Phase 3 — Let ui_tap and ui_swipe reach the iPhone and smoke-test them
```

## Implementation plan

### Phase 1 — Add tap and swipe commands to the Appium client

Technical ID: `appium-gesture-client` · Device · infrastructure · small

**Goal:** AppiumSession can send one tap and one swipe to the iPhone in point coordinates, reusing and recovering its session like the screenshot and page-source reads.

**Why:** The Appium client is the only code that talks to the phone, and today it only reads. Tapping and swiping are the first commands that change the phone, so they get their own small step, with their own failure code, before anything uses them.

**Changes:**
- errors.ts: add the error code GESTURE_FAILED to the code list (hint: unlock the phone, keep it connected, and look at the screen; a gesture may have been refused).
- appium-session.ts: add `tap(udid, x, y)` sending `POST /session/<id>/execute/sync` with `{script: 'mobile: tap', args: [{x, y}]}` and `swipe(udid, fromX, fromY, toX, toY, durationMs)` sending `mobile: dragFromToForDuration` with `{fromX, fromY, toX, toY, duration}` where `duration` is seconds (durationMs / 1000). Both use the existing session reuse and one-retry-on-invalid-session path; failures map to GESTURE_FAILED, and a missing or unreachable Appium keeps mapping to APPIUM_UNAVAILABLE. Widen the private failure-code type so it allows GESTURE_FAILED. Update the class comment: it now also sends taps and swipes, still never deletes a session or resets the phone.
- appium-session.test.ts: with the existing faked fetch, assert the exact request body for a tap and for a swipe (including milliseconds converted to seconds), session reuse on a second call, recovery from an invalid session, GESTURE_FAILED on an Appium error reply and APPIUM_UNAVAILABLE when the fetch throws.
- These two commands are the usual XCUITest ones but have not been run on this phone; if the phone rejects either in the smoke phase, change the command (for example to W3C pointer actions) by phase amendment, not by guessing now.

**Files / areas:**
- src/infrastructure/ios/appium-session.ts
- src/infrastructure/ios/appium-session.test.ts
- src/domain/shared/errors.ts
- src/domain/shared/errors.test.ts (only if a test lists every code)

**How to verify:**
- Requests match the Appium commands: A test asserts the full JSON body of one tap request and one swipe request.
- Screenshot, page source and lock reads still pass: appium-session tests written before this phase pass unchanged.
- Failures use the right code: Tests cover an Appium error reply and a thrown fetch.

**Done when:** AppiumSession.tap and AppiumSession.swipe send the expected requests to a faked Appium and fail with GESTURE_FAILED or APPIUM_UNAVAILABLE, and every check under *How to verify* passes its bar.

**Depends on:** nothing — can start immediately

**Guards:**
- g1: src/application may import only src/domain; src/domain imports nothing outward; infrastructure may not import interface — eslint.config.js, run by npm run lint; main.ts is the only place that builds infrastructure objects

**Rollback:** Revert the new methods and the GESTURE_FAILED code; no device state is touched.

### Phase 2 — Send taps and swipes on the iPhone through Appium

Technical ID: `ios-gesture-routing` · Device · infrastructure · small

**Goal:** A tapper and a swiper exist for the Physical iPhone, and the ones the server uses pick Appium for a Physical Device and adb for everything else.

**Why:** Tap and swipe use cases talk to a small interface (a tapper and a swiper); today only the Android versions exist. The iPhone needs its own, and something must choose between them by device kind, the same way screenshots already do, so the Android code is never touched.

**Changes:**
- ios-screen-tapper.ts: `IosScreenTapper implements ScreenTapper`; `tap(device, point)` calls `AppiumSession.tap(device.address, point.x, point.y)`. ios-screen-swiper.ts: `IosScreenSwiper implements ScreenSwiper`; `swipe(device, from, to, durationMs)` calls `AppiumSession.swipe` with the duration's millisecond value. First check how IosScreenCapturer and PlatformScreenCapturer read the UDID from the device and copy that; put the two Platform classes beside the existing platform ones (src/infrastructure/screen/platform-screen-capturer.ts) unless a better shared folder already exists.
- platform-screen-tapper.ts and platform-screen-swiper.ts: same shape as PlatformScreenCapturer — `isPhysical(device)` goes to the iPhone one, everything else to the other.
- Tests: each iPhone class passes the right numbers to a fake AppiumSession; the routing test asserts, for an emulator, a Remote Device and a Physical Device, which fake was called. AndroidScreenTapper and AndroidScreenSwiper are not edited.

**Files / areas:**
- src/infrastructure/ios/ios-screen-tapper.ts (new)
- src/infrastructure/ios/ios-screen-tapper.test.ts (new)
- src/infrastructure/ios/ios-screen-swiper.ts (new)
- src/infrastructure/ios/ios-screen-swiper.test.ts (new)
- src/infrastructure/input/platform-screen-tapper.ts (new)
- src/infrastructure/input/platform-screen-swiper.ts (new)
- src/infrastructure/input/platform-gesture-routing.test.ts (new)

**How to verify:**
- Each device kind reaches its own implementation: A test per router for emulator, Remote Device and Physical Device asserts which fake was called.
- Points reach Appium unchanged: Tests assert x, y and durationMs given to the fake session.
- Imports respect the layers: `npm run lint` passes.

**Done when:** IosScreenTapper, IosScreenSwiper and the two Platform routers exist with tests proving each device kind reaches its own implementation, and every check under *How to verify* passes its bar.

**Depends on:** Add tap and swipe commands to the Appium client

**Guards:**
- g1: src/application may import only src/domain; src/domain imports nothing outward; infrastructure may not import interface — eslint.config.js, run by npm run lint; main.ts is the only place that builds infrastructure objects

**Rollback:** Delete the new files; the existing Android path is unchanged.

### Phase 3 — Let ui_tap and ui_swipe reach the iPhone and smoke-test them

Technical ID: `ios-gesture-wiring-smoke` · Device · interface · medium

**Goal:** ui_tap (point and element) and ui_swipe accept the iPhone's UDID, the descriptions say how to use them there, and a smoke document records a real run or says it was not run.

**Why:** Until the use cases are given the iPhone catalog they answer DEVICE_NOT_FOUND for the phone. Agents also need to know the iPhone's coordinates differ from the screenshot's pixels, and the project rule is that each Tool is verified on the real phone separately.

**Changes:**
- main.ts: build the Platform tapper and swiper from the Android ones and the iPhone ones; give TapScreen and SwipeScreen `[catalog, iosCatalog]` and TapElement `[catalog, iosCatalog]` with the platform ui reader (`dumpUiTreeReader`, already built for ui_dump) and the platform tapper. WaitForScreenChange, GetScreenInfo and TypeSecret keep `[catalog]` only.
- Descriptions (gesture-tools.ts, element-tools.ts, server-instructions.ts): say that on a Physical iPhone Appium must be running, the screen unit is points, `screen_width` and `screen_height` come from the `screenSize` of ui_dump (a screenshot's pixels are about 2.5 times larger), and that a tap can open purchase or send dialogs the agent must never confirm (Handover rule already in the instructions). Remove or reword any line that says UI Tools are Android only for tap and swipe.
- tool-definitions.test.ts: pin the new keywords (iPhone, points, ui_dump) in the three descriptions. GLOSSARY.md: extend the Tap Screen and Swipe Screen terms to cover a Physical Device. docs/physical-iphone-setup.md: one line per Tool now working.
- Smoke document (format of docs/smoke/horizon-33-physical-iphone-ui-dump-smoke.md): with the phone and Appium up, run ui_dump, ui_tap on a harmless target (for example the Settings icon on the home screen) using screen size from ui_dump, ui_tap by text, ui_swipe to scroll a list, then ui_tap with Appium stopped and with the phone locked; record results and what a screenshot showed after each. If the phone is not reachable, write 'not run' and why. If the phone rejects the tap or swipe command, stop the phase blocked and amend phase 1, never fake the result.

**Files / areas:**
- src/interface/main.ts
- src/interface/mcp/gesture-tools.ts
- src/interface/mcp/element-tools.ts
- src/interface/mcp/server-instructions.ts
- src/interface/mcp/tool-definitions.test.ts
- GLOSSARY.md
- docs/physical-iphone-setup.md
- docs/smoke/horizon-34-physical-iphone-tap-swipe-smoke.md (new)

**How to verify:**
- Only the tap and swipe use cases gain the phone: `git diff src/interface/main.ts` shows iosCatalog added to those three constructors only.
- Descriptions state the real requirements: tool-definitions.test.ts pins iPhone, points and ui_dump.
- Smoke record is honest: File exists at docs/smoke/horizon-34-physical-iphone-tap-swipe-smoke.md.

**Done when:** ui_tap and ui_swipe list the iPhone catalog and are described for it, and a smoke document records a real run or states it was not run, and every check under *How to verify* passes its bar.

**Depends on:** Send taps and swipes on the iPhone through Appium

**Guards:**
- g1: src/application may import only src/domain; src/domain imports nothing outward; infrastructure may not import interface — eslint.config.js, run by npm run lint; main.ts is the only place that builds infrastructure objects

**Rollback:** Revert main.ts and the description edits; the Tools return to Android only.

## Discovery findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Tap and swipe today | TapScreen and SwipeScreen look up devices in [catalog] only and call a ScreenTapper/ScreenSwiper port; the only implementations are AndroidScreenTapper/AndroidScreenSwiper (adb shell input). | src/application/tap-screen.ts; src/application/swipe-screen.ts; src/infrastructure/android/android-screen-tapper.ts | Add iPhone implementations and a router; the use cases do not change. |
| Routing pattern | PlatformScreenCapturer sends isPhysical devices to the Appium capturer and others to adb; main.ts builds both and the platform class. | src/infrastructure/screen/platform-screen-capturer.ts; src/interface/main.ts | Copy this shape for tapper and swiper. |
| Appium client | AppiumSession has screenshot, pageSource and isLocked over a shared withSession path with one retry; it sends no gesture today and its failure-code type allows only SCREENSHOT_FAILED and UI_DUMP_FAILED. | src/infrastructure/ios/appium-session.ts | Add tap and swipe and a new GESTURE_FAILED code. |
| Tap math | TapScreen converts a point in the screenshot's pixels to the screen's points using image size and screen size passed by the caller; ui_dump on the iPhone reports screenSize in points (decision, horizon 33). | src/application/tap-screen.ts; docs/roadmaps/emulator-mcp/decisions.md | No conversion code; descriptions must tell the agent to take screen size from ui_dump. |
| Element tap | TapElement takes a UiTreeReader and ScreenTapper; main.ts already builds a platform ui reader (dumpUiTreeReader) that reads the iPhone. | src/application/tap-element.ts; src/interface/main.ts | Wire the platform reader and tapper; no use-case change. |

## Out of scope

- ui_type, ui_press_key, ui_wait_for, ui_assert, screen_info, screen_wait_for_change on the iPhone
- Long press, pinch, multi-finger gestures
- Scrolling to an element
- Starting Appium for the user
- Any reset of the phone

## Success criteria

- Done when: (1) AppiumSession sends a tap and a swipe and maps failures to GESTURE_FAILED or APPIUM_UNAVAILABLE; (2) iPhone tapper and swiper classes exist and a router sends Physical Devices to them and all others to adb; (3) ui_tap, ui_tap by element and ui_swipe accept the iPhone's UDID and say how to pass point-based screen sizes; (4) a smoke document records a real run or says it was not run; other UI Tools still do not accept the phone.
- Add tap and swipe commands to the Appium client: AppiumSession.tap and AppiumSession.swipe send the expected requests to a faked Appium and fail with GESTURE_FAILED or APPIUM_UNAVAILABLE
- Send taps and swipes on the iPhone through Appium: IosScreenTapper, IosScreenSwiper and the two Platform routers exist with tests proving each device kind reaches its own implementation
- Let ui_tap and ui_swipe reach the iPhone and smoke-test them: ui_tap and ui_swipe list the iPhone catalog and are described for it, and a smoke document records a real run or states it was not run

## Quality gate

Lite path; critic gate not run. Accepted debt: none recorded.

## Cost

Agent calls: 0 (stages done inline, like horizons 30–33).

## Full analysis

Domain shape: business — Same bounded context as earlier iPhone horizons: devices, gestures and the per-platform capability matrix.

**Assumptions:**
- Appium's `mobile: tap` and `mobile: dragFromToForDuration` work on this xcuitest driver; unverified until the smoke run, and if wrong a phase amendment changes the command.
- The agent gets the iPhone screen size in points from ui_dump (horizon 33), so the existing tap math (image pixels to screen points) already works with no new conversion code.
- ui_tap by element is included because ui_dump already reads the iPhone, so it needs only wiring; its selector rule text is Android flavoured but matches on text and id, which the iPhone tree fills.
- The iPhone Key set question in blockers.md stays open; it belongs to the press-key horizon.
- Planned with the lite path: critic gate not run; stages done inline, as in horizons 30-33.

**Risks:**
- The tap or swipe command may be rejected by the phone; the smoke phase would then need an amendment.
- A tap on a real phone with real accounts can trigger a purchase or message; the smoke run uses harmless targets only and the Handover rule stays in the instructions.
- Real-phone smoke may not run if the phone is offline, as in horizons 31 and 32.
