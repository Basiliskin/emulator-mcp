# Planning brief for the next horizon (horizon 2)

Written by horizon 1's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

The next horizon should cover the Android device lifecycle tools (device_boot, device_status, device_shutdown) together with the one piece of infrastructure they force into existence — tracking a long-running emulator process and cleaning it up — plus the error codes those tools emit (DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, possibly DEVICE_BUSY). That is spec milestone 2 and is the smallest slice that turns the read-only device_list pattern into a mutating one, so it will also settle the blocking-vs-polling and device-id questions that every later tool inherits. If room remains inside the 3-5 phase cap, the first Android app-management tools (app_install, app_launch, app_terminate, app_info with an AppId value object) are the natural continuation, but only once a test .apk and captured command output exist. Hold off on input tools, open_url and set_permission until the device-shell quoting rules are established empirically, on UI dump and selectors until uiautomator fixtures are captured, on screenshots until binary stdout in the Command Runner is designed, and on everything iOS, screen recording and the `--check` diagnostic until the Android lifecycle and process-management decisions above are resolved.

## Unknowns

- When `emulator -avd <name>` is spawned, how does the server learn which adb serial that instance received, especially if another emulator is already running?
- What is a reliable 'boot finished' signal on API 36.1 — is `getprop sys.boot_completed` = 1 enough, and what does adb return while the device is still offline or booting?
- Does `adb -s <serial> emu kill` end the emulator process cleanly, and how should device_shutdown treat an emulator the server did not start itself?
- Should the emulator child survive server exit or be killed with it, and what happens to a detached emulator if the MCP client kills the server with SIGKILL?
- What should device_boot do when the AVD is already running or mid-boot: return the existing serial, fail with DEVICE_BUSY, or wait?
- Which exact characters survive, get mangled or execute when passed through `adb shell` on this emulator (needed before any input, open_url or set_permission tool)?

## Research to do first

- Read the code actually produced by horizon 1 (domain errors, DeviceCatalog, CommandRunner, AndroidDeviceCatalog, server.ts) and its verification notes before designing any new port, since contracts may have shifted.
- Boot Medium_Phone_API_36.1 and capture stdout, stderr and exit codes for `emulator -avd`, `getprop sys.boot_completed` during and after boot, `emu kill`, and an unknown serial; save as fixtures.
- Run `emulator -help` and check the flags relevant to headless boot, port selection (`-port`) and snapshot behaviour, to see whether the serial can be chosen up front instead of discovered.
- Re-read the installed MCP SDK's types in node_modules for input-schema declaration with zod and for long-running tool calls (progress, cancellation, client request timeouts) against a 120 s boot.
- Gather the not-yet-collected materials only for what the horizon covers: a test .apk (ask the user or `adb pull` a system app) and app-command output for installed and non-installed packages.
- Run a device-shell quoting probe (`adb shell input text` with spaces, quotes, `;`, `&`, `|`, `$`, backticks, a leading `-`; read back via uiautomator dump) before any tool that sends agent text through `adb shell` is planned.

## Decisions the next horizon cannot avoid

- How the Command Runner contract (run-to-completion with a mandatory timeout) relates to long-running processes: extend it, or add a separate process-manager mechanism with its own interface.
- Whether device_boot blocks until boot completes (up to boot_ms) or returns at once and leaves polling to device_status, given MCP client timeouts.
- What device id device_boot and device_status accept and return (AVD name vs serial), and whether one port or separate ports cover lifecycle and status.
- Ownership and cleanup policy for emulators: kill on server exit vs leave running, and whether the server may shut down emulators it did not start.
- Whether the config loader arrives now (boot_ms and command_ms become the second and third timeout consumers) or the hard-coded defaults stay for one more horizon.
- Whether the per-device action queue is introduced with the first mutating tools (boot/shutdown) or held until input and UI-dump tools exist.

## Artifacts to inspect

- docs/emulator_mcp.md (sections 5, 6, 19, 25, 26, 27 — lifecycle and app commands, architecture sketch, error codes, config shape, milestones)
- src/infrastructure/command/command-runner.ts and node-command-runner.ts (the timeout and no-shell contract any process manager must coexist with)
- src/infrastructure/android/android-device-catalog.ts and src/infrastructure/android/__fixtures__/ (the id rule: serial when running, AVD name when shut down)
- src/domain/shared/errors.ts and src/domain/device/ (ErrorCode union to extend; DeviceId validation rules)
- src/interface/mcp/server.ts, tool-result-mapper.ts and src/interface/main.ts (the tool registration and wiring pattern new tools must copy)
- docs/roadmaps/emulator-mcp/horizons/horizon-01-android-device-list-mcp-server-roadmap.md ("Materials still to gather later" — uiautomator XML samples, a test .apk, device-shell quoting rules, simctl output samples)
