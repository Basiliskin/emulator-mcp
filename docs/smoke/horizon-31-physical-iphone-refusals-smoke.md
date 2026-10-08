# Horizon 31 — Physical Device refusals smoke run

Date: 2026-10-08
Status: **not run**.

Reason: the phone "Sergey Phone", UDID `00008110-000C65C82132801E`, was listed by `xcrun xctrace list devices` under "Devices Offline" when this phase was implemented, so it was not reachable by USB or the local network. No result below was produced; none is claimed.

## Hand steps

Build with `npm run build`, spawn `node dist/interface/main.js` over MCP stdio, plug the iPhone in and unlock it.

| # | Call | Expected from the descriptions | Code returned | Hint returned |
|---|---|---|---|---|
| 0 | `device_list` | Lists the phone; note its UDID | not run | not run |
| 1 | `device_boot` with the UDID | `UNSUPPORTED_ON_PHYSICAL_DEVICE` | not run | not run |
| 2 | `device_shutdown` with the UDID | `UNSUPPORTED_ON_PHYSICAL_DEVICE` | not run | not run |
| 3 | `app_install` with the UDID and an absolute .apk path | `UNSUPPORTED_ON_PHYSICAL_DEVICE` | not run | not run |
| 4 | `app_clear_data` with the UDID and any appId | `UNSUPPORTED_ON_PHYSICAL_DEVICE` | not run | not run |
| 5 | `set_permission` with the UDID, an appId, a permission and an action | `UNSUPPORTED_ON_PHYSICAL_DEVICE` | not run | not run |
| 6 | `ui_press_key` with the UDID and `back` | `UNSUPPORTED_ON_PHYSICAL_DEVICE` | not run | not run |
| 7 | `ui_press_key` with the UDID and `home` | Refused too in this horizon (key support lands later); record what is returned | not run | not run |
| 8 | `device_status` with the UDID | Still works, `state: booted` | not run | not run |
| 9 | `app_launch` with the UDID | `DEVICE_NOT_FOUND` (Android catalog only) | not run | not run |

Also record whether the hint text reads sensibly to an agent.
