# Horizon 12 — ui_type smoke run

Date: 2026-10-03
AVD Name: Medium_Phone_API_36.1
Address: emulator-5554
APKs: /Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app-text-field.apk (com.example.testapp.textfield, one multi-line EditText that takes focus on launch)

Every call was made over MCP stdio against `dist/interface/main.js` with an ad hoc client kept outside the repo (`node smoke2.mjs <output.md>`, using the MCP SDK's StdioClientTransport to spawn `node dist/interface/main.js`). Predicted results come from the roadmap and decisions.md and were written into the client before the run; observed results are the exact text returned. Each typing step is followed by a device-side read-back: `adb -s emulator-5554 shell uiautomator dump /sdcard/mcp-readback.xml`, then `adb -s emulator-5554 exec-out cat /sdcard/mcp-readback.xml`, taking the `text` attribute of the single `android.widget.EditText` node with XML escapes undone (mechanism from text-field-readback-control.json). Between steps the variant is force-stopped and relaunched so the field starts empty. The Tool Result prediction and the read-back prediction are judged separately.

Prediction table as it stood in the client script (`accepted`/`rejected` arrays, expected Tool Result `{"ok":true,"text":<input>}` and read-back equal to input; rejected: INVALID_ARGUMENT and an empty field):

```
accepted: [["spec example","user@example.com"],["letters, digits, space","Hello World 123"],["punctuation @ . - _ + = , : / ~","a@b.c-d_e+f=g,h:i/j~k"],["shell separators ; & |","a;b&c|d"],["expansion forms $HOME, $(id), backtick","$HOME $(id) `id`"],["double quote and backslash","say \"hi\" a\\nb"],["redirects and globs < > * ? ( ) # !","<a> (b) * ? # !"],["lone percent","50% off"],["longest allowed, 40 characters","abcdefghijklmnopqrstuvwxyz0123456789@.-_"]]
rejected: [["single quote","it's"],["square brackets","[x]"],["braces","{x}"],["caret","a^b"],["literal %s","a%sb"],["newline","a\nb"],["non-ASCII é","héllo"],["emoji","hi 😀"],["41 characters","abcdefghijklmnopqrstuvwxyz0123456789@.-_Z"],["empty text",""]]
```

Start state (read before the first call):

```
pm list packages | grep example
package:com.example.krag_app
package:com.example.testapp.nolauncher

dumpsys window | grep mCurrentFocus
  mCurrentFocus=Window{a3777a9 u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}

ls -A / (shell cwd)
adb_keys
apex
bin
bootstrap-apex
bugreports
cache
config
d
data
data_mirror
debug_ramdisk
dev
etc
init
init.environ.rc
linkerconfig
metadata
mnt
odm
odm_dlkm
oem
postinstall
proc
product
sdcard
second_stage_resources
storage
sys
system
system_dlkm
system_ext
tmp
vendor
vendor_dlkm

```

## S0 — npm run build

Predicted:
```
exit 0, dist/interface/main.js exists
```

Observed:
```
exit 0
```

## S1 — tools/list

Predicted:
```
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission","ui_type"]
```

Observed:
```
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission","ui_type"]
```

ui_type inputSchema.required:
```
["device","text"]
```

ui_type description (exact):
```
Types text into the field that is already focused on a booted Android device; it does not focus, clear or verify a field, so the text is appended to whatever the field holds. `device` is the AVD name or adb serial; `text` is 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ " \ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters (at most 40 characters). Any other text is rejected before anything is sent. Returns `{ text }`. Success means the device accepted the command, not that the text appeared: with nothing focused the command is accepted and nothing is typed. Errors: INVALID_ARGUMENT (rejected text, whose hint names the rule), DEVICE_NOT_FOUND, COMMAND_FAILED, COMMAND_TIMEOUT, ADB_NOT_FOUND, and DEVICE_NOT_BOOTED on a shut-down or still-booting device — call device_boot, then retry.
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

## S3 — app_install the --with-text-field variant

Predicted:
```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app-text-field.apk"}}
```

Observed:
```
{"ok":true,"app":{"file":"/Users/dimitrykatz/workspace/Projects/emulator-mcp/tools/test-apk/build/test-app-text-field.apk"}}
```

## S4 — launch the variant and prove focus

Predicted:
```
mCurrentFocus=Window{... com.example.testapp.textfield/com.example.testapp.MainActivity}
```

Observed (`adb shell dumpsys window | grep mCurrentFocus`):
```
  mCurrentFocus=Window{f821109 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}

```

Observed empty-field read-back before any typing:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

## S5 — ui_type accepted: spec example

Input text (JSON):
```
"user@example.com"
```

Predicted Tool Result:
```
{"ok":true,"text":"user@example.com"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{8af3945 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"user@example.com"}
```

Call duration: 0.81 s

Device-side read-back:
```
node: <node index="0" text="user@example.com" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "user@example.com"
equal to input: true
bytes: input 16 / read-back 16
```

## S6 — ui_type accepted: letters, digits, space

Input text (JSON):
```
"Hello World 123"
```

Predicted Tool Result:
```
{"ok":true,"text":"Hello World 123"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{85c863b u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"Hello World 123"}
```

Call duration: 0.27 s

Device-side read-back:
```
node: <node index="0" text="Hello World 123" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "Hello World 123"
equal to input: true
bytes: input 15 / read-back 15
```

## S7 — ui_type accepted: punctuation @ . - _ + = , : / ~

Input text (JSON):
```
"a@b.c-d_e+f=g,h:i/j~k"
```

Predicted Tool Result:
```
{"ok":true,"text":"a@b.c-d_e+f=g,h:i/j~k"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{e75fbee u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"a@b.c-d_e+f=g,h:i/j~k"}
```

Call duration: 0.56 s

Device-side read-back:
```
node: <node index="0" text="a@b.c-d_e+f=g,h:i/j~k" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "a@b.c-d_e+f=g,h:i/j~k"
equal to input: true
bytes: input 21 / read-back 21
```

## S8 — ui_type accepted: shell separators ; & |

Input text (JSON):
```
"a;b&c|d"
```

Predicted Tool Result:
```
{"ok":true,"text":"a;b&c|d"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{778e83c u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"a;b&c|d"}
```

Call duration: 0.31 s

Device-side read-back:
```
node: <node index="0" text="a;b&amp;c|d" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "a;b&c|d"
equal to input: true
bytes: input 7 / read-back 7
```

## S9 — ui_type accepted: expansion forms $HOME, $(id), backtick

Input text (JSON):
```
"$HOME $(id) `id`"
```

Predicted Tool Result:
```
{"ok":true,"text":"$HOME $(id) `id`"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{5d11df6 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"$HOME $(id) `id`"}
```

Call duration: 0.43 s

Device-side read-back:
```
node: <node index="0" text="$HOME $(id) `id`" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "$HOME $(id) `id`"
equal to input: true
bytes: input 16 / read-back 16
```

## S10 — ui_type accepted: double quote and backslash

Input text (JSON):
```
"say \"hi\" a\\nb"
```

Predicted Tool Result:
```
{"ok":true,"text":"say \"hi\" a\\nb"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{715d620 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"say \"hi\" a\\nb"}
```

Call duration: 0.30 s

Device-side read-back:
```
node: <node index="0" text='say "hi" a\nb' resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "say \"hi\" a\\nb"
equal to input: true
bytes: input 13 / read-back 13
```

## S11 — ui_type accepted: redirects and globs < > * ? ( ) # !

Input text (JSON):
```
"<a> (b) * ? # !"
```

Predicted Tool Result:
```
{"ok":true,"text":"<a> (b) * ? # !"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{dfd8d18 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"<a> (b) * ? # !"}
```

Call duration: 0.34 s

Device-side read-back:
```
node: <node index="0" text="&lt;a&gt; (b) * ? # !" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "<a> (b) * ? # !"
equal to input: true
bytes: input 15 / read-back 15
```

## S12 — ui_type accepted: lone percent

Input text (JSON):
```
"50% off"
```

Predicted Tool Result:
```
{"ok":true,"text":"50% off"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{5ae1af9 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"50% off"}
```

Call duration: 0.17 s

Device-side read-back:
```
node: <node index="0" text="50% off" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "50% off"
equal to input: true
bytes: input 7 / read-back 7
```

## S13 — ui_type accepted: longest allowed, 40 characters

Input text (JSON):
```
"abcdefghijklmnopqrstuvwxyz0123456789@.-_"
```

Predicted Tool Result:
```
{"ok":true,"text":"abcdefghijklmnopqrstuvwxyz0123456789@.-_"}
```

Predicted read-back: field text equals the input byte for byte

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{f2a620e u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":true,"text":"abcdefghijklmnopqrstuvwxyz0123456789@.-_"}
```

Call duration: 0.34 s

Device-side read-back:
```
node: <node index="0" text="abcdefghijklmnopqrstuvwxyz0123456789@.-_" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: "abcdefghijklmnopqrstuvwxyz0123456789@.-_"
equal to input: true
bytes: input 40 / read-back 40
```

## S14 — ui_type rejected: single quote

Input text (JSON):
```
"it's"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{75ec911 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"it's\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S15 — ui_type rejected: square brackets

Input text (JSON):
```
"[x]"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{335bd57 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"[x]\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S16 — ui_type rejected: braces

Input text (JSON):
```
"{x}"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{5fb712a u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"{x}\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S17 — ui_type rejected: caret

Input text (JSON):
```
"a^b"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{57bd7c u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"a^b\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S18 — ui_type rejected: literal %s

Input text (JSON):
```
"a%sb"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{a9f74ba u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"a%sb\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S19 — ui_type rejected: newline

Input text (JSON):
```
"a\nb"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{e370fbf u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"a\\nb\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S20 — ui_type rejected: non-ASCII é

Input text (JSON):
```
"héllo"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{30f3fe5 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"héllo\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S21 — ui_type rejected: emoji

Input text (JSON):
```
"hi 😀"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{2c1d80d u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"hi 😀\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S22 — ui_type rejected: 41 characters

Input text (JSON):
```
"abcdefghijklmnopqrstuvwxyz0123456789@.-_Z"
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{22002 u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"abcdefghijklmnopqrstuvwxyz0123456789@.-_Z\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S23 — ui_type rejected: empty text

Input text (JSON):
```
""
```

Predicted Tool Result: ok:false, code INVALID_ARGUMENT with a hint naming the rule
Predicted read-back: field text is empty

Before the call (force-stop, relaunch, then `dumpsys window | grep mCurrentFocus` and the read-back):
```
mCurrentFocus=Window{ca84c7b u0 com.example.testapp.textfield/com.example.testapp.MainActivity}
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
```

Observed Tool Result:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid text: \"\"","hint":"Use 1 to 40 printable ASCII characters: letters, digits, space and @ . - _ + = , : / ~ \" \\ $ ` ; & | ( ) < > * ? # ! %; no ' [ ] { } ^, no %s, no newline, no non-ASCII characters, e.g. user@example.com."}}
```

Device-side read-back:
```
node: <node NAF="true" index="0" text="" resource-id="" class="android.widget.EditText" package="com.example.testapp.textfield" content-desc="" checkable="false" checked="false" clickable="true" enabled="true" focusable="true" focused="true" scrollable="false" long-clickable="true" password="false" selected="false" bounds="[0,0][1080,2400]" drawing-order="1" hint="" />
decoded: ""
empty: true
```

## S24 — ui_type unknown device

Predicted:
```
ok:false, code DEVICE_NOT_FOUND
```

Observed:
```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed No_Such_Avd","hint":"Call device_list to see available devices."}}
```

## S25 — injection side effects

Predicted: `ls -A /` is unchanged by the whole typing run

Observed (diff of `adb shell ls -A /` before and after; empty = identical):
```
(identical)
```

## S26 — uninstall the variant (housekeeping, not a Tool call)

Observed:
```
Success


package:com.example.krag_app
package:com.example.testapp.nolauncher

```

## S27 — device_shutdown

Predicted:
```
{"ok":true,"device":{"id":"Medium_Phone_API_36.1","platform":"android","name":"Medium_Phone_API_36.1","state":"shutdown","type":"emulator"}}
```

Observed:
```
{"ok":true,"device":{"id":"Medium_Phone_API_36.1","platform":"android","name":"Medium_Phone_API_36.1","state":"shutdown","type":"emulator"}}
```

## S28 — ui_type on the shut-down Device

Predicted:
```
ok:false, code DEVICE_NOT_BOOTED, hint call device_boot
```

Observed:
```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
```

## S29 — ui_type polled while device_boot is running

Predicted: DEVICE_NOT_BOOTED while the emulator process is starting or booting; ok:true only after the boot finishes (and nothing is typed, no field is focused)

Observed polls (4 s apart, then the device_boot result):
```
0.0s {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
4.0s {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
8.8s {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
12.8s {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device emulator-5554 has not finished booting","hint":"call device_boot and wait for it to return"}}
16.9s {"ok":true,"text":"hello"}
{"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}}
```

End state:
```
adb devices
List of devices attached
emulator-5554	device


pm list packages | grep example
package:com.example.krag_app
package:com.example.testapp.nolauncher

dumpsys window | grep mCurrentFocus
  mCurrentFocus=Window{74953b8 u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}

```

The MCP server that booted the emulator in S29 owns that process, so it stopped the emulator when the client closed. Final state after the run: no emulator running; the variant uninstalled (S26); `/sdcard/mcp-readback.xml` removed with the variant (S26, before the shut-down). The emulator was restarted by hand afterwards with `emulator -avd Medium_Phone_API_36.1 -no-snapshot-save -no-audio` to match the end state of earlier horizons (outside the Tool run). The end-state `mCurrentFocus` above is the launcher, read after the S29 boot.

## Source diff check

`git add -N .` then `git diff --stat refs/baselines/horizon-12 -- src tools` (raw; files other than text-tools.ts, main.ts and tool-definitions.test.ts belong to earlier horizon-12 phases):

```
 src/application/type-text.test.ts                  |   83 +
 src/application/type-text.ts                       |   18 +
 src/domain/input/text-typer.ts                     |    6 +
 src/domain/input/typed-text.test.ts                |   79 +
 src/domain/input/typed-text.ts                     |   28 +
 .../__fixtures__/input-text-quoted-probe.json      | 7262 ++++++++++++++++++++
 .../__fixtures__/text-field-readback-control.json  |  442 ++
 .../android/android-text-typer.test.ts             |  228 +
 src/infrastructure/android/android-text-typer.ts   |   38 +
 src/interface/main.ts                              |    5 +
 src/interface/mcp/text-tools.ts                    |   28 +
 src/interface/mcp/tool-definitions.test.ts         |   17 +-
 tools/test-apk/README.md                           |   11 +-
 tools/test-apk/build.sh                            |    6 +-
 tools/test-apk/src-text-field/MainActivity.java    |   26 +
 15 files changed, 8271 insertions(+), 6 deletions(-)
```

`git diff refs/baselines/horizon-12 -- src/interface/mcp/ui-tools.ts src/interface/mcp/permission-tools.ts src/infrastructure/android/adb.ts` prints nothing (0 lines). This phase: text-tools.ts (new, 28 lines), main.ts (+5, 0 removed), tool-definitions.test.ts (additions, the retitled order test, one extended `return` line). `npm run check` exit 0 (751 tests) with the fakes only.

## Findings

- Every accepted class (S5–S13) typed through ui_type read back equal to the input byte for byte, each after a before-call empty read-back and an mCurrentFocus line proving the variant was focused, including `$HOME $(id) `id``, `a;b&c|d`, a double quote and a backslash, `<a> (b) * ? # !`, a lone `%`, and the 40-character maximum (S13, duration shown; every call under 1 s). `ls -A /` was identical before and after (S25), so no injected command ran.
- Every rejected class (S14–S23) returned INVALID_ARGUMENT with the rule in the hint, and the raw read-back shows the field empty.
- Unknown device returned DEVICE_NOT_FOUND (S24); the shut-down Device returned DEVICE_NOT_BOOTED (S28).
- The mid-boot poll (S29) returned DEVICE_NOT_BOOTED three times with "is not running", once with "has not finished booting", then ok:true at 16.9 s, before device_boot itself returned; that ok:true typed `hello` with the launcher focused and nothing was observed — accepted, not verified, as the description says.
- uiautomator writes an attribute that contains a double quote with single-quote delimiters; the read-back parser must accept both.
- This is the second full run: the first lacked per-step empty read-backs, focus lines and durations, which verification flagged. Every Observed matched its Predicted.

## Not reproducible in the smoke

- COMMAND_FAILED: no accepted text reaches the exit-255 `NullPointerException` or exit-1 `sh:` shapes, so no ui_type call can show them; covered by the fixture-driven tests in android-text-typer.test.ts.
- COMMAND_TIMEOUT: a call over the 30 s adb timeout; the 40-character maximum types in under 1 s. Covered by the timeout test in android-text-typer.test.ts.
- ADB_NOT_FOUND: needs adb absent from PATH; the smoke ran with adb present. Covered by adb.test.ts.
- Typing with nothing focused was observed only as the S29 side effect (a `hello` accepted on the launcher), with no read-back.
- Other API levels and physical devices.
