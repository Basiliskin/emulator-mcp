# Horizon 11 — set_permission smoke run

Date: 2026-10-03
AVD Name: Medium_Phone_API_36.1
Address: emulator-5554
APKs: /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app-permission.apk (com.example.testapp.permission, declares CAMERA), /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk (com.example.testapp, declares no permission)

Every call was made over MCP stdio against `dist/interface/main.js` with an ad hoc client kept outside the repo. Predicted results come from the roadmap and were written into the client before the run; observed results are the exact text returned. Grant and revoke steps carry a device-side observation: `adb -s emulator-5554 shell dumpsys package <app> | grep android.permission.CAMERA` before and after, with its raw output, or "not observable". The Tool Result prediction and the device-side expectation are judged separately.

Start state: the emulator was already Booted; `com.example.testapp.permission` and `com.example.testapp` were not installed, `com.example.testapp.nolauncher` was.

## S0 — npm run build

Predicted:

```
exit 0, dist/interface/main.js exists
```

Observed:

```
exit 0; dist/interface/main.js exists=true
```

## S1 — tools/list

Predicted:

```
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission"]
```

Observed:

```
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission"]
```

## S2 — device_boot {"device":"Medium_Phone_API_36.1"}

Predicted:

```
{"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}}
```

Observed:

```
{"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}}
```

## S3 — app_install com.example.testapp.permission

Predicted:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app-permission.apk"}}
```

Observed:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app-permission.apk"}}
```

## S4 — app_install com.example.testapp

Predicted:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}}
```

Observed:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}}
```

## S5 — set_permission grant CAMERA on com.example.testapp.permission

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp.permission"},"permission":"android.permission.CAMERA","action":"grant"}
```

Device-side expectation: dumpsys shows `granted=true` for CAMERA after the call (not observable if no line appears)

Before `adb -s emulator-5554 shell dumpsys package com.example.testapp.permission | grep android.permission.CAMERA`:

```
android.permission.CAMERA
        android.permission.CAMERA: granted=false, flags=[ USER_SENSITIVE_WHEN_GRANTED|USER_SENSITIVE_WHEN_DENIED]
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp.permission"},"permission":"android.permission.CAMERA","action":"grant"}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys package com.example.testapp.permission | grep android.permission.CAMERA`:

```
android.permission.CAMERA
        android.permission.CAMERA: granted=true, flags=[ USER_SENSITIVE_WHEN_GRANTED|USER_SENSITIVE_WHEN_DENIED]
```

## S6 — set_permission revoke CAMERA on com.example.testapp.permission (app running)

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp.permission"},"permission":"android.permission.CAMERA","action":"revoke"}
```

Device-side expectation: dumpsys shows `granted=false` for CAMERA after the call; a running app may be stopped (pidof before/after below)

Before `adb -s emulator-5554 shell dumpsys package com.example.testapp.permission | grep android.permission.CAMERA; adb shell pidof com.example.testapp.permission`:

```
android.permission.CAMERA
        android.permission.CAMERA: granted=true, flags=[ USER_SENSITIVE_WHEN_GRANTED|USER_SENSITIVE_WHEN_DENIED]
pidof: 5381
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp.permission"},"permission":"android.permission.CAMERA","action":"revoke"}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys package com.example.testapp.permission | grep android.permission.CAMERA; adb shell pidof com.example.testapp.permission`:

```
android.permission.CAMERA
        android.permission.CAMERA: granted=false, flags=[ USER_SENSITIVE_WHEN_GRANTED|USER_SENSITIVE_WHEN_DENIED]
pidof: exit 1: 
```

## S7 — set_permission grant CAMERA on com.example.testapp (permission not declared)

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp"},"permission":"android.permission.CAMERA","action":"grant"}
```

Device-side expectation: dumpsys prints no CAMERA line before or after — accepted silently, nothing granted

Before `adb -s emulator-5554 shell dumpsys package com.example.testapp | grep android.permission.CAMERA`:

```
exit 1: 
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp"},"permission":"android.permission.CAMERA","action":"grant"}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys package com.example.testapp | grep android.permission.CAMERA`:

```
exit 1: 
```

## S8 — set_permission on an app that is not installed

Predicted:

```
{"ok":false,"error":{"code":"APP_NOT_INSTALLED","message":"App com.example.notinstalled is not installed on emulator-5554","hint":"Install it with app_install, or check with app_info."}}
```

Observed:

```
{"ok":false,"error":{"code":"APP_NOT_INSTALLED","message":"App com.example.notinstalled is not installed on emulator-5554","hint":"Install it with app_install, or check with app_info."}}
```

## S9 — set_permission with an unknown permission name

Predicted:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Unknown permission: android.permission.NO_SUCH_PERMISSION","hint":"Use a fully qualified permission name the device knows, e.g. android.permission.CAMERA."}}
```

Observed:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Unknown permission: android.permission.NO_SUCH_PERMISSION","hint":"Use a fully qualified permission name the device knows, e.g. android.permission.CAMERA."}}
```

## S10 — set_permission with a shell-unsafe permission android.permission.A;b

Predicted:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid permission: \"android.permission.A;b\"","hint":"Use a fully qualified name: two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most 255 characters in total, e.g. android.permission.CAMERA."}}
```

Device-side expectation: device state unchanged — CAMERA reading identical before and after

Before `adb -s emulator-5554 shell dumpsys package com.example.testapp.permission | grep android.permission.CAMERA`:

```
android.permission.CAMERA
        android.permission.CAMERA: granted=false, flags=[ USER_SENSITIVE_WHEN_GRANTED|USER_SENSITIVE_WHEN_DENIED]
```

Observed:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid permission: \"android.permission.A;b\"","hint":"Use a fully qualified name: two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most 255 characters in total, e.g. android.permission.CAMERA."}}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys package com.example.testapp.permission | grep android.permission.CAMERA`:

```
android.permission.CAMERA
        android.permission.CAMERA: granted=false, flags=[ USER_SENSITIVE_WHEN_GRANTED|USER_SENSITIVE_WHEN_DENIED]
```

## S11 — set_permission with an invalid action

Predicted:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid action: \"allow\"","hint":"Use one of: grant, revoke."}}
```

Observed:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid action: \"allow\"","hint":"Use one of: grant, revoke."}}
```

## S12 — set_permission on an unknown device

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed no_such_device","hint":"Call device_list to see available devices."}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed no_such_device","hint":"Call device_list to see available devices."}}
```

## S13 — device_shutdown (setup for the not-booted steps)

Predicted:

```
{"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"shutdown","type":"emulator"}}  (state value may differ)
```

Observed:

```
{"ok":true,"device":{"id":"Medium_Phone_API_36.1","platform":"android","name":"Medium_Phone_API_36.1","state":"shutdown","type":"emulator"}}
```

## S14 — set_permission grant on the shut-down device

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

## S15 — set_permission with an invalid action on the shut-down device

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

## S16 — set_permission grant polled while device_boot runs

Predicted:

```
During a cold boot, set_permission returns DEVICE_NOT_BOOTED (hint "call device_boot first") while the device is still booting, then ok:true or APP_NOT_INSTALLED (the cold boot may wipe nothing, app data persists) once adb accepts commands
```

Observed (distinct results in order, ms since boot started):

```
+37ms {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
+12802ms {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device emulator-5554 has not finished booting","hint":"call device_boot and wait for it to return"}}
+15821ms {"ok":true,"app":{"id":"com.example.testapp.permission"},"permission":"android.permission.CAMERA","action":"grant"}
```

device_boot finished: `{"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}}`

## S17 — housekeeping (not Tool calls)

The smoke installed both APKs; they are removed so the emulator is left as found (still Booted, `com.example.testapp.nolauncher` still installed).

```
adb -s emulator-5554 uninstall com.example.testapp.permission
Success

adb -s emulator-5554 uninstall com.example.testapp
Success

adb -s emulator-5554 shell pm list packages | grep example
package:com.example.krag_app
package:com.example.testapp.nolauncher
```


## Source diff check

`git diff refs/baselines/horizon-11 -- src tools` (tracked files) plus `git ls-files --others --exclude-standard src tools` (new files), checked for the phase's scope:

```
Modified, tracked: src/interface/main.ts (+5, 0 deleted: three imports, one const, one spread),
  src/interface/mcp/tool-definitions.test.ts (+20/-2: the listed edits only),
  tools/test-apk/build.sh and README.md (the earlier --with-permission phase).
No change to adb.ts, any existing Tool's code, ui-tools.ts / app-tools.ts / device-tools.ts,
any existing fixture, or the ErrorCode list.
New: src/interface/mcp/permission-tools.ts (this phase); the permission domain, use case,
adapter, parser and capture fixtures come from the earlier phases.
```

## Findings

- All 14 compared Tool Results (S1–S12, S14, S15) matched their predictions exactly. The two shutdown/boot steps (S13, S16) and the housekeeping step (S17) have no exact-match prediction.
- S5 grant and S6 revoke: the device-side readings agree with the Tool Result. `granted=false` before the grant and `granted=true` after; `granted=true` before the revoke and `granted=false` after. The running app (pid 5381) was gone 1.5 s after the revoke (`pidof` exit 1), so a revoke does stop a running app, as the description says.
- S7: granting CAMERA on an app that does not declare it returned `ok:true` while dumpsys printed no CAMERA line before or after. This confirms the description's "accepted silently" wording and that a successful Result does not prove a grant.
- S10: the shell-unsafe name was rejected before any device call; the CAMERA reading was `granted=false` before and after.
- S13: the device_shutdown Result carried `id` "Medium_Phone_API_36.1" (the AVD name), not "emulator-5554" as the setup prediction guessed; the prediction was marked "may differ" and it is not a set_permission result.
- S16 mid-boot: there are two distinct DEVICE_NOT_BOOTED messages in one cold boot ("is not running", then "has not finished booting" with hint "call device_boot and wait for it to return") before ok:true at about 15.8 s, while device_boot had not yet returned. The Tool reports ok once adb accepts the command, which fits "the device accepted the command". The second wording was not predicted; no code change is needed.

## Not reproducible in the smoke

COMMAND_FAILED and COMMAND_TIMEOUT are proven by unit tests and the captured not-changeable fixtures only; ADB_NOT_FOUND was not exercised. A permission the app declares but the device refuses to change (the `not-changeable` shape) was not triggered over the Tool, since no system app was used.
