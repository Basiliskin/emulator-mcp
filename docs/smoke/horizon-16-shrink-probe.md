# Horizon 16 — Shrink probe

Date: 2026-10-04
AVD Name: Medium_Phone_API_36.1 (emulator-5554 is attached; the saved Screenshot below is reused, no new capture)
Host: macOS arm64, Node v26.10.0, npm 11.19.1
Baseline ref: `refs/baselines/horizon-16` = `4b3b94dfbf656300ca7de0c97593f2866a69531c` (created before this file existed)

## Measured Screenshot

- Path: `/tmp/emulator-mcp/screenshots/emulator-5554-20261004-063835.png`
- Bytes: 1,393,358
- sha256: `7fd0dc83b24b067634351fd4c3e8e9aeecb5a47264dc5133f25c42969340fe93`
- PNG header: width 1080, height 2400, bit depth 8, colour type 6 (RGBA), compression 0, filter 0, interlace 0

Candidates: (a) pure-JavaScript library `pngjs`, (b) native library `sharp`, (c) hand-written decode, resize and encode on `node:zlib`. Widths 360, 540, 720 give heights 800, 1200, 1600 by `round(2400 * width / 1080)`.

## Predictions (written before any Shrink was run)

Predictions section recorded at: 2026-10-04T07:22:51Z
sha256 of the predictions section (from the `## Predictions` heading line to the line before `## Stop rule`), taken before the first run: 4d67a8496a97a6510f61d42cb7cfcc8667c42ce28bb3974c32512f3aabe3068b (hash excludes these two lines; reproduce: `awk '/^## Predictions/{p=1} /^## Stop rule/{p=0} p' horizon-16-shrink-probe.md | grep -v -e '^Predictions section recorded at' -e '^sha256 of the predictions section' | shasum -a 256`)

Median of five runs, one Shrink of the full 1080x2400 PNG, warm process (module load excluded):

| Method | Width | Predicted ms | Predicted PNG bytes | Predicted base64 length | Text readable? |
|---|---|---|---|---|---|
| pngjs (box/bilinear written by me on its raw buffer) | 360 | 450 | 160,000 | 213,000 | no |
| pngjs | 540 | 450 | 330,000 | 440,000 | yes |
| pngjs | 720 | 450 | 560,000 | 747,000 | yes |
| sharp (default Lanczos3) | 360 | 40 | 140,000 | 187,000 | no |
| sharp | 540 | 45 | 290,000 | 387,000 | yes |
| sharp | 720 | 50 | 500,000 | 667,000 | yes |
| node:zlib hand-written (box average) | 360 | 350 | 150,000 | 200,000 | no |
| node:zlib hand-written | 540 | 350 | 310,000 | 413,000 | yes |
| node:zlib hand-written | 720 | 350 | 530,000 | 707,000 | yes |

Install-weight predictions: pngjs 1 package, under 1 MB, no native binaries, needs `@types/pngjs`; sharp 10 to 15 packages, over 20 MB on disk, native binaries yes, ships its own types; hand-written 0 packages, about 150 lines, 8-bit non-interlaced RGBA only.

Filter note: pngjs has no resampler, so the pngjs row uses a box average I write on its decoded buffer. sharp uses its default Lanczos3. The hand-written row uses a box average too. Filters differ between sharp and the other two, so bytes and readability partly measure the filter, not the library.

## Stop rule

- Abandon a candidate (mark it stopped in the table with the reading) if one Shrink takes longer than 5 seconds, or its output is not a valid PNG, or its output header does not match the requested width and height.
- The phase ends when the table is filled. No file under `src/`, `package.json` or `package-lock.json` is edited, and no method is chosen by me. The user chooses.

## Results

First measurement run started at 2026-10-04T07:23:22Z, 31 seconds after the predictions were recorded (07:22:51Z). Scratch folder (not committed): `/private/tmp/claude-501/-Users-dimitrykatz-workspace-Projects-emulator-mcp/47fcce21-9d26-42ae-a59a-ab03281089e4/scratchpad/h16`. Same input file for every row; every output header was read back and matched the requested width and height, 8-bit RGBA, not interlaced. No candidate hit the stop rule.

Filters: pngjs row and node:zlib row both use the same area-average (box) resize with fractional edge weights, applied to RGBA channels independently. Their decoded outputs are pixel-identical (max channel difference 0 at all three widths), so those two rows differ only in speed and PNG encoder. sharp uses `kernel: 'lanczos3'`.

| Method | Width x height | Five timings (ms) | Median ms | Cold first run ms | PNG bytes | Base64 length | Filter | Text readable |
|---|---|---|---|---|---|---|---|---|
| pngjs 7.0.0 | 360x800 | 111.8, 116.3, 112, 113.1, 114.2 | 113.1 | 137.0 | 256,345 | 341,796 | box | yes |
| pngjs | 540x1200 | 141.7, 142.8, 140.2, 140, 138.8 | 140.2 | 145.4 | 506,891 | 675,856 | box | yes |
| pngjs | 720x1600 | 198.9, 196.3, 186.4, 186.8, 183.6 | 186.8 | 226.4 | 791,968 | 1,055,960 | box | yes |
| sharp 0.35.5 | 360x800 | 41.1, 41.1, 40.3, 40.2, 40.8 | 40.8 | 43.6 | 279,032 | 372,044 | lanczos3 | yes |
| sharp | 540x1200 | 52.4, 54.4, 53.7, 52.8, 52.6 | 52.8 | 52.3 | 597,881 | 797,176 | lanczos3 | yes |
| sharp | 720x1600 | 75.5, 75.6, 75.7, 75.9, 75.8 | 75.7 | 75.9 | 898,320 | 1,197,760 | lanczos3 | yes |
| node:zlib hand-written | 360x800 | 135.4, 141.1, 171.4, 134.9, 141.5 | 141.1 | 148.9 | 254,399 | 339,200 | box | yes |
| node:zlib hand-written | 540x1200 | 208.9, 211.4, 209.2, 209.5, 210 | 209.5 | 244.5 | 532,525 | 710,036 | box | yes |
| node:zlib hand-written | 720x1600 | 297.5, 299.1, 297.9, 300.5, 297.5 | 297.9 | 301.1 | 859,738 | 1,146,320 | box | yes |

For scale: the full-size original is 1,393,358 bytes, base64 about 1,857,812 characters (horizon 15 smoke). Relative to that, base64 is about 18% (360), 36% (540), 57% to 64% (720) of full size.

Readability judgement (human, by me, looking at the output PNGs in the Claude Code image viewer): what I looked at was the status-bar clock "9:38", the "Sun, Oct 4" date, the four app labels (Play Store, Gmail, Photos, YouTube) and the search bar. I looked at sharp and pngjs at 360, sharp and node:zlib at 540 and 720. The pngjs and node:zlib files are pixel-identical at each width, so one judgement covers both.
- 360: clock, date and all four labels readable; the clock and status icons are small and soft but legible. The label text is about 12 px tall at this width.
- 540: all text clearly readable with both filters.
- 720: all text clearly readable with both filters; no visible difference between lanczos3 and box at normal viewing.
- Not observable here: whether a model reads these as reliably as a human, and whether Claude Code rescales images on its own (open since horizon 15). The 360 judgement is a human one on a home screen with large text; a denser screen (settings list, form) was not tested.

### Prediction versus measurement (misses in words)

- Time: pngjs predicted 450 ms, measured 113 to 187 ms (miss, 2.4x to 4x faster than predicted). sharp predicted 40, 45, 50 ms, measured 41, 53, 76 ms (360 hit; 540 and 720 slightly slower than predicted). node:zlib predicted 350 ms, measured 141, 210, 298 ms (miss at 360 and 540, near hit at 720).
- PNG bytes: every prediction missed, all by being too low. pngjs 360 predicted 160,000 vs 256,345 (1.6x); 540: 330,000 vs 506,891; 720: 560,000 vs 791,968. sharp 360 predicted 140,000 vs 279,032 (2.0x); 540: 290,000 vs 597,881; 720: 500,000 vs 898,320. node:zlib 360 predicted 150,000 vs 254,399; 540: 310,000 vs 532,525; 720: 530,000 vs 859,738. A wallpaper with gradients and noise compresses poorly once resampled; the saving is smaller than predicted, especially at 720.
- Base64 length: all missed for the same reason (derived from the byte predictions).
- Readability: I predicted "no" at 360 for all three methods; looking at the output, 360 is readable on this screen. Miss.
- sharp produced larger PNGs than the box-filter candidates at every width (279k vs 256k/254k, 598k vs 507k/533k, 898k vs 792k/860k): Lanczos3 keeps more high-frequency detail, which compresses worse. pngjs's encoder beat the hand-written deflate on bytes at 540 and 720 (507k vs 533k, 792k vs 860k) with identical pixels, because pngjs picks per-row filters and the hand-written encoder uses filter 0 only. So the byte differences between pngjs and node:zlib are an encoder difference, not a resampling one.
- Install weight predictions: pngjs 1 package predicted, 1 measured (match). sharp predicted 10 to 15 packages, measured fewer (see below): miss. Size on disk predicted over 20 MB, measured 19.6 MB (near).

## Install weight

Measured in the scratch folder with `npm i --save-exact <pkg>` in an empty project, then `ls node_modules`, `du -sk node_modules` and `npm ls --all`.

| Method | Exact version | Packages added | Size on disk | Native binaries | Type package for strict tsc |
|---|---|---|---|---|---|
| pngjs | 7.0.0 | 1 (`pngjs`) | 708 KB | no | yes: `@types/pngjs` 6.0.5 (devDependency, 20 KB itself, depends on `@types/node` which the project already has) |
| sharp | 0.35.5 | 6 top-level folders: `sharp`, `detect-libc`, `semver`, `@img/colour`, `@img/sharp-darwin-arm64`, `@img/sharp-libvips-darwin-arm64` | 19,584 KB (about 19.1 MB); `@img/sharp-libvips-darwin-arm64` alone is 17,836 KB | yes: `sharp-darwin-arm64-0.35.5.node` and `libvips-cpp.8.18.7.dylib`; a per-platform optional package, so another OS or CPU downloads a different binary | no (ships its own types) |
| node:zlib hand-written | none | 0 | 0 | no | no |

Hand-written upkeep: `handpng.mjs` 39 lines plus shared `resize.mjs` 33 lines, 72 lines total in the probe. A product version with the TypeScript strict rules and errors would be longer (estimate 120 to 160 lines, not measured). Handles only: 8-bit, colour type 6 (RGBA), non-interlaced, all five PNG filter types on read. Does not handle: other colour types (grey, RGB, palette), 16-bit, interlaced (Adam7), ancillary chunks (dropped), or gamma/colour profile. It throws on any other shape. Encoder writes filter 0 on every row, which is why its output is larger than pngjs's.

## Baseline diff

Baseline ref commit: `4b3b94dfbf656300ca7de0c97593f2866a69531c` (`git rev-parse refs/baselines/horizon-16`).

```
$ git diff refs/baselines/horizon-16 -- src package.json package-lock.json
(empty)
```

`git status --porcelain -- src package.json package-lock.json` is also empty. Untracked files from this phase in the repo: `docs/smoke/horizon-16-shrink-probe.md` only (plus the roadmap files and ledger that existed or were created before the phase). No probe script, node_modules or PNG is in the repo.

## For the user: choose the Shrink method

STOPPED here per the stop rule. All three methods work on this Screenshot and none is clearly unusable. Facts to weigh, not a recommendation made on your behalf:

- Speed: sharp 41 to 76 ms; pngjs 113 to 187 ms; hand-written 141 to 298 ms. All far inside the 60 s client limit.
- Bytes to the agent at 540: about 0.51 MB (pngjs, box), 0.60 MB (sharp), 0.53 MB (hand-written), versus 1.39 MB full size.
- Cost: sharp adds a 17.8 MB native libvips per platform and 5 more packages; pngjs adds one small package plus a types package; hand-written adds no dependency but the project owns the decoder/encoder and supports only the 8-bit RGBA non-interlaced shape.
- Quality: text readable at 360, 540 and 720 for all three on this home screen.

Waiting for the user's choice (method, resampling filter, and library version if a library). The `decisions.md` line is not written until the answer arrives.

## User's answer

Shown the table above, the user chose **sharp** (0.35.5, Lanczos3). The choice was the user's, made after the table; the line in `docs/roadmaps/emulator-mcp/decisions.md` was appended after that answer. Known consequence to carry into later phases: a native per-platform binary and a larger install; PNG bytes at 540 wide are about 0.60 MB.
