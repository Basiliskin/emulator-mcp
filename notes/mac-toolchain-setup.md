Yes. For a Mac, I’d set up Flutter so you can build for **both Android and iOS**, with VS Code or Android Studio as the IDE.

### 1. Install Homebrew

If you don't already have it:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Then:

```bash
brew update
```

### 2. Install Flutter

```bash
brew install --cask flutter
```

Verify:

```bash
flutter --version
flutter doctor
```

Then:

```bash
flutter doctor -v
```

The doctor output will tell you exactly what's still missing.

---

## 3. iOS development

Install Xcode from the Mac App Store.

Then open it once and accept the license.

After installation:

```bash
sudo xcodebuild -license
```

Accept the license.

Make Xcode's command-line tools point to the installed Xcode:

```bash
sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer
```

Verify:

```bash
xcodebuild -version
```

Then install CocoaPods:

```bash
brew install cocoapods
```

Verify:

```bash
pod --version
```

Finally:

```bash
flutter doctor
```

You should see something similar to:

```text
[✓] Flutter
[✓] Xcode
[✓] Chrome
[✓] Connected device
```

### iOS Simulator

Launch it:

```bash
open -a Simulator
open -a DeviceHub

xcodebuild -downloadPlatform iOS
xcrun simctl list runtimes
```

Or:

```bash
flutter emulators
```

Then:

```bash
flutter devices
```

You should see an iPhone simulator.

---

# 4. Android development

Install Android Studio:

```bash
brew install --cask android-studio
```

Open it:

```bash
open -a "Android Studio"
```

During setup, make sure these are installed:

- Android SDK
- Android SDK Platform
- Android SDK Build-Tools
- Android SDK Command-line Tools
- Android Emulator
- Android SDK Platform-Tools

Then open:

**Android Studio → Settings → Languages & Frameworks → Android SDK**

Check the SDK location. Usually it is:

```text
~/Library/Android/sdk
```

---

## 5. Configure Android SDK environment

Add these to your shell configuration.

For zsh:

```bash
nano ~/.zshrc
```

Add:

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
export PATH="$ANDROID_HOME/emulator:$PATH"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
```

Reload:

```bash
source ~/.zshrc
```

Check:

```bash
adb --version
```

---

# 6. Accept Android licenses

Run:

```bash
flutter doctor --android-licenses
```

Accept all licenses.

Then:

```bash
flutter doctor
```

---

# 7. Create an Android emulator

In Android Studio:

**Device Manager → Create Device**

For example:

```text
Pixel 9
```

Choose a recent Android image and create the emulator.

Then:

```bash
flutter emulators
```

Start it with:

```bash
flutter emulators --launch <emulator-id>
```

Check:

```bash
flutter devices
```

For a dedicated Play Store emulator used for dataset work, see [dataset-emulator-setup.md](dataset-emulator-setup.md).

---

# 8. Create your first Flutter project

```bash
flutter create my_app
cd my_app
```

Check that both platforms are available:

```bash
flutter devices
```

You should eventually see something like:

```text
iPhone 17 Pro (mobile) • ...
sdk gphone64 arm64 (mobile) • ...
```

Run on iOS:

```bash
flutter run
```

Or explicitly:

```bash
flutter run -d ios
```

Android:

```bash
flutter run -d android
```

You can also specify a device:

```bash
flutter devices
flutter run -d <device-id>
```

---

# 9. IDE

I'd recommend **VS Code + Android Studio** rather than using Android Studio as your primary editor.

Install VS Code:

```bash
brew install --cask visual-studio-code
```

Then install the VS Code extensions:

- **Flutter**
- **Dart**

Android Studio is still useful because it provides the Android SDK, emulator, SDK manager, etc.

So the setup becomes:

```text
                 Flutter
                    │
        ┌───────────┴───────────┐
        │                       │
      iOS                    Android
        │                       │
      Xcode               Android Studio
        │                       │
   iOS Simulator          Android Emulator
        │                       │
        └───────────┬───────────┘
                    │
                  VS Code
```

### 10. Final verification

Run:

```bash
flutter doctor -v
```

Ideally, you want all the important sections to show `✓`.

Also run:

```bash
flutter doctor --android-licenses
```

and:

```bash
flutter devices
```

At that point you should be able to develop and run **one Flutter codebase on both iOS and Android**.

If you're starting from a completely clean Mac, I can also give you a **single copy-paste setup script** that installs and configures Flutter + Xcode + Android SDK + emulator + VS Code and then verifies the whole environment.

---

## emulator-mcp: emulator cleanup and its limits

The server stops every emulator it started when the MCP client disconnects (stdin closes) or the process receives SIGINT or SIGTERM, then exits. Emulators it did not start are never touched.

If the server is killed with SIGKILL, no handler runs and the emulator it started keeps running. The next `device_boot` for that AVD finds it running and reuses it instead of starting a second one.
