# Horizon 25 — server instructions and dataset skill smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1, Address: emulator-5554, API level 36 (Android 16), already booted.
Server build: `npm run build` at HEAD `b7b97b0` plus uncommitted horizon 25 changes.
App walked: the system app `com.android.settings`.

## Method

Server spawned as `node dist/interface/main.js` and driven over MCP stdio by an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. The client follows `skills/app-dataset/SKILL.md` literally: `getInstructions()`, then for two screens `screen_info`, `screen_screenshot` with `max_width` 540, `ui_dump`, write `screens/<id>/` files, `screen_wait_for_change` before one `ui_tap_element`, `screen_info` again. The dataset is written to the scratch folder.

## Predictions (written before the recorded run)

| # | Source of the expectation | Predicted result |
|---|---|---|
| 1 | `src/interface/mcp/server-instructions.ts` | `getInstructions()` returns the constant, ≤1500 characters |
| 2 | Tool descriptions, horizon 24 smoke | `app_info` for `com.android.settings` gives `installed:true`, `versionCode` 36, `versionName` `"16"`, no display name |
| 3 | SKILL.md exploration loop | `screen_info` on the Settings home gives package `com.android.settings` and a `screen_signal` string |
| 4 | SKILL.md: saved file at `path` is full-size | The screenshot file is full-size (not narrowed) while the Inline Image is at most 540 wide |
| 5 | SKILL.md step 5 | `screen_wait_for_change` armed before `ui_tap_element` returns `changed:true` and a second, different `screen_signal` |
| 6 | SKILL.md: equal signal is the same screen | Calling `screen_info` twice without acting gives equal signals |

## Results

Recorded runs 16:52–17:0x UTC; the first run (`run.log`) and its repeat (`run2.log`) behaved identically. Server returned `tools/list` of 21 Tools. Raw values below are copied from the run output.

**Instructions read from the initialize result (1240 characters, before the correction below):**

```
emulator-mcp drives an Android emulator through adb. Tool descriptions carry parameters and error codes; this is the workflow and the rules.

Loop: device_list, then device_boot if nothing is booted. Per screen: screen_info (package, activity, screen_signal), screen_screenshot with max_width to keep the Inline Image small, then ui_dump to list elements. Act with ui_tap_element (by text or id) or ui_tap. Call screen_wait_for_change BEFORE the action that should change the screen, then read the new screen with screen_info and screen_screenshot. changed:false after a timeout is a result, not an error.

Coordinates: ui_tap and ui_swipe take points in the Inline Image you were shown, together with its size (shownSize) and the Screen Size (screenSize). ui_dump bounds are real screen pixels.

Rules:
- Hand over to the user at login, a one-time code or a payment, and wait for them to say they are done.
- Never ask for credentials in chat or type them with ui_type on the user's behalf.
- A screen the device refuses to capture (FLAG_SECURE screen) is a gap: record it with the reason and move on; do not retry.
- open_url opens a link, for example a market:// page to reach an app's Play Store screen.
- UI Tools support Android only.
```

| # | Raw result |
|---|---|
| 2 app_info | `{"ok":true,"app":{"id":"com.android.settings","installed":true,"versionCode":36,"versionName":"16"}}` |
| 3 screen_info | `{"ok":true,"package":"com.android.settings","activity":"com.android.settings.Settings","screen_signal":"1c5eaacf…60fe"}` |
| 6 screen_info again | identical `screen_signal` |
| 4 screen_screenshot | `shownSize` 540x1200, `screenSize` 1080x2400, saved file `emulator-5554-20261004-165258.png` 215731 bytes |
| 5a wait armed, then `ui_tap_element` "Network & internet" | tap: `{"ok":false,"error":{"code":"UI_DUMP_FAILED",...,"hint":"try again"}}` (twice, also on retry); wait: `{"changed":false,"waited_ms":10203}` |
| 5b `ui_tap_element` alone | `{"ok":true,...,"screenPoint":{"x":393,"y":614}}`; next `screen_info` activity `SubSettings`, new signal `9d48547b…3a53` |
| 5c wait armed, then `ui_tap` with `image_width`/`image_height`/`screen_width`/`screen_height` | tap ok, `screenPoint` 394,614; wait: `{"changed":true,"waited_ms":5891}`; `screen_info` signal `9d48547b…3a53` |

The dataset folders were written by the client under the scratch folder (`screens/001`, `screens/002`, each with `elements.json` and `screen.json`). Not done: `screen.png` copies, `app.json`, `flows.json`, `gaps.json` — the run checked the Tool loop, not every file of the layout.

## Verdicts

- 1 confirmed: text returned and 1240 characters.
- 2 confirmed. 3 confirmed. 6 confirmed (same signal twice).
- 4 confirmed: the Inline Image is 540 wide, the saved file reports `screenSize` 1080x2400 PNG of 215731 bytes (full-size dimension from the result; the PNG was not opened).
- 5 not confirmed as written: `changed:true` and a new signal only with `ui_tap`. With `ui_tap_element` the armed wait makes the tap fail with `UI_DUMP_FAILED`.

## Mismatches found and fixes

1. Skill and instructions said to call `screen_wait_for_change` BEFORE every action. With `ui_tap_element` that fails: both Tools run `uiautomator dump`, which collides. Fixed in SKILL.md step 5 and in the instructions: arm the wait only before `ui_tap`, `ui_swipe`, `ui_press_key`; after `ui_tap_element` compare `screen_signal`. Only the `ui_tap` case was run; `ui_swipe` and `ui_press_key` are presumed from the same reasoning (open question).
2. SKILL.md told the agent to give `shownSize`/`screenSize` to `ui_tap`; the real parameters are `image_width`, `image_height`, `screen_width`, `screen_height`. Fixed in SKILL.md; the instructions now say the sizes come from the screenshot result.
3. SKILL.md said "`ui_press_key` for back" without the key name; the Tool accepts `back` (`KEYCODE_BACK` is INVALID_ARGUMENT). Fixed.
4. SKILL.md install step 3 used a wait before tapping Install, same collision as 1. Replaced by polling `ui_dump`. The Install flow itself was not run (no Play Store sign-in on this AVD).

Open questions: `ui_tap_element` and `screen_wait_for_change` cannot be combined — a Tool-level fix (serialising dumps per device) is a candidate for a later horizon; the Install flow and gap recording were not exercised.

## Limits

- One AVD, one stock app, two screens; no app install, no FLAG_SECURE screen, no handover.
- Cleanup: the emulator was left running; Settings was backed out to the launcher.

- Instructions length after the correction: 1425 characters (cap 1500), measured from the built constant.
