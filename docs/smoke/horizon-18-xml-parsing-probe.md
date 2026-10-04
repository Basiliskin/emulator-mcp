# Horizon 18 — XML parsing and node-dropping probe

Date: 2026-10-04
Host: macOS arm64, Node v26.10.0, npm 11.19.1
Baseline ref: `refs/baselines/horizon-18` = `46002dde14478ef3542fed256e644ee4d0eeb3e3`
Input: the four success Captures `src/infrastructure/android/__fixtures__/uiautomator-cat.success-{tap-target,settings,escapes,heavy}.stdout.txt` (the raw XML the cat step returned). No other input.
Scratch folder (not committed, outside the repo): `~/.claude/jobs/e33a2df3/tmp/h18` — `parsers.mjs`, `drop.mjs`, `extra.mjs`. Nothing under `src/`, no `package.json` and no `package-lock.json` was touched.

## Captures

| Capture | Bytes | `grep -o '<node' \| wc -l` |
|---|---|---|
| success-tap-target | 7,865 | 21 |
| success-settings | 30,072 | 78 |
| success-escapes | 2,763 | 7 |
| success-heavy | 34,733 | 90 |

The Captures hold named escapes `&amp;` `&lt;` `&gt;` and one attribute delimited by single quotes (`text='say "hi" A&amp;B &lt;tag&gt;'` in success-escapes). None holds a numeric character reference (`&#10;` was seen only in the horizon 12 read-back), so that case is tested on a synthetic one-node string, marked as such below.

## Parsing candidates

Each candidate reads every `<node>` and returns `bounds`, `text`, `class`, `resource-id`. Same bounds conversion and same output shape for all three; only the XML reading differs.

- **hand-written** — a regex over `<node …>` tags, a regex over attributes accepting `"…"` or `'…'`, one entity decoder (named, decimal and hex references). Probe code: 19 lines.
- **fast-xml-parser 5.11.2** — `ignoreAttributes: false, attributeNamePrefix: '', processEntities: true`, then a recursive walk. Probe code: 8 lines.
- **saxes 6.0.0** — `opentag` event handler. Probe code: 8 lines.

Measured, median of 15 warm runs (module load excluded), milliseconds:

| Candidate | tap-target (21) | settings (78) | escapes (7) | heavy (90) | Install size | Packages added | Lines the repo would own |
|---|---|---|---|---|---|---|---|
| hand-written | 21, 0.082 | 78, 0.267 | 7, 0.029 | 90, 0.302 | 0 | 0 | about 20 for reading, plus the checks below |
| fast-xml-parser | 21, 0.306 | 78, 0.934 | 7, 0.090 | 90, 0.950 | 2,124 KB (`du -sk`) | 8 | about 8 plus config, and an exact-pinned fourth runtime dependency with 7 transitive packages |
| saxes | 21, 0.182 | 78, 0.377 | 7, 0.032 | 90, 0.355 | 264 KB | 2 (saxes, xmlchars) | about 8 plus an exact-pinned fourth runtime dependency |

(each cell: node count, median ms.) Node counts equal the `<node` counts above for every candidate on every Capture. The three candidates also return byte-identical element lists on all four Captures (checked by comparing the JSON), which means the Captures alone cannot tell the candidates apart; the synthetic and bad-input rows below do.

Input features, pass or fail:

| Feature | hand-written | fast-xml-parser | saxes |
|---|---|---|---|
| single-quoted XML declaration (all four Captures) | pass | pass | pass |
| attribute delimited by single quotes (success-escapes) | pass | pass | pass |
| named escapes `&amp; &lt; &gt;` (success-escapes, settings, heavy) | pass | pass | pass |
| `&#10;` and `&#x41;` numeric references (synthetic string `text='a "q" &amp; &lt;&gt; &#10;x &#x41; é 日本'`) | pass (`\n`, `A`) | **fail** — text comes back as the literal `&#10;x &#x41;` | pass |
| `[l,t][r,b]` bounds form | pass | pass | pass |

The offending case, shown: with fast-xml-parser's `processEntities: true` the synthetic attribute yields `a "q" & <> &#10;x &#x41; é 日本`; with `htmlEntities: true` it yields `\nx A` (and the nested form `processEntities: { enabled: true, htmlEntities: true }` returns the literal again). So the library can read it correctly only with one specific option that I had to find by trial.

What each does with output that is not a UI tree (the cat step exits 0 with `No such file or directory` text on stdout, per the Captures `uiautomator-cat.missing-file`; empty bytes; XML cut off mid-tag):

| Input | hand-written | fast-xml-parser | saxes |
|---|---|---|---|
| `/sdcard/x.xml: No such file or directory` | 0 nodes, no error | returns `{}`, no error | throws |
| empty string | 0 nodes, no error | returns `{}`, no error | throws |
| truncated XML | 0 nodes, no error | throws | throws |

Every candidate therefore still needs the adapter's own "is this a UI tree" check (a `<hierarchy` element and at least one node) to give `UI_DUMP_FAILED`; none replaces it.

Two facts about the real dumps that apply to every candidate:

- **Bounds can be inverted.** The Settings Capture has `[0,2391][1080,2337]` and `[189,2391][1038,2337]` (bottom smaller than top); the heavy Capture has nine such nodes (for example `[0,294][1080,41]`, `[221,294][350,145]`). A parser or a Bounds value object that rejects `bottom < top` would fail on real screens. Whatever is chosen must read these as they are.
- **Raw `>` inside attribute values never appears** in these Captures (it is written `&gt;`), which is what lets the hand-written tag regex `<node\s([^>]*?)\/?>` work. A real XML parser does not depend on that; the hand-written one does.

## Settled Trimmed Dump shape (shown as decided, not asked)

`{ screenSize: { width, height }, elements: [ { bounds: { left, top, right, bottom }, text, type, id } ] }`, a flat list, camelCase, real screen pixels. `screenSize` is the bounds of the first (root) node. All four Captures have root bounds `[0,0][1080,2400]` and `rotation="0"`, so `screenSize` is `{"width":1080,"height":2400}` in each.

Produced from the tap-target Capture (the two elements an agent would use; all other elements follow the same shape):

```json
{"screenSize":{"width":1080,"height":2400},"elements":[
 {"bounds":{"left":0,"top":210,"right":420,"bottom":336},"text":"Tap me","type":"android.widget.Button","id":""},
 {"bounds":{"left":0,"top":407,"right":1080,"bottom":617},"text":"Row 1","type":"android.widget.TextView","id":""}]}
```

(`[0,210][420,336]` and `[0,407][1080,617]` are the Capture's `bounds` for those two nodes.) Produced from the Settings Capture, the first four elements with a non-empty id:

```json
{"screenSize":{"width":1080,"height":2400},"elements":[
 {"bounds":{"left":0,"top":0,"right":1080,"bottom":2400},"text":"","type":"android.widget.FrameLayout","id":"android:id/content"},
 {"bounds":{"left":0,"top":0,"right":1080,"bottom":2337},"text":"","type":"android.widget.ScrollView","id":"com.android.settings:id/settings_homepage_container"},
 {"bounds":{"left":0,"top":0,"right":1080,"bottom":294},"text":"","type":"android.widget.LinearLayout","id":"com.android.settings:id/app_bar"},
 {"bounds":{"left":0,"top":0,"right":1080,"bottom":294},"text":"","type":"android.widget.LinearLayout","id":"com.android.settings:id/app_bar_container"}]}
```

## Node-dropping measurement

Compact JSON (`JSON.stringify` with no spacing, the form the Tool returns), `screenSize` included, bytes. "Dropped" removes every node whose `text` is empty and whose `id` is empty.

| Capture | XML bytes | All kept: nodes | All kept: JSON bytes | Dropped: nodes | Dropped: JSON bytes | Saved |
|---|---|---|---|---|---|---|
| tap-target | 7,865 | 21 | 2,542 | 17 | 2,093 | 18% |
| settings | 30,072 | 78 | 11,012 | 64 | 9,412 | 15% |
| escapes | 2,763 | 7 | 948 | 6 | 837 | 12% |
| heavy | 34,733 | 90 | 12,737 | **74** | 10,912 | 14% |

The "all kept" node counts equal the `<node` counts of the Captures. The heavy screen is Settings home scrolled once (90 nodes against 78 unscrolled; candidates counted in the Capture probe JSON: Play Store 15, Settings scrolled 92 first count, All apps 82). It is not very large: 12.7 KB of JSON all kept, so these four Captures do not show a size problem for either rule. A busier third-party screen is unmeasured.

What dropping loses:

- **tap-target:** no clickable element is lost. "Tap me" and `Row 1` survive (shown above); the four dropped nodes are empty layout containers.
- **Settings:** 11 clickable `android.widget.LinearLayout` row containers with empty text and id are dropped; 10 of the 11 contain a kept text-bearing element inside their bounds (the row title), so a row can still be tapped through its title's bounds; one has no text child inside it. The scroll container and the app bar keep their ids and survive.
- **heavy:** 13 such clickable containers are dropped; 12 contain a kept text child.
- Dropped nodes also include every empty decorative view and the root node, which `screenSize` already reports.

Dropping saves 12-18% of bytes, not a different order of magnitude, on these screens.

## Questions for the user

1. **Parsing method** — hand-written (no new dependency, fastest, about 20 lines but depends on the escaped-`>` convention and silently reads garbage as 0 nodes), saxes (a fourth runtime dependency with two packages, 264 KB, a real XML parser that decodes numeric references and throws on broken XML), or fast-xml-parser (eight packages, 2.1 MB, leaves `&#10;` undecoded unless an extra option is set).
2. **Node-dropping rule** — keep every node, or drop nodes with empty text and empty id.

## Decision

User answers, verbatim from the choices offered:

1. Parsing method: "saxes library (Recommended)". Exact pin when added: `saxes` 6.0.0 (brings `xmlchars` 2.2.0), in `dependencies` with no caret like the other three.
2. Node-dropping rule: "Keep every node (Recommended)".

Heavy Capture element count under the chosen rule: **90** (success-heavy; the parser test asserts this number). Under the chosen rule the other Captures give 21 (tap-target), 78 (settings) and 7 (escapes). Nothing was added to `package.json` in this phase; the install happens in the parser phase.
