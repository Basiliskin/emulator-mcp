# Physical iPhone setup proof

How to prove, by hand and before any code is written, that this Mac can take a screenshot of and send a tap to a real iPhone through Appium. emulator-mcp has no iPhone support yet; the result of this proof decides whether it is built on Appium or on WebDriverAgent directly.

Terms: a **Physical Device** is a real phone connected to the Mac (see [GLOSSARY.md](../GLOSSARY.md)). **Appium** is a separate server that drives the phone. **WebDriverAgent** is the small helper app Appium builds, signs and installs on the phone; it is the only thing this setup adds to the phone.

**Status: passed on 2026-10-07** (see [Result](#7-result)). The decision that followed is [ADR 0002](adr/0002-appium-drives-the-physical-iphone.md).

## Rules that apply to every step

- **Nothing here erases, resets or restores the phone.** If a prompt on the phone or in Xcode offers to erase, restore or "prepare" the device, cancel it.
- **The phone's passcode and Apple ID password are typed by you, on the phone or in Xcode.** They never go in a command, a file in this repo or chat.
- **USB cable only, one iPhone connected.**
- A free Apple ID signs the helper app for 7 days. After that Appium rebuilds and reinstalls it on the next session; you may have to repeat step 5.

## 1. Sign in to Xcode and find your Team ID

1. **Xcode → Settings → Accounts → +** → Apple Account, and sign in. A free Apple ID gives you a team named "Your Name (Personal Team)".
2. Create a signing certificate: on the same screen click **Manage Certificates… → + → Apple Development → Done**.
3. Read the 10-character Team ID from the certificate; with a free Apple ID Xcode does not show it. It is the value after `OU =`, not the code in brackets after your email:

```bash
security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject
```

`security find-identity -v -p codesigning` may still print `0 valid identities found` after this. It did on 2026-10-07 and signing worked anyway.

## 2. Prepare the phone

1. Connect it by USB, unlock it, and tap **Trust** when asked to trust this computer.
2. Open **Xcode → Window → Devices and Simulators** and wait until the phone shows as connected.
3. On the phone: **Settings → Privacy & Security → Developer Mode → On**. The phone restarts and asks you to confirm. (The switch appears only after step 2.)
4. On the phone: **Settings → Display & Brightness → Auto-Lock → Never**, for the time the proof runs.

Read the phone's UDID:

```bash
xcrun devicectl list devices
```

The phone is the row whose Reality column says `physical`; its Identifier is the UDID, and State must be `connected`. (On Xcode 27 this matches what `xcrun xctrace list devices` prints.)

## 3. Install Appium

```bash
npm install -g appium
appium driver install xcuitest
appium driver doctor xcuitest
```

Fix anything `doctor` marks as a required failure before going on.

## 4. Start Appium and open a session

In one terminal:

```bash
appium --address 127.0.0.1 --port 4723
```

In another, with your own values:

```bash
export UDID=<udid from step 2>
export TEAM_ID=<team id from step 1>
export WDA_BUNDLE_ID=com.<something-unique-to-you>.WebDriverAgentRunner

curl -s -X POST http://127.0.0.1:4723/session -H 'Content-Type: application/json' -d "{
  \"capabilities\": {\"alwaysMatch\": {
    \"platformName\": \"iOS\",
    \"appium:automationName\": \"XCUITest\",
    \"appium:udid\": \"$UDID\",
    \"appium:xcodeOrgId\": \"$TEAM_ID\",
    \"appium:xcodeSigningId\": \"Apple Development\",
    \"appium:updatedWDABundleId\": \"$WDA_BUNDLE_ID\",
    \"appium:allowProvisioningDeviceRegistration\": true,
    \"appium:wdaLaunchTimeout\": 180000
  }}
}"
```

`updatedWDABundleId` must be your own unique id: a free Apple ID cannot sign the default `com.facebook.WebDriverAgentRunner`.

The first call builds WebDriverAgent and can take a few minutes. It is expected to fail once at this point (on 2026-10-07 the error was `xcodebuild failed with code 65`); go to step 5 and then run it again.

On success the reply contains `"sessionId"`. Keep it:

```bash
export SESSION=<sessionId from the reply>
```

## 5. Trust the helper app on the phone

On the phone: **Settings → General → VPN & Device Management →** your Apple ID under Developer App **→ Trust**. Then repeat the `curl` in step 4.

## 6. The proof: one screenshot and one tap

Screenshot:

```bash
curl -s http://127.0.0.1:4723/session/$SESSION/screenshot \
  | python3 -c 'import sys,json,base64; open("iphone-proof.png","wb").write(base64.b64decode(json.load(sys.stdin)["value"]))'
open iphone-proof.png
```

The image must show what the phone shows.

Tap (pick something harmless such as a back button; x and y are in points, not pixels: on an iPhone 13 Pro the screen is 320 x 693 points while the screenshot is 960 x 2078 pixels, and `GET /session/$SESSION/window/rect` returns the size in points):

```bash
curl -s -X POST http://127.0.0.1:4723/session/$SESSION/execute/sync -H 'Content-Type: application/json' \
  -d '{"script": "mobile: tap", "args": [{"x": 100, "y": 200}]}'
```

The phone must react to the tap.

End the session:

```bash
curl -s -X DELETE http://127.0.0.1:4723/session/$SESSION
```

## 7. Result

- Date: 2026-10-07
- iPhone model and iOS version: iPhone 13 Pro, iOS 26.7.1
- Xcode version: 27.0 (27A266a), free Apple ID (Personal Team)
- Appium and xcuitest driver versions: Appium 3.8.0, xcuitest 12.15.1
- Screenshot worked: yes
- Tap worked: yes (the back button in Settings; a second screenshot showed the previous screen)
- Differences from this document: none after the corrections above. The first session attempt failed with `xcodebuild failed with code 65` until the helper app was trusted in step 5.

The Appium decision is recorded in [ADR 0002](adr/0002-appium-drives-the-physical-iphone.md). `device_list` and `device_status` list the phone: see the [smoke run](smoke/horizon-30-physical-iphone-device-list-status-smoke.md).

## Environment variables the server reads

The server takes a screenshot of the phone (`screen_screenshot`) and reads its UI tree (`ui_dump`, bounds in points, see the [smoke run](smoke/horizon-33-physical-iphone-ui-dump-smoke.md)) only when these are set in the environment of the MCP server process and Appium is running:

| Variable | Meaning |
|---|---|
| `APPIUM_URL` | Where Appium listens, e.g. `http://127.0.0.1:4723` |
| `APPIUM_XCODE_ORG_ID` | Your Apple Team ID (step 1) |
| `APPIUM_WDA_BUNDLE_ID` | The bundle id of the signed helper app (step 4) |

Missing variables or an unreachable Appium give `APPIUM_UNAVAILABLE`. Servers without an iPhone start and work unchanged.

`ui_tap`, `ui_tap_element` and `ui_swipe` also work on the phone (same variables, Appium running): coordinates are points, so pass `screen_width` and `screen_height` from the `screenSize` of `ui_dump`. See the [smoke run](smoke/horizon-34-physical-iphone-tap-swipe-smoke.md).

`ui_type` types 1 to 40 characters of any kind (accented and CJK included) into the field that already has focus, and `ui_press_key` presses `home`, `volume_up` or `volume_down`; every other key is refused. Same variables, Appium running. Tap the field first (`ui_tap_element`); with nothing focused, `ui_type` answers `INPUT_FAILED`. See the [smoke run](smoke/horizon-35-physical-iphone-type-press-key-smoke.md).

A screenshot of the phone is in pixels, which are larger than the point coordinates a later tap uses. Measured on an iPhone 13 Pro: the image is 960 x 2078 pixels for a 390 x 844 point screen, about 2.46 pixels per point (not 3).

`screen_info` and `screen_wait_for_change` also work on the phone (same variables, Appium running). `screen_wait_for_change` reads the app and the screen about every `poll_interval_ms`, but each read takes 8 to 10 s on the phone, so a call can run well past `timeout_ms` (32.5 s for `timeout_ms` 25000); the status bar is ignored; a locked phone before the call gives `UI_DUMP_FAILED`, while a lock mid-wait just keeps waiting. See the [smoke run](smoke/horizon-36-physical-iphone-wait-for-change-smoke.md).

`app_launch`, `app_terminate` and `app_info` also work on the phone (same variables, Appium running). `appId` is the bundle id (`com.apple.Preferences`; an id with a hyphen is not accepted yet). `app_launch` brings a running app forward without restarting it; `app_terminate` succeeds quietly for an app that is not running or not installed; `app_info` answers `installed` true or false and, when the phone gives it, `versionName`. It never returns `versionCode`, the display name, the icon, the size, the install date or the granted permissions. A locked phone gives `APP_CONTROL_FAILED`. See the smoke runs for [launch](smoke/horizon-37-physical-iphone-app-launch-smoke.md), [terminate](smoke/horizon-37-physical-iphone-app-terminate-smoke.md) and [info](smoke/horizon-37-physical-iphone-app-info-smoke.md).

`open_url` also works on the phone (same variables, Appium running). It sends `mobile: deepLink` with the URL and no app id, so https opens in the phone's default browser (Chrome on the test phone, not Safari). It answers `{ url }` as soon as the phone accepts the URL (about 0.1 s) and does not wait for the page. A scheme nobody handles gives `URL_NOT_HANDLED`; `tel:` leaves a "Call / Cancel" dialog waiting for a tap and `mailto:` opens Mail, both still succeed; a locked phone was not tested. See the [probe](smoke/horizon-38-ios-open-url-probe.md) and the [smoke run](smoke/horizon-38-physical-iphone-open-url-smoke.md).

`app_uninstall` also works on the phone (same variables, Appium running). It sends `mobile: removeApp` with the bundle id and **permanently deletes the app and its data**, so give it only a bundle id you named yourself. The phone shows no dialog and replies `true` for an app that is not installed, an empty id and a malformed id as well, so a success does not prove the app was there or is gone: check with `app_info`. Removing a protected app was not tried. A locked phone gives `APP_CONTROL_FAILED`. Probe: [horizon 39](smoke/horizon-39-ios-uninstall-probe.md).

`app_install_from_store` installs a **free** app (Get, or Redownload for one the Apple ID already owns) from the App Store on the phone (same variables, Appium running). Pass the numeric App Store id or an `apps.apple.com` link. The phone must be signed in to the App Store, and the person must confirm the install on the phone: the probe saw a sheet asking for the Apple ID password, which the person types. The tool never types a password and never taps a price or Buy; a priced or unrecognised offer and an app that already shows Open are refused with nothing tapped. The call waits up to 50 s; past that it answers `COMMAND_TIMEOUT`, and after confirming on the phone check with `app_info`. It returns `{ app: { id } }` with the new bundle id. `app_install` stays refused on the phone. Probe: [horizon 40](smoke/horizon-40-ios-store-install-probe.md); smoke: [horizon 40 smoke](smoke/horizon-40-physical-iphone-store-install-smoke.md).
