# Horizon 25 — Server instructions and dataset skill

## 🎯 What are we trying to achieve?

Give an agent connected to emulator-mcp the written instructions it needs to use the Tools well and to build a Mobbin-style app screenshot dataset: MCP server instructions returned on connect plus a dataset skill stored in the repo.

## 🧠 Why does this change need to happen?

The 21 Tools exist but an agent connecting sees only separate descriptions. Nothing tells it the order to use them, when to hand over to the user, or how to write a dataset. The agreed Mobbin-style goal needs both a short instruction text and a skill file.

## At a glance

- Phases: 3
- Complexity: Low
- Main risk: instructions drift from the real Tool set, so a test ties them to registered names
- Testing focus: read-back through a real MCP client, Tool-name consistency, real-emulator smoke

## Order of work

```
Phase 1 — Add server instructions returned on connect
        ↓  (the skill refers to the same loop and rules)
Phase 2 — Write the app dataset skill
        ↓  (the smoke follows the skill)
Phase 3 — Run a real-emulator smoke of the skill
```

### Phase 1 — Add server instructions returned on connect

Technical ID: add-server-instructions · MCP interface · interface · small

**Goal** — The MCP server returns short cross-Tool usage instructions in its initialize result. createServer returns instructions on initialize, pinned by a test that also checks the named Tools exist.

**Why** — An agent that connects sees only a list of Tool descriptions. A short instruction text tells it the order to use them and the rules that do not belong to any single Tool, such as handing over to the user at login. The MCP SDK has a built-in field for this text.

**Changes**
- Write SERVER_INSTRUCTIONS (≤1500 characters): the loop screen_info → screen_screenshot with max_width → ui_dump / ui_tap_element or ui_tap → screen_wait_for_change called before the action
- State the rules: tap coordinates are in the Inline Image and need its size and the Screen Size; hand over to the user at login, one-time code or payment; never ask for credentials through the MCP; a screen the device refuses to capture is recorded as a gap, not retried
- Pass { instructions: SERVER_INSTRUCTIONS } as the second McpServer constructor argument
- Test: client.getInstructions() equals the constant; length ≤1500; every snake_case Tool name in the text is registered in the stubbed definitions from tool-definitions.test.ts
- Use only existing Tool names; mention device_demo_mode nowhere

**Files / areas**
- src/interface/mcp/server-instructions.ts (new)
- src/interface/mcp/server.ts
- src/interface/mcp/server.test.ts
- src/interface/mcp/server-instructions.test.ts (new)

**How to verify**
- Instructions are accurate and short: Test reads the text back through a real Client
- Layer rules and gates hold: npm run check exits 0
- Tests need no emulator: Tests use in-memory transport

**Done when** — createServer returns instructions on initialize, pinned by a test that also checks the named Tools exist. Every check above passes its bar.

**Depends on** — nothing — can start immediately

**Guards**
- g1: the constant lives in src/interface and imports nothing from other layers; no console.log
- g2: npm run check passes

### Phase 2 — Write the app dataset skill

Technical ID: write-dataset-skill · Agent guidance · cross-cutting · small

**Goal** — A Markdown skill in the repo tells an agent how to walk an app and write the screenshot dataset. skills/app-dataset/SKILL.md exists with the layout, loop and handover rules, and GLOSSARY.md defines the three new terms.

**Why** — The dataset format and exploration rules are decisions about how an agent should work, not server behaviour, so they live in a skill file the user installs, not in the server. It is the first skill file in this repo.

**Changes**
- Write SKILL.md with frontmatter (name, description) and sections: prerequisites (booted emulator, user signed in to Google once by hand), install an app via open_url to its market:// page and the Play Store screen, exploration loop using the Tools by name, when to hand over to the user (login, one-time code, payment)
- Define the dataset layout: one folder per app with app.json (package, display name, version from app_info) and one numbered folder per screen holding the full-size screenshot, elements.json from ui_dump, and screen.json (screen_signal, package, activity, tags, how it was reached)
- Define flows as ordered lists of screen ids with the action between them; say FLAG_SECURE or blocked screens are recorded as gaps with the reason
- State what the server does not do (no crawler, no manifest, no model, no cropping, no scroll stitching, no dark-mode variants) so the agent writes all files itself
- Mention device_demo_mode only as a future optional step; use Screen Signal, Screen Size and Inline Image exactly
- Add glossary entries Server instructions, Dataset skill, FLAG_SECURE screen; add one pointer line in docs/agent-skills.md's tester role

**Files / areas**
- skills/app-dataset/SKILL.md (new)
- GLOSSARY.md
- docs/agent-skills.md

**How to verify**
- Skill matches the real Tools: Every snake_case Tool name in SKILL.md is among the 21 registered Tools
- Dataset format is concrete: Folder tree shown with file names
- Decided-against items stay out: Out-of-server list present

**Done when** — skills/app-dataset/SKILL.md exists with the layout, loop and handover rules, and GLOSSARY.md defines the three new terms. Every check above passes its bar.

**Depends on** — add-server-instructions

**Guards**
- g2: npm run check still passes; .md files are not linted

### Phase 3 — Run a real-emulator smoke of the skill

Technical ID: smoke-agent-follows-skill · Agent guidance · cross-cutting · small

**Goal** — Prove on a real emulator that the instructions arrive and that following the skill yields a valid dataset entry. A smoke record shows the instructions read back, a two-screen dataset entry produced from the skill, and any corrections applied.

**Why** — Docs can be wrong in ways tests cannot see. A short real run shows whether the instruction text appears on connect and whether the skill's loop and folder layout can actually be followed with the existing Tools.

**Changes**
- Build with npm run build, spawn the server over stdio, record the initialize instructions text
- Following SKILL.md, capture two screens of a stock app (for example Settings): screen_info, screen_screenshot with max_width, ui_dump, one ui_tap_element, screen_wait_for_change, screen_info again; write the dataset folders by hand as the skill says
- Write predictions first, then results, then verdicts, in the format of docs/smoke/horizon-24-app-info-smoke.md; list every place the skill or instructions were wrong or unclear
- Fix any wrong statement found in SKILL.md or the instructions text in this phase and say what changed

**Files / areas**
- docs/smoke/horizon-25-server-instructions-dataset-skill-smoke.md (new)

**How to verify**
- Run is on a real emulator: Date, AVD and build recorded
- Predictions precede results: Predictions table present
- Findings fed back: Mismatch list present

**Done when** — A smoke record shows the instructions read back, a two-screen dataset entry produced from the skill, and any corrections applied. Every check above passes its bar.

**Depends on** — write-dataset-skill

**Guards**
- g2: npm run check passes after any correction

## Discovery Findings

| Area | Finding | File | Implication |
|---|---|---|---|
| server construction | createServer builds McpServer with only {name, version}; SDK 1.31.0 ServerOptions supports `instructions?: string`. | src/interface/mcp/server.ts | One-line option change; keep the text in an exported constant module. |
| tool registry | 21 Tools registered in main.ts; no device_demo_mode. tool-definitions.test.ts builds all definitions with stubbed use cases (realDefinitions) and pins the 21 names. | src/interface/mcp/tool-definitions.test.ts | Instructions test reuses that composition to check every Tool name mentioned is registered; must not import main.ts. |
| test pattern | server.test.ts connect() helper uses InMemoryTransport and an SDK Client; client.getInstructions() reads the initialize result. | src/interface/mcp/server.test.ts | Add a read-back test; confirm getInstructions exists in the 1.31.0 client typings first. |
| description style | Tool descriptions already carry per-Tool parameters, error codes and hints (shownSize/screenSize for ui_tap, screen_wait_for_change must be called before the action, timeout is changed:false). | src/interface/mcp/screen-tools.ts | Instructions give only the cross-Tool workflow and rules; no repeated parameters or error codes. |
| docs overlap | docs/agent-skills.md is a 6-line personal role list; no skill files exist in the repo. | docs/agent-skills.md | The new skill is the first; put it at skills/app-dataset/SKILL.md, outside docs/, with an optional one-line pointer from the tester role. |
| lint/test includes | tsconfig includes only src; vitest only src/**/*.test.ts; eslint does not lint .md. | eslint.config.js | A top-level skills/ folder needs no config change; a test that reads it must live under src/ (fs is allowed in the interface layer). |
| glossary | GLOSSARY.md fixes terms: Screen Signal, Screen Size, Inline Image, Max Width, Capture (a committed fixture, not a smoke record). FLAG_SECURE is not defined anywhere. | GLOSSARY.md | Use those exact terms; add entries for Server instructions, Dataset skill and FLAG_SECURE screen. |
| smoke conventions | docs/smoke has horizon-NN-<topic>-smoke.md files: header, Method, Predictions written before the run, Results, Verdicts. | docs/smoke/horizon-24-app-info-smoke.md | Record this horizon's smoke the same way. |

## Repo guards

| Guard | Enforces | Source |
|---|---|---|
| g1 | src/domain may not import application, infrastructure or interface, nor child_process/fs; application and interface layers have similar import-direction limits; console.log is forbidden (only console.error) | eslint.config.js |
| g2 | typecheck, lint and vitest must all pass | package.json scripts.check |
| g3 | binding decisions: one Tool per horizon, no model or crawler in the server, Tools defined as data via ToolDefinition, 240-char memory lines | docs/roadmaps/emulator-mcp/decisions.md |

## Out of Scope

- device_demo_mode Tool — next Tool in the agreed order, its own horizon
- crawler / capture-session / manifest Tool, any model in the server — decided against
- iOS instructions beyond one line — iOS UI Tools unsupported
- Boot port and Ownership refactoring — due before the first iOS Booter adapter

## Quality Gate

Lite path. Stages 3 (decomposition) and 4 (rubrics) were written by the orchestrator from the discovery findings, and the critic/healer gate was **not run** — a deliberate cost shortcut for a docs-only horizon. Run `review` on this roadmap if you want the independent check.

## Cost

1 Agent call (Discovery) against a lite budget of 5–7.
