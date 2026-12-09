# emulator-mcp

**An MCP server that lets an AI agent use a phone: Android emulators and a real iPhone, the way a browser-automation tool drives a web page.**

An agent such as Claude Code connects over the [Model Context Protocol](https://modelcontextprotocol.io). It can then list and boot devices, install and launch apps, read the screen, tap, swipe and type, and sign in with credentials the agent never sees. Every failure comes back as a typed error code with a hint the agent can act on, never as raw shell output.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6) ![Node](https://img.shields.io/badge/Node-%E2%89%A524-339933) ![MCP](https://img.shields.io/badge/MCP-stdio-black) ![Tests](https://img.shields.io/badge/tests-1%2C698%20passing-brightgreen) ![License](https://img.shields.io/badge/license-MIT-blue)

![An AI agent driving an Android emulator through emulator-mcp](docs/assets/demo.gif)

<sub>Recorded from one real session: an MCP client calls the server's tools to boot an emulator, read the Settings screen, tap, go back, scroll and open a sub-page. The left side shows the tool calls and their results. The right side shows the screenshot the server returned after each call.</sub>

---

## Why I built it

I wanted an agent that could walk through a mobile app screen by screen and build a screenshot dataset of it, in the style of Mobbin. Agents can't do that out of the box: `adb` and Appium return raw text and XML, give inconsistent errors, and have quoting traps. Typing a password through a chat-driven tool would also leak it into the chat transcript.

emulator-mcp sits between the agent and the phone. It exposes **24 small, typed tools**, adds guard rails, and adds the workflow knowledge an agent needs to explore an app on its own without breaking anything.

## Highlights

- **One tool surface, two platforms.** The same tools work on Android emulators (through `adb`) and a USB-connected physical iPhone (through Appium / XCUITest). A platform router chooses the adapter for each device.
- **Agent-friendly screen reading.**
  - `ui_dump` returns a trimmed JSON tree of the UI, not raw UIAutomator XML.
  - `screen_screenshot` returns a downscaled inline image and saves the full-size PNG to disk.
  - `screen_info` returns a **Screen Signal**: a hash of the UI tree with the volatile parts (such as the clock) left out, so the agent can tell whether a screen is new.
- **Reliable interaction.**
  - `ui_tap_element` taps an element found by text or id.
  - `ui_tap` and `ui_swipe` take coordinates in the downscaled image the agent actually saw, and the server converts them to device pixels.
  - `screen_wait_for_change` waits until the screen settles after an action.
- **Secrets the agent never sees.** `ui_type_secret` types a username, password or **TOTP code**, computed on the server, from environment variables. The agent only names the secret (`password` for `com.example.app`) and never receives its value.
- **Safety by design for a real phone.**
  - Tools that could harm a personal iPhone refuse with `UNSUPPORTED_ON_PHYSICAL_DEVICE` and change nothing. These include erasing data, rebooting, sideloading and changing permissions.
  - The server's instructions tell the agent to hand control back to the person before any purchase, sign-in challenge, send, post or delete.
- **Owns only what it started.** Emulators the server booted are shut down when it exits. Devices it didn't start are touched only when the agent names them.
- **Remote devices.** `device_connect` attaches to an emulator running elsewhere, such as in a Docker container, over `adb connect`.

## Tools

| Area | Tool | What it does | Android | iPhone |
|---|---|---|:-:|:-:|
| Devices | `device_list` | List emulators and connected phones | ✅ | ✅ |
| | `device_status` | Running / booted state of one device | ✅ | ✅ |
| | `device_boot` | Boot an emulator and wait until it is ready | ✅ | — |
| | `device_shutdown` | Shut down an emulator | ✅ | — |
| | `device_connect` | Attach a remote emulator by host and port | ✅ | — |
| Apps | `app_info` | Installed? version code and name | ✅ | ✅ |
| | `app_install` | Install a local `.apk` | ✅ | — |
| | `app_install_from_store` | Install a free App Store app (the person confirms on the phone) | — | ✅ |
| | `app_launch` / `app_terminate` | Start or stop an app | ✅ | ✅ |
| | `app_uninstall` | Remove an app | ✅ | ✅ |
| | `app_clear_data` | Wipe an app's data, keep it installed | ✅ | — |
| | `set_permission` | Grant or revoke a runtime permission | ✅ | — |
| | `open_url` | Open a URL or deep link | ✅ | ✅ |
| Screen | `screen_screenshot` | Inline image (optional `max_width`) plus full-size PNG on disk | ✅ | ✅ |
| | `screen_info` | Foreground app and Screen Signal | ✅ | ✅ |
| | `screen_wait_for_change` | Wait until the screen changes or a timeout passes | ✅ | ✅ |
| | `ui_dump` | Trimmed UI tree: bounds, text, type, id | ✅ | ✅ |
| Input | `ui_tap` / `ui_swipe` | Gesture at image coordinates | ✅ | ✅ |
| | `ui_tap_element` | Tap an element by text or id | ✅ | ✅ |
| | `ui_type` | Type plain text into the focused field | ✅ | ✅ |
| | `ui_type_secret` | Type a stored username, password or TOTP code | ✅ | ✅ |
| | `ui_press_key` | back, home, enter, volume, … | ✅ | home and volume keys only |

A tool that fails always returns `{ code, message, hint? }`. There are 23 stable codes, such as `DEVICE_NOT_BOOTED`, `ELEMENT_NOT_UNIQUE`, `WRONG_FOREGROUND_APP` and `SECRET_NOT_SET`, so the agent can recover without guessing.

## Architecture

The code follows Domain-Driven Design, in four layers with dependencies pointing inward only:

```mermaid
flowchart LR
  Agent["AI agent<br/>(MCP client)"] -- stdio --> I
  subgraph I["interface/"]
    MCP["MCP tool definitions<br/>Zod schemas · server instructions"]
  end
  subgraph A["application/"]
    UC["Use cases<br/>TapElement · TypeSecret · WaitForScreenChange …"]
  end
  subgraph D["domain/"]
    DM["Value objects & ports<br/>Device · Selector · ScreenSignal · SecretKey …"]
  end
  subgraph INF["infrastructure/"]
    P["Platform routers"] --> AND["Android adapters<br/>adb · uiautomator"]
    P --> IOS["iOS adapters<br/>Appium / WebDriverAgent"]
  end
  I --> A --> D
  INF -. implements ports .-> D
  AND --> Emu["Android emulator"]
  IOS --> Phone["iPhone (USB)"]
```

- **`domain/`** holds validated value objects (`AppId`, `ScreenPoint`, `Selector`, `TypedText`, `TotpSeed`, …) and ports (`ScreenTapper`, `UiTreeReader`, `SecretStore`, …). It has no I/O.
- **`application/`** holds one use case per tool. Each one looks up the device, checks preconditions and calls the ports.
- **`infrastructure/`** holds one adapter per platform and port. The `Platform*` routers send each call to the Android or iOS adapter based on the device. All shell access goes through one `CommandRunner`.
- **`interface/`** holds the MCP tool definitions, the mapping from errors to tool results, and the composition root (`src/interface/main.ts`).

The key decisions are written down as ADRs: [Appium drives the physical iPhone](docs/adr/0002-appium-drives-the-physical-iphone.md) and [Booter and Stopper stay separate](docs/adr/0001-booter-and-stopper-stay-separate.md). The domain vocabulary is defined in [GLOSSARY.md](GLOSSARY.md).

## Engineering practice

- **1,698 unit tests in 127 files** (Vitest). Together with strict TypeScript and ESLint they form one gate: `npm run check`.
- **Real-device captures as fixtures.** Parsers are tested against hundreds of recorded `adb` outputs (exact command, stdout, stderr and exit code from a real emulator), not hand-written guesses.
- **Probe before building.** Risky behaviour was tested on a real device before the code was written: shell quoting in `input text`, idle-screen noise in the UI tree, iOS page-source shape, App Store install flow. The probes and smoke-test write-ups are in [`docs/smoke/`](docs/smoke).
- **A small test app.** [`tools/test-apk`](tools/test-apk) builds Android test apps with text fields, tap targets, delayed screen changes and URL handlers for end-to-end smoke tests.
- **Planned in small steps.** The project was delivered in 42 short planned increments, each with its own roadmap, decisions log and smoke test ([`docs/roadmaps/`](docs/roadmaps/emulator-mcp/MAP.md)).

## Getting started

### Requirements

- macOS, Node.js ≥ 24
- **Android:** the Android SDK with `adb` and `emulator` on `PATH`, and at least one AVD
- **iPhone (optional):** Xcode, [Appium](https://appium.io) with the `xcuitest` driver, and a phone with Developer Mode on. Follow [docs/physical-iphone-setup.md](docs/physical-iphone-setup.md).

### Build

```bash
npm install
npm run build        # compiles to dist/
npm run check        # typecheck + lint + tests
```

### Register with an MCP client

For example, in a project-level `.mcp.json` for Claude Code:

```json
{
  "mcpServers": {
    "emulator-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/emulator-mcp/dist/interface/main.js"],
      "env": {
        "APPIUM_URL": "http://127.0.0.1:4723",
        "APPIUM_XCODE_ORG_ID": "<your Team ID>",
        "APPIUM_WDA_BUNDLE_ID": "<your WebDriverAgent bundle id>",
        "APP_USER_COM_EXAMPLE_APP": "test-user@example.com",
        "APP_PASS_COM_EXAMPLE_APP": "<password>",
        "APP_TOTP_COM_EXAMPLE_APP": "<base32 TOTP seed>"
      }
    }
  }
}
```

The `APPIUM_*` variables are only needed for the iPhone. Secrets are named `APP_{USER|PASS|TOTP}_<APP ID>`, with the app id in upper case and dots turned into underscores. Keep this file out of version control.

### Try it

Ask your agent something like:

> Boot an Android emulator, open the Settings app, take a screenshot, and tap "Network & internet".

## Use case: building an app screen dataset

[`skills/app-dataset/SKILL.md`](skills/app-dataset/SKILL.md) is an agent skill built on these tools. It walks an app screen by screen and writes a Mobbin-style dataset, with one folder per screen and flows stored as ordered screen lists. It:

1. installs the app (from the Play Store on Android, or `app_install_from_store` on the iPhone)
2. uses the Screen Signal so the same screen isn't recorded twice
3. signs in with stored secrets
4. hands control back to the person for payments, verification codes and anything destructive

## Project status

| Area | Status |
|---|---|
| Android emulators: all 24 tools | ✅ done, smoke-tested on a real emulator |
| Physical iPhone via Appium | ✅ done for the tools marked above; tested on an iPhone 13 Pro (iOS 26) |
| Remote device over `adb connect` | ✅ tool done; the [Docker setup](docker/README.md) is written but **not yet run** |
| iOS Simulator | dropped in favour of the physical iPhone |
| Planned | `ui_wait_for`, `ui_assert`, log reading, screen recording, a demo mode for clean status bars |

## Repository layout

```
src/
  domain/          value objects and ports, no I/O
  application/     one use case per tool
  infrastructure/  adb, Appium, image, file and process adapters
  interface/       MCP server, tool definitions, entrypoint
skills/            agent skill for building app datasets
tools/test-apk/    Android test apps for smoke tests
docker/            containerised remote emulator (unverified)
docs/              ADRs, setup guides, smoke reports, roadmaps
notes/             early working notes, kept for history
GLOSSARY.md        the domain vocabulary
```

## Tech stack

TypeScript (strict, ESM) · Node.js 24 · `@modelcontextprotocol/sdk` · Zod · sharp (PNG downscaling) · saxes (streaming XML parsing) · Vitest · ESLint · adb / UIAutomator · Appium XCUITest

## License

[MIT](LICENSE) © 2026 Dimitry Katz
