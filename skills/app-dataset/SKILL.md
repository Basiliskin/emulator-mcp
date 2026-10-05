---
name: app-dataset
description: Walk an Android app on an emulator through emulator-mcp and write a Mobbin-style screenshot dataset (one folder per app, one folder per screen, flows as ordered screen lists). Use when asked to collect, capture or catalogue an app's screens.
---

# App dataset

You collect the screens of one Android app into a folder of files you write yourself. emulator-mcp only gives you the Tools; it keeps no dataset, crawls nothing and writes no manifest.

## Prerequisites

- A booted Android emulator (`device_list`, then `device_boot` if none is booted).
- The user has signed in to Google in the emulator once by hand, so the Play Store can install apps (setup and restore: [docs/dataset-emulator-setup.md](../../docs/dataset-emulator-setup.md)).
- The app's package name, for example `com.example.app`. Ask the user if you were not given it.

## Get the app

1. `app_info` with the package. If `installed` is false, `open_url` with `market://details?id=<package>` to reach its Play Store screen.
2. Read the screen with `screen_info`, `screen_screenshot` (with `max_width`) and `ui_dump`, then `ui_tap_element` on the Install button. Tapping Install is the one purchase-free action you do on the user's behalf; if the screen asks for payment, Google sign-in or a code, hand over (see below).
3. After tapping Install, poll `ui_dump` every few seconds until the Install button is replaced by Open, then `app_info` again to read `versionCode` and `versionName`. `app_info` returns no display name; take it from the Play Store screen.
4. `app_launch` the package.

## Exploration loop

Per screen:

1. `screen_info` returns `package`, `activity` and `screen_signal`. A different Screen Signal is a different screen; an equal one is the same screen, do not record it twice.
2. `screen_screenshot` with `max_width` (for example 540) to look at the screen. The Inline Image you see is narrowed; the saved file at the returned `path` is always full-size.
3. `ui_dump` returns the Trimmed Dump: Screen Size plus UI Elements with Bounds, text, type and id.
4. Record the screen (layout below), then pick one UI Element to act on. Prefer `ui_tap_element` (by text or id). If you must use `ui_tap`, give `x`, `y` in the Inline Image plus `image_width`, `image_height` (the screenshot result's `shownSize`) and `screen_width`, `screen_height` (its `screenSize`); Bounds from `ui_dump` are already real screen pixels.
5. Changing the screen: with `ui_tap`, `ui_swipe` or `ui_press_key`, call `screen_wait_for_change` BEFORE the action (start it, then act). With `ui_tap_element`, do not: it dumps the screen itself and the wait's own dumps make it fail with `UI_DUMP_FAILED` (seen in the smoke). Tap first, then compare `screen_signal` from `screen_info` with the one you recorded. `changed: false` after a timeout is a result: the action did not change the screen.
6. `ui_press_key` with key `back` goes back (keys: back, home, enter, delete, app_switch, power, volume_up, volume_down). Use `ui_swipe` and `ui_type` for scrolling and non-secret text fields; logins use `ui_type_secret` (next section).

Visit each distinct screen once. Follow the app's main navigation first, then one level into each section. Stop when the user's scope is covered or you have recorded the number of screens they asked for.

## Sign in to the app

Only for the app you were asked to capture, and only when the user has provided its Secrets. A Secret is a stored username, password or one-time-code seed the server reads from its own environment and types for you; you never see the value.

The user provides them as environment variables of the emulator-mcp server: `APP_USER_<PACKAGE>` and `APP_PASS_<PACKAGE>`, where `<PACKAGE>` is the package upper-cased with dots as underscores. For `com.example.app`: `APP_USER_COM_EXAMPLE_APP` and `APP_PASS_COM_EXAMPLE_APP`. For a two-factor code the user may also set `APP_TOTP_<PACKAGE>` (for `com.example.app`: `APP_TOTP_COM_EXAMPLE_APP`) to the base32 seed from the service's setup screen. A package with an underscore in it is refused. If `ui_type_secret` fails with `SECRET_NOT_SET`, the variable is missing: hand over.

1. Record the login screen first (layout below), as for any screen.
2. `ui_tap_element` on the username field so it is focused, then `ui_type_secret` with `app_id` the package and `kind` `user`. The app must be in the foreground and exactly one editable field focused, or it fails with `WRONG_FOREGROUND_APP` or `FIELD_NOT_READY`.
3. `ui_tap_element` on the password field, then `ui_type_secret` with `kind` `password`.
4. `ui_tap_element` on the sign-in button.
4b. If a code screen follows and a `totp` Secret is configured: `ui_tap_element` on the code field, `ui_type_secret` with `kind` `totp` (it may wait up to about 3 seconds for a fresh code), then `ui_tap_element` on confirm. `SECRET_NOT_SET` or `INVALID_ARGUMENT` on `totp` means hand over; never guess a code.
5. Take no `screen_screenshot` between the first `ui_type_secret` and the sign-in or confirm tap, and no `ui_dump` either: a screenshot or the dump can show the typed value or the code (the dump returned a Wi-Fi password field's text unmasked). Never pass a username, password or seed as an argument to any Tool.
6. After signing in, run `screen_info` and record the next screen as usual.

## Hand over to the user

Stop and ask the user to act, then wait until they say they are done, at:

- Google account sign-in, or an app login with no Secret set,
- account creation,
- a one-time code (SMS, email, authenticator) when no `totp` Secret is set; SMS and email codes always,
- a payment or purchase.

Never ask for credentials in chat and never type them with `ui_type`. After the handover, run `screen_info` again and continue; record the screen the user left you on as a new screen.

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
- `app.json`: `{ "package": "<package>", "displayName": "<from Play Store>", "versionCode": 0, "versionName": "<string or null>", "device": "<AVD name>", "capturedAt": "<ISO date>" }`.
- `flows.json`: `[ { "name": "onboarding", "steps": [ { "screen": "001", "action": "tap 'Get started'" }, { "screen": "002", "action": null } ] } ]`. A flow is an ordered list of screen ids; each step's `action` is what you did on that screen to reach the next one, `null` on the last step. A screen may appear in several flows.
- `gaps.json`: `[ { "reachedFrom": "005", "action": "tap 'Pay'", "reason": "FLAG_SECURE screen: screenshot returned a black image and ui_dump returned no elements" } ]`.

Ids are zero-padded, three digits, in the order you first saw the screens.

## FLAG_SECURE and blocked screens

If `screen_screenshot` returns a black image and `ui_dump` returns few or no elements, the screen is a FLAG_SECURE screen. Do not retry and do not write a `screens/` folder for it. Add an entry to `gaps.json` with the reason and go back with `ui_press_key` key `back`.

## What the server does not do

No crawler, no manifest, no model, no cropping, no scroll stitching, no dark-mode variants, no demo-mode status bar. You create every file above yourself. A `device_demo_mode` step for a clean status bar is a possible future Tool; do not rely on it.

## When done

Report: the dataset path, the number of screens, the flows written and every gap with its reason.
