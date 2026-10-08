# Horizon 35 — iPhone typing and button probe

Date: 2026-10-08
Phone: iPhone 13 Pro (iPhone14,2), iOS 26.7
Appium 3.8.0, xcuitest driver 12.15.1
Session capabilities: as in `docs/physical-iphone-setup.md` step 4 (own team id and WebDriverAgent bundle id).
Every request below was sent by `curl` to `http://127.0.0.1:4723/session/$SESSION/…` on this phone. The field value is read back with `GET /element/$E/attribute/value` (the same value `ui_dump` shows for the field). `$E` is the Settings `XCUIElementTypeSearchField`.

## Typing

| # | Request | Appium reply | Field value read back |
|---|---|---|---|
| 1 | `POST execute/sync {"script":"mobile: keys","args":[{"keys":["A","b"]}]}` before the field was clicked | `{"value":null}` | n/a: field showed `Search` (placeholder); nothing visible was typed |
| 2 | `POST element/$E/click {}` | `{"value":null}` | keyboard up |
| 3 | `mobile: keys` with `{"keys":["A","b","1"," ","@"]}` | `{"value":null}` | `Ab1 @` |
| 4 | `mobile: keys` with `{"keys":["é","日","本"," ","✓"]}` | `{"value":null}` | `Ab1 @ ` — only the space arrived; `é`, `日`, `本`, `✓` were dropped **with no error** |
| 5 | `POST element/$E/value {"text":"Zz","value":["Z","z"]}` | `{"value":null}` | `Ab1 @ Zz` (appends) |
| 6 | `POST element/$E/clear {}` | `{"value":null}` | `Search` (empty) |
| 7 | `POST element/$E/value {"text":"é日本 ✓"}` | `{"value":null}` | `é日本 ✓` |
| 8 | `mobile: keys` with `{"keys":["é日本 ✓"]}` | `{"value":{"error":"unknown error","message":"Input key 'é日本 ✓' is too long (5 characters). Use XCUIElement.typeText for strings with more than 1 character."…}}` | unchanged |
| 9 | `POST element/$E/value {"text":"Ab1 @"}` after `clear` | `{"value":null}` | `Ab1 @` |

### No field focused

- Fresh Settings (terminate + activate), field found but **not** clicked, `POST element/$E/value {"text":"Ab1 @"}`: reply `{"value":null}` and the value became `Ab1 @`. Appium focuses the element itself, so "no focus" is not an error for this command.
- **True no-keyboard case (second session, same day).** Settings was terminated (`mobile: terminateApp` → `{"value":true}`); the page source then had `bundleId="com.apple.springboard"` and 0 `XCUIElementTypeKeyboard` elements. Then:
  - `POST execute/sync {"script":"mobile: keys","args":[{"keys":["Q"]}]}` → `{"value":null}`. No error, nothing to type into: Appium reports success for typing with nothing focused.
  - `POST element/$E/value {"text":"x"}` with the now-gone search field element → `{"value":{"error":"stale element reference","message":"The previously found element \"\"Search\" SearchField\" is not present in the current view anymore. Make sure the application UI has the expected state. Original error: Application com.apple.Preferences is not running", …}}` (HTTP 404).
  - `POST element/$E/click {}` and `GET element/$E/attribute/value` on the same id → `{"value":{"error":"stale element reference","message":"The element identified by \"73000000-0000-0000-C403-000000000000\" is either not present or it has expired from the internal cache. Try to find it again", …}}`.
- Earlier runs on Settings with a keyboard still up: `mobile: keys {"keys":["Q"]}` → `{"value":null}` and `Q` was typed (screenshot showed `Ab1 @QQxaQ`); `POST keys {"value":["a"]}` → `{"value":null}` and also typed. These are not no-focus cases, because the keyboard was up.
- So: typing with no keyboard and no element is **silently accepted** by `mobile: keys`; a missing element gives `stale element reference`. Phase 3 must find the field element first and map a failure to look it up, or a `stale element reference`, to `INPUT_FAILED`.

## Buttons

| Request (`POST execute/sync`) | Reply | What the phone did |
|---|---|---|
| `{"script":"mobile: pressButton","args":[{"name":"home"}]}` | `{"value":null}` | Nothing observed: with Settings and its keyboard up, `activeAppInfo` and a screenshot 2 s later still showed Settings with the keyboard. Run twice. Not verified from the home screen. |
| `{"name":"volumeUp"}` | `{"value":null}` | No visible change (no HUD captured) |
| `{"name":"volumeDown"}` | `{"value":null}` | No visible change (no HUD captured) |
| `{"name":"power"}` | `{"value":{"error":"unknown error","message":"Error Domain=com.facebook.WebDriverAgent Code=1 \"The button 'power' is not supported. The device under test only supports the following buttons: (\n    home,\n    volumedown,\n    volumeup\n)\"…}}` | n/a |
| `{"name":"volume_up"}` | same error naming `'volume_up'` | n/a |

The unsupported-button reply lists the supported names: `home`, `volumedown`, `volumeup` (case-insensitive in practice: `volumeUp` and `volumeDown` were accepted).

## Decisions

- **Typing command: `POST /session/$SESSION/element/$E/value` with `{"text": "<string>"}`**, on the focused/target field element (find it from the page source / `elements`). It handles unicode and emoji-range symbols (case 7). Do not use `mobile: keys`: it takes single characters only and silently drops non-ASCII (cases 4, 8).
- **Button command: `mobile: pressButton` with `name` exactly `home`, `volumeUp`, `volumeDown`.** An unknown name returns a readable error listing the supported ones.
- **Key set `home`, `volume_up`, `volume_down`: yes, it is right** — those three map one-to-one onto the three supported Appium names. Evidence: the "supported buttons" list above. Caveat: `home` and the volume presses returned success but no on-screen effect was observed in this run.
- Open points for later phases: no Appium error exists for "nothing to type into" (phase 3 finds the field element first; `stale element reference` is the real error for a vanished field); `home` was not confirmed to leave an app while a keyboard is up.
