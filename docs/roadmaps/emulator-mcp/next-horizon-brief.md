# Planning brief for the next horizon (horizon 6)

Written by horizon 5's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Horizon 6 is the natural home of the App Install work that horizon 5 deferred: build a minimal test .apk, capture `adb install -r` output and timing (including the mid-boot case), and then, if the captures and the phase ceiling allow, deliver app_install as a full vertical slice with the App Package File value object, the file-exists check and the chained install → info → launch → terminate smoke run on the real emulator. Before planning anything, the planner must read docs/architecture-backlog.md, as every later planning run must: its entries are settled with the user and are to be scheduled, not reopened. 'One place to define a Tool' is due at the opening of horizon 6 if horizon 6 adds a Tool, so an app_install horizon starts by converting the seven existing Tools (including horizon 5's app_launch and app_terminate) to Tool definitions and writes app_install in the new shape only; 'Boot port and Ownership' is due at the opening of the horizon that next touches device lifecycle, and at the latest before the first iOS Booter adapter, and until then Boot Device keeps passing the Address in the Booter's name argument when the Name is unknown. The brief the planner writes for the following horizon must keep this pointer to docs/architecture-backlog.md until each entry has been delivered and removed from that file. Because the Tool refactoring, the unverified .apk toolchain and the install slice together may exceed one horizon, the planner should treat the .apk build and captures as the evidence gate for the install slice and be ready to split the install slice into horizon 7 rather than plan a parser without captures. app_uninstall, app_clear_data, activity-specific launch, rich app info, iOS, a per-device action queue, a unified clock, the Command Runner lint rule and shared test-support extraction stay out until a slice makes one unavoidable.

## Agreed work not yet delivered (read before planning)

- docs/architecture-backlog.md holds two refactorings settled with the user in the 2026-10-02 architecture review: **Boot port and Ownership** and **One place to define a Tool**. A planning run schedules them; it does not reopen them.
- **One place to define a Tool** is due at the opening of horizon 6 if horizon 6 adds a Tool. It converts all seven Tools, including app_launch and app_terminate, which horizon 5 wrote in the old shape on purpose.
- **Boot port and Ownership** is due at the opening of the horizon that next touches device lifecycle, and at the latest before the first iOS Booter adapter. Until then Boot Device passes the Address in the Booter's name argument when the Name is unknown.
- docs/adr/0001-booter-and-stopper-stay-separate.md records why the two lifecycle adapters are not merged.
- Keep this section in the brief written for the following horizon until each entry has been delivered and removed from docs/architecture-backlog.md.

## Unknowns

- What does `adb -s <serial> install -r <apk>` print and exit with on API 36.1 for a first install, a reinstall, a corrupt or non-.apk file, a missing host file and a Device that is not running, and which of those report failure in text while exiting 0?
- Does `adb install -r` succeed, fail or hang in the mid-boot window (adb state `device`, sys.boot_completed empty), and does its failure output match either of the two not-ready signatures Adb recognises on shell commands?
- How long does a real install take on Medium_Phone_API_36.1 compared with the single 30 s command timeout Adb is built with and the MCP SDK's 60 s client request timeout?
- Can a minimal one-activity launchable .apk be built on this machine with aapt2, d8 and apksigner under an explicit JAVA_HOME (java and javac on PATH are stubs), and is the result small enough to commit as a binary fixture?
- Does an installed app with no LAUNCHER activity produce the same monkey exit 252 output as an absent package, which horizon 5 assumed without a capture when it wrote the APP_NOT_INSTALLED hint?
- Did horizon 5 ship Adb, Device lookup, app_launch and app_terminate exactly as planned (Adb exposing listEmulators, shell, console and commandFailed; lookUpBootedDevice; ServerDeps with seven fields), or did execution or the smoke runs record deviations?
- Is monkey exit 137 ever seen on a fully Booted Device for a reason other than still booting, given that the DEVICE_NOT_BOOTED mapping rests on one capture?
- Where is an agent-supplied host file path validated, and what is the 'configured artifacts directory' when every path and timeout is still a hard-coded literal in main.ts (open horizon 3 blocker)?
- Can the Command Runner and FakeCommandRunner carry an install call whose timeout differs from the one Adb passes to every other command, or is the timeout fixed per Adb instance?

## Research to do first

- Read the horizon 5 lines in docs/roadmaps/emulator-mcp/decisions.md, discoveries.md and blockers.md to learn what was actually shipped, which smoke cases deviated and which blockers horizon 5 resolved.
- Read docs/architecture-backlog.md in full and check which of its two entries are still present, since a delivered entry is removed from the file.
- Read src/infrastructure/android/adb.ts as shipped to see its entry points and readiness matchers, because `adb install` is neither a shell nor a console command and has no entry point yet.
- Read src/interface/mcp/server.ts, server.test.ts and src/interface/main.ts as shipped to size the 'One place to define a Tool' conversion across the seven registered Tools.
- Read every use-case file and test under src/application to count the envelope assertions the Tool refactoring will delete and replace with data and error assertions.
- Verify on the machine that a JDK (Android Studio JBR or Homebrew openjdk) with build-tools 36.1.0 and platforms/android-36/android.jar can produce a signed, installable, launchable .apk before planning any install phase.
- Run `adb install -r` by hand against the real emulator for each case (success, reinstall, bad file, missing file, device not running, mid-boot) with timing, before any parser or error code is planned.
- Re-check eslint.config.js for the fs import bans in src/domain and src/application, because the .apk file-exists check would be the first production fs import in src/infrastructure.
- Check whether the repo's Vitest, ESLint and tsconfig settings tolerate a binary .apk and a build script under src or need them stored elsewhere.

## Decisions the next horizon cannot avoid

- Whether horizon 6 adds app_install as a Tool, which makes the 'One place to define a Tool' refactoring its mandatory opening, or stays capture-only and leaves that refactoring for a later horizon.
- How the Tool refactoring, the test .apk build, the install captures and the App Install slice are ordered and fitted under the seven-phase ceiling, or which of them is pushed to horizon 7.
- Whether the 'Boot port and Ownership' refactoring is scheduled in horizon 6 although install does not touch device lifecycle, or is carried forward again with its 'before the first iOS Booter adapter' deadline.
- What entry point Adb gains for `adb install` and whether the DEVICE_NOT_BOOTED detection that applies to shell commands also applies to it.
- Where the .apk file-exists check lives: inside the install adapter before adb runs, or behind a small domain port called by the use case.
- Where the committed binary .apk fixture and its source and build script are stored, and whether the .apk is committed or rebuilt on demand.
- What the App Package File value object validates (extension, absolute path, confinement to a configured artifacts directory) and whether an artifacts directory setting is introduced now or the path stays unconstrained.
- Whether install runs under Adb's shared 30 s command timeout or gets its own longer timeout, and how that interacts with the 60 s client request timeout.
- Which error codes install emits for a missing file, a rejected package and a text-only failure with exit 0, given that a code is added only by the Tool that first emits it.
- Whether install needs a Boot Completion pre-check, which may only be built if a mid-boot install capture shows a failure the adapter cannot map from its own output.
- Whether the test .apk is also used to capture the installed-without-launcher-activity case and so revisit app_launch's APP_NOT_INSTALLED wording.

## Artifacts to inspect

- docs/architecture-backlog.md
- docs/adr/0001-booter-and-stopper-stay-separate.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/blockers.md
- GLOSSARY.md
- src/infrastructure/android/adb.ts (created by horizon 5)
- src/infrastructure/android/adb.test.ts (created by horizon 5)
- src/infrastructure/android/android-app-launcher.ts and monkey-launch-parser.ts (created by horizon 5; the adapter-plus-parser pattern install will copy)
- src/infrastructure/android/android-app-terminator.ts (created by horizon 5)
- src/infrastructure/android/__fixtures__/ (where install captures and possibly the .apk will land)
- src/infrastructure/command/fake-command-runner.ts and the Node Command Runner beside it (timeout handling)
- src/application/device-lookup.ts (created by horizon 5)
- src/application/launch-app.ts and terminate-app.ts (created by horizon 5; converted by the Tool refactoring)
- src/application/tool-result.ts (where the single envelope function will live)
- src/interface/mcp/server.ts
- src/interface/mcp/server.test.ts
- src/interface/mcp/tool-result-mapper.ts
- src/interface/main.ts
- src/domain/shared/errors.ts
- src/domain/app/app-id.ts (the model for an App Package File value object)
- eslint.config.js
