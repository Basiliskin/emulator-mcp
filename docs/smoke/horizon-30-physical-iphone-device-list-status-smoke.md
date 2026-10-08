# Horizon 30 — device_list and device_status for a Physical Device smoke run

Date: 2026-10-08
Phone: "Sergey Phone", attached by USB, UDID `00008110-000C65C82132801E` (already in `docs/resources/ios-setup.md`).
Server build: `npm run build` at HEAD `496692c` plus uncommitted horizon 30 changes.

## Method

Server spawned as `node dist/interface/main.js` over MCP stdio by a one-off client kept outside the repo. Each Tool was called once per row below.

## Predictions (written before the run)

| # | Source of the expectation | Predicted result |
|---|---|---|
| 1 | `device_list` description | With the phone attached, it is listed with `platform: 'ios'` and `type: 'physical'` |
| 2 | Same | Its `id` is the UDID and its `name` is `Sergey Phone` |
| 3 | `device_status` description | `device_status` with the UDID returns `state: 'booted'` |
| 4 | Description: UDID is the lookup key | `device_status` with `Sergey Phone` is refused as an invalid id |
| 5 | `device_list` after unplugging | The phone is absent and `device_status` with the UDID says `DEVICE_NOT_FOUND` |

## Results

| # | Call | Raw result |
|---|---|---|
| 1 | `device_list` | `{"id":"00008110-000C65C82132801E","platform":"ios","name":"Sergey Phone","state":"booted","type":"physical"}` listed after the emulator `Medium_Phone_API_36.1` (`shutdown`) |
| 2 | same call | `id` is the UDID, `name` is `Sergey Phone` |
| 3 | `device_status` `00008110-000C65C82132801E` | `{"ok":true,"device":{…,"name":"Sergey Phone","state":"booted","type":"physical"}}` |
| 4 | `device_status` `Sergey Phone` | `{"ok":false,"error":{"code":"INVALID_ARGUMENT","message":"Invalid device id: \"Sergey Phone\"",…}}` |
| 5 | unplugged run | not run: the phone was not unplugged during this session |

## Verdicts

- 1, 2, 3, 4 confirmed on the real phone.
- 5 not run; the absent case is covered only by `ios-physical-device-catalog.test.ts` against the fixture.
- `booted` means connected over USB; the lock state was not read.

## Open questions

- None new.
