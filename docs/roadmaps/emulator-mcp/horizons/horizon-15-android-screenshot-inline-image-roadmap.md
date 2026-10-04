# Horizon 15 — Return the Android screenshot inline to the agent

*A horizon is one bounded slice of the project plan. A phase is one small, separately reviewable step inside it.*

## Executive Summary

### 🎯 What are we trying to achieve?

After this horizon, `screen_screenshot` sends the full-size picture of the emulator screen back to the agent in the same answer, as a second part after the usual JSON. The PNG file is still saved and its path and size are still returned, exactly as today. A failed call returns only the error, never a picture, and the other thirteen tools do not change.

### 🧠 Why does this change need to happen?

Today the tool only saves a file under the computer's temp folder and returns its path. An agent that cannot open files on that computer never sees the screen, so it cannot look at an app and decide what to tap next. This is step 1 of the agreed build order for the Mobbin-style dataset use; shrinking the picture is step 2 (horizon 16).

### At a glance

- **Phases:** 5
- **Complexity:** Medium — small code change, but it edits three files shared by all fourteen tools and depends on how a real agent client handles a ~1.9 MB picture.
- **Main risk:** the agent client rejects, cuts off or shrinks a full-size picture. Phase 1 tests this before any code is written; if it fails the horizon stops and shrinking is planned first.
- **Quality target:** `npm run check` green with no emulator; a probe record and a real-emulator smoke record under `docs/smoke/`.
- **Testing focus:** picture bytes equal the saved file exactly; no picture data inside the JSON text; no picture on any failure; the other tools' answers unchanged; evidence written before it is measured.

## Implementation plan

### Order of work

```
Phase 1 — Test full-size image delivery to Claude Code
        ↓  (starts only if the probe says CONTINUE)
Phase 2 — Return the captured PNG bytes from Take Screenshot
        ↓  (same start condition; runs after phase 2 so its file checks hold)
Phase 3 — Add an image block path to Tool results
        ↓  (needs the bytes from phase 2 and the picture path from phase 3)
Phase 4 — Change screen_screenshot to return the Screenshot inline
        ↓  (needs the finished tool to run against a real emulator)
Phase 5 — Document the inline Screenshot smoke run
```

```mermaid
graph TD
  p0["Test full-size image delivery to Claude Code (client-image-probe)"]
  p1["Return the captured PNG bytes from Take Screenshot (take-screenshot-returns-png-bytes)"]
  p2["Add an image block path to Tool results (mcp-result-image-block-channel)"]
  p3["Change screen_screenshot to return the Screenshot inline (screen-screenshot-inline-image)"]
  p4["Document the inline Screenshot smoke run (horizon-15-emulator-smoke-record)"]
  p0 --> p1
  p0 --> p2
  p1 --> p2
  p1 --> p3
  p2 --> p3
  p3 --> p4
```

### Phase 1 — Test full-size image delivery to Claude Code

Technical ID: `client-image-probe` · Device Automation · cross-cutting · small blast radius

**Goal** — Before any source file is edited, find out whether a real agent client (Claude Code) accepts and shows to the model one full-size Screenshot sent as an Inline Image (an MCP image content block: `{ type: 'image', mimeType: 'image/png', data: <base64> }`) of the real size this horizon will produce: about 1.4 MB of PNG, 1080x2400, about 1.86 MB once base64-encoded. The answer is written down as a short probe record, and it decides whether the rest of the horizon is started at all.

**Why** — The whole horizon rests on one unverified assumption: that an agent client will take a roughly 1.86 MB image in one tool answer and show it to the model. If the client rejects, truncates or shrinks it, the code planned in the next phases would ship something that does not work and the downscaling work planned for horizon 16 has to come first. A throwaway script answers this in minutes, before any code is written.

**Changes**
- Before anything else, create the git baseline ref `refs/baselines/horizon-15` at the current HEAD, for example `git update-ref refs/baselines/horizon-15 HEAD`, and write that commit hash into the probe record. Later phases compare against it. docs/roadmaps/emulator-mcp/blockers.md and discoveries.md already have uncommitted edits from earlier work; leave them as they are. Do not edit any file under src/ in this phase.
- Get one real-size Screenshot PNG to send: reuse a file already saved by the existing horizon-14 `screen_screenshot` Tool under `<system temp folder>/emulator-mcp/screenshots/`, or take a new one with the current build on a Booted Device. Record its path, size in bytes, sha256 and its IHDR width/height (expected about 1,394,752 bytes, 1080x2400). Do not resize or re-encode it.
- Write a throwaway MCP stdio server script OUTSIDE the repository (same precedent as the horizon-14 ad hoc smoke client; it is never committed). It uses the already-installed MCP SDK 1.31.0 from this repo's node_modules (import it by absolute path, since the script lives outside the repo) with `McpServer` and `StdioServerTransport`, and exposes exactly one tool, for example `probe_image`, taking no arguments. The tool reads the PNG and returns two content blocks: first a text block with JSON such as `{ ok: true, screenshot: { path, sizeBytes }, sha256, base64Length }`, second `{ type: 'image', mimeType: 'image/png', data: <standard base64 of the file> }`. The script must write nothing to stdout except the MCP protocol; it may write the byte length of the serialised result (`Buffer.byteLength(JSON.stringify(result))`) to stderr.
- Create docs/smoke/horizon-15-client-image-probe.md and write the PREDICTION into it BEFORE making the call: the client accepts the result, the model is shown the image at full size (not rejected, not truncated, not downscaled), base64 length about 1,859,672 characters for a 1,394,752-byte PNG, serialised result message about 1.86 MB. Also write the stop rule (see below) into the record before the call.
- Register the script with Claude Code as a local MCP server (for example `claude mcp add image-probe -- node <absolute path to the script> <absolute path to the PNG>`), start a session, and ask the model to call the probe tool and describe what it sees, including a small detail of the screen (for example the status-bar clock or a small label) that would be unreadable if the image had been shrunk.
- Record in the probe record: the Claude Code version; the PNG's size, sha256 and dimensions; the base64 length; the serialised message size in bytes; and the outcome as exactly one of 'shown to the model', 'rejected', 'truncated', 'downscaled' or 'not observable', with the evidence for it (the model's description, any warning or error text copied verbatim, and the reason if it could not be observed). Mark the prediction as matched or not matched; do not edit the prediction after the call.
- STOP RULE, to be stated in the record and obeyed: if the outcome is 'rejected', 'truncated' or 'downscaled' (the client cannot show the full-size image), the horizon STOPS with REPLAN_REQUIRED so the downscaling decision (horizon 16) can be brought forward; the remaining four phases are NOT started. If the outcome is 'not observable', record that honestly with the reason, stop, and ask the user how to proceed; never treat it as success. Only 'shown to the model' lets the next phases start. Write the resulting verdict (CONTINUE, REPLAN_REQUIRED, or ASK USER) as the last line of the record.
- Remove the probe server from the Claude Code configuration (for example `claude mcp remove image-probe`) and confirm `git status` shows no new or changed file other than the probe record and the entries `git status` already showed before the phase started (docs/roadmaps/emulator-mcp/blockers.md, discoveries.md, state.md, decisions.md and the horizon-15 roadmap files).

**Files / areas**
- `docs/smoke/horizon-15-client-image-probe.md`

**How to verify**
- Prediction and stop rule are written before the call and never edited: docs/smoke/horizon-15-client-image-probe.md has a prediction section placed above the observation section, and it names all three predicted things: the outcome ('shown to the model' at full size), the base64 length (about 1,859,672 characters for a 1,394,752-byte PNG) and the serialised message size (about 1.86 MB).
- The payload sent is the real full-size PNG and its numbers are measured: The record lists the PNG's path, size in bytes, sha256 and IHDR width and height, and the size is in the range of a real emulator Screenshot (about 1.4 MB, 1080x2400), not a small test image.
- The outcome is one of the five allowed values and is backed by verbatim evidence: The outcome is written as exactly one of: 'shown to the model', 'rejected', 'truncated', 'downscaled', 'not observable'.
- The final verdict follows mechanically from the outcome: The last line of docs/smoke/horizon-15-client-image-probe.md is exactly one of CONTINUE, REPLAN_REQUIRED or ASK USER.
- The probe touches nothing in the repository except its record: `git rev-parse refs/baselines/horizon-15` prints the commit that was HEAD when this phase started (before any horizon-15 source edit), as written in the probe record.

**Done when** — The probe record docs/smoke/horizon-15-client-image-probe.md, containing the prediction written before the call, the measured serialised message size, the observed outcome (shown to the model, rejected, truncated, downscaled or not observable, with evidence) and the resulting verdict CONTINUE, REPLAN_REQUIRED or ASK USER. Every check under *How to verify* passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g5: this phase adds only one Markdown file and edits no source; the throwaway script lives outside the repository, so `npm run check` is unaffected and needs no emulator.
- g4: no console call is added to the repo; the throwaway script keeps stdout for the MCP protocol and uses stderr only.

**Rollback** — Remove the probe server entry from the Claude Code configuration and delete the throwaway script; if the horizon is abandoned, delete the ref with `git update-ref -d refs/baselines/horizon-15`. The probe record stays as evidence for the replan.

<details><summary>Reference — full rubric</summary>

**prediction-and-stop-rule-precede-call** (minScore 8) — The probe record must show a falsifiable prediction and the stop rule as they stood before the probe tool was called, each later marked matched or not matched without being rewritten. 8 = the prediction names outcome, base64 length and serialised message size with concrete numbers and carries a visible matched/not-matched mark; 10 = additionally every predicted number sits next to its observed number so a reader can see each gap, and the record states when the prediction was written relative to the call.

Pass criteria:
- docs/smoke/horizon-15-client-image-probe.md has a prediction section placed above the observation section, and it names all three predicted things: the outcome ('shown to the model' at full size), the base64 length (about 1,859,672 characters for a 1,394,752-byte PNG) and the serialised message size (about 1.86 MB).
- The stop rule appears in the record before the observations and names what happens for each of 'rejected', 'truncated', 'downscaled' and 'not observable'.
- Each predicted item carries an explicit 'matched' or 'not matched' mark, and where the observed number differs from the predicted one both numbers are still visible.
- The prediction text contains no value that could only be known after the call (for example the exact measured serialised byte count or a quoted client message).

Failure examples:
- Plausible honest miss: after the call the developer tidies the prediction so 'about 1.86 MB' becomes the exact measured byte count, which erases the evidence that the prediction was made beforehand.
- Plausible honest miss: the prediction says only 'the client should accept the image', which cannot be marked not matched for truncation or downscaling.
- The stop rule is added to the record only after the outcome was known, worded to fit that outcome.
- Prediction and observation are merged into one paragraph with a single 'works as expected' note.

**real-size-payload-measured** (minScore 7) — The probe must send an unmodified real-size Screenshot and the record must give measured, mutually consistent numbers for it. 8 = path, size in bytes, sha256, IHDR width and height, base64 length and serialised message size are all present and consistent; 10 = additionally the record shows where each number came from (command or stderr line) so a reader could reproduce every figure.

Pass criteria:
- The record lists the PNG's path, size in bytes, sha256 and IHDR width and height, and the size is in the range of a real emulator Screenshot (about 1.4 MB, 1080x2400), not a small test image.
- The recorded base64 length equals 4 * ceil(sizeBytes / 3) for the recorded size in bytes.
- The serialised message size is a number of bytes read from the script's stderr output (Buffer.byteLength of the JSON-serialised result), not an estimate, and it is larger than the base64 length.
- The record states that the file was not resized or re-encoded, and the Claude Code version used is written down.

Failure examples:
- Plausible honest miss: the serialised message size is written as 'about 1.86 MB' copied from the plan instead of the byte count the script printed.
- Plausible honest miss: to get the script working the developer first tested with a small PNG and the recorded sha256 or size belongs to that file, not to the full-size one finally sent.
- The base64 length in the record does not agree with the recorded file size.
- IHDR dimensions are assumed to be 1080x2400 and not read from the file.

**outcome-backed-by-verbatim-evidence** (minScore 8) — The record must name exactly one outcome and the evidence must actually support that outcome over the others, especially 'shown to the model' over 'downscaled'. 8 = one outcome, the model's description quoted, a small on-screen detail checked, any client warning or error copied verbatim; 10 = additionally the record says plainly what the evidence cannot prove (for example that readable small text does not prove the client kept every pixel) rather than overstating it.

Pass criteria:
- The outcome is written as exactly one of: 'shown to the model', 'rejected', 'truncated', 'downscaled', 'not observable'.
- The model's own description of the image is quoted, including a small detail of the screen (for example the status-bar clock or a small label), and the record states whether that detail matches the PNG when opened on the developer machine.
- Any warning or error text from the client is copied word for word, or the record states that none appeared.
- If the outcome is 'not observable', the reason is given; if it is 'shown to the model', the record says what supports full size rather than a shrunk copy, or states that resolution could not be confirmed.

Failure examples:
- Plausible honest miss: 'shown to the model' is recorded because the model answered 'I see an Android home screen', with no small detail checked, which a heavily downscaled image would also produce.
- Plausible honest miss: the client printed a size warning and the record paraphrases it ('it complained a bit about size') instead of copying the text.
- Plausible honest miss: the developer saw a thumbnail in the Claude Code interface and recorded success without asking the model what it sees.
- Two outcomes are given ('shown, possibly downscaled') with no single verdict.

**verdict-obeys-stop-rule** (minScore 8) — The last line of the record must be the verdict the stop rule dictates for the recorded outcome, and no later phase may have been started against that verdict. 8 = the verdict is the last line and maps correctly from the outcome; 10 = additionally, for a non-CONTINUE verdict, the record states what the replan or the user needs to decide and with which measured numbers.

Pass criteria:
- The last line of docs/smoke/horizon-15-client-image-probe.md is exactly one of CONTINUE, REPLAN_REQUIRED or ASK USER.
- The verdict matches the outcome: 'shown to the model' gives CONTINUE; 'rejected', 'truncated' or 'downscaled' gives REPLAN_REQUIRED; 'not observable' gives ASK USER.
- If the verdict is not CONTINUE, `git diff refs/baselines/horizon-15 -- src` prints nothing.

Failure examples:
- Plausible honest miss: the outcome is 'not observable' (the session gave no way to tell) and the verdict is CONTINUE because 'nothing failed'.
- Plausible honest miss: the client downscaled the image but the model could still describe the screen, so the developer records CONTINUE 'because it is good enough'.
- The verdict is written in the middle of the record and a later paragraph softens it.
- Source edits for the next phase are already in the working tree while the verdict is REPLAN_REQUIRED.

**probe-leaves-no-repo-footprint** (minScore 7) — This cross-cutting phase must stay outside every source layer: only the baseline ref and the probe record are added, and the developer machine's client configuration is restored. 8 = baseline ref present, working tree clean apart from the record and the two pre-existing edited files, probe server removed; 10 = additionally the record notes where the throwaway script lived and that it was deleted or kept outside the repository.

Pass criteria:
- `git rev-parse refs/baselines/horizon-15` prints the commit that was HEAD when this phase started (before any horizon-15 source edit), as written in the probe record.
- `git status --short` shows no new or changed file other than docs/smoke/horizon-15-client-image-probe.md and the entries `git status` already showed before the phase started (docs/roadmaps/emulator-mcp/blockers.md, discoveries.md, state.md, decisions.md and the horizon-15 roadmap files).
- No probe script, PNG copy or new dependency is present in the repository, and package.json is unchanged.
- `claude mcp list` no longer shows the probe server.

Failure examples:
- Plausible honest miss: the script is written to a scripts/ or tmp/ folder inside the repository 'just for now' because importing the MCP SDK by relative path was easier, and is left there.
- Plausible honest miss: the baseline ref is created after the probe record was committed, so it no longer points at the commit that was HEAD before the horizon started.
- Plausible honest miss: the probe server entry is left in the Claude Code configuration, so later sessions still load a server that points at a deleted script.
- A copy of the Screenshot PNG is added under docs/smoke/.

Healer hint: The most likely failure is an outcome of 'shown to the model' supported only by a generic description, so re-ask the model for a small on-screen detail, quote its answer verbatim, and if that cannot be done change the outcome to 'not observable' with verdict ASK USER.

</details>

### Phase 2 — Return the captured PNG bytes from Take Screenshot

Technical ID: `take-screenshot-returns-png-bytes` · Device Automation · application · small blast radius

**Goal** — Make the Take Screenshot use case (the application-layer code behind the `screen_screenshot` Tool) hand back the PNG bytes it already captured, next to the saved file's path and size, so an outer layer can later send the Screenshot to the agent as an Inline Image. What the agent receives does not change in this phase.

**Why** — Today the use case captures the Screenshot bytes, saves them through the Screenshot Store, and then throws the bytes away, returning only the file path and size. The bytes must leave the use case before anything can send them to the agent. Doing this first, with the Tool's output held unchanged, keeps the step small and easy to review.

**Changes**
- Start only if the probe record docs/smoke/horizon-15-client-image-probe.md ends with the verdict CONTINUE (the real agent client showed the full-size image to the model). The baseline ref `refs/baselines/horizon-15` already exists from the probe phase; do not recreate it.
- In src/application/take-screenshot.ts change `execute` to return `{ screenshot: { path, sizeBytes }, png }`, where `png` is the same `Uint8Array` the screen capturer returned (the local variable already in scope after `store.save`). Update the return type to `Promise<{ screenshot: { path: string; sizeBytes: number }; png: Uint8Array }>`. Do not re-read the file from disk, do not copy or encode the bytes, and keep the order capture -> save -> return, so a failed save still throws and returns nothing.
- Do not import anything from `@modelcontextprotocol/sdk`, and do not produce base64, anywhere under src/application or src/domain; the bytes stay a plain `Uint8Array`.
- In src/application/take-screenshot.test.ts update the exact-equality assertion (line 55) to expect the new shape, and add an assertion that the returned `png` is the very same object (`toBe`) as the bytes the fake capturer produced and the fake store received. Keep the existing test showing that a store failure rejects.
- In src/interface/mcp/screen-tools.ts change the `screen_screenshot` `run` to await `execute` and return only `{ screenshot: result.screenshot }`, so the bytes do NOT enter the JSON Tool Result yet (otherwise `JSON.stringify` would write them out as a huge numeric-keyed object). The Tool description is not edited in this phase.
- In src/interface/mcp/tool-definitions.test.ts make the fake `takeScreenshot.execute` (line 32) also return `png: new Uint8Array([1, 2, 3])` so it still type-checks; keep the existing assertion that `definition.run(...)` equals exactly `{ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3 } }` unchanged, which proves the bytes are not leaking into the Tool's JSON.
- Run `npm run check` with no emulator running; run `grep -r "@modelcontextprotocol" src/application src/domain` and confirm it prints nothing.

**Files / areas**
- `src/application/take-screenshot.ts`
- `src/application/take-screenshot.test.ts`
- `src/interface/mcp/screen-tools.ts`
- `src/interface/mcp/tool-definitions.test.ts`

**How to verify**
- The returned png is the very same bytes object that was captured and saved: In src/application/take-screenshot.ts `execute` returns `{ screenshot: { path, sizeBytes }, png }` where `png` is the variable that received the capturer's result, and its declared return type is `Promise<{ screenshot: { path: string; sizeBytes: number }; png: Uint8Array }>`.
- A failed save still returns nothing: In src/application/take-screenshot.ts the call to the store's save is awaited before the return statement, and there is no try/catch or finally around it that returns a value.
- The application layer holds plain bytes and no delivery concern: `grep -r "@modelcontextprotocol" src/application src/domain` prints nothing.
- The screen_screenshot Tool's JSON output is unchanged in this phase: In src/interface/mcp/screen-tools.ts the `screen_screenshot` `run` returns an object literal with only the `screenshot` key (not the whole result and not a spread of it).

**Done when** — `TakeScreenshot.execute` in src/application/take-screenshot.ts returns `{ screenshot: { path, sizeBytes }, png }` with `png` being the captured bytes, proven by its unit test, while the `screen_screenshot` Tool's JSON output is still exactly `{ screenshot: { path, sizeBytes } }`. Every check under *How to verify* passes its bar.

**Depends on** — Test full-size image delivery to Claude Code

**Guards**
- g2: take-screenshot.ts imports only from src/domain and src/application as before; no fs, child_process, infrastructure or interface import is added.
- g5: both changed test files run with fake ports and no emulator; `npm run check` is run at the end of the phase.
- g1: no file under src/domain is edited.
- g4: no console call is added.

<details><summary>Reference — full rubric</summary>

**returned-bytes-are-the-captured-object** (minScore 8) — `TakeScreenshot.execute` must hand back the identical `Uint8Array` the screen capturer produced and the Screenshot Store received, with no copy, re-read or encoding. 8 = the code returns the in-scope variable and a test asserts object identity with `toBe` against both the capturer's bytes and what the store was given; 10 = additionally the return type is spelled out explicitly on `execute` and the test would fail if someone swapped in a copy with equal contents.

Pass criteria:
- In src/application/take-screenshot.ts `execute` returns `{ screenshot: { path, sizeBytes }, png }` where `png` is the variable that received the capturer's result, and its declared return type is `Promise<{ screenshot: { path: string; sizeBytes: number }; png: Uint8Array }>`.
- src/application/take-screenshot.test.ts asserts with `toBe` (not `toEqual`) that the returned `png` is the same object the fake capturer returned and the same object the fake store's save received.
- The file contains no `slice`, `Uint8Array.from`, `new Uint8Array(`, `Buffer`, `readFile` or base64 call on the bytes.

Failure examples:
- Plausible honest miss: the test uses `toEqual` on the bytes, which passes even if the use case returns a copy or bytes re-read from the saved file.
- Plausible honest miss: the developer returns a defensive copy (`png.slice()`) to protect against mutation, doubling memory for a 1.4 MB image and breaking the same-bytes rule.
- Plausible honest miss: the identity assertion compares against the capturer's bytes only, so a store that was handed different bytes would go unnoticed.
- The return type is left to inference and silently widens when the store's type changes.

**no-bytes-without-a-saved-file** (minScore 8) — The order capture, then save, then return must be kept, so a Screenshot Store failure rejects and no bytes escape. 8 = the order is intact and the existing store-failure test still exists and passes unchanged in meaning; 10 = additionally the failure test proves the rejection carries the store's error and that no partial result object is produced.

Pass criteria:
- In src/application/take-screenshot.ts the call to the store's save is awaited before the return statement, and there is no try/catch or finally around it that returns a value.
- src/application/take-screenshot.test.ts still contains the test in which the fake store fails, and that test still expects `execute` to reject.
- No code path returns `png` when the store did not report a path and size.

Failure examples:
- Plausible honest miss: wanting the agent to see the screen even when the disk is full, the developer wraps the save in try/catch and returns the bytes with an empty path, which changes the Tool's failure contract.
- Plausible honest miss: while rewriting the exact-equality assertion the store-failure test is edited to check only that 'something' is thrown, or is deleted as redundant.
- The save is started but not awaited before returning, so a late write failure is never seen.

**application-layer-stays-plain-bytes** (minScore 8) — This application-layer deliverable must not learn how the image is sent: no MCP SDK type, no base64, no content-block shape under src/application or src/domain. Lint does not forbid an MCP SDK import here, so this is checked by inspection. 8 = grep is clean and the returned field is a plain `Uint8Array`; 10 = additionally the field name and return type say nothing about transport (no 'base64', 'image block', 'mimeType' or 'content' wording in src/application).

Pass criteria:
- `grep -r "@modelcontextprotocol" src/application src/domain` prints nothing.
- `grep -rn "base64\|mimeType" src/application src/domain` prints nothing.
- `git diff refs/baselines/horizon-15 -- src/domain src/infrastructure` prints nothing.
- src/application/take-screenshot.ts has no new import compared with the baseline.

Failure examples:
- Plausible honest miss: to save the next phase a step, the use case returns `{ screenshot, image: { mimeType: 'image/png', data: base64 } }`, which lint accepts but puts the MCP block shape into the application layer.
- Plausible honest miss: the developer imports a content type from the MCP SDK 'as a type only', reasoning that type imports do not count.
- A helper for base64 encoding is added under src/application for later reuse.

**tool-json-still-path-and-size-only** (minScore 8) — What the agent receives must be exactly `{ screenshot: { path, sizeBytes } }` as before; the new bytes must not enter the JSON. 8 = `run` picks out `screenshot` explicitly and the existing exact-equality assertion is untouched; 10 = additionally the diff touches only the four files named for this phase and the Tool description text is byte-identical to the baseline.

Pass criteria:
- In src/interface/mcp/screen-tools.ts the `screen_screenshot` `run` returns an object literal with only the `screenshot` key (not the whole result and not a spread of it).
- In src/interface/mcp/tool-definitions.test.ts the fake `takeScreenshot.execute` now also returns a `png`, and the assertion that `definition.run(...)` equals exactly `{ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3 } }` is still a strict equality check with the same expected value.
- `git diff refs/baselines/horizon-15 --stat` lists only src/application/take-screenshot.ts, src/application/take-screenshot.test.ts, src/interface/mcp/screen-tools.ts and src/interface/mcp/tool-definitions.test.ts under src/.
- The text of `SCREEN_SCREENSHOT_DESCRIPTION` is unchanged from the baseline.

Failure examples:
- Plausible honest miss: `run` keeps returning the use case's result directly (it type-checks, since the return type is `object`), so `JSON.stringify` writes 1.4 million numeric keys into the Tool Result.
- Plausible honest miss: the run assertion is loosened to `toMatchObject` so it keeps passing after the fake gained a `png`, which stops it from proving that bytes are not leaking.
- Plausible honest miss: the developer already rewords the Tool description to mention the inline image, describing behaviour the Tool does not have yet.

Healer hint: The most likely failure is the Tool's `run` passing the whole use-case result through, so change it to return only `{ screenshot: result.screenshot }` and keep the strict-equality assertion in tool-definitions.test.ts as the proof.

</details>

### Phase 3 — Add an image block path to Tool results

Technical ID: `mcp-result-image-block-channel` · Device Automation · interface · medium blast radius

**Goal** — Give the shared MCP server plumbing a typed way for a Tool to return one PNG image next to its JSON Tool Result: the server sends the JSON as the first text content block, exactly as today, and the image as a second MCP image content block (`{ type: 'image', mimeType: 'image/png', data: <base64> }`). No real Tool uses it yet.

**Why** — Every Tool's answer is currently turned into a single text block by one shared function, so there is no way to send an image. These shared files serve all fourteen Tools, so the new path is added and tested on its own, with throwaway test Tools, before the screenshot Tool is switched over. This keeps the risk of changing another Tool's output visible in one small review.

**Changes**
- Start only if the probe record docs/smoke/horizon-15-client-image-probe.md ends with the verdict CONTINUE.
- In src/interface/mcp/tool-definition.ts add and export a small class `ToolOutputWithPng` with two readonly fields: `data: object` (what goes into the JSON Tool Result) and `png: Uint8Array` (the raw image bytes). A Tool's `run` may return either a plain object, as all Tools do today, or a `ToolOutputWithPng`. The `run` return type stays `Promise<object>`, so no other Tool file needs an edit.
- In src/interface/mcp/server.ts keep `runTool` wrapping every run. Inside the function passed to `runTool`, await `definition.run(...)`; if the value is an `instanceof ToolOutputWithPng`, remember its `png` in a local variable and return its `data` to `runTool`; otherwise return the value unchanged. Then call `toMcpContent(result, png)`. Because the variable is set only after `run` resolved, a thrown error never carries an image.
- In src/interface/mcp/tool-result-mapper.ts change the signature to `toMcpContent(result: ToolResult<object>, png?: Uint8Array): CallToolResult`. Always build the text block first from `JSON.stringify(result)` as today. Only when `result.ok` is true AND `png` is given, push a second block `{ type: 'image', mimeType: 'image/png', data: Buffer.from(png.buffer, png.byteOffset, png.byteLength).toString('base64') }` (standard base64, not URL-safe; Node's built-in Buffer, no new dependency). Keep `isError: true` derived only from `result.ok` being false.
- In src/interface/mcp/server.test.ts, using the existing in-memory client helper, add tests with ad hoc test Tools: (a) a Tool returning `new ToolOutputWithPng({ value: 1 }, bytes)` yields exactly two blocks, text first then image, with `mimeType` 'image/png'; (b) `Buffer.from(image.data, 'base64')` equals the original bytes exactly; (c) the text block parses to exactly `{ ok: true, value: 1 }` and its text contains neither 'png' nor the base64 string; (d) a Tool that throws returns exactly one text block with `isError: true` and no image block; (e) a Tool returning a plain object returns exactly one text block and no `isError`.
- Do not change any existing expected JSON in server.test.ts and do not edit any `*-tools.ts` file in this phase.
- Run `npm run check` with no emulator running.

**Files / areas**
- `src/interface/mcp/tool-definition.ts`
- `src/interface/mcp/tool-result-mapper.ts`
- `src/interface/mcp/server.ts`
- `src/interface/mcp/server.test.ts`

**How to verify**
- The image block decodes to exactly the bytes the Tool returned: A test in src/interface/mcp/server.test.ts, run through the existing in-memory client helper, asserts that the content array has length 2, that the first block has type 'text' and the second has type 'image' with mimeType 'image/png'.
- The JSON Tool Result text never contains the image: A test asserts with strict equality that the parsed text block is exactly `{ ok: true, value: 1 }`, with no `data`, `png` or other extra key.
- No image block on any failure, and isError depends only on ok: A test with a Tool that throws asserts exactly one block of type 'text', `isError: true`, and no block of type 'image'.
- Plain-object Tools behave exactly as before: `git diff refs/baselines/horizon-15 -- src/interface/mcp/server.test.ts` shows only added lines; no existing expected JSON or assertion is changed or removed.
- The new class and the encoding live only in the MCP interface layer: `ToolOutputWithPng` is exported from src/interface/mcp/tool-definition.ts with exactly two readonly fields, `data: object` and `png: Uint8Array`.

**Done when** — `createServer` in src/interface/mcp/server.ts returns a text block followed by an `image/png` image block for a Tool whose `run` returns a `ToolOutputWithPng`, and exactly one text block in every other case, proven by the new tests in src/interface/mcp/server.test.ts. Every check under *How to verify* passes its bar.

**Depends on** — Test full-size image delivery to Claude Code, Return the captured PNG bytes from Take Screenshot

**Guards**
- g5: all new tests use the in-memory MCP client and fake Tools, no emulator; `npm run check` is run at the end of the phase.
- g4: no console call is added; stdout stays reserved for the MCP protocol.
- g3: only src/interface files are edited; nothing under src/infrastructure imports the new class.

<details><summary>Reference — full rubric</summary>

**image-block-bytes-round-trip-exactly** (minScore 8) — For a Tool returning a `ToolOutputWithPng`, the result must be exactly two blocks, text first then image with mimeType 'image/png', and the standard base64 data must decode to the original bytes. 8 = order, count, mimeType and byte equality are asserted for a normal byte array; 10 = additionally a test uses a `Uint8Array` that is a view into a larger buffer (non-zero byteOffset) and bytes that produce '+' or '/' in base64, proving neither the offset nor the alphabet is wrong.

Pass criteria:
- A test in src/interface/mcp/server.test.ts, run through the existing in-memory client helper, asserts that the content array has length 2, that the first block has type 'text' and the second has type 'image' with mimeType 'image/png'.
- The same or another test asserts that `Buffer.from(image.data, 'base64')` equals the original bytes exactly (same length and same contents).
- In src/interface/mcp/tool-result-mapper.ts the encoding uses the bytes' own offset and length (`png.buffer, png.byteOffset, png.byteLength`) and the 'base64' encoding, not 'base64url'.
- The image block has no keys other than type, mimeType and data.

Failure examples:
- Plausible honest miss: the mapper calls `Buffer.from(png.buffer)`, which passes every test built from a fresh `new Uint8Array([...])` but sends the whole underlying buffer when the bytes are a view, as bytes from a child process pipe often are.
- Plausible honest miss: the test checks only that `image.data` is a non-empty string and that there are two blocks, never decoding it.
- Plausible honest miss: the test bytes are `[1, 2, 3]` only, which encode identically in standard and URL-safe base64, so a wrong alphabet is not caught.
- The image block is placed first, breaking clients that parse content[0] as JSON.

**json-text-block-carries-no-image-data** (minScore 8) — The text block must be the Tool Result built from the Tool's `data` only; the bytes are split off before `JSON.stringify`. 8 = a test asserts the parsed text equals exactly `{ ok: true, value: 1 }` and that the raw text contains neither 'png' nor the base64 string; 10 = additionally the text for a `ToolOutputWithPng` Tool is shown to be character-for-character what a plain Tool returning the same data produces.

Pass criteria:
- A test asserts with strict equality that the parsed text block is exactly `{ ok: true, value: 1 }`, with no `data`, `png` or other extra key.
- A test asserts that the raw text of the first block does not contain the substring 'png' and does not contain the base64 string of the bytes.
- In src/interface/mcp/server.ts the value handed to `runTool` for a `ToolOutputWithPng` is its `data`, and the `ToolOutputWithPng` object itself is never passed to `JSON.stringify`.

Failure examples:
- Plausible honest miss: the whole `ToolOutputWithPng` reaches `runTool`, so the JSON becomes `{ ok: true, data: { value: 1 }, png: { '0': 1, ... } }`, and a `toMatchObject` assertion on `ok` still passes.
- Plausible honest miss: the test parses the text and checks `value` is 1 but never checks that no other key is present.
- Plausible honest miss: the developer adds a convenience field such as `imageBytes` or `hasImage` to the JSON, changing the Tool Result shape that the earlier decision fixed.

**image-only-on-success** (minScore 8) — An image may be sent only when the result is ok and bytes were given; every failing run returns one text block with `isError: true`. 8 = the mapper checks both conditions, isError still derives only from `result.ok`, and a throwing Tool is tested; 10 = additionally a direct test of `toMcpContent` with a failure result AND bytes shows no image block, so the guard is proven in the mapper itself and not only by the server never passing bytes.

Pass criteria:
- A test with a Tool that throws asserts exactly one block of type 'text', `isError: true`, and no block of type 'image'.
- In src/interface/mcp/tool-result-mapper.ts the image block is pushed only inside a condition that requires both `result.ok` to be true and `png` to be defined.
- `isError` is set from `result.ok` being false only; it is not affected by whether bytes are present.
- In src/interface/mcp/server.ts the variable holding the bytes is assigned only after `definition.run(...)` has resolved, inside the function passed to `runTool`.

Failure examples:
- Plausible honest miss: the mapper pushes the image whenever `png` is given, without checking `result.ok`; all tests pass because the server happens never to pass bytes on failure, but the rule lives in the wrong place and breaks on the next change.
- Plausible honest miss: only the throwing case is tested, not a failure that arises after `run` returned (for example a Tool that returns a `ToolOutputWithPng` and then fails envelope mapping).
- Plausible honest miss: `runTool` is bypassed for the image path ('the envelope is not needed for binary'), so a thrown error from such a Tool is no longer turned into a failure Tool Result.

**other-thirteen-tools-untouched** (minScore 8) — The shared files serve every Tool, so nothing about a plain-object result may change. 8 = no existing expected JSON in server.test.ts is edited, no `*-tools.ts` file is edited, `run` still returns `Promise<object>`, and a plain-object Tool is tested as one text block with no isError; 10 = additionally detection is by `instanceof ToolOutputWithPng` only, so a Tool that legitimately returns a field called `png` or `data` is provably not mistaken for an image.

Pass criteria:
- `git diff refs/baselines/horizon-15 -- src/interface/mcp/server.test.ts` shows only added lines; no existing expected JSON or assertion is changed or removed.
- `git diff refs/baselines/horizon-15 --stat -- src/interface/mcp` lists no `*-tools.ts` file other than the screen-tools.ts change made in the earlier phase.
- In src/interface/mcp/tool-definition.ts the `run` return type is still `Promise<object>`.
- A new test asserts that a Tool returning a plain object yields exactly one text block and no `isError` property set to true.
- The check in src/interface/mcp/server.ts is `instanceof ToolOutputWithPng`, not a test for a property name.

Failure examples:
- Plausible honest miss: detection is written as `'png' in value`, which works today but would strip a field out of any future Tool's JSON that happens to be named png.
- Plausible honest miss: the `run` return type is changed to a union `object | ToolOutputWithPng` 'for clarity', which forces or invites edits across the other Tool files.
- Plausible honest miss: an existing test's expected content array is rewritten into a shared helper, so the diff no longer shows that the old expected JSON is byte-identical.

**image-concern-contained-in-mcp-interface** (minScore 7) — This interface-layer deliverable must keep the image path inside src/interface/mcp: the carrier class holds raw bytes, base64 is produced in the result mapper only, and nothing inward depends on it. 8 = class in tool-definition.ts with two readonly fields, encoding only in tool-result-mapper.ts, no new dependency; 10 = additionally the class carries no behaviour and no mimeType or base64 field, so it cannot become a general attachment mechanism.

Pass criteria:
- `ToolOutputWithPng` is exported from src/interface/mcp/tool-definition.ts with exactly two readonly fields, `data: object` and `png: Uint8Array`.
- `grep -rn "ToolOutputWithPng" src/domain src/application src/infrastructure` prints nothing.
- `grep -rn "base64" src --include=*.ts` shows matches only in src/interface/mcp/tool-result-mapper.ts and test files.
- `git diff refs/baselines/horizon-15 -- package.json` prints nothing.

Failure examples:
- Plausible honest miss: the class is placed under src/application so the use case can return it directly, which makes the application layer know about a delivery format.
- Plausible honest miss: server.ts base64-encodes the bytes and hands a string to the mapper, splitting the block shape across two files.
- Plausible honest miss: the class is generalised to `ToolOutputWithAttachments` with a list of items and a mimeType, building a shared mechanism for which no second user exists.

Healer hint: The most likely failure is a mapper that encodes `png.buffer` without its offset and length or pushes the image without checking `result.ok`, so fix the mapper to use byteOffset and byteLength under an `ok && png` condition and add one test with a sub-array view and one direct mapper test with a failure result plus bytes.

</details>

### Phase 4 — Change screen_screenshot to return the Screenshot inline

Technical ID: `screen-screenshot-inline-image` · Device Automation · interface · medium blast radius

**Goal** — Make a successful `screen_screenshot` call return two content blocks: first the unchanged JSON Tool Result `{ ok: true, screenshot: { path, sizeBytes } }`, second the full-size Screenshot as an Inline Image (PNG, base64, mimeType image/png). The PNG file is still saved as before. Update the Tool description, the glossary and the decision log to say so.

**Why** — An agent that cannot read files on the computer running the server gets a file path it cannot open, so it never sees the Device's screen. With the bytes available from the use case and the server able to send an image block, the screenshot Tool can now deliver the picture directly. The words agents and developers read (Tool description, glossary, decisions) must change in the same step so they never describe the old behaviour.

**Changes**
- In src/interface/mcp/screen-tools.ts change the `screen_screenshot` `run` to return `new ToolOutputWithPng({ screenshot: result.screenshot }, result.png)`. The input shape stays `{ device: z.string() }`; no new argument.
- Reword `SCREEN_SCREENSHOT_DESCRIPTION` to say that the Tool saves the PNG to a file AND returns the same full-size image inline as a second content block (image/png) after the JSON, that the image is not downscaled, and that the image shows whatever is on the screen (it leaves the protected screenshots folder and enters the conversation). Keep all eight phrases the existing test requires: 'PNG', 'path', 'sizeBytes', 'SCREENSHOT_FAILED', 'DEVICE_NOT_BOOTED', 'device_boot', 'file write', 'emulator-mcp/screenshots'.
- In src/interface/mcp/tool-definitions.test.ts add 'inline' and 'image/png' to the required-phrase list for `screen_screenshot` (line 104), and change the run assertion (lines 152-158) to expect a `ToolOutputWithPng` whose `data` equals exactly `{ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3 } }` and whose `png` is the fake's bytes. Leave the fourteen-Tools-in-order and required-args `['device']` assertions untouched.
- In src/interface/mcp/server.test.ts add tests that register `screenTools` with a fake `takeScreenshot.execute` through `createServer` and call `screen_screenshot` with the in-memory client: success gives exactly two blocks (text, then image with mimeType 'image/png'), the text parses to exactly `{ ok: true, screenshot: { path, sizeBytes } }` with no other key, and the decoded image bytes equal the fake's bytes; a fake that rejects with a device-not-booted error gives exactly one text block with `isError: true` and no image block.
- In GLOSSARY.md update the Screenshot entry (lines 83-85) to say it is saved as a file and also returned to the agent as an Inline Image; update the Take Screenshot entry (lines 99-101) to say it hands back path, size and bytes; add a new 'Inline Image' entry (the MCP image content block carrying the full-size Screenshot in the same tool call result); remove or reword the Screenshot entry's '_Avoid_: image' so it no longer contradicts the new term; add one sentence to the Tool Result entry (lines 35-37) that it is the first text block and never contains image data.
- In docs/roadmaps/emulator-mcp/decisions.md add a horizon-15 entry recorded as an amendment to the horizon-13 `screen_screenshot` decision: input still `{ device }` only, JSON shape unchanged, image added as a separate second content block, always on success, never on failure, full size, no size limit; and that shared files tool-definition.ts, tool-result-mapper.ts and server.ts were edited for it.
- Run `npm run check` with no emulator; confirm `git diff refs/baselines/horizon-15 -- src/interface/main.ts src/infrastructure src/domain package.json` is empty and `grep -r "@modelcontextprotocol" src/application src/domain` prints nothing.

**Files / areas**
- `src/interface/mcp/screen-tools.ts`
- `src/interface/mcp/tool-definitions.test.ts`
- `src/interface/mcp/server.test.ts`
- `GLOSSARY.md`
- `docs/roadmaps/emulator-mcp/decisions.md`

**How to verify**
- The real screen_screenshot definition is tested end to end through createServer: src/interface/mcp/server.test.ts contains a test that registers `screenTools` with a fake `takeScreenshot.execute` through `createServer` and calls `screen_screenshot` with the in-memory client.
- The Tool description says what the agent now receives, including the sensitive-content consequence: `SCREEN_SCREENSHOT_DESCRIPTION` in src/interface/mcp/screen-tools.ts still contains all of: 'PNG', 'path', 'sizeBytes', 'SCREENSHOT_FAILED', 'DEVICE_NOT_BOOTED', 'device_boot', 'file write', 'emulator-mcp/screenshots'.
- Glossary and decision log describe the new result without contradicting themselves: GLOSSARY.md: the Screenshot entry says it is saved as a file and also returned to the agent as an Inline Image; the Take Screenshot entry says it hands back path, size and bytes.
- Only the interface layer and only this one Tool change: `git diff refs/baselines/horizon-15 -- src/interface/main.ts src/infrastructure src/domain package.json` prints nothing.

**Done when** — The `screen_screenshot` Tool definition in src/interface/mcp/screen-tools.ts returns, through `createServer`, the unchanged JSON Tool Result text block followed by the Screenshot as an `image/png` Inline Image block, proven by the new tests in server.test.ts with `npm run check` green. Every check under *How to verify* passes its bar.

**Depends on** — Return the captured PNG bytes from Take Screenshot, Add an image block path to Tool results

**Guards**
- g5: the new tests use a fake `takeScreenshot.execute` and the in-memory client, no emulator; `npm run check` is run at the end of the phase.
- g2: no file under src/application is edited in this phase; base64 and the MCP block shape stay in src/interface/mcp. Because lint does not forbid an MCP SDK import in src/application, the grep check in `changes` covers it.
- g4: no console call is added.

<details><summary>Reference — full rubric</summary>

**real-tool-proven-through-server** (minScore 8) — The two-block success result and the one-block failure result must be proven with the real `screenTools` definition registered through `createServer` and called by the in-memory client, not only at the level of `run`. 8 = success test asserts two blocks in order, strict text equality and decoded-byte equality, and a failure test asserts one text block with `isError: true`; 10 = additionally the failure test asserts the failure code in the JSON and the success text is shown to have no key beyond `ok` and `screenshot { path, sizeBytes }` by strict equality on the parsed object.

Pass criteria:
- src/interface/mcp/server.test.ts contains a test that registers `screenTools` with a fake `takeScreenshot.execute` through `createServer` and calls `screen_screenshot` with the in-memory client.
- That test asserts: content length is 2; the first block is text and parses to exactly `{ ok: true, screenshot: { path, sizeBytes } }` by strict equality; the second block is type 'image' with mimeType 'image/png'; the decoded image bytes equal the fake's bytes.
- A second test, with a fake that rejects with a device-not-booted error, asserts exactly one text block, `isError: true`, and no block of type 'image'.
- In src/interface/mcp/screen-tools.ts `run` returns `new ToolOutputWithPng({ screenshot: result.screenshot }, result.png)`, and src/interface/mcp/tool-definitions.test.ts asserts its `data` by strict equality and its `png` as the fake's bytes.

Failure examples:
- Plausible honest miss: only tool-definitions.test.ts is updated (run returns a `ToolOutputWithPng`), and no test sends the real definition through the server, so a wiring mistake between the definition and the server would not be seen.
- Plausible honest miss: the success text is checked with `toMatchObject({ ok: true })`, which would pass if `png` or `data` leaked into the JSON.
- Plausible honest miss: the failure test checks `isError` but not the number or types of blocks.
- Plausible honest miss: the new tests duplicate the ad hoc test Tools from the previous phase rather than using `screenTools`.

**description-tells-the-agent-the-truth** (minScore 7) — The description an agent reads must match the new behaviour and state that screen content now enters the conversation. 8 = it says the PNG is saved AND returned inline as a second image/png block after the JSON, full size and not downscaled, keeps all eight earlier required phrases, and the phrase test requires 'inline' and 'image/png'; 10 = additionally it states in plain words that the image shows whatever is on the screen and leaves the protected screenshots folder, and that no image is returned on failure.

Pass criteria:
- `SCREEN_SCREENSHOT_DESCRIPTION` in src/interface/mcp/screen-tools.ts still contains all of: 'PNG', 'path', 'sizeBytes', 'SCREENSHOT_FAILED', 'DEVICE_NOT_BOOTED', 'device_boot', 'file write', 'emulator-mcp/screenshots'.
- It also contains 'inline' and 'image/png', and the required-phrase list for `screen_screenshot` in src/interface/mcp/tool-definitions.test.ts includes both.
- It states that the image is the same full-size image as the saved file and is not downscaled.
- It states that the image shows whatever is on the screen and is sent into the conversation, outside the protected screenshots folder.
- It does not say or imply that the image is inside the JSON, and the input is still described as `device` only.

Failure examples:
- Plausible honest miss: the description gains 'returns the image inline (image/png)' and passes the phrase test, but says nothing about sensitive screen content entering the conversation.
- Plausible honest miss: the reworded text drops 'file write' or 'device_boot' and the developer removes the phrase from the test list to make it pass.
- Plausible honest miss: the wording says 'returns base64 PNG data', leading an agent to look for it in the JSON.
- The description still reads as if the agent only gets a file path.

**glossary-and-decision-match-new-behaviour** (minScore 7) — The project's written terms and decisions must describe the Inline Image and keep 'Tool Result' meaning the JSON only. 8 = Screenshot, Take Screenshot and Tool Result entries are updated, an Inline Image entry exists, the old '_Avoid_: image' no longer contradicts it, and decisions.md has a horizon-15 amendment naming every agreed point; 10 = additionally no other sentence in GLOSSARY.md still says the agent only gets a path, and the amendment names the three shared files edited and why that was allowed.

Pass criteria:
- GLOSSARY.md: the Screenshot entry says it is saved as a file and also returned to the agent as an Inline Image; the Take Screenshot entry says it hands back path, size and bytes.
- GLOSSARY.md has a new 'Inline Image' entry describing the MCP image content block that carries the full-size Screenshot in the same tool call result.
- GLOSSARY.md: the Screenshot entry's '_Avoid_: image' is removed or reworded so it does not forbid the new term, and the Tool Result entry says it is the first text block and never contains image data.
- docs/roadmaps/emulator-mcp/decisions.md has a horizon-15 entry written as an amendment to the horizon-13 `screen_screenshot` decision, stating: input still `{ device }` only, JSON shape unchanged, image as a separate second content block, always on success, never on failure, full size, no size limit, and that tool-definition.ts, tool-result-mapper.ts and server.ts were edited.

Failure examples:
- Plausible honest miss: the Inline Image entry is added but the Screenshot entry keeps '_Avoid_: image', so the glossary forbids a word its own new entry uses.
- Plausible honest miss: the Tool Result entry is widened to 'the JSON and any image', making the envelope term ambiguous for later horizons.
- Plausible honest miss: the decision is written as a fresh standalone decision with no reference to the horizon-13 one it amends, so a later reader finds two conflicting shapes.
- Plausible honest miss: the amendment omits 'never on failure' or 'no size limit', the two points most likely to be questioned later.

**change-stays-in-interface-and-one-tool** (minScore 8) — This interface-layer phase must not reach into other layers or widen the Tool's contract: raw bytes are passed to the carrier, encoding stays in the mapper, the input stays `{ device }`, and saving is untouched. 8 = the named diffs are empty, no src/application file is edited in this phase, and the input shape is unchanged; 10 = additionally screen-tools.ts contains no base64, Buffer or mimeType code at all, and the fourteen-Tools and required-args assertions are byte-identical to the baseline.

Pass criteria:
- `git diff refs/baselines/horizon-15 -- src/interface/main.ts src/infrastructure src/domain package.json` prints nothing.
- `grep -r "@modelcontextprotocol" src/application src/domain` prints nothing, and src/application has no change beyond what the take-screenshot phase made.
- The `screen_screenshot` input shape in src/interface/mcp/screen-tools.ts is still `{ device: z.string() }` with no added argument.
- src/interface/mcp/screen-tools.ts contains no base64 encoding; it passes `result.png` to `ToolOutputWithPng` unchanged.
- In src/interface/mcp/tool-definitions.test.ts the fourteen-Tools-in-order assertion and the required-args `['device']` assertion are unchanged.

Failure examples:
- Plausible honest miss: an optional `inline` argument is added 'so agents can save tokens', which breaks the fixed input shape and was explicitly left out.
- Plausible honest miss: screen-tools.ts encodes the bytes to base64 itself and passes a string, duplicating what the mapper does.
- Plausible honest miss: the file store or screen capturer under src/infrastructure is touched to 'return the bytes more conveniently', which is a stop-and-replan condition.
- Plausible honest miss: a size check with a new error code is added for large images, although no limit was agreed.

Healer hint: The most likely failure is documentation that passes the phrase test but still contradicts itself, so remove or reword the Screenshot entry's '_Avoid_: image', add the sensitive-content sentence to the Tool description, and make the decisions.md entry an explicit amendment of the horizon-13 decision.

</details>

### Phase 5 — Document the inline Screenshot smoke run

Technical ID: `horizon-15-emulator-smoke-record` · Device Automation · interface · small blast radius

**Goal** — Run the built server against a real booted Android emulator through an MCP stdio client, write down what was predicted and what actually came back for `screen_screenshot`, and save that as the horizon's smoke record. Compare the real server's behaviour in a real agent client with the earlier probe record, and use what was observed to close the open question about clients that cannot read the temp folder.

**Why** — Unit tests use fake bytes and an in-memory connection, so they cannot show that a real 1.4 MB Screenshot travels intact over the real stdio connection or how big the message is. The opening probe showed that the agent client accepts a full-size image from a throwaway script; this run confirms the real Tool behaves the same way. Every earlier horizon ended with a written real-emulator run, and this horizon's quality bar asks for the same.

**Changes**
- Run `npm run build`. Write a new ad hoc smoke client OUTSIDE the repository (as in horizon 14: a small Node script using the MCP SDK's `StdioClientTransport` to spawn `node dist/interface/main.js`); nothing reusable exists in the repo and the client is not committed.
- Create docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md and write the predictions into it BEFORE making the calls: two blocks (text, image), mimeType image/png, decoded length == `sizeBytes` == size on disk, same sha256, IHDR size equal to `wm size` (1080x2400 on the smoke emulator), base64 length about 1,859,672 characters for a 1,394,752-byte PNG, elapsed time well under the 60 s client limit, and the real agent client showing the image to the model just as docs/smoke/horizon-15-client-image-probe.md recorded for the throwaway script.
- For at least one successful `screen_screenshot` call on a Booted Device record: block count and types in order, mimeType, that the text block JSON has only `ok` and `screenshot { path, sizeBytes }`, decoded image length vs `sizeBytes` vs on-disk size, sha256 of decoded bytes vs sha256 of the saved file, PNG signature and IHDR width/height vs `adb shell wm size`, the size in bytes of the whole serialised MCP result message, and elapsed milliseconds.
- Record at least one failure call (for example an unknown device name giving DEVICE_NOT_FOUND, or a shut-down device giving DEVICE_NOT_BOOTED) showing exactly one text block, `isError: true` and no image block. Also call one other Tool (for example `device_list`) and record that it still returns exactly one text block, and that `tools/list` still shows fourteen Tools with `screen_screenshot` taking `device` only.
- Call `screen_screenshot` once from a real agent client (Claude Code with this server configured) and record whether the model actually sees the image: write 'observed' with what was seen, or 'not observable' with the reason. Never assume it. This is the second observation, not the first: cite docs/smoke/horizon-15-client-image-probe.md as the earlier evidence and state whether the real Tool's outcome and serialised message size match what the probe recorded; record any difference as a finding.
- Mark each prediction as matched or not matched; if any does not match, record it as a finding in the smoke record rather than editing the prediction.
- In docs/roadmaps/emulator-mcp/blockers.md resolve IN PLACE the horizon-13 open question at line 99 ('Can the MCP client that calls the Tool actually read a file under the system temp folder...'): state that the image is now delivered inline, cite the probe record and the smoke record, and state client display as observed or not observable. Keep the file's pre-existing uncommitted edits intact.
- Run `npm run check` once more with no emulator running and note the result in the smoke record.

**Files / areas**
- `docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md`
- `docs/roadmaps/emulator-mcp/blockers.md`

**How to verify**
- Every prediction is written before the calls and judged afterwards without editing: docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md has a predictions section placed before the results, listing: two blocks (text, then image), mimeType image/png, decoded length == sizeBytes == size on disk, same sha256, IHDR equal to `wm size`, base64 length, elapsed time against the 60 s client limit, and the real agent client showing the image as the probe record reported.
- Full-size, unmodified delivery is shown with measured values, not assertions: The record gives three numbers for one successful call: decoded image length, `sizeBytes` from the JSON, and the file's size on disk, and all three are equal.
- A failing call and an unrelated Tool are observed on the real server: The record shows at least one failing `screen_screenshot` call with: the input used, the number of content blocks (exactly one), its type (text), `isError: true`, the error code from the JSON (for example DEVICE_NOT_FOUND or DEVICE_NOT_BOOTED), and an explicit statement that no image block was present.
- The real agent client is actually called and the result is compared with the probe: The record states that `screen_screenshot` was called once from Claude Code with this server configured, and writes the result as 'observed' with the model's description quoted, or 'not observable' with the reason.
- The blocker is resolved in place, with honest wording, and nothing else changes: In docs/roadmaps/emulator-mcp/blockers.md the existing open question about an MCP client reading a file under the system temp folder is marked resolved at its original position; no duplicate entry for it is added elsewhere.

**Done when** — The smoke record docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md, containing predictions written before the calls and the measured results for one success, one failure and one real-agent-client observation compared against the probe record. Every check under *How to verify* passes its bar.

**Depends on** — Change screen_screenshot to return the Screenshot inline

**Guards**
- g5: this phase changes only Markdown files; `npm run check` is re-run with the emulator not required and its result is noted in the smoke record.

<details><summary>Reference — full rubric</summary>

**predictions-fixed-before-the-run** (minScore 8) — The smoke record must show each prediction as made before the run, each marked matched or not matched, with every mismatch kept as a finding. 8 = all predicted items (block count and order, mimeType, length equalities, sha256 equality, IHDR equal to wm size, base64 length, elapsed time under the 60 s limit, real-client display) are listed up front and each is marked; 10 = additionally predicted and measured values sit side by side for every numeric item and at least one honest deviation or surprise, however small, is discussed rather than smoothed over.

Pass criteria:
- docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md has a predictions section placed before the results, listing: two blocks (text, then image), mimeType image/png, decoded length == sizeBytes == size on disk, same sha256, IHDR equal to `wm size`, base64 length, elapsed time against the 60 s client limit, and the real agent client showing the image as the probe record reported.
- Each prediction carries an explicit 'matched' or 'not matched' mark.
- Any 'not matched' item appears in a findings section with the predicted and the observed value both visible; the prediction text itself is not altered.
- The predictions contain no value that could only be known after the run (for example this run's exact byte count, hash or elapsed milliseconds).

Failure examples:
- Plausible honest miss: the prediction for size is updated after the run from 'about 1,394,752 bytes' to this run's exact size because the screen content differed, hiding that the baseline number did not hold.
- Plausible honest miss: the predictions are written as a checklist that is simply ticked, with no predicted values, so nothing could have come out 'not matched'.
- Plausible honest miss: the real-client prediction is missing because that call was made last and treated as a separate note.
- A mismatch is explained away in prose with no entry in the findings.

**byte-identity-shown-with-raw-numbers** (minScore 8) — For at least one successful call the record must give the actual measured values that prove the image block is the saved file, bit for bit and at full size. 8 = three lengths, two sha256 values, PNG signature, IHDR dimensions, the `adb shell wm size` output, serialised message size in bytes and elapsed milliseconds are all written as values; 10 = additionally the command or code line that produced each value is shown, and the text block JSON is quoted verbatim so a reader can see it has only `ok` and `screenshot { path, sizeBytes }`.

Pass criteria:
- The record gives three numbers for one successful call: decoded image length, `sizeBytes` from the JSON, and the file's size on disk, and all three are equal.
- The record gives two sha256 values written out in full, one of the decoded image bytes and one of the saved file, and they are identical.
- The record states the PNG signature check and the IHDR width and height, and quotes the output of `adb shell wm size` from the same emulator.
- The record gives the size in bytes of the whole serialised MCP result message as a measured number, and the elapsed time in milliseconds.
- The text block JSON for the success call is quoted and has only `ok` and `screenshot` with `path` and `sizeBytes`; block count, types in order and mimeType are stated.

Failure examples:
- Plausible honest miss: the record says 'sha256: match' or shows one hash only, so the reader cannot see that two things were compared.
- Plausible honest miss: the serialised message size is derived from the base64 length ('about 1.86 MB') because the ad hoc client only sees parsed results and measuring the raw line needed extra work.
- Plausible honest miss: `wm size` is taken from the horizon-14 record (1080x2400) instead of being run on the emulator used this time.
- Plausible honest miss: the sha256 of the saved file is computed from the bytes the client just decoded and wrote out, not from the file at the `path` the Tool returned.

**failure-and-neighbour-tool-observed** (minScore 7) — The record must show from the real built server that failures carry no image and that other Tools are unaffected. 8 = one failure call with block count, isError and the error code recorded, one other Tool with its block count, and `tools/list` showing fourteen Tools with `screen_screenshot` taking `device` only; 10 = additionally two different failure kinds are recorded (for example unknown device and a device that is not booted) with their verbatim JSON.

Pass criteria:
- The record shows at least one failing `screen_screenshot` call with: the input used, the number of content blocks (exactly one), its type (text), `isError: true`, the error code from the JSON (for example DEVICE_NOT_FOUND or DEVICE_NOT_BOOTED), and an explicit statement that no image block was present.
- The record shows one other Tool call (for example `device_list`) with its block count stated as exactly one text block.
- The record states the number of Tools returned by `tools/list` (fourteen) and the input schema of `screen_screenshot` showing `device` as its only argument.
- The record states which build was run (`npm run build` then `node dist/interface/main.js`) and that the client was an ad hoc script kept outside the repository.

Failure examples:
- Plausible honest miss: the failure call is recorded only by its JSON text, with the block count and the absence of an image block never stated, since the smoke client printed content[0] only.
- Plausible honest miss: the failure case is an invalid-argument call rejected before the Tool runs, which does not exercise the Tool's own failure path.
- Plausible honest miss: `tools/list` is summarised as 'unchanged' without the count or the `screen_screenshot` schema.
- The other-Tool check is skipped because unit tests already cover it.

**real-client-observation-compared-with-probe** (minScore 8) — The record must contain a second, separate observation from Claude Code using the real server, stated as 'observed' or 'not observable' and never assumed, and compared with the probe record. 8 = one real call is made, the model's description is quoted or the reason it could not be observed is given, the probe record is cited, and outcome and serialised message size are compared; 10 = additionally any difference from the probe (size, wording of a client warning, visible detail) is listed as a finding with both values, and the Claude Code version is given for both runs.

Pass criteria:
- The record states that `screen_screenshot` was called once from Claude Code with this server configured, and writes the result as 'observed' with the model's description quoted, or 'not observable' with the reason.
- The record cites docs/smoke/horizon-15-client-image-probe.md by path as the earlier evidence.
- The record states whether the outcome matches the probe's outcome and gives both serialised message sizes (probe and this run) as numbers.
- Any difference between the probe and this run is written as a finding; if there is none, the record says so explicitly.

Failure examples:
- Plausible honest miss: the record says 'same as the probe, image is shown' without a new call, because the probe already answered the question.
- Plausible honest miss: the developer saw the image in the Claude Code interface and wrote 'observed', without asking the model what it sees, so display to the model is assumed.
- Plausible honest miss: the comparison covers the outcome but not the message size, although the real Tool's JSON text block differs from the probe's.
- Plausible honest miss: the client could not be set up and the item is silently dropped instead of being recorded as 'not observable' with the reason.

**open-question-closed-in-place-with-evidence** (minScore 7) — The horizon-13 open question in blockers.md must be resolved where it stands, citing both records and stating client display as observed or not observable, and this interface-level record phase must change only Markdown. 8 = the existing entry is edited in place with both citations and the observed/not-observable wording, earlier uncommitted edits are intact, and the final `npm run check` result is noted in the smoke record; 10 = additionally the resolution states what remains unproven (for example other agent clients, larger screens) rather than declaring the question closed for every client.

Pass criteria:
- In docs/roadmaps/emulator-mcp/blockers.md the existing open question about an MCP client reading a file under the system temp folder is marked resolved at its original position; no duplicate entry for it is added elsewhere.
- The resolution says the image is now delivered inline, cites docs/smoke/horizon-15-client-image-probe.md and docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md by path, and states client display as 'observed' or 'not observable'.
- The other pre-existing uncommitted changes in blockers.md and discoveries.md are still present and unaltered.
- `git status --short` shows no changed or new file under src/, and no smoke client script inside the repository.
- The smoke record notes the result of running `npm run check` with no emulator running after the smoke.

Failure examples:
- Plausible honest miss: a new 'resolved in horizon 15' entry is appended at the end of blockers.md and the original question is left open above it.
- Plausible honest miss: the resolution says 'solved: agents can now see the screen' although the real-client observation was 'not observable', or holds for Claude Code only.
- Plausible honest miss: while editing blockers.md the developer reformats or discards the file's earlier uncommitted edits (for example by checking the file out first).
- Plausible honest miss: a small fix to source found during the smoke is made in this phase instead of being recorded as a finding.

Healer hint: The most likely failure is equality claimed without the raw values or a message size that was estimated, so re-run the ad hoc client to print both sha256 values, the three lengths and the measured serialised byte count, and paste them verbatim next to the untouched predictions.

</details>

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| Where run() becomes MCP content | The only conversion point is server.ts:13: `async (args, extra) => toMcpContent(await runTool(() => definition.run(args, { signal: extra.signal })))`. `toMcpContent(result: ToolResult<object>): CallToolResult` (tool-result-mapper.ts:4-7) builds exactly one block, `[{ type: 'text', text: JSON.stringify(result) }]`, and sets `isError: true` when `result.ok` is false. Both functions have a single call site/definition (grep confirms no other users). | src/interface/mcp/server.ts | The change is confined to this one line plus the mapper; the plan must keep `runTool` wrapping every run and keep the isError rule derived from `result.ok`. |
| No attachment channel exists today | `ToolDefinition.run` and `defineTool`'s `run` are both typed `Promise<object>` (tool-definition.ts:11 and :18); `runTool` does `ok(await behaviour())` which spreads the returned object into `{ ok: true, ...data }` (tool-result.ts:12-14, 26-32), and the mapper stringifies all of it. Nothing can carry a non-JSON value: a Uint8Array field returned from run() would be spread into the envelope and serialised by JSON.stringify as a numeric-keyed object of ~1.4 M entries. | src/interface/mcp/tool-definition.ts | A typed attachment path has to be designed (for example, the screen_screenshot definition's run result carrying the image separately, split off in the interface layer before or around `runTool`); the plan must state where the bytes are removed from the object before `ok()`/`JSON.stringify`, and add a test that the text block has no image data. |
| TakeScreenshot.execute return and bytes in hand | `execute(input: { readonly device: string }): Promise<{ screenshot: { path: string; sizeBytes: number } }>` (take-screenshot.ts:13-18). The local `png` (a `Uint8Array` from `capturer.capture`, line 15) is still in scope after `await this.store.save(device, png)` on line 16 and is simply not returned. | src/application/take-screenshot.ts | Returning the bytes needs a one-line change to the use case's return value and type, with no re-read from disk; save-then-return ordering is already what the code does, so a store failure naturally yields no image. |
| Domain ports and store return | `ScreenCapturer.capture(device: BootedDevice): Promise<Uint8Array>` (screen-capturer.ts:3-5); `ScreenshotStore.save(device, png: Uint8Array): Promise<SavedScreenshot>` with `SavedScreenshot { path; sizeBytes }` (screenshot-store.ts:3-10). `FileScreenshotStore.save` returns `{ path, sizeBytes: png.byteLength }` (file-screenshot-store.ts:63) and does not return or copy the bytes. | src/domain/screen/screenshot-store.ts | No domain port or infrastructure change is needed; the bytes type throughout is plain `Uint8Array`, so the interface layer should encode with `Buffer.from(png).toString('base64')` (or equivalent view over the same buffer). |
| MCP SDK 1.31.0 content types | Installed SDK is 1.31.0 (package.json pins it exactly). `ImageContentSchema` is `{ type: 'image', data: Base64Schema, mimeType: string, annotations? }` (dist/esm/types.js:1034), is a member of `ContentBlockSchema` (1131-1137), and `CallToolResultSchema.content` is `z.array(ContentBlockSchema)` (1296). `Base64Schema` (line 750) validates with `atob(val)` in a refine. | node_modules/@modelcontextprotocol/sdk/dist/esm/types.js | No SDK upgrade is needed and `CallToolResult['content']` already type-checks an image block; note the SDK client runs `atob` over the ~1.86 MB string when parsing the result, so standard (not URL-safe) base64 is required and the unit test through the SDK client will exercise that validation. |
| registerTool handler typing | `server.registerTool(name, { description, inputSchema }, cb)` types `cb` as `ToolCallback<Args>` = `(args, extra) => CallToolResult \| Promise<CallToolResult>` (server/mcp.d.ts:250, 261). The mapper already imports `CallToolResult` as a type from '@modelcontextprotocol/sdk/types.js' (tool-result-mapper.ts:1). | node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.d.ts | The handler return type needs no change; the mapper can push a second block onto the same `content` array without touching the registration call's shape. |
| guard g2: application layer imports | eslint.config.js:43-45 forbids src/application from importing `**/infrastructure`, `**/interface` and the fs/child_process modules. It does not restrict '@modelcontextprotocol/sdk' by name, so an SDK type in application would pass lint even though the task's success definition forbids it. | eslint.config.js | The plan must keep any attachment/image type that take-screenshot.ts returns defined in application or domain as raw `Uint8Array`, with base64 and the MCP block built only in src/interface/mcp; because lint will not catch an SDK import in application, a grep check (no '@modelcontextprotocol' under src/application or src/domain) should be an explicit acceptance step. |
| guard g1: domain layer imports | eslint.config.js:39-41 forbids src/domain from importing application, infrastructure, interface, and fs/child_process. The domain screen folder today holds only screen-capturer.ts, screenshot-store.ts and screenshot-file-name.ts (+test). | eslint.config.js | The domain needs no edit for this horizon; if the plan adds a domain type for the captured Screenshot it must be self-contained and import nothing from the other layers. |
| Existing tests asserting screen_screenshot results | take-screenshot.test.ts:55 asserts `expect(result).toEqual({ screenshot: { path: SAVED.path, sizeBytes: SAVED.sizeBytes } })` (strict toEqual, so an added bytes field fails it); it already has the bytes fixture `PNG` (line 11) and checks `store.calls[0]?.png` is the same reference (line 59). tool-definitions.test.ts:152-158 asserts `definition.run(...)` toEqual `{ screenshot: { path: '/artifacts/shot.png', sizeBytes: 3 } }` using a fake `takeScreenshot.execute` that returns no bytes (also the fake on line 32). | src/application/take-screenshot.test.ts | Both exact-equality assertions and both fakes must be updated deliberately in the same phase that changes the execute/run return shape; `ScreenToolUseCases.takeScreenshot` is `Pick<TakeScreenshot, 'execute'>` (screen-tools.ts:15), so the fakes stop type-checking the moment execute's return type gains the bytes. |
| Existing tests for other Tools and the server | server.test.ts never asserts content length: its helper `textOf` (lines 19-22) reads only `content[0].text`, and the assertions are `JSON.parse(textOf(result))` toEqual at lines 61, 70-73, 80, plus the SDK validation-error case at 84-91. It uses an in-memory SDK Client (`InMemoryTransport.createLinkedPair`, lines 11-17) with ad hoc `echo_tool` definitions, not screen_screenshot. There is no tool-result-mapper test file; tool-result.test.ts covers ok/fail/toFailure/runTool only. | src/interface/mcp/server.test.ts | Text-first ordering keeps every existing server test green without edits; the new two-block, base64 round-trip, failure-one-block and unchanged-single-block tests can be added in server.test.ts with the existing `connect` helper, and a `content` length-1 assertion for a non-image Tool has to be newly written since none exists. |
| Tool description test | tool-definitions.test.ts:104 requires the screen_screenshot description to contain 'PNG', 'path', 'sizeBytes', 'SCREENSHOT_FAILED', 'DEVICE_NOT_BOOTED', 'device_boot', 'file write', 'emulator-mcp/screenshots'. The current text (screen-tools.ts:5-12) starts 'Saves a PNG image ... to a file' and says 'Returns `{ screenshot: { path, sizeBytes } }`' with no mention of an inline image. The same file asserts fourteen Tools in order (lines 56-71) and required args `['device']` (line 88). | src/interface/mcp/tool-definitions.test.ts | The reworded description must keep all eight phrases, and the plan should add an 'inline'/'image' phrase to that phrase list so the new wording is pinned; the tool count and input-shape assertions stay untouched. |
| Wiring in main.ts | main.ts:82-83 builds `new AndroidScreenCapturer(adb)` and `new FileScreenshotStore({ artifactsDirectory: join(tmpdir(), 'emulator-mcp'), now })`; line 102 registers `...screenTools({ takeScreenshot: new TakeScreenshot([catalog], screenCapturer, screenshotStore) })`. | src/interface/main.ts | No wiring change is expected: the constructor arguments and the screenTools call stay the same, so main.ts should show a zero-line diff against the horizon-15 baseline unless the design adds a new collaborator. |
| Smoke client | No reusable stdio smoke client exists in the repo: `tools/` contains only `test-apk`, and the horizon-14 smoke doc states the calls were made 'with an ad hoc client kept outside the repo (`node smoke14.mjs <output.md>`, using the MCP SDK's StdioClientTransport to spawn `node dist/interface/main.js`)'. That client printed only the result text and `isError`; it recorded no content-block count or types. | docs/smoke/horizon-14-screen-screenshot-smoke.md | The smoke phase must budget writing a new ad hoc client (outside the repo, per precedent) that additionally records block count/types, mimeType, decoded length and sha256 against the file, and the serialised result message size; nothing can be reused from the repo and it needs `npm run build` first (S0). |
| Measured PNG size and timings | Horizon-14 smoke measured every Screenshot at 1,394,752 bytes, IHDR 1080x2400 equal to `wm size`, sha256 bf6374c6..., with elapsed 761-1422 ms per call against a 60000 ms client limit (S3-S5). Failure cases S6, S7, S9, S9a, S10 returned one text result with `isError: true`; S8 (missing `device`) is rejected by the SDK with MCP error -32602 before the server's mapper runs. | docs/smoke/horizon-14-screen-screenshot-smoke.md | Predictions for horizon 15 can be concrete: base64 length 1,859,672 characters for that PNG (4 * ceil(1394752 / 3)), so the result message is about 1.86 MB; the missing-argument case never reaches the mapper and so cannot carry an image by construction. |
| Glossary and project memory entries to amend | GLOSSARY.md:83-85 defines Screenshot as '...saved as a file the agent is given the path of' (and lists 'image' under Avoid); Tool Result (35-37) is 'either the data asked for, or an error with a code, a message and an optional hint'; Artifacts Directory is at 91-93; Take Screenshot at 99-101. There is no 'Inline Image' entry. The open question to resolve is blockers.md:99 ('Can the MCP client that calls the Tool actually read a file under the system temp folder...'). | GLOSSARY.md | The docs phase edits the Screenshot and Take Screenshot entries, adds Inline Image, and must reconcile the Screenshot entry's '_Avoid_: image' with the new term; blockers.md line 99 is resolved in place rather than appended. |
| Baseline and working tree state | Baseline refs exist up to `refs/baselines/horizon-14` (55ca1ff); there is no `refs/baselines/horizon-15`. `git status` shows uncommitted modifications to docs/roadmaps/emulator-mcp/blockers.md and discoveries.md, and docs/roadmaps/.tmp/ untracked. package.json dependencies are exactly `@modelcontextprotocol/sdk` 1.31.0 and `zod` 4.6.5. | package.json | The first phase must create the horizon-15 baseline ref before any edit and account for the pre-existing uncommitted blockers.md change when editing that file; the dependency list is the reference for the 'no new dependency' check. |
| guard g5: npm run check | No guard beyond the listed five was found in the files read (no additional hook or CI config surfaced in the scoped area). All unit tests in the touched area run without an emulator: server.test.ts uses the in-memory transport and take-screenshot.test.ts uses fake ports. | src/interface/mcp/server.test.ts | Every new test must follow the same no-emulator pattern (fake `takeScreenshot.execute` returning fixed PNG bytes through `createServer` + in-memory client) so `npm run check` stays green with no device running. |

## Repo guards this plan works under

| What it enforces | When it fires | Defined in | Phases and how they comply |
|---|---|---|---|
| Files under src/domain may not import from src/application, src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 2: no file under src/domain is edited. |
| Files under src/application may not import from src/infrastructure or src/interface, nor child_process or fs modules (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 2: take-screenshot.ts imports only from src/domain and src/application as before; no fs, child_process, infrastructure or interface import is added.; Phase 4: no file under src/application is edited in this phase; base64 and the MCP block shape stay in src/interface/mcp. Because lint does not forbid an MCP SDK import in src/application, the grep check in `changes` covers it. |
| Files under src/infrastructure may not import from src/interface (no-restricted-imports). | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 3: only src/interface files are edited; nothing under src/infrastructure imports the new class. |
| console.* is an error everywhere except console.error, because stdout carries the MCP protocol (no-console); type-aware typescript-eslint recommended rules also apply. | on lint (npm run lint, part of npm run check) | eslint.config.js | Phase 1: no console call is added to the repo; the throwaway script keeps stdout for the MCP protocol and uses stderr only.; Phase 2: no console call is added.; Phase 3: no console call is added; stdout stays reserved for the MCP protocol.; Phase 4: no console call is added. |
| npm run check (strict tsc --noEmit, eslint, vitest run) must pass with no emulator running. | run by hand / by VERIFY as the automated gate; no git hook or CI runs it | package.json (scripts.check) + docs/roadmaps/emulator-mcp/decisions.md | Phase 1: this phase adds only one Markdown file and edits no source; the throwaway script lives outside the repository, so `npm run check` is unaffected and needs no emulator.; Phase 2: both changed test files run with fake ports and no emulator; `npm run check` is run at the end of the phase.; Phase 3: all new tests use the in-memory MCP client and fake Tools, no emulator; `npm run check` is run at the end of the phase.; Phase 4: the new tests use a fake `takeScreenshot.execute` and the in-memory client, no emulator; `npm run check` is run at the end of the phase.; Phase 5: this phase changes only Markdown files; `npm run check` is re-run with the emulator not required and its result is noted in the smoke record. |

## Out of Scope

- A `max_width` / downscale option or any image resizing, re-encoding or JPEG conversion — deferred to horizon 16 by the user; it needs an image library and the project has only @modelcontextprotocol/sdk and zod.
- Any new input argument on screen_screenshot (inline on/off, format, quality, outputPath) — the horizon-13 decision keeps the input as `{ device }` only.
- Any other Tool from the agreed build order: ui_tap, ui_swipe, ui_dump, open_url, screen_wait_for_change, screen_info, device_demo_mode — later horizons; one Tool per horizon.
- Returning inline images or attachments from any other Tool, or a general shared 'artifact' module — no second consumer exists yet (next-horizon brief: do not extract before one does).
- MCP resources / resource links, `structuredContent` or an `outputSchema` for the Tool — not requested; an image content block is the agreed delivery.
- Making the Artifacts Directory configurable (`artifacts_dir`, spec section 26) — stays a literal in main.ts; open question carried forward.
- Changing where or how the file is saved: Screenshot file name rule, never-overwrite retries, folder-safety checks, mode 700 — all horizon-14 decisions, unchanged.
- Dropping the saved file or making the save optional — the user asked to keep the file, path and size.
- Cleanup of a partial .png after a mid-write failure, the long-Device-address file-name gap, and the Windows permission-bits question — recorded known gaps from horizon 14, not built here.
- A payload size limit, a new error code for an over-large image, or chunked/streamed delivery — no evidence yet that a limit is hit; a mechanism is built only after real-device evidence (horizon-3 decision).
- Detecting black or secure-window Screenshots — horizon 13 recorded this as undetectable; unchanged.
- iOS simulator screenshots (simctl) — Android only for this horizon.
- Changes to the Command Runner, Adb.execOut, AndroidScreenCapturer or FileScreenshotStore behaviour — the bytes are already captured correctly; if the plan turns out to need such an edit it is a stop-and-replan.
- The 'Boot port and Ownership' refactoring from docs/architecture-backlog.md — due when device lifecycle is next touched; this horizon does not touch it.
- Screen recording (screen_record_start/stop) and any video or multi-frame capture — separate Tools in the vision, not part of showing one Screenshot inline.
- Retention or automatic deletion of saved Screenshot files — not requested; earlier files are the agent's evidence (horizon-14 decision).
- Downscaling or a `max_width` option, re-encoding or JPEG output for the Inline Image — fails YAGNI gate 'needed now': the user deferred it to horizon 16 and it needs an image library the project does not have.
- An opt-out argument such as `inline: false` on screen_screenshot — fails 'needed now': the horizon-13 decision keeps the input `{ device }` only and no caller has asked for it.
- A payload size cap, a new error code for an over-large image, or chunked delivery — fails 'evidence first': no limit has been hit; the smoke phase measures the real message size and a mechanism is built only after real-device evidence.
- A general attachment channel (several images, other mime types, MCP resource links, structuredContent/outputSchema) instead of the single-PNG `ToolOutputWithPng` — fails 'second consumer exists': screen_screenshot is the only Tool that returns an image.
- A domain type or a new port for the 'captured Screenshot' — fails 'no ceremony abstraction': the bytes are already a plain `Uint8Array` across the existing ports and no domain rule attaches to them.
- An ESLint rule forbidding `@modelcontextprotocol/sdk` imports in src/application and src/domain — fails 'requested by the task': changing a repo guard was not asked for; a grep check inside the phases covers it for this horizon.
- Committing a reusable stdio smoke client into the repo — fails 'needed now': precedent keeps the smoke client ad hoc and outside the repo.
- Returning the image when the file save fails, or cleaning up a partial .png after a mid-write failure — fails 'requested by the task': the saved file stays part of a successful Take Screenshot, and the cleanup gap is a recorded horizon-14 known gap.

## Required Materials

| Name | Kind | Why needed | How to get it |
|---|---|---|---|
| Developer-operated Claude Code session | tool | Phases client-image-probe and horizon-15-emulator-smoke-record need a real agent client to show whether the model sees the full-size Inline Image; an executing agent cannot observe this itself. | The user registers the local stdio MCP server with `claude mcp add`, asks the model to call the tool, and pastes the model's answer and any client warning verbatim into the record. |
| Booted Android emulator with adb on the PATH | tool | Phase horizon-15-emulator-smoke-record runs the built server against a real Device; phase client-image-probe needs one real-size Screenshot PNG, which an emulator provides if no saved one is left. | The Medium_Phone AVD (API 36.1) used in the horizon-14 smoke; the user boots it, or it is booted with the existing device_boot Tool. |

## Success Criteria

- Done and correct means all of the following are observable. (1) A successful `screen_screenshot` call over MCP stdio returns exactly two content blocks: first a text block whose JSON is byte-for-byte the shape horizon 14 returns, `{"ok":true,"screenshot":{"path":...,"sizeBytes":...}}`, with no base64 or image data inside the JSON text; second an image block `{ type: 'image', mimeType: 'image/png', data: <base64> }`. (2) The image block's decoded bytes are identical to the saved file: decoded length == `sizeBytes` == size on disk, same sha256, PNG signature present, IHDR width/height equal to `wm size` (1080x2400 on the smoke emulator) — i.e. full size, no downscale, no re-encode. (3) The PNG is still saved by the Screenshot Store under `<temp>/emulator-mcp/screenshots/` with the horizon-14 Screenshot file name rule, never-overwrite behaviour and folder-safety checks unchanged. (4) Every failing `screen_screenshot` call (INVALID_ARGUMENT, DEVICE_NOT_FOUND, DEVICE_NOT_BOOTED, SCREENSHOT_FAILED, COMMAND_FAILED incl. file-write/unsafe-folder, COMMAND_TIMEOUT, ADB_NOT_FOUND) returns one text block with the failure Tool Result and `isError: true`, and no image block; if the file write fails no image is returned (the Tool does not report success without a saved file). (5) The other thirteen Tools return exactly one text block, byte-identical to before: every existing expected JSON in src/interface/mcp/server.test.ts stays unchanged, and `tools/list` still shows fourteen Tools with `screen_screenshot` taking `{ device }` only. (6) Every Tool run still passes through `runTool` in `createServer`; the image reaches the MCP result through a typed, explicit path (not a string field smuggled through `JSON.stringify`), and the ESLint import-boundary rule still passes with no MCP SDK type in domain or application. (7) The `screen_screenshot` Tool description states that the image is returned inline as well as saved, and GLOSSARY.md's Screenshot entry is updated to match. (8) New unit tests, run with no emulator, cover: the two-block success result and its ordering, base64 round-trip equality with the captured bytes, absence of image data in the text block, the one-block failure result, and the unchanged single-block result for a Tool that returns no image. (9) `npm run check` (strict tsc, eslint, vitest) is green with no emulator running and package.json dependencies are still only @modelcontextprotocol/sdk and zod. (10) A manual smoke run on the real emulator through an MCP stdio client is saved as docs/smoke/horizon-15-*.md with predictions written before the calls, recording for success: block count and types, mimeType, decoded length vs sizeBytes vs on-disk size, sha256 equality, IHDR vs wm size, the size in bytes of the whole MCP result message, and elapsed time against the 60 s client limit; plus at least one failure case showing no image block; plus one observation of whether a real agent client (Claude Code) actually displays the inline image, recorded as observed or as 'not observable' — never assumed. (11) Project memory is updated: the horizon-13 open question about a sandboxed client reading a temp path is resolved in place in blockers.md, and decisions.md records the new result shape as an amendment to the horizon-13 screen_screenshot decision.
- Test full-size image delivery to Claude Code: The probe record docs/smoke/horizon-15-client-image-probe.md, containing the prediction written before the call, the measured serialised message size, the observed outcome (shown to the model, rejected, truncated, downscaled or not observable, with evidence) and the resulting verdict CONTINUE, REPLAN_REQUIRED or ASK USER.
- Return the captured PNG bytes from Take Screenshot: `TakeScreenshot.execute` in src/application/take-screenshot.ts returns `{ screenshot: { path, sizeBytes }, png }` with `png` being the captured bytes, proven by its unit test, while the `screen_screenshot` Tool's JSON output is still exactly `{ screenshot: { path, sizeBytes } }`.
- Add an image block path to Tool results: `createServer` in src/interface/mcp/server.ts returns a text block followed by an `image/png` image block for a Tool whose `run` returns a `ToolOutputWithPng`, and exactly one text block in every other case, proven by the new tests in src/interface/mcp/server.test.ts.
- Change screen_screenshot to return the Screenshot inline: The `screen_screenshot` Tool definition in src/interface/mcp/screen-tools.ts returns, through `createServer`, the unchanged JSON Tool Result text block followed by the Screenshot as an `image/png` Inline Image block, proven by the new tests in server.test.ts with `npm run check` green.
- Document the inline Screenshot smoke run: The smoke record docs/smoke/horizon-15-screen-screenshot-inline-image-smoke.md, containing predictions written before the calls and the measured results for one success, one failure and one real-agent-client observation compared against the probe record.

## Alignment Preview

Three concerns were raised on the first preview. (1) Whether Claude Code shows a ~1.9 MB picture was only checked in the last phase — the user chose to act on this, and the opening probe phase was added (redirect round 1 of 2). (2) The use-case phase is thin and could be folded into the tool phase — not taken; the user kept it separate. (3) The picture path is checked at run time (`instanceof`), not by the compiler — not taken; carried as accepted debt. The second preview was accepted; no second independent critique was run for it because the only change was the one the user chose.

## Quality Gate

Full path, one review pass. Eleven dimensions scored; ten passed (scores 7–9). No blockers were raised, so no evidence screen or verification call was needed.

- **Fixed — resources-gathered (major, 4 against a bar of 6):** required materials were empty although two phases need a developer-operated Claude Code session and a booted emulator. Both are now listed with how to get them. Fixed directly, without a healer call, because the fix was two list entries.
- **Fixed — testable-rubrics (minor):** the probe phase's clean-tree check could not be met as written (planning files are already untracked) and hard-coded a commit hash; both reworded.
- **Fixed — valid-dependencies (minor):** phase 3 (image block path) now depends on phase 2, because their file-diff checks only hold in that order. A missing no-console guard note on phase 2 was added.
- **Accepted debt (minor):** the tool phase also edits GLOSSARY.md and decisions.md; the smoke-record phase is labelled `interface` though it writes only Markdown; the out-of-scope list repeats three items (downscale, opt-out argument, size cap); the first success criterion is one eleven-part block; the image path is run-time checked, not compiler-checked.

**Verdict:** passed after fixes. The fixed roadmap was not re-scored.

## Cost

Budget stated before Stage 1: 8–10 agent calls. Actual: 7 — task analysis, repository discovery, phase breakdown, preview critique, phase breakdown re-run (user redirect), per-phase checks, quality review. Not run: resource gathering (discovery ran), next-horizon brief (nothing was cut for size), blocker verification (no blockers), healer (fix applied directly).

## Full analysis

**Domain shape:** business — The horizon changes what the Take Screenshot Tool hands an agent (a Screenshot it can see, plus the saved file) inside the Device Automation context that vision.md and the horizon-1 and horizon-6 decisions fix as business-shaped with one bounded context, even though most of the edit is interface-layer mapping.

| Term | Meaning |
|---|---|
| Screenshot | A PNG image of what a Booted Device's screen shows at one moment, saved as a file in the Artifacts Directory and, from this horizon, also returned to the agent as an Inline Image. |
| Take Screenshot | The use case behind `screen_screenshot`: capture one Screenshot from a Booted Device, store it through the Screenshot Store, and hand back its path, size and bytes. |
| Inline Image | The MCP image content block (type image, mimeType image/png, base64 data) that carries the full-size Screenshot bytes in the same tool call result as the Tool Result, so the agent sees the screen without reading a file. |
| Tool Result | The JSON answer a Tool gives an agent — `{ ok: true, ... }` or `{ ok: false, error: { code, message, hint } }` — sent as the first text content block and never containing image data. |
| Tool | One operation this server offers to an agent; here only the existing `screen_screenshot` Tool changes and no new Tool is added. |
| Screenshot Store | The port that saves a Screenshot's bytes as a new file in the Artifacts Directory and reports its path and size; it never overwrites and refuses an unsafe folder. |
| Artifacts Directory | The single host folder (system temp folder plus `emulator-mcp`) under which the server writes every file it produces, Screenshots in its `screenshots` subfolder. |
| Booted Device | A Running Device that is ready to take app commands, the only kind of Device a Screenshot can be taken from. |

**Assumptions**
- The image is added as a second MCP content block beside the existing text block; the JSON Tool Result envelope `{ ok, screenshot: { path, sizeBytes } }` is unchanged and carries no image data. This amends, and does not re-open, the horizon-13 decision on the Tool's input and return shape.
- Block order is text first, image second, so a client that reads only content[0] as JSON (as the horizon-14 smoke client and existing tests do) keeps working.
- The image is always returned on success; no opt-out argument (e.g. `inline: false`) is added, because the input stays `{ device }` only per the horizon-13 decision and the user chose 'inline image only'.
- The inline bytes are the same validated PNG bytes the Android screen capturer already returned and the Screenshot Store saved — no re-read of the file from disk, no re-encode. Base64 comes from Node's built-in Buffer; no new dependency.
- Save-then-return ordering is kept: if the Screenshot Store fails, the Tool fails with COMMAND_FAILED and returns no image, even though the bytes were captured — the saved file stays part of the definition of a successful Take Screenshot.
- Base64 encoding and the MCP image block shape are interface-layer concerns (src/interface/mcp); the application layer may hand back the raw PNG bytes but never an MCP SDK type or base64 string. How the bytes travel from Take Screenshot to the result mapper (a typed attachment on the use-case/Tool-definition result, kept out of the JSON envelope) is a design choice for the decompose stage, constrained by: runTool still wraps every run, and the other thirteen Tools' definitions and outputs do not change.
- Editing the shared interface files src/interface/mcp/tool-definition.ts, tool-result-mapper.ts and server.ts is permitted in this horizon because the image cannot reach the client otherwise; earlier 'existing Tool code is not changed' decisions (horizons 9, 10, 12) were scoped to those horizons. The command path (Command Runner, Adb, AndroidScreenCapturer, FileScreenshotStore) is expected to need no change.
- No new ErrorCode is added and no size cap is enforced: a full-size emulator PNG was measured at 1,394,752 bytes (1080x2400) in the horizon-14 smoke, about 1.86 MB as base64, which is assumed to fit within stdio MCP messaging and typical client image limits.
- MCP SDK 1.31.0's CallToolResult already accepts `{ type: 'image', data, mimeType }` content blocks; no SDK upgrade and no outputSchema/structuredContent is introduced.
- This is still the 'one Tool per horizon' rule: horizon 15 touches exactly one Tool (screen_screenshot) and adds no fifteenth Tool.
- Domain shape stays business with one bounded context (Device Automation), as fixed by vision.md and the horizon-1 and horizon-6 decisions.
- A fresh baseline ref refs/baselines/horizon-15 is taken before the first edit, per the horizon-9 and horizon-11 baseline-diff decisions; the working tree currently has uncommitted edits to blockers.md and discoveries.md which belong to earlier work.
- The 'Boot port and Ownership' backlog item is carried forward untouched because this horizon does not touch device lifecycle; the pointer to docs/architecture-backlog.md stays in the next brief.

**Risks**
- Conflict with a recorded decision (named, not re-opened): horizon 13 says screen_screenshot 'takes { device } only and returns { screenshot: { path, sizeBytes } }'. The task adds an image to the result. Resolved by keeping that JSON shape exactly and adding the image as a separate content block, recorded as an amendment; a plan that puts base64 into the JSON envelope would violate the decision and the horizon-13 camelCase file-result precedent.
- Conflict with a recorded decision (named): horizon 6 says createServer wraps every run in runTool and 'no Tool may skip the envelope', and today toMcpContent does JSON.stringify of the whole result into one text block. A naive implementation either bypasses runTool or lets ~1.86 MB of base64 (or a serialised Uint8Array as a huge numeric-keyed object) leak into the JSON text. The image must be separated before stringifying, and a test must assert the text block contains no image data.
- Glossary conflict: GLOSSARY.md defines Screenshot as 'saved as a file the agent is given the path of' and Tool Result as the JSON answer. If the glossary and Tool description are not updated, later horizons will plan against a stale meaning; if 'Tool Result' is stretched to mean the image too, the envelope term becomes ambiguous.
- Layering leak: the PNG bytes currently stop at the Screenshot Store; getting them to the interface layer tempts adding base64 or an MCP content type to the application or domain layer, which breaks the lint import-boundary rule or its intent.
- Regression across all fourteen Tools: tool-result-mapper.ts, tool-definition.ts and server.ts are shared by every Tool. A change in the mapper or in defineTool's run signature can alter another Tool's output or the non-envelope input-validation case; server.test.ts expected JSON must stay byte-identical.
- Payload size and client limits are unverified: ~1.86 MB of base64 per call in one JSON-RPC line over stdio. A client may truncate, reject, or downscale it, and each inline full-size image costs the calling agent substantial context/tokens; busy or high-resolution screens (tablet/foldable AVDs) produce larger PNGs. Downscaling is deferred to horizon 16, so horizon 15 may ship a result some clients handle poorly — the smoke must measure the message size rather than assume it is fine.
- 'The agent can see it' is only partly provable: automated tests and an SDK-client smoke prove the block is well-formed, not that Claude Code or another agent client renders it to the model. If client display cannot be observed, the horizon-13 blocker must be closed as 'image delivered inline; client display recorded as observed/not observable', not silently marked solved.
- Memory: the PNG is now held as bytes, as a base64 string, and again in the serialised JSON-RPC message at the same time (several MB per call); concurrent calls multiply this. Acceptable at emulator sizes but unmeasured.
- Sensitive content: horizon 14 made the screenshots folder mode 700 because Screenshots can show sensitive screen content. Returning the image inline sends that content into the client's conversation/transcript, outside the protected folder. This is the feature's purpose, but it weakens the confinement that decision provided and should be stated in the Tool description, not left implicit.
- Partial-success ambiguity: the bytes exist before the save. If a later reader assumes 'return the image even when the write fails', that changes the Tool's failure contract and the SCREENSHOT_FAILED/COMMAND_FAILED mapping; the assumption here is fail with no image.
- Success-path smoke expectations from horizon 14 (result is one text block) become stale; a smoke client or test that asserts content.length === 1 for screen_screenshot will fail and must be updated deliberately, not loosened globally.
- isError handling: a failure result must not carry an image block and a success must not set isError; the mapper currently derives isError from result.ok, and adding attachments must not change that rule.
