# Horizon 39 — app_uninstall on the Physical iPhone

## What and why
Make app_uninstall work on the USB-connected Physical iPhone through Appium, reusing the AppUninstaller port, UninstallApp use case and Appium session, with every reply first recorded by hand on a throwaway app, and with the permanent-deletion risk stated to agents.

Modelled on horizon 38 (`physical-iphone-open-url`): a hand-run probe first, then one slice across layers. The item was proposed by the skill from the agreed iPhone build order, not requested. **Safety:** the probe and smoke remove only one throwaway app you name; no system or existing app is attempted, and the tool description warns that removal is permanent.

## Order of work
0. Record how the iPhone removes an app (`ios-uninstall-probe`)
1. Uninstall an app on iPhone (`ios-uninstall`)

### Phase 0 — Record how the iPhone removes an app
**Goal** — Capture, from the real phone, the Appium command that removes an app and its replies for a present, absent, never-installed and malformed bundle id, and whether the app is still listed afterwards, before any code assumes them.
**Why** — Nothing is recorded about removing an app through Appium on the phone; writing code from a guess is how horizon 33 nearly shipped a wrong mapper, so the real replies are recorded first, as in horizons 37 and 38. Removal is destructive, so this probe touches one throwaway app only. One small slice built on an established pattern.
**Changes**
- Safety first: ask the person to install one throwaway app and type its bundle id; write that bundle id at the top of the document, and list the installed apps before any removal. Only the throwaway app the person named may be removed; no system app and no app of the person's is ever attempted. The protected-app case is recorded as 'not run — deliberately, to protect the phone' with no attempt
- Start Appium and a session as in docs/physical-iphone-setup.md
- By hand (curl to the session) try the candidate commands for removing the throwaway app (mobile: removeApp, and any other Appium remove command the driver offers); record each request body, Appium's reply verbatim, the elapsed time and whether the app is still listed afterwards (as in docs/smoke/horizon-37-ios-app-control-probe.md)
- Record, one row each: removal of the present throwaway app; removal of the same app again (absent); removal of a made-up never-installed id (com.example.emulatormcp.notinstalled); an empty string; a malformed bundle id; whether iOS showed a confirmation dialog (read from the page source); the Appium-stopped case, or not run with the reason
- State at the end, in one Decisions section: the one command for removing an app; the exact reply signature for an absent app (or that there is none); whether a success reply proves the removal; the gaps, including that protected apps were not tried
**Files** — `docs/smoke/horizon-39-ios-uninstall-probe.md (new)`
**How to verify** — Only the throwaway app is removed; Captures come from the phone; Chosen command and gaps are stated — then `npm run check`
**Done when** — docs/smoke/horizon-39-ios-uninstall-probe.md exists with, for each case, the request sent, Appium's real reply, elapsed time and the app state afterwards, plus a Decisions section

### Phase 1 — Uninstall an app on iPhone
**Goal** — app_uninstall accepts the iPhone's UDID and a bundle id, removes the app through Appium, and reports an absent-app reply as APP_NOT_INSTALLED (if the probe shows one) and any other failed command as APP_CONTROL_FAILED.
**Why** — One small slice across layers built on an established pattern: the UninstallApp use case, the AppId rule, the AppUninstaller port, AppiumSession and the Platform router pattern (horizons 34 to 38) all exist. It follows the probe, which recorded the exact command and replies. The tool is destructive, so its description warns agents to pass only a bundle id the user named.
**Changes**
- Add AppiumSession.removeApp(udid, bundleId), sending exactly the request the probe's Decisions section names, through the same session, lost-session retry and APPIUM_UNAVAILABLE path as the other methods; the reply matching the probe's absent-app signature throws APP_NOT_INSTALLED (skip if the probe found none); every other failed reply throws APP_CONTROL_FAILED; APPIUM_UNAVAILABLE propagates unchanged; existing session requests stay byte-identical
- Add IosAppUninstaller (implements AppUninstaller): passes device.address and the AppId to AppiumSession.removeApp through a small interface
- Add PlatformAppUninstaller in src/infrastructure/app: a Physical Device (isPhysical) goes to IosAppUninstaller, every other device to AndroidAppUninstaller
- main.ts: build UninstallApp with [catalog, iosCatalog] and the platform uninstaller (only that construction and the new uninstaller line; declare it below appiumSession); leave every other use case unchanged
- Update the app_uninstall description in app-tools.ts: Android and iPhone; say plainly that it permanently deletes the app and its data on the iPhone, that agents must pass only a bundle id the user named in this conversation and must ask first if unsure, state the probe's gaps, add APPIUM_UNAVAILABLE and APP_CONTROL_FAILED to its errors; update SERVER_INSTRUCTIONS line 12 and keep it under 1500 characters (check early); update the tool-definitions.test.ts keywords; add the app_uninstall step to docs/physical-iphone-setup.md
- Tests: the request body equals the probe's; the absent-app reply gives exactly APP_NOT_INSTALLED, an unknown error gives exactly APP_CONTROL_FAILED (with a near-miss boundary test), APPIUM_UNAVAILABLE passes through, a lost session is retried once; the Android uninstaller is never called for a phone and IosAppUninstaller never for Android (calls equal []), both directions, asserting the returned value
- Run the smoke on the phone with the throwaway app only: remove it, remove it again, a never-installed made-up id, a malformed id, then with Appium down; write each case as ran with timing, returned JSON or error code and app state afterwards, or not run with the reason. Only the throwaway app the person named may be removed; no system app and no app of the person's is ever attempted
**Files** — `src/infrastructure/ios/appium-session.ts`, `src/infrastructure/ios/appium-session.test.ts`, `src/infrastructure/ios/ios-app-uninstaller.ts (new)`, `src/infrastructure/ios/ios-app-uninstaller.test.ts (new)`, `src/infrastructure/app/platform-app-uninstaller.ts (new)`, `src/infrastructure/app/platform-app-uninstaller.test.ts (new)`, `src/interface/main.ts`, `src/interface/mcp/app-tools.ts`, `src/interface/mcp/server-instructions.ts`, `src/interface/mcp/tool-definitions.test.ts`, `docs/physical-iphone-setup.md`, `docs/smoke/horizon-39-physical-iphone-app-uninstall-smoke.md (new)`
**How to verify** — Android app_uninstall unchanged; Request and replies match the probe; Layers and wiring are narrow, and the warning is there; The smoke document is honest and safe — then `npm run check`
**Done when** — app_uninstall with the iPhone's UDID removes the app and returns { app: { id } }; an absent app gives APP_NOT_INSTALLED (or APP_CONTROL_FAILED if the probe found no distinct reply); Android answers are unchanged; the smoke document records a real run or states it was not run

## Out of scope
- Dataset skill and agent rules for the iPhone
- Any allowlist or confirmation setting for removal (declined by the user for this horizon)
- app_install, app_clear_data and set_permission on the iPhone
- Dismissing iOS confirmation dialogs; removing system or protected apps
- Starting Appium for the user; any reset of the phone
- Changing any Android adapter, command or JSON shape
- Dataset skill and agent rules for the iPhone — a different kind of deliverable (a skill and agent guidance, not a tool built from a probe, adapter and router); the horizon 38 shape does not fit it

## Quality gate
None ran (template path). The plan rests on horizon 38 having worked and on the user's review; the user's safety request was applied by editing the plan directly, without a second planning call. Run `review` for an independent read.

## Cost
Agent calls made: 1 (planning).
