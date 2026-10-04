# Horizon 21 — Screen Signal idle probe

Date: 2026-10-04
Host: emulator-5554, AVD Medium_Phone_API_36.1, API 36, 1080x2400, started by hand.
Fixture: `src/infrastructure/android/__fixtures__/screen-signal-idle-probe.json` and `.timing.txt`. The script ran from a scratch folder outside the repo.

## Method

Per screen (idle launcher, then idle Settings): 3 back-to-back control rounds, then 12 spaced rounds with a 6 s sleep between rounds, so 15 reads per signal per screen. Rounds ran 15:29–15:33, crossing the 15:30, 15:31, 15:32 and 15:33 minute boundaries. Each round takes one ui read and one pixel read.

```
adb -s emulator-5554 shell rm -f /sdcard/emulator-mcp-ui-dump.xml
adb -s emulator-5554 shell uiautomator dump /sdcard/emulator-mcp-ui-dump.xml
adb -s emulator-5554 exec-out cat /sdcard/emulator-mcp-ui-dump.xml
adb -s emulator-5554 exec-out screencap -p
```

Digests (Node `createHash('sha256')`):

- tree: sha256 of `JSON.stringify([{bounds,text,type,id}, ...])`, elements parsed with `saxes` exactly as `ui-tree-xml-parser.ts` does.
- raw XML: sha256 of the dump text.
- pixels: sha256 of the raw `screencap -p` bytes.
- both: sha256 of `treeSha + pngSha`.

Delayed-Change App: install, launch, read at about 3 s, read at about 8.7 s (delay is 5000 ms).

## Predictions (also in `plannedBeforeRun`, written before the first read)

1. Tree digest identical on every idle read.
2. Pixel digest flips across a minute boundary (status-bar clock).
3. Tree and pixels both differ across the Delayed-Change delay.
4. Tree read about 2.1 s, pixel read about 0.7 s.

## Results

- Tree: 1 unique digest per screen over 15 reads; 0 `com.android.systemui` nodes. Prediction 1 held.
- Pixels: 5 unique on launcher, 6 on Settings, and 2 unique even inside the 3 control reads. Prediction 2 held, and the flipping is not only the clock.
- Delayed-Change App: tree differed ("before change" -> "after change"); pixels did not (prediction 3 wrong for pixels).
- Latency: ui median 2.11 s, max 2.30 s; pixel median 0.27 s, max 1.51 s (prediction 4: ui right, pixels faster than predicted).

## Verdict

The Screen Signal is the tree digest, with no Volatile Part exclusion and no `UiElement` change. Defaults and the read-failure rule are in `decisions.md` (horizon 21).

## Limits

- The Delayed-Change App's text was blank in the screencap both before and after, so the equal pixel digests are about that app. Pixels are rejected on idle flipping alone.
- The APK installed for the final run carried a `setTextColor(BLACK)` that did not change the screencap; the source was reverted afterwards.
- Warm emulator only; a loaded emulator is unmeasured.
