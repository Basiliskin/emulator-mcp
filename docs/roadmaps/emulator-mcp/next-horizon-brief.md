# Planning brief for the next horizon (horizon 3)

Written by horizon 2's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 3 should first finish the Android device lifecycle by delivering device_shutdown end to end — starting with a real-emulator capture of `adb emu kill` (success, unknown serial, offline device, time until the serial disappears) that resolves the 'emu kill behaviour / foreign emulators' blocker, then a ShutdownDevice use case behind a small separate stopper port with DEVICE_NOT_BOOTED added by that tool, the Android adapter that confirms the device is gone and leaves the registry consistent, the tool registration, and a manual smoke run of list -> boot -> status -> shutdown -> list. That is about three phases, so there is room for one or two more: the most useful additions are groundwork that unblocks the following horizon without committing to its design — the adb shell quoting probe captured as fixtures, and, only if a test .apk is available and the scope decision above favours it, the first thin app-management slice (AppId value object plus app_install or app_info). Hold off on UI/input tools, screenshots (binary stdout in the Command Runner), the config loader, the per-device action queue, `--check` and everything iOS until shutdown is proven on the real emulator and the Ownership and quoting decisions are recorded.

## Unknowns

- Does `adb -s <serial> emu kill` end the emulator process cleanly on API 36.1, what does it print, and how long until the serial disappears from `adb devices`?
- What do `adb -s <unknown-serial> emu kill` and emu kill against an offline/mid-boot emulator return (stdout, stderr, exit code)?
- After emu kill of a server-started emulator, does the tracked child emit 'exit' on its own so the registry entry clears, or must the adapter call registry.stop too?
- Is 'booted' (adb state = device) safe enough for app tools, or must they see 'offline' until sys.boot_completed=1?

## Research to do first

- Read discoveries.md and decisions.md as left by horizon 2: the recorded SIGTERM/process-handover facts, the early-exit texts, the Ownership/Cleanup policy, the Command Runner amendment and the { device } argument convention — and check the horizon-2 smoke-run result before building on it.
- Capture on the real Medium_Phone_API_36.1 emulator, as fixtures: `adb emu kill` success output (expect CRLF), unknown-serial and offline-device output, exit codes, and seconds until the serial leaves `adb devices -l`; do it once for a server-started and once for a hand-started emulator.
- Re-read the final shape of EmulatorProcessRegistry (keyed by AVD name; only start/findByName/stop/stopAll) and AndroidEmulatorBooter to see whether shutdown needs findBySerial or can resolve name via findDevice first.
- Read docs/emulator_mcp.md sections for device_shutdown, the app_* tools, section 25 (error codes) and section 29 (login smoke flow) to see what input/output shapes and codes the spec actually fixes versus leaves open.
- If any app tool is considered: check whether a test .apk exists or can be obtained, and capture `adb install`, `pm list packages`, `am start` and `pm clear` output (success and failure) before designing parsers.
- Check whether exporting the catalog's adb helper in horizon 2 left duplication that a third Android adapter (shutdown) would now justify extracting into a shared infrastructure/android module.

## Decisions the next horizon cannot avoid

- Ownership rule for device_shutdown: may it stop an emulator the server did not start when the agent names it explicitly, or only server-started ones (and which error/hint otherwise)?
- Shutdown mechanism for server-owned emulators: `adb emu kill` only, registry.stop (SIGTERM) only, or emu kill with registry.stop as fallback — and what counts as confirmed shutdown (poll until serial gone, with which timeout and resulting code).
- What device_shutdown returns for a known-but-not-running device: DEVICE_NOT_BOOTED error versus idempotent success (mirroring the idempotent device_boot decision), and how it treats a mid-boot (offline) device.
- Whether horizon 3 stops at device_shutdown or also opens the app-management slice (AppId value object, first app tool), given no .apk or app-command fixtures exist yet.
- Whether to resolve the adb shell quoting blocker now by a capture probe (it gates ui_type, open_url, set_permission) or keep it open until the first tool that sends agent text through the device shell.
- Whether 'booted' in AndroidDeviceCatalog is refined with the Boot Completion check once tools other than device_boot act on a booted device.

## Artifacts to inspect

- src/infrastructure/process/emulator-process-registry.ts
- src/infrastructure/android/android-emulator-booter.ts
- src/infrastructure/android/android-device-catalog.ts
- src/application/find-device.ts
- src/domain/device/device-booter.ts
- src/interface/mcp/server.ts
- docs/roadmaps/emulator-mcp/discoveries.md
