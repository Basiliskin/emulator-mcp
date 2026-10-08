# Planning brief for the next horizon (horizon 33)

Written by horizon 32's planning run. A scope hint, not a phase list.

## Recommended scope

ui_dump on the Physical Device via Appium page source (iOS XML to the existing UI Tree shape), then tap/swipe with point-vs-pixel conversion.

## Unknowns

- Can the iOS page source map to the existing UI Tree and selector model, or does it need its own parser?
- Point vs pixel: screenshot is pixels (3x), taps are points.
- Is the iPhone Key set confirmed (blockers.md)?

## Artifacts to inspect

src/application/dump-ui.ts; src/infrastructure/android UI tree reader; horizon 32 smoke document.
