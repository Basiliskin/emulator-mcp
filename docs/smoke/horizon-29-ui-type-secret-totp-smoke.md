# Horizon 29 — ui_type_secret totp smoke run

Date: 2026-10-05
AVD Name: Medium_Phone_API_36.1, Address: emulator-5554, API level 36, cold-booted headless for this run.
Server build: `npm run build` at HEAD `1cb5099` plus uncommitted horizon 29 changes.
App used: the system app `com.google.android.settings.intelligence` (the Settings search box, an editable field); no real two-factor screen exists, so the code is typed into that field.

## Method

Server spawned as `node dist/interface/main.js` over MCP stdio by an ad hoc client kept in the session scratch folder, outside the repo. The client set `APP_TOTP_COM_GOOGLE_ANDROID_SETTINGS_INTELLIGENCE` to a random 32-character base32 seed generated for the run (not written here), and `APP_TOTP_COM_EXAMPLE_BADSEED=1111`. The oracle is a separate generator, python3 stdlib `hmac`/`hashlib`/`base64` (`oathtool` is not installed), run on the same host clock. `ui_dump` was called only after the run to read the field back.

## Predictions (written before the recorded run)

| # | Source of the expectation | Predicted result |
|---|---|---|
| 1 | `ui_type_secret` description | With the Settings search field focused, kind `totp` returns `{ok:true,length:6}` and no code |
| 2 | Same | The field text read back afterwards equals the independent generator's code for the same 30 s step |
| 3 | Description: errors | No variable set gives `SECRET_NOT_SET` naming only `APP_TOTP_...` |
| 4 | Description: errors | A seed `1111` gives `INVALID_ARGUMENT` that does not contain the seed |
| 5 | Description: wait | Called with about 2.2 s left in the step, the Tool waits, then types the next step's code; the call takes longer than the time left |

## Results

| # | Call | Raw result |
|---|---|---|
| 1 | `ui_type_secret` `totp`, search field focused | `{"ok":true,"length":6}` |
| 2 | `ui_dump` read-back | field text `868535`; independent generator before and after the call: `868535` / `868535` |
| 3 | `com.example.novar` `totp` | `{"ok":false,"error":{"code":"SECRET_NOT_SET","message":"Secret APP_TOTP_COM_EXAMPLE_NOVAR is not set",…}}` |
| 4 | `com.example.badseed` `totp` | `{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"The value of APP_TOTP_COM_EXAMPLE_BADSEED is not a valid TOTP seed",…}}` |
| 5 | `totp` with 2203 ms left in the step | `{"ok":true,"length":6}` after 2427 ms; read-back ended in `689282`, the independent generator's next-step code (current step was `868535`) |

In 5 the client's one `delete` key press had removed only the last character of the first code, so the read-back was `86853` + `689282`; the appended six digits are the next step's code.

## Verdicts

- 1, 2, 3, 4, 5 confirmed.
- The independent generator and the Tool agree on a real field, and the wait types a fresh code instead of the one about to expire.
- Not run: wrong foreground app and no focused field with `totp` leaving the wait unused (covered by `type-secret.test.ts` only); a real service rejecting or accepting the code; host clock drift.
- The first cold-boot attempt hit a "System UI isn't responding" dialog that hid Settings; it was dismissed with `adb shell input tap` and the run repeated. This is boot noise, not a Tool result.

## Open questions

- None new. Clock drift cannot be detected by the Tool; the setup doc says the host clock must be accurate to a few seconds.
