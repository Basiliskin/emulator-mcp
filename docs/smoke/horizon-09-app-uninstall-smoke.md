# Horizon 9 — app_uninstall smoke run

Date: 2026-10-02
AVD Name: Medium_Phone_API_36.1
Address: emulator-5554
APK: /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk
App: com.example.testapp

Every call was made over MCP stdio against `dist/interface/main.js` with an ad hoc client kept outside the repo. Predicted results come from the roadmap; observed results are the exact text returned.

## S0 — bash tools/test-apk/build.sh

Predicted:

```
exit 0, APK exists
```

Observed:

```
exit 0; /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk exists=true
```

## S1 — tools/list

Predicted:

```
ten Tools, last is app_uninstall
```

Observed:

```
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall"]
```

## S2 — device_boot {"device":"Medium_Phone_API_36.1"}

Predicted:

```
ok:true, Device Booted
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

## S4 — app_clear_data {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

## S5 — app_info {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp","installed":true}}
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp","installed":true}}
```

## S6 — app_uninstall {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

## S7 — app_info {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp","installed":false}}
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp","installed":false}}
```

## S8 — app_uninstall {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":false,"error":{"code":"APP_NOT_INSTALLED","message":"App com.example.testapp is not installed on emulator-5554","hint":"Check with app_info; if it reports the app installed, the device refused to remove it."}}
```

Observed:

```
{"ok":false,"error":{"code":"APP_NOT_INSTALLED","message":"App com.example.testapp is not installed on emulator-5554","hint":"Check with app_info; if it reports the app installed, the device refused to remove it."}}
```

## S9 — app_clear_data {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":false,"error":{"code":"APP_NOT_INSTALLED","message":"App com.example.testapp is not installed on emulator-5554","hint":"Install it with app_install, or check with app_info."}}
```

Observed:

```
{"ok":false,"error":{"code":"APP_NOT_INSTALLED","message":"App com.example.testapp is not installed on emulator-5554","hint":"Install it with app_install, or check with app_info."}}
```

## S10 — app_uninstall {"device":"Medium_Phone_API_36.1","appId":"nodots"}

Predicted:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid app id: \"nodots\"","hint":"Use two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most 255 characters in total, e.g. com.example.app."}}
```

Observed:

```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid app id: \"nodots\"","hint":"Use two or more dot-separated segments, each starting with a letter and containing only letters, digits and '_', at most 255 characters in total, e.g. com.example.app."}}
```

## S11 — app_install {"device":"Medium_Phone_API_36.1","path":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}

Predicted:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}}
```

Observed:

```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app.apk"}}
```

## S12 — app_uninstall {"device":"emulator-5554","appId":"com.example.testapp"}

Predicted:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

Observed:

```
{"ok":true,"app":{"id":"com.example.testapp"}}
```

## S13 — device_shutdown {"device":"Medium_Phone_API_36.1"}

Predicted:

```
ok:true
```

Observed:

```
{"ok":true,"device":{"id":"Medium_Phone_API_36.1","platform":"android","name":"Medium_Phone_API_36.1","state":"shutdown","type":"emulator"}}
```

## S14 — app_uninstall {"device":"Medium_Phone_API_36.1","appId":"com.example.testapp"}

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

## S15 — app_uninstall {"device":"emulator-5554","appId":"com.example.testapp"}

Predicted:

```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed emulator-5554","hint":"Call device_list to see available devices."}}
```

Observed:

```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed emulator-5554","hint":"Call device_list to see available devices."}}
```

## Not reproducible in the smoke

Mid-boot (single capture), Adb-level "is not running", COMMAND_FAILED and COMMAND_TIMEOUT are proven by unit tests only. Data removal beyond app_info `installed:false` is not observable because the test app is not debuggable.

All 16 calls (S0–S15) matched their predictions; no mismatch.
