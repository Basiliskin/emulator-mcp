# Horizon 27 — Remote Devices and the Dataset Emulator

## 🎯 What are we trying to achieve?
An agent can drive an emulator running in Docker (or anywhere on the network) the same way it drives a local one: it calls `device_connect host:port`, then uses every screenshot, UI and app Tool on it. The server refuses to boot or shut down such a Device, because Docker owns it. This horizon also documents how to build the one signed-in Dataset Emulator the dataset work needs.

## 🧠 Why does this change need to happen?
The server only recognizes local emulators (adb serials starting with `emulator-`), so a Docker emulator never shows up and every Tool says "device not found". There is also no written, repeatable way to prepare a Play Store emulator with a Google account and a restorable baseline.

## At a glance
- Phases: 7 (the hard ceiling; the user accepted three slightly large phases rather than moving the Tool out)
- Complexity: Medium
- Main risk: adb connect output and the AVD-name property have no real captures; fixtures are hand-written and the code falls back to the Address
- Testing focus: validation of agent-supplied host and port; remote flag only on remote Devices; refusal before any port call; local behavior unchanged
- Path: full

## Order of work
1. Document Dataset Emulator setup
2. Add Remote Device domain types
3. Add Adb connect and network listing — after: add-remote-device-domain-model
4. Add Remote Device listing with Name fallback — after: add-remote-device-domain-model, add-adb-connect-and-network-listing
5. Add use case to connect a Device — after: add-remote-device-domain-model
6. Refuse boot and shutdown for Remote Devices — after: add-remote-device-domain-model
7. Add device_connect Tool — after: add-connect-device-use-case, add-adb-connect-and-network-listing, add-catalog-remote-device-listing

```mermaid
graph TD
  document_dataset_emulator_setup["Document Dataset Emulator setup (document-dataset-emulator-setup)"]
  add_remote_device_domain_model["Add Remote Device domain types (add-remote-device-domain-model)"]
  add_adb_connect_and_network_listing["Add Adb connect and network listing (add-adb-connect-and-network-listing)"]
  add_remote_device_domain_model --> add_adb_connect_and_network_listing
  add_catalog_remote_device_listing["Add Remote Device listing with Name fallback (add-catalog-remote-device-listing)"]
  add_remote_device_domain_model --> add_catalog_remote_device_listing
  add_adb_connect_and_network_listing --> add_catalog_remote_device_listing
  add_connect_device_use_case["Add use case to connect a Device (add-connect-device-use-case)"]
  add_remote_device_domain_model --> add_connect_device_use_case
  refuse_remote_device_boot_and_shutdown["Refuse boot and shutdown for Remote Devices (refuse-remote-device-boot-and-shutdown)"]
  add_remote_device_domain_model --> refuse_remote_device_boot_and_shutdown
  add_device_connect_tool["Add device_connect Tool (add-device-connect-tool)"]
  add_connect_device_use_case --> add_device_connect_tool
  add_adb_connect_and_network_listing --> add_device_connect_tool
  add_catalog_remote_device_listing --> add_device_connect_tool
```

### Phase 1 — Document Dataset Emulator setup
Technical ID: document-dataset-emulator-setup · Device Automation · cross-cutting · small

**Goal** — Write a step-by-step guide for creating one Dataset Emulator and its Baseline, and link it from the existing docs. docs/dataset-emulator-setup.md exists, is linked from onboarding-setup.md section 7 and skills/app-dataset/SKILL.md, and .mcp.json is confirmed untracked and ignored.

**Why** — The Dataset Emulator is the one dedicated Play Store emulator, signed in to a dedicated Google account, that the dataset work needs. Right now nothing says how to build it or restore it. This phase is documentation only and touches no code.

**Changes**
- Create docs/dataset-emulator-setup.md covering: a Play Store system image, a dedicated AVD (Android Virtual Device, an emulator profile), a clipboard-sharing check (host clipboard plus a paste key event), manual Google signup (the user handles phone, CAPTCHA and password), a dedicated account with recovery details in a password manager, and a Play Store install check before the Baseline is saved.
- Document the Baseline as a named snapshot plus a cold archive copy of the AVD, with restore steps for both.
- State plainly that Google credentials never go through ui_type_secret, that screenshot and ui_dump after typing a secret can show it unmasked, that typing is ASCII-only with a length cap so paste is used, and that the existing test AVD is untouched.
- Add a link from onboarding-setup.md section 7 and from skills/app-dataset/SKILL.md line 13.
- Verify with git check-ignore and git ls-files that .mcp.json is ignored and untracked, and say so in the doc. Do not edit .gitignore unless the check fails.

**Files / areas**
- docs/dataset-emulator-setup.md
- docs/onboarding-setup.md
- skills/app-dataset/SKILL.md

**How to verify**
- Setup guide covers every spec step in a rebuildable order: The doc names a Play Store capable system image and a dedicated AVD, and gives the sdkmanager/avdmanager (or Android Studio) action to create each
- Baseline kept as snapshot plus cold archive, both restorable: The doc gives a command or UI step that saves a snapshot with an explicit name, and the same name is used in the restore step
- Credential and secret warnings are stated and match real server behavior: The doc states Google credentials never go through ui_type_secret and no Tool is added for them
- Doc is linked from both entry points and .mcp.json ignore status is real: docs/onboarding-setup.md section 7 contains a relative link to dataset-emulator-setup.md that resolves to the file

**Done when** — docs/dataset-emulator-setup.md exists, is linked from onboarding-setup.md section 7 and skills/app-dataset/SKILL.md, and .mcp.json is confirmed untracked and ignored. Every check under How to verify passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g5: documentation only, so npm run check is unaffected and still run green. Manual evidence is the git check-ignore output and a read-through of the doc.

<details><summary>Reference — full rubric</summary>

**Setup guide covers every spec step in a rebuildable order** (`setup-steps-complete-and-ordered`, minScore 7) — docs/dataset-emulator-setup.md must let a reader rebuild the Dataset Emulator from nothing (spec stories 1-5, 6-8, 10-12). Scale: 10 = every step present, ordered, with a concrete command or UI action; 8 = all steps present with minor vagueness; below 7 = a step is missing or out of order.
- Pass: The doc names a Play Store capable system image and a dedicated AVD, and gives the sdkmanager/avdmanager (or Android Studio) action to create each; The doc has a clipboard-sharing check that uses only the host clipboard plus a paste key event (no extra app or Tool); The doc says the user does the Google signup phone, CAPTCHA and password steps by hand, the agent may fill non-sensitive fields, and the password comes from a password manager via paste; The doc says the account is dedicated (not the main identity) and recovery details go in a password manager; A Play Store install check appears BEFORE the step that saves the Baseline (verify by line order)
- Failure examples: Baseline is saved at step 5 and the Play Store install check is listed afterwards; Clipboard check says 'install a clipboard app' or points to a nonexistent Tool; Plausible: guide says 'create an AVD' but never says to pick a Play Store image variant (not Google APIs only), so a faithful follower gets no Play Store

**Baseline kept as snapshot plus cold archive, both restorable** (`baseline-two-forms-with-restore`, minScore 7) — The doc must define the Baseline as BOTH a named emulator snapshot AND a cold archive copy of the AVD, with a restore procedure for each (stories 13-15). Scale: 10 = both saved and restored with exact commands/paths and a check that the restore worked; 8 = both with commands; below 7 = either form lacks restore steps.
- Pass: The doc gives a command or UI step that saves a snapshot with an explicit name, and the same name is used in the restore step; The doc gives a command that archives the AVD (the .avd directory and its .ini file) and a command that extracts it back; The doc has a separate restore section for the snapshot and for the cold copy, each ending in a way to confirm the Device is signed in; The doc states the existing test AVD is left untouched and names which AVD name must not be reused
- Failure examples: Archive step copies only the .avd folder and omits the sibling .ini, so the restored AVD does not appear in the emulator list; Restore steps exist only for the snapshot; Plausible: snapshot is saved with the default name 'default_boot' in one place and a custom name in the restore step

**Credential and secret warnings are stated and match real server behavior** (`secret-handling-warnings-accurate`, minScore 8) — The doc must state the secrets rules (stories 9, 18) accurately against the code, so it neither leaks nor misleads. Scale: 10 = every warning present and verified against the Tools; 8 = all present; below 7 = a warning missing or contradicts the code. Security invariant: this stays a separate dimension even where the doc is otherwise complete.
- Pass: The doc states Google credentials never go through ui_type_secret and no Tool is added for them; The doc states a screenshot or ui_dump taken right after typing a secret can show it unmasked; The doc states ui_type is ASCII-only with a length cap, so paste is used; the stated cap matches the constant in the typing code (grep the source for the limit and compare); The doc contains no real or example Google password, email, or recovery value (grep the doc for 'password' lines and confirm only placeholders)
- Failure examples: Doc quotes a length cap that differs from the source constant; Doc suggests putting the Google password into .mcp.json env for ui_type_secret; Plausible: doc includes a sample real-looking Gmail address in an example

**Doc is linked from both entry points and .mcp.json ignore status is real** (`links-and-mcp-json-evidence`, minScore 7) — Readers must reach the guide from the existing docs, and the doc's claim about .mcp.json must hold in the repo (story 17). Scale: 10 = both links resolve and the claim matches command output; 8 = same; below 7 = a dead link or wrong claim.
- Pass: docs/onboarding-setup.md section 7 contains a relative link to dataset-emulator-setup.md that resolves to the file; skills/app-dataset/SKILL.md near line 13 contains a link to the guide whose path resolves from that file's location (check the relative path, since skills/ is a different directory); `git check-ignore .mcp.json` prints .mcp.json and `git ls-files .mcp.json` prints nothing; The doc states .mcp.json is ignored and untracked, and .gitignore is unchanged unless the check printed nothing
- Failure examples: SKILL.md link uses ./dataset-emulator-setup.md, which resolves inside skills/app-dataset/ and is dead; Plausible: link added to onboarding-setup.md at the wrong section (not section 7); Doc claims .mcp.json is ignored but the check was never run and it is tracked

Healer hint: Most likely failure is a dead relative link from skills/app-dataset/SKILL.md or a missing restore step for the cold copy; fix by resolving each link from its own directory and adding the extract command.
</details>

### Phase 2 — Add Remote Device domain types
Technical ID: add-remote-device-domain-model · Device Automation · domain · small

**Goal** — Teach the Device domain that a Device can be remote, and add validated host and port types plus a connector port. src/domain/device exports the remote flag, Host and Port value objects and the DeviceConnector port, with passing unit tests.

**Why** — A Remote Device is a Device reached over the network (for example a Docker emulator), identified by a host:port Address. The agent supplies host and port, so they must be strictly validated before they reach an adb command line. The domain layer holds the pure rules and the interface that infrastructure will implement later.

**Changes**
- Add an optional readonly remote flag to RunningDevice only, and add an isRemote helper. Update bootedAt and shutDown so they carry the flag, since they rebuild the object field by field. Keep it optional so existing Device literals in tests stay valid.
- Add Host and Port branded value objects modelled on Url: a strict hostname/IPv4 whitelist, no leading '-', no shell characters, and a port range of 1-65535. Export *_RULE strings and throw INVALID_ARGUMENT with a hint. Add a function that builds the host:port DeviceId address.
- Add the DeviceConnector port: connect(host, port) returns a Remote Device (a RunningDevice with the remote flag).
- Add it.each accepted/rejected tables for Host and Port and a test that the remote flag survives bootedAt and shutDown.

**Files / areas**
- src/domain/device/device.ts
- src/domain/device/device.test.ts
- src/domain/device/remote-host.ts
- src/domain/device/remote-port.ts
- src/domain/device/device-connector.ts

**How to verify**
- Host and Port reject every injection and out-of-range shape: The Host test table rejects: empty string, leading '-', a space, ';', '&', '|', '$', backtick, quotes, newline, a value containing ':' or '/', and a hostname label over 63 characters or total over 253
- Remote flag lives only on RunningDevice and survives transitions: The remote property is declared optional and readonly on RunningDevice and absent from the stopped Device type
- DeviceConnector port is a pure interface returning a remote RunningDevice: device-connector.ts exports an interface whose connect takes Host and Port (not string/number) and returns a Promise of RunningDevice

**Done when** — src/domain/device exports the remote flag, Host and Port value objects and the DeviceConnector port, with passing unit tests. Every check under How to verify passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g1: only files under src/domain, with no fs or child_process imports and no imports from other layers.
- g5: ends with npm run check green. Existing Device literals still compile because the new flag is optional.
- No new error code is added here because INVALID_ARGUMENT already exists. New codes belong to the phase that first emits them.

<details><summary>Reference — full rubric</summary>

**Host and Port reject every injection and out-of-range shape** (`host-port-validation-boundary`, minScore 8) — Agent-supplied host and port are validated before reaching an adb command line. Scale: 10 = a table covering every boundary below and each rejection carries INVALID_ARGUMENT plus a hint with the *_RULE text; 8 = all listed boundaries tested; below 7 = a known-bad shape is accepted. Security invariant; it takes precedence over any looser reading of the stories.
- Pass: The Host test table rejects: empty string, leading '-', a space, ';', '&', '|', '$', backtick, quotes, newline, a value containing ':' or '/', and a hostname label over 63 characters or total over 253; The Host table accepts a plain hostname, a dotted hostname, and a valid IPv4 such as 192.168.1.10; The Port table rejects 0, 65536, -1, 1.5, NaN, and a numeric string with trailing characters like '5555abc'; it accepts 1, 5555 and 65535; Rejections throw a DomainError with code INVALID_ARGUMENT and a non-empty hint that includes the exported HOST_RULE or PORT_RULE string; The function building the host:port DeviceId produces '10.0.0.5:5555' for those inputs and cannot be called with unvalidated strings (it takes the branded types)
- Failure examples: Regex for hostname is unanchored, so 'ok.host;rm -rf' passes; Port parsed with parseInt, so '5555abc' becomes 5555; Plausible: whitelist allows a leading '-' because '-' is legal inside a hostname label, so '-oProxyCommand' style values get through

**Remote flag lives only on RunningDevice and survives transitions** (`remote-flag-preserved-and-backward-compatible`, minScore 7) — The remote flag distinguishes remote from local without breaking existing Device literals (story 44). Scale: 10 = flag only on RunningDevice, helper correct, preserved through every rebuild; 8 = same; below 7 = flag lost or required.
- Pass: The remote property is declared optional and readonly on RunningDevice and absent from the stopped Device type; isRemote returns true for a RunningDevice with remote true and false for one without the flag and for a stopped Device; A unit test builds a remote RunningDevice, calls bootedAt and shutDown paths and asserts the flag is still true on the result where the type allows it; Existing device.test.ts cases and other Device literals compile and pass unmodified
- Failure examples: bootedAt rebuilds the object field by field and silently drops remote; Plausible: flag added to the base Device type, forcing every stopped Device literal to set it; isRemote throws on a stopped Device instead of returning false

**DeviceConnector port is a pure interface returning a remote RunningDevice** (`connector-port-shape`, minScore 7) — The DeviceConnector port is the only new seam that infrastructure will implement, and it stays domain-pure. Scale: 10 = interface only, typed with the new value objects; 8 = same; below 7 = untyped host/port or runtime code.
- Pass: device-connector.ts exports an interface whose connect takes Host and Port (not string/number) and returns a Promise of RunningDevice; The three new files under src/domain/device import only from the domain (grep imports: no fs, child_process, application, infrastructure, interface); No new ErrorCode is added in this phase (git diff of src/domain/shared/errors.ts is empty)
- Failure examples: connect signature takes (host: string, port: number), bypassing validation; Plausible: the host:port address builder is placed in the connector file together with an adb-flavored string format; DEVICE_UNREACHABLE added here early

Healer hint: The likely failure is a loose host regex or a port parsed leniently; fix by anchoring the whitelist, rejecting '-' prefix and ':' explicitly, and requiring Number.isInteger on a strictly digit-only string.
</details>

### Phase 3 — Add Adb connect and network listing
Technical ID: add-adb-connect-and-network-listing · Device Automation · infrastructure · medium

**Goal** — Let Adb run adb connect host:port and list explicitly connected network serials alongside emulators. Adb.connect, the widened listing and AndroidDeviceConnector exist and pass adb.test.ts over FakeCommandRunner.

**Why** — adb is the Android command-line bridge. The server must ask the adb server to connect to a Docker emulator and then see it in the device listing. Today the listing keeps only serials that start with emulator-, so a connected host:port serial would be dropped. We widen it to emulators plus serials the agent explicitly connected, so stray physical phones stay out.

**Changes**
- Add Adb.connect(host, port): run `adb connect host:port` as an argument array with a COMMAND_TIMEOUT, then confirm success by the serial appearing in the `adb devices -l` listing rather than by the connect output text.
- Add an in-memory set of connected network serials, owned by infrastructure and not persisted. Widen the listing filter to keep serials that start with emulator- or are in the set. Keep the emulator- rule otherwise unchanged and keep the existing 'drops non-emulator serials' test valid.
- Add the DEVICE_UNREACHABLE error code (first emitter) with a hint, update the ErrorCode union and its header comment, and check tool-result.test.ts for any list pin.
- Add AndroidDeviceConnector implementing the DeviceConnector port: call Adb.connect, register the serial in the set, and return a Remote Device. Make it idempotent for an already-connected serial.
- Test with FakeCommandRunner and hand-written connect-output fixtures marked 'unproven, hand-written, no real capture'. Cover connected, already connected, unreachable, timeout, and a listing that surfaces only registered network serials.
- Wire the set and connector construction in main.ts, without yet exposing a Tool.
- Append one line to docs/roadmaps/emulator-mcp/decisions.md recording that the horizon 5 listing filter 'emulators only' is amended to 'emulators plus explicitly connected network Devices'.

**Files / areas**
- src/infrastructure/android/adb.ts
- src/infrastructure/android/adb.test.ts
- src/infrastructure/android/connected-network-devices.ts
- src/infrastructure/android/android-device-connector.ts
- src/domain/shared/errors.ts
- src/interface/main.ts

**How to verify**
- adb connect is shell-safe and success is judged by the listing: adb.test.ts asserts the FakeCommandRunner received args ['connect','10.0.0.5:5555'] (or equivalent array) and no single shell string
- Listing surfaces emulators plus only explicitly registered network serials: A listing test containing 'emulator-5554', a registered '10.0.0.5:5555', an unregistered '10.0.0.6:5555' and a USB serial 'R58M123ABC' returns exactly the first two
- DEVICE_UNREACHABLE is a proper error code and infrastructure stays in layer: DEVICE_UNREACHABLE appears in the ErrorCode union and its header comment in src/domain/shared/errors.ts, and an unreachable test asserts that exact code and a non-empty hint

**Done when** — Adb.connect, the widened listing and AndroidDeviceConnector exist and pass adb.test.ts over FakeCommandRunner. Every check under How to verify passes its bar.

**Depends on** — add-remote-device-domain-model

**Guards**
- g1: the DEVICE_UNREACHABLE addition in src/domain/shared/errors.ts is one string-literal union member and a comment; no imports are added.
- g3: all new files sit in infrastructure/android and import only from domain and ../command. They are wired only in main.ts.
- g4: adb output is never logged to stdout, and diagnostics use console.error only.
- g5: ends with npm run check green. Local 'call device_boot' hint text and its test are unchanged.
- Captures-before-code: no real adb connect capture is possible on this Mac and no reachable Docker host exists. Choice: hand-written fixtures plus an explicit 'unproven, falls back to Address' rule, with success confirmed by the listing. A capture phase is not planned because it would need a Linux host the repo does not have. The real shapes are verified in the later Docker smoke checklist.

<details><summary>Reference — full rubric</summary>

**adb connect is shell-safe and success is judged by the listing** (`connect-argv-and-success-by-listing`, minScore 7) — Adb.connect runs adb connect host:port as an argument array with COMMAND_TIMEOUT and confirms success from `adb devices -l`, never from connect output text (stories 19-21). Scale: 10 = argv array, timeout, listing-based confirmation, all failure branches covered; 8 = same; below 7 = output text parsed or string command.
- Pass: adb.test.ts asserts the FakeCommandRunner received args ['connect','10.0.0.5:5555'] (or equivalent array) and no single shell string; A test where connect output says 'connected to ...' but the listing lacks the serial ends in DEVICE_UNREACHABLE; A test where connect output says 'failed' or is odd but the listing contains the serial as 'device' ends in success; A timeout from the runner surfaces as an error with a hint (existing timeout convention), distinct from unreachable; Fixtures for connect output carry the comment 'unproven, hand-written, no real capture'
- Failure examples: Success decided by output.includes('connected'); Plausible: 'already connected to host:port' output is treated as failure because only 'connected to' was matched; Timeout test uses a fixture that returns quickly, so the timeout path is never exercised

**Listing surfaces emulators plus only explicitly registered network serials** (`listing-filter-widened-narrowly`, minScore 7) — The listing keeps emulator- serials and serials in the in-memory set, and nothing else (explicit registration, physical phones stay out). Scale: 10 = set-based filter with unregistered-serial and physical-phone cases tested; 8 = same; below 7 = any host:port or USB serial leaks in.
- Pass: A listing test containing 'emulator-5554', a registered '10.0.0.5:5555', an unregistered '10.0.0.6:5555' and a USB serial 'R58M123ABC' returns exactly the first two; The existing 'drops non-emulator serials' test passes with its assertions unchanged; The set is held in an infrastructure class/object created in main.ts and has no persistence (grep for fs/writeFile in connected-network-devices.ts returns nothing); A second AndroidDeviceConnector.connect for the same serial returns a Remote Device without a duplicate entry in the set or listing
- Failure examples: Filter changed to accept any serial containing ':' so unregistered network devices appear; Plausible: the set is a module-level singleton, so tests leak registered serials into each other; Idempotent repeat adds a second listing row

**DEVICE_UNREACHABLE is a proper error code and infrastructure stays in layer** (`device-unreachable-error-and-infra-boundary`, minScore 7) — The new error code is added completely and the connector honors the layer (infrastructure implements the domain port, no interface imports, no stdout). Scale: 10 = code, union, comment, hint, pin check all consistent; 8 = same; below 7 = a pin test or hint missing.
- Pass: DEVICE_UNREACHABLE appears in the ErrorCode union and its header comment in src/domain/shared/errors.ts, and an unreachable test asserts that exact code and a non-empty hint; tool-result.test.ts and any test pinning the error-code list pass with the new member; AndroidDeviceConnector declares it implements DeviceConnector, takes Host and Port types, and returns a RunningDevice with remote true; The new infrastructure files import only domain and ../command (grep), and main.ts constructs the set and connector without registering a Tool
- Failure examples: Error thrown with a free-form string code that is not in the union; Plausible: code added to the union but the header comment listing codes is not updated; Connector validates host/port again with its own regex instead of relying on the domain types

Healer hint: Most likely failure is deciding success from connect output text or leaking unregistered serials; fix by confirming through the devices listing and filtering strictly on the registered set.
</details>

### Phase 4 — Add Remote Device listing with Name fallback
Technical ID: add-catalog-remote-device-listing · Device Automation · infrastructure · small

**Goal** — Make the device catalog list connected network serials as Remote Devices, with a Name fallback chain ending at the Address. android-device-catalog.test.ts passes cases proving a connected network serial is listed as a remote Device, with a Name from the property or falling back to the Address.

**Why** — The catalog turns adb rows into Devices and reads each emulator's AVD name through the emulator console. A network Device may not expose that console, so the catalog needs a different way to read the Name. If the Name cannot be read, the Address host:port becomes the Device's identity so it stays usable.

**Changes**
- In listRunning, for a serial in the connected set, skip the `emu avd name` console call and read an AVD-name property through a getprop-style adb shell call (for example ro.boot.qemu.avd_name, unproven and with no capture).
- Give AndroidDeviceCatalog the connected-serial set as a constructor argument (the same set object Phase 'Add Adb connect and network listing' creates), wired in main.ts, so the catalog knows which serials are remote.
- Implement the fallback chain: property value, then Address. A nonzero exit, a timeout or an empty value yields name undefined, which the existing nameOrAddress logic already shows as the Address.
- Set the remote flag on the Device literal for network serials. Set state booted only when adbState is 'device', so a dropped serial that leaves the listing is no longer Running.
- Update the class doc comment, which says physical devices are out of scope.
- Add catalog tests with a fake Adb for these cases: property read, empty property, failed property read, a serial in the set, and a serial dropped from the listing. Add an Adb-level test for the shell call.

**Files / areas**
- src/infrastructure/android/android-device-catalog.ts
- src/infrastructure/android/android-device-catalog.test.ts
- src/infrastructure/android/adb.ts
- src/infrastructure/android/adb.test.ts
- src/interface/main.ts

**How to verify**
- Registered network serial is listed as a remote Booted Device: A catalog test with a registered serial and adbState 'device' asserts the returned Device has remote true and address equal to host:port
- Name resolves property, then Address, never blocking use: Test: property returns 'Pixel_Dataset' -> Device name is 'Pixel_Dataset'
- A dropped network serial stops being Running: A test where the registered serial appears with adbState 'offline' asserts the Device is not booted

**Done when** — android-device-catalog.test.ts passes cases proving a connected network serial is listed as a remote Device, with a Name from the property or falling back to the Address. Every check under How to verify passes its bar.

**Depends on** — add-remote-device-domain-model, add-adb-connect-and-network-listing

**Guards**
- g3: infrastructure only, with no interface imports.
- g5: ends with npm run check green. Existing local-emulator catalog tests pass unchanged in assertions.
- Captures-before-code: the AVD property name is unproven and has no capture, so the fallback to Address is explicit and tested, and the real value is recorded as unproven for the smoke checklist.

<details><summary>Reference — full rubric</summary>

**Registered network serial is listed as a remote Booted Device** (`remote-device-listed-with-flag`, minScore 7) — The catalog turns a registered host:port serial into a Device with remote true (stories 23, 24). Scale: 10 = listing, flag and state all asserted and local rows unchanged; 8 = same; below 7 = flag missing or local assertions altered.
- Pass: A catalog test with a registered serial and adbState 'device' asserts the returned Device has remote true and address equal to host:port; A local emulator row in the same test asserts remote is falsy and the same assertions as before; The `emu avd name` console call is not made for a registered serial (fake Adb call log has none for it) but is still made for emulator- serials; Existing local-emulator catalog tests pass with no changed assertions
- Failure examples: Remote flag set for every non-emulator serial including unregistered ones; Plausible: console name call is still attempted for the remote serial, and its failure throws instead of falling back; Local Devices acquire remote: false so a toEqual in an older test breaks

**Name resolves property, then Address, never blocking use** (`name-fallback-chain`, minScore 7) — A Remote Device whose Name cannot be read stays usable by Address (story 32). Scale: 10 = all four outcomes tested including exit code, timeout and empty value; 8 = same; below 7 = a failed read throws or yields a blank Name.
- Pass: Test: property returns 'Pixel_Dataset' -> Device name is 'Pixel_Dataset'; Test: property returns empty or whitespace-only -> name is undefined and the Device is identified by its Address; Test: the shell call exits nonzero -> listing still returns the Device with no Name and does not throw; Test: the shell call times out -> same result as nonzero exit; An Adb-level test asserts the getprop shell call is an argument array targeting the serial with -s and the chosen property name; The property fixture is marked unproven, hand-written, no real capture
- Failure examples: Property output not trimmed, so the Name has a trailing newline and never matches lookup; Plausible: a timeout from the property read propagates and drops the whole listing, hiding every other Device; Fallback returns the literal string 'unknown' as the Name

**A dropped network serial stops being Running** (`dropped-serial-not-running`, minScore 7) — State booted requires adbState 'device', and a serial that leaves the listing is no longer listed as Running (story 33). Scale: 10 = both drop modes tested; 8 = both; below 7 = an offline serial is shown booted.
- Pass: A test where the registered serial appears with adbState 'offline' asserts the Device is not booted; A test where the registered serial is absent from adb output asserts it is not in the Running list; The class doc comment no longer says physical devices are out of scope in a way that contradicts remote support (read the comment and compare to behavior)
- Failure examples: State set to booted for any listed row, so 'offline' counts as Running; Plausible: the in-memory set still holds the dropped serial and the catalog keeps a stale Running entry from a cache; Stale doc comment left saying only emulators are handled

Healer hint: Likely failure is a property-read error propagating out of listRunning; wrap the read so nonzero exit, timeout and empty value all yield an undefined name, and re-run the catalog tests.
</details>

### Phase 5 — Add use case to connect a Device
Technical ID: add-connect-device-use-case · Device Automation · application · medium

**Goal** — Add the ConnectDevice use case, expose the remote flag in DeviceDto, and prove Remote Devices work with screen, UI and app use cases. src/application/connect-device.ts exists with its test file passing, and Remote Device fakes work through lookup and at least one screen, UI and app use case.

**Why** — The use case is the seam through which the Tools reach the domain. It validates host and port, asks the DeviceConnector port to connect, and returns the Device as a DTO (a plain data shape sent to the agent). The flag appears in the DTO only for Remote Devices, so every existing local assertion still passes unchanged. Device lookup needs no change because the catalog already lists Remote Devices with a host:port Address.

**Changes**
- Add ConnectDevice.execute(host, port): parse Host and Port with the domain value objects, call DeviceConnector.connect, and return toDeviceDto of the result. It depends on the domain port only.
- Add an optional remote key to DeviceDto, set only when the Device is remote and omitted for local Devices, so existing toEqual assertions pass. Show it in the list and status outputs through toDeviceDto.
- Test the use case with a fake DeviceConnector for: success returning Name and Address, idempotent second call, invalid host or port as INVALID_ARGUMENT, and unreachable and timeout errors passed through.
- Add lookup tests with Remote Device fakes: found by Name and by Address, with and without the Booted requirement, and a Remote Device with no Name found by Address.
- Add one test each running take-screenshot, a UI use case and launch-app against a fake catalog holding a Remote Device.

**Files / areas**
- src/application/connect-device.ts
- src/application/connect-device.test.ts
- src/application/device-dto.ts
- src/application/device-lookup.test.ts
- src/application/list-devices.test.ts

**How to verify**
- ConnectDevice returns what an agent sees and rejects bad input first: connect-device.test.ts has cases: success (result has name and address host:port), idempotent second call returns the same Device, invalid host and invalid port each reject with INVALID_ARGUMENT, unreachable and timeout errors pass through with their original code and hint
- DTO exposes remote only for Remote Devices: toDeviceDto of a local Device has no 'remote' own property (assert with toEqual on a literal without it, or Object.keys)
- Remote Devices resolve by Name or Address and reach screen, UI and app use cases: device-lookup.test.ts has Remote Device cases: found by Name, found by Address, found with Booted required, found without it, and a Remote Device with no Name found by Address
- Use case depends only on the domain port: connect-device.ts imports only from src/domain, ./device-lookup.js and ./device-dto.js (grep import lines)

**Done when** — src/application/connect-device.ts exists with its test file passing, and Remote Device fakes work through lookup and at least one screen, UI and app use case. Every check under How to verify passes its bar.

**Depends on** — add-remote-device-domain-model

**Guards**
- g2: application imports only src/domain, ./device-lookup.js and ./device-dto.js. It uses the DeviceConnector domain port and never Adb.
- g5: ends with npm run check green. The optional DTO key keeps list-devices, tool-definitions and shutdown-device assertions valid.
- The device arguments stay z.string() and the Boot port refactoring is not folded in, per the recorded decisions.

<details><summary>Reference — full rubric</summary>

**ConnectDevice returns what an agent sees and rejects bad input first** (`connect-use-case-agent-visible-results`, minScore 7) — Derived from Testing Decisions: tests drive the use case with fakes and assert Tool-visible results, not internal calls. Covers stories 20-22. Scale: 10 = every connect outcome asserted by result/error code/hint; 8 = same; below 7 = outcome asserted only via call counts. Security: validation before the port stays here as a separate guard.
- Pass: connect-device.test.ts has cases: success (result has name and address host:port), idempotent second call returns the same Device, invalid host and invalid port each reject with INVALID_ARGUMENT, unreachable and timeout errors pass through with their original code and hint; The invalid-input tests assert the fake DeviceConnector was never invoked with the bad value; The success DTO equals toDeviceDto of the connector result and includes remote: true
- Failure examples: Host and port forwarded to the connector before parsing, so the test for invalid input only checks the error after an adb call; Plausible: the unreachable error is caught and rewrapped as a generic error, losing DEVICE_UNREACHABLE and its hint; Idempotent test calls twice but the fake returns different objects, so duplicate detection is never checked

**DTO exposes remote only for Remote Devices** (`remote-key-omitted-for-local`, minScore 7) — DeviceDto gains an optional remote key set only for remote Devices so each local assertion stays valid (stories 24, 44). Scale: 10 = list and status outputs show remote for remote Devices and omit the key for local; 8 = same; below 7 = key present as false or undefined on local.
- Pass: toDeviceDto of a local Device has no 'remote' own property (assert with toEqual on a literal without it, or Object.keys); A list-devices test with one local and one remote Device shows remote: true only on the remote entry; Existing list-devices, tool-definitions and shutdown-device tests pass with no assertion edits
- Failure examples: remote: false emitted for local Devices, breaking toEqual in older tests; Plausible: key set to undefined, which toEqual tolerates but JSON consumers and toStrictEqual see; Status output uses a separate mapper that omits the flag

**Remote Devices resolve by Name or Address and reach screen, UI and app use cases** (`remote-device-through-lookup-and-tools`, minScore 7) — Derived from stories 25-28 and Testing Decisions: lookup finds a Remote Device by Name and Address, with and without the Booted requirement, and at least one screen, UI and app use case succeed against it. Scale: 10 = all combinations asserted; 8 = all required cases; below 7 = a lookup mode or tool kind missing.
- Pass: device-lookup.test.ts has Remote Device cases: found by Name, found by Address, found with Booted required, found without it, and a Remote Device with no Name found by Address; A test runs take-screenshot against a fake catalog holding only a Remote Device and gets a successful result; A test runs one UI use case (e.g. tap or ui-dump) and launch-app against the same kind of fake and each succeeds; A lookup for an unknown address still raises the existing not-found error
- Failure examples: Only lookup tests were added; no screen/UI/app use case is exercised with a remote fake; Plausible: Booted-required lookup is tested only with a Name, so a nameless Remote Device failing the Booted path goes unnoticed; The fake Remote Device is given a name, so the undeterminable-Name case is never tested

**Use case depends only on the domain port** (`application-layer-purity`, minScore 7) — ConnectDevice sits in the application layer and must not depend on Adb or infrastructure. Scale: 10 = only domain, device-lookup and device-dto imports; 8 = same; below 7 = any infrastructure type used.
- Pass: connect-device.ts imports only from src/domain, ./device-lookup.js and ./device-dto.js (grep import lines); Its constructor takes a DeviceConnector (domain port) and the test passes a hand-written fake implementing that interface; No device argument type is changed from z.string() and no Boot port refactor appears in the diff
- Failure examples: Use case imports AndroidDeviceConnector for convenience; Plausible: use case reads the in-memory network set directly to check idempotency; Boot port refactor slipped into the diff

Healer hint: Likely failure is emitting remote:false for local Devices or lacking a nameless-Remote-Device lookup test; fix by setting the key conditionally and adding the Address-only case.
</details>

### Phase 6 — Refuse boot and shutdown for Remote Devices
Technical ID: refuse-remote-device-boot-and-shutdown · Device Automation · application · small

**Goal** — Make device_boot and device_shutdown refuse a Remote Device with a code, message and hint pointing at the Docker docs. boot-device.test.ts and shutdown-device.test.ts contain passing tests that a Remote Device is refused with DEVICE_NOT_MANAGED and zero port calls.

**Why** — A Remote Device's lifecycle is owned by Docker, so the server must never start or stop it. The refusal lives in the use cases, before any port call, so no adapter can act on a Remote Device. Local boot and shutdown behavior must stay exactly the same.

**Changes**
- Add the DEVICE_NOT_MANAGED error code (first emitter), update the ErrorCode union and its header comment, and check for any list pin in tool-result.test.ts.
- In BootDevice.execute, right after lookUpDevice, throw a DomainError for a remote Device with a hint to see docker/README.md. This must happen before the running-address shortcut and before any booter call.
- In ShutdownDevice.execute, do the same refusal before the 'not running' early return and before the stopper call.
- Add tests with Remote Device fakes asserting the error code and hint, and zero booter and stopper calls. Leave the local boot and shutdown tests unchanged.
- Record the refinement in the decisions: explicit device_shutdown does not apply to Remote Devices, and local behavior is unchanged.

**Files / areas**
- src/application/boot-device.ts
- src/application/shutdown-device.ts
- src/application/boot-device.test.ts
- src/application/shutdown-device.test.ts
- src/domain/shared/errors.ts

**How to verify**
- Remote boot and shutdown are refused before any shortcut or port call: boot-device.test.ts: a Booted Remote Device (which would normally hit the running-address shortcut) is refused with DEVICE_NOT_MANAGED, and the fake booter call count is 0
- Local boot and shutdown are untouched: git diff of boot-device.test.ts and shutdown-device.test.ts shows only added test cases; no existing assertion line is modified or removed
- DEVICE_NOT_MANAGED is a complete, pinned error code: DEVICE_NOT_MANAGED appears in the ErrorCode union and header comment in src/domain/shared/errors.ts

**Done when** — boot-device.test.ts and shutdown-device.test.ts contain passing tests that a Remote Device is refused with DEVICE_NOT_MANAGED and zero port calls. Every check under How to verify passes its bar.

**Depends on** — add-remote-device-domain-model

**Guards**
- g1: the DEVICE_NOT_MANAGED addition in src/domain/shared/errors.ts is one string-literal union member and a comment; no imports are added.
- g2: use cases import only domain helpers.
- g5: ends with npm run check green. The existing local boot and shutdown tests pass unmodified.
- The refusal is in the use cases and not in the adapters, per the binding decision. EmulatorProcessRegistry and exit cleanup are untouched.

<details><summary>Reference — full rubric</summary>

**Remote boot and shutdown are refused before any shortcut or port call** (`refusal-before-any-side-effect`, minScore 7) — Derived from stories 29-31: boot and shutdown of a Remote Device return an error stating Docker owns the lifecycle, with a hint. The refusal must precede all shortcuts and port calls. Scale: 10 = both flows, both Running states, zero port calls; 8 = same; below 7 = a path reaches the booter or stopper.
- Pass: boot-device.test.ts: a Booted Remote Device (which would normally hit the running-address shortcut) is refused with DEVICE_NOT_MANAGED, and the fake booter call count is 0; shutdown-device.test.ts: a Running Remote Device is refused with DEVICE_NOT_MANAGED and the fake stopper call count is 0; shutdown-device.test.ts: a Remote Device that is not running is also refused (not the 'not running' early return) with zero stopper calls; The error hint in both flows contains 'docker/README.md'; Both messages say the Device is not managed by this server and its lifecycle belongs to its container
- Failure examples: Refusal added after the running-address shortcut, so a booted Remote Device returns success from boot; Plausible: shutdown refusal added after the 'not running' early return, so an offline Remote Device returns a quiet no-op instead of an error; Test asserts only the error code and not the zero-call counts

**Local boot and shutdown are untouched** (`local-behavior-unchanged`, minScore 8) — Derived from story 44: existing local behavior does not regress. Scale: 10 = local tests pass byte-for-byte unmodified plus a case that a local Device with remote unset still boots; 8 = unmodified local tests; below 7 = a local test was edited to pass.
- Pass: git diff of boot-device.test.ts and shutdown-device.test.ts shows only added test cases; no existing assertion line is modified or removed; The local boot 'call device_boot' hint text and its test are unchanged; EmulatorProcessRegistry and exit-cleanup code files have an empty diff
- Failure examples: Existing local test fake gained remote: false to make a changed guard pass; Plausible: guard written as device.remote !== undefined, so a local Device with explicit remote false is refused; Edit to the registry to track remote Devices

**DEVICE_NOT_MANAGED is a complete, pinned error code** (`device-not-managed-error-code`, minScore 7) — The new error code is added consistently where first emitted, in the domain without new imports. Scale: 10 = union, comment, and any pinned list agree; 8 = same; below 7 = pin test fails or comment stale.
- Pass: DEVICE_NOT_MANAGED appears in the ErrorCode union and header comment in src/domain/shared/errors.ts; tool-result.test.ts and any error-code list pin pass with the code present; The errors.ts diff adds no import lines
- Failure examples: Code added to the union but a test that enumerates all codes is left failing; Plausible: refusal thrown as INVALID_ARGUMENT, reusing an existing code the agent cannot tell apart from bad input; Header comment not updated

Healer hint: Most likely failure is the guard placed after the running/not-running early return; move the remote check to immediately after lookUpDevice in both use cases.
</details>

### Phase 7 — Add device_connect Tool
Technical ID: add-device-connect-tool · Device Automation · interface · small

**Goal** — Expose ConnectDevice as the 23rd Tool, device_connect, in a new group file spread last in main.ts. src/interface/mcp/connect-tools.ts exists, and tool-definitions.test.ts passes pinning device_connect as the 23rd Tool.

**Why** — This is the entry point agents use: device_connect(host, port) connects to a Docker emulator and returns the Device with its Name and Address. Following the project convention, a new Tool gets a new group file instead of editing existing Tool files, and the pinned Tool list test must grow by one.

**Changes**
- Create connect-tools.ts exporting a ConnectToolUseCases interface and a factory that returns one ToolDefinition, device_connect, with required string host and a port argument. Write a CONNECT_DESCRIPTION that includes the host and port *_RULE strings and says only explicitly connected Devices are driven, and that the Device then works with every screen, UI and app Tool.
- In main.ts, construct ConnectDevice with the AndroidDeviceConnector and spread connectTools last in createServer. Leave device-tools.ts unedited.
- In tool-definitions.test.ts, retitle the pin 'twenty-three Tools' and append device_connect to the ordered list. Add a connect fake to realDefinitions and a required-argument pin and a description-keyword pin.
- If SERVER_INSTRUCTIONS names device_connect, keep it within the 1500-character cap.

**Files / areas**
- src/interface/mcp/connect-tools.ts
- src/interface/mcp/tool-definitions.test.ts
- src/interface/main.ts

**How to verify**
- device_connect is registered last as the 23rd Tool with a required-argument schema: tool-definitions.test.ts is titled for twenty-three Tools and its ordered name list ends with device_connect
- Tool description carries the validation rules and scope an agent needs: The description string includes the exported HOST_RULE and PORT_RULE text verbatim (assert with toContain on the constants)
- Connect failures reach the agent as Tool Results and nothing hits stdout: A definition-level test calls device_connect with a fake use case that throws DEVICE_UNREACHABLE and asserts isError with that code and a hint in the result
- Interface wires infrastructure without leaking it into Tool code: connect-tools.ts exports ConnectToolUseCases and imports no file from src/infrastructure (grep)

**Done when** — src/interface/mcp/connect-tools.ts exists, and tool-definitions.test.ts passes pinning device_connect as the 23rd Tool. Every check under How to verify passes its bar.

**Depends on** — add-connect-device-use-case, add-adb-connect-and-network-listing, add-catalog-remote-device-listing

**Guards**
- g3: interface may import infrastructure. Infrastructure does not import interface.
- g4: no stdout output. Errors flow through runTool as Tool Results.
- g5: ends with npm run check green.

<details><summary>Reference — full rubric</summary>

**device_connect is registered last as the 23rd Tool with a required-argument schema** (`tool-registered-and-pinned`, minScore 7) — Derived from Testing Decisions (Tool definition test extended so the new Tool is registered with its schema and description; stories 19, 22). Scale: 10 = ordered pin, schema pin and description pin all present; 8 = same; below 7 = any pin missing.
- Pass: tool-definitions.test.ts is titled for twenty-three Tools and its ordered name list ends with device_connect; A schema test asserts host is a required string and port is present, and a call without host is rejected by the schema; connectTools is spread last in createServer in main.ts and device-tools.ts has an empty git diff; If SERVER_INSTRUCTIONS mentions device_connect, its length is within the 1500-character cap (a test or `node -e` length check)
- Failure examples: device_connect appended in the middle of the list so the ordered pin was edited rather than extended; Plausible: port declared as optional, so the schema accepts a call with no port; SERVER_INSTRUCTIONS edit pushes it to 1510 characters

**Tool description carries the validation rules and scope an agent needs** (`description-states-rules-and-scope`, minScore 7) — The agent reads the description to supply safe, valid input and to know scope (stories 19-21, 26-28). Scale: 10 = HOST_RULE and PORT_RULE text, explicit-only scope, and Tool compatibility all present; 8 = same; below 7 = a rule missing.
- Pass: The description string includes the exported HOST_RULE and PORT_RULE text verbatim (assert with toContain on the constants); The description says only explicitly connected Devices are driven and that the Device then works with the screen, UI and app Tools; A description-keyword test asserts these phrases; The description says boot and shutdown do not apply to a connected Remote Device
- Failure examples: Description hard-codes its own copy of the rules that drifts from HOST_RULE; Plausible: description says 'connects to any adb device', contradicting the explicit-registration policy; Boot/shutdown refusal is never mentioned, so agents retry device_boot on a Remote Device

**Connect failures reach the agent as Tool Results and nothing hits stdout** (`tool-result-errors-and-stdout-discipline`, minScore 7) — Errors from ConnectDevice flow through runTool as Tool Results with code, message and hint (story 21), and the interface adds no stdout output. Scale: 10 = invalid, unreachable and success all asserted through the real definition; 8 = same; below 7 = an error escapes as a thrown exception.
- Pass: A definition-level test calls device_connect with a fake use case that throws DEVICE_UNREACHABLE and asserts isError with that code and a hint in the result; A test with an invalid host asserts the INVALID_ARGUMENT result and a hint; A success test asserts the result contains the Device name and host:port address; connect-tools.ts and main.ts changes contain no console.log or process.stdout.write (grep)
- Failure examples: Handler awaits the use case outside runTool, so a DomainError becomes a protocol error; Plausible: success result returns only 'connected' text with no Name or Address; Debug console.log left in main.ts wiring

**Interface wires infrastructure without leaking it into Tool code** (`interface-layer-wiring`, minScore 7) — connect-tools.ts depends on a use-case interface, and only main.ts touches AndroidDeviceConnector. Scale: 10 = group file free of infrastructure imports; 8 = same; below 7 = Tool file imports Adb or the connector.
- Pass: connect-tools.ts exports ConnectToolUseCases and imports no file from src/infrastructure (grep); main.ts is the only file that constructs ConnectDevice with AndroidDeviceConnector; The pinned realDefinitions in the test uses a connect fake, not the real adapter
- Failure examples: Tool file imports AndroidDeviceConnector directly; Plausible: connect Tool added into secret-tools.ts or device-tools.ts instead of a new group file; Test constructs the real Adb with a real command runner

Healer hint: Likely failure is forgetting to extend the pinned Tool list or leaving port optional; update the ordered pin to twenty-three entries and make port a required argument in the schema.
</details>

## Discovery Findings
| Area | Finding | File | Implication |
|---|---|---|---|
| Device domain type | Device = RunningDevice / ShutDownDevice. RunningDevice has platform, type ('emulator'/'simulator'), name: DeviceId/undefined, address: DeviceId, state 'booted'/'offline'. ShutDownDevice has name and state 'shutdown', no address. isRunning is `'address' in device`. bootedAt and shutDown rebuild the object field by field, so a new field is dropped unless both are edited. No local/remote notion exists. | src/domain/device/device.ts:3-42 | Add an optional readonly remote/local property to RunningDevice only (a Remote Device is always Running); update bootedAt/shutDown to carry it; add an isRemote helper. Keep it optional so existing Device literals in tests stay valid. |
| DeviceId value object | DeviceId is a branded string validated by /^[A-Za-z0-9._:][A-Za-z0-9._:-]*$/. It already accepts 'host:5555' (device.test.ts asserts it). Rejects leading '-', whitespace, non-ASCII. One type serves both Name and Address (horizon 5 decision). Bracketed IPv6 does not pass. | src/domain/device/device-id.ts:3 | No DeviceId charset change. device_connect adds its own validated value objects (host, port) built into a DeviceId address. |
| Adb class | listEmulators() runs `adb devices -l`, parses rows, and filters row.serial.startsWith('emulator-') at adb.ts:33; returns {serial, adbState}. No connect method. shell/install/uninstall/execOut take a DeviceId and map `adb: device 'X' not found` to DEVICE_NOT_BOOTED with hint 'call device_boot and wait for it to return' (asserted in adb.test.ts). run() maps CommandNotFoundError to ADB_NOT_FOUND and rethrows the runner's COMMAND_TIMEOUT. parseAdbDevices is module-private. | src/infrastructure/android/adb.ts:13-145 | Add Adb.connect(host, port) running `adb connect host:port` and confirming by the device appearing in the listing, not by output text alone. Add a listing that surfaces a non-emulator serial only when in the explicitly connected set; emulator- rule unchanged otherwise. The 'call device_boot' hint is wrong for a Remote Device but is asserted for local; local text must not change. The connected set is server-local memory injected into Adb or the catalog. |
| Adb tests | adb.test.ts uses the real Adb over FakeCommandRunner (respondWith, respondWithSequence, runner.calls) and captured fixtures in src/infrastructure/android/__fixtures__. It is the only place asserting the listing filter and has a 'drops non-emulator serials' case (horizon 5: tests are replaced, not layered). | src/infrastructure/android/adb.test.ts:1-60 | Plan connect and network-listing tests as new describe blocks using FakeCommandRunner; connect-output fixtures are hand-written (no real capture possible on this Mac) and must be marked as such. The drop-non-emulator test stays valid because network devices appear only via the connected set. |
| Device catalog and AVD name | AndroidDeviceCatalog.listDevices() merges listRunning() (adb.listEmulators(), then resolveAvdName per row via adb.console(serial,['avd','name'])) with shut-down AVDs from `emulator -list-avds`. resolveAvdName returns undefined on nonzero exit or COMMAND_TIMEOUT. state is booted iff adbState==='device'. Device literal sets platform android, type emulator, no remote field. Class doc says physical devices are out of scope. DeviceCatalog port is just listDevices(). | src/infrastructure/android/android-device-catalog.ts:19-76 | `emu avd name` needs the emulator console, which a connected network Device may not expose. Add a branch for connected network serials: skip the console call; Name fallback chain is a getprop-style AVD property (e.g. ro.boot.qemu.avd_name, unproven, no capture) then Address. nameOrAddress already falls back to address. Update the doc comment and android-device-catalog.test.ts. |
| Device lookup and DTO | lookUpDevice matches device.name === id // (isRunning && device.address === id); throws DEVICE_NOT_FOUND. lookUpBootedDevice throws DEVICE_NOT_BOOTED with hint 'call device_boot first'. DeviceDto is {id, platform, name, state, type}; toDeviceDto sets id = address if running else name. All screen/UI/app use cases take catalogs plus lookUp*Device, so they gain Remote Device support from the catalog alone. | src/application/device-lookup.ts:7-27 | Lookup needs no edit if the catalog lists the Remote Device with a host:port Address. Edits: add a field to DeviceDto (omit it for local so existing toEqual assertions in list-devices, tool-definitions and shutdown-device tests still pass) and set it in toDeviceDto. The 'call device_boot first' hint is misleading for an offline Remote Device; decide explicitly. |
| Boot and shutdown use cases and adapters | BootDevice.execute: lookUpDevice, if running use address else booter.startEmulator(name), waitUntilBooted. ShutdownDevice.execute: lookUpDevice, returns the DTO if not running, COMMAND_FAILED if Name unknown, else stopper.shutDown. AndroidEmulatorStopper sends `adb emu kill`. EmulatorProcessRegistry is infrastructure-only and keyed by name/serial; exit-cleanup only calls registry.stopAll(), so it never touches a Remote Device. ADR 0001 keeps Booter and Stopper separate. | src/application/boot-device.ts:13-23 | Put the refusal in the use cases right after lookUpDevice, before any port call (shutdown refusal before the isRunning early return): throw DomainError with code, message and hint pointing at docker/README.md. No registry or exit-cleanup change. New tests assert zero booter/stopper calls. Do not fold in the separate Boot port and Ownership refactoring. |
| Error codes | ErrorCode is a union in src/domain/shared/errors.ts (ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, APP_INSTALL_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED, ELEMENT_NOT_FOUND, ELEMENT_NOT_UNIQUE, URL_NOT_HANDLED, SECRET_NOT_SET, WRONG_FOREGROUND_APP, FIELD_NOT_READY). Header says each Tool adds the codes it first emits. runTool in application/tool-result.ts builds the envelope. | src/domain/shared/errors.ts:1-30 | The connect phase (first emitter) adds a code such as DEVICE_UNREACHABLE; the boot/shutdown refusal uses its own code (e.g. DEVICE_NOT_MANAGED) added by the phase that first emits it, or reuses an existing one. Update the union, the header comment, and check tool-result.test.ts for a list pin. |
| Tool definition and registration | defineTool({name, description, inputShape, run}) in tool-definition.ts. Each group file exports a XToolUseCases interface and a factory returning ToolDefinition[], with a *_DESCRIPTION constant. main.ts builds Adb, one catalog const passed as [catalog] to every use case, then createServer([...deviceTools, ...appTools, ..., ...secretTools]); the newest group is spread last. Decisions (horizons 10 and 12): existing Tool files stay unchanged, each new Tool gets a new group file spread last. | src/interface/mcp/secret-tools.ts:1-32 | Put device_connect in a new group file (e.g. connect-tools.ts) spread last in main.ts; leave device-tools.ts unedited unless the user confirms editing the device_list/boot/shutdown descriptions (a sanctioned exception needing a recorded decision). |
| Tool count pins | tool-definitions.test.ts:124-147 pins 'lists the twenty-two Tools in the order agents see them' ending in ui_type_secret; realDefinitions() (lines 28-70) builds fakes and spreads every group factory. Per-tool required-argument and description-keyword pins sit at lines 150-200. server.test.ts does not pin the real Tool list. Server-instructions tests cap SERVER_INSTRUCTIONS at 1500 chars and require every mentioned Tool name to be registered. | src/interface/mcp/tool-definitions.test.ts:123-148 | There are already 22 Tools, so device_connect is the 23rd (the Stage 1 analysis was corrected). Update the title and ordered array, add a connect fake to realDefinitions, add a required-argument pin. Keep SERVER_INSTRUCTIONS within 1500 chars if it names device_connect. |
| Value-object validation pattern | Url is a branded string with regex ALLOWED and MAX_LENGTH, exports a URL_RULE string used in the Tool description and error hint, and Url.parse throws DomainError('INVALID_ARGUMENT', ..., hint). Tests use it.each accepted/rejected tables and a rejection() helper. | src/domain/url/url.ts:1-30 | Model the remote host and port the same way in src/domain/device: branded types, exported *_RULE strings used in the device_connect description, INVALID_ARGUMENT with a hint, a leading '-' guard, it.each tests. Domain must not import fs or child_process (g1). |
| Use-case test style | Application tests are co-located *.test.ts with hand-written fakes: a device(state) factory, catalog(devices) returning {listDevices}, and fake ports that record calls. Assertions use toEqual on DTOs and recorded calls, and expect DomainError code and hint. No fixtures and no fs in application tests (g2). | src/application/shutdown-device.test.ts:1-50 | ConnectDevice and the refusal tests use a fake DeviceConnector port and fake catalog. Exercise at least one screen Tool (take-screenshot), one UI Tool and one app Tool (launch-app) against a Remote Device fake. |
| guard g1: domain import purity | Domain files import only within src/domain; eslint blocks application/infrastructure/interface imports plus child_process and fs from src/domain. | eslint.config.js | Remote property, host/port value objects and the DeviceConnector port go in src/domain/device with no I/O; the connected set is infrastructure. |
| guard g2: application import purity | Application use cases import only src/domain and ./device-lookup.js and ./device-dto.js. | src/application/boot-device.ts:1-5 | ConnectDevice depends on a domain port, not Adb; the refusal uses only domain helpers. |
| guard g3: infrastructure to interface | Infrastructure must not import src/interface; Adb and adapters import from ../../domain and ../command only. | src/infrastructure/android/adb.ts:1-6 | The connected-set holder and connector adapter live in infrastructure/android and are wired only in src/interface/main.ts. |
| guard g4: console output | eslint forbids console output except console.error (stdout is the MCP channel). | src/interface/main.ts:140 | Do not log adb connect output to stdout; diagnostics go to stderr. |
| guard g5: npm run check | npm run check is tsc --noEmit && eslint . && vitest run. No CI, no hooks. | package.json | Every code phase ends with npm run check green. Docs and docker phases have no automated gate, so list manual evidence. |
| Existing decisions to reconcile | decisions.md: horizon 5 'Adb's listing returns emulators only (the emulator- filter is inside)'; horizon 5 one DeviceId type for Name and Address; Adb-owned policies are tested in Adb's tests only; horizons 2/3 ownership: server stops only emulators it started on exit, explicit device_shutdown may stop any running emulator; horizons 10/12 existing Tool files unchanged, new group file spread last; horizon 2 device arguments stay z.string(). docs/architecture-backlog.md 'Boot port and Ownership' is still scheduled and separate. | docs/roadmaps/emulator-mcp/decisions.md:17-63 | Record a new dated decision amending the horizon 5 filter to 'emulators plus explicitly connected network Devices', state that explicit device_shutdown does not apply to Remote Devices, keep z.string() for device arguments, do not fold in the Boot port refactoring. |
| GLOSSARY.md | Entries are '**Term**:' then a one-line definition then optional '_Avoid_:'. Device: 'An emulator or simulator an agent can act on...'; Address: 'The handle commands are sent to; a Device has one only while it is Running.'; Running; Booted; Ownership (line 44); Adb (line 48) 'knows which emulators it lists'. | GLOSSARY.md:7-49 | Add Remote Device and connect; amend Device, Address (adb serial or host:port), Running (a dropped Remote Device is no longer Running), Ownership (a Remote Device is never owned) and Adb. |
| Docs and smoke conventions | docs/ has adr/, roadmaps/, smoke/, agent-skills.md, architecture-backlog.md, emulator_mcp.md, onboarding-setup.md. No docker/ at repo root. Smoke files are named horizon-NN-<slug>-smoke.md with Date/AVD header, '## Method', '## Predictions' table, '## Results'. onboarding-setup.md section 7 'Create an Android emulator' is at line 207. skills/app-dataset/SKILL.md line 13 states the user signed in to Google once by hand; lines 45-53 cover ui_type_secret and the Google sign-in handover. | docs/smoke/horizon-26-ui-type-secret-smoke.md | Put the Dataset Emulator setup in docs/ (e.g. docs/dataset-emulator-setup.md) linked from onboarding-setup.md section 7 and skills/app-dataset/SKILL.md line 13. Create docker/ at repo root. The Docker smoke checklist goes in docs/smoke as horizon-27-docker-remote-device-smoke.md in the same layout, as a manual checklist. |
| .mcp.json hygiene | `git check-ignore -v .mcp.json` reports .gitignore:6:.mcp.json; `git ls-files .mcp.json` is empty: ignored and not tracked. | .gitignore:6 | Verification plus a docs sentence only; no code change. |

## Repo guards this plan works under
| What it enforces | When | Where | Phases |
|---|---|---|---|
| src/domain must not import application, infrastructure or interface code, nor child_process/fs (and node: variants) | on lint (npm run lint) | eslint.config.js | add-remote-device-domain-model, add-adb-connect-and-network-listing, refuse-remote-device-boot-and-shutdown |
| src/application must not import infrastructure or interface code, nor child_process/fs (and node: variants) | on lint (npm run lint) | eslint.config.js | add-connect-device-use-case, refuse-remote-device-boot-and-shutdown |
| src/infrastructure must not import from src/interface | on lint (npm run lint) | eslint.config.js | add-adb-connect-and-network-listing, add-catalog-remote-device-listing, add-device-connect-tool |
| no console output except console.error (stdout is the MCP stdio channel); type-aware typescript-eslint recommended rules | on lint (npm run lint) | eslint.config.js | add-adb-connect-and-network-listing, add-device-connect-tool |
| typecheck, lint and vitest must all pass; no CI, no git hooks, no Claude hooks exist in this repo | manual gate: npm run check | package.json scripts.check | document-dataset-emulator-setup, add-remote-device-domain-model, add-adb-connect-and-network-listing, add-catalog-remote-device-listing, add-connect-device-use-case, refuse-remote-device-boot-and-shutdown, add-device-connect-tool |

## Out of Scope
- iOS simulators — the server is Android-only for this work and the spec excludes them.
- Snapshot Tools in the server (save, load, a snapshot option on boot) — snapshots stay manual per the spec; Docker uses baseline plus overlay as its reset path.
- A clipboard read/write Tool, on-device helper app or custom keyboard — clipboard sharing is the emulator's own setting verified by a paste test; deferred unless a real need appears.
- Automating Google account creation, phone verification or CAPTCHA, and sending Google credentials through the server or credential Tool — security and policy; sign-in stays manual with paste.
- TOTP/*_TOTP support in ui_type_secret (the orphan 'horizon 27' decision) — a separate future horizon; this horizon neither implements nor contradicts it.
- Running many containers on a single Google account in parallel — account-flagging risk and shared device identity; one container per account first, documented as a warning only.
- Physical Android devices and automatic discovery of non-emulator adb devices — only explicitly registered Remote Devices are surfaced to keep stray devices out of listings.
- Configurable adb or emulator paths or adb server address — the server keeps using whichever adb server it already uses.
- Booting, stopping or otherwise managing container lifecycles from the server (no docker control Tool, no compose automation) — lifecycle belongs to Docker, which is why boot/shutdown are refused.
- Making Docker emulators performant on an Apple Silicon Mac, and a verified real Docker run on a Linux host from this machine — docs state it is a smoke test only; real Linux x86 verification is the user's manual step.
- Persisting the registered Remote Device set across server restarts, auto-reconnect, and disconnect/forget Tool — not asked for; an agent calls device_connect again.
- Automated tests for AVD creation, Google signup, snapshot/restore and the Docker files — they are manual by decision; only the connect/lookup/refusal/Name fallback/listing/Tool-registration tests are automated.
- Re-doing the .mcp.json git-ignore beyond verifying it — it already landed in a prior commit; revising vision.md, the stale next-horizon-brief, or compressing roadmap memory — out of this task's remit.
- Fixing unrelated open blockers from blockers.md (real-size apk timing, uninstall refusal text, monkey 137, artifacts_dir config) — not tied to Remote Devices.
- docker/ folder (container definition, compose file with one service per Device, README with read-only Baseline plus Overlay, reset procedure, one-container-per-account warning, Apple Silicon caveat): held for the next Planning Horizon — the 7-phase hard ceiling is reached by the connect slice. Cannot be verified on this Mac; the README must mark untested commands as untested.
- Docker remote-device smoke checklist docs/smoke/horizon-NN-docker-remote-device-smoke.md (container up, connect, screenshot, install an app, reset to baseline; records the real adb connect output and AVD property): needs docker/ and a Linux x86 KVM host (EXTERNAL), so it follows docker/ in the next horizon.
- GLOSSARY.md additions and amendments (Remote Device, connect, plus Device, Address, Running, Ownership, Adb): held for the next horizon — cheaper once docker/ settles the wording.
- Capture phase for adb connect output and the AVD name property: fails the needed-now gate; needs a reachable Docker adb endpoint that does not exist yet. Hand-written 'unproven, falls back to Address' rule covers this horizon.
- Boot port and Ownership refactoring from docs/architecture-backlog.md: separate scheduled work; the binding decision says not to fold it in.
- Persistence of the Remote Device set, auto-reconnect, and a disconnect/forget Tool: out of scope; an agent calls device_connect again after a server restart.
- TOTP support in ui_type_secret (orphan 'horizon 27' decision with no roadmap): out of scope; surfaced as unplanned.
- Changing the 'call device_boot first' hint for offline Remote Devices: wording-only, no capture of the real drop-off shape; revisit after the smoke run.

## Success Criteria
- Done and correct for this horizon means: (1) docs/dataset-emulator-setup.md gives a rebuildable Dataset Emulator setup (Play Store AVD, clipboard check, manual Google signup, Baseline as named snapshot plus cold archive, restore steps, secret warnings) and is linked from onboarding-setup.md section 7 and skills/app-dataset/SKILL.md; .mcp.json is confirmed ignored and untracked. (2) Remote Devices work through the application use-case seam with fakes and `npm run check` is green with no emulator: Device has a remote flag shown in device_list/device_status only for remote Devices; device_connect connects, confirms by the listing, is idempotent, and fails with DEVICE_UNREACHABLE plus hint; the listing surfaces only emulators and explicitly connected network serials; the Name falls back from an AVD property to the Address; lookup finds a Remote Device by Name or Address and screen, UI and app use cases succeed on one; boot and shutdown refuse a Remote Device with DEVICE_NOT_MANAGED and zero port calls; device_connect is the 23rd Tool, registered last, pinned in tool-definitions.test.ts. (3) Local emulator behavior and its tests are unchanged. NOT in this horizon (next horizon): docker/ folder, Docker smoke checklist, GLOSSARY.md updates, real captures of adb connect output and the AVD property.
- Document Dataset Emulator setup: docs/dataset-emulator-setup.md exists, is linked from onboarding-setup.md section 7 and skills/app-dataset/SKILL.md, and .mcp.json is confirmed untracked and ignored.
- Add Remote Device domain types: src/domain/device exports the remote flag, Host and Port value objects and the DeviceConnector port, with passing unit tests.
- Add Adb connect and network listing: Adb.connect and the widened listing exist, and AndroidDeviceConnector passes its Adb tests over FakeCommandRunner.
- Add Remote Device listing with Name fallback: android-device-catalog.test.ts passes cases proving a connected network serial is listed as a remote Device, with a Name from the property or falling back to the Address.
- Add use case to connect a Device: src/application/connect-device.ts exists with its test file passing, and Remote Device fakes work through lookup and at least one screen, UI and app use case.
- Refuse boot and shutdown for Remote Devices: boot-device.test.ts and shutdown-device.test.ts contain passing tests that a Remote Device is refused with DEVICE_NOT_MANAGED and zero port calls.
- Add device_connect Tool: src/interface/mcp/connect-tools.ts exists, and tool-definitions.test.ts passes pinning device_connect as the 23rd Tool.

## Alignment Preview
The user reviewed the 7-phase preview and chose "Build it as is". Concerns critique call skipped to save cost. Mechanical fixes before the gate: renamed the use-case phase to a plain phrase, added g1 guard notes to the two phases that edit errors.ts, made the Tool phase also depend on the catalog phase. Phases 3, 5 and 6 (ids add-adb-connect-and-network-listing, add-connect-device-use-case, refuse-remote-device-boot-and-shutdown) are larger than the one-deliverable heuristic prefers; accepted.

## Quality Gate
Path: full, one critic pass. Critic: 1 major (success-coverage: successCriteria[0] still demanded the deferred docker/, smoke and glossary work) and 10 minor. Healed by the orchestrator directly (no healer call): successCriteria[0] rewritten to the delivered slice; phase 4 now names how the catalog gets the connected set and lists main.ts and adb.test.ts; phase 3 records the filter-amendment decision; phase 1 boundedContext set to Device Automation; Tool phase inputs name all three dependencies; duplicate deferred entries removed. Accepted debt: phase 3 is large (6 files); the optional concerns call and blocker verification were not run (no blockers). The healed roadmap was not re-scored.

## Cost
PLAN made 6 Agent calls against a budget of 8–10: Stage 1, Discovery, Stage 3, Stage 3.5, Stage 4 and the critic. The concerns call, blocker verification and healer were not run. No stage overran.

## Full analysis
**Domain shape:** business — The objective is about the Device Automation domain's own concepts and rules (Device, Address, Running, Booted, Device lookup, a new Remote Device variant with a lifecycle-ownership rule and Tool Results), which the project's vision and horizon-1 decision classify as business with one bounded context; the docs and Docker parts are supporting artifacts, not a separate domain.

| Term | Meaning |
|---|---|
| Dataset Emulator | The one dedicated, local Play Store AVD, signed in to a dedicated Google account, prepared for building the Mobbin-style dataset; not the existing test AVD. |
| Baseline | The saved known-good state of the Dataset Emulator, kept both as a named emulator snapshot and as a cold archive copy of the AVD; in Docker it is the read-only signed-in AVD each container starts from. |
| Remote Device | A Device reached over the network (for example a Docker emulator), registered through device_connect, whose lifecycle is owned elsewhere so the server never boots or shuts it down. |
| Device | The existing glossary term: a stable Name plus an Address present only while Running; gains a local-or-remote property, and a Remote Device's Address is host:port. |
| Address | The existing glossary term for how a Running Device is reached; for a Remote Device it is host and port, and it is the fallback identity when the Name cannot be determined. |
| device_connect | The new Tool that asks the adb server to connect to host:port, confirms the Device is listed and Running, and registers it as a Remote Device; idempotent, with errors carrying code, message and hint. |
| Device lookup | The existing application-layer find-a-Device and find-a-Booted-Device by Name or Address, which must now also find Remote Devices. |
| Overlay | The per-container copy-on-write layer on top of the read-only Baseline in Docker; resetting a container means discarding its overlay. |

**Assumptions**
- The spec is authoritative for scope, decisions, testing and out-of-scope; no scoping questions are reopened, and this is an existing system at production quality.
- Input: existing Adb, device catalog, Device lookup, Booter/Stopper, tool-definitions and server tests, GLOSSARY.md, docs/smoke format, and the spec. Output: the items in successDefinition. Failure: unreachable host, timeout and refused lifecycle all return Tool Result errors with code, message and hint; nothing crashes or stack-traces to the agent.
- Part 1 and docker/ are manual/documentation deliverables: there is no automated test of AVD creation, Google signup, snapshots, restore or Docker files; the horizon records manual evidence the way earlier horizons recorded smoke runs, and the user performs the real Google signup and the real Docker run on a Linux host.
- The git-ignore of .mcp.json already landed (commit 43e107e 'git ignore mcp' and .gitignore lists .mcp.json); this horizon only verifies it is untracked and the docs say so, rather than redoing it.
- The Remote Device flag is a property of the Device (domain), set only for Devices registered through device_connect; the connect step lives in infrastructure (Adb.connect using the existing adb path and server) and the registered-remote set is server-local in-memory state, not persisted across server restarts, so an agent calls device_connect again after a restart.
- A single bounded context (Device Automation) and the existing four layers are kept, per horizon-1 decision; the work is business-shaped and delivered as one-to-two-phase slices consistent with earlier horizons (probably docs for Part 1, connect slice, remote behavior on lifecycle/lookup, docker/ with docs and glossary and smoke checklist), likely a full-path horizon of about 5 phases.
- New error codes follow the first-emitter rule: a code such as one for 'not managed by this server' or 'unreachable' is added only by the phase that first emits it, and COMMAND_FAILED/COMMAND_TIMEOUT are reused where no distinct shape exists; exact names are a planning decision, not fixed here.
- Docker real-run evidence is not obtainable on the Apple Silicon Mac; the Docker files are verified by review plus a smoke checklist the user runs later, and this horizon does not claim a verified Docker run unless the user supplies one.
- The spec's 'Remote Device with undeterminable Name' means the Name property read (AVD name via a getprop-style fallback) fails or is empty; the Address is then the identity and Tools show it in `name`, matching the horizon-5 unknown-Name behavior.

**Risks**
- Decision conflict (kept, not reopened): horizon-5 decision says Adb's listing returns emulators only with the `emulator-` filter inside Adb, and horizon-5 says Adb covers adb only with no port or fake. The spec requires registered network Devices to be listed; the planner must amend the listing/filter in place (a recorded amendment decision) rather than drop the filter, so physical phones and stray adb devices stay out.
- Decision tension: many horizons carry the convention 'existing Tool files stay unchanged / new group file spread last in main.ts'. This horizon must edit device-lookup, device-tools/boot/shutdown use cases and the Catalog, and the tool-definitions pin test; the new Tool should still go in a new group file, and the necessary edits to shared files must be named as sanctioned changes.
- Decision tension: horizon-2/3 ownership decisions ('emulators it did not start are never touched; explicit device_shutdown may stop any running emulator the agent names') are contradicted by the new rule that shutdown of a Remote Device is refused; this must be recorded as a refinement limited to Remote Devices, with local shutdown behavior byte-for-byte unchanged.
- Decision tension: horizon-5 'Device Name is stable identity, Address present only while Running' and 'name === id sentinel is gone' — a Remote Device's Address is host:port and is the only identity when its Name is unreadable; Adb's DeviceId charset (letters, digits, . _ : -) must accept host:port and any hostname/IP form, and DeviceId has no length limit; Adb serial matching and Screenshot file names (non-allowed characters become _) must still behave with a colon address.
- Orphan decision: decisions.md has a line labelled 'horizon 27' (TOTP is a mode of ui_type_secret: a *_TOTP env var is a seed and the Tool types the current RFC 6238 code, no second Tool) although no horizon 27 roadmap exists. This horizon must not contradict it: no TOTP Tool is added, the credential Tool stays per-app scoped, and Google sign-in stays manual. Surface this entry as unplanned so it is not silently treated as delivered; also note the spec's Further Notes ('credential Tool is tied to per-app env vars') is consistent with it.
- The mid-boot, device-not-running and offline adb error shapes (exit 20, 'device not found', 'device offline') were captured only for local emulator serials; for host:port serials the `adb: device 'host:port' not found` text may differ or a dropped connection may show 'offline' or 'connecting', so Remote Device drop-off and mid-boot behavior may not match the parser and has no real capture; tests with fakes cannot prove it. Mitigation: capture or state it as unproven in the smoke checklist, per the project's captures-before-code rule.
- The Name fallback property (a property the Device reports about its AVD, such as ro.boot.qemu.avd_name) and `adb connect` output/exit shapes (already connected, cannot connect, refused, timeout) have no captures; building a parser on assumed text is the project's recurring failure mode. Mitigation: a short capture phase on a reachable adb endpoint, or an explicit 'unproven, falls back to Address' rule; success must be confirmed by the device appearing in `adb devices` rather than by connect's text alone.
- Docker/emulator-in-container specifics (KVM access, image base, headless flags, adb port exposure, overlay via qemu-img backing files or -read-only AVD flags, snapshot fidelity, a copied AVD keeping device identity) are not verifiable on this Mac and may be wrong on first real run; the README could mislead if it states untested commands as fact. Mitigation: mark untested sections clearly and keep the manual smoke checklist as the acceptance step.
- Security: the connect Tool takes agent-supplied host and port that reach a command line; they must be validated by value objects (strict host/IP and port-range whitelist, no option-like leading '-', no shell characters) and passed as an argument array via Adb, with a COMMAND_TIMEOUT on connect; an unrestricted host lets an agent point adb at arbitrary network targets, so the Tool description and docs should state that only explicitly connected Devices are driven.
- Account and secret risks: Google credentials must never pass through the server, chat, tool output, committed config or docs examples; screenshots/ui_dump after typing a secret can show it unmasked; running several containers on one Google account may get it flagged; a lost phone-verified account is unrecoverable if the cold copy and snapshot are not both made. The docs must carry these warnings and the 'verify Play Store install before snapshotting' gate.
- A Remote Device that disappears while a Tool runs, or an adb server that is not the one the Docker device was connected through, yields confusing DEVICE_NOT_FOUND; also device_list now depends on prior connect state kept in server memory, so server restarts silently drop Remote Devices from listings.
- Scope creep: the spec sits at the edge of a single horizon (docs-heavy Part 1, a Tool slice, lifecycle refusals, a docker folder, glossary and smoke); packing it into one 3-5 phase horizon may produce oversize phases (a phase with 3+ artifacts). If so the docker/ folder or the smoke/glossary work must be split or deferred rather than bundled.
- The next-horizon-brief.md is stale (horizon 21) and must not be used for scope; the vision does not mention dataset use or remote devices, so this horizon is a spec-driven extension rather than a vision slice and no vision rewrite is allowed here.
- Regression risk on local behavior: changes to device listing, lookup and Name resolution touch every Tool's entry path; existing tests (list, lookup, boot, shutdown, screenshot, app Tools) must pass unchanged in assertions, and the status/list JSON shape gains a field (local/remote) that existing tests or server pins may assert byte-for-byte.
