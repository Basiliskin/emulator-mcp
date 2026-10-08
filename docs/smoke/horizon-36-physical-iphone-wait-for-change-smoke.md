# Horizon 36 — Physical iPhone screen_wait_for_change smoke run

Date: 2026-10-08
Status: **ran** for cases 1, 2 and 4; case 3 **not run on the phone**. Device "Sergey Phone" (iPhone 13 Pro), UDID `00008110-000C65C82132801E`, USB, Appium 3.8.0 on `http://127.0.0.1:4723`, built server (`npm run build`) `node dist/interface/main.js` driven over MCP stdio. Elapsed times are wall-clock around each call, measured by the driver script.

| # | Call | Expected | Result |
|---|---|---|---|
| 1 | `screen_wait_for_change` `timeout_ms` 10000, phone on Settings, nothing touched | `changed:false` | Ran. Elapsed 17.6 s against `timeout_ms` 10 s. `{changed:false, waited_ms:17366}`. |
| 1b | Same, `timeout_ms` 25000, a failed `ui_tap_element` (no match, no screen change) ran meanwhile | `changed:false` | Ran. Elapsed 32.5 s against `timeout_ms` 25 s. `{changed:false, waited_ms:32348}`. Exceeded 30 s. |
| 2 | `screen_wait_for_change` `timeout_ms` 20000 started, then 3 s later `ui_tap_element` on the Settings search field's "Clear text" button | `changed:true` | Ran. The tap took 12.7 s (it shares Appium with the wait). Wait elapsed 27.6 s against `timeout_ms` 20 s. `{changed:true, waited_ms:27475}`. |
| 3 | `screen_wait_for_change` with the phone locked before or during the call | `UI_DUMP_FAILED` before the first read; `changed:false` for a lock mid-wait | **Not run**: locking the phone from here would leave it locked, and this server never types a passcode. Covered by `wait-for-screen-change.test.ts` with fakes (both readers throw `UI_DUMP_FAILED`). |
| 4 | `screen_wait_for_change` with `APPIUM_URL=http://127.0.0.1:4799` (nothing listening) | `APPIUM_UNAVAILABLE` | Ran. 0.2 s. `APPIUM_UNAVAILABLE`: "Appium did not answer at http://127.0.0.1:4799: fetch failed", hint names the Appium start command. |

Measured per-read time: a single `screen_info` took 9.7 s earlier in this run (foreground read plus tree read); each poll in the wait does the same two reads, so one poll takes about 8 to 10 s. Calls 1, 1b and 2 all ran past `timeout_ms`, and case 1b and case 2's wait ended after 30 s or close to it (32.5 s and 27.6 s). The Tool description now says a call can run well past `timeout_ms` on the phone.

Finding for later horizons: a poll costs a whole pair of Appium reads, so `timeout_ms` is a lower bound on the phone, not a deadline; a caller with a 30 s client timeout should pass a `timeout_ms` of 10000 or less.
