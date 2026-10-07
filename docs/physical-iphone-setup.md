# Physical iPhone setup proof

How to prove, by hand and before any code is written, that this Mac can take a screenshot of and send a tap to a real iPhone through Appium. emulator-mcp has no iPhone support yet; the result of this proof decides whether it is built on Appium or on WebDriverAgent directly.

Terms: a **Physical Device** is a real phone connected to the Mac (see [GLOSSARY.md](../GLOSSARY.md)). **Appium** is a separate server that drives the phone. **WebDriverAgent** is the small helper app Appium builds, signs and installs on the phone; it is the only thing this setup adds to the phone.

**Status: not yet run.** These steps were written on 2026-10-07 without a phone connected and have not been tried against Xcode 27 or iOS 27. Record what happened in [Result](#7-result) at the end.

## Rules that apply to every step

- **Nothing here erases, resets or restores the phone.** If a prompt on the phone or in Xcode offers to erase, restore or "prepare" the device, cancel it.
- **The phone's passcode and Apple ID password are typed by you, on the phone or in Xcode.** They never go in a command, a file in this repo or chat.
- **USB cable only, one iPhone connected.**
- A free Apple ID signs the helper app for 7 days. After that Appium rebuilds and reinstalls it on the next session; you may have to repeat step 5.

## 1. Sign in to Xcode and find your Team ID

1. **Xcode → Settings → Accounts → +** → Apple Account, and sign in. A free Apple ID gives you a team named "Your Name (Personal Team)".
2. Find the 10-character Team ID. With a free Apple ID it is not shown in Accounts; the reliable way is to create any throwaway iOS app project, pick the Personal Team under **Signing & Capabilities**, and read `DEVELOPMENT_TEAM`:

```bash
grep -m1 DEVELOPMENT_TEAM /path/to/Throwaway.xcodeproj/project.pbxproj
```

Check that a signing identity now exists (it printed `0 valid identities found` on 2026-10-07):

```bash
security find-identity -v -p codesigning
```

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

The first call builds WebDriverAgent and can take a few minutes. It is expected to fail once at this point with an untrusted-developer error; go to step 5 and then run it again.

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

Tap (pick a point on a home-screen icon you do not mind opening; x and y are in points, not pixels):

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

Fill in after running:

- Date:
- iPhone model and iOS version:
- Xcode version:
- Appium and xcuitest driver versions (`appium -v`, `appium driver list --installed`):
- Screenshot worked: yes / no
- Tap worked: yes / no
- Any step that differed from this document, with the exact error text:

If both worked, the Appium decision is written up as `docs/adr/0002` and the first horizon (`device_list` and `device_status` for a Physical Device) can be planned. If Appium could not start a session on this Xcode, the fallback is to drive WebDriverAgent directly, and this document is rewritten for that.
