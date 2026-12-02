# Agent Switch

[English](./README.md) | [한국어](./README.ko.md)

**Agent Switch** is a local visual web UI and CLI for inspecting, toggling, and applying per-workspace agent-skills setups (`AGENTS.md`, `CLAUDE.md`, and `docs/agents/*.md`) without repetitive interactive Q&A.

Built as an independent local companion for [`mattpocock/skills`](https://github.com/mattpocock/skills) and compatible `AGENTS.md` / `CLAUDE.md` workflows. Runs 100% locally on `127.0.0.1` with zero external API calls.

![Agent Switch Workbench](docs/assets/overview.png)

## Why Agent Switch?

- **Non-destructive Managed Section updates**: Edits only the `## Agent skills` section inside `AGENTS.md` and `CLAUDE.md`, preserving your hand-written project rules above and below it.
- **Live Apply Plan & diff preview**: Every toggle computes an exact line-by-line diff (`CREATE`, `SECTION`, `UPDATE`, `DELETE`) before anything is written to disk.
- **One-click Presets (UI + CLI)**: Switch between built-in presets (`Local Default`, `Local Monorepo`, `GitHub Team`, `Multi-context Monorepo`) or save your own custom presets.
- **Multi-workspace Matrix view**: Compare and update multiple repositories side-by-side.
- **Safety guards built in**:
  - Blocks overwrites on external disk changes (`stale_disk` hash conflict check).
  - Locks auto-editing if duplicate `## Agent skills` sections are detected (`LOCKED`).
  - Protects unapplied draft edits before rescanning.
- **Bilingual UI**: English by default with a one-click `EN / KO` toggle in the header.
- **Node.js 20+ & Bun compatible**: Uses pure Node.js standard modules for the local server and CLI.

![Agent Switch Apply Plan Diff](docs/assets/apply-plan.png)

## Quick Start

### Run immediately with npx or bunx (Node.js 20+ or Bun)

Inside any project directory:

```bash
npx @iamseobaek/agent-switch
# or
bunx @iamseobaek/agent-switch
```

This registers the current directory as a Workspace, starts a local server on `http://127.0.0.1:4311` (or reuses the already-running instance), and opens the web UI.

Or install globally:

```bash
npm install -g @iamseobaek/agent-switch
agent-switch
```

### Run from source

```bash
git clone https://github.com/LEESEOBAEK/agent-switch.git
cd agent-switch

# Using Bun
bun install && bun run build && bun link

# Or using npm (Node.js 20+)
npm install && npm run build && npm link
```

## CLI Usage

```bash
# Open the local web UI for the current directory
agent-switch [--no-open] [--port 4311] [--path <dir>]

# Preview applying a preset without modifying files
agent-switch apply --preset local-default --dry-run

# Apply a preset directly to the current directory (or --path <dir>)
agent-switch apply --preset github-team --path /path/to/repo

# Show help
agent-switch --help
```

### Built-in Presets

| ID | Name | Summary |
| --- | --- | --- |
| `local-default` | Local Default | Local Markdown · Default 5 labels · Single-context · `AGENTS.md` & `CLAUDE.md` |
| `local-monorepo` | Local Monorepo | Local Markdown · Default 5 labels · Multi-context · `AGENTS.md` & `CLAUDE.md` |
| `github-team` | GitHub Team | GitHub + PR triage · Default 5 labels · Single-context · `AGENTS.md` |
| `monorepo-multi` | Multi-context Monorepo | GitHub + PR triage · Default 5 labels · Multi-context · `AGENTS.md` & `CLAUDE.md` |

Custom presets and registered workspace paths are stored locally at `~/.agent-switch/state.json` (override with `AGENT_SWITCH_DATA_DIR`).

## Development

```bash
bun install
bun run dev        # Starts local API (4311) + Vite dev server (5173)
bun test           # Runs unit & API integration tests
bun run typecheck  # TypeScript check
bun run build      # Typecheck + Vite build + Node/Bun CLI bundle
```

## Architecture & Domain Docs

- [GLOSSARY.md](./GLOSSARY.md) — Core domain terminology (`Workspace`, `Switch Config`, `Preset`, `Entry File`, `Managed Section`, `Apply Plan`)
- [docs/adr/0001-local-web-ui-and-non-destructive-apply.md](./docs/adr/0001-local-web-ui-and-non-destructive-apply.md) — Architectural decision record

## Credits & License

- **Agent Switch** is licensed under the [MIT License](./LICENSE) (`Copyright (c) 2026 LEESEOBAEK`).
- The generated `docs/agents/*.md` templates follow the conventions of [`mattpocock/skills`](https://github.com/mattpocock/skills) (MIT License, `Copyright (c) 2026 Matt Pocock`). See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for full attribution.
