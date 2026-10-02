# Planning brief for the next horizon (horizon 5)

Written by horizon 4's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 5 should deliver the two deferred slices whose captures already exist — App Launch and App Terminate — each as a full vertical slice (port, use case, adapter and parser written from the monkey-launch.* and am-force-stop.* fixtures, tool registration, real-emulator smoke), and should begin by extracting the shared not-running-device check that horizon 4 deliberately kept inline, since Launch is the second consumer; APP_NOT_INSTALLED enters ErrorCode with whichever of the two tools emits it first. Whether anything install-related fits is a judgement for the planner: the test app package and the `adb install -r` captures (including timing and the still-open mid-boot readiness question for install) are prerequisites for the App Package File value object and the App Install slice, so at most the test app build plus install captures could ride along as evidence-gathering work, with the install slice itself and its chained install → info → launch → terminate smoke likely left for horizon 6. app_uninstall, app_clear_data, activity-specific launch, rich app info, a per-device action queue, the Command Runner lint rule and the test-support extractions should stay out until a tool slice makes one unavoidable.

## Agreed before planning (2026-10-02 architecture review)

Settled with the user outside a planning run; the horizon 5 planner should lift these into decisions.md rather than reopen them. The term **Adb** is defined in GLOSSARY.md.

- Horizon 5 opens with its own phase that introduces Adb, before the not-running-check extraction; Launch and Terminate are its first new consumers. The phase changes only src/infrastructure (plus main.ts wiring) and is behaviour-preserving except for the two changes listed below.
- Adb covers adb only, not the `emulator` binary, and stays Android-only infrastructure; iOS will vary at the existing domain ports with a sibling module for simctl, not behind a shared abstraction.
- Adb is device-scoped: it knows adb's structure (global, per-serial shell, per-serial console commands) and owns the running-emulator listing; each adapter keeps the meaning of its own command's output next to its parser and fixtures.
- No new port and no fake Adb: adapter tests keep scripting the Fake Command Runner underneath the real Adb.
- One Adb instance is built in main.ts from the Command Runner, adb path and command timeout and handed to the four Android adapters, whose configs lose those three fields; the Catalog keeps the Command Runner for `emulator -list-avds`. Lives in src/infrastructure/android/adb.ts.
- Non-zero exits of per-device commands are returned for the caller to interpret; Adb checks the listing's exit itself and is the one place that builds the COMMAND_FAILED error for an adb command.
- The listing returns emulators only (the `emulator-` filter moves inside), each as serial plus adb's own state word; mapping to Device State stays in the Catalog. Its parser becomes private to Adb; the AVD-name parsers stay with the Catalog.
- Adb raises DEVICE_NOT_BOOTED on shell commands only, always, with no opt-out, for two signatures: `adb: device '<serial>' not found` (message "is not running") and exit 20 with `cmd: Can't find service: <name>` (message "has not finished booting"); both carry the hint "call device_boot and wait for it to return". Console commands (`emu kill`, `emu avd name`) return raw output. monkey's mid-boot exit 137 stays in the launch adapter.
- The Booter's boot-completion check treats DEVICE_NOT_BOOTED as "not yet", as it already treats COMMAND_TIMEOUT. "A timeout means not yet" stays in its two callers (Catalog AVD-name read, Booter check).
- Adb does no escaping; serials are accepted only as Device ids (enforced by type); command words are adapter literals and anything from agent input must already be a validated value object.
- Behaviour change 1: the Booter's console-port search no longer treats a failed `adb devices -l` as "no emulators running" (android-emulator-booter.ts:80 skips the exit check today); it fails with COMMAND_FAILED. One new test.
- Behaviour change 2: a Device that disappears between lookup and `pm path` makes app_info return DEVICE_NOT_BOOTED instead of COMMAND_FAILED.
- Tests are replaced, not layered: Adb gets its own test file (ADB_NOT_FOUND, listing exit check and emulator filter, raw return of non-zero exits, both readiness signatures from the captured fixtures); adapter tests asserting those same policies are deleted, including the Inspector's mid-boot test. Kept: one Booter test that a not-ready Device reads as "not yet".
- The Inspector's `isMidBoot` and `PACKAGE_SERVICE_MISSING` are deleted; the pm path parser keeps its three outcomes so other unexpected output still becomes COMMAND_FAILED.

### Device identity and Device lookup (second phase, after Adb)

Terms Name, Address, Running, Booted and Device lookup are defined in GLOSSARY.md. This settles the brief's open decision "where the shared not-running-device check lives".

- Horizon 5's second phase does the whole deepening, not only the shared check: identity model, explicit unknown-Name state, Device lookup, and Boot / Shutdown / App Info moved onto it. It touches domain and application (plus the Catalog and the port signatures); tool output is unchanged and server.test.ts stays untouched as the proof.
- A Device carries a stable Name and, separately, an Address present only while it is Running. The `id` tools return (serial when Running, AVD name when shut down, per the horizon 1 decision) is derived from those two where the output is built, no longer stored.
- A Running Device whose Name could not be read is an explicit state of the Device (Name absent), not the `name === id` sentinel. Tool output still shows the Address in `name`.
- "Running" (listed, has an Address: booted or offline) and "Booted" (ready for app commands) are separate terms. Shutdown acts on any Running Device; app tools require Booted.
- The rule "can this Device take app commands?" belongs to the Device in the domain. Device lookup in the application layer offers two questions: find a Device, and find a Booted Device, the second raising DEVICE_NOT_BOOTED. App Info, Launch and Terminate start with that one call and hold no state logic.
- Device lookup takes the raw text the agent sent and parses it; an invalid identifier still gives INVALID_ARGUMENT with the same hint.
- One validated identifier type (DeviceId) serves both Name and Address. "Serial" remains the word inside Android infrastructure and Adb only.
- The Stopper and App Inspector ports take the Device; the Booted lookup guarantees by type that an Address is present. The Booter keeps its two-call shape with only the renames (reshaping it is a separate, later candidate).
- The Device knows its own transitions (booted at an Address; shut down = no Address); Boot Device and Shutdown Device stop hand-building results, and the `id` rewrite after shutdown disappears. The Catalog is not re-queried after an action.
- Unknown-Name behaviour is kept exactly: lookup finds it only by Address; device_boot waits for it; device_shutdown refuses with COMMAND_FAILED and the retry hint (horizon 3 decision); device_list shows the Address as `name`. Shutdown Device asks the Device whether its Name is known instead of comparing fields.
- Tests are replaced, not layered: Device gets domain tests for identity rules and transitions; Device lookup gets its own tests (invalid identifier, not found, not Booted); use-case tests drop those cases and keep what each use case decides plus one case each proving a lookup failure returns the Tool Result envelope.

### Deferred past horizon 5

- Two refactorings are agreed but not for horizon 5 — Boot port and Ownership, and One place to define a Tool; they live in docs/architecture-backlog.md. Every later planning run should read that file and keep this pointer in the brief it writes until the entry is delivered.

## Unknowns

- Do the committed monkey-launch.* and am-force-stop.* captures let an adapter tell a not-installed app from other failures (and from an installed-but-not-running app), or must Launch and Terminate rely on a prior `pm path` installed check to emit APP_NOT_INSTALLED?
- Did horizon 4 actually hit the mid-boot window (adb state `device`, sys.boot_completed empty), or was the 'mid-boot unproven' fallback recorded, and which Device Readiness rule did decisions.md end up stating?
- Does `adb install -r` succeed, fail or hang in that mid-boot window, given horizon 4 left the readiness question explicitly open for install?
- What does `adb install -r` really print and exit with on API 36.1 for success, reinstall, a bad .apk, a missing file and a device that is not running, and which of those report failure in text while exiting 0?
- How long does a real install take on Medium_Phone_API_36.1 relative to the 30 s command timeout and the MCP SDK's 60 s client request timeout?
- Can a minimal one-activity launchable .apk be built on this machine with aapt2/d8/apksigner and an explicit JAVA_HOME (java/javac on PATH are stubs), and is the result small enough to commit as a binary fixture?

## Research to do first

- Read the horizon-4 lines appended to docs/roadmaps/emulator-mcp/decisions.md, blockers.md and discoveries.md to learn the recorded Device Readiness rule, whether the fallback was used, and the stated verdict on monkey / am force-stop distinguishability.
- Read every monkey-launch.* and am-force-stop.* fixture in src/infrastructure/android/__fixtures__/ (stdout, stderr, exit code, CRLF) before designing either parser, since both parsers must be written from those files and not from memory.
- Read src/application/get-app-info.ts as shipped to see the exact inline not-running check and DEVICE_NOT_BOOTED hint that the second app tool will need to share.
- Read src/infrastructure/android/android-app-inspector.ts and pm-path-parser.ts as shipped to see whether the installed check is reusable as a pre-check and whether any mid-boot output was mapped to DEVICE_NOT_BOOTED.
- Verify on the machine that a JDK (Android Studio JBR or Homebrew openjdk) plus build-tools 36.1.0 and platforms/android-36/android.jar can produce a signed, installable, launchable .apk before planning any install phase.
- Re-check eslint.config.js for the fs import bans in src/domain and src/application, because the .apk file-exists check would be the first production fs import in src/infrastructure.

## Decisions the next horizon cannot avoid

- Where the shared not-running-device check lives and its shape once a second app tool arrives (a helper next to find-device.ts, or something else), and whether GetAppInfo is refactored onto it in the same phase.
- How Launch and Terminate obtain the installed check for APP_NOT_INSTALLED: reuse the existing AppInspector port in their use cases, or detect it from each command's own output if the captures allow.
- Whether app_terminate on an absent app is an APP_NOT_INSTALLED error or idempotent success, and whether APP_LAUNCH_FAILED is introduced or launch failures stay COMMAND_FAILED.
- Whether the test app, the `adb install` captures and the App Install slice belong in horizon 5 alongside Launch and Terminate or are pushed to a later horizon.
- Where the .apk file-exists check lives (inside the install adapter before adb runs, or behind a small domain port called by the use case) and where a committed binary .apk fixture and its source/build script are stored.
- Whether install needs a Boot Completion pre-check mechanism at all, which may only be built if an install mid-boot capture shows a failure the adapter cannot map from its own output.

## Artifacts to inspect

- src/infrastructure/android/__fixtures__/
- src/application/get-app-info.ts
- src/infrastructure/android/android-app-inspector.ts
- src/interface/mcp/server.test.ts
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/blockers.md
