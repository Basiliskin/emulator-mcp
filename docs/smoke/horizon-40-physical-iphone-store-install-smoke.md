# Horizon 40 — app_install_from_store on the iPhone, smoke run

Date: 2026-10-08
Phone: iPhone 13 Pro, UDID `00008110-000C65C82132801E`, Appium 3.8.0 at `http://127.0.0.1:4723`, signed in to the App Store.
How it was called: not through an MCP client. A script loaded the built `dist/` code (the `InstallAppFromStore` use case with `IosStoreAppInstaller` over `AppiumSession`, timeout 50 s, poll 2 s, page settle 4 s, the same values as `main.ts`) and called it with the phone's UDID. Elapsed time is wall-clock around the call. The app list is `AppiumSession.userAppIds` (`mobile: listApps`, User apps): 53 entries before the first case; the counts after each case are in the table.

**Result: the install worked after Redownload support was added.** The free app the person named, Plank (`https://apps.apple.com/us/app/plank/id6753717048`, bundle id `au.com.ocunecu.planker`), was not on the phone, and its App Store page shows `Redownload` (the Apple ID owned it before). The first run (S1) refused it, so the adapter was changed to tap `state=redownload` with label `Redownload` as it does Get (S1c). The person was at the phone and ready; the install finished in 10.7 s and no password sheet was observed by this run (the person may have confirmed on the phone; this run did not see it and did not type anything). No price or Buy button was tapped. The priced-app case was not run.

| # | Case | Status | Call and result | Time | App list after |
|---|---|---|---|---|---|
| S1 | Plank link, before Redownload support | ran, **refused** | `APP_INSTALL_FAILED` — `The App Store page shows "Redownload" (state redownload) instead of Get, so the app may be paid or not available; nothing was tapped` (repeated once, 7.4 s) | 7.6 s | 53, Plank absent |
| S1c | Plank link `https://apps.apple.com/us/app/plank/id6753717048`, with Redownload support | ran, **installed** | `{"app":{"id":"au.com.ocunecu.planker"}}` | 10.7 s | 54, contains `au.com.ocunecu.planker` |
| S2 | Plank id `6753717048` again (already installed) | ran | `APP_INSTALL_FAILED` — `The app already shows Open on the App Store page, so it is installed and its id cannot be read from the page`; nothing tapped | 7.1 s | 54, unchanged |
| S3 | Made-up id `999999999999` | ran | `APP_INSTALL_FAILED` — `The App Store says the app is not available or its page could not be loaded; nothing was tapped` | 8.4 s | 53 |
| S4 | Malformed link `https://apps.apple.com/us/app/plank/idabc` | ran | `INVALID_ARGUMENT` — `Invalid App Store app: "https://apps.apple.com/us/app/plank/idabc"` | 0.2 s | 53 |
| S5 | Priced app's id | not run: no priced app was named | — | — | — |
| S6 | Appium down | ran as an unreachable URL (`APPIUM_URL=http://127.0.0.1:1`); the real Appium was left running | `APPIUM_UNAVAILABLE` — `Appium did not answer at http://127.0.0.1:1: fetch failed` | 0.1 s | not read |

Not verified: the refusal of a real priced page; whether a Get (first-time) install behaves like this Redownload one; whether a confirmation sheet appeared for Redownload. Plank is still installed on the phone.
