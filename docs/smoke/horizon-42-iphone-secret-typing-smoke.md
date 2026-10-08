# Horizon 42 — iPhone `ui_type_secret` smoke

Date: 2026-10-08
Status: **ran** the user and password kinds on a Settings search field and on the native Settings "Join Wi-Fi Network" sheet, and two refusals (`SECRET_NOT_SET`, `WRONG_FOREGROUND_APP`); **not run**: TOTP success, a secure field inside a third-party app, a two-field web form, a locked phone.

Phone "Sergey Phone" (iPhone 13 Pro), iOS 26.7.1, USB, Appium 3.8.0 on `http://127.0.0.1:4723`. Built server `node dist/interface/main.js` (build from the working tree after phases 1–2) driven over MCP stdio by a throwaway script. Only the Settings app was used; no account, no real password, no Join button, no sign-in tap.

**Dummy Secret.** A random 10-character string, generated per run, given only to the server child process as `APP_USER_COM_APPLE_PREFERENCES`, `APP_PASS_COM_APPLE_PREFERENCES` and `APP_USER_COM_GOOGLE_CHROME_IOS`. It was never put in a config file or the shell environment, so nothing needed unsetting afterwards. It is not written in this document.

## Requests and results

| # | Request | Result |
|---|---|---|
| 1 | `ui_type_secret` `app_id: com.apple.Preferences`, `kind: totp` (`APP_TOTP_COM_APPLE_PREFERENCES` not set) | `SECRET_NOT_SET` "Secret APP_TOTP_COM_APPLE_PREFERENCES is not set" — names the variable only. 0.2 s. Nothing typed. |
| 2 | `ui_tap_element id: Search`, then `ui_type_secret` `kind: user` (Settings search field, keyboard up) | `{"ok":true,"length":10}` in 12.3 s. |
| 3 | `ui_type_secret` `app_id: com.google.chrome.ios`, `kind: user` while Settings is in front | `WRONG_FOREGROUND_APP` "com.google.chrome.ios is not the app in the foreground (it is com.apple.Preferences)". Nothing typed. |
| 4 | `ui_type_secret` `kind: password` on the search field page (no secure field) | `FIELD_NOT_READY` "Expected exactly one secure text field with the keyboard up, found 0 (1 input(s) with the keyboard up)". Nothing typed. |
| 5 | Settings → Wi-Fi → Other…, Next key tapped (Name and Password fields, keyboard up), `kind: password` | `{"ok":true,"length":10}` in 8.9 s. |
| 6 | Tap on the Password field, `kind: password` again | `{"ok":true,"length":10}`. |
| 7 | `kind: user` on the same sheet | `{"ok":true,"length":10}`. |
| 8 | Cancel tapped; `screen_info` | `package: com.apple.Preferences`. Foreground was Settings; the Cancel tap answered ok and Join was never tapped (sheet closing was not dumped). |

**Failed attempts, kept.** Two earlier runs of the same script did not reach their goal and are not counted above: the first run found Settings already on a sub-page, so `ui_tap_element id: Search` and the Wi-Fi taps answered `ELEMENT_NOT_FOUND`, and `ui_type_secret` answered `FIELD_NOT_READY` (found 0 inputs) for the field kinds (the totp and wrong-app refusals still gave their own codes); it also called `ui_tap` without the four size arguments (`Input validation error`). The second run reached the search field (rows 2–4 are from it) but its Cancel tap did not match, so the Wi-Fi steps ran on the wrong page and every `ui_type_secret` answered `FIELD_NOT_READY`. The third run started from a freshly terminated and launched Settings and produced rows 5–8.

## Findings

- **Length only.** Every success is `{"ok":true,"length":10}`. Across the three runs a check of every tool answer and of the server's stderr (33 bytes of start-up text) for the dummy value found none; this document was checked the same way.
- **Refusals have the planned codes** and name only the variable, not any value (rows 1, 3, 4).
- **Native secure field works through the real Appium typer, reader and foreground check** (rows 5–7). With two text inputs focused, `kind: password` picks the single secure field and `kind: user` the single non-secure one.
- **Where the text landed is not read back** (by design): the length answer says the typer returned success, not what the field shows. The probe in `docs/smoke/horizon-42-iphone-secret-field-probe.md` is the evidence for where `ui_type` text lands.
- **Slow:** a call takes 3–13 s on the phone because the reader dumps the tree and checks the foreground app before typing.

## Cases not run

| Case | Reason |
|---|---|
| `totp` success | No base32 seed was set; a seed in the server environment for Settings has no field that takes a code. |
| Secure field in a third-party app, and the two-field web form (Chrome sign-in page) | Not in the throwaway-target scope chosen for this run; the probe covers the web page without `ui_type_secret`. |
| Locked phone | Not tried; earlier probes show the phone-locked errors come from other Tools. |
| Autofill sheet over the keyboard | Did not appear on the Settings screens used. |

## Decisions

1. **The Secret path is usable on the phone** for native Settings fields: user and password kinds type through the server, answer length only, and refuse the wrong app, an unset variable and a missing secure field with the planned codes.
2. TOTP and third-party app fields are unproven on the phone; treat them as untested until a hand run records them.
