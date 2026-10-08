# Horizon 41 — iPhone dataset walk probe

Date: 2026-10-08
Status: **ran** for the 3-screen walk, the way back, the `app_info` and display-name findings and `ui_type_secret`; **not run**: a login screen and a password field (the app has none), any system dialog (none appeared), a locked phone, a genuine second visit to a screen after leaving it.

Phone "Sergey Phone" (iPhone 13 Pro), iOS 26.7.1, UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`. Built server `node dist/interface/main.js` driven over MCP stdio by a throwaway driver script, one server process per batch of requests; every request below went through the Tools, none straight to Appium. The server needed `APPIUM_XCODE_ORG_ID` and `APPIUM_WDA_BUNDLE_ID` as well as `APPIUM_URL`; without them every Tool answers `APPIUM_UNAVAILABLE` ("… is not set") before touching the phone. Elapsed times are the driver's wall-clock time around each call.

**App named by the person: Settings, `com.apple.Preferences`** (built in). The person chose it from a short list when asked. Nothing was installed, uninstalled, bought, sent, confirmed or typed. Settings was already open on a deep page (Contacts Accounts) when the walk began and was left on its root page.

## Requests and results

`Signal` is the `screen_signal` of `screen_info`. `n` is the element count of a `ui_dump`. Screen size is 320×693 points in `ui_dump`; the screenshot is 960×2078 pixels, shown at 400×866.

| # | Request | Result |
|---|---|---|
| 1 | `app_info` `appId: com.apple.Preferences` | `{"ok":true,"app":{"id":"com.apple.Preferences","installed":true,"versionName":"1"}}` 2.42 s. Installed before the first tap. |
| 2 | `screen_info` | `package: com.apple.AppStore`, signal `8550ea5d…ffd3` 2.78 s. Settings was not launched yet; the package named is not the app in front. |
| 3 | `app_launch` `appId: com.apple.Preferences` | `{"ok":true,"app":{"id":"com.apple.Preferences"}}` 0.39 s. |
| 4 | `screen_info` | `package: com.apple.AppStore` again, signal `fb6de3cc…ddbb` 2.76 s. **Screen 1** is on the phone (R5). The package field was wrong right after launch. |
| 5 | `ui_dump` | Screen 1 is "Contacts Accounts" (nav bar, back button `BackButton` labelled "Contacts", rows iCloud, Gmail, Add Account, Fetch New Data). The element count of this call was not captured. |
| 6 | `screen_screenshot` `max_width: 400` | `shownSize` 400×866, `screenSize` 960×2078, 115625 bytes, 1.58 s; file path returned. |
| 7 | `ui_dump` (screen 1 again) | n = 62, screen 320×693 1.17 s. Buttons carry the label as `text`; the `id` is a UUID for the account rows and a name (`ADD_ACCOUNT`, `FETCH_NEW_DATA`, `BackButton`) for others. |
| 8 | `ui_tap_element` `id: BackButton` | ok, element text "Contacts", `screenPoint` (38,61) 1.97 s. |
| 9 | `screen_info` | `package: com.apple.Preferences`, signal `745e41d3…0c7c` 4.83 s. **Screen 2** = "Contacts". |
| 10 | `ui_dump` | n = 75. Back button `BackButton` labelled "Apps"; rows Contacts Accounts (`ACCOUNTS`), Siri, Search, Share Name and Photo. |
| 11 | `ui_tap_element` `id: ACCOUNTS` | `ELEMENT_NOT_UNIQUE`: 2 elements match (a Cell and a Button with the same id and text); nothing tapped 3.84 s. The hint says to give text and id or use `ui_tap`. |
| 12 | `screen_info` | signal `745e41d3…0c7c`, equal to R9 (nothing changed, as expected after R11) 4.73 s. |
| 13 | `ui_swipe` image (1,430)→(300,430), default 300 ms, sizes 400×866 / 320×693 | ok, real points (1,344)→(240,344) 2.26 s. |
| 14 | `screen_info` | signal `745e41d3…0c7c`, **unchanged**: the slow edge swipe did not go back 4.85 s. |
| 15 | `ui_tap_element` `id: BackButton` | ok, element text "Apps" 3.41 s. |
| 16 | `screen_info` | signal `603c3c40…d3df` 3.83 s. **Screen 3** = "Apps". |
| 17 | `ui_dump` | n = 132. Back button labelled "Settings"; "Default Apps" and an alphabetical list of installed apps, each a Button whose `text` is the display name and whose `id` is the bundle id (e.g. `AccuWeather` → `com.yourcompany.TestWithCustomTabs`, `App Store` → `com.apple.AppStore`) 2.00 s. |
| 18 | `ui_swipe` (0,430)→(320,430), 800 ms | ok, real points (0,344)→(256,344) 4.24 s. |
| 19 | `screen_info` | signal `603c3c40…d3df`, **unchanged**: the slow swipe did not go back 3.67 s. |
| 20 | `ui_swipe` (4,430)→(390,430), 150 ms | ok, real points (3,344)→(312,344) 2.79 s. |
| 21 | `screen_info` | signal `1ccd25f5…6be2`, **changed** 3.54 s. |
| 22 | `ui_tap_element` `id: BackButton` | `ELEMENT_NOT_FOUND` 1.91 s. |
| 23 | `screen_info` | signal `1ccd25f5…6be2`, equal to R21 3.56 s. |
| 24 | `ui_type_secret` with `appId` | Input validation error: the argument is named `app_id`. Not a phone result. |
| 25 | `ui_type_secret` `app_id: com.apple.Preferences`, `kind: password` | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed 00008110-000C65C82132801E","hint":"Call device_list to see available devices."}}` 0.04 s. Nothing typed. |
| 26 | `ui_dump` | n = 124. The Settings root page (Apple Account, Airplane Mode, Wi-Fi, Bluetooth, Cellular, …). No back button. R21's change was the way back from "Apps" to the root. |
| 27 | `ui_tap_element` `id: com.apple.settings.general` | ok, element bounds [16,617][304,670], `screenPoint` (160,643) 4.03 s. |
| 28 | `screen_info` | signal `1dabe0ec…1147` 12.21 s. |
| 29 | `ui_swipe` (4,430)→(390,430), 150 ms | ok 2.50 s. |
| 30 | `screen_info` | signal `1dabe0ec…1147`, unchanged 11.90 s. |
| 31 | `ui_dump` | n = 130. The screen is Settings **search**, with suggestions and the on-screen keyboard (Key Q…, `delete`, `space`). The General page was not opened: the General button's bounds lie under the search field, and the tap landed on search. Nothing was typed. |
| 32 | `ui_tap_element` `text: close` | ok, bounds [265,330][303,368] 8.37 s. |
| 33 | `screen_info` | signal `88897107…e8314e` 4.48 s. |
| 34 | `ui_dump` | n = 109, the Settings root again (R26 had n = 124). |

## Findings

**The way back.** `ui_tap_element` with `id: BackButton` goes back one screen on a pushed page and changes the Screen Signal (R8→R9, R15→R16). The button's `text` is the title of the previous page, so a screen's own `id` is stable while its label is not. On the root page the id does not exist (R22). An edge swipe works only when fast: 300 ms (R13/R14) and 800 ms (R18/R19) left the signal unchanged, 150 ms from x=4 to the far side changed it and landed on the root (R20/R21/R26). The swipe moved from Apps to the root, which was one page back.

**Dialogs.** None appeared during the walk (notifications, tracking, location, Face ID): not run, nothing was learnt about what the agent can do about one.

**Login screen and password field.** Not run: Settings has none. `ui_type_secret` on the iPhone answers `DEVICE_NOT_FOUND`, not an "unsupported on the phone" code, and typed nothing (R25).

**`app_info` and the display name.** `app_info` returns `id`, `installed` and `versionName`; for Settings `versionName` is `"1"` and the real version was not checked against the phone. It has no display name. The display name is readable in `ui_dump` of Settings → Apps (R17), where each row pairs the name with the bundle id; it was not read from the app's own screens.

**Screen Signal.** The same screen read twice with no change in between gave the same signal (R9/R12, R21/R23). Visits after leaving a screen and coming back were not run. The Settings root had signals `1ccd25f5…` (n = 124, R21/R26) and `88897107…` (n = 109, R33/R34): two readings of the root page differ, cause not found.

**Package and speed.** `screen_info.package` named `com.apple.AppStore` in R2 and R4 though Settings was in front after R3, then `com.apple.Preferences` from R9. `screen_info` took 2.8–4.9 s and 11.9–12.2 s on R28/R30, while `ui_dump` took 1.2–3.3 s.

**Read only.** No request tapped anything beyond navigation, a search field and a search-close button. `ui_dump` of Settings shows a person's name, Wi-Fi name and the installed app list.

## Decisions

1. **Go back with `ui_tap_element` `id: BackButton`** (R8, R15); use a fast edge swipe (150 ms from x≈4 across the screen) only if no `BackButton` is present (R20). Slow swipes do nothing (R13, R18). Check the Screen Signal after every back.
2. **Taps by `id` can be ambiguous** (R11): when `ELEMENT_NOT_UNIQUE` comes back, tap again with `text` and `id` or with `ui_tap` on the centre of the bounds. A button under the search field can land on search (R27, R31): read the screen after every tap.
3. **Do not claim anything about dialogs, logins or password fields yet.** They were not run (R25 only shows the secret refusal and its code). The skill should send the agent to `ui_dump` first and to hand over on a login screen, as for Android.
4. **The app's display name comes from `ui_dump` of Settings → Apps (R17), not from `app_info`** (R1): the skill should not promise a name or a version from `app_info`.
5. **`screen_info.package` is not reliable on the iPhone right after launch** (R2, R4): the skill should say to trust the Screen Signal and `ui_dump` over the package.
6. **`screen_info` on the iPhone can take 12 s** (R28, R30): the skill should not treat a slow call as a failure.
7. **The `ui_type_secret` error on the iPhone is `DEVICE_NOT_FOUND`** (R25): the rules phase must not describe it as `UNSUPPORTED_ON_PHYSICAL_DEVICE`; or the Tool should be changed first.

What this walk could not show, so the skill must not state it: how the phone reacts on a login screen or a password field, what a system dialog looks like in `ui_dump`, what the locked phone returns, that a Screen Signal matches on a real second visit, and the real version of an app.
