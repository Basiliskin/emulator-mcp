# Planning brief for the next horizon (horizon 32)

Written by horizon 31's planning run. A scope hint, not a phase list.

## Recommended scope

Screenshot on the Physical Device via Appium (first Appium client, URL environment variable, lock-state), per the memory note physical-iphone-support order. Then ui_dump, tap/swipe, type, press_key.

## Unknowns

- Name and shape of the Appium URL environment variable and its failure error when unset or unreachable.
- Does the Appium screenshot return PNG base64 that the existing artifact store and inline-image path accept unchanged?
- Is the iPhone Key set confirmed (blockers.md)?

## Artifacts to inspect

src/application/take-screenshot.ts; src/interface/main.ts; docs/adr/0002; docs/physical-iphone-setup.md; horizon 31 smoke document.
