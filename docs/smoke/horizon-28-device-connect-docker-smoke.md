# Horizon 28 — device_connect Docker smoke run

Container:
Host:
Baseline:
Date:
Server build:

Every Docker command in this file is **Untested**: it was written from review only, with no Linux x86 host and no Docker Baseline. Setup is in [docker/README.md](../../docker/README.md) and [docs/dataset-emulator-setup.md](../dataset-emulator-setup.md); neither is repeated here. Addresses are illustrative (`192.168.1.10:5555`).

## Method

Start one container (Untested: `docker compose -f docker/compose.yaml up -d device-a`). Wait for boot complete before connecting: a booting container that adb lists as offline gives `DEVICE_UNREACHABLE`. Run the Tools below over MCP stdio against that address, copy each raw result into Results, then compare with Predictions. Rows marked Unproven depend on a real host and have no code-backed answer.

## Predictions (written before the recorded run)

| # | Source of the expectation | Predicted result |
|---|---|---|
| 1 | docker/README.md, Start (Untested) | Container up and the adb port answers on `192.168.1.10:5555`. Unproven: needs a real host and Baseline |
| 2 | `device_connect` description, `src/application/connect-device.ts` | `device_connect` `192.168.1.10:5555` returns a Device with `name` equal to `192.168.1.10:5555`, `remote` true, state `booted`; not an AVD name. Unproven: real `adb connect` output |
| 3 | `src/application/device-dto.ts` | A later `device_list` shows the AVD name read from `ro.boot.qemu.avd_name` when readable, otherwise the address. Unproven: `ro.boot.qemu.avd_name` on this image |
| 4 | `screen_screenshot` description | `screen_screenshot` on the Remote Device returns an image of the container screen |
| 5 | `app_install` description | `app_install` of a small APK on the Remote Device succeeds |
| 6 | `src/application/boot-device.ts`, `src/domain/shared/errors.ts` | `device_boot` gives `DEVICE_NOT_MANAGED`, message `192.168.1.10:5555 is a Remote Device and is not managed by this server; its lifecycle belongs to its container`, hint `Start or restart the container instead, see docker/README.md.` |
| 7 | `src/application/shutdown-device.ts`, `src/domain/shared/errors.ts` | `device_shutdown` gives `DEVICE_NOT_MANAGED` with the same message and hint `Stop the container instead, see docker/README.md.` |
| 8 | docker/README.md, Reset to Baseline (Untested) | Stop the container, delete its Overlay, start again: the Device is back at the Baseline state. Unproven: overlay versus Google sign-in |
| 9 | `src/interface/mcp/connect-tools.ts` | After a server restart the connection is gone (held in memory), so `device_connect` must be called again. Unproven: connected-set persistence on a real host |
| 10 | `src/infrastructure/android/adb.ts` | A Remote Device that adb stops listing (container stopped) is not Running. Unproven: drop-off output of `adb devices -l` |
| 11 | `src/infrastructure/android/adb.ts` | Known gap, not fixed here: an offline Remote Device gets the hint `call device_boot and wait for it to return`, which is misleading because `device_boot` is refused for it |

## Results

| # | Call | Raw result |
|---|---|---|

## Verdicts

## Corrections

## Open questions
