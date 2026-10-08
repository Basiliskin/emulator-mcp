# Planning brief for the next horizon (horizon 31)

Written by horizon 30's planning run. A scope hint, not a phase list.

## Recommended scope

Clean refusals on a Physical Device for device_boot, device_shutdown, device_connect, app_install, app_clear_data, set_permission and Keys the iPhone lacks, each with a specific error and hint (see memory note physical-iphone-support order). Then screenshot via Appium.

## Unknowns

- Reuse DEVICE_NOT_MANAGED or add a new error code for unsupported-on-Physical-Device?
- Do refusals need the iPhone catalog passed to those use cases, so they refuse instead of saying DEVICE_NOT_FOUND?
- Where does the Appium URL environment variable first appear (screenshot horizon)?

## Artifacts to inspect

src/domain/shared/errors.ts; src/application/device-lookup.ts; src/interface/main.ts; docs/adr/0002; horizon 30 smoke document.
