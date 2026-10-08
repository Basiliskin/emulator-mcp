# Horizon 33 — iPhone page-source probe

Date: 2026-10-08
Phone: iPhone 13 Pro (iPhone14,2), iOS 26.7.1
Appium 3.8.0, xcuitest driver 12.15.1, WebDriverAgent 16.14.1
Session capabilities: as in `docs/physical-iphone-setup.md` step 4 (own team id and WebDriverAgent bundle id).

## Commands

```bash
curl -s -X POST http://127.0.0.1:4723/session -H 'Content-Type: application/json' -d @caps.json
curl -s http://127.0.0.1:4723/session/$SESSION/source | jq -r .value > page-source.xml
curl -s http://127.0.0.1:4723/session/$SESSION/window/rect
curl -s http://127.0.0.1:4723/session/$SESSION/screenshot
```

A stale WebDriverAgent `xcodebuild` left over from an earlier run made every UI call fail with `XCTDaemonErrorDomain Code=41 "Not authorized for performing UI testing actions"` (Appium logged `Will reuse previously cached WDA instance`). Killing that process and opening a fresh session fixed it.

## Captures

| File | Screen | Bytes | `grep -c XCUIElementType` | Seconds for `/source` |
|---|---|---|---|---|
| `appium-page-source.home.xml` | iPhone home screen (SpringBoard) | 74,007 | 507 | 6.3 |
| `appium-page-source.text-field.xml` | Settings with the search field focused and the keyboard up | 93,567 | 583 | 6.4 (6.0 on a repeat) |

Redacted by hand in the text-field file: the Apple Account display name (now `Account Name`) and the Wi-Fi network name (now `Network`); the original values are not recorded here. The home screen needed no edit: it holds app names and badge counts only. No UDID, email, phone number or notification text appears in either file.

## Facts the mapper relies on

- **Root.** `<AppiumAUT>` wraps one `XCUIElementTypeApplication`. Home screen: `<XCUIElementTypeApplication type="XCUIElementTypeApplication" name=" " label=" " … bundleId="com.apple.springboard">`; text-field: `name="Settings" … bundleId="com.apple.Preferences"`. The root has `x="0" y="0" width="320" height="693"`.
- **Nesting.** Nested, up to 54 spaces of indent (home) and 42 (text-field). Example: `XCUIElementTypeApplication > XCUIElementTypeWindow > XCUIElementTypeOther > …`. Empty elements are self-closing (`<XCUIElementTypeOther … traits=""/>`).
- **Attributes on every element** (328 of 328 in home): `type`, `enabled`, `visible`, `accessible`, `x`, `y`, `width`, `height`, `index`, `traits`. `name`, `label` and `value` are optional (home: name 123, label 107, value 33 of 328). `processId` and `bundleId` appear only on the root. `placeholderValue` appears on the search field only: `<XCUIElementTypeSearchField … value="Deve" name="Search" label="Search" … placeholderValue="Search" traits="SearchField">`.
- **No `focused` attribute.** `grep -c 'focused="true"'` is 0 although the search field was focused. The focused field is recognisable by `value="Deve"` and by an `XCUIElementTypeKeyboard` being present: `<XCUIElementTypeKeyboard … visible="true" … x="0" y="402" width="320" height="233">`.
- **Element types seen.** home: Other 192, Icon 63, Image 37, StaticText 19, Window 9, Button 3, ScrollView 2, StatusBar 1, PageIndicator 1, Application 1. text-field: Other 207, StaticText 41, Image 37, Key 35, Button 31, Cell 23, Window 3, Switch 2, CollectionView 2, Toolbar 1, SearchField 1, Keyboard 1.
- **Unit.** x, y, width, height are points. The window is 320 x 693 points (`window/rect` returned `{"x":0,"y":0,"width":320,"height":693}`) and the screenshot of the same screen is 960 x 2078 pixels: a ratio of 3 (960/320 = 3.0, 2078/693 = 2.998).
- **Screen size.** Read it from the root `XCUIElementTypeApplication` width and height, or from `GET /window/rect`.
- **Hidden and off-screen elements are included.** `visible="false"` is on 150 of 328 elements (home) and 259 of 385 (text-field). Off-screen frames appear: `<XCUIElementTypeOther … visible="false" … x="-16" y="-1347" width="352" height="1494">`. Zero-size elements appear too: `<XCUIElementTypeIcon … x="0" y="0" width="0" height="0">`, and `XCUIElementTypeKey name="Padding-Left" … visible="false" width="0" height="0"`.
- **Keys.** Keyboard keys are `XCUIElementTypeKey` with `label` equal to the letter (`a`…`z`, `shift`, `delete`, `numbers`, `search`).
- **Secure text field: not captured.** Neither screen had one, and the Wi-Fi "Other Network" screen that has one could not be reached reliably. The type is expected to be `XCUIElementTypeSecureTextField`, but that is from Appium documentation, not from a capture. The mapper phase must treat it as unverified.
- **Visibility rule the mapper applies.** Elements with `visible` other than `true` are dropped. In the text-field capture they are covered or off-page: the Settings rows under the search overlay (line 62, `com.apple.settings.airplaneMode`, `visible="false"`) and the dimming overlay (line 22, `AdditionalDimmingOverlay`, `x="-120"`). The matching rows that are on screen, such as the search field (`visible="true"`), are kept. `focused` is derived from a visible `XCUIElementTypeKeyboard`, since no `focused` attribute exists.
