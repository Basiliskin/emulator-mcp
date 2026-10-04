# Horizon 23 — focus pre-filter and screen noise probe

Recorded 2026-10-04 on emulator-5554 (AVD Medium_Phone_API_36.1, API 36). Predictions were written to
`src/infrastructure/android/__fixtures__/focus-prefilter-noise-probe.json` (`plannedBeforeRun`, 2026-10-04T15:28:16Z) before any
timing or capture ran. Raw files sit beside it in `__fixtures__/` (`focus-prefilter-noise.*`).

## Predictions vs measured

| Prediction | Measured | Verdict |
|---|---|---|
| focus read 0.045 s | 5 samples: min 0.045, median 0.046, max 0.055 s (timing.txt) | hit |
| UI dump 2.1 s | 5 samples: min 2.041, median 2.072, max 2.211 s | hit |
| ratio about 45 | 2.072 / 0.046 = 45 | hit |
| no noise on launcher, settings, shade | launcher, settings, text field and Wi-Fi screen: 0 varying nodes. **Shade: 2 varying nodes** | **missed for shade** |
| 0 transient pairs on app switch, 0 flap when idle | idle launcher: 271 reads, 1 distinct value. launcher to settings: 2 values, no transient. settings to launcher: **one `null` read between the two pairs** | **missed** (one transient null) |
| null focus on shade and lock | shade: `Window{... NotificationShade}` (no package/activity pair, parses to null); lock: `null` | hit |
| failing read is DEVICE_NOT_BOOTED | offline, closed, no-service captures give DEVICE_NOT_BOOTED; `device not found` (exit 1) gives COMMAND_FAILED; no timeout produced | partly hit |

Under back-to-back polling a focus read took 0.032 s on average (271 reads, idle-launcher tsv).

## Noise: node-by-node diff across a minute boundary

Three dumps per screen (about :57, :05 and :07 across the boundary), nodes keyed by text + resource-id + class + bounds.

| Screen | Dumps | Nodes | Varying nodes |
|---|---|---|---|
| launcher home | dump.launcher.1-3 | 35 | none |
| Settings | dump.settings.1-3 | 78 | none |
| notification shade | dump.shade.1-3 | 205 (package com.android.systemui) | `com.android.systemui:id/clock` TextView `6:31` to `6:32`; `android:id/time` TextView `44 minutes ago` to `45 minutes ago` |
| focused text field (Settings search, EditText focused=true) | dump.textfield.1-3 | 28 | none (caret not in dump) |
| Wi-Fi settings (intended spinner screen) | dump.progress.1-3 | 70 | none; no ProgressBar or spinner node appeared, so a progress indicator was **not** probed |

The status-bar clock is in the dump only while the shade is open. Launcher and app screens carry no systemui nodes.

## Focus behaviour

- App switch launcher to settings: `NexusLauncherActivity` then `SettingsHomepageActivity`, no transient (app-switch-launcher-to-settings.tsv).
- Settings to launcher: pair, one `null` read, pair (app-switch-settings-to-launcher.tsv). A transient null is a changed focus, so the wait returns changed:true, which is correct since the screen did change.
- Shade open: launcher pair then `NotificationShade` (null) (shade-expand.tsv); close: back to the pair (shade-collapse.tsv). Pair to null and null to pair are both changes.
- Lock: pair then null; unlock: null then pair (lock.tsv, unlock.tsv). Shade open and lock-screen both read null, so null/null gives no early exit.
- Failing reads: `dumpsys-window.mid-boot-offline|closed|no-service` map to DEVICE_NOT_BOOTED; `dumpsys-window.mid-boot-not-found` maps to COMMAND_FAILED. COMMAND_TIMEOUT could not be produced and is inferred from the error code union only.

## Decision

- **Volatile Part** = the nodes with resource-id `com.android.systemui:id/clock` and `android:id/time`, both seen varying in `focus-prefilter-noise.dump.shade.*.xml`. They are matched by exact resource-id (existing `id` field), not by prefix and not by package, because UiElement has no package field and none is added. Nothing else was found varying, so no class-based (ProgressBar, cursor) exclusion is shipped.
- Null/null (both reads) counts as unchanged and falls through to the full dump (lock.tsv, shade-expand.tsv): shade-open reads null, and the shade is where the clock lives, so the Volatile Part rule is what keeps that wait quiet.
- A transient null between two pairs counts as changed (app-switch-settings-to-launcher.tsv); no debouncing.
- Mid-wait focus read failure: swallow COMMAND_FAILED and COMMAND_TIMEOUT (fall through to the dump); DEVICE_NOT_BOOTED and all else propagate (mid-boot-* captures).
