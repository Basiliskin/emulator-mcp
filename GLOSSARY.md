# Device Automation

Lets an agent drive Android emulators (physical iPhones to follow): list, boot and shut down Devices and manage the apps on them.

## Language

**Device**:
An emulator or Physical Device an agent can act on, known by its Name and, while Running, its Address. A Device is either local, started by this server on this machine, a Remote Device, or a Physical Device.
_Avoid_: Target, instance

**Physical Device**:
A real phone connected to the machine running the server, carrying its user's real accounts and data. This server does not own it and never powers it on, reboots it, or erases or resets it. A Tool that cannot work on it answers with the error code `UNSUPPORTED_ON_PHYSICAL_DEVICE` and a hint, and changes nothing on the phone.
_Avoid_: Real device, hardware device, handset

**Name**:
The identity of a Device that stays the same across boot and shutdown. A Running Device's Name can be briefly unknown while it starts. A Remote Device's Name is read from the ro.boot.qemu.avd_name property when that is readable (unproven against a real container); otherwise its Address is shown. A Physical Device's Name is the name its user gave the phone.
_Avoid_: Id, AVD name (outside Android infrastructure)

**Address**:
The handle commands are sent to; a Device has one only while it is Running. For a Remote Device it is host:port, for example 192.168.1.10:5555. For a Physical Device it is the phone's UDID.
_Avoid_: Serial (outside Android infrastructure), id, handle

**Running**:
A Device the platform currently lists, so it has an Address. A Running Device is either Booted or offline. A Physical Device is Running while it is connected and listed. A Remote Device that adb no longer lists is not Running (unproven: what adb prints for a dropped connection has not been captured).
_Avoid_: Booted (for this meaning), online, started

**Booted**:
A Running Device that is ready to take app commands. A locked Physical Device is Running but not Booted; unlocking it is a Handover.
_Avoid_: Running (for this meaning), ready

**Device lookup**:
Finding the one Device an agent referred to by Name or Address, optionally requiring it to be Booted.
_Avoid_: Find device, device resolution

**Tool**:
One operation this server offers to an agent, such as listing Devices or reporting whether an app is installed.
_Avoid_: Command, endpoint, action

**Tool Result**:
The answer a Tool gives an agent: either the data asked for, or an error with a code, a message and an optional hint. It is the first text content block of the call result and never contains image data.
_Avoid_: Envelope (as the term), response

**Emulator Process**:
The operating-system process of an Android emulator that this server started.
_Avoid_: Child process, emulator instance

**Ownership**:
Whether this server started the emulator behind a Device. Owned emulators are stopped when the server exits; others are touched only when an agent names them. A Remote Device is not owned.
_Avoid_: Tracking, managed

**Adb**:
The single point of contact with the Android Debug Bridge: the one place that knows which emulators it lists and when a Device is not ready to take a command. It also knows the connected set, the Remote Devices this server has connected to.
_Avoid_: Adb Client, Device Bridge, adb helper, adb wrapper

**Clear App Data**:
Wiping everything an installed app has stored on a Device while leaving the app installed.
_Avoid_: reset app, wipe app

**Uninstall App**:
Removing an installed app, identified by its App Identifier, from a Booted Device.
_Avoid_: delete app, remove app

**App Package File**:
The validated absolute path, on the machine running the server, of an Android .apk an agent asks to install.
_Avoid_: apk path, package, binary

**Capture**:
A committed fixture holding the exact command line, stdout, stderr and exit code of a command run on the real emulator.
_Avoid_: recording, sample, snapshot

**Screen Signal**:
The sha256 of a Device's UI Tree elements (bounds, text, type, id) minus the Volatile Parts, compared between two reads to decide whether the screen changed.
_Avoid_: screen hash, fingerprint, snapshot

**Volatile Part**:
A UI element that changes on its own on an idle screen and is left out of the Screen Signal; today exactly the elements with id com.android.systemui:id/clock and android:id/time (the shade clock), matched by exact id.
_Avoid_: noise, ignored element

**Foreground App**:
The package and activity of the window that has focus on a Device, read from the focused window in dumpsys; both are null together.
_Avoid_: current app, top activity

**No Usable Foreground Window**:
A state (lock screen, notification shade, screen off, mid-transition) in which no app window has focus; screen_info still succeeds with a null package and activity.
_Avoid_: no-focus error

**Screen Info**:
The result of screen_info for one Device: the Foreground App's package and activity plus the Screen Signal, returned as the field screen_signal.
_Avoid_: fingerprint, screen state

**Wait For Screen Change**:
Reading a Baseline (Foreground App, then Screen Signal) when the call starts, then polling until the Foreground App or the Screen Signal differs or the timeout passes; a timeout is a normal result with changed false.
_Avoid_: ui wait, screen watch

**Focus Pre-filter**:
The cheap Foreground App read run each poll cycle before the full UI Tree dump; a different Foreground App (including null to pair and pair to null) returns changed at once, an unchanged one (including null on both reads) lets the dump run.
_Avoid_: focus check, window poll

**Key**:
A validated hardware or navigation key an agent may press on a Device, one of eight fixed names. A Physical Device has only some of them; the rest are refused, never imitated.
_Avoid_: key code, keyevent, button

**Press Key**:
Sending one Key to a Booted Device.
_Avoid_: send keyevent, key input

**Typed Text**:
Text an agent asks to type into the focused field of a Device, checked against a fixed character list and a maximum length before any command is built. On a Physical Device any character is allowed and only the maximum length applies.
_Avoid_: input text, string, payload

**Type Text**:
Sending one Typed Text to a Booted Device.
_Avoid_: send text, text input

**Screenshot**:
A PNG image of what a Booted Device's screen shows at one moment, saved as a file and also returned to the agent as an Inline Image.
_Avoid_: screen grab, snapshot

**Screenshot file name**:
The server-chosen single-segment name `<device address>-<YYYYMMDD>-<HHMMSS>.png` in UTC, with unsafe characters in the address replaced by `_`.
_Avoid_: output path, screenshot path

**Artifacts Directory**:
The single host folder, system temp folder plus `emulator-mcp`, under which the server writes every file it produces, each kind in its own fixed subfolder (Screenshots in `screenshots`).
_Avoid_: output folder, temp folder

**Screenshot Store**:
The port that saves a Screenshot's bytes as a new file in the Artifacts Directory and reports its path and size; it never overwrites and refuses an unsafe folder.
_Avoid_: screenshot saver, image writer

**Take Screenshot**:
Capturing one Screenshot from a Booted Device (an Android device or a Physical Device), saving the full-size file in the Artifacts Directory, then handing back its path, size, the Shown Size and Screen Size, and the Inline Image bytes.
_Avoid_: capture screen, grab screen

**Appium Session**:
One signed-in Appium connection to one Physical Device, kept in memory by the server.
_Avoid_: iPhone login, WDA session

**Inline Image**:
The MCP image content block (image/png, base64) that carries the full-size Screenshot, or a narrower copy when a Max Width is given, in the same tool call result as the Tool Result, so the agent sees the screen without reading a file.
_Avoid_: attachment, thumbnail

**Max Width**:
The most pixels wide an agent asks the Inline Image to be: a whole number of 1 or more, with the aspect ratio kept and the image never enlarged.
_Avoid_: resize width, scale

**Shown Size**:
The width and height in pixels of the Inline Image the agent actually receives, which is the Screen Size unless a Max Width made it narrower.
_Avoid_: requested size, output size

**Screen Size**:
The width and height in pixels of the full-size Screenshot, read from the image itself.
_Avoid_: resolution, display size

**Image Point**:
An x and y position in whole pixels measured in the Inline Image the agent saw, from 0 up to the Shown Size minus 1 on each axis.
_Avoid_: screen point, coordinate, position

**Screen Point**:
The position on the real device screen, in real screen pixels from 0 up to the Screen Size minus 1 on each axis, that an Image Point is mapped to before a command runs.
_Avoid_: image point, raw coordinate

**Tap**:
One touch at a single Screen Point on a Booted Device or a Physical Device (where the Screen Point is in points), pressed and released straight away.
_Avoid_: click, press

**Swipe**:
A touch that starts at one Screen Point and slides to another over a set duration on a Booted Device or a Physical Device, for example to scroll a list.
_Avoid_: scroll, drag, gesture

**Shrink**:
Producing a narrower PNG copy of a Screenshot for the Inline Image, leaving the saved file unchanged.
_Avoid_: thumbnail, resize, compress

**Runtime Permission**:
An Android permission an app declares in its manifest and that the device allows to be granted or revoked while the app is installed.
_Avoid_: access right, privilege, capability

**Permission Name**:
A validated, fully qualified Runtime Permission name an agent asks to change, such as android.permission.CAMERA.
_Avoid_: permission string, permission id, alias

**Grant / Revoke**:
The Permission Action: the two changes an agent can ask for on a Runtime Permission.
_Avoid_: allow, deny, enable, disable

**Set Permission**:
Asking a Booted Device to grant or revoke one Runtime Permission for one installed app.
_Avoid_: change permission, toggle permission

**UI Tree**:
The hierarchy of everything a Booted Device's screen shows at one moment, as the device reports it.
_Avoid_: view hierarchy, layout dump, DOM

**UI Element**:
One part of the UI Tree, described to the agent by its Bounds, text, type and id.
_Avoid_: node, view, widget

**Bounds**:
The rectangle a UI Element occupies on the real device screen, as left, top, right and bottom in the same real screen pixels as the Screen Size and the Screen Point.
_Avoid_: frame, rect, position

**Selector**:
The agent's description of the UI Element to tap: a text, an id, or both, each of which must equal the UI Element's value exactly.
_Avoid_: query, locator, filter

**Match**:
A UI Element for which every field given in the Selector equals its value; a tap happens only when there is exactly one Match.
_Avoid_: hit, result, candidate

**Trimmed Dump**:
The UI Tree as `ui_dump` returns it: the Screen Size plus a flat list of UI Elements, each keeping only its Bounds, text, type and id.
_Avoid_: XML dump, full dump, hierarchy

**URL Rule**:
The whitelist a URL must meet before `open_url` sends it: printable ASCII or newline, at least one non-whitespace character, a maximum length. Characters outside it are rejected, never escaped or encoded for the agent.
_Avoid_: URL validation, URL sanitizing

**Open URL**:
Asking a Booted Device to show one URL by sending it a VIEW intent; success means the Device accepted the request, not that a page finished loading.
_Avoid_: browse, navigate, load page

**App Info**:
What the `app_info` Tool reports about one app on a Booted Device: whether it is installed and, when it is, its Version Code and Version Name.
_Avoid_: app metadata, app details (as the Tool's name)

**App Inspector**:
The port that reads App Info from a Booted Device by App Identifier.
_Avoid_: app checker, package reader

**Version Name**:
The human-readable version text an app declares, such as `16`; absent from App Info when the app declares none.
_Avoid_: version string, version label

**Version Code**:
The whole number an app declares to order its releases; `0` when the app declares none.
_Avoid_: build number, version number

**Server instructions**:
The short text the MCP server returns in its initialize result, giving the client the cross-Tool workflow and rules that no single Tool description carries.
_Avoid_: system prompt, server prompt, help text

**Dataset skill**:
The Markdown file `skills/app-dataset/SKILL.md` that tells an agent how to walk an app and write the screenshot dataset; the server neither loads nor serves it.
_Avoid_: dataset Tool, crawler, capture session

**FLAG_SECURE screen**:
A screen the app marks so Android blocks screenshots of it; the Screenshot comes back black and the UI Tree has few or no elements. The Dataset skill records it as a gap, not a screen.
_Avoid_: blocked screen, protected screen

**Secret**:
A value, such as an app password or a one-time-code seed (kind `totp`), that the server reads from its own environment and types on the agent's behalf on an Android device or an iPhone; the model never sees it.
_Avoid_: credential, password (a Secret is the stored value, not the field it is typed into)

**Handover**:
The point where the agent stops and asks the user to act by hand, then waits until the user says they are done; used for logins and one-time codes the server holds no Secret for (SMS and email codes always), for payments, and, on an iPhone, for any purchase, subscription, send, post, call or delete.
_Avoid_: pause, manual step

**Remote Device**:
A Device reached over the network by host:port through device_connect rather than started by this server. Screen, UI and app Tools work on it; device_boot and device_shutdown are refused because its container owns the lifecycle, and this server does not own it.
_Avoid_: Network device, attached device

**Connect Device**:
The use case behind device_connect: it runs adb connect, then adb devices -l, and succeeds only when the serial is listed as a device, never on the connect output. The connected set lives in memory and is lost when the server restarts.
_Avoid_: Attach, pair
