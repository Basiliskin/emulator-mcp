Yes — if you choose **Option A: Native app automation** and want to use **`adb shell input` + `xcrun simctl`**, that is a good low-level foundation.

But there is one very important limitation:

> **Android:** `adb shell input` can handle tap, swipe, text, keyevents.  
> **iOS:** `xcrun simctl` can handle simulator lifecycle, app install/launch, screenshots, open URL, logs, privacy, etc., but it does **not** provide a fully reliable native CLI for tapping UI elements, typing into fields, or dumping UI hierarchy.  
> For real iOS UI automation, you usually need **Appium/XCUITest**, **WebDriverAgent**, or **idb**.

So the best plan is:

- **Android MVP:** full native automation using `adb shell input`
- **iOS MVP:** lifecycle + screenshots + logs + app launch/open URL using `xcrun simctl`
- **iOS UI interaction phase:** add `idb` or Appium later, unless you accept limited iOS support

---

# 1. Target Scope

## Supported actions

You want:

```text
install APK / .app
launch app
tap buttons
type text
verify UI state
take screenshots
read logs
```

Using:

```text
Android: adb shell input
iOS: xcrun simctl
```

---

# 2. Feature Feasibility Matrix

| Feature                |       Android using `adb` |                  iOS using `xcrun simctl` |
| ---------------------- | ------------------------: | ----------------------------------------: |
| List devices/emulators |                        ✅ |                                        ✅ |
| Boot device            |                        ✅ |                                        ✅ |
| Shutdown device        |                        ✅ |                                        ✅ |
| Install app            |                    ✅ APK |                 ✅ `.app` simulator build |
| Uninstall app          |                        ✅ |                                        ✅ |
| Launch app             |                        ✅ |                                        ✅ |
| Terminate app          |                        ✅ |                                        ✅ |
| Clear app data         |                        ✅ | ⚠️ partial / uninstall or reset simulator |
| Screenshot             |                        ✅ |                                        ✅ |
| Record screen          |                        ✅ |                                        ✅ |
| Open URL               |                        ✅ |                                        ✅ |
| Read logs              |                        ✅ |                                        ✅ |
| Tap coordinates        |                        ✅ |          ❌ not reliable with simctl only |
| Tap by UI selector     |  ⚠️ with UIAutomator dump |                   ❌ needs Appium/idb/WDA |
| Type text              | ⚠️ works for simple ASCII |            ❌/⚠️ limited with simctl only |
| Swipe                  |                        ✅ |                       ❌ needs Appium/idb |
| Press back/home        |                        ✅ |             ⚠️ limited without extra tool |
| Verify UI state        | ✅ via `uiautomator dump` |     ❌ needs Appium/idb or screenshot/OCR |

---

# 3. Recommended MVP Strategy

## Phase 1: Android Native Automation

Use:

```bash
adb
adb shell input
adb shell uiautomator
adb logcat
```

This gives you:

- install APK
- launch app
- tap
- swipe
- type text
- press keys
- screenshot
- UI dump
- verify UI state
- logs

## Phase 2: iOS Simulator Lifecycle

Use:

```bash
xcrun simctl
```

This gives you:

- list simulators
- boot simulator
- shutdown simulator
- install `.app`
- launch app
- terminate app
- screenshot
- record video
- open URL
- logs
- permissions
- push notifications

## Phase 3: iOS UI Automation

For actual iOS tap/type/verify UI, add one of:

### Recommended: Appium + XCUITest

Best for:

- stable selectors
- accessibility ids
- text fields
- waits
- gestures
- future Safari automation

### Lighter option: Facebook `idb`

Possible for:

- tap coordinates
- type text
- describe UI
- simulator control

But maintenance and compatibility can vary.

### Not recommended for production: AppleScript/cliclick

This can click the Simulator window by screen coordinates, but it is fragile because:

- Simulator window position changes
- display scaling changes
- Retina scaling changes
- focus issues
- not real device coordinate injection

Use only as a hacky prototype.

---

# 4. MCP Design for Native App Automation

Your MCP server can expose a small set of cross-platform tools.

## Core tools

```text
device_list
device_boot
device_shutdown
device_status

app_install
app_uninstall
app_launch
app_terminate
app_clear_data
app_info

screen_screenshot
screen_record_start
screen_record_stop

ui_tap
ui_swipe
ui_type
ui_press_key
ui_dump
ui_wait_for
ui_assert

log_read
log_clear

open_url
set_permission
```

---

# 5. Normalized MCP Tool Definitions

## `device_list`

Lists available Android emulators and iOS simulators.

### Android backend

```bash
adb devices -l
emulator -list-avds
```

### iOS backend

```bash
xcrun simctl list devices -j
```

### Output example

```json
{
  "devices": [
    {
      "id": "emulator-5554",
      "platform": "android",
      "name": "Pixel_7_API_34",
      "state": "booted",
      "type": "emulator"
    },
    {
      "id": "1D2C3F4A-9B6E-4C1B-9A2D-9C4D2F3E8A12",
      "platform": "ios",
      "name": "iPhone 15",
      "state": "Shutdown",
      "type": "simulator"
    }
  ]
}
```

---

## `device_boot`

Boots a device.

### Android

```bash
emulator -avd Pixel_7_API_34
```

Wait for boot:

```bash
adb -s emulator-5554 shell getprop sys.boot_completed
```

Expected output:

```text
1
```

### iOS

```bash
xcrun simctl boot "iPhone 15"
```

or by UDID:

```bash
xcrun simctl boot 1D2C3F4A-9B6E-4C1B-9A2D-9C4D2F3E8A12
```

---

## `device_shutdown`

### Android

```bash
adb -s emulator-5554 emu kill
```

### iOS

```bash
xcrun simctl shutdown 1D2C3F4A-9B6E-4C1B-9A2D-9C4D2F3E8A12
```

---

# 6. App Management Tools

## `app_install`

### Android

```bash
adb -s emulator-5554 install -r /path/to/app.apk
```

### iOS

```bash
xcrun simctl install booted /path/to/MyApp.app
```

Important:

- Android: use `.apk`
- iOS simulator: use `.app` built for simulator
- `.ipa` usually does not install directly on simulator

---

## `app_uninstall`

### Android

```bash
adb -s emulator-5554 uninstall com.example.app
```

### iOS

```bash
xcrun simctl uninstall booted com.example.app
```

---

## `app_launch`

### Android

Simple launch using monkey:

```bash
adb -s emulator-5554 shell monkey -p com.example.app -c android.intent.category.LAUNCHER 1
```

Or launch specific activity:

```bash
adb -s emulator-5554 shell am start -n com.example.app/.MainActivity
```

### iOS

```bash
xcrun simctl launch booted com.example.app
```

Optional with console output:

```bash
xcrun simctl launch --console-pty booted com.example.app
```

---

## `app_terminate`

### Android

```bash
adb -s emulator-5554 shell am force-stop com.example.app
```

### iOS

```bash
xcrun simctl terminate booted com.example.app
```

---

## `app_clear_data`

### Android

```bash
adb -s emulator-5554 shell pm clear com.example.app
```

### iOS

There is no perfect one-command equivalent.

Options:

1. uninstall and reinstall:

```bash
xcrun simctl uninstall booted com.example.app
xcrun simctl install booted /path/to/MyApp.app
```

2. erase simulator:

```bash
xcrun simctl erase all
```

or specific device:

```bash
xcrun simctl erase 1D2C3F4A-9B6E-4C1B-9A2D-9C4D2F3E8A12
```

3. delete app container data if possible, but this is more advanced.

For MVP, define iOS `app_clear_data` as:

```json
{
  "ok": false,
  "error": {
    "code": "UNSUPPORTED_ON_IOS_SIMCTL",
    "message": "Use uninstall/install or erase simulator instead."
  }
}
```

or implement fallback to uninstall/install.

---

## `app_info`

Check if app is installed and, for an installed app, read its version.

Shipped result (Android, horizon 24):

```json
{ "app": { "id": "com.android.settings", "installed": true, "versionCode": 36, "versionName": "16" } }
```

- `versionCode` is a number. `versionName` is a string and is left out when the app declares none (the test apk).
- A missing app is a normal answer, `{ "app": { "id": "...", "installed": false } }`, with no version keys. A shut-down or still-booting device is the error `DEVICE_NOT_BOOTED`.
- Source: `pm path` first, then `dumpsys package <id>`, first `versionName=` / `versionCode=` line in the `Package [<id>]` block.
- Gaps, no adb-only route (probe: `docs/smoke/horizon-24-app-info-probe.md`): `label` (display name) — a non-literal label is only a resource id, the text sits in resources.arsc; `icon` — only a resource id, the id-to-file mapping needs resources.arsc and a guessed entry was binary AXML, not PNG.

### Android

```bash
adb -s emulator-5554 shell pm list packages com.example.app
```

Better:

```bash
adb -s emulator-5554 shell pm path com.example.app
```

If installed, returns something like:

```text
package:/data/app/...
```

### iOS

```bash
xcrun simctl get_app_container booted com.example.app app
```

If installed, returns app container path.

---

# 7. Screenshot and Recording

## `screen_screenshot`

### Android

```bash
adb -s emulator-5554 exec-out screencap -p > /tmp/screenshot.png
```

### iOS

```bash
xcrun simctl io booted screenshot /tmp/screenshot.png
```

You can also target a specific simulator:

```bash
xcrun simctl io 1D2C3F4A-9B6E-4C1B-9A2D-9C4D2F3E8A12 screenshot /tmp/screenshot.png
```

---

## `screen_record_start`

### Android

```bash
adb -s emulator-5554 shell screenrecord /sdcard/recording.mp4
```

Then pull later:

```bash
adb -s emulator-5554 pull /sdcard/recording.mp4
```

### iOS

```bash
xcrun simctl io booted recordVideo /tmp/recording.mp4
```

Stop by terminating the process.

For MCP, you need to manage the recording process:

```json
{
  "recording_id": "rec_123",
  "device_id": "emulator-5554",
  "status": "recording"
}
```

---

## `screen_record_stop`

Stop process and return file path.

```json
{
  "ok": true,
  "recording_id": "rec_123",
  "file_path": "/tmp/mobile-mcp/recordings/rec_123.mp4"
}
```

---

# 8. Input Automation

This is the most important part for your requirement:

```text
tap buttons
type text
```

---

# 9. Android Input Automation Using `adb shell input`

## Tap by coordinates

```bash
adb -s emulator-5554 shell input tap 540 1200
```

## Swipe

```bash
adb -s emulator-5554 shell input swipe 540 1800 540 800 300
```

Meaning:

```text
from x=540 y=1800
to x=540 y=800
duration=300ms
```

Swipe left:

```bash
adb -s emulator-5554 shell input swipe 900 1200 200 1200 300
```

Swipe right:

```bash
adb -s emulator-5554 shell input swipe 200 1200 900 1200 300
```

Swipe up:

```bash
adb -s emulator-5554 shell input swipe 540 1800 540 800 300
```

Swipe down:

```bash
adb -s emulator-5554 shell input swipe 540 800 540 1800 300
```

## Type text

Basic:

```bash
adb -s emulator-5554 shell input text "hello"
```

For spaces, Android `input text` often works better with `%s`:

```bash
adb -s emulator-5554 shell input text "Hello%sWorld"
```

Special characters can be unstable.

For production-grade text entry, consider:

- Appium `sendKeys`
- ADBKeyboard
- Unicode IME

But if you want to stay with `adb shell input`, start with ASCII-only text and escape spaces.

## Press keys

Back:

```bash
adb -s emulator-5554 shell input keyevent 4
```

Home:

```bash
adb -s emulator-5554 shell input keyevent 3
```

Enter:

```bash
adb -s emulator-5554 shell input keyevent 66
```

Delete/backspace:

```bash
adb -s emulator-5554 shell input keyevent 67
```

App switch / recents:

```bash
adb -s emulator-5554 shell input keyevent 187
```

Power:

```bash
adb -s emulator-5554 shell input keyevent 26
```

Volume up:

```bash
adb -s emulator-5554 shell input keyevent 24
```

Volume down:

```bash
adb -s emulator-5554 shell input keyevent 25
```

---

# 10. iOS Input Automation Reality Check

With pure `xcrun simctl`, you can do many things, but not full UI interaction.

## What `simctl` can do well

```bash
xcrun simctl boot
xcrun simctl shutdown
xcrun simctl install
xcrun simctl uninstall
xcrun simctl launch
xcrun simctl terminate
xcrun simctl screenshot
xcrun simctl recordVideo
xcrun simctl openurl
xcrun simctl push
xcrun simctl privacy
xcrun simctl spawn
xcrun simctl log
```

## What is missing or weak

`simctl` alone does not give you a stable official way to:

- tap a button by accessibility id
- tap a coordinate inside the simulator reliably
- type into a focused text field reliably
- swipe gestures reliably
- dump UI hierarchy
- wait for element visibility

Some Xcode versions may have experimental or limited `simctl io input` capabilities, but you should not build a serious iOS UI automation MCP on that alone unless you test your target Xcode version carefully.

Check locally:

```bash
xcrun simctl help io
```

If you see something like:

```text
input text
input keyevent
```

then you can experiment with it.

But for reliable iOS UI automation, plan for:

```text
Appium XCUITest
```

or:

```text
idb
```

---

# 11. iOS UI Automation Options

## Option 1: Appium + XCUITest

Recommended if you want serious iOS automation.

Capabilities:

- tap by accessibility id
- tap by xpath
- type text
- swipe
- wait for element
- UI hierarchy
- Safari automation later

Example Appium capabilities:

```json
{
  "platformName": "iOS",
  "automationName": "XCUITest",
  "deviceName": "iPhone 15",
  "udid": "1D2C3F4A-9B6E-4C1B-9A2D-9C4D2F3E8A12",
  "bundleId": "com.example.app",
  "noReset": true
}
```

## Option 2: `idb`

Facebook's iOS Development Bridge.

Possible commands:

```bash
idb list-targets
idb boot
idb shutdown
idb install
idb launch
idb screenshot
idb ui tap
idb ui text
idb ui describe-all
```

This is closer to the low-level style you want, but support and maintenance can vary.

## Option 3: AppleScript / cliclick

Not recommended for production.

It clicks the macOS Simulator window, not the iOS input system.

Issues:

- window coordinates
- display scaling
- focus
- flaky
- not portable

Use only for quick experiments.

---

# 12. UI State Verification

You asked for:

```text
verify UI state
```

This requires reading the UI tree or checking visible content.

---

## Android UI verification

Use UIAutomator dump:

```bash
adb -s emulator-5554 shell uiautomator dump /sdcard/window_dump.xml
adb -s emulator-5554 pull /sdcard/window_dump.xml
```

Then parse XML.

Example element:

```xml
<node
  text="Login"
  resource-id="com.example.app:id/login_button"
  content-desc="loginButton"
  clickable="true"
  enabled="true"
  bounds="[100,800][980,920]"
/>
```

You can verify:

- element exists
- element is enabled
- element text matches
- element is visible
- screen contains text

Example MCP tool:

```json
{
  "tool": "ui_assert",
  "device_id": "emulator-5554",
  "selector": {
    "type": "text",
    "value": "Welcome"
  },
  "expected": "visible"
}
```

---

## iOS UI verification

With pure `simctl`, there is no equivalent of `uiautomator dump`.

Options:

### 1. Use Appium

Best.

Appium can return iOS UI source:

```text
XCUITest XML/JSON hierarchy
```

### 2. Use `idb`

`idb` can describe UI elements in some setups.

### 3. Screenshot + OCR / Vision AI

Cross-platform but less deterministic.

Flow:

```text
screenshot -> OCR/vision -> detect text/button
```

This can be useful for AI agents, but it is not as reliable as native UI hierarchy.

### 4. App logs

Sometimes enough:

```text
If app logs "login_success", consider state verified.
```

But not real UI verification.

---

# 13. Proposed MCP Tool Behavior

For your Option A, I would define tools like this.

---

## `ui_tap`

### Input

```json
{
  "device_id": "emulator-5554",
  "x": 540,
  "y": 1200
}
```

or selector-based where supported:

```json
{
  "device_id": "emulator-5554",
  "selector": {
    "type": "resource_id",
    "value": "com.example.app:id/login_button"
  }
}
```

### Android implementation

If coordinates:

```bash
adb -s emulator-5554 shell input tap 540 1200
```

If selector:

1. dump UI
2. find element bounds
3. calculate center
4. tap center

Example bounds:

```text
[100,800][980,920]
```

Center:

```text
x = (100 + 980) / 2 = 540
y = (800 + 920) / 2 = 860
```

Then:

```bash
adb -s emulator-5554 shell input tap 540 860
```

### iOS implementation

Pure simctl:

```json
{
  "ok": false,
  "error": {
    "code": "UNSUPPORTED_ON_IOS_SIMCTL",
    "message": "iOS tap requires Appium, idb, or another UI automation backend."
  }
}
```

With Appium/idb later:

```text
supported
```

---

## `ui_type`

### Input

```json
{
  "device_id": "emulator-5554",
  "text": "user@example.com"
}
```

Optional:

```json
{
  "selector": {
    "type": "resource_id",
    "value": "com.example.app:id/email_input"
  }
}
```

### Android

Focus field first if selector is provided:

```bash
adb -s emulator-5554 shell input tap 540 860
```

Then:

```bash
adb -s emulator-5554 shell input text "user@example.com"
```

For spaces:

```bash
adb -s emulator-5554 shell input text "John%sDoe"
```

### iOS

Pure simctl:

```json
{
  "ok": false,
  "error": {
    "code": "UNSUPPORTED_ON_IOS_SIMCTL",
    "message": "iOS typing requires Appium, idb, or another UI automation backend."
  }
}
```

---

## `ui_swipe`

### Input

```json
{
  "device_id": "emulator-5554",
  "direction": "up",
  "distance": 0.6,
  "duration_ms": 300
}
```

### Android

Calculate coordinates from screen size.

If screen size is 1080x2400:

```text
center_x = 540
from_y = 1800
to_y = 800
```

Command:

```bash
adb -s emulator-5554 shell input swipe 540 1800 540 800 300
```

### iOS

Requires Appium/idb.

---

## `ui_press_key`

### Input

```json
{
  "device_id": "emulator-5554",
  "key": "back"
}
```

Supported normalized keys:

```text
back
home
enter
delete
app_switch
power
volume_up
volume_down
```

### Android mapping

```json
{
  "back": 4,
  "home": 3,
  "enter": 66,
  "delete": 67,
  "app_switch": 187,
  "power": 26,
  "volume_up": 24,
  "volume_down": 25
}
```

Command:

```bash
adb -s emulator-5554 shell input keyevent 4
```

### iOS

Home button and hardware buttons are not cleanly exposed through pure simctl.

Use Appium/idb if needed.

---

# 14. Log Tools

## `log_read`

### Android

Read current logs:

```bash
adb -s emulator-5554 logcat -d
```

Filter by tag:

```bash
adb -s emulator-5554 logcat -d MyApp:V *:S
```

Limit lines:

```bash
adb -s emulator-5554 logcat -d | tail -n 200
```

Clear logs:

```bash
adb -s emulator-5554 logcat -c
```

### iOS

Show recent logs:

```bash
xcrun simctl spawn booted log show --last 1m --style compact
```

Filter by process:

```bash
xcrun simctl spawn booted log show --last 2m --predicate 'process == "MyApp"' --style compact
```

Stream logs:

```bash
xcrun simctl spawn booted log stream --predicate 'process == "MyApp"' --style compact
```

For MCP, streaming logs should be managed as a background process or resource.

---

# 15. URL and Deep Link Tools

## `open_url`

### Android

```bash
adb -s emulator-5554 shell am start -a android.intent.action.VIEW -d "https://example.com"
```

### iOS

```bash
xcrun simctl openurl booted "https://example.com"
```

This works very well for opening Safari or deep links.

---

# 16. Permission Tools

## `set_permission`

### Android

Grant:

```bash
adb -s emulator-5554 shell pm grant com.example.app android.permission.CAMERA
```

Revoke:

```bash
adb -s emulator-5554 shell pm revoke com.example.app android.permission.CAMERA
```

### iOS

```bash
xcrun simctl privacy booted grant photos com.example.app
```

Other examples:

```bash
xcrun simctl privacy booted grant camera com.example.app
xcrun simctl privacy booted grant location com.example.app
xcrun simctl privacy booted grant notifications com.example.app
```

Reset:

```bash
xcrun simctl privacy booted reset photos com.example.app
```

---

# 17. MCP Tool Mapping Table

Here is the practical mapping.

| MCP Tool            | Android                          | iOS                             |
| ------------------- | -------------------------------- | ------------------------------- |
| `device_list`       | `adb devices -l`                 | `xcrun simctl list devices -j`  |
| `device_boot`       | `emulator -avd ...`              | `xcrun simctl boot ...`         |
| `device_shutdown`   | `adb emu kill`                   | `xcrun simctl shutdown ...`     |
| `app_install`       | `adb install -r`                 | `xcrun simctl install`          |
| `app_uninstall`     | `adb uninstall`                  | `xcrun simctl uninstall`        |
| `app_launch`        | `adb shell monkey` or `am start` | `xcrun simctl launch`           |
| `app_terminate`     | `adb shell am force-stop`        | `xcrun simctl terminate`        |
| `app_clear_data`    | `adb shell pm clear`             | uninstall/install or erase      |
| `screen_screenshot` | `adb exec-out screencap -p`      | `xcrun simctl io screenshot`    |
| `screen_record`     | `adb shell screenrecord`         | `xcrun simctl io recordVideo`   |
| `ui_tap`            | `adb shell input tap`            | needs Appium/idb                |
| `ui_swipe`          | `adb shell input swipe`          | needs Appium/idb                |
| `ui_type`           | `adb shell input text`           | needs Appium/idb                |
| `ui_press_key`      | `adb shell input keyevent`       | limited                         |
| `ui_dump`           | `uiautomator dump`               | needs Appium/idb                |
| `log_read`          | `adb logcat`                     | `xcrun simctl spawn booted log` |
| `open_url`          | `adb shell am start VIEW`        | `xcrun simctl openurl`          |
| `set_permission`    | `pm grant/revoke`                | `simctl privacy`                |

---

# 18. Important Design Decision

You need to decide what your MCP promises for iOS.

## Strict `xcrun simctl` only

If you only use `xcrun simctl`, then iOS tools should be limited to:

```text
device_list
device_boot
device_shutdown
app_install
app_uninstall
app_launch
app_terminate
screen_screenshot
screen_record
open_url
log_read
set_permission
```

And these tools should return unsupported:

```text
ui_tap
ui_swipe
ui_type
ui_press_key
ui_dump
ui_assert
```

This is honest and stable.

## Full native automation

If you want iOS tap/type/verify UI, add:

```text
Appium XCUITest
```

or:

```text
idb
```

I recommend Appium if this is meant to be a serious MCP.

---

# 19. Suggested MCP Architecture

```text
MCP Server
│
├── Tool Router
│
├── Device Manager
│   ├── Android Device Provider
│   └── iOS Device Provider
│
├── Native Action Driver
│   ├── Android ADB Input Driver
│   ├── iOS Simctl Driver
│   └── Optional iOS UI Driver
│       ├── Appium XCUITest
│       └── idb
│
├── UI State Reader
│   ├── Android UIAutomator Parser
│   ├── Optional Appium Source Parser
│   └── Optional Screenshot/OCR Reader
│
├── Artifact Manager
│   ├── screenshots
│   ├── ui dumps
│   ├── logs
│   └── recordings
│
└── Process Manager
    ├── emulator processes
    ├── recording processes
    ├── log streaming processes
    └── Appium sessions
```

---

# 20. Suggested Driver Interface

You can define a common interface.

```typescript
interface NativeDeviceDriver {
  listDevices(): Promise<Device[]>;
  boot(deviceId: string): Promise<void>;
  shutdown(deviceId: string): Promise<void>;

  installApp(deviceId: string, appPath: string): Promise<void>;
  uninstallApp(deviceId: string, appId: string): Promise<void>;
  launchApp(deviceId: string, appId: string): Promise<void>;
  terminateApp(deviceId: string, appId: string): Promise<void>;

  screenshot(deviceId: string, outputPath: string): Promise<void>;
  readLogs(deviceId: string, options: LogOptions): Promise<string>;

  tap(deviceId: string, point: Point): Promise<ActionResult>;
  swipe(deviceId: string, gesture: SwipeGesture): Promise<ActionResult>;
  typeText(deviceId: string, text: string): Promise<ActionResult>;
  pressKey(deviceId: string, key: string): Promise<ActionResult>;

  dumpUi(deviceId: string): Promise<UiTree>;
}
```

Then:

```typescript
class AndroidAdbDriver implements NativeDeviceDriver {}
class IosSimctlDriver implements NativeDeviceDriver {}
class IosAppiumDriver implements NativeDeviceDriver {}
```

For iOS simctl-only:

```typescript
class IosSimctlDriver implements NativeDeviceDriver {
  async tap(): Promise<ActionResult> {
    throw new McpError("UNSUPPORTED_ON_IOS_SIMCTL");
  }
}
```

---

# 21. Android UI Verification Plan

For Android, implement a simple UI parser.

## Dump command

```bash
adb -s emulator-5554 shell uiautomator dump /sdcard/window_dump.xml
adb -s emulator-5554 pull /sdcard/window_dump.xml /tmp/window_dump.xml
```

## Parse XML into normalized elements

Example:

```json
{
  "elements": [
    {
      "text": "Login",
      "resource_id": "com.example.app:id/login_button",
      "content_desc": "loginButton",
      "class": "android.widget.Button",
      "bounds": {
        "left": 100,
        "top": 800,
        "right": 980,
        "bottom": 920
      },
      "clickable": true,
      "enabled": true,
      "visible": true
    }
  ]
}
```

## Find element

Supported selector types:

```json
{
  "type": "text",
  "value": "Login"
}
```

```json
{
  "type": "resource_id",
  "value": "com.example.app:id/login_button"
}
```

```json
{
  "type": "content_desc",
  "value": "loginButton"
}
```

## Tap element

1. Find element
2. Parse bounds
3. Calculate center
4. Run:

```bash
adb -s emulator-5554 shell input tap x y
```

---

# 22. Android Text Input Strategy

`adb shell input text` is okay for simple text, but has limits.

## Basic rules

For MVP:

- support ASCII only
- replace spaces with `%s`
- escape shell-sensitive characters
- avoid quotes where possible

Example:

```text
Hello World
```

becomes:

```text
Hello%sWorld
```

Command:

```bash
adb -s emulator-5554 shell input text "Hello%sWorld"
```

## Better future option

Use ADBKeyboard:

```bash
adb shell am broadcast -a ADB_INPUT_TEXT --es msg "Hello World"
```

But that requires installing ADBKeyboard.

If you want pure `adb shell input`, start simple.

---

# 23. iOS Logs Strategy

For iOS, logs can be noisy. Use predicates.

## General logs

```bash
xcrun simctl spawn booted log show --last 2m --style compact
```

## App-specific logs

```bash
xcrun simctl spawn booted log show --last 2m --predicate 'process == "MyApp"' --style compact
```

## Subsystem logs

If your app logs with a subsystem:

```bash
xcrun simctl spawn booted log show --last 2m --predicate 'subsystem == "com.example.app"' --style compact
```

## Stream logs

```bash
xcrun simctl spawn booted log stream --predicate 'process == "MyApp"' --style compact
```

For MCP, expose:

```text
log_read
log_stream_start
log_stream_stop
```

---

# 24. Artifact Output Design

Every important action should save artifacts.

Example directory:

```text
/tmp/mobile-mcp/
├── screenshots/
│   ├── emulator-5554-20260101-120000.png
│   └── iphone15-20260101-120005.png
├── ui/
│   ├── emulator-5554-20260101-120000.xml
│   └── iphone15-20260101-120005.json
├── logs/
│   ├── emulator-5554-logcat.txt
│   └── iphone15-syslog.txt
└── recordings/
    ├── emulator-5554.mp4
    └── iphone15.mp4
```

Action result example:

```json
{
  "ok": true,
  "action": "ui_tap",
  "device_id": "emulator-5554",
  "duration_ms": 780,
  "artifacts": {
    "screenshot_before": "/tmp/mobile-mcp/screenshots/before.png",
    "screenshot_after": "/tmp/mobile-mcp/screenshots/after.png",
    "ui_dump_before": "/tmp/mobile-mcp/ui/before.xml",
    "ui_dump_after": "/tmp/mobile-mcp/ui/after.xml",
    "logs_tail": "/tmp/mobile-mcp/logs/logcat-tail.txt"
  }
}
```

This is very useful for AI agents.

---

# 25. Error Codes

Use clear errors.

```text
DEVICE_NOT_FOUND
DEVICE_NOT_BOOTED
DEVICE_BUSY
APP_NOT_INSTALLED
APP_LAUNCH_FAILED
SCREENSHOT_FAILED
UI_DUMP_FAILED
ELEMENT_NOT_FOUND
TEXT_INPUT_FAILED
UNSUPPORTED_ON_ANDROID
UNSUPPORTED_ON_IOS_SIMCTL
ADB_NOT_FOUND
XCRUN_NOT_FOUND
SIMULATOR_NOT_FOUND
COMMAND_TIMEOUT
```

Example:

```json
{
  "ok": false,
  "error": {
    "code": "UNSUPPORTED_ON_IOS_SIMCTL",
    "message": "ui_tap is not supported with xcrun simctl only.",
    "hint": "Enable Appium or idb backend for iOS UI automation."
  }
}
```

---

# 26. Suggested MCP Configuration

Example config:

```json
{
  "android": {
    "enabled": true,
    "adb_path": "adb",
    "emulator_path": "emulator",
    "use_uiautomator": true,
    "input_method": "adb_shell_input"
  },
  "ios": {
    "enabled": true,
    "simctl_path": "xcrun",
    "ui_backend": "none",
    "allowed_ui_backends": ["none", "idb", "appium"]
  },
  "artifacts_dir": "/tmp/mobile-mcp",
  "timeouts": {
    "boot_ms": 120000,
    "command_ms": 30000,
    "ui_wait_ms": 10000
  }
}
```

If iOS UI backend is `none`, tools like `ui_tap` return unsupported.

If iOS UI backend is `appium`, MCP can use Appium for UI actions.

---

# 27. Recommended Implementation Milestones

## Milestone 1: Basic MCP scaffold

Build:

```text
config loader
logger
process runner
artifact manager
MCP server skeleton
```

Deliver:

```bash
mobile-mcp --check
```

Output:

```text
adb found
emulator found
xcrun found
iOS simulators found
Android devices found
```

---

## Milestone 2: Android device tools

Implement:

```text
device_list
device_boot
device_shutdown
device_status
```

Commands:

```bash
adb devices -l
emulator -list-avds
adb -s <id> shell getprop sys.boot_completed
adb -s <id> emu kill
```

---

## Milestone 3: Android app tools

Implement:

```text
app_install
app_launch
app_terminate
app_clear_data
app_info
```

Commands:

```bash
adb install -r
adb shell monkey
adb shell am force-stop
adb shell pm clear
adb shell pm path
```

---

## Milestone 4: Android screenshots/logs

Implement:

```text
screen_screenshot
log_read
log_clear
```

Commands:

```bash
adb exec-out screencap -p
adb logcat -d
adb logcat -c
```

---

## Milestone 5: Android input tools

Implement:

```text
ui_tap
ui_swipe
ui_type
ui_press_key
```

Commands:

```bash
adb shell input tap
adb shell input swipe
adb shell input text
adb shell input keyevent
```

---

## Milestone 6: Android UI verification

Implement:

```text
ui_dump
ui_assert
ui_wait_for
```

Commands:

```bash
adb shell uiautomator dump
adb pull
```

Parse XML.

---

## Milestone 7: iOS simulator lifecycle

Implement:

```text
device_list
device_boot
device_shutdown
app_install
app_uninstall
app_launch
app_terminate
screen_screenshot
open_url
log_read
```

Commands:

```bash
xcrun simctl list devices -j
xcrun simctl boot
xcrun simctl shutdown
xcrun simctl install
xcrun simctl uninstall
xcrun simctl launch
xcrun simctl terminate
xcrun simctl io screenshot
xcrun simctl openurl
xcrun simctl spawn booted log show
```

---

## Milestone 8: iOS UI automation backend

Choose one:

### Recommended

Appium XCUITest.

### Lighter

`idb`.

Implement:

```text
ui_tap
ui_type
ui_swipe
ui_dump
ui_assert
```

---

# 28. Suggested First Release

For v0.1, I would ship this:

## Android

```text
device_list
device_boot
device_shutdown
app_install
app_launch
app_terminate
app_clear_data
screen_screenshot
ui_tap
ui_swipe
ui_type
ui_press_key
ui_dump
ui_assert
log_read
open_url
```

## iOS

```text
device_list
device_boot
device_shutdown
app_install
app_uninstall
app_launch
app_terminate
screen_screenshot
open_url
log_read
set_permission
```

For iOS UI tools:

```text
ui_tap: unsupported
ui_type: unsupported
ui_dump: unsupported
```

Then add iOS UI in v0.2 using Appium or idb.

---

# 29. Example Command Flow

## Android login flow

```text
1. device_list
2. device_boot
3. app_install app.apk
4. app_launch com.example.app
5. screen_screenshot
6. ui_dump
7. ui_tap resource_id=com.example.app:id/email_input
8. ui_type user@example.com
9. ui_tap resource_id=com.example.app:id/password_input
10. ui_type secret123
11. ui_tap resource_id=com.example.app:id/login_button
12. ui_wait_for text="Welcome"
13. screen_screenshot
14. log_read
```

---

# 30. Main Risks

## 1. `adb shell input text` is limited

Mitigation:

- start with simple ASCII
- use `%s` for spaces
- later add ADBKeyboard or Appium

---

## 2. `uiautomator dump` can be slow or fail

Mitigation:

- retry
- fallback to coordinate tap
- cache UI tree briefly
- allow screenshot-only verification

---

## 3. iOS UI automation is not fully possible with simctl

Mitigation:

- clearly mark unsupported tools
- add Appium/idb backend later

---

## 4. Coordinates are fragile

Mitigation:

- prefer selectors when possible
- calculate coordinates from latest screenshot/UI dump
- normalize coordinate spaces

---

## 5. Emulators/simulators are slow

Mitigation:

- use snapshots
- keep device booted during session
- add command timeouts
- queue actions per device

---

# 31. Final Recommendation

For your requirement:

```text
Option A: Native app automation
install APK / .app
launch app
tap buttons
type text
verify UI state
take screenshots
read logs

using:
adb shell input
xcrun simctl
```

The best plan is:

## Android

Use:

```text
adb
adb shell input
adb shell uiautomator
adb logcat
```

This can fully support your MVP.

## iOS

Use:

```text
xcrun simctl
```

for:

```text
boot
shutdown
install
launch
terminate
screenshot
record
open URL
logs
permissions
```

But understand:

```text
xcrun simctl alone is not enough for reliable tap/type/UI verification.
```

For full iOS UI automation, add:

```text
Appium XCUITest
```

or:

```text
idb
```

---

# 32. My Suggested MVP Definition

Build this first:

```text
Android:
  install
  launch
  terminate
  screenshot
  logs
  tap
  swipe
  type
  keyevent
  UI dump
  UI assert

iOS:
  list simulators
  boot
  shutdown
  install
  launch
  terminate
  screenshot
  open URL
  logs
  permissions
```

Then next:

```text
iOS UI automation using Appium or idb
```

That gives you a practical low-level MCP quickly without overcomplicating the first version.
