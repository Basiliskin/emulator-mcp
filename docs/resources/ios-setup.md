# TEAM_ID

export TEAM_ID=N557227X2B
export UDID=00008110-000C65C82132801E
export WDA_BUNDLE_ID=com.dimitrykatz.WebDriverAgentRunner

```
The next step is yours: run docs/physical-iphone-setup.md with the spare iPhone on a USB cable. I can't do it for you because it needs your Apple ID sign-in in Xcode and taps on the phone itself (Trust, Developer Mode, trusting the helper app).

In order:

1. Sign in to Xcode with your Apple ID and read your Team ID (step 1 of the doc).
2. Prepare the phone: Trust the Mac, turn on Developer Mode, set Auto-Lock to Never (step 2).
3. Install Appium (step 3):
npm install -g appium
appium driver install xcuitest
appium driver doctor xcuitest
4. Open a session, then take one screenshot and send one tap (steps 4–6). The first session attempt is expected to fail until you trust the helper app on the phone (step 5).
5. Fill in the Result section at the end of the doc, including the exact error text if anything fails.

```
