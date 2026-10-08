# Horizon 39 — iPhone app removal probe

Date: 2026-10-08
Phone: iPhone 13 Pro (iPhone14,2), iOS 26.7, UDID `00008110-000C65C82132801E`
Appium 3.8.0, xcuitest driver 12.15.1
Session capabilities: as in `docs/physical-iphone-setup.md` step 4 (own team id and WebDriverAgent bundle id).
**Throwaway app: `dk.bodot.plankfree` (Plank), named by the person.** It was the only installed app a removal was ever sent for.

Every request below was sent by HTTP to the Appium session on this phone: `mobile:` scripts as `POST /session/$SESSION/execute/sync` with body `{"script": "<script>", "args": [<args>]}`, the legacy route as shown. The elapsed time is wall-clock time of the call (`time.time()` around it). About 2 s after each reply the next three were read: `mobile: queryAppState` of Plank (1 = not running, also the answer for an app that is not installed), whether Plank is in `xcrun devicectl device info apps --include-all-apps`, and the root `bundleId` and any `XCUIElementTypeAlert` in `GET /session/$SESSION/source`. Stack traces in error replies are left out; every other character is verbatim.

## Installed apps before the run

`xcrun devicectl device info apps --device 00008110-000C65C82132801E --include-all-apps` listed 125 entries (Apple built-ins included) before any removal; Plank was among them (`Plank  dk.bodot.plankfree  5.4`). Bundle ids:

`com.adguard.AdguardExtension`, `com.amazon.Amazon`, `com.amazon.echo`, `com.apple.ActivityMessagesApp`, `com.apple.Animoji.StickersApp`, `com.apple.AppStore`, `com.apple.BluetoothUIService`, `com.apple.Bridge`, `com.apple.CarPlayApp`, `com.apple.DeviceOMatic`, `com.apple.DocumentsApp`, `com.apple.EscrowSecurityAlert`, `com.apple.FTMInternal`, `com.apple.Fitness`, `com.apple.HangHUD`, `com.apple.Health`, `com.apple.Home`, `com.apple.Jellyfish`, `com.apple.Keynote`, `com.apple.Magnifier`, `com.apple.Maps`, `com.apple.MobileAddressBook`, `com.apple.MobileSMS`, `com.apple.MobileStore`, `com.apple.Music`, `com.apple.Numbers`, `com.apple.Pages`, `com.apple.Passbook`, `com.apple.Passwords`, `com.apple.Preferences`, `com.apple.Preview`, `com.apple.PreviewShell`, `com.apple.ShortcutsActions`, `com.apple.Stickers.UserGenerated`, `com.apple.SystemIntents`, `com.apple.Translate`, `com.apple.VoiceMemos`, `com.apple.VoiceOverTouch`, `com.apple.appleseed.FeedbackAssistant`, `com.apple.assistivetouchd`, `com.apple.calculator`, `com.apple.camera`, `com.apple.clips`, `com.apple.commandandcontrol`, `com.apple.compass`, `com.apple.facetime`, `com.apple.findmy`, `com.apple.freeform`, `com.apple.fullkeyboardaccess`, `com.apple.games`, `com.apple.iBooks`, `com.apple.icloud.apps.messages.business`, `com.apple.journal`, `com.apple.livetranscriptionui`, `com.apple.measure`, `com.apple.mobilecal`, `com.apple.mobilegarageband`, `com.apple.mobilemail`, `com.apple.mobilenotes`, `com.apple.mobilephone`, `com.apple.mobilesafari`, `com.apple.mobileslideshow`, `com.apple.mobiletimer`, `com.apple.news`, `com.apple.podcasts`, `com.apple.reminders`, `com.apple.screensharingserver`, `com.apple.shortcuts`, `com.apple.sidecar`, `com.apple.siri.parsec.HashtagImagesApp`, `com.apple.smsFilter`, `com.apple.springboard`, `com.apple.stocks`, `com.apple.store.Jolly`, `com.apple.tips`, `com.apple.tv`, `com.apple.weather`, `com.apple.webapp`, `com.bestsecret.BestSecret`, `com.bewith.leadersapp`, `com.burbn.instagram`, `com.cardify.tinder`, `com.dimitrykatz.WebDriverAgentRunner.xctrunner`, `com.facebook.Messenger`, `com.google.Authenticator`, `com.google.Docs`, `com.google.Drive`, `com.google.Gmail`, `com.google.GoogleMobile`, `com.google.Maps`, `com.google.Sheets`, `com.google.Translate`, `com.google.calendar`, `com.google.chrome.ios`, `com.google.photos`, `com.hammerandchisel.discord`, `com.ideas2life.foodymobile`, `com.idenfy.app.verification`, `com.irobot.home`, `com.mapswithme.full`, `com.nosecrets.app`, `com.revolut.revolut`, `com.shazam.Shazam`, `com.spotify.client`, `com.tinyspeck.chatlyio`, `com.tranzmate.tranzmate1`, `com.truesoftware.TrueCallerOther`, `com.tuya.smart`, `com.tuya.smartlife`, `com.ultimake.smartsync`, `com.vivino`, `com.waze.iphone`, `com.woltapp.wolt`, `com.yourcompany.TestWithCustomTabs`, `cy.com.cyta.selfcare`, `cy.com.primetel.MyPrimetel`, `dk.bodot.plankfree`, `il.co.mizrahi-tefahot.mobilebank`, `mega.ios`, `net.osmand.maps`, `net.whatsapp.WhatsApp`, `ph.telegra.Telegraph`, `ru.yandex.mobile.navigator`, `us.zoom.videomeetings`

In the After column, "listed" means Plank in that `devicectl` listing. After the run the full listing differs by exactly one line: `dk.bodot.plankfree` is gone. Nothing else changed.

## Cases run

| # | Request | Appium reply | Elapsed | After |
|---|---|---|---|---|
| A1 never-installed `com.example.emulatormcp.notinstalled` | `mobile: removeApp` `{"bundleId": "com.example.emulatormcp.notinstalled"}` | `{"value": true}` | 0.32 s | state 1; still listed; foreground `com.apple.springboard` |
| A2 other candidate, never-installed id | `mobile: uninstallApp` `{"bundleId": "com.example.emulatormcp.notinstalled"}` | `{"value": {"error": "unknown method", "message": "Method is not implemented"}}` | 0.0 s | state 1; still listed; foreground `com.apple.springboard` |
| A3 legacy route, never-installed id | `POST /session/$SESSION/appium/device/remove_app` `{"bundleId": "com.example.emulatormcp.notinstalled"}` | `{"value": true}` | 0.22 s | state 1; still listed; foreground `com.apple.springboard` |
| B1 present throwaway | `mobile: removeApp` `{"bundleId": "dk.bodot.plankfree"}` | `{"value": true}` | 0.37 s | state 1; not listed; foreground `com.apple.springboard` |
| B2 same app again (absent) | `mobile: removeApp` `{"bundleId": "dk.bodot.plankfree"}` | `{"value": true}` | 0.22 s | state 1; not listed; foreground `com.apple.springboard` |
| B3 other candidate, absent app | `mobile: uninstallApp` `{"bundleId": "dk.bodot.plankfree"}` | `{"value": {"error": "unknown method", "message": "Method is not implemented"}}` | 0.0 s | state 1; not listed; foreground `com.apple.springboard` |
| B4 legacy route, absent app | `POST /session/$SESSION/appium/device/remove_app` `{"bundleId": "dk.bodot.plankfree"}` | `{"value": true}` | 0.17 s | state 1; not listed; foreground `com.apple.springboard` |
| B5 empty string | `mobile: removeApp` `{"bundleId": ""}` | `{"value": true}` | 0.18 s | state 1; not listed; foreground `com.apple.springboard` |
| B6 malformed id | `mobile: removeApp` `{"bundleId": "not a bundle id!!"}` | `{"value": true}` | 0.16 s | state 1; not listed; foreground `com.apple.springboard` |
| B7 no `bundleId` argument | `mobile: removeApp` `{}` | `{"value": {"error": "invalid argument", "message": "The following required parameter is missing: [\"bundleId\"]\nKnown required parameters are: [\"bundleId\"]\nYou have provided none"}}` | 0.0 s | state 1; not listed; foreground `com.apple.springboard` |

No alert or confirmation dialog appeared in any case: every page source read 2 s after the call was the home screen (`com.apple.springboard`) with no `XCUIElementTypeAlert`. The app was not running before the removal (state 1), so the case "removing a running app" was not run.

One more read, not a removal: `mobile: listApps` with `{}` returned a map keyed by bundle id (0.33 s); `dk.bodot.plankfree` is not in it and `net.whatsapp.WhatsApp` is, so the list can be read through Appium instead of `devicectl`.

## Not run

| Case | Why |
|---|---|
| A protected / system app | Not run — deliberately, to protect the phone. No request was sent. |
| Appium stopped | Not run: stopping Appium would end the server the rest of the session needs; a refused connection is the HTTP client's error and not a reply from the phone. |
| A running app | Not run: Plank was not running. |

## Decisions

- **The command for removing an app is `mobile: removeApp` with `{"bundleId": "<id>"}`** (`POST /session/$SESSION/execute/sync`). `mobile: uninstallApp` does not exist (`unknown method`). The legacy route `/appium/device/remove_app` behaves the same but is not used.
- **There is no absent-app signature.** Removing an app that is not installed (B2), a never-installed id (A1), an empty string (B5) and a malformed id (B6) all reply `{"value": true}`, exactly as a real removal does (B1). Only a missing `bundleId` is rejected (`invalid argument`, B7).
- **A success reply does not prove the removal.** `true` came back for five calls that removed nothing. The removal is proved only by the app's absence from the app listing afterwards (B1: `devicectl` listed Plank before and not after; `mobile: listApps` read after the run also lacks it, but it was not read before, so its before/after change is not shown). `queryAppState` is not usable for this: it answers 1 for a removed app and for an app that is not running.
- Removal takes about 0.2–0.4 s and needs no confirmation tap.
- Gaps: protected apps were not tried, so what the phone replies for them is unknown; an empty or malformed id is accepted silently, so a tool must validate the id itself; no running-app case; no Appium-stopped case; one phone, one iOS version.
