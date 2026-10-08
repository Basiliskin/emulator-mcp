# Horizon 37 — iPhone app launch, terminate and query probe

Date: 2026-10-08
Phone: iPhone 13 Pro (iPhone14,2), iOS 26.7, UDID `00008110-000C65C82132801E`
Appium 3.8.0, xcuitest driver 12.15.1
Session capabilities: as in `docs/physical-iphone-setup.md` step 4 (own team id and WebDriverAgent bundle id).
Every request below was sent by `curl` to `POST http://127.0.0.1:4723/session/$SESSION/execute/sync` on this phone, body `{"script": "<script>", "args": [<args>]}`. The elapsed time is wall-clock time of the `curl`, measured with `time.time()` around it. "Foreground afterwards" is the `bundleId` of `mobile: activeAppInfo` and of the root of `GET /session/$SESSION/source`; both always agreed.
Bundle ids used: `com.apple.Preferences` (Settings), `com.apple.mobilesafari` (Safari, only to push Settings to the background), `com.example.notinstalled` (not installed), `il.co.mizrahi-tefahot.mobilebank` (installed, contains a hyphen).

## App state codes (`mobile: queryAppState`)

| Value | Seen when |
|---|---|
| `1` | App not running (after `terminateApp`, and for a bundle id that is not installed) |
| `2` | App in the background (Settings after Safari was activated; also Settings with the screen not locked, see below) |
| `4` | App in the foreground |

Code `3` was not observed.

## A. Settings in the foreground

| # | Request (`args`) | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| A1 | `mobile: launchApp` `{"bundleId":"com.apple.Preferences"}` | `{"value":null}` | 0.10 s | `com.apple.Preferences`, pid 967 (same process) |
| A2 | `mobile: activateApp` same args | `{"value":null}` | 0.08 s | `com.apple.Preferences`, pid 967 |
| A3 | `mobile: queryAppState` same args | `{"value":4}` | 0.08 s | n/a |

## B. "In the background after the home button"

`mobile: pressButton {"name":"home"}` (0.55 s, reply `{"value":null}`) did **not** leave Settings: `activeAppInfo` and the page source still said `com.apple.Preferences`, as already seen in horizon 35. So the home button cannot be used to put an app in the background here; section C does it with another app.

| # | Request | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| B1 | `queryAppState` Settings (after home) | `{"value":4}` | 0.04 s | `com.apple.Preferences` |
| B2 | `launchApp` Settings | `{"value":null}` | 0.10 s | `com.apple.Preferences`, pid 967 |
| B3 | home again, then `activateApp` Settings (B4) | `{"value":null}` | 0.08 s | `com.apple.Preferences`, pid 967 |

## C. Settings really in the background

| # | Request | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| C1 | `activateApp` `{"bundleId":"com.apple.mobilesafari"}` | `{"value":null}` | 1.75 s | `com.apple.mobilesafari`, pid 1011 |
| C2 | `queryAppState` Settings | `{"value":2}` | 0.04 s | Safari |
| C3 | `queryAppState` Safari | `{"value":4}` | 0.04 s | Safari |
| C4 | `launchApp` Settings | `{"value":null}` | 0.20 s | `com.apple.Preferences`, **pid 967 — the same process**: `launchApp` on a backgrounded app brings it forward and does not restart it |
| C5/C6 | Safari again (0.24 s), then `activateApp` Settings | `{"value":null}` | 0.16 s | `com.apple.Preferences`, pid 967 |

## D. Terminate and start again

| # | Request | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| D1 | `mobile: terminateApp` Settings (running) | `{"value":true}` | 1.16 s | `com.apple.springboard` (the home screen), pid 35 |
| D2 | `queryAppState` Settings | `{"value":1}` | 0.05 s | home screen |
| D3 | `terminateApp` Settings (already stopped) | `{"value":false}` | 0.04 s | home screen |
| D4 | `launchApp` Settings (stopped) | `{"value":null}` | 1.24 s | `com.apple.Preferences`, new pid 1028 |
| D5 | `terminateApp` Settings | `{"value":true}` | 1.16 s | home screen |
| D6 | `activateApp` Settings (stopped) | `{"value":null}` | 1.48 s | `com.apple.Preferences`, new pid 1029 — `activateApp` also starts a stopped app |

## E. Bundle id that is not installed (`com.example.notinstalled`)

| # | Request | Appium reply | Elapsed |
|---|---|---|---|
| E1 | `launchApp` | `{"value":{"error":"invalid argument","message":"Error Domain=FBSOpenApplicationServiceErrorDomain Code=4 \"The request to open \"com.example.notinstalled\" failed.\" UserInfo={BSErrorCodeDescription=InvalidRequest, … NSUnderlyingError=… {Error Domain=FBSOpenApplicationErrorDomain Code=4 \"Application info provider (FBSApplicationLibrary) returned nil for \"com.example.notinstalled\"\" UserInfo={BSErrorCodeDescription=NotFound, NSLocalizedFailureReason=Application info provider (FBSApplicationLibrary) returned nil for \"com.example.notinstalled\"}}}"}}` (stacktrace omitted) | 0.07 s |
| E2 | `activateApp` | the same error, request id differs | 0.07 s |
| E3 | `terminateApp` | `{"value":false}` — identical to terminating a stopped app (D3) | 0.04 s |
| E4 | `queryAppState` | `{"value":1}` — identical to a stopped, installed app (D2) | 0.04 s |

Foreground afterwards stayed Settings, unchanged.

## F. Hyphenated bundle id (`il.co.mizrahi-tefahot.mobilebank`, installed)

| # | Request | Appium reply | Elapsed | Foreground afterwards |
|---|---|---|---|---|
| F1 | `queryAppState` (not running) | `{"value":1}` | 0.05 s | n/a |
| F2 | `launchApp` | `{"value":null}` | 1.57 s | `il.co.mizrahi-tefahot.mobilebank`, pid 1030 |
| F3 | `queryAppState` | `{"value":4}` | 0.04 s | same |
| F4 | `terminateApp` | `{"value":true}` | 1.08 s | `com.apple.springboard` |

A hyphen in the bundle id changes nothing.

## G. App details

`mobile: queryAppState` returns only the state code. The command that returns details is **`mobile: listApps`**:

| # | Request | Appium reply | Elapsed |
|---|---|---|---|
| G1 | `mobile: listApps` `{}` (no type) | `{"value":{"<bundleId>": {<Info.plist-style dictionary>}, …}}` — **55 entries, the same as `User`**: without `applicationType` only user-installed apps are listed (sys-only apps such as Settings are missing) | 0.40 s |
| G2 | `listApps` `{"applicationType":"User"}` | 55 entries, ~540 KB | 0.30 s |
| G3 | `listApps` `{"applicationType":"System"}` | 238 entries (includes `com.apple.Preferences`, `com.apple.mobilesafari`) | not timed separately |

The reply is keyed by bundle id; it has no per-app lookup argument, so app details for one id means listing and picking the key. A bundle id that is not installed is simply absent from the map. Fields, from the 55 user apps (all 55 carry each of these) and from the system apps Settings and Safari:

| Field | Meaning | Present |
|---|---|---|
| `CFBundleIdentifier` | bundle id | user and system |
| `CFBundleName` | short name (e.g. `Spotify`) | 55/55 user; Settings, Safari |
| `CFBundleDisplayName` | name on the home screen | 55/55 user; Settings, Safari |
| `CFBundleShortVersionString` | version (e.g. `9.1.88`; Settings `1`, Safari `26.6.2`) | 55/55 user; Settings, Safari |
| `CFBundleVersion` | build (e.g. `918802209`) | 55/55 user; Settings, Safari |
| `ApplicationType` | `User` or `System` | 55/55 user; Settings, Safari |
| `MinimumOSVersion` | e.g. `18.0` | seen on user apps, Settings, Safari |
| `Path` | app bundle location on the phone | Settings, Safari |
| `Entitlements`, `UIDeviceFamily`, `CFBundleURLTypes`, many `NS…UsageDescription` strings, `GroupContainers`, and app-specific keys | Info.plist content | varies per app |

Names can be non-Latin (`CFBundleName` of the bank app is `ניהול חשבון`). The full reply includes values that are private to an app's configuration (for example third-party SDK keys in some Info.plist files), so the server must pick the few fields it reports and must not return the raw dictionary.

Not available from Appium on the phone: app size, install date, whether the app is running (that is `queryAppState`), permissions granted, and any app-internal "main activity" notion.

### Recorded `listApps` replies (2026-10-08, same phone)

One entry each, copied from the real reply and cut to the fields the server reports; the full entries carry the Info.plist content described above. They are the test fixtures in `src/infrastructure/ios/__fixtures__/`.

`mobile: listApps {"applicationType":"User"}`, entry `net.osmand.maps`:

```json
{
  "value": {
    "net.osmand.maps": {
      "CFBundleIdentifier": "net.osmand.maps",
      "CFBundleName": "OsmAnd Maps",
      "CFBundleDisplayName": "OsmAnd Maps",
      "CFBundleShortVersionString": "5.4.3",
      "CFBundleVersion": "5473",
      "ApplicationType": "User",
      "MinimumOSVersion": "18.0"
    }
  }
}
```

`mobile: listApps {"applicationType":"System"}`, entry `com.apple.Preferences`:

```json
{
  "value": {
    "com.apple.Preferences": {
      "CFBundleIdentifier": "com.apple.Preferences",
      "CFBundleName": "Settings",
      "CFBundleDisplayName": "Settings",
      "CFBundleShortVersionString": "1",
      "CFBundleVersion": "1353.6.1",
      "ApplicationType": "System",
      "MinimumOSVersion": "26.7"
    }
  }
}
```

## H. Phone locked

**Not run.** `mobile: lock` replied `{"value":{"error":"unknown error","message":"Error Domain=com.facebook.WebDriverAgent Code=1 \"Timed out while waiting until the screen gets locked\" …}}` after 10.34 s, and `mobile: isLocked` stayed `{"value":false}`, so the phone never locked. `mobile: unlock` then returned `{"value":null}` (0.03 s) and `isLocked` was `false`. The commands sent after the failed lock (`queryAppState` → `2`, `launchApp` → `null`, `terminateApp` → `true`) therefore ran on an **unlocked** phone and are not a locked-phone result. Locking by hand was not tried because the phone is unattended.

## Decisions

- **Launch command: `mobile: launchApp` with `{"bundleId": "<id>"}`.** Reply `{"value":null}`. It starts a stopped app (new process) and brings a backgrounded app forward without restarting it. `activateApp` behaves the same on every case seen, so only `launchApp` is used.
- **Terminate command: `mobile: terminateApp` with `{"bundleId": "<id>"}`.** `{"value":true}` when the app was running (the home screen follows), `{"value":false}` when it was not running.
- **Not-installed signature:** `launchApp` and `activateApp` return an error with `"error":"invalid argument"` whose message contains `Application info provider (FBSApplicationLibrary) returned nil for "<id>"` and `BSErrorCodeDescription=NotFound`. `terminateApp` and `queryAppState` do **not** error for an unknown id: they return `false` and `1`, indistinguishable from an installed, stopped app. To report a missing app on terminate, the server must check the id against `listApps` itself.
- **Not-running signature:** `terminateApp` → `{"value":false}`; `queryAppState` → `{"value":1}`. Neither is an error.
- **What `app_info` can report on the phone:** by `listApps` filtered to the id: bundle id (`CFBundleIdentifier`), name (`CFBundleDisplayName`, falling back to `CFBundleName`), version (`CFBundleShortVersionString`), build (`CFBundleVersion`), type (`ApplicationType`), and, from `queryAppState`, whether it is running (`1` no, `2` background, `4` foreground). Use `applicationType` `User` and `System` explicitly to find a system app. **Gaps:** size, install date, granted permissions, data-container size, and a main-activity equivalent; `Path` exists only for some apps.
- **Cost:** `listApps` is 0.3–0.4 s and ~540 KB for the user apps, so `app_info` should list once per call and pick the key.
- **Hyphenated bundle id:** works without any change (section F).
- **Home button** does not put an app in the background (section B); use another app to test background behaviour.
- **Open point:** the locked-phone behaviour of these commands is unknown (section H, not run).
