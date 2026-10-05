# Dataset Emulator in Docker

> **UNTESTED: written from review only.** Nothing in this folder has been built or run. No Linux x86 host with hardware virtualization and no Docker Baseline were available. Every command and flag below is untested.

> **One container per Google account.** The Baseline holds one signed-in Google account. Start only one container per account at a time: Google may flag a copied AVD identity or one account signed in on several Devices. Parallel use of one account across containers is deferred.

This folder runs the Dataset Emulator in a container so the MCP server, which stays on your Mac, can reach it as a Remote Device with `device_connect`. One container is one Device.

## Requirements

- A Linux x86_64 host with hardware virtualization (`/dev/kvm`). Docker on an Apple Silicon Mac is for a smoke test only; it is not expected to be usable.
- A Docker Baseline built from an **x86_64** system image. An arm64 Baseline (the default in the setup guide) will not run on an x86_64 host. Build and save it by following [docs/dataset-emulator-setup.md](../docs/dataset-emulator-setup.md) (#6-save-the-baseline, #7-restore); this README does not repeat those steps and invents no build procedure.

## Baseline and Overlay

- **Baseline**: the signed-in AVD, mounted read-only at `/baseline`. Put it in `docker/baseline/` (git-ignored).
- **Overlay**: a per-container copy-on-write layer over the Baseline, kept in `docker/overlay/<service>/` (git-ignored). Default mechanism: a `qemu-img` backing file. Alternative: the emulator's read-only AVD option.

Unproven: whether an Overlay keeps the Google sign-in.

## Start, restart and stop a container

The server's refusal of `device_boot` and `device_shutdown` for a Remote Device points here: "Start or restart the container instead, see docker/README.md." and "Stop the container instead, see docker/README.md."

Untested:

```bash
docker compose -f docker/compose.yaml up -d device-a        # start
docker compose -f docker/compose.yaml restart device-a     # restart
docker compose -f docker/compose.yaml stop device-a        # stop
```

Wait until the emulator has finished booting before connecting. A booting container that adb lists as offline gives `DEVICE_UNREACHABLE`.

## Connect

Untested. From the machine running the server, call the Tool `device_connect` with the host and port, for example host `192.168.1.10` and port `5555`. The second service publishes port `5556`. The connection is held in memory and is lost when the server restarts; call `device_connect` again.

## Reset to Baseline

Stop the container, then delete its Overlay; the next start recreates it from the Baseline. Untested:

```bash
docker compose -f docker/compose.yaml stop device-a
rm -rf docker/overlay/device-a
```

## adb exposure

adb has no authentication. `compose.yaml` binds each host port to `127.0.0.1`. To reach a container from another machine, bind to a private interface or use an SSH tunnel; never publish adb on every interface.

## Unproven

Chosen from public examples (budtmo/docker-android, android-emulator-container-scripts) as leads, not as a tested recipe:

- base image and emulator flags
- overlay versus Google sign-in
- whether a Docker Baseline exists
- real `adb connect` output, the `ro.boot.qemu.avd_name` property and drop-off output (open horizon-27 blockers)
