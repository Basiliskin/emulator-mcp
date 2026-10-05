# Horizon 26 — ui_type_secret smoke run

Date: 2026-10-05
AVD Name: Medium_Phone_API_36.1, Address: emulator-5554, API level 36, already booted.
Server build: `npm run build` at HEAD `2a884ad` plus uncommitted horizon 26 changes.
App used: the system app `com.android.settings` (no real login exists, so the Secret is typed into an editable field).

## Method

Server spawned as `node dist/interface/main.js` over MCP stdio by an ad hoc client kept in the session scratch folder, outside the repo. The client sets throwaway test values in the server's environment (`APP_USER_COM_ANDROID_SETTINGS`, `APP_PASS_COM_ANDROID_SETTINGS`, and the same for any other package the focused field turns out to belong to). The values are generated at run time; they are never written in this document, and the search for them uses the same variables.

## Predictions (written before the recorded run)

| # | Source of the expectation | Predicted result |
|---|---|---|
| 1 | `ui_type_secret` description | With a Settings editable field focused, `kind` `user` returns `{ok:true,length:<test value length>}` and no value |
| 2 | Same | `ui_dump` afterwards shows the typed text in the field's text, since ui_dump is not redacted for ordinary fields |
| 3 | Description: errors | No variable set for the app gives `SECRET_NOT_SET` naming only the variable |
| 4 | Description: foreground rule | `app_id` that is not in the foreground (`com.android.chrome`, with its variable set) gives `WRONG_FOREGROUND_APP` |
| 5 | Description: focus rule | Settings home with nothing focused gives `FIELD_NOT_READY` |
| 6 | Description: editable rule | A focused non-editable element gives `FIELD_NOT_READY` (if the device can focus one) |
| 7 | Typing rule | A value containing a character outside the ui_type rule gives `INVALID_ARGUMENT`, and the error does not contain the value |
| 8 | Skill and description | Search for the test values in every raw output, server stderr and this document finds 0 |

## Results

Recorded runs 2026-10-05 against emulator-5554. `tools/list` returned 22 Tools including `ui_type_secret`. The test values were random strings of 10 characters, generated per run into the server's environment. Raw Tool output below is copied from the run logs; `ui_dump` read-backs were reduced by the client to the editable elements, with text shown as a length, so the document holds no value.

| # | Call | Raw result |
|---|---|---|
| 5 | `ui_type_secret` `com.android.settings` `user`, Settings home, nothing focused | `{"ok":false,"error":{"code":"FIELD_NOT_READY","message":"Expected exactly one focused editable field, found 0 focused element(s), so nothing was typed",…}}` |
| 3 | `com.example.novar` `user` | `{"ok":false,"error":{"code":"SECRET_NOT_SET","message":"Secret APP_USER_COM_EXAMPLE_NOVAR is not set",…}}` |
| 7 | `com.example.badval` `user` (value contains `é`) | `{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"The value of APP_USER_COM_EXAMPLE_BADVAL cannot be typed",…}}`, value not in message or hint |
| 4 | `com.android.chrome` `user`, Settings in foreground | `{"ok":false,"error":{"code":"WRONG_FOREGROUND_APP","message":"com.android.chrome is not the app in the foreground (it is com.android.settings), so nothing was typed",…}}` |
| — | `kind` `pin` | MCP error -32602 from the input schema (`expected one of "user"\|"password" at kind`), not an `{ok:false}` result |
| 1 | Settings search opened with `ui_tap_element`; `screen_info` package `com.google.android.settings.intelligence`; `ui_type_secret` `user` | `{"ok":true,"length":10}` |
| 2 | `ui_dump` after typing | `com.google.android.settings.intelligence:id/open_search_view_edit_text` text 10 characters, equal to the user value |
| 1b | `ui_type_secret` `password` into the same field | `{"ok":true,"length":10}` |
| pw | Wi-Fi → Add network → Security `WPA/WPA2-Personal`; `ui_tap_element` on `com.android.settings:id/password` (`EditText`, hint `Password*`); `ui_type_secret` `password` | `{"ok":true,"length":10}`; `ui_dump` then shows that field's text equal to the password value |
| 6 | Non-editable element focused | not run: in touch mode no non-editable element could be focused through the Tools; covered by `type-secret.test.ts` only |

Search for the test values (`grep -F` of both values) in `secret-run.log`, `secret-run2.log`, `wifi-run.log`, `wifi2-run.log`, the server stderr of all three runs (33 bytes, the start-up line) and this document: **0 matches** in each. The one place a value does appear is the raw `ui_dump` response of the read-back (prediction 2 and the password field), which was not saved into a log or into this document.

## Verdicts

- 1 confirmed for `user` and `password`. 3, 4, 5 and 7 confirmed, each with the predicted code and no value in the error. 8 confirmed (count 0 in everything saved).
- 2 confirmed, and it is a finding: `ui_dump` returns the typed text, and on this device it returns the text of the Wi-Fi password field unmasked (whether the raw dump flagged it `password="true"` was not checked). The Tool results never carry the value; the next read of the screen can. 
- 6 not run (gap above).
- Kind outside `user`/`password` is refused by schema validation, not by `INVALID_ARGUMENT`. The description lists `INVALID_ARGUMENT` for a value that cannot be typed, which is true; it does not claim the kind case. No text changed.
- `screen_info` returned `package: null` right after opening the search screen and after opening the Wi-Fi dialog, then a real package a few seconds later. `ui_type_secret` reads the foreground itself, so it is unaffected; the skill says to `screen_info` to find the package, and that read can need a retry.

## Corrections made in this phase

Only the text that was wrong:

- `skills/app-dataset/SKILL.md` rule 5: no `screen_screenshot` and no `ui_dump` between the first `ui_type_secret` and the sign-in tap, with the reason.
- `src/interface/mcp/server-instructions.ts`: "no screenshot or ui_dump between typing and the sign-in tap" (1498 of 1500 characters).
- `src/interface/mcp/secret-tools.ts` description: the same rule.

`npm run check` passes after the changes.

## Open questions

- Should `ui_dump` mask the text of focused-and-edited fields or of password-flagged elements, instead of relying on the agent not calling it? Not decided; it would change a shipped Tool.
- A non-editable focused element could not be produced on the emulator.
