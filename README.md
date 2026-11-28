<div align="center">
  <img src="https://res.cloudinary.com/dccklqtaw/image/upload/v1793966066/char.png" alt="nogyaan logo" width="88" height="88" />

  # nogyaan

  **AI wants to give you gyaan. Real directors just want the shot.**

  An MCP server and local Director's Workbench for planning multi-shot video ads. Steer stories with 1 keystroke (`1`, `2`, `3`), store selected story beats, lock your Cast & Set (`CHAR_01`), and compile single-take camera prompts for **Kling 3.0, Veo 3.1, Runway Gen-4.5, and Seedance**.

  [![MIT License](https://img.shields.io/badge/License-MIT-10B981.svg?style=flat-square)](LICENSE)
  [![MCP Compatible](https://img.shields.io/badge/MCP-Claude%20%7C%20Cursor-F3F4F6.svg?style=flat-square)](https://modelcontextprotocol.io)
</div>

### 📺 Watch the 60-Second Workflow
[![nogyaan workflow](/assets/thumbnail.png)](https://youtu.be/bKOo3xw61Eg?si=90SjbKRy9rrvyRmH)
---

## Install NoGyaan

### Codex Desktop or CLI

Paste this into a **local Codex chat**:

> Install `nogyaan@2.1.2` from npm as a local MCP server named `nogyaan`. Use `nogyaan serve` as the server entry point. Verify that it appears in `codex mcp list` and tell me if I need to restart.

### Claude Code

Paste this into **Claude Code**:

> Install `nogyaan@2.1.2` from npm as a user-scoped local MCP server named `nogyaan`. Use `nogyaan serve` as the server entry point. Verify that it appears in `claude mcp list` and tell me if I need to restart.

Both methods need Node.js with npm. Approve the setup command if prompted. Open a fresh session, check `/mcp`, and ask **"Use NoGyaan to storyboard a 15-second product ad."**

<details>
<summary>Terminal commands</summary>

**Windows PowerShell**

```powershell
# Codex
codex mcp add nogyaan -- cmd.exe /d /c npx.cmd -y nogyaan@2.1.2 serve

# Claude Code
claude mcp add --transport stdio --scope user nogyaan -- cmd.exe /d /c npx.cmd -y nogyaan@2.1.2 serve
```

**macOS and Linux**

```bash
# Codex
codex mcp add nogyaan -- npx -y nogyaan@2.1.2 serve

# Claude Code
claude mcp add --transport stdio --scope user nogyaan -- npx -y nogyaan@2.1.2 serve
```

</details>

### Claude Desktop chat

Download the `.mcpb` for v2.1.2 from [GitHub Releases](https://github.com/Gauhar-1/nogyaan/releases).
In Claude Desktop, open **Settings > Extensions** (or **Settings > Desktop app > Manage**),
then choose **Advanced settings > Install Extension** and select the bundle.
Open a new chat and say **"Start a NoGyaan brief."**

### Cursor

Run `npx -y nogyaan@2.1.2 init` to configure Cursor. This installer also configures Claude Desktop if present.

---

## See the Difference in 5 Seconds

Ask normal Claude for a multi-scene ad, and it dumps chatty, multi-cut paragraphs that break video diffusion models and morph your actor's face in every shot:

❌ **Normal One-Shot Claude Prompt (Breaks in Kling / Runway / Veo):**
> *"Scene 3: A 28-year-old tired shopper in a grey hoodie sits at a desk at midnight, then the camera cuts to a close-up of the laptop screen showing filters, then pans out as sunrise light fills the room while a warm narrator says 'Find your outfit today.'"*
> *(Why this fails: Mixes 2 camera cuts in 1 generation, forgets Scene 1 wardrobe details, and makes the actor's lips move to a narrator's voiceover).*

✅ **`nogyaan` Compiled Single-Take Prompt (Locked Continuity + Pure Camera Physics):**
```text
[Refs: @CHAR_01 (The Shopper), @BG_01 (The Apartment), @PROD_01 (CartContext UI)]
35mm Anamorphic f/2.0, low-angle medium close-up, slow continuous dolly push-in.
@CHAR_01 leans back in the desk chair inside @BG_01, one hand covering a quiet laugh as cool cyan light from @PROD_01 reflects across their eyes. Single continuous take, shallow depth of field, zero internal cuts.
On-Camera Lip-Sync: NONE | Post-Prod VO (Premiere): "Built from your feedback." | Cut Note: Match-cut on chair lean.
```
---

### 🖥️ Review the Storyboard in Studio.
<p align="center">
  <img src="https://res.cloudinary.com/dccklqtaw/image/upload/v1793965926/Screenshot_2026-11-06_170928.png" width="100%" alt="nogyaan studio" />
</p>
---

### 📥 The Final Deliverable: NoGyaan Director's Treatment

`nogyaan` doesn't just give you chat text. It generates a shareable, client-ready PDF mapping your entire cinematic vision, complete with Ingress/Egress spatial logic and SOTA video payloads. 

[![Click to view the NoGyaan PDF](https://res.cloudinary.com/dccklqtaw/image/upload/v1793969980/Screenshot_2026-11-06_182734.png)](./docs/nogyaan-sample-treatment.pdf)



---

### 💻 CLI Command Reference

| Command | Usage / Example | Description |
|---|---|---|
| `init` | `npx nogyaan init` | Automatically injects `nogyaan` into Claude Desktop (Standard & MSIX), and Cursor Global. Add `--project` to configure Claude Code for the current project. |
| `init --project` | `npx nogyaan init --project` | Injects into project-local `.cursor/mcp.json` and `.mcp.json`, and installs `.cursor/rules/nogyaan.mdc`. |
| `init --local` | `node dist/cli.js init --local`<br>`npx nogyaan init --local` | Injects the local repository build into client configs for testing before npm publication. |
| `doctor` | `node dist/cli.js doctor`<br>`npx nogyaan doctor` | Verifies Node.js runtime, build files, port 4321 availability, and audits JSON health across all client configs. |
| `studio` | `npx nogyaan studio` | Opens the default Studio URL. If the server selected another port, use the session link NoGyaan returned. |
| `presets` | `npx nogyaan presets` | Lists all active narrative cartridges (`presets/*.json`) and their dialogue language rules. |
| `uninstall` | `npx nogyaan uninstall` | Safely removes `nogyaan` (and legacy entries) from all detected client configs without touching other servers. |

---

### Build the Claude Desktop release bundle

Use a fresh checkout for packaging. Install the dependencies with `npm ci`,
build with `npm run build`, then remove development dependencies with
`npm prune --omit=dev`. With the MCPB CLI available, run
`mcpb pack . nogyaan-release.mcpb`. The bundle ignore file excludes local
sessions, client settings, and older bundles.

Before publishing, install the resulting file in Claude Desktop and verify that
it opens both a newly created project and an existing session. In Codex, register
the stdio server separately and repeat the workflow. With both clients running,
use the session link each client returns.


## How `nogyaan` Works (4 Keystrokes, Zero Prompt Engineering)

1. **Pick a Story Cartridge (`/` in Claude's input box):**
   * `/preset-indian-d2c-story` — Indian emotional/humorous storytelling + Hinglish dialogue.
   * `/preset-dev-product-launch` — High-tempo SaaS launch videos (100% English).
   * `/preset-tiktok-ugc-hook` — 3-second scroll-stoppers and retention arcs.
2. **Branch & Prune (`1`, `2`, `3`, `N`):**
   Claude proposes 3 options for each story beat. When you type `2`, `nogyaan` **physically deletes Options 1 and 3 from the state** so later shot calls can use focused project context. Claude or Codex may still retain the previous messages. End-to-end token and render savings depend on the workflow and have not been benchmarked.
3. **Lock Your Cast & Set (`CHAR_01`, `BG_01`, `PROD_01`):**
   Before compiling camera shots, lock your character turnaround and lighting. Use these descriptions to generate a single Base Image in Midjourney or Flux to feed into your video model.
4. **Deferred DP Suite & The Temporal Handshake:**
   Claude acts as your Director of Photography, pitching 3 visual concepts. Once you pick one, it compiles a dense AI video payload. It enforces an **INGRESS / EGRESS temporal handshake**—meaning the exact physical end-state of Shot 1 is written into the start-state of Shot 2, allowing for flawless match-cut stitching.
5. **The Live Director's Treatment:**
   Watch your script assemble in real-time on a premium, monochrome typography-driven web viewer. Copy your video prompts to Kling or Runway, or export the **NoGyaan PDF** to share with clients.
---

## `nogyaan` vs. Normal Claude Chat

| Feature | Normal Claude (Web Chat) | 🎬 `nogyaan` (MCP + Workbench) |
| :--- | :--- | :--- |
| **Rejected Ideas** | Stay in chat history forever; cause hallucinations by Scene 3. | **Physically deleted** from state file after every choice. |
| **Scene Continuity** | Teleports characters between shots. | Enforces **Exit-Frame-to-Entry-Frame** physical bridges. |
| **Voiceover vs. Lip-Sync** | Mixes narrator VO into video prompt (ruins actor mouth motion). | Strictly separates **On-Camera Lip-Sync** from **Post-Prod VO**. |
| **Shot Breakdown** | Dumps all scenes in one lazy batch or hallucinates whole scenes. | Compiles **1 shot at a time** via interactive DP pitches (Auteur, Kinetic, Theatrical), yielding to user per shot. |
| **Output Format** | 2,000-word wall of Markdown text. | **Monochrome Director's Treatment** (`localhost:4321`) with Live SSE Sync, One-Click Diffusion Copy, and Native PDF Export. |

---

## 🛠️ MCP Tools Reference

| Tool | Valid Stage | Inputs | Description |
|---|---|---|---|
| `list_presets` | Any | None | Lists available storytelling frameworks, descriptions, and strict dialogue rules. |
| `init_brief` | Initial | `company`, `product`, `goal`, `preset`, `brandFriction` | Validates brief, initializes isolated session, and locks stage to `CORE_THEME`. |
| `lock_core_theme` | `CORE_THEME` | `session_id`, `chosen_theme_id`, `theme_title`, `theme_premise` | Locks the overarching Core Campaign Premise (an abstract narrative concept, NOT a physical scene) and transitions stage to `SCENE_1_SETUP`. |
| `branch_scene` | Narrative (`SCENE_1_SETUP` – `SCENE_4_CLIMAX`) | `session_id`, `action`, `scene_number`, `chosen_option_id`, `exit_frame_anchor`, `nextOptions` | Commits physical scene (`1`, `2`, `3`) or regenerates (`R`), wipes pruned branches, and enforces physical continuity bridges. |
| `lock_assets` | `LOCK_ASSETS` (after Scene 4) | `session_id`, `characters` (`CHAR_01..N`), `environments` (`BG_01..N`), `product` (`PROD_01`) | Locks canonical visual asset references and generates Midjourney / Flux reference prompts. |
| `extract_active_assets` | Post-Script | None | Analyzes locked 4-scene narrative to extract the AssetBible and tag active refs (`@CHAR_01`, `@BG_01`, `@PROD_01`) per scene. |
| `pitch_shot_concepts` | DP Suite (Tool A) | `scene_id`, `shot_id` | Pitches exactly 3 human-readable visual intent concepts (Auteur, Kinetic, Theatrical) with zero camera bloat, and completely HALTS execution for user choice (`1`, `2`, `3`). |
| `compile_sota_prompt` | DP Suite (Tool B) | `scene_id`, `shot_id`, `selected_option` ("1" \| "2" \| "3") | Compiles the selected concept into a single dense technical AI video diffusion payload with single-vector camera, spatial light anchoring, and temporal INGRESS/EGRESS handshake for image-to-video looping. |
| `pitch_shot_options` | DP Suite | `scene_id`, `shot_id` | (Backward-compatible) Pitches 3 shot options and completely HALTS execution to yield to the user. |
| `lock_shot_option` | DP Suite | `scene_id`, `shot_id`, `shot`, `spatial_facts` | (Backward-compatible) Locks selected shot option into state, silently updating rolling spatial room geometry. |
| `reroll_node` | Post-Pitch | `node_id`, `user_feedback` | Targeted single-node re-roll while preserving other scenes. |

---

## 💬 Usage Flow in Claude (Single-Keystroke Frictionless Chat)

1. **Start a new ad session**:
   ```text
   /preset-indian-d2c-story
   company_and_product: ChaiWaale Kadak CTC Spiced Tea
   ad_goal: Reconnect busy corporate workers with afternoon family tea rituals
   ```

2. **Lock core theme & branch physical scenes (`1`, `2`, `3`, `R`)**:
   Claude proposes 3 Core Campaign Premise options. Once locked via `lock_core_theme`, Claude steps through Scene 1 to Scene 4 via `branch_scene` with frictionless single-keystroke inputs.
   ```text
   Reply: 1
   ```

3. **Lock continuity and assets**:
   After Scene 4 Climax, Claude extracts and locks visual assets (`@CHAR_01`, `@BG_01`, `@PROD_01`).

4. **Deferred DP Suite & Temporal Handshake (`pitch_shot_concepts` & `compile_sota_prompt`)**:
   - **Step A:** Claude calls `pitch_shot_concepts` (Tool A) and halts. Reply `1`, `2`, or `3`.
   - **Step B:** Claude calls `compile_sota_prompt` (Tool B). The technical prompt is compiled with strict single-vector camera moves and an **INGRESS / EGRESS temporal handshake**. The end state (`last_shot_egress`) of Shot 1 matches the start state of Shot 2, enabling seamless image-to-video looping in Kling, Runway, and Veo.
   - **Step C:** Reply `N` for Next Shot or `S` for Next Scene. Review everything using the Studio link returned by NoGyaan.

---

## 🧪 Testing & Verification

The package includes comprehensive automated verification suites covering FSM safety, CLI injection, MSIX path handling, stdio transport, and architectural bug fixes:

```bash
npm test
```

Test suites executed:
1. `tests/run-verification.mjs` (FSM transitions, anti-jargon gate, sequential pruning, asset ID validation)
2. `tests/test-architecture-and-fixes.mjs` (Preset discovery, session isolation, continuity bridges, kinetic prompts, raw UTF-8)
3. `tests/test-cli.mjs` (OS-aware config resolution, safe merging, doctor diagnostics)
4. `tests/test-stdio.mjs` (Stdio transport handshake with prompts, tools, and resources capabilities)
5. `tests/test-system32-cwd.mjs` (Windows MSIX System32 CWD fallback protection)

---

## 📁 Repository Structure

```text
nogyaan/
├── presets/                    # Dynamic narrative framework definitions
│   ├── indian-d2c-story.json   # Hinglish emotional storytelling
│   ├── dev-product-launch.json # 100% English developer cinema
│   └── tiktok-ugc-hook.json    # 100% English 0-3s retention hooks
├── src/
│   ├── domain/
│   │   └── schemas.ts          # Zod domain schemas and TypeScript interfaces
│   ├── services/
│   │   ├── preset-registry.service.ts # Dynamic preset discovery & loader
│   │   ├── session-dag.service.ts     # Isolated session DAG persistence
│   │   └── prompt-compiler.service.ts # Reference-tagged kinetic prompt compiler
│   ├── mcp/
│   │   ├── prompts.ts          # MCP Slash Command Prompts (/preset-*)
│   │   └── tools.ts            # MCP Tools handler registration
│   ├── state/
│   │   └── dag-store.ts        # Hardened state machine with FSM locks
│   ├── tools/                  # Tool execution handlers (1 to 4)
│   ├── ui/
│   │   └── studio-app.html     # 2-Pane Split Director's Workbench UI
│   ├── cli.ts                  # Cross-platform client injector
│   └── index.ts                # Master stdio MCP server & UI web server
├── tests/                      # Automated verification test suites
├── SKILL.md                    # Claude Code, Claude Desktop & Cursor Skill instructions
└── package.json
```

---

## 📄 License

MIT © MD Gohar Khan
