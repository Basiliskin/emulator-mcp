# Horizon 38 — open_url on the Physical iPhone

## What and why
Make open_url work on the USB-connected Physical iPhone through Appium, reusing the Android Url rule, the OpenUrl use case and the Appium session, with every Appium reply first recorded by hand on the phone.

Modelled on horizon 37 (`physical-iphone-launch-terminate-app-info`): a hand-run probe first, then one slice across layers. The item was proposed by the skill from the agreed iPhone build order, not requested.

## Order of work
0. Record how the iPhone opens a URL (`ios-open-url-probe`)
1. Open a URL on iPhone (`ios-open-url`)

### Phase 0 — Record how the iPhone opens a URL
**Goal** — Capture, from the real phone, the Appium command that opens a URL, its replies for handled, unhandled, malformed and locked cases, and the foreground app after each, before any code assumes them.
**Why** — Nothing is recorded about opening a URL through Appium on the phone; writing code from a guess is how horizon 33 nearly shipped a wrong mapper, so the real replies are recorded first, as in horizon 37's first phase.
**Changes**
- Start Appium and a session as in docs/physical-iphone-setup.md; confirm the foreground bundle id with the page source as recorded in docs/smoke/horizon-33-ios-page-source-probe.md
- By hand (curl to the session) try the candidate commands for opening https://example.com (mobile: deepLink with and without a bundle id, and any other Appium URL command the driver offers) and record each request body, Appium's reply, the elapsed time and the foreground bundle id read afterwards
- Open one URL per kind: a plain https URL, a URL with query and fragment, a URL with a space-free punctuation set taken from the Url rule, a mailto: or tel: URL, a custom scheme with no handler (for example nohandler://x), a scheme another installed app handles, an empty string and a malformed string; record each reply verbatim and whether iOS showed a confirmation dialog (read from the page source)
- Repeat one https open with the phone locked and record the reply, or mark the case not run with the reason
- Record the longest URL that works and one URL the Url rule refuses but the phone would open (non-ASCII), as gaps
- State at the end, in one Decisions section: the one command for opening a URL; the exact reply signature for a URL nobody handles (or that there is none); which cases need a dialog or silently do nothing; the gaps
**Files** — `docs/smoke/horizon-38-ios-open-url-probe.md (new)`
**How to verify** — Captures come from the phone; Failure cases are covered; Chosen command and gaps are stated — then `npm run check`
**Done when** — docs/smoke/horizon-38-ios-open-url-probe.md exists with, for each URL kind, the request sent, Appium's real reply, elapsed time and the foreground bundle id, plus a Decisions section

### Phase 1 — Open a URL on iPhone
**Goal** — open_url accepts the iPhone's UDID and a URL, opens it through Appium, and reports a no-handler reply as URL_NOT_HANDLED (if the probe shows one) and any other failed command as APP_CONTROL_FAILED.
**Why** — One small slice across layers built on an established pattern: the OpenUrl use case, the Url rule, the UrlOpener port, AppiumSession and the Platform router pattern (horizons 34 to 37) all exist, so the iPhone needs one session method, one adapter, one router, the wiring, the description and a smoke run. It follows the probe, which recorded the exact command and replies.
**Changes**
- Add AppiumSession.openUrl(udid, url), sending exactly the request the probe's Decisions section names, through the same session, lost-session retry and APPIUM_UNAVAILABLE path as the other methods; the reply matching the probe's no-handler signature throws URL_NOT_HANDLED (skip this branch if the probe found none); every other failed reply throws APP_CONTROL_FAILED; APPIUM_UNAVAILABLE propagates unchanged; existing session requests stay byte-identical
- Add IosUrlOpener (implements UrlOpener): passes device.address and the Url to AppiumSession.openUrl; depends on a small interface, not on the concrete AppiumSession
- Add PlatformUrlOpener: a Physical Device (isPhysical) goes to IosUrlOpener, every other device to AndroidUrlOpener
- main.ts: build OpenUrl with [catalog, iosCatalog] and the platform opener (the OpenUrl construction and the new opener line only; declare the opener below appiumSession, as the typecheck failure in horizon 37 showed); leave every other use case unchanged
- Rewrite OPEN_URL_DESCRIPTION in url-tools.ts: Android and iPhone, state the probe's gaps (dialogs, schemes that do nothing, non-ASCII refused), add APPIUM_UNAVAILABLE and APP_CONTROL_FAILED to its errors; update SERVER_INSTRUCTIONS line 12 so the iPhone list includes open_url and keep the text under 1500 characters; update the tool-definitions.test.ts keywords; add the open_url step to docs/physical-iphone-setup.md
- Tests: the request body equals the probe's; the no-handler reply gives exactly URL_NOT_HANDLED, an unknown error reply gives exactly APP_CONTROL_FAILED, APPIUM_UNAVAILABLE passes through, a lost session is retried once; the Android opener is never called for a phone and IosUrlOpener never for Android (calls equal []), in both directions, asserting the returned value from the chosen side
- Run the smoke on the phone: open an https URL, a URL with query and fragment, a no-handler scheme, an empty-after-rule refusal, then with Appium down; write each case as ran with timing, the returned JSON or error code and the foreground bundle id afterwards, or not run with the reason
**Files** — `src/infrastructure/ios/appium-session.ts`, `src/infrastructure/ios/appium-session.test.ts`, `src/infrastructure/ios/ios-url-opener.ts (new)`, `src/infrastructure/ios/ios-url-opener.test.ts (new)`, `src/infrastructure/url/platform-url-opener.ts (new)`, `src/infrastructure/url/platform-url-opener.test.ts (new)`, `src/interface/main.ts`, `src/interface/mcp/url-tools.ts`, `src/interface/mcp/server-instructions.ts`, `src/interface/mcp/tool-definitions.test.ts`, `docs/physical-iphone-setup.md`, `docs/smoke/horizon-38-physical-iphone-open-url-smoke.md (new)`
**How to verify** — Android open_url unchanged; Request and replies match the probe; Layers and wiring are narrow; The smoke document is honest — then `npm run check`
**Done when** — open_url with the iPhone's UDID opens the URL and returns { url }; a URL nobody handles gives URL_NOT_HANDLED (or APP_CONTROL_FAILED if the probe found no distinct reply); Android answers are unchanged; the smoke document records a real run or states it was not run

## Out of scope
- app_uninstall on the iPhone (later horizon in the agreed order)
- Dataset skill and agent rules for the iPhone (later horizon in the agreed order)
- Dismissing or answering iOS confirmation dialogs
- Loosening the Url rule for non-ASCII or very long URLs on the iPhone
- Choosing which browser or app opens an http URL; reading the foreground app inside the Tool
- app_install, app_clear_data and set_permission on the iPhone (already refused with UNSUPPORTED_ON_PHYSICAL_DEVICE)
- Starting Appium for the user; any reset of the phone
- Changing any Android adapter, Android command or Android JSON shape
- app_uninstall on the iPhone — held for a later horizon in the agreed order
- Dataset skill and agent rules for the iPhone — held for a later horizon in the agreed order
- Loosening the Url rule for non-ASCII URLs on the iPhone — would reopen the Url rule decided in horizon 20 and needs its own decision
- Dismissing iOS confirmation dialogs for non-http schemes — a new behaviour of the outside world; recorded as a gap by the probe, not built

## Quality gate
None ran (template path, `plan --like`). Quality rests on horizon 37 having worked and on the user's confirmation on 2026-10-08. `review` mode is available for an independent read.

## Cost
1 Agent call (sonnet).
