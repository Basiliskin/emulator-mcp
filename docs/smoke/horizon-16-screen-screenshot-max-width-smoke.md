# Horizon 16 — screen_screenshot max_width smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1
Address: emulator-5554
Baseline ref: `refs/baselines/horizon-16` = `4b3b94dfbf656300ca7de0c97593f2866a69531c`

Build: `npm run build`, then the server is spawned as `node dist/interface/main.js` and every call is made over MCP stdio with an ad hoc client (MCP SDK `StdioClientTransport`) kept outside the repository, in the session scratch folder. Nothing but this file is added to the repo.

## Readings before the run

- `adb shell wm size`: `Physical size: 1080x2400` (`wm density`: 420)
- Screenshots folder `/tmp/emulator-mcp/screenshots`: 2 files before the run (`emulator-5554-20261004-063835.png`, `emulator-5554-20261004-063836.png`, each 1,393,358 bytes, from the horizon 15 smoke).

## Predictions (written before the build and before any call)

Predictions section recorded at: 2026-10-04T08:02:25Z
sha256 of the predictions section (from the `## Predictions` heading line to the line before `## Stop rule`), taken before the build: 80dc11dde7d46d901dde492186364b66be66348d279a21d8bcd0f971353eb779 (hash excludes these two lines; reproduce: `awk '/^## Predictions/{p=1} /^## Stop rule/{p=0} p' horizon-16-screen-screenshot-max-width-smoke.md | grep -v -e '^Predictions section recorded at' -e '^sha256 of the predictions section' | shasum -a 256`)

Numbers are taken from `docs/smoke/horizon-16-shrink-probe.md`: sharp 0.35.5, Lanczos3, 540 wide = 597,881 PNG bytes (base64 797,176), 52.8 ms median in-process; 360 wide = 279,032 bytes. Horizon 15 measured 720 and 792 ms for a whole full-size call, 1,393,358 bytes, base64 1,857,812. The 400 row has no probe measurement; its bytes are an interpolation between the probe's 360 and 540 rows and carry more doubt. A byte count outside plus or minus 10 percent of a prediction below counts as a miss, and for time a miss is more than 2 s or a value under half the lower bound.

Success cases (screen unchanged since the horizon 15 run, so the saved file is expected to be about 1,393,358 bytes; a changed wallpaper or clock would move it by a few KB, which I will state, not hide):

| Case | `max_width` | Predicted `shownSize` | Predicted `screenSize` | Predicted returned image header | Predicted returned image bytes | Predicted base64 length | Saved file | Predicted elapsed ms |
|---|---|---|---|---|---|---|---|---|
| 1 | omitted | 1080x2400 | 1080x2400 | 1080x2400 | equal to the saved file (about 1,393,358) | about 1,857,812 | 1080x2400, about 1,393,358 bytes | 700 to 1,000 |
| 2a | 540 | 540x1200 | 1080x2400 | 540x1200 | about 597,881 | about 797,176 | 1080x2400, about 1,393,358 bytes, unchanged | 750 to 1,100 |
| 2b | 400 | 400x889 (2400 x 400 / 1080 = 888.9, rounded to 889) | 1080x2400 | 400x889 | about 380,000 (interpolated) | about 507,000 | 1080x2400, about 1,393,358 bytes, unchanged | 750 to 1,100 |
| 3a | 1080 | 1080x2400 | 1080x2400 | 1080x2400 | equal to the saved file | about 1,857,812 | 1080x2400, about 1,393,358 bytes | 700 to 1,000 |
| 3b | 2000 | 1080x2400 (never enlarged) | 1080x2400 | 1080x2400 | equal to the saved file | about 1,857,812 | 1080x2400, about 1,393,358 bytes | 700 to 1,000 |

The omitted-case prediction, in the required words: with `max_width` omitted the returned image bytes are byte-for-byte the saved full-size file (no re-encode), `path` and `sizeBytes` are as in horizon 15, and the result additionally carries `shownSize` and `screenSize`, both 1080x2400.

Further predictions:
- Cases 1, 3a and 3b: sha256 of the returned image bytes equals sha256 of the saved file. Cases 2a and 2b: the two hashes differ and the saved file header still reads 1080x2400.
- In every success case `sizeBytes` equals the saved file's byte count on disk, not the returned image's.
- Every success returns two content blocks in order `text`, `image`; the text JSON has only `ok` and `screenshot { path, sizeBytes, shownSize, screenSize }`.
- Invalid numbers 0, -5, 1.5: each returns a single `text` block, `isError: true`, JSON `{ ok: false, error: { code: 'INVALID_ARGUMENT', message, hint } }`, no image block, and the screenshots folder keeps its file count (2 before, plus the 5 saved by the success cases; the count must not move across the invalid calls).
- Non-number `'400'`: the MCP SDK refuses before the Tool runs, a single `text` block whose text contains `Input validation error`, `isError: true`, not an `{ ok: false, error }` Tool Result, no image block, no new file.
- Every call is far under the 60 s client limit.
- `wm size` after the run equals `wm size` before; `screenSize` matches the `Physical size` line (no override is set).
- `git diff refs/baselines/horizon-16 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/interface/mcp/tool-result-mapper.ts src/application/tool-result.ts src/infrastructure/android src/infrastructure/artifact` prints nothing, and `npm run check` is green.

## Stop rule

- If any success case differs from its prediction in a way that is not a byte or time miss (for example 400 gives 888, a saved file is narrower than 1080, hashes differ where equality is predicted, an image block appears in a refusal, or a file appears for an invalid value), record the difference as a difference, stop, and wait for the user. No file under `src/`, `package.json` or `package-lock.json` is edited in this phase and no test-only switch is added.
- Byte and time misses are recorded in words and do not stop the run.

## Order of events

- 2026-10-04T08:02:25Z: predictions section recorded and hashed (above).
- 2026-10-04T08:02:38Z: `npm run build` started (exit 0).
- 2026-10-04T08:02:40Z: smoke script started; first Tool call a moment later (file `emulator-5554-20261004-080241.png` is stamped 08:02:41). The predictions are therefore 15 seconds older than the first call, and the hash can be re-taken from this file with the command above.

## Results

Calls: built server `node dist/interface/main.js` over MCP stdio, `tools/call` for `screen_screenshot`, ad hoc client in the session scratch folder (not in the repo). Elapsed ms is per call, timed around that one `tools/call` with the server already started. Image sizes below are decoded from the returned image block's own PNG header (bytes 16 to 23 of the base64-decoded block), separately from the JSON's `shownSize`.

Server `tools/list`: `screen_screenshot` input schema is `{"properties":{"device":{"type":"string"},"max_width":{"type":"number"}},"required":["device"]}`.
### Case 1 (omitted) — screen_screenshot {"device":"emulator-5554"}
```
blocks: 2, types: ["text","image"], isError: undefined, mimeType: image/png
text block (exact): {"ok":true,"screenshot":{"path":"/tmp/emulator-mcp/screenshots/emulator-5554-20261004-080241.png","sizeBytes":1392821,"shownSize":{"width":1080,"height":2400},"screenSize":{"width":1080,"height":2400}}}
JSON keys: ["ok","screenshot"], screenshot keys: ["path","sizeBytes","shownSize","screenSize"]
reported shownSize: {"width":1080,"height":2400}  screenSize: {"width":1080,"height":2400}
decoded from returned image block PNG header: 1080x2400 (signature 89504e470d0a1a0a)
returned image bytes: 1392821  base64 length: 1857096
saved file: /tmp/emulator-mcp/screenshots/emulator-5554-20261004-080241.png
saved file header: 1080x2400  size on disk: 1392821  JSON sizeBytes: 1392821  sizeBytes==disk: true
sha256 returned: b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
sha256 saved:    b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
hashes equal: true
folder file count before/after call: 2/3
elapsed ms (this call only, server already started): 749
```

### Case 2a (540) — screen_screenshot {"device":"emulator-5554","max_width":540}
```
blocks: 2, types: ["text","image"], isError: undefined, mimeType: image/png
text block (exact): {"ok":true,"screenshot":{"path":"/tmp/emulator-mcp/screenshots/emulator-5554-20261004-080242.png","sizeBytes":1392821,"shownSize":{"width":540,"height":1200},"screenSize":{"width":1080,"height":2400}}}
JSON keys: ["ok","screenshot"], screenshot keys: ["path","sizeBytes","shownSize","screenSize"]
reported shownSize: {"width":540,"height":1200}  screenSize: {"width":1080,"height":2400}
decoded from returned image block PNG header: 540x1200 (signature 89504e470d0a1a0a)
returned image bytes: 597976  base64 length: 797304
saved file: /tmp/emulator-mcp/screenshots/emulator-5554-20261004-080242.png
saved file header: 1080x2400  size on disk: 1392821  JSON sizeBytes: 1392821  sizeBytes==disk: true
sha256 returned: 9ec969a2f0022d8f49454d865b875ca0e804342c32d5a828457d9d67e6dd89a6
sha256 saved:    b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
hashes equal: false
folder file count before/after call: 3/4
elapsed ms (this call only, server already started): 901
```

### Case 2b (400) — screen_screenshot {"device":"emulator-5554","max_width":400}
```
blocks: 2, types: ["text","image"], isError: undefined, mimeType: image/png
text block (exact): {"ok":true,"screenshot":{"path":"/tmp/emulator-mcp/screenshots/emulator-5554-20261004-080243.png","sizeBytes":1392821,"shownSize":{"width":400,"height":889},"screenSize":{"width":1080,"height":2400}}}
JSON keys: ["ok","screenshot"], screenshot keys: ["path","sizeBytes","shownSize","screenSize"]
reported shownSize: {"width":400,"height":889}  screenSize: {"width":1080,"height":2400}
decoded from returned image block PNG header: 400x889 (signature 89504e470d0a1a0a)
returned image bytes: 346833  base64 length: 462444
saved file: /tmp/emulator-mcp/screenshots/emulator-5554-20261004-080243.png
saved file header: 1080x2400  size on disk: 1392821  JSON sizeBytes: 1392821  sizeBytes==disk: true
sha256 returned: b8a1caabe9d7f31c9baee8a161499d8d6f2c47bfc5d16861b79fa19599535e09
sha256 saved:    b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
hashes equal: false
folder file count before/after call: 4/5
elapsed ms (this call only, server already started): 754
```

### Case 3a (1080) — screen_screenshot {"device":"emulator-5554","max_width":1080}
```
blocks: 2, types: ["text","image"], isError: undefined, mimeType: image/png
text block (exact): {"ok":true,"screenshot":{"path":"/tmp/emulator-mcp/screenshots/emulator-5554-20261004-080243-2.png","sizeBytes":1392821,"shownSize":{"width":1080,"height":2400},"screenSize":{"width":1080,"height":2400}}}
JSON keys: ["ok","screenshot"], screenshot keys: ["path","sizeBytes","shownSize","screenSize"]
reported shownSize: {"width":1080,"height":2400}  screenSize: {"width":1080,"height":2400}
decoded from returned image block PNG header: 1080x2400 (signature 89504e470d0a1a0a)
returned image bytes: 1392821  base64 length: 1857096
saved file: /tmp/emulator-mcp/screenshots/emulator-5554-20261004-080243-2.png
saved file header: 1080x2400  size on disk: 1392821  JSON sizeBytes: 1392821  sizeBytes==disk: true
sha256 returned: b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
sha256 saved:    b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
hashes equal: true
folder file count before/after call: 5/6
elapsed ms (this call only, server already started): 714
```

### Case 3b (2000) — screen_screenshot {"device":"emulator-5554","max_width":2000}
```
blocks: 2, types: ["text","image"], isError: undefined, mimeType: image/png
text block (exact): {"ok":true,"screenshot":{"path":"/tmp/emulator-mcp/screenshots/emulator-5554-20261004-080244.png","sizeBytes":1392821,"shownSize":{"width":1080,"height":2400},"screenSize":{"width":1080,"height":2400}}}
JSON keys: ["ok","screenshot"], screenshot keys: ["path","sizeBytes","shownSize","screenSize"]
reported shownSize: {"width":1080,"height":2400}  screenSize: {"width":1080,"height":2400}
decoded from returned image block PNG header: 1080x2400 (signature 89504e470d0a1a0a)
returned image bytes: 1392821  base64 length: 1857096
saved file: /tmp/emulator-mcp/screenshots/emulator-5554-20261004-080244.png
saved file header: 1080x2400  size on disk: 1392821  JSON sizeBytes: 1392821  sizeBytes==disk: true
sha256 returned: b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
sha256 saved:    b4e2e2f316edc67bc812d816c6608e2219fc3ff8038b9f7e06890e51cd3ff4dc
hashes equal: true
folder file count before/after call: 6/7
elapsed ms (this call only, server already started): 736
```

### Invalid max_width 0 — sent {"device":"emulator-5554","max_width":0}
```
blocks: 1, types: ["text"], isError: true, image block present: false
text (verbatim): {"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid max_width: 0","hint":"Pass max_width as a whole number of pixels, 1 or more, that the Inline Image is at most wide; the aspect ratio is kept and the image is never enlarged, or leave max_width out to get the full-size image."}}
folder file count before/after: 7/7
elapsed ms: 1
```

### Invalid max_width -5 — sent {"device":"emulator-5554","max_width":-5}
```
blocks: 1, types: ["text"], isError: true, image block present: false
text (verbatim): {"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid max_width: -5","hint":"Pass max_width as a whole number of pixels, 1 or more, that the Inline Image is at most wide; the aspect ratio is kept and the image is never enlarged, or leave max_width out to get the full-size image."}}
folder file count before/after: 7/7
elapsed ms: 1
```

### Invalid max_width 1.5 — sent {"device":"emulator-5554","max_width":1.5}
```
blocks: 1, types: ["text"], isError: true, image block present: false
text (verbatim): {"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid max_width: 1.5","hint":"Pass max_width as a whole number of pixels, 1 or more, that the Inline Image is at most wide; the aspect ratio is kept and the image is never enlarged, or leave max_width out to get the full-size image."}}
folder file count before/after: 7/7
elapsed ms: 0
```

### Invalid max_width '400' (string) — sent {"device":"emulator-5554","max_width":"400"}
```
blocks: 1, types: ["text"], isError: true, image block present: false
text (verbatim): MCP error -32602: Input validation error: Invalid arguments for tool screen_screenshot: Invalid input: expected number, received string at max_width
folder file count before/after: 7/7
elapsed ms: 1
```

Invalid-value calls: the first three are domain refusals (Tool Results); the last is the MCP SDK's own plain-text refusal. None has an image block. The folder held 7 files before and after all four.

## Marks against the predictions

| Case | Predicted | Observed | Mark |
|---|---|---|---|
| 1 omitted | 1080x2400 shown and screen, header 1080x2400, bytes equal to saved file, base64 about 1,857,812, 700 to 1,000 ms | shown 1080x2400, screen 1080x2400, header 1080x2400, 1,392,821 bytes = saved file (hashes equal), base64 1,857,096, 749 ms | matched. Saved file is 537 bytes smaller than the horizon 15 file (1,393,358): the screen content differs slightly (clock); within the stated tolerance |
| 2a 540 | 540x1200, about 597,881 bytes, base64 about 797,176, saved file unchanged 1080x2400, 750 to 1,100 ms | 540x1200, 597,976 bytes, base64 797,304, saved header 1080x2400 and 1,392,821 bytes, hashes differ, 901 ms | matched (probe bytes reproduced to 95 bytes) |
| 2b 400 | 400x889, about 380,000 bytes, base64 about 507,000, saved unchanged, 750 to 1,100 ms | 400x889 (rounded, not 888), 346,833 bytes, base64 462,444, saved header 1080x2400, hashes differ, 754 ms | matched on sizes; bytes 8.7 percent below the interpolated prediction (inside the 10 percent tolerance, but the interpolation overshot: the 400 row had no probe measurement) |
| 3a 1080 | 1080x2400, bytes equal to saved file, 700 to 1,000 ms | 1080x2400, 1,392,821 bytes, hashes equal, 714 ms | matched |
| 3b 2000 | 1080x2400 (never enlarged), bytes equal to saved file | 1080x2400, 1,392,821 bytes, hashes equal, 736 ms | matched |
| `sizeBytes` equals saved file on disk in every success | yes | true in all five | matched |
| 0, -5, 1.5 | single text block, `isError: true`, INVALID_ARGUMENT with hint, no image, folder count unchanged | exactly that; folder 7 before and 7 after each | matched |
| '400' | SDK plain-text `Input validation error`, not an `{ ok: false, error }` result, no image, no file | `MCP error -32602: Input validation error: Invalid arguments for tool screen_screenshot: Invalid input: expected number, received string at max_width`, one text block, `isError: true`, folder unchanged | matched |
| `wm size` before and after | equal | `Physical size: 1080x2400` both times; no override line | matched |

No case differed from its prediction in the way the stop rule names, so the run did not stop for the user.

Observations that are not misses:
- Case 3a's saved file is `emulator-5554-20261004-080243-2.png`: it was taken in the same second as case 2b's, and the store added a suffix instead of overwriting (the file name was not part of the predictions).
- All five successful calls took 714 to 901 ms, about 1.5 percent of the 60 second client limit. The two narrowed calls (901 and 754 ms) were not consistently slower than the unshrunk ones (714 to 749 ms), consistent with the probe's 52.8 ms (540) in-process time plus noise.
- All five saved files are 1,392,821 bytes because the screen was static.

## Emulator and folder state

- `wm size` before: `Physical size: 1080x2400`; after: `Physical size: 1080x2400`. `screenSize` 1080x2400 matches that line; there is no `Override size` line, so there is no rival value to match.
- Screenshots folder `/tmp/emulator-mcp/screenshots`: 2 files before, 7 after (the 5 saved by the success cases; the invalid calls added none). The folder was not left as found: it holds the 5 new files. They were not deleted, to keep the paths in this record traceable.

## Known limits

- **Shrink failure keeps the full-size file:** the behaviour "the file is saved before Shrink, so a Shrink failure leaves the full-size file on disk" cannot be provoked on a healthy emulator with real sharp, and no test-only switch was added to force it. It is covered only by the Take Screenshot unit test and is **not** counted among the observed cases above.
- **Client display:** how the MCP client itself (Claude Code or another) displays or rescales the image was not observed; this run's client is an ad hoc script that decodes the blocks. Whether Shown Size is the size the model sees stays open (see `blockers.md`).
- The 400 case has no probe measurement behind its byte prediction; its miss is in the interpolation, not in the code.
- Static home screen only; a dense screen would compress differently and move the byte counts.

## Repository state after the run

Guard check against the baseline, run after the calls and again after `git add -N .` (both printed nothing; the index was then put back as it was):

```
$ git diff refs/baselines/horizon-16 -- src/interface/mcp/tool-definition.ts src/interface/mcp/server.ts src/interface/mcp/tool-result-mapper.ts src/application/tool-result.ts src/infrastructure/android src/infrastructure/artifact
(empty, 0 bytes)
```

No src or dependency change in this phase: a sha256 over every file under `src/` plus `package.json` and `package-lock.json` was `1fa004f308ef744d28b222f0d8ac77c8cbee4b8a1d9da8c15a8a9aa056378874` before the predictions were written and the same after the run.

```
$ grep -rnE "FORCE_SHRINK|TEST_ONLY|process\.env" src/application src/infrastructure/image
(no matches, exit 1)
```

`git status --porcelain` before and after this phase differs by one line only: this record file as a new file. No smoke script, captured PNG or `dist` output is in the repo (`dist` is ignored).

`npm run check` after the smoke: exit 0 (typecheck, eslint, vitest).
