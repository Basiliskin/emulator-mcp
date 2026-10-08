# Planning brief for the next horizon (horizon 36)

Written by horizon 35's planning run. A scope hint, not a phase list.

## Recommended scope

screen_info and screen_wait_for_change on the Physical iPhone (foreground app, Screen Signal over the iPhone ui tree), so the agent can tell when the screen changed after a tap or typing. Then, in the agreed order: launch/terminate/app_info, open_url, uninstall, skill.

## Unknowns

- How does Appium report the foreground app on the phone (`mobile: activeAppInfo`)?
- Does the iPhone ui tree have volatile parts (status bar clock, battery) that make the Screen Signal change on an idle screen?
- Did typing and button presses (horizon 35 smoke) hold up, and did a newline act as Return?

## Artifacts to inspect

src/application/get-screen-info.ts; src/application/wait-for-screen-change.ts; src/domain/screen/screen-signal.ts; horizon 35 smoke document.
