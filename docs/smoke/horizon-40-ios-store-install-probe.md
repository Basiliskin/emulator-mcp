# Horizon 40 — iPhone App Store install probe

Date: 2026-10-08
Phone: iPhone 13 Pro (iPhone14,2), iOS 26.7, UDID `00008110-000C65C82132801E`, App Store and system language English
Appium 3.8.0, xcuitest driver 12.15.1
Session capabilities: as in `docs/physical-iphone-setup.md` step 4 (own team id and WebDriverAgent bundle id). Session start 1.51 s.
Every request below was sent by HTTP to the Appium session on this phone: `mobile:` scripts as `POST /session/$SESSION/execute/sync` with body `{"script": "<script>", "args": [<args>]}`, element calls as `POST /session/$SESSION/element` and `.../element/$ID/click`. Elapsed time is wall-clock time of the call (`time.time()` around it). After each page open the page source (`GET /session/$SESSION/source`) was read about 4 s later. Before every open in section A Settings was activated so the effect is visible. Stack traces in error replies are left out.

**App named by the person: Plank, `https://apps.apple.com/us/app/plank/id6753717048` (App Store id `6753717048`, developer OcuNecu, category Health & Fitness, age rating 13+). Free: its page showed the button `AppStore.offerButton[state=get]` labelled `Get` and no price element before the first tap.** The person is signed in to the App Store and was at the phone. Nothing in this run typed a password, changed Require Password, or tapped a price or Buy button; the one tap in this document is on the Get button of the named app (case C1).

Installed user apps before any tap (`mobile: listApps` with `{"applicationType":"User"}`): 54 entries, and the `devicectl device info apps --include-all-apps` listing had 126 lines. The named app was not among them. The 54 bundle ids: `com.adguard.AdguardExtension`, `com.amazon.Amazon`, `com.amazon.echo`, `com.apple.Keynote`, `com.apple.Numbers`, `com.apple.Pages`, `com.apple.clips`, `com.apple.mobilegarageband`, `com.apple.store.Jolly`, `com.bestsecret.BestSecret`, `com.bewith.leadersapp`, `com.burbn.instagram`, `com.cardify.tinder`, `com.dimitrykatz.WebDriverAgentRunner.xctrunner`, `com.facebook.Messenger`, `com.google.Authenticator`, `com.google.Docs`, `com.google.Drive`, `com.google.Gmail`, `com.google.GoogleMobile`, `com.google.Maps`, `com.google.Sheets`, `com.google.Translate`, `com.google.calendar`, `com.google.chrome.ios`, `com.google.photos`, `com.hammerandchisel.discord`, `com.ideas2life.foodymobile`, `com.idenfy.app.verification`, `com.irobot.home`, `com.mapswithme.full`, `com.nosecrets.app`, `com.revolut.revolut`, `com.shazam.Shazam`, `com.spotify.client`, `com.tinyspeck.chatlyio`, `com.tranzmate.tranzmate1`, `com.truesoftware.TrueCallerOther`, `com.tuya.smart`, `com.tuya.smartlife`, `com.ultimake.smartsync`, `com.vivino`, `com.waze.iphone`, `com.woltapp.wolt`, `com.yourcompany.TestWithCustomTabs`, `cy.com.cyta.selfcare`, `cy.com.primetel.MyPrimetel`, `il.co.mizrahi-tefahot.mobilebank`, `mega.ios`, `net.osmand.maps`, `net.whatsapp.WhatsApp`, `ph.telegra.Telegraph`, `ru.yandex.mobile.navigator`, `us.zoom.videomeetings`.

## A. Opening the page (read only, no tap)

| # | Request (`args`) | Appium reply | Elapsed | Page after about 4 s |
|---|---|---|---|---|
| A1 | `mobile: deepLink` `{"url":"itms-apps://apps.apple.com/app/id6753717048"}` | `{"value":null}` | 0.15 s | App Store (`com.apple.AppStore`) on the Plank page; button `AppStore.offerButton[state=get]` label `Get`, visible |
| A1b | same again | `{"value":null}` | 0.11 s | same page, same button |
| A2 | `mobile: deepLink` `{"url":"https://apps.apple.com/app/id6753717048"}` | `{"value":null}` | 0.13 s | same page, same button |
| A3 | `mobile: deepLink` `{"url":"https://apps.apple.com/us/app/plank/id6753717048"}` | `{"value":null}` | 0.11 s | same page, same button |
| A4 | A3 with `"bundleId":"com.apple.AppStore"` added | `{"value":null}` | 0.12 s | same page, same button |
| A5 | `mobile: deepLink` `{"url":"itms-apps://apps.apple.com/app/id0"}` | `{"value":null}` | 0.12 s | App Store shows an alert `App Not Available` ("This app is currently not available in your country or region."). The **previous page's Get button is still in the page source, with `visible="false"`**, under the alert. |
| A6 | `mobile: deepLink` `{"url":"itms-apps://apps.apple.com/app/idabc"}` | `{"value":null}` | 0.12 s | App Store page "Cannot Connect — The page couldn't be loaded. Try again."; no offer button at all |

All four good forms open the same page and none is distinguishable by the reply (`null` every time, including for the failures A5 and A6). Appium never reports a failed page; only the page source does.

## B. Page source quotes

Get (A1, before the tap), verbatim:
`<XCUIElementTypeButton type="XCUIElementTypeButton" name="AppStore.offerButton[state=get]" label="Get" enabled="true" visible="true" accessible="true" x="132" y="171" width="74" height="32" index="5" traits="Button, UpdatesFrequently"/>`

Open (case D1, after the install), verbatim:
`<XCUIElementTypeButton type="XCUIElementTypeButton" name="AppStore.offerButton[state=open]" label="Open" enabled="true" visible="true" accessible="true" x="132" y="171" width="74" height="32" index="5" traits="Button, UpdatesFrequently"/>`

Loading (seen during the install, C1): `name="AppStore.offerButton[state=loading]"`, label `Preparing to download`.

Not seen, because no such page was opened: the cloud (re-download) button, and the price button of a paid app. The only attribute that tells the states apart is the `state=` suffix inside `name`; `label` is `Get`, `Open` or `Preparing to download`, and a price button's name and label were not recorded. The page title is the static text `Plank` (value of an `XCUIElementTypeStaticText`). The button's `visible` attribute matters: after A5 a stale `state=get` button remained with `visible="false"`.

## C. The tap on Get

| # | Request | Appium reply | Elapsed |
|---|---|---|---|
| C0 | `POST /session/$SESSION/element` `{"using":"accessibility id","value":"AppStore.offerButton[state=get]"}` | `{"value":{"element-6066-11e4-a52e-4f735466cecf":"1F020000-0000-0000-A004-000000000000","ELEMENT":"1F020000-0000-0000-A004-000000000000"}}` | 0.23 s |
| C1 | `POST /session/$SESSION/element/1F020000-0000-0000-A004-000000000000/click` `{}` | `{"value":null}` | 0.69 s |

Before C0 the page had been reopened (A1 form, 4 s wait) and checked: title `Plank`, `state=get` button `visible="true"`, no price.

What the phone showed next, polled about every 2 s (page source plus `mobile: listApps`), seconds counted from the click:

| Seconds | Foreground | What the page source showed | New app in `listApps` |
|---|---|---|---|
| 4.1 | `com.apple.AppStore` | button `AppStore.offerButton[state=loading]`, label `Preparing to download` | no |
| 8.0 | `com.apple.springboard` | a sheet: `Plank 13+`, `OcuNecu`, `App`, `Account: <the signed-in Apple ID>` | no |
| 17.2 | `com.apple.springboard` | the same sheet asking `Enter the password for <the signed-in Apple ID> to authorise this transaction.` with buttons `Confirm` and `Forgot Password` | no |
| 130.9 | `com.apple.AppStore` | `state=loading`, `Preparing to download` again | no |
| 140.8 | `com.apple.AppStore` | `state=open`, label `Open` | **yes: `au.com.ocunecu.planker`** |

So one tap on Get does **not** start the install: the phone asks for the Apple ID password. **The person typed it on the phone**; no request in this run typed text. Time from the tap until the app was in `mobile: listApps`: **140.8 s**, of which most was the person's. The password sheet was first seen at 8.0 s and was still up at 17.2 s; the next state change we saw was at 130.9 s, so the time the person took cannot be separated from the download time here. Between the password prompt and the end the app was **not** in `listApps` (no placeholder entry); it appeared only when the page already said Open. Polling: about 2 s sleep plus about 0.4 s of source and list reads per round.

The new bundle id was read as the difference of the `listApps` user-app keys before and after: `au.com.ocunecu.planker` (name `Plank`, version `1.1`), 0.28 s. `devicectl` agreed: its listing differs from the before-listing by that one line. Nothing else was added or removed.

## D. Other cases

| # | Case | Result |
|---|---|---|
| D1 | Already installed app (page reopened with the A1 form after the install) | `{"value":null}` 0.13 s; button `state=open`, label `Open`, visible. Nothing was tapped. The bundle id is not on the page. |
| D2 | Made-up id (`id0`) | See A5. |
| D3 | Non-numeric link (`idabc`) | See A6. |
| D4 | The person declining or ignoring the confirmation | **Not run**: the only app named was installed in C1, and a decline would have left a prompt open on the person's phone; what happens after a decline was not observed. |
| D5 | Appium stopped | **Not run**: stopping Appium would end the server the rest of the work needs; a refused connection is the HTTP client's error and not a reply from the phone. |
| D6 | A paid app's page (price button, cloud button) | **Not run**: no paid app was named, and none was opened. |

## Decisions

- **Link to open:** `itms-apps://apps.apple.com/app/id<digits>` through `mobile: deepLink` with only `url`. The https forms (A2–A4) opened the same page; use the itms form so the App Store always handles it.
- **Failure is only visible in the page source.** `deepLink` replied `null` for a good page, an unavailable app (A5) and an unreachable page (A6). An id the store does not know shows the alert `App Not Available`; an unparseable id shows `Cannot Connect`.
- **How to find Get:** the element whose `name` is exactly `AppStore.offerButton[state=get]`, with `label` `Get` and `visible="true"`, on a page whose title static text is the expected app. A5 shows why visibility and the absence of an alert both matter: a hidden stale Get is still in the tree. `state=open` is Open; `state=loading` is a download in progress. The price and cloud states were not seen: a priced or unrecognised state must be treated as "do not tap", not guessed.
- **What the person must do on the phone:** type the Apple ID password in the sheet that appears after Get (Face ID or the side button did not appear; whether they appear with other settings was not tested). One tap does not install without it.
- **Timing:** 140.8 s from tap to the app in the list, mostly the person's time; the call therefore can exceed the 60 s client limit. The tool should wait at most 50 s, then fail with a message telling the person to confirm on the phone and to call again or check with `app_info`; a call that waits longer risks being cut off by the client. The download itself after the password was not timed on its own.
- **Reading the new bundle id:** diff `mobile: listApps` (`applicationType` `User`) keys before and after the tap. The id is not on the store page, so an app that was already installed (button `Open`) cannot be resolved this way; matching by the listed `CFBundleName` is a guess that was not tested.
- **Replies for the failure rows:** none from Appium (always `{"value":null}`); see the page-source signatures above.
- **Gaps:** no paid-app page and no cloud button seen; decline, ignore and Appium-stopped not run; Face ID or side button confirmation not seen; one app, one iOS version, English only; the time the person took is not separated from the download time; the page title text is the only app identity on the page (the id is not in the source).

## Adapter gaps (phase 2): behaviours built on the probe but never observed

The adapter tests use the probe's Get and Open buttons verbatim and a loading button edited from the Get button. These are asserted without having been seen on the phone:

- **Price page.** The test fixture is the Get button with `state=buy` and label `$1.99`, made up; any visible offer button other than get, open or loading is refused with zero taps, so the real price state name does not matter, but it was not seen (D6).
- **Cloud (re-download) button.** Treated as an unknown state and refused; not seen.
- **Alert and error pages.** The adapter looks for the text `App Not Available` or `Cannot Connect` anywhere in the page source when no offer button is visible; the probe saw the alert and page only as screen text (A5, A6), not the exact page-source element.
- **Page settle time.** The adapter waits `pageSettleMs` after opening the page before reading it, because the previous page's button could otherwise be read; the probe waited 4 s and never read earlier.
- **Tap by coordinates.** The probe tapped through the element click; the adapter taps the centre of the button's `x`, `y`, `width`, `height` through the existing `mobile: tap`. Not run against the phone.
- **Several new apps at once** (for example an update finishing at the same time) fail without an id; this is a decision, not an observation.
- **Bundle ids with a hyphen** are installed but rejected by `AppId`, so the call fails after the install.
- **The page title is not checked**, so a link that opens a different app's page than the id names cannot be told apart.
