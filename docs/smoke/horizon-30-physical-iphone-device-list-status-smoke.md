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
| 5a | `device_list` and `device_status` after unplugging USB only | phone still listed `booted`; `devicectl` reports `transportType: localNetwork`, `tunnelState: connected`, so the phone stayed connected over the network and prediction 5 does not hold for a phone reachable over the network |
| 5b | same calls after powering the phone off | `device_list` shows only the emulator; `device_status` with the UDID: `{"ok":false,"error":{"code":"DEVICE_NOT_FOUND","message":"No device named or addressed 00008110-000C65C82132801E",…}}`; `devicectl` shows the phone with `tunnelState: unavailable` |

## Verdicts

- 1, 2, 3, 4 confirmed on the real phone.
- 5b confirmed: with the phone powered off it is absent and `device_status` says `DEVICE_NOT_FOUND`.
- 5a: unplugging USB does not remove a phone that is also reachable over the local network.
- So `booted` means connected over USB or the local network; the descriptions now say so.
- `booted` means connected over USB or the local network; the lock state was not read.

## Open questions

- None new.
