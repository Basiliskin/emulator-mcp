# Horizon 20 — open_url smoke run

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1 (the only AVD on this machine), Address: emulator-5554, API level 36, screen 1080x2400. The emulator was started by hand before this run (not through `device_boot`), so the server's exit cleanup does not stop it.
Baseline ref: `refs/baselines/horizon-20` = `726567c7357025c81d02b2eb1b8d9abf72e6d97c`
App for the read-back: `com.example.testapp.urlview` (`tools/test-apk/build.sh --with-url-view`, `build/test-app-url-view.apk`), installed with `adb install -r` before the first call. It draws `getDataString()` of the VIEW intent as one text node, in `onCreate` and in `onNewIntent`.

## Method

Build: `npm run build`, server spawned as `node dist/interface/main.js`, every call made over MCP stdio with an ad hoc client (MCP SDK `StdioClientTransport`) kept in the session scratch folder, outside the repo. Effects are read back with `ui_dump` (the text node of the variant), compared with the string the client sent.

## Predictions (written before the first call)

| Call | Arguments | Predicted result |
|---|---|---|
| `tools/list` | — | 19 Tools, `open_url` 19th (last), after `ui_tap_element`; schema requires `device` and `url` |
| a. `open_url` plain | `url: "mcpurl://smoke/path/one?a=1&b=two#frag"` | `ok: true`, `{ url }` equal to what was sent; `ui_dump` shows the variant with one text node equal to the sent URL |
| b. `open_url` on the running task | `url: "mcpurl://smoke/second?n=2&m=x%20y#f2"` | `ok: true`; the `singleTop` activity gets `onNewIntent`, so `ui_dump` reads the second URL back equal |
| c. `open_url` with shell characters | `url: "mcpurl://smoke/it's;x=$(id)`echo hi`&y=\"q\"|z"` | `ok: true`; read-back equal to the sent text, nothing executed (form single-escaped) |
| d. `open_url` no app handles the scheme | `url: "mcpnohandler://nothing/here"` | `ok: false`, `URL_NOT_HANDLED`, hint naming installing an app or another URL; a `ui_dump` after still shows the URL from c |
| e. `open_url` rejected URL | `url: "mcpurl://smoke/café"` | `ok: false`, `INVALID_ARGUMENT`, hint containing the URL rule; nothing reached the Device, `ui_dump` after equals the one before |
| f. `open_url` unknown Device | `device: "No_Such_Avd"`, valid url | `ok: false`, `DEVICE_NOT_FOUND` |
| g. `open_url` on a Device that is not running | — | not exercised live: the only AVD is the running one and shutting down the hand-started emulator is out of scope; the committed `am-start-view.device-not-running` Capture and unit tests cover it |

A mismatch on any row is recorded below as a mismatch, not corrected here.

## Results

Seven of seven exercised rows held; no mismatch. Raw Tool Result text, copied from the client log (`ok:false` answers came back with `isError: true`). An `open_url` call took 60 to 110 ms; each `ui_dump` about 2.1 s.

| Call | Raw result |
|---|---|
| `tools/list` | 19 Tools, last three `ui_dump`, `ui_tap_element`, `open_url`; `open_url` is 19th; the description carries the URL rule |
| a. `open_url` | `{"ok":true,"url":"mcpurl://smoke/path/one?a=1&b=two#frag"}` |
| a'. `ui_dump` after | 7 elements; texts `mcpurl://smoke/path/one?a=1&b=two#frag`, `Test App`. The URL text equals the sent URL byte for byte |
| b. `open_url` (activity already in front) | `{"ok":true,"url":"mcpurl://smoke/second?n=2&m=x%20y#f2"}` |
| b'. `ui_dump` after | URL text `mcpurl://smoke/second?n=2&m=x%20y#f2`, equal to the sent URL; `onNewIntent` path works |
| c. `open_url` (shell characters) | `{"ok":true,"url":"mcpurl://smoke/it's;x=$(id)`echo hi`&y=\"q\"|z"}` |
| c'. `ui_dump` after | URL text `mcpurl://smoke/it's;x=$(id)`echo hi`&y="q"|z`, equal to the sent URL; no substitution, no extra command ran |
| d. `open_url` `mcpnohandler://nothing/here` | `{"ok":false,"error":{"code":"URL_NOT_HANDLED","message":"No app on the device can open this URL","hint":"Install an app that handles the URL scheme, or use a different URL"}}` |
| d'. `ui_dump` after | URL text still the one from c |
| e. `open_url` `mcpurl://smoke/café` | `{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid url: \"mcpurl://smoke/café\"","hint":"Use 1 to 2048 characters, printable ASCII (space to ~) or newline, …"}}` |
| e'. `ui_dump` after | URL text still the one from c: nothing reached the Device |
| f. `open_url` `{device:"No_Such_Avd"}` | `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed No_Such_Avd","hint":"Call device_list to see available devices."}}` |

Verdicts: tools/list, a, b, c, d, e, f each matched its prediction. Row g (Device not running, error code `DEVICE_NOT_BOOTED` in `src/domain/shared/errors.ts`) was not run live: the machine has one AVD and it is the running, hand-started emulator, so a shut-down Device could not be produced without killing it. It is recorded as not exercised, not as expected.

## Limits and device state left behind

- The 2048-character cap and non-ASCII/control rejections are covered by unit tests and the quoted-probe fixture, not by this run beyond `é`.
- Success means the Device accepted the intent; the effect was read back with a separate `ui_dump` each time.
- Cleanup: `adb uninstall com.example.testapp.urlview`, HOME pressed. The emulator was left running, as found.
- Repo: the smoke client and its log live in the session scratch folder outside the repo; `dist` is git-ignored.
