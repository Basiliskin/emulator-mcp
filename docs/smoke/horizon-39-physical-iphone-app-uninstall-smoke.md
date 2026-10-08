# Horizon 39 — Physical iPhone app_uninstall smoke run

Date: 2026-10-08
Status: **ran** for cases 1–7; **not run**: a protected app (deliberately, to protect the phone; no request was sent), an Android device (no emulator was started; the Android path is covered by its unchanged unit tests and the router test), and a locked phone.
Device "Sergey Phone" (iPhone 13 Pro), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build`) `node dist/interface/main.js` driven over MCP stdio by a driver script; case 3 started a fresh server process that case 4 reused, and case 7 used its own. Elapsed times are wall-clock around the `app_uninstall` call, measured by the driver. "Listed" is whether the app is in `xcrun devicectl device info apps --include-all-apps`, read about 2 s after the reply, for the cases that watch an app.

**Throwaway app:** `com.dimitrykatz.emulatormcp.throwaway`, a small SwiftUI app built and installed for this run with the person's developer signing, because the person's reinstalled Plank (`dk.bodot.plankfree`) was not on the phone when checked twice. The made-up id was `com.example.emulatormcp.notinstalled`. The only app any request removed is the throwaway; Plank was already absent (case 4), and no other app was named.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `app_uninstall` `"com.dimitrykatz.emulatormcp.throwaway"` | Removes the app, `{ app: { id } }` | Ran. 2.21 s. `{"ok":true,"app":{"id":"com.dimitrykatz.emulatormcp.throwaway"}}`. Listed before: yes; after: no. The app is gone from the phone's listing; no dialog. |
| 2 | `app_uninstall` `"com.dimitrykatz.emulatormcp.throwaway"` | Same reply as probe case B2 (`true`) | Ran. 0.31 s. `{"ok":true,"app":{"id":"com.dimitrykatz.emulatormcp.throwaway"}}`. Listed before: no; after: no. Same `ok` as a real removal; nothing was there to remove. |
| 3 | `app_uninstall` `"com.example.emulatormcp.notinstalled"` | `ok` (probe A1) | Ran. 2.03 s. `{"ok":true,"app":{"id":"com.example.emulatormcp.notinstalled"}}`. First call of a new server process, so the time includes opening the Appium session. |
| 4 | `app_uninstall` `"dk.bodot.plankfree"` | `ok` (probe B2) | Ran. 0.34 s. `{"ok":true,"app":{"id":"dk.bodot.plankfree"}}`. Listed before: no; after: no. Plank had been removed by the probe; the listing was unchanged. Same process as case 3, so a warm session. |
| 5 | `app_uninstall` `"not a bundle id!!"` | Refused before any request | Ran. 0.16 s. `INVALID_ARGUMENT`: Invalid app id: "not a bundle id!!". Nothing was sent to the phone. |
| 6 | `app_uninstall` `""` | Refused before any request | Ran. 0.15 s. `INVALID_ARGUMENT`: Invalid app id: "". Nothing was sent to the phone. |
| 7 | `app_uninstall` `"com.example.emulatormcp.notinstalled"` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.17 s. `APPIUM_UNAVAILABLE`: Appium did not answer at http://127.0.0.1:4799: fetch failed. Nothing was sent to the phone. |

A first attempt at case 1 was made against Plank, which was not installed (listed before: no); it returned `ok` and removed nothing, so it is not counted as a removal. The throwaway was installed afterwards and case 1 was run again.

What the run shows: `ok` does not mean the app was there. Cases 2, 3 and 4 answer exactly like case 1, which really removed an app; only the listing differs. After the run the phone's app list differs from the one recorded before the probe by one line: Plank is gone, which the probe did. WhatsApp and every other app are unchanged.
