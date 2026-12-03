# Workspace Identity, Display Names, and External Sync

Agent Switch manages per-**Workspace** agent-skills setups (never individual T3 Code threads). Each `WorkspaceRecord` extends `{ id, path }` with optional metadata: `displayName`, `displayNameSource` (`'user' | 'sync'`), `externalId`, and normalized `gitRemote`. When `displayName` is unset, the UI falls back to `basename(path)`. User-edited aliases (`displayNameSource: 'user'`) are protected from external sync overwrites until explicitly reset.

For renamed or moved directories (`missing_path`), the scanner surfaces one-click relocation candidates by matching `gitRemote` first and then unregistered sibling directories containing agent configuration files (`AGENTS.md`, `CLAUDE.md`, or `docs/agents`). Registering a new path whose `gitRemote` matches an existing `missing_path` Workspace automatically relocates that record in-place rather than creating a duplicate.

Rather than coupling Agent Switch's zero-dependency CLI/server to T3 Code's internal SQLite database (`~/.t3/userdata/statev2.sqlite`), Agent Switch exposes generic name and non-destructive batch sync endpoints (`PATCH /api/workspaces/:id/name`, `POST /api/workspaces/sync`) and CLI commands (`agent-switch --name`, `agent-switch sync`). By default, batch sync updates only already-registered Workspaces (matched by `path`, `externalId`, or `gitRemote`) without importing unrelated directories unless `--import-new` is explicitly requested. The `$agent-switch` skill bridges T3 Code via its official `t3_project_list` MCP tool.

## Considered Options

- **Direct read-only parsing of T3 Code's `statev2.sqlite`**: Enables a one-click sync button inside the web UI without MCP, but introduces a native SQLite dependency, WAL locking concerns on Windows, and tight coupling to T3 Code's private internal schema.
- **Background `fs.watch` auto-relocation**: Automatically detects folder renames in real time, but suffers from platform-specific watcher quirks, resource overhead, and false-positive path rewrites.
- **Last-write-wins single `displayName` without source tracking**: Simpler schema, but external syncs would silently overwrite custom aliases set by the user in the UI.
