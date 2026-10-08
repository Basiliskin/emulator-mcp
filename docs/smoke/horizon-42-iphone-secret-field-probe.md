# Horizon 42 — iPhone secret field probe

Date: 2026-10-08
Status: **ran** for a Settings search field, a text field and a secure field on one page with the keyboard up and down, the foreground package, and typing a dummy value into both field kinds; **ran** also for a native secure field: the Settings "Join Wi-Fi Network" sheet (R23–R28); **not run**: a locked phone during `ui_type_secret`, a real Secret in the environment.

Phone "Sergey Phone" (iPhone 13 Pro), iOS 26.7.1, UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`. Built server `node dist/interface/main.js` driven over MCP stdio by throwaway driver scripts; Tool requests went through the Tools. Two things the Tools do not print — `focused` and `password` — were read with the server's own `IosUiTreeReader` and `IosForegroundAppReader` classes from `dist`, in a separate process, against the same phone: this is exactly the input `ui_type_secret` filters on. The server needed `APPIUM_URL`, `APPIUM_XCODE_ORG_ID` and `APPIUM_WDA_BUNDLE_ID`.

**Only a dummy value was typed:** the string `dummyprobe1` (env var `APP_USER_COM_APPLE_PREFERENCES=dummyprobe1` set for the first request; every typed text was this literal). No account, no real password. The first attempt of this probe stopped because the phone was locked; it was unlocked by hand and retried.

**Fields used.** (a) the Settings search field (`com.apple.Preferences`). (b) The public test page `https://the-internet.herokuapp.com/login` opened in Chrome (`open_url`; a `data:` URL answered `URL_NOT_HANDLED`, R9). It has a `TextField` (Username) and a `SecureTextField` (Password) on one screen. Its Login button was never tapped. (c) the native Settings Wi-Fi → Other… sheet (R23–R28): a `TextField` (Name) and a `SecureTextField` (Password) on one screen; the dummy value was typed into the Password field only, Name stayed empty, Join was never tapped and the sheet was cancelled. No real network, account or password.

## Requests and results

| # | Request | Result |
|---|---|---|
| 1 | `ui_type_secret` `app_id: com.apple.Preferences`, `kind: user` (no real Secret set; phone unlocked) | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed 00008110-000C65C82132801E",…}}` 0.07 s. Nothing typed. The server has no iPhone route for this Tool yet: it looks the device up among Android devices only. |
| 2 | `app_launch` `com.apple.Preferences` (first attempt, phone locked) | `APP_CONTROL_FAILED … Locked`. Not a field result. |
| 3 | `screen_info` ×2 (phone locked) | `UI_DUMP_FAILED` "is locked", hint "unlock it by hand". |
| 4 | `app_launch` `com.apple.Preferences` (unlocked) | ok 1.8 s. |
| 5 | `screen_info`, twice | `package: com.apple.Preferences` both times, 3.8 s each, signal `88897107…e8314e` (the Settings root). |
| 6 | `ui_dump` | n = 109. Element `XCUIElementTypeSearchField`, id `Search`, text `Search`, bounds [32,622][287,660]. |
| 7 | `ui_tap_element` `id: Search` | ok, screenPoint (159,641). |
| 8 | `ui_dump`, reader (keyboard up, Settings search) | n = 130 by `ui_dump`; the search field moved to [16,330][243,368]; keyboard keys present. `ui_dump` never prints `focused` or `password`. |
| 9 | `ui_type` `dummyprobe1` into the Settings search field | ok `{"ok":true,"text":"dummyprobe1"}`. Afterwards `ui_dump` n = 81 (results filtered) and the field's `text` still reads `Search`: **the typed text is not visible in `ui_dump`**. |
| 10 | `open_url` `data:text/html,<input …>` | `URL_NOT_HANDLED` "No app on the iPhone can open this URL". |
| 11 | `open_url` `https://the-internet.herokuapp.com/login` | ok 0.3 s. Chrome came to the front. |
| 12 | `screen_info` right after R11 (6.7 s later) | `package: com.google.chrome.ios`. Equal to the bundle id of the app that opened. Page not yet drawn: `ui_dump` n = 40, no fields. |
| 13 | `ui_dump` after a further 8 s | `TextField` id `Username` and `SecureTextField` id `Password`, both with `text` equal to their placeholder (label wins over value). Bounds Username [15,347][305,380], Password [15,410][305,443]. |
| 14 | reader, keyboard **down**, two fields | n = 66. Username `password:false focused:false`; Password `password:true focused:false`. **Focused count 0.** Foreground `com.google.chrome.ios`. |
| 15 | `ui_tap` (160,188) on the Username field of an earlier page layout, then `ui_type` | Chrome's password-autofill sheet ("Select password…, Manage passwords…") covered the keyboard. Reader: n = 103, **no `Keyboard` element, focused count 0**, although the Username field was the one receiving input (screenshot: `dummyprobe1dummyprobe1` in it). `ui_type` ok both times. A second `ui_type` after a tap on the Password position went to Username again. |
| 16 | `ui_tap_element` `Dismiss expanded view`, then `open_url` the same page again | ok. Page reloaded at a clean zoom; fields as in R13. |
| 17 | `ui_tap` (160,426) on the Password field (keyboard up) | ok. Reader: n = 113, `Keyboard` and 30 `Key` elements. **Focused count 2**: Username `focused:true`, Password `focused:true`. Foreground still `com.google.chrome.ios`. |
| 18 | `ui_type` `dummyprobe1` with that state | ok. Screenshot: Password shows 11 masked dots, Username is empty. So the field that received the text was the **SecureTextField**, while the reader reported both as focused (R17, repeated unchanged after typing: focused count 2). |
| 19 | `ui_dump` after R18 | the Password field's `text` is still `Password`: the typed value (length or mask) is **not visible in `ui_dump`**; it is visible only in a screenshot (11 dots). |
| 20 | `app_launch` `com.apple.Preferences`, 2.5 s wait, `screen_info` (second run, after the healer step) | ok; `package: com.apple.Preferences`. |
| 21 | reader, Settings root, keyboard **down**, one field | n = 109. `SearchField` id `Search`: `password:false`, `focused:false`. **Focused count 0.** Foreground `com.apple.Preferences`. |
| 22 | `ui_tap` (160,641) on the search field, then reader, keyboard **up**, one field | n = 130, `Keyboard` present. `SearchField`: `password:false`, **`focused:true`. Focused count 1.** Foreground `com.apple.Preferences`. |
| 23 | Settings → Wi-Fi (`ui_tap_element id com.apple.settings.wifi`) → `ui_tap_element text Other…` | ok. The native "Join Wi-Fi Network" sheet (`WFOtherNetworkView`) opened with the keyboard already up on its Name field. Its Security row (WPA2/WPA3) and Password row were behind the keyboard. |
| 24 | `ui_tap` on the keyboard's Next key (278,598) | ok. The sheet re-laid out: `TextField` Name [123,188][266,211], `StaticText` Security, `SecureTextField` Password [151,328][266,350], and a "Passwords" autofill bar; the key's label changed from Next to **Join** (never tapped). |
| 25 | reader, native sheet, keyboard up, text field and secure field on one screen | n = 85, `Keyboard` present. TextField Name `password:false focused:true`; SecureTextField Password `password:true focused:true`. **Focused count 2.** Foreground `com.apple.Preferences`. |
| 26 | `ui_type` `dummyprobe1` right after R24/R25 | ok. Screenshot: **Name empty, Password row empty, placeholder gone, no dots visible**; the screenshot did not show the keyboard. The reader after: both fields still `focused:true`, bounds shifted by 8 pt. Where the text landed is **not shown**. |
| 27 | `ui_tap` (208,347) on the Password field, reader, `ui_type` `dummyprobe1`, reader | tap ok. Reader before typing: focused count 2 (n = 103). `ui_type` ok. Reader after: the SecureTextField bounds widened from [151,336][266,358] to **[78,336][266,358]** (115 → 188 pt) while Name did not change: text went into the **native SecureTextField**. The screenshot showed the Password placeholder gone and **no masked dots**, so the mask and length are not confirmed visually. `ui_dump` text still `Password`. |
| 28 | `ui_tap` (38,77) on Cancel; reader | Sheet closed; no fields, no keyboard, `focusedCount` 0, foreground `com.apple.Preferences`. Join was never tapped; no network was joined. |

## Findings

Not shown by this probe: that the native secure field shows masked dots (screenshot did not render them, R27); a keyboard without a password-autofill sheet; whether `ui_type` reaches a secure field inside a **native** app (only the Chrome web field was shown).

**Focused rule.** The reader marks every text input (`TextField`, `SearchField`, `TextView`, `SecureTextField`) `focused:true` while a `Keyboard` element is visible, and none otherwise (R14, R17). On the native Join sheet it also reports two (R25). With one field and the keyboard up it reports exactly one (R22: the Settings `SearchField`, `password:false`); with two fields it reports two (R17, R18), so `ui_type_secret`'s "exactly one focused element" check would refuse a correct screen. With Chrome's autofill sheet covering the keyboard it reports zero while a field still receives text (R15).

**Editable rule.** `password` is true for `SecureTextField` and false for `TextField` (R14), so the existing `isEditable` (`password === true || type includes EditText`) passes a secure field and **rejects every other iPhone text field** (type names contain `TextField`, not `EditText`).

**Foreground rule.** `screen_info.package` and the foreground reader returned the bundle id of the app in front in every case where the page had settled (R5, R12, R14, R17), including after `open_url`. Horizon 41 recorded a case where the package was `com.apple.AppStore` right after `app_launch`; here it was not reproduced.

**`ui_type` into a secure field.** Reached the `SecureTextField` of a web page in Chrome with 11 masked characters (R18); the native SecureTextField also took the text (R27: its box widened 115 → 188 pt, Name unchanged); mask and length are not visible in `ui_dump` or the screenshot there.

## Decisions

1. **Focused rule** (from R14, R17, R18): on the iPhone, "which field receives text" cannot be read from `focused`. Phase 2 must not require exactly one focused element. It may require that a keyboard is up and that exactly one element with `password:true` exists, or decide the target by the single `SecureTextField` for `kind: password` and a focused-or-single text field for `user`; it must say plainly when two non-secure fields are focused.
2. **Editable rule** (R14): an editable element on the iPhone is `TextField`, `SecureTextField`, `TextView` or `SearchField`; do not test for `EditText` there.
3. **Foreground rule** (R5, R12, R14, R17): comparing `screen_info.package` to `app_id` works once the page has settled; keep the check, and keep its wrong-app refusal. Right after `app_launch` the value was correct here (R5) but not in horizon 41, so the retry hint stays "wait and call again".
4. **Reaching a secure field** (R18): typing through the existing text Tool reaches a masked field in Chrome; the Tool gives no readback (R19), so phase 2 reports only the typed length. The native case (R27) matches on where text lands but not on a visible mask.
5. **Autofill sheet** (R15): with the sheet over the keyboard there is no `Keyboard` element, so a keyboard-required rule refuses that screen; the hint should tell the agent to dismiss the sheet. Phase 2 does not claim it can type through it.
