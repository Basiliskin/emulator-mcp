# Planning brief for the next horizon (horizon 4)

Written by horizon 3's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

With the Android device lifecycle complete, the largest untouched part of the vision that needs no new infrastructure capability is Android app management, so a reasonable hint is a capture-first horizon for a subset of app tools (for example an app identifier value object plus install, info, launch and terminate, with uninstall and clear_data if they fit), proven by a manual smoke run on the real emulator. The user explicitly excluded this slice from horizon 3, so confirm the choice with the user before planning; the alternative is the open_url / set_permission / ui_type group, which first needs further real-emulator probes of the `am start -d`, `pm grant` and `input text` command shapes because the horizon-3 probe covers only device-shell parsing. Either way the horizon must settle the still-open 'is booted safe enough' blocker and decide whether DEVICE_NOT_BOOTED and APP_NOT_INSTALLED are introduced, since the first non-lifecycle tool cannot avoid them. Keep screenshots (binary stdout, artifacts directory), the UI tree and input tools, logs, `--check`, the config loader and all of iOS out unless the user asks, and keep the fixture-first, one-vertical-slice-per-tool pattern within the roughly seven-phase ceiling used so far.

## Unknowns

- What do `adb install`, `adb uninstall`, `pm list packages`, `dumpsys package`, `am start` / `monkey`, `am force-stop` and `pm clear` actually print (stdout, stderr, exit code) on Medium_Phone_API_36.1 for success, not-installed app, bad .apk and offline device? No app-command fixtures exist, and several of these are known to report failure in text while exiting 0.
- Which app can be used for captures and smoke runs: is there a small .apk that can be installed (and committed or referenced), or must the app tools be proven only against a preinstalled system package?
- Is adb state `device` ('booted') safe enough for app tools, or do install/launch fail until `sys.boot_completed=1`? This horizon-2 blocker is still open and horizon 3 does not touch it.
- How do `input text` (with its own `%s` handling), `am start -a android.intent.action.VIEW -d <url>` and `pm grant|revoke` treat an argument after the device shell has parsed it? The horizon-3 probe covers only `adb shell printf %s <argument>` on API 36.1 and leaves that horizon-1 blocker open.
- Can the Command Runner return binary stdout unmodified (needed for `adb exec-out screencap -p`), or does it decode to text? Nobody has checked; it only matters if screenshots enter the next horizon.
- Where does an agent-supplied host file path (.apk in, screenshot out) get validated, and what is the 'configured artifacts directory' when every path and timeout is still a hard-coded literal in main.ts?

## Research to do first

- Read the horizon-3 lines of discoveries.md, decisions.md and blockers.md first: whether the conditional registry.stop fallback was built, the chosen shutdown timeout, whether `emu avd name` works mid-boot, and any new blocker raised about offline emulators.
- Read src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json and its discoveries line to see which characters survive, are mangled or execute, and whether the `echo` fallback was used (backslash results then unreliable).
- Read the app_*, open_url, set_permission, ui_type sections, section 22 (Android Text Input Strategy), section 25 (error codes) and the v0.1 Android tool list plus milestones in docs/emulator_mcp.md for the input/output shapes and command lines the spec gives, and where it is silent.
- Check how the Command Runner decodes stdout, what its CommandOutput type holds, and whether non-zero exits are returned or thrown, to judge what app tools and a later screenshot tool can rely on.
- Count how many test files now re-declare the FakeChild / fake timer / fake clock harness and how many callers repeat 'adb devices -l + parse'; the deferred extractions were held back until another copy appears.
- Confirm on the machine that an installable test .apk is available (or pick a preinstalled package) before planning a capture phase that depends on it.

## Decisions the next horizon cannot avoid

- Which slice comes next: app management (excluded from horizon 3 by the user, not rejected), the text/URL/permission tools the quoting probe prepares for, or screenshots. The user's scope choice should be asked, not assumed.
- Port shape for app capabilities: one app port or several small ones, given the vision's rule of segregated driver ports and that iOS lacks app_clear_data.
- When and how new error codes enter: APP_NOT_INSTALLED, and whether DEVICE_NOT_BOOTED is now emitted by app tools on a shut-down or mid-boot device (it was deliberately not added for shutdown).
- Whether non-boot tools require Boot Completion (`sys.boot_completed=1`) or accept adb state `device`; this settles the open horizon-2 blocker and may change what the catalog reports.
- Strategy for agent-supplied values reaching `adb shell`: strict whitelist value objects (package id, permission name) versus escaping, and whether further command-shape probes must run before any such value object is designed.
- Whether cross-cutting items deferred so far are pulled in now or deferred again: config loader / artifacts directory, per-device action queue (boot/shutdown/install races), a lint rule enforcing the Command Runner rule in infrastructure, and the shared test-support module.

## Artifacts to inspect

- src/infrastructure/android/__fixtures__/adb-shell-quoting-probe.json (created by horizon 3) and the adb-emu-kill.* fixture set beside it, as the evidence base and the naming convention for new captures.
- src/infrastructure/android/android-device-catalog.ts (runAdb, the newly exported commandFailed, the 'booted' vs 'offline' rule and the name-falls-back-to-serial edge case) and src/infrastructure/android/adb-devices-parser.ts.
- src/infrastructure/android/android-emulator-stopper.ts and src/application/shutdown-device.ts with src/domain/device/device-stopper.ts (created by horizon 3): the latest adapter, use-case and port pattern, including the name-not-readable refusal rule.
- src/infrastructure/command/ (the Node command runner and fake-command-runner.ts): output type, text decoding, timeout handling, respondWithSequence.
- src/interface/main.ts and src/interface/mcp/server.ts with server.test.ts: hard-coded paths and timeouts, ServerDeps growth per tool, the describe.each test pattern, no annotations convention.
- src/domain/shared/errors.ts, src/domain/device/ (DeviceId and the flat one-port-per-file layout) and eslint.config.js (import-boundary guards; no child_process restriction in infrastructure).
