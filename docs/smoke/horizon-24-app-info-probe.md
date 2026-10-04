# Horizon 24 — app_info metadata probe

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1, Address: emulator-5554, API level 36 (Android 16), booted with `emulator -avd Medium_Phone_API_36.1 -no-snapshot-load -no-audio`.
Baseline ref before any edit: `a7685afd18fc69bdb9b0127883e1c70b4001835c` (the working tree also held uncommitted horizon 23 changes).
Apps: `com.example.testapp` (default test apk) and the system app `com.android.settings`.

Predictions were written to `app-info-extended-probe.json` before the first observation; outcomes sit next to each prediction there.

## Method

Every command was run as `adb -s emulator-5554 <args>`. Captures use the repo naming `dumpsys-package.<case>.{stdout,stderr,exitcode}.txt`, unedited.

| Route id | Command |
|---|---|
| version-dumpsys-* | `shell dumpsys package <id>` |
| label-resolve-activity-* | `shell cmd package resolve-activity -c android.intent.category.LAUNCHER <id>` (and `--brief`) |
| label-pm-dump-settings | `shell pm dump com.android.settings` |
| label-pm-list-packages-f-settings | `shell pm list packages -f com.android.settings` |
| icon-apk-listing-* | `shell unzip -l <apk path from pm path>` |
| icon-apk-entry-settings | `exec-out unzip -p <settings apk> res/drawable/ic_launcher_settings.xml` |

Timings: 7 runs per route in `app-info-extended-probe.timing.txt`, steady state. Every route is 26 to 49 ms.

Mid-boot: the emulator was killed and cold booted twice; `dumpsys package com.example.testapp` was polled about every 0.4 s and every distinct shape kept.

To rerun: start the emulator, install the test apk, and repeat the commands above; the probe script was a scratch file, not committed.

## Mid-boot shapes of `dumpsys package`

| Capture | Exit | Output |
|---|---|---|
| mid-boot-not-found | 1 | stderr `adb: device 'emulator-5554' not found` |
| mid-boot-offline | 1 | stderr `adb: device offline` |
| mid-boot-no-service | 0 | empty stdout, stderr `Can't find service: package` |
| mid-boot-partial | 0 | 4604 bytes: resolver table, then the Package block with correct version lines, then a `java.lang.IllegalStateException` trace |
| (first cold boot, not saved) | 0 | stdout begins `Exception occurred while dumping:`, 2370 bytes, no Package block |

## Verdicts

| Field | Verdict | Source and rule, or reason |
|---|---|---|
| versionName | supported | `dumpsys package <id>`, first `versionName=` line in the `Package [<id>]` block; `null` means none declared (test apk) and is omitted. Settings: `16` |
| versionCode | supported | same block, `versionCode=<n> minSdk=`; number. Test apk `0`, Settings `36` |
| label | unsupported | `resolve-activity` prints `nonLocalizedLabel=Test App` only for a literal label; Settings prints `labelRes=0x7f141766 nonLocalizedLabel=null`, text is in resources.arsc |
| icon | unsupported | only `icon=0x7f0802e6` (Settings) or `0x0` (test apk); id-to-file needs resources.arsc. A guessed entry was binary AXML (548 bytes), not PNG |

## Limits

- Two apps only. An updated system app can print several `versionName=` lines; the parser phase takes the first inside the target Package block, and Settings printed one.
- The first cold boot's exception shape was observed but not saved; the second boot showed the partial shape instead. Both exit 0.
- The settings capture is 231 KB, kept raw.
