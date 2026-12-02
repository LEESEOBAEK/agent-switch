# Agent Switch

A local configuration tool for inspecting and toggling per-workspace agent-skills setups without repetitive interactive Q&A.

## Language

**Workspace**:
A registered local repository directory whose agent configuration files are scanned and managed as a unit.
_Avoid_: Repo, Folder, Project root

**Switch Config**:
The structured set of toggles and selections representing a workspace's agent-skills setup across entry files, issue tracker, triage labels, and domain doc layout.
_Avoid_: Settings, Options, State

**Preset**:
A named, reusable Switch Config snapshot that can be applied to any workspace in one action.
_Avoid_: Template, Profile

**Entry File**:
A root-level agent instruction file (`AGENTS.md` or `CLAUDE.md`) that points agents to the workspace's supporting docs.
_Avoid_: Root file, Prompt file, Config file

**Managed Section**:
The `## Agent skills` block inside an Entry File that is updated or removed in-place without modifying surrounding user-authored content.
_Avoid_: Block, Header, Injection

**Apply Plan**:
The computed preview of file creations, Managed Section edits, and deletions produced by comparing a Workspace's current files against a target Switch Config before writing to disk.
_Avoid_: Diff, Patch, Changeset
