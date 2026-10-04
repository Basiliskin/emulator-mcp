# Test .apk

A one-activity Android app used for `adb install` captures and app Tool smoke runs. It is a developer
tool only: nothing under `src/` uses it, and `tsc`, ESLint and Vitest do not look at `tools/`.

## Prerequisites

- Android SDK at `$ANDROID_HOME` (default `~/Library/Android/sdk`) with build-tools `36.1.0` and
  `platforms/android-36`.
- A JDK. The script sets `JAVA_HOME` itself to the Android Studio JBR
  (`/Applications/Android Studio.app/Contents/jbr/Contents/Home`); override with `TEST_APK_JAVA_HOME`.
  The `java` on `PATH` is not used (on macOS it can be a stub).

## Build

```sh
bash tools/test-apk/build.sh                # build/test-app.apk, package com.example.testapp, has a launcher
bash tools/test-apk/build.sh --no-launcher  # build/test-app-no-launcher.apk, package com.example.testapp.nolauncher
bash tools/test-apk/build.sh --with-permission  # build/test-app-permission.apk, package com.example.testapp.permission
bash tools/test-apk/build.sh --with-text-field  # build/test-app-text-field.apk, package com.example.testapp.textfield
bash tools/test-apk/build.sh --with-tap-target  # build/test-app-tap-target.apk, package com.example.testapp.taptarget
bash tools/test-apk/build.sh --with-url-view    # build/test-app-url-view.apk, package com.example.testapp.urlview
bash tools/test-apk/build.sh --with-delayed-change  # build/test-app-delayed-change.apk, package com.example.testapp.delayedchange
```

`--with-permission` has the launcher and declares one Runtime Permission, `android.permission.CAMERA`.
The permission is declared only: it is NOT granted at install (`adb install -r` without `-g`), so a
grant or revoke is observable on it. Check with `aapt2 dump permissions build/test-app-permission.apk`.

`--with-text-field` has the launcher and one focused `EditText` (built in code, no layout resources); its
Java source is the separate directory `src-text-field/`, the other variants compile `src/`. Started with the
boolean extra `selftest` true, it fills the field with a fixed string holding the whole probe character
list. Read the field from the host with `adb shell uiautomator dump /sdcard/mcp-readback.xml` and
`adb exec-out cat /sdcard/mcp-readback.xml` (the `text` attribute of the `EditText` node).

`--with-tap-target` has the launcher, a `Tap me` button (not full width), a label that starts as `taps: 0` and
becomes `taps: N` after N clicks, and below them a scrollable list of 60 rows `Row 1` to `Row 60`. Its Java
source is `src-tap-target/`. Read it back with the same `uiautomator dump` and `exec-out cat` commands: the
label and the visible rows are the `text` attribute of their nodes, the button is the one `clickable="true"`
node. On the API 36.1 emulator (1080x2400) the button is at bounds `[0,210][420,336]`; a swipe
`500 1800 500 800 300` shifts the visible rows by about 8 (`Row 1` first, then `Row 9`).

`--with-url-view` has the launcher plus a `VIEW` intent filter for the scheme `mcpurl` (default and browsable
categories) and `singleTop` launch mode. Its activity (`src-url-view/`) draws `getDataString()` as one
`TextView` in `onCreate` and again in `onNewIntent`, so a second `am start` on the running task is shown too;
with no data it shows `NO_URL_RECEIVED`. Read the text with the same `uiautomator dump` and `exec-out cat`
commands (XML escapes `&` as `&amp;`).

`--with-delayed-change` has the launcher and one `TextView` (`src-delayed-change/`) that shows `before change`
and, 5000 ms after the activity is created, replaces it with `after change` on the main thread. The screen is
static until then, so a wait that times out and a wait that detects the change can both be shown. Read the
text with the same `uiautomator dump` and `exec-out cat` commands.

The other variants differ only in the `MAIN`/`LAUNCHER` intent filter, the declared permission, the intent
filters above and the package id; all seven can be installed at once.

The script exits non-zero with a message when a tool is missing and runs `apksigner verify` on the result. A throwaway keystore is created at `build/test.keystore`;
`build/` is git-ignored, so nothing is committed.

## Use

```sh
adb -s emulator-5554 install -r tools/test-apk/build/test-app.apk
adb -s emulator-5554 shell monkey -p com.example.testapp -c android.intent.category.LAUNCHER 1
```

The binary is about 8.6 KB, so rebuilding takes seconds; it is rebuilt on demand rather than committed.
