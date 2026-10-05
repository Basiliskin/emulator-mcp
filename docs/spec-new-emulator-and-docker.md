# Spec: Dataset-ready emulator setup and Docker emulators

## Problem Statement

I want to build a Mobbin-style dataset by driving Play Store apps on an Android emulator through this server. Two things block me.

First, there is no documented, repeatable way to prepare a fresh emulator for that work: one with working clipboard sharing, a signed-in Google account, and a saved baseline I can return to when an app leaves the Device in a bad state. Today I would redo this ad hoc, and I could lose a signed-in account that took phone verification to create.

Second, I want emulators running in Docker on a Linux server so I can run several headless Devices for throughput. The server cannot use them: it only recognizes Devices whose Address starts with the local emulator prefix, so a Device reached over the network never appears in a device listing, and every app and screen Tool fails with "device not found". The server also has no way to say "this Device is not one I started, so I won't boot or shut it down".

## Solution

Two parts.

**Part 1: a documented setup for one local Dataset Emulator.** A fresh Play Store AVD is created, clipboard sharing is verified, the Google account is created with me handling phone verification, CAPTCHA and the password, and a named baseline is saved both as an emulator snapshot and as a cold copy of the AVD. Credentials for the Google account never pass through the server, chat, or the committed config.

**Part 2: Remote Devices.** The server gains a Tool that connects to a Device over the network (such as a Docker emulator) and treats it as a Remote Device. A Remote Device appears in device listings, can be found by Device lookup, and works with all screen, UI and app Tools. Boot and shutdown are refused for a Remote Device with a clear explanation, because its lifecycle belongs to Docker. A `docker/` folder in this repo provides the container setup, one container per Device, started from the signed-in baseline.

## User Stories

1. As a dataset builder, I want a step-by-step setup for a fresh Dataset Emulator, so that I can rebuild it without rediscovering the steps.
2. As a dataset builder, I want the Dataset Emulator created from a Play Store capable system image, so that apps can be installed from the Play Store.
3. As a dataset builder, I want a dedicated AVD for dataset work, so that experiments on my other AVDs cannot damage it.
4. As a dataset builder, I want a way to verify clipboard sharing works, so that I can paste credentials and codes into the Device instead of typing them.
5. As a dataset builder, I want clipboard verification to need nothing beyond the host clipboard and a paste key event, so that no extra app or Tool is required.
6. As a dataset builder, I want to create the Google account myself for the phone, CAPTCHA and password steps, so that nothing sensitive is automated or logged.
7. As a dataset builder, I want the agent to fill the non-sensitive signup fields, so that signup is faster.
8. As a dataset builder, I want the account password to come from my password manager via paste, so that it never appears in chat, tool output or a config file.
9. As a dataset builder, I want the documented flow to say plainly that Google credentials do not go through the credential Tool, so that nobody tries and leaks them.
10. As a dataset builder, I want the account to be a dedicated one, separate from my main identity, so that a ban or lock does not hit my personal account.
11. As a dataset builder, I want the account's recovery details recorded in my password manager, so that I can recover it if Google locks it.
12. As a dataset builder, I want to confirm the Play Store can install an app before I save the baseline, so that I never snapshot a broken setup.
13. As a dataset builder, I want a named baseline snapshot saved after signup, so that I can return the Device to a known good state quickly.
14. As a dataset builder, I want a cold copy of the AVD stored as an archive, so that I can recover even if the AVD itself is corrupted.
15. As a dataset builder, I want the steps to restore the snapshot and the cold copy written down, so that recovery is not guesswork.
16. As a dataset builder, I want the existing test AVD left untouched, so that earlier work is not disturbed.
17. As a repository owner, I want the local MCP config with credentials excluded from version control, so that I cannot commit secrets by accident.
18. As a repository owner, I want Google account credentials kept out of that config entirely, so that only per-app test credentials could ever live there.
19. As an agent, I want a Tool that connects to a Device by host and port, so that I can use a Docker emulator.
20. As an agent, I want a successful connect to return the Device with its Name and Address, so that I know what I connected to.
21. As an agent, I want a clear error when the connection fails or times out, so that I can tell the user the container is not reachable.
22. As an agent, I want a connect to an already connected Device to succeed without duplicates, so that retries are safe.
23. As an agent, I want Remote Devices to appear in the device listing, so that I can see every Device I can act on.
24. As an agent, I want each listed Device to say whether it is local or remote, so that I know whether I can boot or shut it down.
25. As an agent, I want Device lookup to find a Remote Device by Name or Address, so that all Tools can refer to it like any other Device.
26. As an agent, I want to take screenshots, read the screen, tap, swipe, type and press keys on a Remote Device, so that driving it feels the same as a local one.
27. As an agent, I want to install, launch, terminate, inspect, clear and uninstall apps on a Remote Device, so that the dataset workflow runs unchanged.
28. As an agent, I want the credential Tool to work on a Remote Device the same as a local one, so that per-app sign-in works in Docker.
29. As an agent, I want boot of a Remote Device refused with a message that Docker owns its lifecycle, so that I do not retry a hopeless call.
30. As an agent, I want shutdown of a Remote Device refused with the same kind of message, so that I do not leave a Device half stopped.
31. As an agent, I want the refusal to carry a hint on what to do instead, so that I can relay a useful next step to the user.
32. As an agent, I want a Remote Device whose Name cannot be determined to still be usable by Address, so that a missing name never blocks work.
33. As an agent, I want a Remote Device that drops off the network to stop being listed as Running, so that I do not act on a dead connection.
34. As an agent, I want one dataset session across several Remote Devices to keep each Device's actions separate, so that one container's state never leaks into another's.
35. As a dataset builder, I want one container per Device, each on its own port, so that I can run several Devices in parallel.
36. As a dataset builder, I want containers to start from the signed-in baseline, so that I do not sign in again for each one.
37. As a dataset builder, I want each container to write to its own overlay on top of a read-only baseline, so that the baseline is never modified by a run.
38. As a dataset builder, I want a documented way to reset a container to the baseline, so that rollback replaces snapshot tooling in Docker.
39. As a dataset builder, I want the container setup to run on a Linux machine with hardware virtualization, so that Devices are fast enough to use.
40. As a dataset builder, I want the docs to say that Docker on an Apple Silicon Mac is for a smoke test only, so that I do not waste time on a setup that will be too slow.
41. As a dataset builder, I want the docs to warn that many containers on one Google account may get the account flagged, so that I start with one container per account.
42. As a dataset builder, I want the container to be reachable from my Mac over the network, so that the server runs on my Mac and the Devices run on the server.
43. As a dataset builder, I want a short manual smoke checklist for the Docker path, so that I can confirm the whole chain works after any change.
44. As a maintainer, I want existing local emulator behavior unchanged, so that nothing that works today regresses.
45. As a maintainer, I want the new language (Remote Device, connect) added to the glossary, so that the code and docs share one vocabulary.

## Implementation Decisions

- **Remote Device concept.** A Device is either local (an emulator this machine can boot and stop) or remote (reached over the network, lifecycle owned elsewhere). This is a new property on the Device. It appears in device listings and status results.
- **Connect Tool.** A new Tool connects to a Device by host and port by asking the adb server to connect, then confirms the Device is listed and Running. It is idempotent. Failure and timeout return a Tool Result error with a code, message and hint, following the existing error conventions.
- **Explicit registration instead of auto-discovery.** The server's existing rule of listing only local emulators stays for everything not explicitly connected. This keeps physical phones and stray adb devices out of listings. Only Devices registered through the connect Tool become Remote Devices.
- **Device lookup.** Lookup by Name or Address must include Remote Devices. Tools that require a Booted Device (screenshot, UI, app, credential Tools) must accept a Remote Device that is Booted.
- **Name resolution fallback.** The existing way of reading a Device's Name uses a command that only exists on local emulators. For a Remote Device, the Name falls back to a property the Device reports about its AVD, and if that is unavailable, to its Address. A Name that cannot be determined must never block the Device being used by Address.
- **Lifecycle refusal.** Boot and shutdown on a Remote Device return a Tool Result error stating that the Device is not managed by this server and that its lifecycle belongs to its container, with a hint pointing to the Docker setup docs. Local boot and shutdown are unchanged.
- **Process ownership stays local.** The record of Emulator Processes the server started is not extended to Remote Devices, and exit cleanup does not touch them.
- **No change to adb location or server address.** The adb and emulator locations stay as they are. The server reaches Remote Devices through whatever adb server it already uses.
- **Remote Device disappearance.** A Remote Device that is no longer listed by adb is no longer Running, matching how local Devices behave.
- **Snapshots stay manual.** No snapshot Tools are added. The setup docs describe the manual snapshot and cold backup flow, and Docker uses a read-only baseline plus a per-container overlay as its reset path.
- **Docker layout.** A `docker/` folder holds a container definition, a compose file with one service per Device, and a README. Each container exposes its own adb port. The baseline is the signed-in Dataset Emulator AVD placed in a read-only volume, with a copy-on-write overlay per container.
- **Hosting.** Containers run on a Linux x86 host with hardware virtualization. The server stays on the Mac and connects over the network. Docker on the Mac is a smoke test only.
- **Account policy.** One container per Google account at first. Parallel use of one account is deferred.
- **Credentials.** No Tool is added for Google credentials. The credential Tool stays scoped to per-app credentials, and Google sign-in stays manual with paste for the password. The local MCP config is excluded from version control and holds no Google credentials.
- **Clipboard.** No clipboard Tool. Clipboard sharing is the emulator's own host-to-device setting, verified with a paste test. A Tool to read or write the Device clipboard is not planned unless a real need appears.
- **Docs.** A new section in the docs describes the Dataset Emulator setup (Part 1) and the Remote Device and Docker flow (Part 2). The glossary gains entries for Remote Device and connect, and the existing Device and Address definitions are checked so a Remote Device's Address (host and port) fits them.
- **Suggested order of delivery.** Part 1 first, since it produces the baseline Docker needs. Then the connect Tool and Remote Device behavior. Then the `docker/` folder.

## Testing Decisions

- **What a good test is.** A test drives a Tool through the application layer with fake adb and device-catalog collaborators and asserts what an agent would see: the Tool Result, the device listing, the error code and hint. It does not assert which internal functions were called.
- **Seam.** The application use-case layer, the same seam every existing Tool test uses. Prior art: the use-case tests for listing devices, device lookup, booting and shutting down a device, and the screenshot and app Tools.
- **Covered at that seam.**
  - Connect: success, idempotent repeat, unreachable host, timeout.
  - Listing includes Remote Devices with their local/remote property.
  - Device lookup finds a Remote Device by Name and by Address, with and without the Booted requirement.
  - Boot and shutdown refuse a Remote Device with the right code and hint, and leave local behavior unchanged.
  - At least one screen Tool, one UI Tool and one app Tool succeed against a Remote Device, to show the lookup change reaches them.
  - A Remote Device with an undeterminable Name is usable by Address.
  - A Remote Device that drops off adb is no longer Running.
- **Two lower-level tests.** The adb device-listing parser (network addresses accepted, only registered Remote Devices surfaced, local behavior unchanged) and the Name fallback chain. Prior art: the existing infrastructure tests for the Android catalog and booter.
- **Interface tests.** The Tool definition test and server test are extended so the new Tool is registered with its schema and description. Prior art: the existing tool-definition and server tests.
- **Manual, not automated.** The Dataset Emulator setup (AVD creation, Google signup, snapshot and cold backup, restore) and the Docker files. A smoke checklist for the full chain (container up, connect, screenshot, install an app, reset to baseline) is added alongside the existing smoke documents.

## Out of Scope

- iOS simulators.
- Snapshot Tools in the server (save, load, or a snapshot option on boot).
- A clipboard read or write Tool, and any on-device helper app or keyboard.
- Automating Google account creation, phone verification or CAPTCHA.
- Sending Google credentials through the server.
- Running many containers on a single Google account in parallel.
- Physical Android devices and automatic discovery of non-emulator adb devices.
- Configurable adb or emulator paths, or a configurable adb server address.
- Booting, stopping or otherwise managing container lifecycles from the server.
- Making Docker emulators performant on an Apple Silicon Mac.

## Further Notes

- The existing credential Tool is tied to per-app environment variables and expects exactly one focused field in the app. It is the wrong fit for Google sign-in, which is why that step stays manual.
- Typing text through the server is limited to a small ASCII set with a length cap, another reason credentials and codes go in by paste.
- A screenshot or UI dump taken right after typing a secret can show it unmasked. The docs for the manual flow should repeat that warning.
- The untracked local MCP config currently holds plaintext example-app credentials. Excluding it from version control is a small standalone change that can land before anything else.
- A copied AVD keeps the same device identity. This is the main reason to be careful with parallel containers on one account.
- Findings behind these decisions: the server is Android-only and talks to devices over adb; one Play Store AVD already exists locally and is not to be reused for the dataset; the server today lists only devices whose Address starts with the local emulator prefix, which is why Remote Devices need explicit support.
