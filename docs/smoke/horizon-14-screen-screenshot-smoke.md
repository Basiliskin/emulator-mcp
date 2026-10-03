# Horizon 14 — screen_screenshot smoke run

Date: 2026-10-03
AVD Name: Medium_Phone_API_36.1
Address: emulator-5554

Every call was made over MCP stdio against `dist/interface/main.js` with an ad hoc client kept outside the repo (`node smoke14.mjs <output.md>`, using the MCP SDK's StdioClientTransport to spawn `node dist/interface/main.js`). Predictions were written into the client script before the first call; observed results are the exact text returned. For each successful call the client timed the call, then read the returned file: byte length, sha256, first 32 bytes in hex, PNG signature and IHDR width and height, and compared the returned path with its resolved path (macOS temp sits behind /var to /private/var). The emulator was already running and booted when the run started; Screenshot files were deleted after the evidence was captured, and the emulator was returned to the booted state it was found in after S10.

Prediction notes that differ from the roadmap's text: the roadmap predicted DEVICE_NOT_BOOTED with the hint 'call device_boot' for S10 and COMMAND_FAILED for S8; both are listed under Findings.

Start state (read before the first call):

```
List of devices attached
emulator-5554	device
sys.boot_completed=1
Physical size: 1080x2400
mCurrentFocus: mCurrentFocus=Window{d62375 u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
os.tmpdir() = /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp: ENOENT
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots: ENOENT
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
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission","ui_type","screen_screenshot"]; screen_screenshot required ["device"]; description is the SCREEN_SCREENSHOT_DESCRIPTION in src/interface/mcp/screen-tools.ts
```

Observed:
```
["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission","ui_type","screen_screenshot"]

screen_screenshot inputSchema.required: ["device"]

screen_screenshot description (exact):
Saves a PNG image of a booted Android device's screen to a file on the computer running the server. `device` is the AVD name or adb serial. Returns `{ screenshot: { path, sizeBytes } }`, where `path` is under the system temp folder in `emulator-mcp/screenshots`; the server chooses the file name and never overwrites an existing file. A secure or black screen still returns a valid image. Errors: INVALID_ARGUMENT, DEVICE_NOT_FOUND, SCREENSHOT_FAILED (retry), COMMAND_FAILED (including a failed file write or an unsafe folder, see the hint), COMMAND_TIMEOUT, ADB_NOT_FOUND, and DEVICE_NOT_BOOTED on a shut-down or still-booting device — call device_boot, then retry.
```

## S2 — device_boot {"device":"Medium_Phone_API_36.1"}, then home screen

Predicted:
```
{"ok":true,"device":{"id":"emulator-5554",...,"state":"booted"}}; the launcher home screen is in focus; wm size 1080x2400
```

Observed:
```
{"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}}
(112 ms)
mCurrentFocus: mCurrentFocus=Window{d62375 u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}
wm size: Physical size: 1080x2400
```

## S3 — screen_screenshot {"device":"Medium_Phone_API_36.1"}

Predicted:
```
{"ok":true,"screenshot":{"path":"<tmp>/emulator-mcp/screenshots/emulator-5554-<UTC YYYYMMDD>-<HHMMSS>.png","sizeBytes":~1.4 MB}}; file starts 89504e470d0a1a0a; IHDR 1080x2400 == wm size; size on disk == sizeBytes; elapsed far under 60000 ms (about 1-3 s); both folders real dirs, owner me, mode 700
```

Observed:
```
result: {"ok":true,"screenshot":{"path":"/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008.png","sizeBytes":1394752}}
returned path:  /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008.png
resolved path:  /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008.png
resolved Artifacts Directory: /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp; resolved path under /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/ : true
file name matches ^emulator-5554-\d{8}-\d{6}(-\d+)?\.png$ : true
size on disk 1394752 == sizeBytes 1394752 : true (read length 1394752)
sha256 bf6374c6e510b21ecca38b106eb0b0f2864ab1ad339408eff175a408f73cbb31
first 32 bytes 89504e470d0a1a0a0000000d49484452000004380000096008060000006d1a87
PNG signature 89504e470d0a1a0a : true
IHDR 1080x2400; wm size: Physical size: 1080x2400
elapsed 828 ms (limit 60000 ms)
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp type=dir uid=501 (me=501) mode=700
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots type=dir uid=501 (me=501) mode=700
```

## S4 — screen_screenshot {"device":"emulator-5554"}

Predicted:
```
{"ok":true,"screenshot":{"path":"<tmp>/emulator-mcp/screenshots/emulator-5554-<UTC YYYYMMDD>-<HHMMSS>.png","sizeBytes":~1.4 MB}}; file starts 89504e470d0a1a0a; IHDR 1080x2400 == wm size; size on disk == sizeBytes; elapsed far under 60000 ms (about 1-3 s); both folders real dirs, owner me, mode 700
```

Observed:
```
result: {"ok":true,"screenshot":{"path":"/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008-2.png","sizeBytes":1394752}}
returned path:  /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008-2.png
resolved path:  /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008-2.png
resolved Artifacts Directory: /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp; resolved path under /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/ : true
file name matches ^emulator-5554-\d{8}-\d{6}(-\d+)?\.png$ : true
size on disk 1394752 == sizeBytes 1394752 : true (read length 1394752)
sha256 bf6374c6e510b21ecca38b106eb0b0f2864ab1ad339408eff175a408f73cbb31
first 32 bytes 89504e470d0a1a0a0000000d49484452000004380000096008060000006d1a87
PNG signature 89504e470d0a1a0a : true
IHDR 1080x2400; wm size: Physical size: 1080x2400
elapsed 761 ms
```

## S5 — two screen_screenshot calls issued together

Predicted:
```
two ok results with two different paths, the second either in a later second or with a -2 suffix; both files exist; neither overwrites the other
```

Observed:
```
call 1 (1422 ms): {"ok":true,"screenshot":{"path":"/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010-2.png","sizeBytes":1394752}}
call 2 (1403 ms): {"ok":true,"screenshot":{"path":"/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010.png","sizeBytes":1394752}}
distinct paths: true
both exist: true
result: {"ok":true,"screenshot":{"path":"/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010-2.png","sizeBytes":1394752}}
returned path:  /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010-2.png
resolved path:  /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010-2.png
resolved Artifacts Directory: /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp; resolved path under /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/ : true
file name matches ^emulator-5554-\d{8}-\d{6}(-\d+)?\.png$ : true
size on disk 1394752 == sizeBytes 1394752 : true (read length 1394752)
sha256 bf6374c6e510b21ecca38b106eb0b0f2864ab1ad339408eff175a408f73cbb31
first 32 bytes 89504e470d0a1a0a0000000d49484452000004380000096008060000006d1a87
PNG signature 89504e470d0a1a0a : true
IHDR 1080x2400; wm size: Physical size: 1080x2400
---
result: {"ok":true,"screenshot":{"path":"/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010.png","sizeBytes":1394752}}
returned path:  /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010.png
resolved path:  /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010.png
resolved Artifacts Directory: /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp; resolved path under /private/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/ : true
file name matches ^emulator-5554-\d{8}-\d{6}(-\d+)?\.png$ : true
size on disk 1394752 == sizeBytes 1394752 : true (read length 1394752)
sha256 bf6374c6e510b21ecca38b106eb0b0f2864ab1ad339408eff175a408f73cbb31
first 32 bytes 89504e470d0a1a0a0000000d49484452000004380000096008060000006d1a87
PNG signature 89504e470d0a1a0a : true
IHDR 1080x2400; wm size: Physical size: 1080x2400
```

## S6 — screen_screenshot {"device":"bad/id"} (bad id)

Predicted:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT",...}}
```

Observed:
```
{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid device id: \"bad/id\"","hint":"Use a device id returned by device_list (letters, digits, '.', '_', ':' and '-', not starting with '-')."}}
isError: true
contains "at " stack lines: false
```

## S7 — screen_screenshot {"device":"No_Such_Device"} (unknown device)

Predicted:
```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND",...,"hint":"Call device_list to see available devices."}}
```

Observed:
```
{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed No_Such_Device","hint":"Call device_list to see available devices."}}
isError: true
contains "at " stack lines: false
```

## S8 — screen_screenshot {} (missing device argument)

Predicted:
```
{"ok":false,"error":{"code":"COMMAND_FAILED",...}} (zod schema failure, same as the other Tools), no stack trace
```

Observed:
```
MCP error -32602: Input validation error: Invalid arguments for tool screen_screenshot: Invalid input: expected string, received undefined at device
isError: true
contains "at " stack lines: false
```

## S9 — server started with TMPDIR pointing at a regular file

Predicted:
```
{"ok":false,"error":{"code":"COMMAND_FAILED",...,"hint":<file-write hint>}}, no stack trace, no file written
```

Observed:
```
TMPDIR=/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/h14-s9-peo2K6/not-a-dir (/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/h14-s9-peo2K6/not-a-dir type=file uid=501 (me=501) mode=644)
{"ok":false,"error":{"code":"COMMAND_FAILED","message":"Could not save the Screenshot in /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/h14-s9-peo2K6/not-a-dir/emulator-mcp/screenshots: ENOTDIR","hint":"Saving the Screenshot file failed: this was a file write on the computer running the server, not an adb command. Check that the folder exists, is writable and has free space, then retry."}}
isError: true; stack lines: false
normal screenshots folder file count before 4, after 4
```

## S9a — screenshots folder chmod 755, then screen_screenshot (Device still booted, normal TMPDIR)

Predicted:
```
{"ok":false,"error":{"code":"COMMAND_FAILED",...,"hint":<folder-safety hint>}}, no stack trace; screenshots listing unchanged; mode still 755 afterwards (not repaired)
```

Observed:
```
listing before (4 files):
emulator-5554-20261003-155008-2.png
emulator-5554-20261003-155008.png
emulator-5554-20261003-155010-2.png
emulator-5554-20261003-155010.png
after chmod: /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots type=dir uid=501 (me=501) mode=755
{"ok":false,"error":{"code":"COMMAND_FAILED","message":"Refusing to write into /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots: it is accessible to group or others","hint":"Saving the Screenshot file failed: this was a file write on the computer running the server, not an adb command. Check that the folder exists, is writable and has free space, then retry. The folder must be a real folder (not a symbolic link) owned by the current user with permissions 700; remove or fix it, then retry."}}
isError: true; stack lines: false
listing after unchanged: true (4 files)
mode after the call (not repaired expected): /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots type=dir uid=501 (me=501) mode=755
restored: /var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots type=dir uid=501 (me=501) mode=700
```

## S10 — device_shutdown, then screen_screenshot

Predicted:
```
{"ok":false,"error":{"code":"DEVICE_NOT_BOOTED",...,"hint":"call device_boot and wait for it to return"}}
```

Observed:
```
device_shutdown: {"ok":true,"device":{"id":"Medium_Phone_API_36.1","platform":"android","name":"Medium_Phone_API_36.1","state":"shutdown","type":"emulator"}}
screen_screenshot: {"ok":false,"error":{"code":"DEVICE_NOT_BOOTED","message":"Device Medium_Phone_API_36.1 is not running","hint":"call device_boot first"}}
isError: true
```

## Cleanup

Files created by this run (deleted after the evidence above was captured; no PNG is committed):
```
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008.png
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155008-2.png
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010-2.png
/var/folders/nq/2xcqx7yx3q56jvyzf9gx4qtr0000gn/T/emulator-mcp/screenshots/emulator-5554-20261003-155010.png
remaining in screenshots/: []
```

```
device_boot to restore the state the emulator was found in: {"ok":true,"device":{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}}
adb devices after shutdown: List of devices attached
adb devices now: List of devices attached
emulator-5554	device
```

## Source diff check

`git add -N -- src tools && git diff --numstat refs/baselines/horizon-14 -- src tools`, then the removed lines of tool-definitions.test.ts:

```
62	0	src/domain/screen/screenshot-file-name.test.ts
12	0	src/domain/screen/screenshot-file-name.ts
169	0	src/infrastructure/artifact/file-screenshot-store.test.ts
75	0	src/infrastructure/artifact/file-screenshot-store.ts
9	0	src/interface/main.ts
27	0	src/interface/mcp/screen-tools.ts
15	1	src/interface/mcp/tool-definitions.test.ts

-  it('lists the thirteen Tools in the order agents see them', () => {
```

Deleted is 0 on every row except tool-definitions.test.ts (1: the title that said thirteen Tools), so the thirteen existing Tools' code is unchanged. `npm run check` was green after the run (emulator restored to booted by then; the unit tests do not use it).

## Findings

- S3/S4/S5: capture plus write took 0.76–1.4 s per call (1394752 bytes, 1080x2400, equal to `wm size`), far under the 60 s limit; the file on disk equals `sizeBytes`; both folders were created real, owned by the current user, mode 700.
- Returned path is `/var/folders/...`; the resolved path is `/private/var/folders/...` and sits under the resolved Artifacts Directory.
- MISMATCH S4: predicted a plain name; the result was `...-155008-2.png` because S3 had used the same second. The collision rule behaved as designed; the prediction had not accounted for two calls in one second.
- MISMATCH S8: predicted COMMAND_FAILED; the MCP SDK rejected the missing `device` itself with protocol error -32602 ("Invalid arguments for tool screen_screenshot ... expected string, received undefined at device"), before the server's error mapping runs. This applies to every Tool, not only this one. No source change needed.
- MISMATCH S10: predicted the hint 'call device_boot and wait for it to return'; a shut-down Device gets DEVICE_NOT_BOOTED with the hint 'call device_boot first' from the Device lookup. The Tool description says 'call device_boot, then retry', which is consistent. No source change needed.
- S9: a TMPDIR that is a regular file gave COMMAND_FAILED (ENOTDIR) with the file-write hint, no stack trace, and no file written.
- S9a: a screenshots folder at mode 755 gave COMMAND_FAILED with the folder-safety hint, the listing was unchanged, the mode stayed 755 (not repaired), and was restored to 700 afterwards.

## Not reproducible in the smoke

- Empty or non-PNG output (SCREENSHOT_FAILED) — a real emulator returns a valid PNG; covered by the AndroidScreenCapturer unit tests.
- A folder owned by another user — needs a second account or root; covered by the file store unit tests as far as ownership can be faked.
- A still-booting Device — a valid Screenshot may be returned once adb lists it online (horizon 13 mid-boot Capture), so no DEVICE_NOT_BOOTED prediction was made for the boot window.
- Whether a sandboxed MCP client can read a file under the system temp folder — the smoke client is unsandboxed; left open in blockers.md.
- A partial `.png` after a failed mid-write — recorded known gap.
