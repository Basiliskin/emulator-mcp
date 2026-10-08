# Horizon 40 — install a free App Store app on the iPhone

Adds `app_install_from_store`: given a numeric App Store id or an apps.apple.com link, the server opens the app's page on the iPhone, taps Get for a free app, waits while **you** confirm on the phone, and returns the installed bundle id. Paid apps are refused without a tap. The tool never types a password or changes Require Password. The Android `.apk` `app_install` stays refused on the phone.

Modelled on horizon 39 (probe on the real phone first, then code built only on what the probe recorded).

## Phase 1 — Record how the iPhone installs a store app

**Goal.** Capture, from the real phone and one free app the person names, the App Store page source, the Get tap, what the phone asks for as confirmation, and the time until the app appears in mobile: listApps, before any code assumes them.

**Why.** Nothing is recorded about the App Store page through Appium on the phone; writing code from a guess is how horizon 33 nearly shipped a wrong mapper, so the real captures are recorded first, as in horizons 37 to 39. This touches one free app the person names and never a paid app. One small slice built on an established pattern.

**Changes.**
- Safety first: ask the person to name one free app (App Store id and name) and to be at the phone; write the id, name and 'free (no price shown)' at the top of the document, list the installed apps (mobile: listApps, User) before any tap, and state that nothing here types a password, changes Require Password or taps a price or Buy button. If the page shows a price or Buy, stop and record it as a refused case with no tap
- Start Appium and a session as in docs/physical-iphone-setup.md
- By hand (curl to the session, as in docs/smoke/horizon-38-ios-open-url-probe.md) open the page with mobile: deepLink using itms-apps://apps.apple.com/app/id<n> and again with https://apps.apple.com/app/id<n> (and the https form with an app name segment and country code); record each request body, Appium's reply verbatim, elapsed time, and the page source after the page settled
- Read the page source and record, verbatim, the element for the primary button in each state the phone shows: Get, the cloud (re-download) button, Open, and a price button (if a paid app's page is only viewed, never tapped); record the attributes that identify it (type, name, label, value, coordinates) and the ones that would not match a text search
- Tap Get on the named free app (by element or coordinates, whichever the probe shows works); record what the phone shows next from the page source and screenshot (Face ID, side button, password prompt, or none), whether one tap starts the install, and that the person completed the confirmation on the phone
- Poll mobile: listApps (User) after the tap and record seconds until the new bundle id appears, the bundle id, and the intermediate states (for example an entry missing or a downloading placeholder); measure at least the time of one full install
- Record, one row each: both link forms; an already-installed app (Open button); a made-up id (id0) and a non-numeric link; the person declining or ignoring the confirmation (what the page and app list show after a wait); the Appium-stopped case, or not run with the reason
- State at the end, in one Decisions section: the link form to open; how to find the Get button and how to tell Get, cloud, Open and price apart; what the person must do on the phone; whether one tap installs; the measured install times and a timeout recommendation under the 60 s client limit; how to read the new bundle id; the exact replies for the failure rows (or that there is none); the gaps

**Files.**
- `docs/smoke/horizon-40-ios-store-install-probe.md (new)`

**How to verify.**
- Only the named free app is tapped (min 9): The named app id, name and the evidence that it was free (page source showing Get, no price) are at the top of the document before the first tap
- Captures come from the phone (min 8): Each case shows the request body and Appium's reply verbatim, with no elided error text
- Chosen approach and gaps are stated (min 7): One link form is named for opening the page, with the others marked as failed or equivalent

**Done when.** docs/smoke/horizon-40-ios-store-install-probe.md exists with, for each case, the request sent, Appium's real reply or page source, elapsed time and the app state afterwards, plus a Decisions section

## Phase 2 — Install a store app through Appium

**Goal.** The domain and application layers accept a Store App Reference and the iPhone adapter opens the page, refuses a priced app before any tap, taps Get, polls the app list until the new app appears or the probe's timeout passes, and returns its bundle id, all built only on what the probe recorded.

**Why.** One small slice across layers built on an established pattern: the AppId rule, AppiumSession, the Ios adapter shape, refuseOnPhysicalDevice and lookUpBootedDevice (horizons 34 to 39) exist. It follows the probe, which recorded the page, the Get element, the confirmation and the timing. The slice is cut from the entry point and the smoke because the adapter, rule, use case and their tests are already about ten files.

**Changes.**
- Add StoreAppReference.parse(input) in the domain: accepts a numeric App Store id or an apps.apple.com link with an id<n> segment (the forms the probe recorded), returns the numeric id and the page URL the probe chose; anything else throws INVALID_ARGUMENT; no I/O
- Add the StoreAppInstaller port (install(device, reference): Promise<AppId>) next to AppInstaller in src/domain/app; the Android .apk AppInstaller port is unchanged
- Add InstallAppFromStore in the application layer: lookUpBootedDevice, refuse a non-physical device with a clear refusal that points to app_install (this tool is iPhone only), parse the reference, call the port, return { app: { id } }; the use case orders: device lookup, then reference validation, as in app_install
- Add the AppiumSession methods the probe's Decisions section needs (open the page through the same mobile: deepLink request shape as openUrl; read the page source with the existing pageSource; tap with the existing tap; list user apps by making the private listApps reachable through a small public method returning bundle ids), through the same session, lost-session retry and APPIUM_UNAVAILABLE path; existing requests stay byte-identical
- Add IosStoreAppInstaller (implements StoreAppInstaller) depending on a small interface, not the concrete AppiumSession: list the user apps before; open the page; read the page source and find the Get button by the exact match the probe recorded; if the primary button shows a price or Buy, throw the code the probe supports without tapping; if it shows Open or the cloud state, give the probe's defined outcome (never tap Buy); tap Get; poll the app list at the probe's interval until exactly one new bundle id appears (the id is returned) or the probe's timeout passes (then a failure whose message tells the person to confirm on the phone); never type text and never touch password or settings; timeout and interval are constructor options set in main.ts (phase 2)
- Tests with a fake session and a fake clock: StoreAppReference accepts each probe-recorded form and rejects empty, non-numeric, id0 and a non-Apple host; the page URL passed to the session equals the probe's; a page source copied verbatim from the probe with Get taps the probe's target and returns the new bundle id; a page source with a price (verbatim or minimally edited from the probe's) throws exactly the asserted code and the fake session records zero taps; Open and cloud states give the probe's outcome with zero taps; no new app by the timeout throws exactly the asserted code; two new ids are handled as the probe decided; APPIUM_UNAVAILABLE propagates unchanged; Android device gets the refusal and the installer calls equal []

**Files.**
- `src/domain/app/store-app-reference.ts (new)`
- `src/domain/app/store-app-reference.test.ts (new)`
- `src/domain/app/store-app-installer.ts (new)`
- `src/application/install-app-from-store.ts (new)`
- `src/application/install-app-from-store.test.ts (new)`
- `src/infrastructure/ios/appium-session.ts`
- `src/infrastructure/ios/appium-session.test.ts`
- `src/infrastructure/ios/ios-store-app-installer.ts (new)`
- `src/infrastructure/ios/ios-store-app-installer.test.ts (new)`

**How to verify.**
- A priced or non-Get page is never tapped (min 9): A test with a price page asserts the thrown code AND that the fake session recorded zero taps
- Polling returns the right bundle id or a clear timeout (min 8): A test with a fake clock asserts the returned bundle id equals the one added between the before and after lists
- Layers are narrow and Android is unchanged (min 8): StoreAppReference has no I/O and no Appium or URL-fetch type; the use case imports no infrastructure; lint rule g1 passes
- Requests and page fixtures match the probe (min 8): A test asserts the open-page request path and body equal the probe's recorded request

**Done when.** InstallAppFromStore with a fake installer returns { app: { id } } for a booted iPhone and refuses an Android device; IosStoreAppInstaller, against fakes built from the probe's captures, taps Get on a free page, refuses a priced page with zero taps, and returns the new bundle id; npm run check passes

## Phase 3 — Expose app_install_from_store on iPhone

**Goal.** app_install_from_store is a Tool wired to the use case and the iPhone adapter, described so agents tell the person to confirm on the phone, and a smoke document records a real install of a free app the person names, or says it was not run.

**Why.** One small slice across layers built on an established pattern: the use case and adapter from the previous phase, defineTool in app-tools.ts, main.ts wiring after appiumSession, SERVER_INSTRUCTIONS and tool-definitions.test.ts all follow horizons 37 to 39. It is cut from the adapter phase because together they exceed about ten files.

**Changes.**
- main.ts: construct IosStoreAppInstaller(appiumSession) with the timeout and polling interval the probe's Decisions section recommends and add installAppFromStore: new InstallAppFromStore([catalog, iosCatalog], storeInstaller) to the use cases, declared below appiumSession; leave every other use case unchanged and installApp untouched
- app-tools.ts: add the app_install_from_store Tool (inputs: device, and one string for the store id or link) with a description that says: iPhone only for free apps; takes a numeric App Store id or an apps.apple.com link; tell the person BEFORE calling that they must confirm the install on the phone (Face ID, side button or password as the probe recorded) because the call waits for it; the tool never types a password and never taps a price or Buy; returns { app: { id } } with the bundle id; the errors the probe supports plus APPIUM_UNAVAILABLE; and that Android uses app_install with an .apk; add one sentence to the app_install description that on the iPhone it is refused and app_install_from_store is the iPhone way (without changing its schema or behaviour)
- server-instructions.ts: add app_install_from_store to the iPhone tool list on the last rule line and keep SERVER_INSTRUCTIONS within 1500 characters (it is 1495 now: measure the length FIRST and cut wording elsewhere rather than a tool name); update the tool-definitions.test.ts keywords; add an app-tools test that the new Tool's description contains the confirm-on-phone and free-only sentences
- docs/physical-iphone-setup.md: add the app_install_from_store step, the signed-in App Store prerequisite and that the person confirms on the phone
- Run the smoke on the phone with one free app the person names and confirms: install it, then call again for the same app (already installed, the probe's outcome), a made-up id, a malformed link, a priced app's id only if the person names one and agrees (expected: refused, no tap), then with Appium down; write each case as ran with timing, returned JSON or error code and app list state afterwards, or not run with the reason. If the phone, the sign-in or the person's confirmation is unavailable, write 'not run' with that reason; never fill a case from the probe

**Files.**
- `src/interface/main.ts`
- `src/interface/mcp/app-tools.ts`
- `src/interface/mcp/server-instructions.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `src/interface/mcp/app-tools.test.ts (new)`
- `docs/physical-iphone-setup.md`
- `docs/smoke/horizon-40-physical-iphone-store-install-smoke.md (new)`

**How to verify.**
- Wiring is narrow and Android is unchanged (min 8): The main.ts diff touches only the new installer and the new use case line, declared after appiumSession; installApp still receives its existing installer
- The description tells agents about confirmation and refusals (min 8): A test asserts the description contains the instruction to tell the person to confirm on the phone before calling
- Instructions stay within 1500 characters (min 8): tool-definitions.test.ts asserts SERVER_INSTRUCTIONS.length is at most 1500
- The smoke document is honest and safe (min 8): Each ran case gives the call, measured elapsed time, returned JSON or error code verbatim and the app list state afterwards

**Done when.** app_install_from_store with the iPhone's UDID and a store id returns { app: { id } } after the person confirms; a priced app is refused without a tap; app_install on the phone is still refused; Android answers are unchanged; the smoke document records a real run or states it was not run

## Out of scope
- Paid apps, in-app purchases, subscriptions; tapping a price or Buy button
- Typing, storing or bypassing an Apple ID password; changing the Require Password setting; dismissing the confirmation for the person
- Android app_install (.apk) on the iPhone: it stays refused with UNSUPPORTED_ON_PHYSICAL_DEVICE
- Searching the App Store by name; updating or re-downloading apps; iOS TestFlight or enterprise installs
- Dataset skill and agent rules for the iPhone
- Starting Appium for the user; any reset of the phone
- Changing any Android adapter, command or JSON shape
- Paid apps, in-app purchases and subscriptions — a different, financially risky behaviour the user excluded; the tool refuses a priced app without tapping
- Searching the App Store by name and updating or re-downloading apps — not requested and nothing about the search UI is recorded
- Dataset skill and agent rules for the iPhone — a different kind of deliverable (a skill and agent guidance); the horizon 39 shape does not fit it

## Quality gate

None ran (template path, confirmed by the user on 2026-10-08). The plan rests on horizon 39 having worked and on that confirmation; `review` mode can give an independent read before executing.

## Needs from you

Phase 1 needs you at the phone, the App Store signed in, and one free app you name (App Store id and name). You confirm the install on the phone yourself.

## Cost

1 Agent call (template planning).
