# Blockers — emulator-mcp (open questions; resolved in place, never deleted)
- 2026-10-01 | horizon 1 | When `emulator -avd <name>` is spawned, how does the server learn which adb serial that instance received, especially if another emulator is already running?
- 2026-10-01 | horizon 1 | What is a reliable 'boot finished' signal on API 36.1 — is `getprop sys.boot_completed` = 1 enough, and what does adb return while the device is still offline or booting?
- 2026-10-01 | horizon 1 | Does `adb -s <serial> emu kill` end the emulator process cleanly, and how should device_shutdown treat an emulator the server did not start itself?
- 2026-10-01 | horizon 1 | Should the emulator child survive server exit or be killed with it, and what happens to a detached emulator if the MCP client kills the server with SIGKILL?
- 2026-10-01 | horizon 1 | What should device_boot do when the AVD is already running or mid-boot: return the existing serial, fail with DEVICE_BUSY, or wait?
- 2026-10-01 | horizon 1 | Which exact characters survive, get mangled or execute when passed through `adb shell` on this emulator (needed before any input, open_url or set_permission tool)?
