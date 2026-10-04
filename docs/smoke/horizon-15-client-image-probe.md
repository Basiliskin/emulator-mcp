# Horizon 15 — client image probe

Claude Code version: 2.1.289.
Baseline ref `refs/baselines/horizon-15` = `a76e80d9422eb1228198c88d4bcfab2dfb29cbef` (HEAD before any horizon-15 edit).

## Payload (measured before the call)

- File: `/private/tmp/claude-501/probe/shot.png`, taken with `adb exec-out screencap -p` on Medium_Phone_API_36.1; not resized or re-encoded.
- Size: 1,395,792 bytes; sha256 `9e9d47f229f5713c1c9bf23d95190aa5616140effc7a7fc65237494074897784`.
- IHDR (read from the file): 1080x2400, equal to `wm size`.
- Base64 length: 4 * ceil(1395792 / 3) = 1,861,056.

## Prediction (written before the call)

- Outcome: `shown to the model` at full size — not rejected, not truncated, not downscaled.
- Base64 length: about 1.86 million characters.
- Serialised result message: about 1.86 MB.

## Stop rule (written before the call)

- `rejected`, `truncated` or `downscaled` -> verdict REPLAN_REQUIRED; downscaling (horizon 16) is brought forward; phases 2-5 are not started.
- `not observable` -> verdict ASK USER; recorded with the reason, never treated as success.
- `shown to the model` -> verdict CONTINUE.

## Attempt 1 — invalid probe (recorded, not counted)

The PNG used (`shot.png`) turned out, on inspection, to contain no status bar, clock or text — only wallpaper and the gesture pill. The model's reply (reported to the developer as "home screen, clock reads …", cut off, no clock value received) cannot be checked against that file, so it cannot distinguish a full-size image from a shrunk or hallucinated one. No outcome and no verdict are drawn from attempt 1. The prediction and stop rule above stand and are not edited.

## Attempt 2 — payload (measured before the call)

- File: `/private/tmp/claude-501/probe/shot3.png`, home screen, `adb exec-out screencap -p`; not resized or re-encoded.
- Size: 1,393,257 bytes; sha256 `7dd014f3b7a43c16184c51987f00e541ff55e55e91490724091b8a6a596dc4e3`; IHDR 1080x2400 (read from the file).
- Base64 length: 4 * ceil(1393257 / 3) = 1,857,676.
- Small details visible in the PNG, for checking the model's answer: status-bar clock `9:03`, date `Sun, Oct 4`, app labels `Play Store`, `Gmail`, `Photos`, `YouTube`. The clock in the PNG is frozen at 9:03; the live emulator clock will move on.

## Attempt 2 — prediction (written before the call; attempt 1's outcome was inconclusive, not known)

- Outcome: `shown to the model` at full size; the model reads `9:03`, `Sun, Oct 4` and the four app labels correctly.
- Base64 length: about 1.86 million characters.
- Serialised result message: about 1.86 MB.
- Stop rule: unchanged from above.

## Observation

Outcome: `shown to the model`.

Model's answer, pasted by the developer (Claude Code 2.1.289, fresh session, server `image-probe` serving `shot3.png`):

> I read all of this from the inline image that probe_image returned.
> - Status bar clock: 9:03
> - Date text: Sun, Oct 4
> - App labels: Play Store, Gmail, Photos, YouTube
> The second row of icons (Phone, Messages, Chrome, Settings) has no text labels, so those aren't among the four.

Check against the PNG (opened and read by the orchestrator): clock `9:03`, date `Sun, Oct 4` and all four labels match; the second icon row indeed has no labels.

Measured vs predicted:

| Item | Predicted | Observed | Mark |
|---|---|---|---|
| Outcome | shown to the model at full size, details read correctly | shown; all six details correct | matched |
| Base64 length | about 1.86 million | 1,857,676 (computed from size; 4 * ceil(1393257 / 3)) | matched |
| Serialised result | about 1.86 MB | 1,857,975 bytes (probe script stderr, `Buffer.byteLength(JSON.stringify(result))`) | matched |

Client warning or error text: none was included in what the developer pasted; the developer did not state separately that none appeared, so this is recorded as "none reported", not "confirmed none".

What this cannot prove: the clock and labels are about 30-40 px tall in the 1080x2400 original, so reading them rules out heavy downscaling, but not a modest resize, and it says nothing about the other screen pixels. The client's real input limit and the model's token cost for a full-size image are not measured here. The model's answer is also a self-report; the orchestrator could not see the client's side.

Cleanup: `claude mcp remove image-probe` reports no such server (already removed); `claude mcp list` shows only atlassian and chrome-bridge. The throwaway script and PNGs stayed under `/private/tmp/claude-501/probe/`, outside the repository. `git diff refs/baselines/horizon-15 -- src package.json` is empty.

CONTINUE
