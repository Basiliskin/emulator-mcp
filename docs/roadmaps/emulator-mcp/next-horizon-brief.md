# Planning brief for the next horizon (horizon 35)

Written by horizon 34's planning run. A scope hint, not a phase list.

## Recommended scope

ui_type and ui_press_key on the Physical iPhone (any character, max length only; Keys home, volume_up, volume_down), confirming the Key set on the phone.

## Unknowns

- Does the Key set in blockers.md (home, volume_up, volume_down) match what Appium's `mobile: pressButton` accepts on this phone?
- Did `mobile: tap` / `mobile: dragFromToForDuration` work on the phone (horizon 34 smoke)?

## Artifacts to inspect

src/application/type-text.ts; src/application/press-key.ts; horizon 34 smoke document.
