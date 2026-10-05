# Planning brief for the next horizon (horizon 28)

Written by horizon 27's planning run. A scope hint and a list of open questions — not a phase list.

## Recommended scope

Finish the Remote Device story with the deferred non-code deliverables: the `docker/` folder at the repo root (container definition, compose file with one service per Device, README with a read-only Baseline plus per-container overlay, reset procedure, one-container-per-account warning and the Apple Silicon smoke-only caveat), the Docker smoke checklist in docs/smoke, and the GLOSSARY.md additions and amendments (Remote Device, connect, Device, Address, Running, Ownership, Adb). Keep it to 3 phases or fewer, and write every Docker command as untested unless a Linux x86 KVM host and a built Baseline exist. If such a host is available, add a small capture and fix-up step for the unproven connect output, the AVD name property and the drop-off hint. Leave TOTP, persistence of the connected set and the Boot port refactoring for separate work, unless the planner finds the host is unavailable and has to pick another horizon.

## Unknowns

- What does real `adb connect host:port` output and exit code look like for connected, already connected, refused and timed-out cases? Horizon 27 used hand-written fixtures marked unproven.
- Does the AVD name property (ro.boot.qemu.avd_name, a guess) exist inside the Docker emulator? If not, every Remote Device shows its Address as its Name.
- What does adb print when a host:port serial drops off (not found, offline, connecting)? Does Adb's not-found mapping fire, and does it wrongly say 'call device_boot'?
- Which container base image, KVM and headless flags and adb port exposure boot a signed-in Play Store AVD? Nothing on this Apple Silicon Mac can verify this.
- Does a read-only Baseline with a per-container overlay (qemu-img backing file or the emulator's -read-only flag) keep the Google sign-in? How does Google react to a copied AVD's device identity?
- Which Linux x86 host with hardware virtualization will run the containers, and how will the Mac reach it (LAN, VPN, SSH tunnel)?
- Does the user already have a built Dataset Emulator Baseline? The docker/ README depends on it.
- Does the in-memory connected set cause confusing DEVICE_NOT_FOUND after a server restart often enough to revisit persistence?
- What is the status of the orphan 'horizon 27' decision in decisions.md (TOTP as a mode of ui_type_secret, no roadmap)? Wanted before Docker work, or stale?

## Decisions the next horizon cannot avoid

- Whether docker/ README and compose file are written from review only and marked untested, or wait for a real Linux x86 host run.
- Whether the capture stays a smoke checklist item only, or a short capture phase is added if a reachable endpoint appears.
- The overlay mechanism for the Baseline: qemu-img backing files versus the emulator's read-only AVD option.
- Whether to fix the 'call device_boot first' hint for offline Remote Devices now or after the smoke run.
- Whether the glossary phase is separate or folded into the docker/ phase.
- Whether the next horizon includes the TOTP orphan decision or the Boot port and Ownership refactoring (docs/architecture-backlog.md; the binding decision says not to fold it in).

## Research to do first

- Re-read horizon 27's state and decisions: which phases were verified, and whether the hand-written fixtures were marked unproven.
- Skim docs/smoke/horizon-26-ui-type-secret-smoke.md for the Predictions/Results layout; list the unproven items as predictions.
- Check the user's environment: Linux x86 KVM host, Docker version, whether the Baseline exists.
- Look at public Android-emulator-in-Docker examples (budtmo/docker-android, android-emulator-container-scripts) as leads only; mark anything unverified as untested.
- Read GLOSSARY.md entries for Device, Address, Running, Ownership and Adb against the shipped wording.

## Artifacts to inspect

docs/spec-new-emulator-and-docker.md (stories 35-43, Docker layout, Hosting, Account policy); docs/dataset-emulator-setup.md; docs/roadmaps/emulator-mcp/decisions.md and discoveries.md; src/infrastructure/android/adb.ts, android-device-connector.ts and android-device-catalog.ts; src/domain/shared/errors.ts; src/interface/mcp/connect-tools.ts; docs/smoke/horizon-26-ui-type-secret-smoke.md; docs/onboarding-setup.md section 7; skills/app-dataset/SKILL.md; GLOSSARY.md lines 7-49; docs/architecture-backlog.md.
