# Horizon 11 — Android set_permission Tool

_A "horizon" is one bounded slice of the project plan; a "phase" is one reviewable piece of work inside it._

## 🎯 What are we trying to achieve?

Add `set_permission` as the twelfth Tool (one operation an AI agent can call on the server): the agent grants or revokes one Android permission for one app on a booted emulator. The permission name is checked against a strict allowed shape before any command is built, every device outcome becomes a short classified error, and the Tool is proven on a real emulator against a new variant of our test app that declares `android.permission.CAMERA`.

## 🧠 Why does this change need to happen?

Horizon 10 recorded what `pm grant` / `pm revoke` really print and deferred the Tool for two reasons: characters like `; & |` and newline in the permission text make the device run a different command, and granting a permission the app does not declare exits 0 silently. This horizon answers both — a strict Permission Name whitelist (never an escaper), and honest wording that success means *the device accepted the command*, not *the permission is now granted*. The existing test app declares no permission, so a real grant cannot be observed on it; a new variant fixes that.

## At a glance

- **Phases:** 5
- **Complexity:** Medium — two phases need a real emulator; the code slice copies a shipped pattern
- **Main risk:** a grant of an undeclared permission looks identical to a real grant, so the Tool, its description and the smoke record must never claim more than "accepted"
- **Quality target:** `npm run check` green with no emulator; full real-emulator smoke record; no existing Tool code, `adb.ts` or fixture changed
- **Testing focus:** one reject case per shell-active character class; fixture-traceable parser rules; no stack trace in any message; raw, honest device evidence; emulator left as found

## Order of work

```
Phase 1 — Add test app variant declaring a Runtime Permission
        ↓  (the recordings need the new test app installed)
Phase 2 — Record missing pm grant and revoke outputs
        ↓  (needs the baseline snapshot taken in Phase 1; independent of Phase 2)
Phase 3 — Add Permission Name and Set Permission use case
        ↓  (implements the port from Phase 3 against the recordings from Phase 2)
Phase 4 — Add Android adapter running pm grant and revoke
        ↓  (exposes the use case and adapter as a Tool and proves them on the emulator)
Phase 5 — Add set_permission Tool and record emulator smoke run
```

```mermaid
graph TD
  p0["Add test app variant declaring a Runtime Permission (test-app-permission-variant)"]
  p1["Record missing pm grant and revoke outputs (permission-captures)"]
  p2["Add Permission Name and Set Permission use case (set-permission-use-case)"]
  p3["Add Android adapter running pm grant and revoke (android-permission-setter)"]
  p4["Add set_permission Tool and record emulator smoke run (set-permission-tool-and-smoke)"]
  p0 --> p1
  p0 --> p2
  p2 --> p3
  p1 --> p3
  p3 --> p4
  p2 --> p4
  p0 --> p4
```

### Phase 1 — Add test app variant declaring a Runtime Permission

Technical ID: `test-app-permission-variant` · Device Automation · cross-cutting · small blast radius

**Goal** — Give the project an installable test app that declares one Runtime Permission (an Android permission an app lists in its manifest and that the device allows to be granted or revoked while the app is installed), so a real grant can later be proven on a real emulator. tools/test-apk/build.sh gains a third variant, `--with-permission`, producing package com.example.testapp.permission that declares android.permission.CAMERA. Deliverable: `tools/test-apk/build.sh --with-permission` produces a signed build/test-app-permission.apk (package com.example.testapp.permission) whose `aapt2 dump permissions` output lists android.permission.CAMERA, with the default and --no-launcher manifests byte-identical to before.

**Why** — The existing test app declares no permission, and granting an undeclared permission on Android exits 0 without doing anything, so there is currently no app on which a successful grant can be observed. The user chose a new test-app variant (not a system app) as the proof target. This phase also takes the 'before' snapshot of the repository that every later 'this file was not changed' check compares against.

**Changes**

- FIRST STEP, before any edit: create the git ref refs/baselines/horizon-11 capturing the current working tree (including the already-uncommitted docs/roadmaps changes and untracked files) with the temporary-index recipe used for refs/baselines/horizon-10: point GIT_INDEX_FILE at a throwaway file, `git read-tree HEAD`, `git add -A`, `git write-tree`, `git commit-tree`, `git update-ref refs/baselines/horizon-11 <commit>`. Do not use git stash, reset or clean. Confirm `git status --short` is identical before and after.
- Before editing build.sh, run `build.sh` and `build.sh --no-launcher` and record the sha256 of each work-copy manifest (build/work-testapp/AndroidManifest.xml, build/work-nolauncher/AndroidManifest.xml) for the later comparison.
- Add one `case` arm to build.sh: `--with-permission` -> package com.example.testapp.permission, output build/test-app-permission.apk, a new flag variable (e.g. add_permission=1) that is 0 in the two existing arms. Preview defaults the user confirms: flag name `--with-permission`, package com.example.testapp.permission, permission android.permission.CAMERA.
- When the flag is set, insert `<uses-permission android:name="android.permission.CAMERA" />` before `<application` in the WORK COPY of the manifest only (build/work-permission/), leaving the AndroidManifest.xml template and the other two variants' work copies untouched. No Java, resource or aapt2 flag change.
- Update the usage string to `usage: build.sh [--no-launcher|--with-permission]` and add the third variant to README.md (package id, output file, the one declared permission, and that the permission is NOT granted at install).
- Verify by hand (this directory is outside `npm run check`): all three variants build and pass `apksigner verify`; `aapt2 dump permissions build/test-app-permission.apk` lists android.permission.CAMERA and the other two APKs list none; the two recorded manifest sha256 values are unchanged; `git status --short` shows no .apk or keystore.
- Add a GLOSSARY.md entry for **Runtime Permission** in the existing three-line form (term, one-sentence definition, `_Avoid_:` line).
- Do not add a text field, URL intent filter or any other feature to the variant.

**Files / areas**

- tools/test-apk/build.sh
- tools/test-apk/README.md
- GLOSSARY.md
- refs/baselines/horizon-11 (git ref, not a file)

**How to verify**

- **Baseline ref captures the true starting tree** — `git rev-parse refs/baselines/horizon-11` resolves, and `git diff refs/baselines/horizon-11 -- tools/test-apk/build.sh` shows the new `--with-permission` arm as an addition, proving the ref predates the edit.
- **Default and --no-launcher builds are unaffected** — sha256 of build/work-testapp/AndroidManifest.xml and build/work-nolauncher/AndroidManifest.xml, recorded before the edit, equals the value after rebuilding with the edited build.sh.
- **New variant is a minimal, provable grant target** — `aapt2 dump permissions build/test-app-permission.apk` shows package com.example.testapp.permission and exactly one uses-permission, android.permission.CAMERA.
- **README, usage, glossary and git state match what was built** — `build.sh --bogus` prints `usage: build.sh [--no-launcher|--with-permission]` and exits non-zero.

**Done when** — `tools/test-apk/build.sh --with-permission` produces a signed build/test-app-permission.apk (package com.example.testapp.permission) whose `aapt2 dump permissions` output lists android.permission.CAMERA, with the default and --no-launcher manifests byte-identical to before. And every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**

- g4: no TypeScript is touched; tools/test-apk holds only .sh/.xml/.md/.java files that lint, tsc and Vitest do not read, so acceptance is the explicit manual command set listed in changes.

**Rollback** — Revert build.sh and README.md to refs/baselines/horizon-11 and delete build/work-permission and build/test-app-permission.apk (both git-ignored). The baseline ref itself can stay.

<details><summary>Reference — full rubric</summary>

**Baseline ref captures the true starting tree** (`baseline-ref-fidelity`, minScore 7)

refs/baselines/horizon-11 must be created before any edit and hold the whole working tree, including uncommitted and untracked files, without disturbing it (8 = ref correct and git status unchanged; 10 = the before/after `git status --short` output is also recorded as proof).

Pass criteria:
- `git rev-parse refs/baselines/horizon-11` resolves, and `git diff refs/baselines/horizon-11 -- tools/test-apk/build.sh` shows the new `--with-permission` arm as an addition, proving the ref predates the edit.
- `git ls-tree -r refs/baselines/horizon-11 --name-only` lists the untracked docs/roadmaps/.tmp and docs/roadmaps/emulator-mcp/archive files and the modified discoveries.md.
- `git status --short` after creating the ref matches the status before it, and `git stash list` and the reflog show no stash, reset or clean.

Failure examples:
- The ref is made with a plain `git commit-tree` of HEAD's tree, so untracked and modified files are missing and later 'unchanged' checks report false differences.
- The ref is created after build.sh was already edited, so the diff for build.sh comes back empty.
- The real index is used instead of a throwaway GIT_INDEX_FILE, leaving files staged that were not staged before.

**Default and --no-launcher builds are unaffected** (`existing-variants-byte-identical`, minScore 8)

The two existing variants must build exactly as before the change (8 = both work-copy manifest sha256 values match the pre-edit values and both APKs verify; 10 = the before and after hashes are both written down side by side).

Pass criteria:
- sha256 of build/work-testapp/AndroidManifest.xml and build/work-nolauncher/AndroidManifest.xml, recorded before the edit, equals the value after rebuilding with the edited build.sh.
- `git diff refs/baselines/horizon-11 -- tools/test-apk/AndroidManifest.xml` is empty (the template itself is not edited).
- `aapt2 dump permissions` on build/test-app.apk and build/test-app-no-launcher.apk lists no android.permission.CAMERA.

Failure examples:
- The `<uses-permission>` line is added to the shared manifest template, so all three variants now declare CAMERA.
- The 'before' hashes were never recorded, so the comparison is made between two post-edit builds and proves nothing.
- The new flag variable is unset rather than 0 in the two old arms and `set -u` breaks the default build.

**New variant is a minimal, provable grant target** (`variant-declares-exactly-the-permission`, minScore 7)

`build.sh --with-permission` must yield a signed APK of package com.example.testapp.permission that declares android.permission.CAMERA and nothing else new (8 = all three checks below pass; 10 = the manifest diff between the default and permission work copies is exactly the one inserted line plus the package name).

Pass criteria:
- `aapt2 dump permissions build/test-app-permission.apk` shows package com.example.testapp.permission and exactly one uses-permission, android.permission.CAMERA.
- `apksigner verify build/test-app-permission.apk` exits 0.
- Diffing build/work-permission/AndroidManifest.xml against build/work-testapp/AndroidManifest.xml shows only the package name and the single `<uses-permission>` line placed before `<application`.

Failure examples:
- The sed insertion matches `<application` twice or lands inside the tag, producing a manifest aapt2 accepts but with the permission misplaced or duplicated.
- A text field or a VIEW intent filter is added to the variant 'for later Tools'.
- The variant reuses package com.example.testapp, so it overwrites the default app on install.

**README, usage, glossary and git state match what was built** (`docs-and-repo-hygiene`, minScore 7)

Written descriptions must state only what the build does and no binary may enter git (8 = README, usage string and glossary are accurate and git is clean of binaries; 10 = README also states the exact verification commands a reader can rerun).

Pass criteria:
- `build.sh --bogus` prints `usage: build.sh [--no-launcher|--with-permission]` and exits non-zero.
- tools/test-apk/README.md names the package id, the output file, the one declared permission, and says the permission is NOT granted at install.
- GLOSSARY.md has a Runtime Permission entry in the same three-line form (term, one-sentence definition, `_Avoid_:` line) as its neighbours.
- `git status --short` shows no .apk, keystore or build/ path.

Failure examples:
- README says the variant 'has the camera permission', which a reader takes to mean granted.
- The glossary entry is a multi-paragraph explanation with no `_Avoid_:` line.
- The usage string still lists only `--no-launcher`.

Healer hint: Most likely the pre-edit manifest hashes or the before/after git status were not recorded, so re-derive the 'before' side by building from refs/baselines/horizon-11 in a temporary checkout and record both values.

</details>

### Phase 2 — Record missing pm grant and revoke outputs

Technical ID: `permission-captures` · Device Automation · infrastructure · small blast radius

**Goal** — Record, from the real emulator (AVD Medium_Phone_API_36.1), the device outputs that the existing Captures do not cover, so every rule the Android adapter will apply is traceable to a recorded file. A Capture is a committed stdout / stderr / exit-code recording of one real device command. This phase writes recordings only; it adds no production code. Deliverable: A committed set of new Capture files under src/infrastructure/android/__fixtures__/ — eight pm-grant.* / pm-revoke.* scenarios (variant-success x2, already-granted, not-granted, unknown-permission, not-declared, not-changeable x2) and four dumpsys-package-permission.* readings — each referenced by a pointer line in discoveries.md.

**Why** — The committed recordings cover `pm grant` well but `pm revoke` only for success and unknown package, and nothing shows what the device prints for a permission that exists but cannot be changed at run time, or what `dumpsys package` shows for the new test app. Without them the adapter would either guess a rule or let a 22-line Java stack trace reach the agent. Project rule: no parser rule and no fallback mechanism is built before a recording shows the shape.

**Changes**

- Housekeeping on the emulator (plain adb, not a Tool): install build/test-app-permission.apk with `adb install -r` (no `-g`), and at the end uninstall it and return every touched permission to the state read at the start, so the emulator is left as found.
- Record each scenario as three files `<cmd>.<scenario>.{stdout,stderr,exitcode}.txt` in the existing naming and format (exitcode file without trailing newline): pm-grant.variant-success and pm-revoke.variant-success (com.example.testapp.permission + android.permission.CAMERA); pm-grant.already-granted (second grant in a row); pm-revoke.not-granted (revoke when not granted); pm-revoke.unknown-permission (android.permission.NO_SUCH_PERMISSION); pm-revoke.not-declared (com.example.testapp + CAMERA); pm-grant.not-changeable and pm-revoke.not-changeable (an install-time permission the app declares: com.android.chrome + android.permission.INTERNET).
- Record `adb shell dumpsys package <pkg>` filtered to the CAMERA line as dumpsys-package-permission.{initial,after-grant,after-revoke}.stdout.txt for the variant app and dumpsys-package-permission.not-declared-after-grant.stdout.txt for com.example.testapp, so the exact `granted=` line format (or its absence) is on file.
- Also note, as a plain observation line, whether `pm revoke` killed the variant app's process when it was running (check `pidof` before and after).
- Append pointer lines only to discoveries.md (one line per new scenario naming its fixture file and exit code).
- Record in decisions.md, citing the fixture names: whether the command output alone separates a real grant from the silent undeclared-permission no-op, and what the dumpsys `granted=` line looks like for the declared and the undeclared app. User decision at the horizon 11 preview: whatever these recordings show, this horizon ships 'success means the device accepted the command' and builds NO verification read; if the dumpsys line is clear and reliable, write that as a fact so a later horizon can decide to add the check. Do not stop or replan for this reason.
- Do not edit adb.ts, any parser, or any existing fixture file; do not commit a capture script.

**Files / areas**

- src/infrastructure/android/__fixtures__/ (new pm-grant.*, pm-revoke.* and dumpsys-package-permission.* files only)
- docs/roadmaps/emulator-mcp/discoveries.md
- docs/roadmaps/emulator-mcp/decisions.md

**How to verify**

- **Recordings are raw device output in the existing format** — Each of the eight scenarios (pm-grant.variant-success, pm-revoke.variant-success, pm-grant.already-granted, pm-revoke.not-granted, pm-revoke.unknown-permission, pm-revoke.not-declared, pm-grant.not-changeable, pm-revoke.not-changeable) has `.stdout.txt`, `.stderr.txt` and `.exitcode.txt` under src/infrastructure/android/__fixtures__/.
- **Each scenario was recorded in the state its name claims** — dumpsys-package-permission.initial shows the variant app's CAMERA state before any grant, and pm-grant.already-granted was recorded only after after-grant shows it granted.
- **Capture run leaves the emulator as it was** — discoveries.md (or the phase notes) records the start-of-run grant state for each touched app/permission pair, including com.android.chrome INTERNET and com.example.testapp CAMERA.
- **decisions.md claims only what the fixtures show** — decisions.md states, naming fixture files, whether command output alone separates a real grant from the undeclared-permission no-op.
- **Phase adds recordings and pointer lines, nothing else** — After `git add -N .` (so new untracked files are visible), `git diff refs/baselines/horizon-11 --stat -- src` lists only new files named pm-grant.*, pm-revoke.* or dumpsys-package-permission.* under src/infrastructure/android/__fixtures__/, each shown as an addition.

**Done when** — A committed set of new Capture files under src/infrastructure/android/__fixtures__/ — eight pm-grant.* / pm-revoke.* scenarios (variant-success x2, already-granted, not-granted, unknown-permission, not-declared, not-changeable x2) and four dumpsys-package-permission.* readings — each referenced by a pointer line in discoveries.md. And every check under *How to verify* passes its bar.

**Depends on** — Add test app variant declaring a Runtime Permission

**Guards**

- g3: only .txt fixture files are added under src/infrastructure; no import is introduced.
- g4: no .ts file is added or changed, so `npm run check` stays green unchanged.

**Rollback** — Delete the new fixture files and the appended discoveries/decisions lines; on the emulator, uninstall com.example.testapp.permission and restore any permission state that differs from the recorded initial reading.

<details><summary>Reference — full rubric</summary>

**Recordings are raw device output in the existing format** (`raw-capture-fidelity`, minScore 8)

Each new Capture must be the unedited bytes the device returned, in the existing three-file naming and format (8 = all eight scenarios present with stdout, stderr and exitcode files in the right format; 10 = each can be reproduced from a command line written in discoveries.md or the file set).

Pass criteria:
- Each of the eight scenarios (pm-grant.variant-success, pm-revoke.variant-success, pm-grant.already-granted, pm-revoke.not-granted, pm-revoke.unknown-permission, pm-revoke.not-declared, pm-grant.not-changeable, pm-revoke.not-changeable) has `.stdout.txt`, `.stderr.txt` and `.exitcode.txt` under src/infrastructure/android/__fixtures__/.
- Every new `.exitcode.txt` contains only digits with no trailing newline (`wc -c` equals the digit count), matching the existing pm-grant.success.exitcode.txt.
- Stack-trace stderr files keep every `at ...` line and original tabs, and empty outputs are stored as zero-byte files rather than omitted.
- The four dumpsys-package-permission.*.stdout.txt files contain the device's line verbatim, or are zero-byte when no line was printed.

Failure examples:
- A long Java stack trace is shortened to its first line 'to keep the fixture readable', so the adapter's no-stack-trace test later proves nothing.
- An exitcode file is written with `echo` and carries a trailing newline that the existing fixture loader does not expect.
- An empty dumpsys reading is recorded by typing `granted=false` instead of leaving the file empty.

**Each scenario was recorded in the state its name claims** (`scenario-precondition-proof`, minScore 7)

A scenario name is a claim about device state at the moment of recording, and that state must be shown, not assumed (8 = the order of commands and the dumpsys readings make each precondition evident; 10 = every scenario has an explicit before-state reading).

Pass criteria:
- dumpsys-package-permission.initial shows the variant app's CAMERA state before any grant, and pm-grant.already-granted was recorded only after after-grant shows it granted.
- pm-revoke.not-granted was recorded while the reading showed CAMERA not granted for the variant app.
- The not-changeable pair names a package and an install-time permission the package really declares (com.android.chrome + android.permission.INTERNET), stated in the discoveries.md pointer line.
- pm-revoke.not-declared uses com.example.testapp, which `aapt2 dump permissions` shows does not declare CAMERA.

Failure examples:
- pm-revoke.not-granted is recorded straight after install, but the initial reading was never taken, so 'not granted' is an assumption.
- pm-grant.already-granted is recorded after a revoke by mistake and is really a second plain success.
- The not-changeable scenario uses a permission chrome does not declare, so it duplicates the not-declared shape under a wrong name.

**Capture run leaves the emulator as it was** (`emulator-left-as-found`, minScore 7)

Every device change made for the recordings must be undone and the undo shown (8 = variant app uninstalled and every touched permission back to its start reading; 10 = a start reading and an end reading for each touched package are both on record and equal).

Pass criteria:
- discoveries.md (or the phase notes) records the start-of-run grant state for each touched app/permission pair, including com.android.chrome INTERNET and com.example.testapp CAMERA.
- `adb shell pm list packages com.example.testapp.permission` returns nothing after the phase.
- The end-of-run readings for com.android.chrome and com.example.testapp equal the start readings, or any difference is stated as a finding.
- The install used `adb install -r` without `-g`, visible in the recorded command list.

Failure examples:
- The variant app is uninstalled but com.example.testapp keeps a CAMERA state changed by the not-declared grant, and no end reading was taken to notice.
- The emulator was booted for the phase and left running although it was shut down at the start.
- Restoration is asserted in one sentence ('device restored') with no reading to back it.

**decisions.md claims only what the fixtures show** (`conclusions-match-recordings`, minScore 8)

Each written conclusion must cite the fixture it rests on and say 'not observable' where nothing was seen (8 = both required decisions are written with fixture names and no overclaim; 10 = a reader can confirm every sentence by opening the cited file).

Pass criteria:
- decisions.md states, naming fixture files, whether command output alone separates a real grant from the undeclared-permission no-op.
- decisions.md describes the dumpsys `granted=` line for the declared and the undeclared app by quoting the fixture text, or says 'not observable' where the file is empty.
- A plain line records the `pidof` value before and after `pm revoke` on the running variant app, or says the app was not running and the effect was not observed.
- decisions.md restates that this horizon ships 'accepted' with no verification read, even if the dumpsys line looks reliable.

Failure examples:
- decisions.md says 'revoke kills the app process' citing general Android knowledge, with no pidof values recorded.
- A reliable-looking `granted=true` line leads the author to propose or start a verification read in this horizon.
- The conclusion says dumpsys 'shows granted=false' for the undeclared app when the fixture file is in fact empty.

**Phase adds recordings and pointer lines, nothing else** (`additions-only`, minScore 7)

The phase may only add new fixture files and append lines to the two memory files (8 = the diff shows additions only in the allowed places; 10 = discoveries.md holds exactly one pointer line per new scenario with file name and exit code).

Pass criteria:
- After `git add -N .` (so new untracked files are visible), `git diff refs/baselines/horizon-11 --stat -- src` lists only new files named pm-grant.*, pm-revoke.* or dumpsys-package-permission.* under src/infrastructure/android/__fixtures__/, each shown as an addition.
- No pre-existing fixture file, adb.ts, parser or any .ts file appears in that diff, and no capture script is added anywhere in the repo.
- discoveries.md gains one pointer line per new scenario naming its fixture and exit code, with no pasted device output.

Failure examples:
- An existing pm-grant.unknown-permission fixture is re-recorded 'to refresh it', changing a file earlier tests depend on.
- A helper capture.sh is committed next to the fixtures.
- discoveries.md receives whole stack traces instead of pointer lines.

Healer hint: The usual miss is a restore or precondition asserted without a device reading, so rerun the missing `dumpsys package ... | grep CAMERA` read, record it raw, and write 'not observable' where it prints nothing.

</details>

### Phase 3 — Add Permission Name and Set Permission use case

Technical ID: `set-permission-use-case` · Device Automation · application · medium blast radius

**Goal** — Add the pure rules and the use case for changing a permission: a Permission Name value (a string accepted only if it matches a strict allowed shape), a two-value Permission Action (grant | revoke), a one-method port describing 'apply this change on this device', and the Set Permission use case that finds the Booted Device first, validates the arguments, then calls the port. No adb command is involved in this phase. Deliverable: src/application/set-permission.ts (the Set Permission use case over the new PermissionSetter port, Permission Name and Permission Action) with its Vitest suite passing under `npm run check`.

**Why** — Earlier probing showed that characters such as ; & | newline, $() and backticks in the permission argument make the device run a different command, so the permission text must be rejected before any command is built. The project's rule is to accept only a strict allowed shape, never to escape. Following the shipped ui_press_key slice, the values, the port and the use case that consumes the port are one deliverable.

**Changes**

- Create src/domain/permission/permission-name.ts by mirroring src/domain/app/app-id.ts: a branded string type `PermissionName` plus `PermissionName.parse(raw)`; the same regex family (two or more dot-separated segments, each `[A-Za-z][A-Za-z0-9_]*`), length cap 255 checked before the regex; on failure throw DomainError('INVALID_ARGUMENT', `Invalid permission: <JSON.stringify of the first 80 chars>`, hint stating the rule with the example android.permission.CAMERA). Preview default the user confirms: fully qualified names only — a bare name such as CAMERA is rejected and no alias mapping exists.
- Create permission-action.ts by mirroring src/domain/input/key.ts: `export const PERMISSION_ACTIONS = ['grant','revoke'] as const`, the type, and `PermissionAction.parse(raw)` throwing INVALID_ARGUMENT with a hint listing both values. Preview default: the Tool argument will be named `action`.
- Create permission-setter.ts: `export interface PermissionSetter { set(device: BootedDevice, app: AppId, permission: PermissionName, action: PermissionAction): Promise<void>; }`. The port is created here because this phase's use case is its consumer.
- Create src/application/set-permission.ts mirroring press-key.ts: `class SetPermission { constructor(catalogs: readonly DeviceCatalog[], setter: PermissionSetter) }` with `execute({ device, appId, permission, action })` (all raw strings). Order: `lookUpBootedDevice` first, then AppId.parse, PermissionName.parse, PermissionAction.parse, then the port call; return the echo result `{ app: { id }, permission, action }` (preview default) — it states what was requested, not that the permission is now granted.
- Tests for the domain values copy app-id.test.ts / key.test.ts structure: accept list (android.permission.CAMERA, android.permission.BLUETOOTH_CONNECT, a custom com.example.MY_PERMISSION), reject tables, 255/256 boundary, hint text, no-full-echo. Write one INLINE literal reject case per character class from the quoting probe (space, single and double quote, backslash, $, $(), backtick, ; & | newline, < >, parentheses, * ? # ! %, non-ASCII) — the probe JSON file is not read here.
- set-permission.test.ts copies the press-key.test.ts case list with hand-written fakes: found by Name and by Address; shut-down device -> DEVICE_NOT_BOOTED with hint 'call device_boot first'; DEVICE_NOT_BOOTED wins over an invalid permission; each invalid appId / permission (one per character class) / action on a Booted Device -> INVALID_ARGUMENT with the fake port's call list empty; DEVICE_NOT_FOUND; port DomainErrors carried unchanged; unexpected Error propagated.
- Add GLOSSARY.md entries in the three-line form for **Permission Name**, **Grant / Revoke** (the Permission Action) and **Set Permission**.
- Do not add any ErrorCode; do not touch src/domain/app, src/domain/input or device-lookup.ts.

**Files / areas**

- src/domain/permission/permission-name.ts
- src/domain/permission/permission-name.test.ts
- src/domain/permission/permission-action.ts
- src/domain/permission/permission-action.test.ts
- src/domain/permission/permission-setter.ts
- src/application/set-permission.ts
- src/application/set-permission.test.ts
- GLOSSARY.md

**How to verify**

- **Permission Name accepts only the strict shape** — permission-name.test.ts has one inline literal reject case for each of: space, single quote, double quote, backslash, `$`, `$()`, backtick, `;`, `&`, `|`, newline, `<`, `>`, parentheses, `*`, `?`, `#`, `!`, `%`, non-ASCII.
- **Device lookup precedes validation and the port is never called on bad input** — A test with a shut-down device and an invalid permission expects DEVICE_NOT_BOOTED, not INVALID_ARGUMENT.
- **Error messages and hints match the shipped value objects** — An invalid permission produces the message `Invalid permission: ` followed by JSON.stringify of at most the first 80 characters, asserted with a long input whose tail is absent from the message.
- **Domain and use case carry no device-command detail** — Searching src/domain/permission and src/application/set-permission.ts for `pm `, `adb`, `shell`, `exit` finds no code identifier or string literal.
- **Success result states what was requested, not a granted state** — A success test asserts the result with `toEqual({ app: { id: ... }, permission: ..., action: ... })` for both grant and revoke.

**Done when** — src/application/set-permission.ts (the Set Permission use case over the new PermissionSetter port, Permission Name and Permission Action) with its Vitest suite passing under `npm run check`. And every check under *How to verify* passes its bar.

**Depends on** — Add test app variant declaring a Runtime Permission

**Guards**

- g1: files under src/domain/permission import only src/domain/shared/errors.js, src/domain/device/device.js and src/domain/app/app-id.js; their tests use inline literals and do not import fs or anything under src/infrastructure.
- g2: set-permission.ts imports only domain modules and ./device-lookup.js; its test uses hand-written fakes, not FakeCommandRunner, and reads no file.
- g4: no console call; code passes type-checked ESLint and strict tsc via `npm run check`.

<details><summary>Reference — full rubric</summary>

**Permission Name accepts only the strict shape** (`permission-name-whitelist`, minScore 8)

PermissionName.parse must accept only two or more dot-separated `[A-Za-z][A-Za-z0-9_]*` segments up to 255 characters and reject everything else by rule, never by escaping (8 = every listed character class and the length boundary have a test; 10 = edge shapes such as leading/trailing dot, empty segment and digit-first segment are also tested).

Pass criteria:
- permission-name.test.ts has one inline literal reject case for each of: space, single quote, double quote, backslash, `$`, `$()`, backtick, `;`, `&`, `|`, newline, `<`, `>`, parentheses, `*`, `?`, `#`, `!`, `%`, non-ASCII.
- A 255-character valid name is accepted and a 256-character one is rejected, and the length check runs before the regex in the source.
- A bare name such as `CAMERA` is rejected and no alias table or replace/escape call exists in permission-name.ts.
- The tests read no file and do not import pm-grant-quoting-probe.json.

Failure examples:
- The regex lacks a `$` anchor or the `m` flag is set, so `android.permission.CAMERA\nrm` passes because the first line matches.
- Character classes are tested in one combined string, so removing one class from the regex would not fail any test.
- Trailing whitespace is trimmed before validation, turning the value object into a sanitiser.

**Device lookup precedes validation and the port is never called on bad input** (`lookup-first-then-validate`, minScore 7)

SetPermission.execute must look up the Booted Device first, then parse app id, permission and action, and call the port only when all pass (8 = order and empty-call-list are asserted for each argument; 10 = the port's received arguments are asserted to be the parsed values and the device found, for both Name and Address lookups).

Pass criteria:
- A test with a shut-down device and an invalid permission expects DEVICE_NOT_BOOTED, not INVALID_ARGUMENT.
- For an invalid appId, an invalid permission (one test per character class) and an invalid action on a Booted Device, the test asserts INVALID_ARGUMENT and that the fake port's recorded call list is empty.
- A DomainError thrown by the fake port reaches the caller as the same object, and a plain Error is propagated rather than wrapped.

Failure examples:
- Arguments are parsed before `lookUpBootedDevice`, so an agent with a shut-down device and a typo is told to fix the typo instead of booting.
- Tests assert the error code but never check the fake port's call list, so a port call before the throw would go unnoticed.
- The port error is caught and rethrown as a new DomainError, losing the original hint.

**Error messages and hints match the shipped value objects** (`error-shape-parity`, minScore 7)

The new INVALID_ARGUMENT errors must have the same message and hint shape as app-id.ts and key.ts (8 = message form, 80-char JSON-quoted echo and hint content are asserted with exact strings; 10 = placing the new messages next to the App Identifier and Key ones shows no wording drift).

Pass criteria:
- An invalid permission produces the message `Invalid permission: ` followed by JSON.stringify of at most the first 80 characters, asserted with a long input whose tail is absent from the message.
- The permission hint states the rule and contains the example `android.permission.CAMERA`; the action hint lists both `grant` and `revoke`.
- The DEVICE_NOT_BOOTED case asserts the hint text 'call device_boot first'.
- `git diff refs/baselines/horizon-11 -- src/domain/shared` shows no new ErrorCode.

Failure examples:
- The message echoes the whole 300-character input, or echoes it unquoted so a newline splits the message.
- The action hint is hard-coded as text instead of built from PERMISSION_ACTIONS, and would drift if a value were added.
- Tests use `toThrow(DomainError)` only, so a changed message or missing hint passes.

**Domain and use case carry no device-command detail** (`domain-speaks-no-adb`, minScore 7)

The files under src/domain/permission and set-permission.ts must describe the rule in business terms only, beyond what the import lint already enforces (8 = no adb/pm/shell wording or command literal in code, port named for the capability; 10 = the reason the whitelist exists is explained in a comment as a rule about names, with the shell detail left to the adapter).

Pass criteria:
- Searching src/domain/permission and src/application/set-permission.ts for `pm `, `adb`, `shell`, `exit` finds no code identifier or string literal.
- PermissionSetter has exactly one method, `set(device, app, permission, action): Promise<void>`, typed with BootedDevice, AppId, PermissionName and PermissionAction.
- set-permission.test.ts uses hand-written fakes for the catalog and the port, not FakeCommandRunner.
- `git diff refs/baselines/horizon-11 -- src/domain/app src/domain/input src/application/device-lookup.ts` is empty.

Failure examples:
- PermissionAction exposes a `toPmVerb()` helper, putting the adb literal in the domain.
- The port takes raw strings, so the adapter could be called with unvalidated text from another caller.
- AppId's regex is exported and reused by editing app-id.ts, changing an existing file.

**Success result states what was requested, not a granted state** (`result-claims-request-only`, minScore 7)

The use case's return value must echo the request and make no claim about the device's resulting state (8 = result is exactly `{ app: { id }, permission, action }` and asserted with a deep-equal; 10 = glossary and code comment both say the result means accepted).

Pass criteria:
- A success test asserts the result with `toEqual({ app: { id: ... }, permission: ..., action: ... })` for both grant and revoke.
- The result has no field named granted, state, status or similar.
- The GLOSSARY.md entries for Permission Name, Grant / Revoke and Set Permission use the three-line form, and Set Permission's definition does not say the permission 'is granted' afterwards.

Failure examples:
- A convenience field `granted: action === 'grant'` is added, which an agent reads as a verified state.
- The glossary defines Set Permission as 'makes the app hold the permission', contradicting the accepted-only decision.
- Only the grant path's result is asserted, so the revoke echo could be wrong.

Healer hint: The likeliest failure is reject cases bundled into one string or a missing empty-call-list assertion, so split them into one table row per character class and assert the fake port recorded zero calls in each.

</details>

### Phase 4 — Add Android adapter running pm grant and revoke

Technical ID: `android-permission-setter` · Device Automation · infrastructure · medium blast radius

**Goal** — Add the Android implementation of the PermissionSetter port: it runs `adb -s <serial> shell pm grant|revoke <appId> <permission>` through the existing, unchanged Adb.shell helper and turns each recorded device output into either success or a short, classified error. Deliverable: src/infrastructure/android/android-permission-setter.ts (AndroidPermissionSetter, with its pm-permission-parser helper) whose fixture-driven Vitest suite passes under `npm run check`.

**Why** — The use case only says 'apply this change'; something must run the real command and read its result. The device reports problems in three different ways (exit 1 text, exit 255 with a Java stack trace, exit 0 with nothing), so the reading rules must be written against the recorded outputs and must never pass a stack trace on to the agent.

**Changes**

- Create pm-permission-parser.ts: a pure function from `{ exitCode, stdout, stderr }` to a string-literal outcome, each rule commented with the Capture file it comes from: exit 0 + both streams empty -> 'accepted' (pm-grant.success, pm-revoke.success, variant-success, not-declared); exit 1 + stdout `Failure [package not found]` -> 'not-installed' (pm-*.unknown-package); exit 255 + stderr containing `java.lang.IllegalArgumentException: Unknown permission ` -> 'unknown-permission' (pm-grant.unknown-permission, and pm-revoke.unknown-permission if the phase-1 recording shows the same line); anything else -> 'error'. Do not match on the header word 'grant'.
- The parser is capped at these four outcomes (user decision at the horizon 11 preview): 'accepted', 'not-installed', 'unknown-permission', 'error'. A newly recorded shape (already-granted, not-granted, not-changeable, revoke of unknown or undeclared permission) gets NO rule of its own: it is asserted in a test to land in whichever of the four its recorded output already matches, and otherwise in 'error' (COMMAND_FAILED with the trimmed one-line message). Each new Capture file has one parser test case stating which outcome it produces.
- Create android-permission-setter.ts: `class AndroidPermissionSetter implements PermissionSetter` taking only `Adb`; calls `this.adb.shell(device.address, ['pm', action, app, permission])` with adapter-local literals; maps outcomes: accepted -> return; not-installed -> DomainError('APP_NOT_INSTALLED', `App <app> is not installed on <address>`, 'Install it with app_install, or check with app_info.') using its OWN copy of these literals; unknown-permission -> DomainError('INVALID_ARGUMENT', `Unknown permission: <permission>`, hint to use a fully qualified name the device knows) — a short adapter-built message, no stack trace, no new ErrorCode (preview default); error -> DomainError('COMMAND_FAILED', `adb shell pm <action> exited with code <n>: <first non-blank line that is not an 'at ...' frame, capped at 200 chars>`) built locally instead of Adb.commandFailed, which would echo the whole stderr.
- Mid-boot (exit 20) and device-not-running need no code: Adb.shell already throws DEVICE_NOT_BOOTED for both. adb.ts, Adb.commandFailed and every existing adapter/parser stay unchanged; no post-command verification read (dumpsys) is built.
- Parser tests: one case per Capture file, loaded with the local `fixture()` helper convention (readFileSync + import.meta.url).
- Adapter tests copy the android-key-presser.test.ts skeleton (FakeCommandRunner, `new Adb(runner, { adbPath, commandTimeoutMs: 7_321 })`): exactly one call with argv `['-s','emulator-5554','shell','pm','grant'|'revoke', appId, permission]` and the config timeout; each fixture -> expected code with exact message and hint; the unknown-permission message contains no tab and no 'at '; mid-boot and device-not-running fixtures -> DEVICE_NOT_BOOTED with Adb's hint 'call device_boot and wait for it to return'; uncaptured non-zero exit -> COMMAND_FAILED exact message; COMMAND_TIMEOUT passed through by identity.
- Add a data-driven test that loads pm-grant-quoting-probe.json and, for each of the 23 cases, calls the real SetPermission use case (a stub catalog returning one Booted Device) wired to the real AndroidPermissionSetter over the FakeCommandRunner with the case's last argv element as `permission`: the result is INVALID_ARGUMENT and `runner.calls` is empty — the proof that no shell-active text can reach the Command Runner. Add one control case with android.permission.CAMERA showing the same wiring does produce exactly one runner call. (src/infrastructure may import src/application and src/domain.)

**Files / areas**

- src/infrastructure/android/pm-permission-parser.ts
- src/infrastructure/android/pm-permission-parser.test.ts
- src/infrastructure/android/android-permission-setter.ts
- src/infrastructure/android/android-permission-setter.test.ts

**How to verify**

- **Parser has exactly four outcomes, each tied to a Capture** — The outcome type in pm-permission-parser.ts is a union of exactly those four string literals.
- **Error messages are short, exact and free of stack frames** — The unknown-permission test asserts code INVALID_ARGUMENT, message exactly `Unknown permission: <permission>`, and that the message contains no tab character and no `at ` substring.
- **Exactly one adb call with the exact argv** — Tests assert `runner.calls` equals exactly one call with argv `['-s','emulator-5554','shell','pm','grant', appId, permission]`, and the same with `'revoke'`.
- **No shell-active text can reach the Command Runner** — The test loads pm-grant-quoting-probe.json and iterates every case, using each case's last argv element as `permission`.
- **Adapter keeps its own literals and changes no shared code** — After `git add -N .` (so new files are visible), `git diff refs/baselines/horizon-11 --stat -- src` shows additions only — no file that exists in the baseline is modified under src — and the files this phase added are exactly pm-permission-parser.ts, android-permission-setter.ts and their two test files (compare `git status --short` before and after the phase).

**Done when** — src/infrastructure/android/android-permission-setter.ts (AndroidPermissionSetter, with its pm-permission-parser helper) whose fixture-driven Vitest suite passes under `npm run check`. And every check under *How to verify* passes its bar.

**Depends on** — Add Permission Name and Set Permission use case, Record missing pm grant and revoke outputs

**Guards**

- g3: the adapter and parser import only from src/domain and src/infrastructure; nothing from src/interface.
- g4: no console call; node:fs is used only in the test files, which is allowed under src/infrastructure; `npm run check` green.

<details><summary>Reference — full rubric</summary>

**Parser has exactly four outcomes, each tied to a Capture** (`four-outcome-parser-traceable`, minScore 8)

pm-permission-parser.ts must return only 'accepted', 'not-installed', 'unknown-permission' or 'error', with every rule traceable to a named fixture and every fixture pinned by a test (8 = four outcomes, rule comments name fixtures, one test per pm-grant/pm-revoke fixture; 10 = each rule's match is as narrow as its fixture, e.g. accepted requires exit 0 AND both streams empty).

Pass criteria:
- The outcome type in pm-permission-parser.ts is a union of exactly those four string literals.
- Each rule has a comment naming the Capture file(s) it comes from, and no rule matches on the word 'grant' or 'revoke'.
- pm-permission-parser.test.ts has one case per pm-grant.* and pm-revoke.* fixture with stdout/stderr/exitcode, including all eight new ones, each stating its expected outcome.
- A test shows exit 0 with non-empty output, and an unseen exit code, both land in 'error'.

Failure examples:
- A fifth outcome such as 'not-changeable' or 'already-granted' is added because a new fixture 'deserved its own message'.
- 'accepted' is decided on exit code 0 alone, so exit 0 with unexpected text is reported as success.
- The new fixtures are covered by one loop asserting only 'does not throw', so their outcome is never stated.

**Error messages are short, exact and free of stack frames** (`no-stack-trace-to-agent`, minScore 8)

Every DomainError the adapter builds must be a one-line message in the project's shape with no Java stack text (8 = exact message and hint asserted for each mapped code, with no tab and no 'at ' frame; 10 = the 200-char cap and frame-skipping are tested with a fixture whose first lines are blank or frames).

Pass criteria:
- The unknown-permission test asserts code INVALID_ARGUMENT, message exactly `Unknown permission: <permission>`, and that the message contains no tab character and no `at ` substring.
- The not-installed test asserts APP_NOT_INSTALLED with message `App <app> is not installed on <address>` and hint `Install it with app_install, or check with app_info.` as exact strings.
- A COMMAND_FAILED test using a stack-trace fixture (e.g. a not-changeable Capture) asserts the full exact message `adb shell pm <action> exited with code <n>: <line>` and that it is at most one line.
- A test with a line longer than 200 characters shows the message detail is cut at 200.

Failure examples:
- The 'error' branch calls Adb.commandFailed, which echoes the whole 22-line stderr into the message.
- The first non-blank line is taken without skipping, and for one fixture that line is an `at com.android...` frame or an empty stdout leaves the message ending in `: undefined`.
- Assertions use `toContain('Unknown permission')`, so a trailing stack trace in the message still passes.

**Exactly one adb call with the exact argv** (`single-exact-command`, minScore 7)

For each action the adapter must issue one Adb.shell call with the expected argv and timeout and nothing else (8 = argv and timeout asserted with deep equality for grant and revoke; 10 = call count asserted on error paths too, proving no follow-up read).

Pass criteria:
- Tests assert `runner.calls` equals exactly one call with argv `['-s','emulator-5554','shell','pm','grant', appId, permission]`, and the same with `'revoke'`.
- The asserted timeout is the configured 7_321, showing the adapter passes no timeout of its own.
- Mid-boot and device-not-running fixtures yield DEVICE_NOT_BOOTED with the hint 'call device_boot and wait for it to return', and a COMMAND_TIMEOUT thrown by the runner is the same object the caller receives.
- No test or source line issues `dumpsys` from the adapter.

Failure examples:
- A `dumpsys package` read is added after grant 'to be safe', against the accepted-only decision.
- Only the grant argv is asserted, and revoke is wired to the wrong literal without any test failing.
- The timeout error is caught and rewrapped, so the identity assertion would fail but was never written.

**No shell-active text can reach the Command Runner** (`injection-proof-end-to-end`, minScore 8)

A data-driven test must show, through the real SetPermission and real AndroidPermissionSetter, that every probe case is stopped before any command runs (8 = all 23 probe cases assert INVALID_ARGUMENT and zero runner calls, plus the control case; 10 = the test also asserts the number of cases loaded is 23 so an empty file cannot pass).

Pass criteria:
- The test loads pm-grant-quoting-probe.json and iterates every case, using each case's last argv element as `permission`.
- Each case asserts the error code is INVALID_ARGUMENT and `runner.calls` has length 0.
- A control case with `android.permission.CAMERA` through the same wiring asserts exactly one runner call.
- The test asserts the loaded case count (23) or otherwise fails if the file yields no cases.

Failure examples:
- The loop calls PermissionName.parse directly instead of the wired use case and adapter, so it does not prove the runner is untouched.
- There is no control case, so a wiring bug that never calls the runner makes all 23 cases pass.
- `it.each` over an array that is empty after a wrong JSON path reports zero tests and stays green.

**Adapter keeps its own literals and changes no shared code** (`adapter-self-contained`, minScore 7)

The adapter must work through the unchanged Adb.shell with adapter-local strings, respecting the infrastructure layer (8 = this phase adds exactly its four new files, modifies no file present in the baseline, and the constructor takes only Adb; 10 = the literals copied from other adapters are byte-equal to them, shown by matching test strings).

Pass criteria:
- After `git add -N .` (so new files are visible), `git diff refs/baselines/horizon-11 --stat -- src` shows additions only — no file that exists in the baseline is modified under src — and the files this phase added are exactly pm-permission-parser.ts, android-permission-setter.ts and their two test files (compare `git status --short` before and after the phase).
- `git diff refs/baselines/horizon-11 -- src/infrastructure/android/adb.ts src/domain/shared` is empty (no Adb change, no new ErrorCode).
- AndroidPermissionSetter's constructor has the single parameter `adb: Adb`, and the not-installed message and hint are string literals inside android-permission-setter.ts, not imported from another adapter.
- The parser file has no import of Adb, the runner or node:fs.

Failure examples:
- The not-installed message is imported from android-app-data-clearer.ts or extracted into a shared helper, editing an existing file.
- A `stdout` parameter is added to Adb.commandFailed to make the error branch easier.
- The parser takes the Adb result object type from adb.ts and so depends on the helper it should be independent of.

Healer hint: The most likely failure is a stack frame or multi-line text leaking into the COMMAND_FAILED message for a newly recorded shape, so build the message locally from the first non-blank non-`at` line and assert the exact string per fixture.

</details>

### Phase 5 — Add set_permission Tool and record emulator smoke run

Technical ID: `set-permission-tool-and-smoke` · Device Automation · interface · medium blast radius

**Goal** — Expose the work as the twelfth MCP Tool, `set_permission`, connect it in the server's start-up file, and prove it on a real emulator with a full written record. A Tool is one operation an MCP client can call; it always answers with the project's standard result envelope. Deliverable: docs/smoke/horizon-11-set-permission-smoke.md — a complete real-emulator record showing set_permission listed as the twelfth Tool and each grant, revoke and failure case with prediction versus observed output.

**Why** — Until the Tool is defined and connected, an agent cannot call anything built in the earlier phases. The project also requires that each new Tool is exercised against a real emulator with predictions written before the run, because unit tests with a fake command runner cannot show what the device really does.

**Changes**

- Create src/interface/mcp/permission-tools.ts (a NEW Tool group file; ui-tools.ts, app-tools.ts and device-tools.ts are not edited): `interface PermissionToolUseCases { readonly setPermission: Pick<SetPermission,'execute'> }` and `permissionTools(useCases): ToolDefinition[]` using defineTool with name 'set_permission' and inputShape `{ device: z.string(), appId: z.string(), permission: z.string(), action: z.string() }`; `run` forwards to `useCases.setPermission.execute`.
- Write the description as a module-level constant that interpolates PERMISSION_ACTIONS and states plainly: fully qualified permission names only (example android.permission.CAMERA); success means the device ACCEPTED the command, not that the permission is now granted — a permission the app does not declare is accepted silently; every error code it can return (INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED with the device_boot retry step, APP_NOT_INSTALLED, COMMAND_FAILED, COMMAND_TIMEOUT, ADB_NOT_FOUND); and the revoke side effect on a running app if the capture phase observed one.
- Edit tool-definitions.test.ts with exactly these additive edits: import and spread permissionTools with a vi.fn fake; rename the test title 'eleven' -> 'twelve' and append 'set_permission' as the last name; add a required-arguments assertion `['device','appId','permission','action']`; add a description key-phrases row (APP_NOT_INSTALLED, DEVICE_NOT_BOOTED, device_boot, INVALID_ARGUMENT, grant, revoke, the 'accepted' wording); add a 'hands set_permission its ...' forwarding test.
- Edit main.ts with additive lines only: three imports (SetPermission, AndroidPermissionSetter, permissionTools) in the existing alphabetical groups, `const permissionSetter = new AndroidPermissionSetter(adb);`, and `...permissionTools({ setPermission: new SetPermission([catalog], permissionSetter) })` appended after uiTools.
- Run `npm run check` and `npm run build`; then run the smoke against dist/interface/main.js over stdio with an ad hoc client kept outside the repo, writing predictions BEFORE the run, in the layout of docs/smoke/horizon-10-ui-press-key-smoke.md, in full, to docs/smoke/horizon-11-set-permission-smoke.md.
- Smoke steps, each with Predicted / Observed blocks: tools/list (twelve names, set_permission last); device_boot; app_install of test-app-permission.apk and test-app.apk; grant then revoke CAMERA on com.example.testapp.permission with `adb shell dumpsys package ... | grep CAMERA` Before/After blocks around each call (write 'not observable' if no line appears); grant CAMERA on com.example.testapp (undeclared: predicted ok:true with dumpsys showing no grant); not-installed app; unknown permission (INVALID_ARGUMENT, no stack trace in the message); a shell-unsafe permission such as `android.permission.A;b` (INVALID_ARGUMENT, device state unchanged); invalid action; shut-down device (DEVICE_NOT_BOOTED) and a mid-boot call polled while device_boot runs (up to 5 cold-boot attempts, else listed under 'Not reproducible in the smoke'). End with Findings, any prediction mismatch recorded as a finding, and housekeeping that leaves the emulator as found.
- Run `git diff refs/baselines/horizon-11 -- src tools` and confirm: no change to adb.ts, any existing Tool's code, existing Tool group files, existing fixtures or the ErrorCode list; main.ts shows added lines only; tool-definitions.test.ts shows only the edits listed above. Paste the summary into the smoke file.
- Memory steps: append a superseding decisions.md line 'set_permission: supported now' naming how each of the two earlier deferral reasons was answered (strict Permission Name whitelist; 'accepted, not verified' wording) with fixture references; resolve the set_permission lines in blockers.md in place or carry them with reasons; add only pointer lines to the smoke file in discoveries.md.

**Files / areas**

- src/interface/mcp/permission-tools.ts
- src/interface/mcp/tool-definitions.test.ts
- src/interface/main.ts
- docs/smoke/horizon-11-set-permission-smoke.md
- docs/roadmaps/emulator-mcp/decisions.md
- docs/roadmaps/emulator-mcp/blockers.md
- docs/roadmaps/emulator-mcp/discoveries.md

**How to verify**

- **Tool description is honest and complete for an agent** — The description constant in permission-tools.ts says success means the device accepted the command and that a permission the app does not declare is accepted silently.
- **Interface layer only forwards, and existing code is untouched** — permission-tools.ts uses `z.string()` for device, appId, permission and action, and its `run` only calls `useCases.setPermission.execute` with no validation, mapping or try/catch of its own.
- **Smoke record shows raw observations and claims nothing unseen** — Each step has a Predicted block and an Observed block, and Observed holds the full Tool Result envelope as returned over stdio, not a summary.
- **Every required case was really run, or listed as not reproduced** — The file contains steps for: tools/list with twelve names and set_permission last, grant then revoke on the variant app, grant CAMERA on com.example.testapp (undeclared), a not-installed app, an unknown permission, a shell-unsafe permission such as `android.permission.A;b`, an invalid action, and a shut-down device.
- **Emulator restored and project memory updated without overclaiming** — The smoke file records the emulator's state before the run (running or shut down, which test apps installed) and a housekeeping section showing the same state after, with the commands used.

**Done when** — docs/smoke/horizon-11-set-permission-smoke.md — a complete real-emulator record showing set_permission listed as the twelfth Tool and each grant, revoke and failure case with prediction versus observed output. And every check under *How to verify* passes its bar.

**Depends on** — Add Android adapter running pm grant and revoke, Add Permission Name and Set Permission use case, Add test app variant declaring a Runtime Permission

**Guards**

- g4: permission-tools.ts and main.ts add no console call (stdout carries the MCP protocol); `npm run check` (strict tsc, ESLint, Vitest) is run green before the smoke.
- g3: main.ts under src/interface is the only place that imports both the adapter and the Tool group; nothing under src/infrastructure imports from src/interface.

**Rollback** — Remove the added main.ts lines, permission-tools.ts and the tool-definitions.test.ts additions to return the server to eleven Tools; on the emulator, uninstall com.example.testapp.permission and com.example.testapp if the smoke installed them and restore the device's initial running state.

<details><summary>Reference — full rubric</summary>

**Tool description is honest and complete for an agent** (`description-says-accepted-not-granted`, minScore 8)

The set_permission description must tell an agent exactly what success means and every error it can receive (8 = accepted-not-granted wording, fully-qualified rule, all seven codes and the device_boot retry are present and pinned by the key-phrases test; 10 = the revoke side effect is stated exactly as the capture phase observed it, or stated as not observed).

Pass criteria:
- The description constant in permission-tools.ts says success means the device accepted the command and that a permission the app does not declare is accepted silently.
- It names INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED (with the device_boot step), APP_NOT_INSTALLED, COMMAND_FAILED, COMMAND_TIMEOUT and ADB_NOT_FOUND, and the grant/revoke values are interpolated from PERMISSION_ACTIONS.
- The key-phrases row in tool-definitions.test.ts includes the 'accepted' wording, so removing that sentence fails the test.
- Any statement about revoke stopping a running app matches the pidof observation recorded in decisions.md.

Failure examples:
- The description opens with 'Grants or revokes a permission' and mentions 'accepted' only in a late clause the test does not pin.
- It states that revoke kills the app although the capture phase recorded the effect as not observed.
- The two action values are typed by hand in the text and would not follow a change to PERMISSION_ACTIONS.

**Interface layer only forwards, and existing code is untouched** (`thin-additive-wiring`, minScore 7)

The Tool file must only define and forward, and the diff against the baseline must show additions in the listed places only (8 = diff matches the allowed list and the summary is pasted in the smoke file; 10 = each tool-definitions.test.ts hunk maps one-to-one to the five listed edits).

Pass criteria:
- permission-tools.ts uses `z.string()` for device, appId, permission and action, and its `run` only calls `useCases.setPermission.execute` with no validation, mapping or try/catch of its own.
- `git diff refs/baselines/horizon-11 -- src/interface/main.ts` shows added lines only: three imports, one `new AndroidPermissionSetter(adb)`, and one `...permissionTools(...)` after uiTools.
- `git diff refs/baselines/horizon-11 --stat -- src tools` shows no change to adb.ts, ui-tools.ts, app-tools.ts, device-tools.ts, any existing fixture or the ErrorCode list.
- tool-definitions.test.ts expects twelve names with `set_permission` last, required arguments `['device','appId','permission','action']`, and a forwarding test.

Failure examples:
- The Tool schema uses `z.enum(['grant','revoke'])`, so an invalid action is rejected by the MCP layer with a different error shape than the DomainError hint.
- Imports in main.ts are re-sorted by the editor, producing removed and re-added lines for existing Tools.
- An existing test title or assertion in tool-definitions.test.ts is reworded beyond the 'eleven' to 'twelve' rename.

**Smoke record shows raw observations and claims nothing unseen** (`smoke-evidence-honesty`, minScore 8)

docs/smoke/horizon-11-set-permission-smoke.md must contain predictions written before the run and the raw observed output for every step, with 'not observable' where nothing was seen (8 = every step has Predicted and Observed blocks with pasted raw JSON/command output and mismatches listed as findings; 10 = every sentence in Findings can be checked against a block in the same file).

Pass criteria:
- Each step has a Predicted block and an Observed block, and Observed holds the full Tool Result envelope as returned over stdio, not a summary.
- Each grant and revoke call on com.example.testapp.permission is surrounded by Before and After blocks holding the raw `dumpsys package ... | grep CAMERA` output, or the words 'not observable' when no line appears.
- Any step where Observed differs from Predicted appears in Findings with both values, and the prediction text is left as originally written.
- The file states the server was run from dist/interface/main.js after `npm run check` and `npm run build`, and names the AVD.

Failure examples:
- Findings says 'grant verified' for the undeclared-permission case where the dumpsys block is empty and should read 'not observable'.
- A prediction that turned out wrong is quietly edited to match the observed output.
- Observed blocks are paraphrased ('returned ok:true') instead of pasted output, so message and hint text cannot be checked.

**Every required case was really run, or listed as not reproduced** (`smoke-case-coverage`, minScore 7)

The smoke must exercise each listed success and failure case against the real emulator and account for any it could not reach (8 = all listed cases present with observed output and the mid-boot attempt count stated; 10 = error cases also show the device state was unchanged afterwards).

Pass criteria:
- The file contains steps for: tools/list with twelve names and set_permission last, grant then revoke on the variant app, grant CAMERA on com.example.testapp (undeclared), a not-installed app, an unknown permission, a shell-unsafe permission such as `android.permission.A;b`, an invalid action, and a shut-down device.
- The unknown-permission Observed message contains no stack trace line, and the shell-unsafe step shows INVALID_ARGUMENT with a dumpsys reading unchanged from the previous step.
- The mid-boot case either shows an observed DEVICE_NOT_BOOTED during device_boot or appears under 'Not reproducible in the smoke' with the number of cold-boot attempts made (up to 5).
- The app installs in the smoke were done through the app_install Tool, visible as Tool calls in the record.

Failure examples:
- The mid-boot case is silently omitted after two failed attempts instead of being listed as not reproducible with the attempt count.
- The shut-down-device case is run against a device name that does not exist, which actually tests DEVICE_NOT_FOUND.
- The undeclared-permission step is skipped because 'the fixture already shows it'.

**Emulator restored and project memory updated without overclaiming** (`emulator-and-memory-left-consistent`, minScore 7)

After the smoke the emulator must be as found and the memory files must record the new verdict truthfully (8 = housekeeping section shows start and end state and the three memory files are updated as specified; 10 = the decisions.md line cites the fixture or smoke step behind each of the two answered deferral reasons).

Pass criteria:
- The smoke file records the emulator's state before the run (running or shut down, which test apps installed) and a housekeeping section showing the same state after, with the commands used.
- `adb shell pm list packages com.example.testapp` after the run shows no package the smoke installed that was absent at the start.
- decisions.md has a 'set_permission: supported now' line naming how the injection reason (strict Permission Name whitelist) and the silent-success reason ('accepted, not verified' wording) were answered, with fixture references.
- blockers.md set_permission lines are resolved in place or carried with a reason, and discoveries.md gains only pointer lines to the smoke file.

Failure examples:
- The emulator is left booted with both test apps installed after a smoke that began on a shut-down device.
- The decisions.md line says set_permission 'verifies the grant', overstating what was built.
- Smoke output is pasted into discoveries.md instead of a pointer line.

Healer hint: The most likely failure is an Observed or Findings line that claims a granted state the dumpsys block does not show, so replace the claim with the raw output or 'not observable' and move any prediction mismatch into Findings.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| ui_press_key slice: domain port + value object | Port is a one-method interface in the domain: `export interface KeyPresser { press(device: BootedDevice, key: Key): Promise<void>; }` (imports BootedDevice from ../device/device.js). Key is a closed literal union built from `export const KEY_NAMES = [...] as const; export type Key = (typeof KEY_NAMES)[number]; export const Key = { parse(raw: string): Key }`; parse throws `new DomainError('INVALID_ARGUMENT', `Invalid key: ${JSON.stringify(raw.slice(0, 80))}`, 'Use one of: ...')`. Same-named type + const object, no class. src/domain/input holds only key.ts, key.test.ts, key-presser.ts. | src/domain/input/key-presser.ts | Mirror exactly: a port such as `PermissionSetter { set(device: BootedDevice, app: AppId, permission: PermissionName, action: PermissionAction): Promise<void> }` returning void; the grant/revoke value copies Key's `NAMES as const` + `parse` shape (exported names list is reused by the Tool description and tests). Decide the folder (new src/domain/permission vs src/domain/app) at plan time; no existing folder fits by name. |
| App Identifier whitelist to mirror | AppId is a branded string: regex `/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/` (two or more dot-separated segments), MAX_LENGTH 255, MAX_ECHOED_LENGTH 80; `parse` checks length first then regex, throws INVALID_ARGUMENT with message `Invalid app id: <JSON.stringify of first 80 chars>` and a hint that states the rule plus an example. Brand via `declare const appIdBrand: unique symbol; type AppId = string & { readonly [appIdBrand]: true }`. app-id.test.ts has accept list, two reject it.each tables, 255/256 boundary, hint text and no-full-echo tests. | src/domain/app/app-id.ts | PermissionName can copy this file nearly verbatim (branded type, same regex family, length cap, truncated JSON echo, rule-stating hint). `android.permission.CAMERA` and `android.permission.BLUETOOTH_CONNECT` both match the AppId regex as-is; a bare spec-less name like `CAMERA` would not (needs >=2 segments) - the plan preview must settle bare names. Test file should mirror app-id.test.ts structure plus one case per probe character class. |
| ui_press_key slice: use case | `class PressKey { constructor(private readonly catalogs: readonly DeviceCatalog[], private readonly presser: KeyPresser) {} async execute(input: { readonly device: string; readonly key: string }): Promise<{ key: string }> }`. Order: `lookUpBootedDevice(this.catalogs, input.device)` first, then `Key.parse`, then port call, then returns the echo DTO. press-key.test.ts uses hand-written fakes (catalog returning a Device list, fake port recording calls) and covers: found by Name and by Address, shutdown -> DEVICE_NOT_BOOTED with hint 'call device_boot first', DEVICE_NOT_BOOTED wins over an invalid key, invalid arg on booted device -> INVALID_ARGUMENT with no port call, bad device text, DEVICE_NOT_FOUND, port DomainErrors carried unchanged, unexpected Error propagated. | src/application/press-key.ts | SetPermission use case = same two-arg constructor (catalogs, port), raw-string input `{ device, appId, permission, <action> }`, lookup before AppId/PermissionName/action parsing. Its test file copies the press-key.test.ts case list and adds 'no port call' assertions for each rejected permission character class (the use case, not the adapter, is where 'no Command Runner call' is provable with a fake port; adapter-level proof needs FakeCommandRunner.calls to stay empty). |
| Booted Device lookup API | `lookUpBootedDevice(catalogs: readonly DeviceCatalog[], rawDevice: string): Promise<BootedDevice>` parses DeviceId (INVALID_ARGUMENT), throws DEVICE_NOT_FOUND (hint 'Call device_list to see available devices.') or DEVICE_NOT_BOOTED (`Device <name> is not running`, hint 'call device_boot first'). BootedDevice exposes `.address` (a DeviceId) used by adapters. | src/application/device-lookup.ts | No new lookup code; reuse unchanged. Tests should assert the two distinct DEVICE_NOT_BOOTED hints: 'call device_boot first' (lookup) vs 'call device_boot and wait for it to return' (Adb NOT_READY_HINT). |
| Adb.shell contract and COMMAND_FAILED message | `async shell(serial: DeviceId, args: readonly string[]): Promise<CommandOutput>` runs `adb -s <serial> shell ...args` with the config timeout (30_000 in main.ts). It does NOT throw on non-zero exit: it returns `{ exitCode, stdout, stderr }`. It throws only DEVICE_NOT_BOOTED when stderr.trim() equals `adb: device '<serial>' not found` ('is not running') or when exit 20 + empty stdout + stderr matching `/^cmd: Can't find service: \S+$/` ('has not finished booting'); ADB_NOT_FOUND on CommandNotFoundError; COMMAND_TIMEOUT comes from the runner. `commandFailed(what, output)` builds `${what} exited with code ${exitCode}: ${output.stderr.trim()}` - the whole stderr, unchanged, stdout ignored. | src/infrastructure/android/adb.ts | adb.ts needs no edit: both pm-grant/pm-revoke mid-boot and device-not-running Captures hit the existing rules. But calling `adb.commandFailed` on the exit-255 shape would put a 1972-byte, 22-line Java stack trace into the agent-facing message; the adapter must classify exit 255 itself and build its own short message (first exception line only) with adapter-local code, and should also avoid commandFailed for any stderr that may contain a stack trace. |
| Adapter precedents for own messages and APP_NOT_INSTALLED | android-app-uninstaller.ts builds its own COMMAND_FAILED: `const reason = output.stderr.trim() !== '' ? output.stderr.trim() : output.stdout.trim(); throw new DomainError('COMMAND_FAILED', `adb uninstall exited with code ${output.exitCode}: ${reason}`)`. android-app-data-clearer.ts calls `this.adb.shell(device.address, ['pm', 'clear', app])`, feeds the output to a separate pure parser file (pm-clear-parser.ts returning a string-literal outcome 'cleared' \| 'not-installed' \| 'error', each rule commented with its fixture name) and throws `new DomainError('APP_NOT_INSTALLED', `App ${app} is not installed on ${device.address}`, 'Install it with app_install, or check with app_info.')`, else `this.adb.commandFailed('adb shell pm clear', output)`. Each adapter keeps its own message/hint literals; there is no shared not-installed helper. | src/infrastructure/android/android-app-data-clearer.ts | Plan a pure `pm-permission-parser.ts` (+ test) returning e.g. 'accepted' \| 'not-installed' \| 'unknown-permission' \| 'error', and an `AndroidPermissionSetter` adapter taking only `Adb` in its constructor. Duplicate the APP_NOT_INSTALLED literals locally rather than extracting a helper (extraction would touch existing Tools). |
| pm-grant / pm-revoke Captures (exact shapes) | Each scenario is three files `<cmd>.<scenario>.{stdout,stderr,exitcode}.txt` plus one `<cmd>.timing.txt`. pm-grant: success = exit 0, stdout empty, stderr empty (chrome + BLUETOOTH_CONNECT); not-declared = exit 0, stdout empty, stderr empty (com.example.testapp + CAMERA) - byte-identical to success; unknown-package = exit 1, stdout `Failure [package not found]\n` (28 B), stderr `Error: package not found\n` (25 B); unknown-permission = exit 255, stdout empty, stderr 1972 B / 22 lines: line 1 blank, line 2 `Exception occurred while executing 'grant':`, line 3 `java.lang.IllegalArgumentException: Unknown permission android.permission.NO_SUCH_PERMISSION`, then 19 tab-indented `at ...` frames; mid-boot = exit 20, stdout empty, stderr `cmd: Can't find service: package`; device-not-running = exit 1, stdout empty, stderr `adb: device 'emulator-5554' not found`. pm-revoke has only success (exit 0, both empty), unknown-package (identical text to grant's), mid-boot, device-not-running. exitcode files have no trailing newline. Slowest timing 0.137 s. | src/infrastructure/android/__fixtures__/pm-grant.unknown-permission.stderr.txt | Parser rules traceable to fixtures: exit 0 + both empty = accepted; exit 1 + stdout `Failure [package not found]` (and/or stderr `Error: package not found`) = not-installed; exit 255 + stderr containing `java.lang.IllegalArgumentException: Unknown permission ` = unknown permission (grant only is captured). No pm-revoke unknown-permission / not-declared Capture and no install-time-permission or already-granted Capture exists: either add a Capture phase before any rule for those shapes, or let them fall to the generic branch with a trimmed message. The exception header says `'grant'`; do not hard-code that word for revoke without a Capture. |
| pm-grant-quoting-probe.json | JSON `{ command, apiLevel: '36.1', capturedAt: '2026-10-03', cases: [{ case, character, argv, stdout, stderr, exitCode, result, note }] }` with 23 cases: space, single-quote, double-quote, backslash, dollar, dollar-home, dollar-subst, backtick, semicolon, ampersand, pipe, less-than, greater-than, parentheses, asterisk, asterisk-bare, question-mark, hash, exclamation, percent, newline, backslash-n, non-ascii. `result` is 'executes' (exit 0, stdout `PROBE_RAN\n`) for ; & \| and newline; `$()` and backtick ran the substituted command (result 'mangled', exit 255); 'survives' for * ? # ! % and non-ASCII (device answers exit 255 Unknown permission); quotes and parentheses give sh errors exit 1. Probe permission strings are `android.permission.Aa<char>b` variants in each case's argv[6]. | src/infrastructure/android/__fixtures__/pm-grant-quoting-probe.json | The PermissionName unit test can be data-driven: load the JSON, take each case's `argv[argv.length-1]` and assert `PermissionName.parse` throws INVALID_ARGUMENT for all 23 (every character is outside `[A-Za-z0-9_.]`). Note guard g1/g2 forbid fs in src/domain and src/application production files - see the guard findings for where this test may live. |
| Fixture loading and FakeCommandRunner in adapter tests | Adapter tests load fixtures inline: `const fixture = (file: string) => readFileSync(new URL(`./__fixtures__/${file}`, import.meta.url), 'utf8')` and a per-command helper returning `{ exitCode: Number(fixture('x.<case>.exitcode.txt').trim()), stdout, stderr }`. Setup: `new FakeCommandRunner()`, `new Adb(runner, { adbPath: '/opt/sdk/platform-tools/adb', commandTimeoutMs: 7_321 })`, `runner.respondWith(ADB, ['-s','emulator-5554','shell',...], output)`, `runner.respondWithSequence(..., [Error])` for timeouts, and assertions on `runner.calls` equal to `[{ command, args, timeoutMs }]`. Standard cases: exactly one call with exact argv, mid-boot and device-not-running fixtures -> DEVICE_NOT_BOOTED with exact message+hint, uncaptured non-zero exit -> COMMAND_FAILED exact message, COMMAND_TIMEOUT passed through by identity. | src/infrastructure/android/android-key-presser.test.ts | The new adapter test copies this skeleton with two fixture helpers (`pm-grant.*`, `pm-revoke.*`) and asserts argv `['-s','emulator-5554','shell','pm','grant'\|'revoke', appId, permission]`. No shared fixture helper module exists; each test redefines `fixture` locally - keep that convention rather than extracting. |
| dumpsys granted= evidence | There is no dumpsys-package Capture anywhere in __fixtures__ (no file contains `granted=`). The only mention is a prose line in discoveries.md:340: 'com.android.chrome BLUETOOTH_CONNECT started granted=false, was granted then revoked, ended granted=false (dumpsys package) [pm-grant.timing.txt]'. pm-grant.timing.txt itself holds only scenario/wall-clock/command rows, no dumpsys output. | docs/roadmaps/emulator-mcp/discoveries.md | The exact dumpsys line format, and whether an undeclared permission shows any line at all, is unrecorded. Any adapter-side verification read needs a new Capture phase first; otherwise the plan must ship the 'accepted, not verified' wording (as ui_press_key's description already does: 'Success means the device accepted the key press, not that the press had a visible effect') and use dumpsys only as smoke-file observation blocks. |
| Tool definition and appending pattern | `defineTool({ name, description, inputShape, run })` from tool-definition.ts; inputShape is a zod raw shape of `z.string()` fields only (no z.enum, even for key), run forwards to `useCases.<x>.execute(...)`. ui-tools.ts exports `interface UiToolUseCases { readonly pressKey: Pick<PressKey, 'execute'> }` and `function uiTools(useCases): ToolDefinition[]`; the description is a module-level string constant that interpolates KEY_NAMES and names every error code and the retry step. app-tools.ts uses a shared `appInputShape` (`device`, `appId`) and the argument names are camelCase `device` / `appId` (not the spec's device_id). | src/interface/mcp/ui-tools.ts | To leave existing Tool group files untouched, add a new group file (e.g. src/interface/mcp/permission-tools.ts exporting `permissionTools({ setPermission: Pick<SetPermission,'execute'> })`) with inputShape `{ device: z.string(), appId: z.string(), permission: z.string(), <action>: z.string() }`. Adding to ui-tools.ts or app-tools.ts would be an edit to an existing Tool group file and conflicts with success criterion 8. |
| Pinned Tool list test | tool-definitions.test.ts builds `realDefinitions()` by spreading deviceTools, appTools, uiTools with vi.fn fakes, and pins: (a) the ordered name array in a test titled 'lists the eleven Tools in the order agents see them' ending with 'ui_press_key'; (b) required arguments per Tool via `z.toJSONSchema(z.object(inputShape)).required`; (c) an it.each table of description key phrases per Tool; (d) one 'hands <tool> its ...' forwarding test per Tool. No other src file pins the Tool names or the count (grep for 'eleven'/'ui_press_key' hits only ui-tools.ts and this test); server.test.ts does not. | src/interface/mcp/tool-definitions.test.ts | This test file needs four edits, not one: import + spread the new group and fake, rename 'eleven' -> 'twelve' and append 'set_permission', add a required-arguments assertion (`['device','appId','permission',<action>]`), add a key-phrases row (e.g. APP_NOT_INSTALLED, DEVICE_NOT_BOOTED, device_boot, INVALID_ARGUMENT, grant, revoke, the 'accepted' honesty phrase), add a forwarding test. The 'diff shows only the pinned list changed' criterion should be worded to allow these. |
| main.ts wiring | main.ts constructs one adapter per capability from the single `adb` instance (`const keyPresser = new AndroidKeyPresser(adb);`) and passes `createServer([...deviceTools({...}), ...appTools({...}), ...uiTools({ pressKey: new PressKey([catalog], keyPresser) })])`. Imports are alphabetical by path within application / infrastructure / mcp groups. Adb is built with `{ adbPath: 'adb', commandTimeoutMs: 30_000 }`. | src/interface/main.ts | Wiring is realistically 5 added lines in main.ts (3 imports: use case, adapter, tool group; 1 adapter construction; 1 spread entry appended after uiTools), not 'one appended line'. The baseline-diff criterion must allow additive-only lines in main.ts. |
| ErrorCode members and first-emitter rule | ErrorCode is exactly: ADB_NOT_FOUND, COMMAND_TIMEOUT, COMMAND_FAILED, INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, APP_NOT_INSTALLED, APP_INSTALL_FAILED. The file comment states 'Each tool adds the ErrorCodes it first emits' and that names follow spec section 25 where it has one. Spec section 25 lists DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, DEVICE_BUSY, APP_NOT_INSTALLED, APP_LAUNCH_FAILED, SCREENSHOT_FAILED, UI_DUMP_FAILED, ELEMENT_NOT_FOUND, TEXT_INPUT_FAILED, UNSUPPORTED_ON_ANDROID, UNSUPPORTED_ON_IOS_SIMCTL, ADB_NOT_FOUND, XCRUN_NOT_FOUND, SIMULATOR_NOT_FOUND, COMMAND_TIMEOUT - nothing permission-specific. | src/domain/shared/errors.ts | set_permission can ship with zero new codes (unknown permission -> INVALID_ARGUMENT or COMMAND_FAILED with a trimmed message) or exactly one invented code (e.g. PERMISSION_NOT_FOUND / UNKNOWN_PERMISSION) added in the phase whose adapter first throws it; if added, update the header comment's list of non-spec codes. This is a preview decision; the tool-result mapper passes code/message/hint through, so no interface change is needed either way. |
| Spec section 16 set_permission | docs/emulator_mcp.md lines 1209-1246 fix only the commands: Android `adb -s <serial> shell pm grant\|revoke <package> android.permission.CAMERA` (fully qualified names in both examples); iOS `xcrun simctl privacy booted grant\|reset <service> <bundle>`. No input schema, no output shape, no error codes and no grant/revoke argument name are given for this Tool; it also appears in the tool lists at lines 191, 1272 (capability table `pm grant/revoke` \| `simctl privacy`), 1296 and 1927. | docs/emulator_mcp.md | The argument name for grant/revoke (e.g. `action` with values 'grant' \| 'revoke') and the success DTO (e.g. `{ app: { id }, permission, action }` in the style of the app Tools' `{ app: { id } }`) are free choices to confirm at preview; fully qualified permission names match the spec examples and the AppId-style regex. |
| tools/test-apk variant mechanics | build.sh takes one positional arg into a `case`: `default` -> package com.example.testapp, out test-app.apk, strip_launcher=0; `--no-launcher` -> package com.example.testapp.nolauncher, out test-app-no-launcher.apk, strip_launcher=1; anything else prints `usage: build.sh [--no-launcher]` and exits 2. One AndroidManifest.xml template with `package="@PACKAGE@"` is sed-substituted into `build/work-${package##*.}/`; the no-launcher variant deletes the intent-filter block with `sed -i.bak '/<intent-filter>/,/<\/intent-filter>/d'`. The activity name is hard-coded `com.example.testapp.MainActivity` in the manifest and the d8 glob is `classes/com/example/testapp/*.class`, so the Java package is the same for all variants. The manifest has minSdk 26, targetSdk 36, no `<uses-permission>` and no resources. Pipeline: javac --release 8 -> d8 -> `aapt2 link --manifest` -> zip classes.dex -> zipalign -> apksigner sign with build/test.keystore -> verify. build/ is git-ignored (tools/test-apk/.gitignore) and currently holds both built APKs. README.md documents the two variants and says the only difference is the intent filter and package id. | tools/test-apk/build.sh | A third variant needs: one new `case` arm (e.g. `--with-permission` -> package com.example.testapp.permission, out test-app-permission.apk, new flag variable defaulting to 0 in the other two arms), an updated usage string, a conditional sed that inserts `<uses-permission android:name="android.permission.CAMERA" />` before `<application` in the work copy (or a placeholder line in the template stripped for the other variants - the insert-in-work-copy route leaves default/no-launcher manifests byte-identical), and README lines. No Java, resource or aapt2 flag change. Work dir would be build/work-permission, distinct from work-testapp / work-nolauncher. CAMERA is the natural pick because pm-grant.not-declared was captured as CAMERA on com.example.testapp, so the default app stays the undeclared-permission smoke target. With targetSdk 36 the permission stays ungranted at install unless `adb install -g` is used; Adb.install uses `-r` only. |
| Smoke file format | docs/smoke/ holds horizon-09-app-uninstall-smoke.md and horizon-10-ui-press-key-smoke.md. Horizon-10 layout: H1 `# Horizon 10 — ui_press_key smoke run`; header lines Date / AVD Name / Address / APK / App; one method paragraph (calls made over MCP stdio against dist/interface/main.js with an ad hoc client kept outside the repo, predictions written before the run); then `## S<n> — <tool> <json args>` sections (S0 npm run build, S1 tools/list, S2 device_boot, S3 app_install, ...), each with `Predicted:` and `Observed:` fenced blocks and, for effect steps, 'Device-side observation — expected: ...' with `Before <adb command>` / `After (1.5 s later) <adb command>` raw-output blocks or the words 'not observable'; housekeeping steps labelled '(housekeeping, not a Tool call)'; a mid-boot step polled while device_boot runs; then `## Findings` and `## Not reproducible in the smoke` with a closing tally sentence. | docs/smoke/horizon-10-ui-press-key-smoke.md | docs/smoke/horizon-11-set-permission-smoke.md follows the same skeleton; the Before/After blocks become `adb shell dumpsys package <pkg> \| grep <permission>` readings around each grant/revoke, and the header gains the variant APK/App lines. The smoke client is not committed (kept outside the repo), so the phase must not list a script as a deliverable. |
| GLOSSARY.md | GLOSSARY.md has one context heading (`# Device Automation`, `## Language`) and entries in the form `**Term**:` / one-sentence definition / `_Avoid_: ...`. It contains no Permission-related term (grep for 'permission' returns nothing). Existing related entries: Device, Name, Address, Running, Booted, Device lookup, Tool, Tool Result, Adb, Clear App Data, Uninstall App, App Package File, Capture, Key, Press Key. There is no 'App Identifier' entry even though the analysis uses that term. | GLOSSARY.md | Add entries in the same three-line form for Runtime Permission, Permission Name, Set Permission and the grant/revoke action term (each with an _Avoid_ line), in the phase that introduces each term. Do not assume an App Identifier entry exists to link to. |
| Git state and baseline | `git status --short` shows no changes under src/ or tools/ - all source is committed at HEAD b7733d5 ('Horizon 10 — Android key recordings and the ui_press_key Tool'). Uncommitted: ` M docs/roadmaps/emulator-mcp/discoveries.md`, two deleted horizons/horizon-10 *.last_good.json files, untracked docs/roadmaps/.tmp/ and two archive/horizon-10 *.last_good.json files. Existing refs: refs/baselines/horizon-09 and refs/baselines/horizon-10; refs/baselines/horizon-11 does not exist. The pm-grant.*, pm-revoke.* and probe fixtures are already committed. decisions.md:113 still reads 'set_permission: deferred because granting an undeclared permission exits 0 silently and ; & \| newline replace the exit code with echo's'; blockers.md lines 66 and 70 carry the open set_permission verdict / smoke-target questions. | docs/roadmaps/emulator-mcp/decisions.md | First step of phase 1 is creating refs/baselines/horizon-11 with the temp-index recipe over the dirty docs tree (no stash/reset). No horizon-10 code remainder exists. The closing phase must append a superseding 'supported now' verdict to decisions.md and resolve blockers.md:66 and :70 for set_permission in place. |
| guard g1: domain import boundary | eslint.config.js applies `no-restricted-imports` to src/domain/**/*.ts (including *.test.ts - the glob has no test exclusion) forbidding application/infrastructure/interface paths and child_process, fs, fs/promises with or without `node:`. | eslint.config.js | permission-name.ts, the action value and the port may import only from src/domain (shared/errors.js, device/device.js, app/app-id.js). A domain test cannot `readFileSync` pm-grant-quoting-probe.json nor import from src/infrastructure/__fixtures__: the per-character-class rejection cases in the domain test must be written as inline literals, and the fixture-driven 'every probe argv is rejected, no runner call' test belongs in the infrastructure adapter test (where node:fs is allowed and already used). |
| guard g2: application import boundary | src/application/**/*.ts may not import src/infrastructure or src/interface nor fs/child_process; press-key.ts imports only domain modules and ./device-lookup.js, and its test uses hand-written fakes, not FakeCommandRunner (which lives in src/infrastructure/command). | src/application/press-key.test.ts | set-permission.ts/.test.ts must use a hand-written fake port and inline literal bad-permission strings; 'no Command Runner call' at this layer is expressed as 'fake port .calls is empty'. FakeCommandRunner-based proof is only possible in src/infrastructure tests. |
| guard g3 / g4: infrastructure and console rules | src/infrastructure may not import src/interface; `no-console` is an error everywhere except console.error; type-checked typescript-eslint recommended rules apply to all linted .ts. ESLint ignores only dist/** and node_modules/**, and `npm run check` = typecheck && lint && test. tools/test-apk contains only .xml, .sh, .md, .java files, so lint/tsc/vitest do not exercise it. No guard beyond g1-g4 was found in eslint.config.js for the touched paths. | eslint.config.js | The adapter and parser take no interface imports and log nothing. The APK variant phase has no automated gate: its acceptance check must be an explicit manual command set (run build.sh for all three variants, apksigner verify passes, `aapt2 dump permissions` or the manifest work copy shows the uses-permission only in the new variant, `git status` shows no binary). |

## Repo guards this plan works under

| What it enforces | When it fires | Defined in | Phases and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor from child_process / fs / fs/promises (with or without the node: prefix). | on lint (npm run lint, part of npm run check) | eslint.config.js | Add Permission Name and Set Permission use case: files under src/domain/permission import only src/domain/shared/errors.js, src/domain/device/device.js and src/domain/app/app-id.js; their tests use inline literals and do not import fs or anything under src/infrastructure. |
| Files under src/application may not import from src/infrastructure or src/interface, nor from child_process / fs / fs/promises. | on lint (npm run lint, part of npm run check) | eslint.config.js | Add Permission Name and Set Permission use case: set-permission.ts imports only domain modules and ./device-lookup.js; its test uses hand-written fakes, not FakeCommandRunner, and reads no file. |
| Files under src/infrastructure may not import from src/interface. | on lint (npm run lint, part of npm run check) | eslint.config.js | Record missing pm grant and revoke outputs: only .txt fixture files are added under src/infrastructure; no import is introduced.; Add Android adapter running pm grant and revoke: the adapter and parser import only from src/domain and src/infrastructure; nothing from src/interface.; Add set_permission Tool and record emulator smoke run: main.ts under src/interface is the only place that imports both the adapter and the Tool group; nothing under src/infrastructure imports from src/interface. |
| console.* calls are an error everywhere except console.error (stdout carries the MCP protocol); type-checked typescript-eslint recommended rules apply to all linted .ts files. | on lint (npm run lint, part of npm run check) | eslint.config.js | Add test app variant declaring a Runtime Permission: no TypeScript is touched; tools/test-apk holds only .sh/.xml/.md/.java files that lint, tsc and Vitest do not read, so acceptance is the explicit manual command set listed in changes.; Record missing pm grant and revoke outputs: no .ts file is added or changed, so `npm run check` stays green unchanged.; Add Permission Name and Set Permission use case: no console call; code passes type-checked ESLint and strict tsc via `npm run check`.; Add Android adapter running pm grant and revoke: no console call; node:fs is used only in the test files, which is allowed under src/infrastructure; `npm run check` green.; Add set_permission Tool and record emulator smoke run: permission-tools.ts and main.ts add no console call (stdout carries the MCP protocol); `npm run check` (strict tsc, ESLint, Vitest) is run green before the smoke. |

## Out of Scope

- ui_type — deferred by the user's scope answer; its escape-or-reject policy for spaces, %s, non-ASCII and shell characters is undecided and it has no provable target.
- open_url — deferred by the user's scope answer; no quoting form for URLs containing & ; | is probed and no URL-handler target exists.
- Any other Tool group (screen_screenshot, screen_record_*, ui_dump, ui_tap, ui_swipe, ui_wait_for, ui_assert, log_read, log_clear) — the user chose one Tool only; their captures and unknowns (binary stdout, artifacts directory) stay open.
- iOS set_permission via `xcrun simctl privacy` — no iOS adapter exists yet and the vision schedules iOS behind the same ports later; this horizon is Android only and adds no iOS stub.
- Adding a text field, a VIEW/URL intent filter or other features to the test-app variant for ui_type / open_url — the variant declares a Runtime Permission only; other targets belong to the horizons that build those Tools.
- Changing any existing Tool's code, adb.ts, Adb.commandFailed, or extracting shared not-installed / not-ready message helpers — binding 'existing Tools' code is not changed' rule; the new adapter keeps its own literals.
- A per-call timeout on Adb.shell — timings fit the 30 s default, and the change would touch shared code without need.
- An escaping or quoting mechanism for shell-unsafe permission names — the decision is a strict whitelist that rejects them; no quoting form has been probed.
- A closed catalogue of all Android permissions, permission groups, or friendly aliases (camera, location) — the whitelist is syntactic; mapping aliases is speculative and the iOS-style service names belong to the iOS slice.
- App-ops (`appops set`), special-access permissions (overlay, notification access, all-files), `pm reset-permissions`, and listing or querying an app's permissions as a Tool — the spec's set_permission is pm grant/revoke only; a read is used only as smoke evidence.
- Driving or dismissing the on-device runtime-permission dialog through UI automation — needs ui_tap / ui_dump, which are not built.
- A verification read after grant/revoke (parsing `dumpsys package` inside the adapter) — not built in this horizon whatever the new Captures show (user decision at the horizon 11 preview); the Captures record the facts and a later horizon decides.
- Boot port and Ownership refactoring (docs/architecture-backlog.md) — this horizon touches no device lifecycle; it is carried forward in the next brief.
- The still-open install, uninstall-refusal and monkey-exit-137 questions — untouched by this Tool; they stay open in blockers.md with their reasons.
- Committing the built .apk, a signing key, or a committed capture/smoke script — the horizon-6 decision keeps binaries rebuilt on demand, and a committed script is a deferred ride-along needing user acceptance.
- Physical Android devices, multi-user (`--user`) grants, and API levels other than the AVD's 36.1 — all evidence is from one emulator image; other behaviour is unproven and not claimed.
- `--check` self-diagnostic, configuration of paths/timeouts outside main.ts literals, and the spec's section-29 login-flow smoke — vision items that depend on Tools not yet built.
- A permission-specific ErrorCode (e.g. UNKNOWN_PERMISSION / PERMISSION_NOT_FOUND) — not asked for; default maps unknown permission to the existing INVALID_ARGUMENT, and the first-emitter rule forbids adding a code nobody emits.
- `adb install -g` support in app_install (grant all at install) — changes an existing Tool; not asked for.

## Success Criteria

- Done and correct means all of the following are observable. (1) An MCP client over stdio lists twelve Tools with set_permission appended last (src/interface/mcp/tool-definitions.test.ts gets the five listed additive edits for set_permission); set_permission takes the project's argument convention ({ device, appId, permission, plus a grant/revoke argument }, all validated by value objects, not the spec's device_id) and returns the normal Tool Result envelope. (2) A Permission Name value object (strict positive whitelist, never an escaper) and a closed grant/revoke value reject every value that is not whitelisted with INVALID_ARGUMENT before any command is built; unit tests assert that no Command Runner call happens for each character class in pm-grant-quoting-probe.json (space, quotes, backslash, $, $(), backtick, ; & | newline, < >, parentheses, * ? # ! %, non-ASCII). (3) A Set Permission use case runs the Booted-Device lookup first, then validates App Identifier and Permission Name, then calls a new capability port created by the phase that consumes it; an Android adapter runs `pm grant|revoke <appId> <permission>` only through the unchanged Adb.shell with adapter-local literals, and interprets the committed pm-grant.* / pm-revoke.* Captures: exit 0 with empty output = accepted, exit 1 `Failure [package not found]` = APP_NOT_INSTALLED, exit 255 `IllegalArgumentException: Unknown permission` = INVALID_ARGUMENT with a short adapter-built message (no new ErrorCode), mid-boot exit 20 and `device not found` = DEVICE_NOT_BOOTED via Adb's existing rules, anything else = COMMAND_FAILED; the adapter tests read those fixture files. (4) The silent-success fact is confronted, not ignored: the Tool description and smoke record state plainly that ok:true means 'the device accepted the command', not 'the permission is now granted' (user decision at the horizon 11 preview: ship as accepted; a verification read is a candidate for a later horizon even if the new dumpsys Captures show a reliable granted= line); the new Captures of the dumpsys line are committed and the decision is recorded with its fixture reference. (5) tools/test-apk gains a variant (its own package name and build.sh flag, as --no-launcher has) whose manifest declares at least one Runtime Permission; build.sh builds it, the existing default and --no-launcher outputs are unaffected, and the binary stays uncommitted. (6) `npm run check` (strict tsc, ESLint incl. import-boundary rules, Vitest with the Fake Command Runner, no emulator) is green. (7) docs/smoke/horizon-11-*.md records, in full, a real-emulator run on the AVD driving the server over stdio: grant then revoke on the variant app with the granted state read from the device before and after each call, plus the not-installed app, undeclared permission, unknown permission, rejected (shell-unsafe) permission, and Device-not-Booted cases, each with prediction vs observed and any mismatch recorded as a finding; the emulator is left as found. (8) A diff against refs/baselines/horizon-11 (taken before the first edit, temp-index recipe, no stash/reset/clean) shows no change to any existing Tool's code, adb.ts, or the existing Tool group files; main.ts shows added lines only (imports, one adapter construction, one appended Tool group entry) and tool-definitions.test.ts shows only the listed additions for set_permission; the ErrorCode list is unchanged. (9) decisions.md gets a set_permission 'supported now' verdict line, discoveries.md gets only pointer lines to the smoke file, GLOSSARY.md gets the new terms, and blockers.md has the set_permission-related open lines resolved in place or carried with reasons.
- Add test app variant declaring a Runtime Permission: `tools/test-apk/build.sh --with-permission` produces a signed build/test-app-permission.apk (package com.example.testapp.permission) whose `aapt2 dump permissions` output lists android.permission.CAMERA, with the default and --no-launcher manifests byte-identical to before.
- Record missing pm grant and revoke outputs: A committed set of new Capture files under src/infrastructure/android/__fixtures__/ — eight pm-grant.* / pm-revoke.* scenarios (variant-success x2, already-granted, not-granted, unknown-permission, not-declared, not-changeable x2) and four dumpsys-package-permission.* readings — each referenced by a pointer line in discoveries.md.
- Add Permission Name and Set Permission use case: src/application/set-permission.ts (the Set Permission use case over the new PermissionSetter port, Permission Name and Permission Action) with its Vitest suite passing under `npm run check`.
- Add Android adapter running pm grant and revoke: src/infrastructure/android/android-permission-setter.ts (AndroidPermissionSetter, with its pm-permission-parser helper) whose fixture-driven Vitest suite passes under `npm run check`.
- Add set_permission Tool and record emulator smoke run: docs/smoke/horizon-11-set-permission-smoke.md — a complete real-emulator record showing set_permission listed as the twelfth Tool and each grant, revoke and failure case with prediction versus observed output.

## Alignment Preview

Four concerns were raised by the preview critique; the user accepted the plan in the first round (no redirect) and settled two of them:

- The probe-file test never invoked the adapter → now drives the real use case and adapter over the Fake Command Runner, with a control case.
- The success bar allowed "one appended line" in main.ts → reworded to additive lines only.
- What if the recordings show a reliable `granted=` line? → **User: ship as "accepted, not verified"; a check is a candidate for a later horizon.**
- Open-ended adapter rules for new shapes → **User: four outcomes only; other refusals are a generic one-line COMMAND_FAILED.**

## Quality Gate

Full path, one critic pass. 0 blockers raised (nothing to screen; no verification call). 10 of 11 dimensions passed; `domain-shape-fit` passed (business, one context).

- **Healed (1 major, `testable-rubrics` 6/7):** two baseline-diff checks could not be met as written (the baseline is cumulative across phases and `git diff` hides untracked files) → reworded to `git add -N` + additions-only + exact new-file list. Applied directly by the planner as a wording patch; no healer call was made and the critic was not re-run.
- **Also fixed (minor):** stale "verification read if a Capture shows it" wording in three places; duplicated out-of-scope entries; success criteria 1 and 8 wording; baseline ref added to Phase 3 inputs; Phase 2 result now names its scenarios; "Permission Action" and "Permission Setter" added to the shared vocabulary.
- **Accepted debt (minor):** Phase 1 also carries the baseline snapshot and one glossary entry as steps; Phases 4 and 5 each pack two items into one input line.
- **Verdict:** passed after one healing patch.

## Cost

Budget stated before Stage 1: 8–10 agent calls. Actual: 7 (analysis, discovery, phase breakdown, preview critique, next-horizon brief, rubrics, critic). No patch, verification or healer call; no stage overran.

## Full analysis

**Domain shape:** business — decisions.md fixes the project as business-shaped with one bounded context (Device Automation), and this slice models rules a QA engineer would name — which permission may be granted or revoked to which app on which Booted Device and what an honest result is.

| Term | Meaning |
|---|---|
| Tool | One MCP operation defined by defineTool (name, description, input shape, run) that always returns a Tool Result envelope; set_permission is the twelfth. |
| Booted Device | A Running Device that has reached Boot Completion and can take app commands, found by Device lookup before anything else is validated. |
| App Identifier | The existing strict-whitelist value object for an Android package name that names the app whose permission is changed. |
| Runtime Permission | An Android permission an app declares in its manifest and that the device allows to be granted or revoked while the app is installed. |
| Permission Name | The new strict positive-whitelist value object for the permission argument, validated before any command is built so no shell-active character reaches `adb shell`. |
| Permission Action (Grant / Revoke) | The closed two-value action of Set Permission, mapped by the Android adapter to the literals `pm grant` and `pm revoke`. |
| Set Permission | The use case that looks up the Booted Device, validates App Identifier, Permission Name and Permission Action, and asks the Permission Setter port (the capability "apply this change on this Device") to apply the change. |
| Capture | A committed stdout/stderr/exit-code recording of a real device command (here pm-grant.* and pm-revoke.*) that every parser rule and error mapping must be traceable to. |

**Assumptions**

- Horizon 10 landed and is committed (HEAD b7733d5; src/domain/input, src/application/press-key.ts, src/interface/mcp/ui-tools.ts, docs/smoke/horizon-10-ui-press-key-smoke.md and refs/baselines/horizon-10 all exist), so there is no horizon-10 remainder to finish first; the planner still re-checks the eleven-name pinned list.
- The user's two scoping answers lift the horizon-10 'set_permission: deferred' verdict for this horizon; the two reasons behind the deferral remain facts the plan must answer, not facts to re-open.
- Injection point (; & | newline, $(), backtick, quotes, redirects) is answered by a strict positive whitelist Permission Name value object in the domain, in the style of App Identifier (dot-separated [A-Za-z][A-Za-z0-9_]* segments with a length cap), because every probed dangerous or mangled character is outside that alphabet and the binding decision is 'whitelist, never an escaper'; no quoting form is probed or built.
- The whitelist is syntactic (shape of a permission name), not a closed list of known Android permissions, so custom app-defined permissions stay usable; whether the spec's bare names or only fully qualified `android.permission.X` names are accepted is settled at the plan preview, defaulting to fully qualified names passed through unchanged.
- Grant versus revoke is one Tool with a closed two-value argument (a literal union like Key), mapped to the adapter literals `grant` / `revoke`; this is a defensible default the user confirms at the preview, as the brief lists it as an unavoidable decision.
- Arguments follow the app-Tool convention { device, appId, ... } with z.string() schemas and Device lookup before other validation; the success DTO echoes what was requested (app id, permission, action) and claims only what the evidence supports.
- The existing committed Captures (pm-grant: success, not-declared, unknown-package, unknown-permission, mid-boot, device-not-running, timing; pm-revoke: success, unknown-package, mid-boot, device-not-running, timing) are sufficient to build the parser for those shapes; pm-revoke has no not-declared or unknown-permission Capture and no Capture exists for a declared-but-not-runtime (install-time) permission, so any rule for those shapes needs a new Capture first.
- A device-side read of the granted state (dumpsys package, as used informally in pm-grant.timing.txt for com.android.chrome) is available for the smoke's observation blocks; the Tool itself performs no such read in this horizon (user decision at the horizon 11 preview).
- The test-app variant is a manifest/build.sh change under tools/test-apk only (a <uses-permission> for a Runtime Permission, own package name, own output file), needs no Java change, is outside npm run check, and is rebuilt on demand rather than committed, per the horizon-6 decisions.
- Mid-boot and Device-not-running need no new rule: both commands show Adb's exit-20 `cmd: Can't find service: package` and `adb: device '<serial>' not found` shapes, and the slowest timing (well under 1 s; group slowest 0.889 s x3 -> 5 s) keeps the default 30 s Adb timeout, so adb.ts is not touched.
- The Tool definition goes in a new group file (or the set of files the planner finds least invasive) appended last in main.ts, because existing Tool files stay unchanged; main.ts gets only the new adapter construction and one appended entry.
- The spec (docs/emulator_mcp.md section 16 and section 25) defines no permission-specific error code, so any new code follows the project's naming style, as INVALID_ARGUMENT, COMMAND_FAILED and APP_INSTALL_FAILED did.
- Domain shape stays business with one bounded context (Device Automation) and four layers; Boot port and Ownership is carried forward again because this horizon touches no device lifecycle.
- The real-emulator smoke runs on the same AVD (Medium_Phone_API_36.1, API 36.1) used by earlier horizons and is driven through the server over stdio in the format of docs/smoke/horizon-10-ui-press-key-smoke.md.

**Risks**

- Conflict with a binding decision: decisions.md says 'set_permission: deferred because granting an undeclared permission exits 0 silently and ; & | newline replace the exit code with echo's'. The user's scope answer overrides the deferral, but the plan must close both reasons explicitly and record a new verdict line; shipping without doing so would contradict recorded project memory.
- Silent success for an undeclared permission (pm-grant.not-declared: exit 0, empty output, indistinguishable from pm-grant.success) may not be detectable from the command itself. If no Capture yields a reliable device-side distinction, the Tool can only honestly claim 'accepted', and the description, hint and smoke must say so; claiming 'granted' would repeat the horizon-8 smoke-evidence-honesty failure.
- Building a post-command verification read (dumpsys package parse) before a Capture proves it is needed and parseable would break the binding 'fallback only after a capture shows it is needed' rule; it would also add a second shell command, a second parser and possibly a new ErrorCode, pressing on the 7-phase ceiling.
- Whitelist too narrow or too wide: a syntactic rule that rejects a legitimate permission name (unusual custom permission characters) or accepts a syntactically valid but nonexistent name. The latter is caught by the device (exit 255 Unknown permission) for grant, but no pm-revoke Capture exists for unknown or undeclared permissions, so revoke's failure shapes are partly unknown.
- Uncaptured device refusals: a declared permission that is not a runtime ('changeable') permission, a permission fixed by policy, or revoke of a never-granted permission may print Java exception text or exit codes not in the fixtures; the adapter would map them to COMMAND_FAILED with a stack trace in the message unless a Capture is taken, and vision point 4 forbids raw stack traces reaching the agent.
- The exit-255 Java exception stderr is long (full stack trace); if the adapter passes stderr through Adb's COMMAND_FAILED builder unchanged, a stack trace reaches the agent. Trimming it needs an adapter-local message (as the uninstall adapter did), not an Adb.commandFailed change.
- `pm revoke` kills the target app's process on Android; a smoke that revokes on a running variant app changes device state, so the 'emulator left as found' rule needs an explicit restore step and the Tool description may need to state the side effect (unverified on API 36.1 — needs observation, not assumption).
- Test-app variant may not be a provable target: the permission dialog, targetSdk 36 rules, or an app that never requests the permission could make the granted state read differently than expected; if dumpsys does not show a clear granted=true/false line for the variant, the success path is 'not observable' and must be recorded as such rather than claimed.
- tools/test-apk build depends on the local Android build-tools and an explicit JAVA_HOME (java/javac on PATH are stubs); a manifest change that needs a resource or a new aapt2 flag could break the existing default or --no-launcher builds that horizons 7-9 smoke records rely on.
- A new ErrorCode added speculatively (e.g. a permission-specific code) would violate the first-emitter rule; conversely mapping every permission failure to COMMAND_FAILED loses a distinction the Capture shows (Unknown permission is distinguishable by exit 255 and text). The choice must be made at the plan preview from the fixtures.
- Pressure to edit shared code: reusing an APP_NOT_INSTALLED message/hint helper, adding stdout to Adb.commandFailed, or extracting a shared not-ready hint would change existing Tools' code and is a stop-and-replan unless the user lifts the rule.
- Baseline integrity: the working tree already has uncommitted roadmap-memory changes and untracked files (docs/roadmaps/.tmp, archive files); refs/baselines/horizon-11 must capture that state with the temp-index recipe, or the 'unchanged file' checks will report false differences or miss real ones.
- Emulator availability and timing: the smoke needs a real Booted emulator plus a mid-boot window; if the window cannot be hit in 5 cold-boot attempts the recorded fallback applies, and a command exceeding 30 s or needing an adb.ts edit is a stop-and-replan trigger.
- Scope creep toward the rest of the group: the Permission Name whitelist and the variant app invite adding a text field or a VIEW intent filter 'while we are there' for ui_type / open_url, which the user explicitly deferred.
