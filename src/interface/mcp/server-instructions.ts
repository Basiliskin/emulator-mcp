export const SERVER_INSTRUCTIONS = `emulator-mcp drives Android emulators via adb and lists a connected iPhone. Tool descriptions carry parameters and errors; this is workflow and rules.

Loop: device_list, then device_boot if nothing is booted. Per screen: screen_info (package, activity, screen_signal), screen_screenshot with max_width to keep the Inline Image small, then ui_dump to list elements. Act with ui_tap_element (by text or id) or ui_tap. With ui_tap, ui_swipe or ui_press_key call screen_wait_for_change BEFORE the action; with ui_tap_element do not (its own dump collides with the wait's and fails with UI_DUMP_FAILED), tap and then compare screen_signal from screen_info. Then re-read the screen. changed:false after a timeout is a result, not an error.

Coordinates: ui_tap and ui_swipe take points in the Inline Image you were shown, together with its size and the Screen Size (the screenshot result's shownSize and screenSize). ui_dump bounds are real screen pixels.

Rules:
- Sign in with ui_type_secret after focusing the field with ui_tap_element (\`totp\` for a configured code field); no screenshot or ui_dump between typing and the sign-in tap. Hand over at Google sign-in, other codes, payment or a missing Secret.
- Never ask for credentials in chat and never type them with ui_type.
- A screen the device refuses to capture (FLAG_SECURE) is a gap: record the reason and move on, no retry.
- open_url opens a link, e.g. a market:// page to reach an app's Play Store screen.
- UI Tools support Android only.`;
