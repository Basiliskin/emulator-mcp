export const SERVER_INSTRUCTIONS = `emulator-mcp drives Android emulators via adb and an iPhone. Descriptions carry parameters and errors; this is workflow and rules.

Loop: device_list, then device_boot if nothing is booted. Per screen: screen_info (package, activity, screen_signal), screen_screenshot with max_width to keep the Inline Image small, then ui_dump to list elements. Act with ui_tap_element (by text or id) or ui_tap. With ui_tap, ui_swipe or ui_press_key call screen_wait_for_change BEFORE the action; with ui_tap_element do not (its dump collides with the wait's: UI_DUMP_FAILED), compare screen_signal from screen_info after. Then re-read the screen. changed:false after a timeout is not an error.

Coordinates: ui_tap and ui_swipe take points in the Inline Image you were shown, with its size and the Screen Size (shownSize and screenSize of the screenshot result). ui_dump bounds are pixels on Android, points on the iPhone.

Rules:
- Sign in with ui_type_secret after focusing the field with ui_tap_element (\`totp\` for a configured code field); no screenshot or ui_dump between typing and the sign-in tap. Hand over at Google sign-in, other codes, payment, a missing Secret.
- Never ask for credentials in chat and never type them with ui_type.
- A screen the device refuses to capture (FLAG_SECURE) is a gap: record it, move on.
- open_url opens a link, e.g. a market:// Play Store page.
- An iPhone supports screen_screenshot and ui_dump only; others refuse it (UNSUPPORTED_ON_PHYSICAL_DEVICE): do not retry.`;
