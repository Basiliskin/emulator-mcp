# Horizon 10 — ui_press_key smoke run

Date: 2026-10-03
AVD Name: Medium_Phone_API_36.1
Address: emulator-5554
APK: /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk
App: com.example.testapp

Every call was made over MCP stdio against `dist/interface/main.js` with an ad hoc client kept outside the repo. Predicted results come from the roadmap and were written into the client before the run; observed results are the exact text returned. Each key step also carries a device-side observation: the adb command run before and after the press, with its raw output, or the words "not observable" with the reason. The Tool Result prediction and the device-side expectation are judged separately.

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
eleven Tools, last is ui_press_key
```

Observed:

```
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key"]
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


## S3 — app_install {"device":"Medium_Phone_API_36.1","path":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}

Predicted:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}}
```

Observed:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}}
```


## S4 — app_launch {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

Device-side observation — focus is the test app

After `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{608670f u0 com.example.testapp/com.example.testapp.MainActivity}
```


## S5 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"back"}

Predicted:

```
{"ok":true,"key":"back"}
```

Observed:

```
{"ok":true,"key":"back"}
```

Device-side observation — expected: mCurrentFocus leaves com.example.testapp (launcher or another window)

Before `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{608670f u0 com.example.testapp/com.example.testapp.MainActivity}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```


## S6 — app_launch {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```


## S7 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"home"}

Predicted:

```
{"ok":true,"key":"home"}
```

Observed:

```
{"ok":true,"key":"home"}
```

Device-side observation — expected: mCurrentFocus moves to the launcher (Launcher3 / NexusLauncher)

Before `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{c94c7af u0 com.example.testapp/com.example.testapp.MainActivity}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```


## S8 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"app_switch"}

Predicted:

```
{"ok":true,"key":"app_switch"}
```

Observed:

```
{"ok":true,"key":"app_switch"}
```

Device-side observation — expected: mCurrentFocus moves to the recents window (Launcher recents / RecentsActivity)

Before `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```


## S9 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"home"}

Predicted:

```
{"ok":true,"key":"home"}
```

Observed:

```
{"ok":true,"key":"home"}
```

Device-side observation — expected: mCurrentFocus returns to the launcher

Before `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```


## S10 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"volume_up"}

Predicted:

```
{"ok":true,"key":"volume_up"}
```

Observed:

```
{"ok":true,"key":"volume_up"}
```

Device-side observation — expected: music stream volume index rises by one (or the volume UI appears if already at max)

Before `adb -s emulator-5554 shell dumpsys audio | grep -A12 'STREAM_MUSIC' | grep -E 'streamVolume|Current:' | head -3`:

```
streamVolume:5
   Current: 2 (speaker): 5, 4000000 (usb_headset): 3, 40000000 (default): 5
   streamVolume:6
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys audio | grep -A12 'STREAM_MUSIC' | grep -E 'streamVolume|Current:' | head -3`:

```
streamVolume:5
   Current: 2 (speaker): 5, 4000000 (usb_headset): 3, 40000000 (default): 5
   streamVolume:6
```


## S11 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"volume_down"}

Predicted:

```
{"ok":true,"key":"volume_down"}
```

Observed:

```
{"ok":true,"key":"volume_down"}
```

Device-side observation — expected: music stream volume index falls by one

Before `adb -s emulator-5554 shell dumpsys audio | grep -A12 'STREAM_MUSIC' | grep -E 'streamVolume|Current:' | head -3`:

```
streamVolume:5
   Current: 2 (speaker): 5, 4000000 (usb_headset): 3, 40000000 (default): 5
   streamVolume:6
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys audio | grep -A12 'STREAM_MUSIC' | grep -E 'streamVolume|Current:' | head -3`:

```
streamVolume:4
   Current: 2 (speaker): 4, 4000000 (usb_headset): 3, 40000000 (default): 5
   streamVolume:6
```


## S12 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"enter"}

Predicted:

```
{"ok":true,"key":"enter"}
```

Observed:

```
{"ok":true,"key":"enter"}
```

Device-side observation: not observable: no text field is focused on the launcher, so a bare Enter has no readable effect.


## S13 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"delete"}

Predicted:

```
{"ok":true,"key":"delete"}
```

Observed:

```
{"ok":true,"key":"delete"}
```

Device-side observation: not observable: no text field is focused on the launcher, so Delete has no readable effect.


## S14 — ui_press_key {"device":"emulator-5554","key":"home"}

Predicted:

```
{"ok":true,"key":"home"}
```

Observed:

```
{"ok":true,"key":"home"}
```

Device-side observation — expected: accepted by Address too; focus stays on the launcher

Before `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys window | grep mCurrentFocus`:

```
mCurrentFocus=Window{5466a9e u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
```


## S15 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"menu"}

Predicted:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid key: \"menu\"","hint":"Use one of: back, home, enter, delete, app_switch, power, volume_up, volume_down."}}
```

Observed:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid key: \"menu\"","hint":"Use one of: back, home, enter, delete, app_switch, power, volume_up, volume_down."}}
```


## S16 — ui_press_key {"device":"no_such_device","key":"home"}

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed no_such_device","hint":"Call device_list to see available devices."}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed no_such_device","hint":"Call device_list to see available devices."}}
```


## S17 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"power"}

Predicted:

```
{"ok":true,"key":"power"}
```

Observed:

```
{"ok":true,"key":"power"}
```

Device-side observation — expected: mWakefulness goes from Awake to Asleep (or Dozing)

Before `adb -s emulator-5554 shell dumpsys power | grep mWakefulness=`:

```
mWakefulness=Awake
mWakefulness=1
```

After (1.5 s later) `adb -s emulator-5554 shell dumpsys power | grep mWakefulness=`:

```
mWakefulness=Asleep
mWakefulness=0
```


## S18 — housekeeping (not Tool calls)

The power press left the display asleep; these adb commands wake it and dismiss the keyguard.

`adb -s emulator-5554 shell input keyevent 224`

```
(no output)
```

`adb -s emulator-5554 shell wm dismiss-keyguard`

```
(no output)
```

`adb -s emulator-5554 shell dumpsys power | grep mWakefulness=`

```
mWakefulness=Awake
mWakefulness=1
```


## S19 — adb emu kill (housekeeping, not a Tool call)

```
OK: killing emulator, bye bye
OK
```

Devices after 8 s: `List of devices attached`

## S20 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"home"}

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```


## S21 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"menu"}

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```


## S22 — ui_press_key {"device":"Medium_Phone_API_36.1","key":"volume_up"} polled while device_boot runs

Predicted:

```
During a cold boot, ui_press_key returns DEVICE_NOT_BOOTED (hint "call device_boot first") while the device is still booting, or ok:true once adb accepts the key
```

Observed (distinct results in order, with ms since the first call):

```
+37ms {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
+7692ms {"ok":true,"key":"volume_up"}
```

device_boot finished: `{"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}}`

## Findings

- S8 app_switch: the Tool Result matched, but the device-side prediction (focus moves to a recents window) did not hold. `mCurrentFocus` was still the launcher 1.5 s after the press, so this record does not show that app_switch opened recents. Not observable with `mCurrentFocus`; no claim of effect is made.
- S10 volume_up: the Tool Result matched, but the device-side prediction (music stream index rises by one) did not hold. The index read 5 before and 5 after 1.5 s. The matching volume_down (S11) did show 5 → 4. No claim is made for volume_up beyond "the device accepted the press"; the cause was not investigated.
- S22 mid-boot: during a cold boot the first call returned DEVICE_NOT_BOOTED, and about 7.7 s in the same polled call returned ok:true while device_boot had not yet returned. The Tool therefore reports the press as accepted once adb accepts it, not once Android finished booting; this is consistent with the description ("the device accepted the key press").
- back, home, power: effects were seen on the device (focus left the test app for the launcher; mWakefulness Awake → Asleep). enter and delete are not observable (no focused text field).

## Not reproducible in the smoke

COMMAND_TIMEOUT and COMMAND_FAILED are proven by unit tests only. A press hitting the exit-20 mid-boot shape was not hit; the mid-boot step saw DEVICE_NOT_BOOTED and then ok:true.

All 20 Tool Results (S2–S22 excluding the housekeeping steps S18–S19, plus tools/list in S1) matched their predictions; 2 device-side predictions (S8 app_switch, S10 volume_up) did not hold and are recorded above as findings; no code change is needed for either.
