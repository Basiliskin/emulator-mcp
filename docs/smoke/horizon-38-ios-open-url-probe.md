# Horizon 38 — iPhone open URL probe

Date: 2026-10-08
Phone: iPhone 13 Pro (iPhone14,2), iOS 26.7, UDID `00008110-000C65C82132801E`
Appium 3.8.0, xcuitest driver 12.15.1
Session capabilities: as in `docs/physical-iphone-setup.md` step 4 (own team id and WebDriverAgent bundle id).
Every request below was sent to `POST http://127.0.0.1:4723/session/$SESSION/execute/sync` on this phone, body `{"script": "mobile: deepLink", "args": [<args>]}`, unless the row says otherwise. The elapsed time is wall-clock time of the HTTP call, measured with `time.time()` around it. Before every case Settings (`com.apple.Preferences`) was activated so the effect of the open is visible. "Foreground afterwards" is the `bundleId` of `mobile: activeAppInfo` read about 2 s after the reply; a page source read at the same moment showed the same app, or `com.apple.springboard` with the dialog listed in the row. Stack traces in error replies are left out; every other character is verbatim.
Default browser on this phone: Chrome (`com.google.chrome.ios`).

## Commands tried

| # | Request | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| A0 | `mobile: deepLink` `{"url":"https://example.com"}` | `{"value":null}` | 0.12 s | `com.google.chrome.ios` (the default browser, not Safari) |
| A1 | `mobile: deepLink` `{"url":"https://example.com","bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 0.13 s | `com.apple.mobilesafari` |
| A2 | `POST /session/$SESSION/url` `{"url":"https://example.com"}` | `{"value":null}` | 0.15 s | `com.google.chrome.ios` (same as A0) |
| A3 | `mobile: openUrl` `{"url":"https://example.com"}` | `{"value":{"error":"unknown method","message":"Method is not implemented","stacktrace":…}}` | 0.01 s | `com.apple.Preferences` (unchanged) |

## B. One URL per kind (`mobile: deepLink`, `args` shown)

| # | Args | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| B1 | `{"url":"https://example.com","bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 0.13 s | `com.apple.mobilesafari` |
| B2 | `{"url":"https://example.com/a?b=1&c=%20x#frag!$'()*+,;=:@","bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 0.13 s | `com.apple.mobilesafari` |
| B3 | `{"url":"https://example.com"}` | `{"value":null}` | 0.13 s | `com.google.chrome.ios` |
| B4 | `{"url":"mailto:test@example.com"}` | `{"value":null}` | 0.12 s | `com.apple.springboard` with Mail in the app switcher and a system alert "Enter the Google password for “sergeikacy@gmail.com” in Settings." (an alert Mail raises for an existing account, not a confirmation for the URL); a control read with no URL, run just before, showed Settings and no alert |
| B5 | `{"url":"tel:+15555550100"}` | `{"value":null}` | 0.11 s | `com.apple.springboard` with a dialog "Call +1 (555) 555-0100" and a Cancel button; the dialog was cancelled, no call was placed |
| B6 | `{"url":"nohandler://x"}` | `{"value":{"error":"unknown error","message":"Error Domain=LSApplicationWorkspaceErrorDomain Code=115 \"(null)\" UserInfo={_LSFile=LSDOpenService.mm, _LSLine=282, _LSFunction=-[_LSDOpenClient openURL:fileHandle:options:completionHandler:]}","stacktrace":…}}` | 0.11 s | `com.apple.InCallService` in this run (left over from B5's call screen); in a rerun (D4 below) `com.apple.Preferences`, unchanged |
| B7 | `{"url":"nohandler://x","bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 0.13 s | `com.apple.mobilesafari` — Safari was brought forward and no error was returned for a URL nobody handles |
| B8 | `{"url":"maps://?q=test"}` | `{"value":null}` | 0.12 s | `com.apple.Maps` |
| B9 | `{"url":"prefs:root=General"}` | `{"value":{"error":"unknown error","message":"Error Domain=LSApplicationWorkspaceErrorDomain Code=115 \"(null)\" UserInfo={_LSFile=LSDOpenService.mm, _LSLine=282, _LSFunction=-[_LSDOpenClient openURL:fileHandle:options:completionHandler:]}","stacktrace":…}}` | 0.11 s | `com.apple.Preferences` (it was already in front, so nothing proves what the scheme did) |
| B10 | `{"url":""}` | `{"value":{"error":"unknown error","message":"Error Domain=NSOSStatusErrorDomain Code=-50 \"invalid input parameters\" UserInfo={_LSLine=288, _LSFunction=-[_LSDOpenClient openURL:fileHandle:options:completionHandler:], _LSFile=LSDOpenService.mm, NSDebugDescription=invalid input parameters}","stacktrace":…}}` | 0.11 s | `com.apple.Preferences` |
| B11 | `{"url":"not a url"}` | the same `NSOSStatusErrorDomain Code=-50 "invalid input parameters"` message as B10 | 0.13 s | `com.apple.Preferences` |
| B12 | `{"url":"http://"}` | `{"value":null}` | 0.12 s | `com.google.chrome.ios` (opened, shows nothing useful) |
| B13 | `{"url":"https://example.com","bundleId":"com.example.notinstalled"}` | `{"value":{"error":"unknown error","message":"Error Domain=FBSOpenApplicationServiceErrorDomain Code=4 \"The request to open \"com.example.notinstalled\" failed.\" UserInfo={NSLocalizedDescription=The request to open \"com.example.notinstalled\" failed., NSUnderlyingError=0x151532a00 {Error Domain=FBSOpenApplicationErrorDomain Code=4 \"Application info provider (FBSApplicationLibrary) returned nil for \"com.example.notinstalled\"\" UserInfo={BSErrorCodeDescription=NotFound, NSLocalizedFailureReason=Application info provider (FBSApplicationLibrary) returned nil for \"com.example.notinstalled\"}}, FBSOpenApplicationRequestID=0xc648, BSErrorCodeDescription=InvalidRequest}","stacktrace":…}}` | 0.13 s | `com.apple.Preferences` (unchanged) |
| B14 | `{"url":"https://пример.рф/","bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 0.12 s | `com.apple.mobilesafari` |
| B15 | `https://example.com/` + 2020 `a` (2040 characters), Safari | `{"value":null}` | 0.12 s | `com.apple.mobilesafari` |
| B16 | `https://example.com/` + 8000 `a` (8020 characters), Safari | `{"value":null}` | 0.12 s | `com.apple.mobilesafari` |
| B17 | `{"url":"https://example.com/with space","bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 0.12 s | `com.apple.mobilesafari` |
| B18 | `{"url":"javascript:alert(1)","bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 0.12 s | `com.apple.mobilesafari` |

## D. Rerun of the dialog and no-handler cases from Settings

| # | Args | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| D1 | `mailto:test@example.com` | `{"value":null}` | 0.14 s | `com.apple.springboard`, same Mail account alert as B4 (`GET alert/text` returned it) |
| D2 | `tel:+15555550100` | `{"value":null}` | 0.12 s | `com.apple.springboard`, dialog "Call +1 (555) 555-0100" / Cancel; `GET alert/text` returned an empty string, so the dialog is found only in the page source |
| D3 | `maps://?q=test` | `{"value":null}` | 0.11 s | `com.apple.Maps`, no dialog |
| D4 | `nohandler://x` | the same `LSApplicationWorkspaceErrorDomain Code=115 "(null)"` message as B6 | 0.11 s | `com.apple.Preferences`, no dialog |

## E. Locked phone

Not run. `mobile: lock` was sent with Settings in front and answered, after 10.29 s, `{"value":{"error":"unknown error","message":"Error Domain=com.facebook.WebDriverAgent Code=1 \"Timed out while waiting until the screen gets locked\" UserInfo={NSLocalizedDescription=Timed out while waiting until the screen gets locked}","stacktrace":…}}`; `mobile: isLocked` then said `{"value":false}`. The phone never locked, and pressing its power button by hand was not an option here. The two opens sent anyway (Safari 0.11 s, default browser 0.82 s) both answered `{"value":null}` on an unlocked phone and so say nothing about a locked one. A locked-phone reply is a gap.

## Gaps

- Locked phone: not run, reason in section E.
- Non-ASCII (B14) and a space inside the URL (B17) are opened by the phone although the Url rule refuses them.
- Length: 2040 and 8020 characters both opened; no upper limit was found, the Url rule's 2048 is tighter than the phone.
- Without `bundleId` the default browser (Chrome here) opens https, so the same call lands in a different app on a phone with another default. With Safari's id it is always Safari.
- `nohandler://x` is refused only when no `bundleId` is given (B6, D4); with a `bundleId` the call answers `null` and brings that app forward (B7).
- `prefs:root=General` is refused (B9) like a scheme nobody handles, even though Settings exists.
- `mailto:` and `tel:` answer `null` and then show a system surface: `tel:` a "Call … / Cancel" dialog (needs a person to tap, reply carries nothing); `mailto:` Mail, whose own account alert was on screen here.
- `javascript:alert(1)` (B18) answers `null` and leaves Safari in front; whether the script ran was not checked.
- `http://` (B12) answers `null` although it is no usable address.
- An empty and a malformed string give the same `-50 invalid input parameters` message as each other (B10, B11).
- `GET alert/text` cannot read the `tel:` dialog (D2); only the page source shows it.

## Decisions

- **Open command:** `mobile: deepLink` with `{"url": <url>}` through `POST /session/$SESSION/execute/sync`. `mobile: openUrl` does not exist (A3). `POST /url` (A2) behaves like `deepLink` without a bundle id and is not needed.
- **No-handler signature:** the reply is `{"value":{"error":"unknown error","message":"Error Domain=LSApplicationWorkspaceErrorDomain Code=115 \"(null)\" UserInfo={_LSFile=LSDOpenService.mm, …}"}}`. Match on `LSApplicationWorkspaceErrorDomain Code=115`. It is the same for `nohandler://x` and for `prefs:root=General`, so it means "no handler for this scheme", and only when `bundleId` is not sent.
- **Invalid-input signature:** `NSOSStatusErrorDomain Code=-50 "invalid input parameters"` for an empty string and for `not a url`.
- **Silent or dialog cases:** `tel:` shows a "Call" dialog that waits for a tap; `mailto:` opens Mail; a custom scheme with a `bundleId` answers `null`.
- **Time:** every open answers in 0.1 to 0.15 s (0.82 s once, with the default browser on the unlocked phone, section E); no case waited for the app to finish loading.
- **Gaps:** as listed above, the locked phone first.
