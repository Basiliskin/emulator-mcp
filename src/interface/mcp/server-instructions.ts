export const SERVER_INSTRUCTIONS = `emulator-mcp drives Android emulators and an iPhone. Descriptions hold parameters and errors; this is workflow.

Loop: device_list, device_boot if none is booted. Per screen: screen_info (package, activity, screen_signal), screen_screenshot with max_width (small image), ui_dump for elements. Act with ui_tap_element or ui_tap. With ui_tap, ui_swipe or ui_press_key call screen_wait_for_change BEFORE the action; with ui_tap_element do not (its dump collides: UI_DUMP_FAILED), compare screen_signal from screen_info after. changed:false on timeout is no error.

Coordinates: ui_tap and ui_swipe take points in the Inline Image shown (shownSize and screenSize of the screenshot). ui_dump bounds: pixels on Android, points on the iPhone.

Rules:
- Sign in: focus the field with ui_tap_element, then type the Secret the person set in the server env (\`totp\` for a configured code field); no screenshot or ui_dump between typing and the sign-in tap. Hand over: Google sign-in, SMS or email codes, payment, no Secret.
- Never ask for credentials in chat or type them via ui_type.
- FLAG_SECURE screen refusing capture: move on.
- On an iPhone never confirm a purchase, subscription, send, post, call or delete: stop, hand over. Uninstall only an app the person named.
- Free App Store app: app_install_from_store; the person confirms on the phone; no password typed.
- iPhone back: ui_tap_element id BackButton, else a fast 150 ms swipe from x=4; slow swipes do nothing.
- An iPhone supports screen_screenshot, screen_info, screen_wait_for_change, ui_dump, ui_tap, ui_tap_element, ui_swipe, ui_type, ui_type_secret, app_info, app_launch, app_terminate, app_uninstall, app_install_from_store, open_url and ui_press_key (home, volume_up, volume_down); others refuse it (UNSUPPORTED_ON_PHYSICAL_DEVICE), do not retry.`;
