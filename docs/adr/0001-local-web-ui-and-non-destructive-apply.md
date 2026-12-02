# Local Web UI with Non-Destructive Apply Plans

We are building a local web UI (TypeScript + React via Vite + Node local API server) that applies changes only through an explicit Apply Plan preview and updates Entry Files strictly within the `## Agent skills` Managed Section. A local web UI runs natively inside T3 Code's Preview panel as well as standard browsers while avoiding Electron/Tauri packaging overhead, and non-destructive section updates prevent multi-thread workspaces from ever losing hand-written project instructions.

## Considered Options

- **Terminal TUI / CLI**: Faster to bootstrap, but less ergonomic for visual ON/OFF toggles, multi-workspace switching, and side-by-side diff previews inside T3 Code.
- **Full-file overwrite on toggle**: Simpler file writer, but unsafe for repositories that already maintain custom instructions in `AGENTS.md` or `CLAUDE.md`.
