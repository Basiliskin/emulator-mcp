---
name: app-dataset
description: Walk an app on an Android emulator or a USB-connected iPhone through emulator-mcp and write a Mobbin-style screenshot dataset (one folder per app, one folder per screen, flows as ordered screen lists). Use when asked to collect, capture or catalogue an app's screens.
---

# App dataset

You collect the screens of one app, on an Android emulator or on the person's iPhone, into a folder of files you write yourself. emulator-mcp only gives you the Tools; it keeps no dataset, crawls nothing and writes no manifest. Steps marked **Android** or **iPhone** apply to that platform only; unmarked steps apply to both.

## Prerequisites

- **Android:** a booted Android emulator (`device_list`, then `device_boot` if none is booted).
- **Android:** the user has signed in to Google in the emulator once by hand, so the Play Store can install apps (setup and restore: [docs/dataset-emulator-setup.md](../../docs/dataset-emulator-setup.md)).
- **iPhone:** the person's own iPhone connected by USB, unlocked, with Appium running; `device_list` shows it. The accounts are the person's own. A locked phone is a Handover: ask the person to unlock it.
- The app's package name (Android) or bundle id (iPhone), for example `com.example.app`. Ask the user if you were not given it. The iPhone folder is named by the bundle id.

## Get the app (Android)

1. `app_info` with the package. If `installed` is false, `open_url` with `market://details?id=<package>` to reach its Play Store screen.
2. Read the screen with `screen_info`, `screen_screenshot` (with `max_width`) and `ui_dump`, then `ui_tap_element` on the Install button. Tapping Install is the one purchase-free action you do on the user's behalf; if the screen asks for payment, Google sign-in or a code, hand over (see below).
3. After tapping Install, poll `ui_dump` every few seconds until the Install button is replaced by Open, then `app_info` again to read `versionCode` and `versionName`. `app_info` returns no display name; take it from the Play Store screen.
4. `app_launch` the package.

## Get the app on the iPhone

1. `app_info` with the bundle id. If `installed` is true, `app_launch` it.
2. If it is not installed, use `app_install_from_store` only for a free app the person named. The person confirms on the phone; you type no password. An app with a price is a Handover: stop and tell the person. Not tested: installing a priced app, and the first-time Get screen.
3. Never install or uninstall anything the person did not name. `app_install` (an APK) and the `market://` link are Android only.
4. The display name is not in `app_info` (it returns `id`, `installed` and `versionName`; for Settings `versionName` was `"1"`, unchecked against the phone). Read it from `ui_dump` of Settings → Apps, where each row pairs the name with the bundle id.

## Exploration loop

Per screen:

1. `screen_info` returns `package`, `activity` and `screen_signal`. A different Screen Signal is a different screen; an equal one is the same screen, do not record it twice. **iPhone:** `package` was wrong right after `app_launch` (it named the App Store while Settings was in front); trust the Screen Signal and `ui_dump` over it. A `screen_info` call can take about 12 seconds; that is not a failure. Two readings of the same root page gave different signals once, cause not found, and a second visit to a screen was not tested.
2. `screen_screenshot` with `max_width` (for example 540) to look at the screen. The Inline Image you see is narrowed; the saved file at the returned `path` is always full-size.
3. `ui_dump` returns the Trimmed Dump: Screen Size plus UI Elements with Bounds, text, type and id.
4. Record the screen (layout below), then pick one UI Element to act on. Prefer `ui_tap_element` (by text or id). If you must use `ui_tap`, give `x`, `y` in the Inline Image plus `image_width`, `image_height` (the screenshot result's `shownSize`) and `screen_width`, `screen_height` (its `screenSize`); Bounds from `ui_dump` are already real screen pixels.
5. Changing the screen: with `ui_tap`, `ui_swipe` or `ui_press_key`, call `screen_wait_for_change` BEFORE the action (start it, then act). With `ui_tap_element`, do not: it dumps the screen itself and the wait's own dumps make it fail with `UI_DUMP_FAILED` (seen in the smoke). Tap first, then compare `screen_signal` from `screen_info` with the one you recorded. `changed: false` after a timeout is a result: the action did not change the screen.
6. **Android:** `ui_press_key` with key `back` goes back (keys: back, home, enter, delete, app_switch, power, volume_up, volume_down). Use `ui_swipe` and `ui_type` for scrolling and non-secret text fields; logins use `ui_type_secret` (next section).
6b. **iPhone:** there is no back key (`ui_press_key` takes only home, volume_up and volume_down there). Go back with `ui_tap_element` and `id` `BackButton`; its `text` is the previous page's title, the `id` is stable, and on a root page it does not exist (`ELEMENT_NOT_FOUND`). Only if no `BackButton` is present, swipe from the left edge fast: `ui_swipe` from x≈4 across the screen with a 150 ms duration (300 ms and 800 ms swipes did nothing). Compare `screen_signal` after every back. A tap by `id` can return `ELEMENT_NOT_UNIQUE`: tap again with `text` and `id`, or `ui_tap` on the centre of the Bounds. A button under a search field can land on the search field: read the screen after every tap. `ui_swipe` and `ui_type` work for scrolling and non-secret fields.

Visit each distinct screen once. Follow the app's main navigation first, then one level into each section. Stop when the user's scope is covered or you have recorded the number of screens they asked for.

## Sign in to the app (Android)

Only for the app you were asked to capture, and only when the user has provided its Secrets. A Secret is a stored username, password or one-time-code seed the server reads from its own environment and types for you; you never see the value.

The user provides them as environment variables of the emulator-mcp server: `APP_USER_<PACKAGE>` and `APP_PASS_<PACKAGE>`, where `<PACKAGE>` is the package upper-cased with dots as underscores. For `com.example.app`: `APP_USER_COM_EXAMPLE_APP` and `APP_PASS_COM_EXAMPLE_APP`. For a two-factor code the user may also set `APP_TOTP_<PACKAGE>` (for `com.example.app`: `APP_TOTP_COM_EXAMPLE_APP`) to the base32 seed from the service's setup screen. A package with an underscore in it is refused. If `ui_type_secret` fails with `SECRET_NOT_SET`, the variable is missing: hand over.

1. Record the login screen first (layout below), as for any screen.
2. `ui_tap_element` on the username field so it is focused, then `ui_type_secret` with `app_id` the package and `kind` `user`. The app must be in the foreground and exactly one editable field focused, or it fails with `WRONG_FOREGROUND_APP` or `FIELD_NOT_READY`.
3. `ui_tap_element` on the password field, then `ui_type_secret` with `kind` `password`.
4. `ui_tap_element` on the sign-in button.
4b. If a code screen follows and a `totp` Secret is configured: `ui_tap_element` on the code field, `ui_type_secret` with `kind` `totp` (it may wait up to about 3 seconds for a fresh code), then `ui_tap_element` on confirm. `SECRET_NOT_SET` or `INVALID_ARGUMENT` on `totp` means hand over; never guess a code.
5. Take no `screen_screenshot` between the first `ui_type_secret` and the sign-in or confirm tap, and no `ui_dump` either: a screenshot or the dump can show the typed value or the code (the dump returned a Wi-Fi password field's text unmasked). Never pass a username, password or seed as an argument to any Tool.
6. After signing in, run `screen_info` and record the next screen as usual.

**iPhone:** the same Secrets work on the iPhone, set the same way in the server environment by the person (`APP_USER_<BUNDLE_ID>` and `APP_PASS_<BUNDLE_ID>`, the bundle id upper-cased with dots as underscores). Focus the field with `ui_tap_element`, then `ui_type_secret`, then sign in. The keyboard must be up. For `password` there must be exactly one secure field on the screen; for `user` exactly one non-secure text field, or it fails with `FIELD_NOT_READY` (a username field next to a password field is fine; two non-secure text fields on one screen, such as a name and an email, are not: hand over). A password-autofill sheet over the keyboard also fails it: dismiss the sheet with `ui_tap_element` and try again. `WRONG_FOREGROUND_APP` right after `app_launch` or `open_url` means wait and call again. With no Secret set (`SECRET_NOT_SET`) the login is a Handover. Take no `screen_screenshot` and no `ui_dump` between typing and the sign-in tap. Not tested: a `totp` Secret on the iPhone, a locked phone during typing, a real Secret from the environment, and whether a masked character count is shown.

## Hand over to the user

Stop and ask the user to act, then wait until they say they are done, at:

- Google account sign-in, or an app login with no Secret set,
- account creation,
- a one-time code (SMS, email, authenticator) when no `totp` Secret is set; SMS and email codes always,
- a payment or purchase, a priced app, a subscription,
- on the iPhone, any send, post, call or delete,
- on the iPhone, a system prompt you cannot dismiss with `ui_tap_element` (what a system dialog looks like in `ui_dump` was not tested), and a locked phone.

Never ask for credentials in chat and never type them with `ui_type`. After the handover, run `screen_info` again and continue; record the screen the user left you on as a new screen.

## Rules

- On an iPhone never confirm a purchase, subscription, send, post, call or delete: stop, hand over. Uninstall only an app the person named.
- Never ask for credentials in chat or type them via ui_type.

## iPhone tools

Only these Tools work on an iPhone: screen_screenshot, screen_info, screen_wait_for_change, ui_dump, ui_tap, ui_tap_element, ui_swipe, ui_type, app_info, app_launch, app_terminate, app_uninstall, app_install_from_store, open_url and ui_press_key (home, volume_up, volume_down). Any other Tool refuses it with `UNSUPPORTED_ON_PHYSICAL_DEVICE`; do not retry.

## Dataset layout

Write under a dataset root the user names (default `./dataset`):

```
dataset/
  <package>/
    app.json
    flows.json
    screens/
      001/
        screen.png
        elements.json
        screen.json
      002/
        ...
    gaps.json
```

- `screen.png`: a copy of the full-size file from the `path` that `screen_screenshot` returned. Copy it; do not re-encode.
- `elements.json`: the `ui_dump` result exactly as returned (`screenSize`, `elements`).
- `screen.json`: `{ "id": "001", "screen_signal": "<from screen_info>", "package": "<package>", "activity": "<activity or null>", "screenSize": { "width": 0, "height": 0 }, "tags": ["login", "feed"], "reachedFrom": "<screen id or null>", "action": "<what you did on that screen to get here>" }`. `tags` are short lowercase labels you choose from what is on screen; use one to three.
- `app.json` (Android): `{ "package": "<package>", "displayName": "<from Play Store>", "versionCode": 0, "versionName": "<string or null>", "device": "<AVD name>", "capturedAt": "<ISO date>" }`.
- `app.json` (iPhone): `{ "bundleId": "<bundle id, also the folder name>", "displayName": "<from Settings → Apps>", "versionName": "<from app_info, or null>", "device": "<device name>", "udid": "<UDID>", "capturedAt": "<ISO date>" }`. There is no `versionCode`; write `null` for any version field `app_info` did not return, and add a `gaps.json` entry for what could not be captured (the real version was not checked against the phone).
- `flows.json`: `[ { "name": "onboarding", "steps": [ { "screen": "001", "action": "tap 'Get started'" }, { "screen": "002", "action": null } ] } ]`. A flow is an ordered list of screen ids; each step's `action` is what you did on that screen to reach the next one, `null` on the last step. A screen may appear in several flows.
- `gaps.json`: `[ { "reachedFrom": "005", "action": "tap 'Pay'", "reason": "FLAG_SECURE screen: screenshot returned a black image and ui_dump returned no elements" } ]`.

Ids are zero-padded, three digits, in the order you first saw the screens.

## FLAG_SECURE and blocked screens (Android)

If `screen_screenshot` returns a black image and `ui_dump` returns few or no elements, the screen is a FLAG_SECURE screen. Do not retry and do not write a `screens/` folder for it. Add an entry to `gaps.json` with the reason and go back with `ui_press_key` key `back`.

**iPhone:** the probe saw no secure screen, so what a protected screen returns there is unobserved. If a screenshot comes back blank or `ui_dump` returns no elements, do not retry, add a `gaps.json` entry with what you saw, and go back as in step 6b.

## What the server does not do

No crawler, no manifest, no model, no cropping, no scroll stitching, no dark-mode variants, no demo-mode status bar. You create every file above yourself. A `device_demo_mode` step for a clean status bar is a possible future Tool; do not rely on it.

## When done

Report: the dataset path, the number of screens, the flows written and every gap with its reason.
