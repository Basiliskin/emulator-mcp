# Planning brief for the next horizon (horizon 5)

Written by horizon 4's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 5 should deliver the two deferred slices whose captures already exist — App Launch and App Terminate — each as a full vertical slice (port, use case, adapter and parser written from the monkey-launch.* and am-force-stop.* fixtures, tool registration, real-emulator smoke), and should begin by extracting the shared not-running-device check that horizon 4 deliberately kept inline, since Launch is the second consumer; APP_NOT_INSTALLED enters ErrorCode with whichever of the two tools emits it first. Whether anything install-related fits is a judgement for the planner: the test app package and the `adb install -r` captures (including timing and the still-open mid-boot readiness question for install) are prerequisites for the App Package File value object and the App Install slice, so at most the test app build plus install captures could ride along as evidence-gathering work, with the install slice itself and its chained install → info → launch → terminate smoke likely left for horizon 6. app_uninstall, app_clear_data, activity-specific launch, rich app info, a per-device action queue, the Command Runner lint rule and the test-support extractions should stay out until a tool slice makes one unavoidable.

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
