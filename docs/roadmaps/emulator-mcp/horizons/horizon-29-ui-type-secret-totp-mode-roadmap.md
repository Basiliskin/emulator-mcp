# Horizon 29 — TOTP mode for ui_type_secret

## 🎯 What are we trying to achieve?
Let the agent pass a two-factor code screen without a handover. With `kind: totp`, `ui_type_secret` reads a stored seed from the server's environment, works out the current 6-digit code and types it into the focused field. The agent never sees the seed or the code.

## 🧠 Why does this change need to happen?
The Tool types stored usernames and passwords, but many apps then ask for a code that changes every 30 seconds, so today every such sign-in stops and waits for the user. A recorded decision (horizon 27) already says this belongs inside `ui_type_secret`, not a second Tool.

## At a glance
- Phases: 3
- Complexity: Low (one small domain value object, one use-case branch, docs and a smoke run)
- Main risk: the seed is a long-lived credential in the server's environment, and a drifting host clock yields rejected codes
- Testing focus: RFC 6238 test vectors, fake-clock step-boundary tests, no seed or code in any output, user/password behaviour unchanged, a real-emulator comparison with an independent generator

## Order of work
```
Phase 1 — Add TOTP code generator
        ↓  (the Tool needs the code and seed rules to exist and be tested)
Phase 2 — Type a TOTP code with ui_type_secret
        ↓  (docs and smoke describe and prove the shipped Tool)
Phase 3 — Document TOTP and run the smoke
```

```mermaid
graph TD
  A["Add TOTP code generator (add-totp-code-generator)"] --> B["Type a TOTP code with ui_type_secret (type-totp-code-with-ui-type-secret)"]
  B --> C["Document TOTP and run the smoke (document-totp-and-run-smoke)"]
```

## Implementation plan

### Phase 1 — Add TOTP code generator
Technical ID: add-totp-code-generator · Secret · domain · small

**Goal** — Add the pure domain pieces for one-time codes: a `totp` Secret kind that reads APP_TOTP_<PACKAGE>, a validated base32 seed, and an RFC 6238 code computed from a seed and a time. Expected: A `totp` Secret kind and a TotpSeed value object in src/domain/secret that compute RFC 6238 codes and pass the published test vectors.

**Why** — A TOTP code is a 6-digit number that changes every 30 seconds and is computed from a shared secret (the seed) and the current time. ui_type_secret can only look up stored values today, so the code computation and the seed's validity rules must exist first, as pure code with no clock or device access, so they are tested against the published RFC 6238 test vectors.

**Changes**
- In secret-key.ts add 'totp' to SECRET_KINDS and `totp: 'APP_TOTP_'` to PREFIX; the underscore refusal and error wording stay unchanged. Extend secret-key.test.ts: `SecretKey.of('com.example.app','totp')` is APP_TOTP_COM_EXAMPLE_APP.
- Create totp-seed.ts exporting `TotpSeed`: `parse(text)` accepts RFC 4648 base32 case-insensitively, ignores spaces and hyphens and trailing '=', needs at least 16 base32 characters, and throws DomainError INVALID_ARGUMENT whose message never contains the input; `codeAt(seed, epochMs)` returns the 6-digit zero-padded HMAC-SHA1 code for 30-second steps (RFC 4226 dynamic truncation, node:crypto createHmac); `msUntilNextStep(epochMs)` returns the milliseconds left in the current step.
- Create totp-seed.test.ts using the RFC 6238 Appendix B SHA-1 vectors (seed ASCII '12345678901234567890' = base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ; times 59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000 seconds give 94287082, 07081804, 14050471, 89005924, 69279037, 65353130 as 8 digits, so assert the last 6 digits), lower-case and spaced seeds, too-short and non-base32 input, step boundaries, and that an error for a bad seed does not contain the seed.

**Files / areas**
- src/domain/secret/secret-key.ts
- src/domain/secret/secret-key.test.ts
- src/domain/secret/totp-seed.ts
- src/domain/secret/totp-seed.test.ts

**How to verify**
- Codes match RFC 6238: `npx vitest run src/domain/secret/totp-seed.test.ts` passes and contains at least the six RFC 6238 Appendix B SHA-1 vectors (last 6 digits of each).
- Bad seeds are refused without echo: Tests show lower-case, space-separated, hyphenated and '='-padded seeds parse to the same bytes as the canonical form.
- New kind and clean domain layer: `SecretKey.of(AppId.parse('com.example.app'),'totp')` equals 'APP_TOTP_COM_EXAMPLE_APP' in secret-key.test.ts, and the existing user/password tests are unchanged and pass.

**Done when** — A `totp` Secret kind and a TotpSeed value object in src/domain/secret that compute RFC 6238 codes and pass the published test vectors, and every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g1: domain code may import node:crypto (screen-signal.ts does) but not child_process or fs; no import from application, infrastructure or interface
- g2: test seeds are the public RFC 6238 vector or obvious dummies, never a real seed

**Rollback** — Revert the four files with git checkout; nothing else depends on them until phase 2.

<details><summary>Reference: full rubric</summary>

- **rfc-6238-correctness** (min 7): `TotpSeed.codeAt` returns the code the RFC defines for SHA-1, 6 digits, 30-second steps. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: `npx vitest run src/domain/secret/totp-seed.test.ts` passes and contains at least the six RFC 6238 Appendix B SHA-1 vectors (last 6 digits of each). | A time one millisecond before a step boundary and the boundary itself give different codes, and `msUntilNextStep` returns 1 and 30000 respectively.
  - Fail examples: Uses the 8-digit RFC value without taking the last 6 digits. | Treats the seed text as ASCII bytes instead of decoding base32. | Counts steps from the wrong epoch unit (seconds vs milliseconds).
- **seed-validation-and-secrecy** (min 7): `TotpSeed.parse` accepts the common ways a seed is written and refuses everything else with INVALID_ARGUMENT, never repeating the input. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: Tests show lower-case, space-separated, hyphenated and '='-padded seeds parse to the same bytes as the canonical form. | Tests show input shorter than 16 base32 characters, containing '1', '8', '0' or '9', or empty each throw DomainError code INVALID_ARGUMENT, and `String(error)` does not contain the input.
  - Fail examples: The error message includes the offending seed. | A seed with an invalid character such as '1' is silently dropped or treated as a letter.
- **kind-and-layering** (min 7): `totp` is a Secret kind with its own variable prefix, and the domain layer stays free of I/O. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: `SecretKey.of(AppId.parse('com.example.app'),'totp')` equals 'APP_TOTP_COM_EXAMPLE_APP' in secret-key.test.ts, and the existing user/password tests are unchanged and pass. | `npm run lint` and `npm run typecheck` pass; `grep -rn "child_process\|node:fs\|from 'fs" src/domain/secret` finds nothing.
  - Fail examples: TotpSeed reads the system clock itself instead of taking the time as an argument. | The kind is added to SECRET_KINDS but PREFIX lacks it, so the key becomes 'undefined...'.
</details>

### Phase 2 — Type a TOTP code with ui_type_secret
Technical ID: type-totp-code-with-ui-type-secret · Secret · cross-cutting · small

**Goal** — Make `ui_type_secret` with kind `totp` read the seed from APP_TOTP_<PACKAGE>, compute the current code and type it into the focused field, returning only `{ ok, length }`. Expected: ui_type_secret accepts kind `totp`, types the current TOTP code for APP_TOTP_<PACKAGE> under the same foreground and focus checks, and returns only {ok, length}.

**Why** — Two-factor sign-in screens ask for a code that changes every 30 seconds, so the agent cannot be given it ahead of time and must not see the seed. The existing Tool already protects a stored value and checks the foreground app and the focused field, so the code is added as one more kind of Secret instead of a second Tool. This is one small slice across the use case, the server wiring and the Tool text.

**Changes**
- TypeSecret gets two more constructor dependencies, `sleep: (ms) => Promise<void>` and `now: () => number` (the pattern WaitForScreenChange uses); main.ts passes a setTimeout-based sleep and Date.now.
- For kind `totp`: read the value as today (missing gives SECRET_NOT_SET naming APP_TOTP_...), then `TotpSeed.parse`; a bad seed gives INVALID_ARGUMENT 'The value of <KEY> is not a valid TOTP seed' with a hint to use the base32 seed from the service's setup screen, never echoing the value. Do this before touching the device, as the existing parse does.
- Keep the foreground-app and single-focused-editable-field checks exactly as they are. Only after they pass, compute the code: if `msUntilNextStep(now())` is under 3000, `sleep` that long plus 50 ms first so the code does not expire while it is typed; then type `codeAt(seed, now())` through the existing typer, keeping the existing COMMAND_FAILED mapping. Return `{ ok: true, length: 6 }`; never the code or the seed.
- Branch inside TypeSecret with one private method for the totp text; `user` and `password` behaviour and errors stay byte-identical (their tests are untouched).
- Update the Tool description in secret-tools.ts: `kind` is `user`, `password` or `totp`; for `totp` the variable APP_TOTP_<PACKAGE> holds the base32 seed, the current 6-digit code is typed, and it may wait up to about 3 seconds for a fresh code; the existing no-screenshot/no-ui_dump warning also covers the code; add INVALID_ARGUMENT's new seed meaning. The inputShape enum follows SECRET_KINDS automatically.
- In server-instructions.ts add one clause: for a one-time-code field the user has configured a `totp` Secret for, tap the field and call ui_type_secret with kind `totp`; otherwise Hand over. Update tool-definitions.test.ts (and the server-instructions assertions if any) for the new description and enum.
- Tests in type-secret.test.ts with a fake clock and fake sleep: totp types the RFC code for the fake time; less than 3 s left sleeps once for the remaining time plus 50 ms and types the next step's code; a missing variable gives SECRET_NOT_SET with the APP_TOTP_ name; a bad seed gives INVALID_ARGUMENT and nothing is typed and the seed is not in the message; wrong foreground app and no focused field type nothing; the result is `{ok:true,length:6}` and its JSON contains neither the code nor the seed.

**Files / areas**
- src/application/type-secret.ts
- src/application/type-secret.test.ts
- src/interface/main.ts
- src/interface/mcp/secret-tools.ts
- src/interface/mcp/server-instructions.ts
- src/interface/mcp/tool-definitions.test.ts

**How to verify**
- Types a fresh code under existing checks: type-secret.test.ts shows the typed text equals `TotpSeed.codeAt(seed, fakeNow)` for a time with more than 3 s left in the step and that `sleep` was not called.
- Seed and code stay out of every output: A test asserts `JSON.stringify(result)` equals `{"ok":true,"length":6}` for a seed whose code is known.
- user and password behave as before: `git diff HEAD -- src/application/type-secret.test.ts` shows no removed or edited assertion for user or password cases.

**Done when** — ui_type_secret accepts kind `totp`, types the current TOTP code for APP_TOTP_<PACKAGE> under the same foreground and focus checks, and returns only {ok, length}, and every check under *How to verify* passes its bar.

**Depends on** — Add TOTP code generator

**Guards**
- g1: TypeSecret stays in src/application and imports only domain; sleep and now are injected from src/interface/main.ts, so no node I/O import enters application
- g2: no seed or code appears in any tracked test other than the public RFC vector and dummies

**Rollback** — Revert the six files with git checkout; the user and password kinds do not depend on this phase.

<details><summary>Reference: full rubric</summary>

- **totp-typing-behaviour** (min 7): The totp kind types the code for the current time only after the foreground and focus checks pass, and waits for a fresh step when the current one is about to end. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: type-secret.test.ts shows the typed text equals `TotpSeed.codeAt(seed, fakeNow)` for a time with more than 3 s left in the step and that `sleep` was not called. | type-secret.test.ts shows that with under 3000 ms left `sleep` is called once with the remaining time plus 50 ms and the typed text is the next step's code. | Tests show WRONG_FOREGROUND_APP and FIELD_NOT_READY leave the typer uncalled and `sleep` uncalled for totp.
  - Fail examples: Computes the code before the focus check, so the wait is spent and the code is stale when typed. | Sleeps but then types the code computed before the sleep. | Waits for the whole 30 seconds when only a few seconds remain.
- **secret-never-leaves** (min 7): Neither the seed nor the typed code reaches a result, an error message, a hint or a log line. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: A test asserts `JSON.stringify(result)` equals `{"ok":true,"length":6}` for a seed whose code is known. | Tests for a bad seed and for SECRET_NOT_SET assert the error message and hint do not contain the seed text and name only the variable APP_TOTP_... | `grep -n "console\." src/application/type-secret.ts src/domain/secret/totp-seed.ts` finds nothing.
  - Fail examples: The INVALID_ARGUMENT message quotes the first characters of the seed. | The result returns the code so the agent can see it.
- **existing-kinds-unchanged** (min 7): Adding totp does not change the user and password paths, the Tool schema's other fields, or the Tool count. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: `git diff HEAD -- src/application/type-secret.test.ts` shows no removed or edited assertion for user or password cases. | `npm run check` passes, and tool-definitions.test.ts still lists the same twenty-three Tools in the same order with `kind` accepting user, password and totp. | `ui_type_secret`'s description mentions APP_TOTP_<PACKAGE> and still states the no-screenshot/no-ui_dump rule.
  - Fail examples: A shared code path makes the user kind also wait for the step boundary. | The Tool description is updated but the zod enum still lists two kinds because the list was copied.
</details>

### Phase 3 — Document TOTP and run the smoke
Technical ID: document-totp-and-run-smoke · Project documentation and smoke · cross-cutting · small

**Goal** — Tell users and agents how to configure and use a TOTP Secret, and record a real-emulator run that compares the typed code with an independent generator. Expected: Docs and skill describing the totp kind, and docs/smoke/horizon-29-ui-type-secret-totp-smoke.md with predictions and real results (or an honest not-run note).

**Why** — A user must know to put the base32 seed from a service's setup screen into APP_TOTP_<PACKAGE>, and the agent skill must say when to use it and when to hand over instead. The unit tests use fake time; only a run on a real emulator shows the code reaches a field correctly, so the smoke compares what was typed with a separately computed code.

**Changes**
- skills/app-dataset/SKILL.md, 'Sign in to the app': add APP_TOTP_<PACKAGE> (base32 seed) to the variable list; add a step: when a code screen follows sign-in and a totp Secret is configured, tap the code field, call ui_type_secret with kind `totp`, then tap confirm; the no-screenshot/no-ui_dump rule applies to the code too; SECRET_NOT_SET or INVALID_ARGUMENT on totp means Handover, never guess a code.
- GLOSSARY.md: extend the Secret entry to include a one-time-code seed (kind `totp`), keeping the Avoid line; keep SMS and email codes as Handover.
- docs/dataset-emulator-setup.md: one short paragraph on setting APP_TOTP_<PACKAGE> in the server environment, where the seed comes from (the 'can't scan the QR code' text key in the service's 2FA setup), that Google account credentials and codes still never go through the server (recorded decision), and that the host clock must be accurate to a few seconds.
- Create docs/smoke/horizon-29-ui-type-secret-totp-smoke.md in the horizon-26 Predictions/Results layout. Predictions: totp types the code an independent generator (python3 stdlib hmac, or `oathtool` if installed) gives for the same seed within the same 30-second step; length is 6; a bad seed gives INVALID_ARGUMENT without the seed; missing variable gives SECRET_NOT_SET; near a step boundary the Tool waits and types the next code. Method: throwaway seed, com.android.settings Wi-Fi password or search field as the focused editable field, read back the typed text with ui_dump only AFTER the run as the test oracle, then clear the field.
- Run the smoke on a booted emulator if one is available (`device_list`); fill Results from real output and mark any prediction that could not be run as not run. If no emulator can boot, leave Results empty and say so in the roadmap's final report; do not invent results.

**Files / areas**
- skills/app-dataset/SKILL.md
- GLOSSARY.md
- docs/dataset-emulator-setup.md
- docs/smoke/horizon-29-ui-type-secret-totp-smoke.md

**How to verify**
- Docs agree with the code: `grep -n 'APP_TOTP_' skills/app-dataset/SKILL.md docs/dataset-emulator-setup.md` finds the variable in both files, written the same way as in src/interface/mcp/secret-tools.ts.
- Smoke predicts first and reports only what ran: The file has a Predictions table above a Results section, each result row referring to a prediction number.
- Only docs and skill files change: `git diff --name-only HEAD~0` for this phase lists only skills/app-dataset/SKILL.md, GLOSSARY.md, docs/dataset-emulator-setup.md and docs/smoke/horizon-29-ui-type-secret-totp-smoke.md.

**Done when** — Docs and skill describing the totp kind, and docs/smoke/horizon-29-ui-type-secret-totp-smoke.md with predictions and real results (or an honest not-run note), and every check under *How to verify* passes its bar.

**Depends on** — Type a TOTP code with ui_type_secret

**Guards**
- g2: the smoke document holds only a throwaway seed and its code, never a real account seed; the test seed is not committed to .mcp.json
- g1: no file under src/ is touched in this phase

**Rollback** — Revert the four files with git checkout; the code from phases 1 and 2 stands alone.

<details><summary>Reference: full rubric</summary>

- **docs-match-shipped-behaviour** (min 7): Every statement about APP_TOTP_<PACKAGE>, the kind name, error codes and the Handover rule matches the shipped Tool description and errors. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: `grep -n 'APP_TOTP_' skills/app-dataset/SKILL.md docs/dataset-emulator-setup.md` finds the variable in both files, written the same way as in src/interface/mcp/secret-tools.ts. | SKILL.md still says no screenshot and no ui_dump between typing and the confirm tap, and says SECRET_NOT_SET or INVALID_ARGUMENT on totp means Handover. | GLOSSARY.md's Secret entry mentions the one-time-code seed and its `_Avoid_:` line is still present.
  - Fail examples: The skill says to hand the seed to ui_type as an argument. | The setup doc implies Google account codes can use totp, contradicting the recorded decision.
- **smoke-is-honest** (min 7): The smoke document lists predictions before results, and each result comes from a real run or is marked not run. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: The file has a Predictions table above a Results section, each result row referring to a prediction number. | Where a run happened, the typed text read back after the run equals an independently computed code for the same step; where not, the row says `not run` with the reason. | `grep -c` of the throwaway seed in the file is allowed, but no real account seed or password appears anywhere in `git diff`.
  - Fail examples: Results are written from the unit tests instead of the emulator. | The comparison code is computed with this project's own TotpSeed, so a shared bug would pass.
- **diff-scope** (min 7): This phase changes documentation and the skill and nothing else. 10 means no reviewer could ask for more; 8 is a competent, complete implementation; 7 is acceptable.
  - Pass: `git diff --name-only HEAD~0` for this phase lists only skills/app-dataset/SKILL.md, GLOSSARY.md, docs/dataset-emulator-setup.md and docs/smoke/horizon-29-ui-type-secret-totp-smoke.md. | `npm run check` still passes.
  - Fail examples: A source fix found during the smoke is slipped into this phase instead of being recorded as a finding for a later horizon.
</details>

## Discovery Findings
| Area | Finding | File | Implication |
|---|---|---|---|
| Secret kinds | SECRET_KINDS = ['user','password'] with a PREFIX map; the Tool's zod enum is z.enum(SECRET_KINDS), so adding a kind updates the schema automatically. | src/domain/secret/secret-key.ts; src/interface/mcp/secret-tools.ts | Phase 1 adds the kind in one place; the enum follows. |
| Use case | TypeSecret.execute order: lookUpBootedDevice, AppId.parse, SecretKey.of, store read (SECRET_NOT_SET), TypedText.parse (INVALID_ARGUMENT), foreground check, one focused editable field check, typer, result {ok,length}. | src/application/type-secret.ts | The totp branch slots in after the focus checks so the code is fresh when typed. |
| Time | WaitForScreenChange already receives `sleep` and `now` as constructor arguments; no Clock port exists. | src/application/wait-for-screen-change.ts | Inject sleep and now into TypeSecret the same way; no new port. |
| Crypto in domain | src/domain/screen/screen-signal.ts imports node:crypto; lint forbids only child_process and fs in the domain. | src/domain/screen/screen-signal.ts; eslint.config.js | HMAC-SHA1 can live in the domain with no lint change. |
| Wiring | main.ts line ~142 builds TypeSecret with the catalog, uiTreeReader, foregroundAppReader, EnvironmentSecretStore(process.env) and textTyper. | src/interface/main.ts | Phase 2 appends sleep and now arguments there. |
| Docs | skills/app-dataset/SKILL.md 'Sign in to the app' documents APP_USER_/APP_PASS_ and the no-screenshot/no-ui_dump rule; docs/smoke/horizon-26-ui-type-secret-smoke.md is the Predictions/Results model. | skills/app-dataset/SKILL.md; docs/smoke/horizon-26-ui-type-secret-smoke.md | Phase 3 extends both rather than creating new documents. |

## Repo guards this plan works under
| Enforces | When | Where | Phases |
|---|---|---|---|
| Lint layer boundaries (no fs/child_process in domain or application, no upward imports) | `npm run lint` / `npm run check` | eslint.config.js | 1, 2 |
| Nothing secret in tracked files (.mcp.json, dataset, dist git-ignored) | git add | .gitignore | 1, 2, 3 |

The repo has no Claude Code hooks, git hooks, CI workflows or CLAUDE.md.

## Out of Scope
- A second Tool for codes
- otpauth:// URI parsing, SHA-256/512, 8-digit codes, other periods
- Reading seeds from a file, keychain or vault
- Persisting or rotating seeds
- SMS, email and push-approval codes
- Google account sign-in (stays Handover)
- Any iOS behaviour
- The Boot port and Ownership refactoring

## Success Criteria
- Done when: (1) SECRET_KINDS includes `totp` with prefix APP_TOTP_ and TotpSeed matches the RFC 6238 SHA-1 test vectors; (2) ui_type_secret kind `totp` types the current 6-digit code only after the existing foreground-app and single-focused-editable-field checks, waits for a fresh step when under 3 s remain, and returns only {ok:true,length:6}; (3) a missing variable gives SECRET_NOT_SET and an invalid seed gives INVALID_ARGUMENT, neither echoing seed or code; (4) user and password behaviour, the Tool count (23) and their tests are unchanged; (5) the Tool description, server instructions, skills/app-dataset/SKILL.md, GLOSSARY.md and docs/dataset-emulator-setup.md describe the mode and keep Google credentials and SMS/email codes as Handover; (6) a smoke document records a real-emulator comparison with an independent generator, or states honestly that it was not run; (7) npm run check passes and no recorded decision is re-opened.
- Add TOTP code generator: A `totp` Secret kind and a TotpSeed value object in src/domain/secret that compute RFC 6238 codes and pass the published test vectors
- Type a TOTP code with ui_type_secret: ui_type_secret accepts kind `totp`, types the current TOTP code for APP_TOTP_<PACKAGE> under the same foreground and focus checks, and returns only {ok, length}
- Document TOTP and run the smoke: Docs and skill describing the totp kind, and docs/smoke/horizon-29-ui-type-secret-totp-smoke.md with predictions and real results (or an honest not-run note)

## Quality Gate
Lite path. Stages 1, 1.5 (discovery), 3 and 4 were done inline by the orchestrator from files it read directly, not by subagents; the critic/healer gate was **not run** (same as horizons 25, 26 and 28). Accepted debt: rubrics are unreviewed by an independent critic. Recommended before executing if you want a second opinion: `/dima-plan-roadmap-ddd-v5-10 review` on this file.

## Cost
0 Agent calls against a lite budget of 5–7; the orchestrator did every stage itself.

## Full analysis
**Domain shape:** business — Secrets, seeds, one-time codes and the rules for when one may be typed are domain concepts the project glossary already names; phases follow the existing Secret bounded context.

**Assumptions**
- The seed is plain base32 (the setup screen's text key). otpauth:// URIs, other digit counts, periods and hash algorithms are not supported; SHA-1, 6 digits and 30 s are fixed because that is what nearly every service uses.
- Decision 'TOTP is a mode of ui_type_secret, no second Tool' (horizon 27) is binding and is what this horizon implements; its blocker is resolved by this plan.
- The wait threshold is 3 s of remaining step; the server host clock is assumed correct.
- Typing the code reuses the existing typer, so the code is visible in the host process list for the moment it is typed, as the existing caveat says; it is valid for at most 30 s.
- Account sign-in to Google and SMS/email codes stay Handover (recorded decision).

**Risks**
- A seed written to the server environment is a long-lived credential that can generate every future code; the docs say to use a test account's seed only.
- Host clock drift makes a correct seed produce a rejected code; the smoke and docs mention it, the Tool cannot detect it.
- The unit tests use fake time, so only the emulator smoke proves the typed text on a real field.
- A service that locks the account after a few wrong codes could be hit by a drift bug; the waiting rule limits wasted attempts but cannot remove the risk.
