# Dataset Emulator setup

How to build the one dedicated emulator used for dataset work (driving Play Store apps through emulator-mcp and saving screens), and how to get back to a known good state when an app leaves it broken.

Terms: the **Dataset Emulator** is one local Play Store AVD (Android Virtual Device, an emulator profile) signed in to a dedicated Google account. The **Baseline** is its saved good state, kept in two forms: a named snapshot and a cold archive copy of the AVD.

Assumes the Android SDK is installed and `ANDROID_HOME`, `platform-tools`, `emulator` and `cmdline-tools/latest/bin` are on your `PATH` (see [mac-toolchain-setup.md](../notes/mac-toolchain-setup.md)).

## Rules that apply to every step

- **Google credentials never go through emulator-mcp.** Not through `ui_type_secret`, not through `ui_type`, not as a Tool argument, not in chat, not in `.mcp.json` env. `ui_type_secret` is scoped to one app's `APP_USER_*` / `APP_PASS_*` / `APP_TOTP_*` variables; no Tool is added for Google. Signup and sign-in are manual.
- **A screenshot or `ui_dump` taken right after typing a secret can show it unmasked.** Take neither between typing a secret and submitting it.
- **`ui_type` is ASCII-only with a cap of 40 characters** (`TYPED_TEXT_MAX_LENGTH` in `src/domain/input/typed-text.ts`), so a long password or code is pasted, not typed.
- **The existing test AVD is untouched.** This guide creates a new AVD named `Dataset_Play`. Never reuse the name of your existing test AVD (for example `Medium_Phone_API_36.1`), and do not run experiments in `Dataset_Play`.
- `.mcp.json` (local MCP config) is git-ignored (`.gitignore` line 6) and not tracked: `git check-ignore .mcp.json` prints `.mcp.json` and `git ls-files .mcp.json` prints nothing. Only per-app test credentials could ever live there, never Google account details.

## 1. Create the AVD from a Play Store image

Pick a system image whose variant is **`google_apis_playstore`** (the "Google Play" image). The plain `google_apis` variant has no Play Store, and a faithful follower of "create an AVD" gets no Play Store from it.

```bash
sdkmanager --list | grep playstore
sdkmanager "system-images;android-36;google_apis_playstore;arm64-v8a"   # use x86_64 on an Intel host
avdmanager create avd -n Dataset_Play -k "system-images;android-36;google_apis_playstore;arm64-v8a" -d pixel_9
```

In Android Studio instead: **Device Manager → Create Device**, then on the system image step choose a row with the Google Play icon, and name the AVD `Dataset_Play`.

Boot it:

```bash
emulator -avd Dataset_Play
```

Confirm it with `adb devices` (an `emulator-<port>` serial in state `device`) and that the Play Store app is on the home screen.

## 2. Check clipboard sharing

Clipboard sharing is the emulator's own feature. It needs no extra app and no Tool: only the host clipboard and a paste key event.

1. Copy a short non-sensitive string on the host, for example `clipboard-check`.
2. Open any text field in the emulator (for example the Settings search box), tap it so it is focused.
3. Send a paste key event: `adb shell input keyevent 279` (`KEYCODE_PASTE`).
4. The string must appear in the field. If it does not, enable it in the emulator's extended controls (`...` → Settings → Advanced → shared clipboard) and repeat.

If the check fails, stop here: the password in step 4 depends on it.

## 3. Create a dedicated Google account

Create a new account that is **not your main identity**, so a lock or ban does not hit your personal account. Record its recovery details (recovery email, phone, backup codes) in your **password manager** immediately.

## Two-factor codes for the app being captured

For an app that asks for a one-time code, set `APP_TOTP_<PACKAGE>` (for example `APP_TOTP_COM_EXAMPLE_APP`) in the emulator-mcp server's environment to the base32 seed. It is the text key a service shows under "can't scan the QR code" when you set up two-factor sign-in; use a test account's seed only, since the seed generates every future code. `ui_type_secret` with `kind` `totp` then types the current 6-digit code (SHA-1, 30 s steps only). The host clock must be accurate to a few seconds. This covers the captured app only: Google account credentials and codes still never go through the server, and SMS and email codes stay a handover.

## 4. Sign in by hand

The agent may fill non-sensitive signup fields (first name, last name, birthday). **You** do the phone verification, the CAPTCHA and the password:

- Open Settings → Passwords & accounts → Add account → Google (or the Play Store sign-in).
- Copy the password from your password manager on the host and paste it with the key event from step 2. It never appears in chat, Tool output or a config file.
- Do not ask an agent to type it, and do not use `ui_type_secret` for it.

When done, the Play Store shows the account.

## 5. Check the Play Store can install an app

Before saving the Baseline, install one app from the Play Store (any small free app) and open it. If the install fails or asks to sign in again, fix it now. **Never save the Baseline of a broken setup.**

## 6. Save the Baseline

Save both forms. Use the same name wherever the snapshot is referenced.

**Named snapshot** (with the emulator running):

```bash
adb emu avd snapshot save dataset-baseline
adb emu avd snapshot list          # dataset-baseline must be listed
```

(or Extended controls → Snapshots → take snapshot, named `dataset-baseline`). Do not rely on the default `default_boot` snapshot.

**Cold archive copy** (with the emulator shut down: `adb emu kill`). An AVD is a directory plus a sibling `.ini` file; archive **both** or the restored AVD will not appear in `emulator -list-avds`:

```bash
cd ~/.android/avd
tar -czf ~/dataset-play-baseline.tar.gz Dataset_Play.avd Dataset_Play.ini
```

Keep the archive somewhere outside the AVD folder (an external disk or backup). A Google account that needed phone verification is not recoverable if both forms are lost.

## 7. Restore

**From the snapshot** (fast; the AVD still works):

```bash
emulator -avd Dataset_Play -snapshot dataset-baseline
```

Confirm: the Play Store opens and shows the signed-in account.

**From the cold copy** (the AVD is corrupted or gone):

```bash
adb emu kill 2>/dev/null
rm -rf ~/.android/avd/Dataset_Play.avd ~/.android/avd/Dataset_Play.ini
tar -xzf ~/dataset-play-baseline.tar.gz -C ~/.android/avd
emulator -list-avds                # Dataset_Play must be listed
emulator -avd Dataset_Play -snapshot dataset-baseline
```

If the `.avd` directory contains absolute paths, open `~/.android/avd/Dataset_Play.ini` and check `path=` points at the restored folder. Confirm: the Play Store shows the signed-in account.

## Using it

Boot `Dataset_Play` and follow [skills/app-dataset/SKILL.md](../skills/app-dataset/SKILL.md). After an app leaves the Device in a bad state, restore the snapshot instead of repairing by hand.
