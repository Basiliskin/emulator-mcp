# Horizon 15 — screen_screenshot inline image smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1
Address: emulator-5554

Build: `npm run build`, then the server was spawned as `node dist/interface/main.js`. Every call was made over MCP stdio with an ad hoc client kept outside the repository (`/private/tmp/claude-501/smoke15/smoke15.mjs`, MCP SDK `StdioClientTransport`); it is not committed. The emulator was already booted when the run started. Earlier real-agent-client evidence: `docs/smoke/horizon-15-client-image-probe.md`.

## Predictions (written before any call)

| # | Prediction |
|---|---|
| P1 | A successful `screen_screenshot` returns exactly two content blocks, in order: `text`, then `image`. |
| P2 | The image block has `mimeType` `image/png`. |
| P3 | The text block JSON has only `ok` and `screenshot { path, sizeBytes }`. |
| P4 | Decoded image length == `sizeBytes` == file size on disk. |
| P5 | sha256 of the decoded bytes == sha256 of the saved file. |
| P6 | PNG signature present; IHDR width x height == `adb shell wm size` (1080x2400). |
| P7 | Base64 length is about 1.86 million characters, and the whole serialised MCP result message is slightly larger than that (about 1.86 MB). |
| P8 | Elapsed time is well under the 60 s client limit (horizon 14 measured 761-1422 ms; expect 1-3 s). |
| P9 | A failing call (`device: "no-such-device"`) returns exactly one `text` block, `isError: true`, code DEVICE_NOT_FOUND, no image block. |
| P10 | `device_list` returns exactly one `text` block. |
| P11 | `tools/list` shows fourteen Tools; `screen_screenshot` input requires only `device`. |
| P12 | Claude Code, with this server configured, shows the image to the model, as the probe record reported for the throwaway script, with a comparable result message size. |
| P13 | `npm run check` is green with no emulator needed. |

## Results

`adb shell wm size` (same run): `Physical size: 1080x2400`

### tools/list
```
count: 14
names: ["device_list","device_boot","device_status","device_shutdown","app_info","app_launch","app_terminate","app_install","app_clear_data","app_uninstall","ui_press_key","set_permission","ui_type","screen_screenshot"]
screen_screenshot inputSchema: {"type":"object","properties":{"device":{"type":"string"}},"required":["device"],"$schema":"http://json-schema.org/draft-07/schema#"}
```

### Success call 1 — screen_screenshot {"device":"emulator-5554"}
```
blocks: 2, types in order: ["text","image"]
isError: undefined
mimeType: image/png
text block (exact): {"ok":true,"screenshot":{"path":"/tmp/emulator-mcp/screenshots/emulator-5554-20261004-063835.png","sizeBytes":1393358}}
text block keys: ["ok","screenshot"], screenshot keys: ["path","sizeBytes"]
decoded length: 1393358
sizeBytes: 1393358
size on disk: 1393358
sha256 decoded: 7fd0dc83b24b067634351fd4c3e8e9aeecb5a47264dc5133f25c42969340fe93
sha256 file:    7fd0dc83b24b067634351fd4c3e8e9aeecb5a47264dc5133f25c42969340fe93
PNG signature: 89504e470d0a1a0a (expected 89504e470d0a1a0a)
IHDR: 1080x2400
base64 length: 1857812
serialised result message bytes: 1858064
elapsed ms: 792
```

### Success call 2 — screen_screenshot {"device":"emulator-5554"}
```
blocks: 2, types in order: ["text","image"]
isError: undefined
mimeType: image/png
text block (exact): {"ok":true,"screenshot":{"path":"/tmp/emulator-mcp/screenshots/emulator-5554-20261004-063836.png","sizeBytes":1393358}}
text block keys: ["ok","screenshot"], screenshot keys: ["path","sizeBytes"]
decoded length: 1393358
sizeBytes: 1393358
size on disk: 1393358
sha256 decoded: 7fd0dc83b24b067634351fd4c3e8e9aeecb5a47264dc5133f25c42969340fe93
sha256 file:    7fd0dc83b24b067634351fd4c3e8e9aeecb5a47264dc5133f25c42969340fe93
PNG signature: 89504e470d0a1a0a (expected 89504e470d0a1a0a)
IHDR: 1080x2400
base64 length: 1857812
serialised result message bytes: 1858064
elapsed ms: 720
```

### Failure call — screen_screenshot {"device":"no-such-device"}
```
blocks: 1, types: ["text"]
isError: true
image block present: false
text (exact): {"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed no-such-device","hint":"Call device_list to see available devices."}}
message bytes: 260, elapsed ms: 51
```

### Neighbour call — device_list {}
```
blocks: 1, types: ["text"], isError: undefined
text (exact): {"ok":true,"devices":[{"id":"emulator-5554","platform":"android","name":"Medium_Phone_API_36.1","state":"booted","type":"emulator"}]}
```

### Real agent client (Claude Code) — P12

Result: **not observable** from this run. The orchestrator that ran the smoke is itself a Claude Code session without this server registered, so it cannot see what a separate session's model receives, and no developer-run session with `emulator-mcp` configured was available. Not assumed. Earlier evidence: `docs/smoke/horizon-15-client-image-probe.md` (outcome `shown to the model`, Claude Code 2.1.289, throwaway script, serialised message 1,857,975 bytes). This run's real Tool produced a message of 1,858,064 bytes, within 0.01% of the probe's, so the probe's payload size is representative; whether the real Tool is displayed identically in Claude Code stays unconfirmed until a developer calls it from a session.

### npm run check

Exit 0 (typecheck, eslint, vitest). The emulator was still booted during this run, so this is not literally "no emulator running"; the tests use fake ports and the in-memory transport and do not touch a device.

## Predictions marked

| # | Mark | Observed |
|---|---|---|
| P1 | matched | `["text","image"]` |
| P2 | matched | `image/png` |
| P3 | matched | keys `ok`, `screenshot`; `path`, `sizeBytes` |
| P4 | matched | 1393358 = 1393358 = 1393358 |
| P5 | matched | identical sha256 `7fd0dc83b24b067634351fd4c3e8e9aeecb5a47264dc5133f25c42969340fe93` |
| P6 | matched | signature `89504e470d0a1a0a`, IHDR 1080x2400, `wm size` 1080x2400 |
| P7 | matched | base64 1,857,812; message 1,858,064 bytes |
| P8 | matched | 792 ms and 720 ms (predicted 1-3 s; faster than predicted, still well under 60 s) |
| P9 | matched | 1 text block, `isError: true`, DEVICE_NOT_FOUND, no image |
| P10 | matched | 1 text block |
| P11 | matched | 14 Tools; `required: ["device"]`, only property `device` |
| P12 | not matched (not observable) | see above; the prediction was not confirmed or refuted |
| P13 | matched | exit 0 |

## Findings

- P12: predicted "Claude Code shows the image to the model"; observed "not observable" in this run. Open until a developer-run session records it.
- P8: predicted 1-3 s, observed 720-792 ms. Faster than predicted; no action.
- Probe vs this run: outcome of the probe (`shown to the model`) cannot be compared with this run's outcome (not observable). Message sizes: probe 1,857,975 bytes, this run 1,858,064 bytes. No other difference found.
- The saved path is under `/tmp/emulator-mcp/screenshots/` here, not the `/var/folders/...` path horizon 14 recorded: the spawned server's `os.tmpdir()` followed this shell's `TMPDIR`. The path is still under the system temp folder as defined.
- The two successive Screenshots were byte-identical (same sha256) because the screen was static; file names differed (second-resolution timestamps), so nothing was overwritten.
