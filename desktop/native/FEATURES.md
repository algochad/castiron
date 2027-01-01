# CastIron Desktop (native) — feature roadmap and migration gaps

CastIron Desktop is now Tern's native desktop with the CastIron workspace plugin
at `desktop/native/plugins/castiron/` (source of truth during development:
`~/Projects/tern-fork/sdk/plugins/castiron/`). The Electron app under
`desktop/` is legacy and is no longer installed.

## Project / workspace management (current focus)

Implemented in the plugin:

- Read/write `~/.config/castiron-desktop/workspaces.json` (same registry the
  previous desktop used; unknown fields preserved).
- Tern's **Tiles layout with vertical tabs**: the original top bar and the
  project sidebar are shown together.
- **CastIron logo and wordmark** in the top-left corner, aligned with Tern's
  original top bar (left of it, at the top of the sidebar).
- Sidebar **Projects** panel with avatar, name, path, active highlight and open
  Tern tab count.
- **Topbar icon group** immediately left of Tern's own top-right tools:
  **Git** (branch icon; opens a Git block, highlighted when open, clicking it
  again closes every Git block pane) and **Review** (diff icon; toggles Review
  changes). Tern's own topbar icons cover Files, search, palette, Settings and
  the bell.
- The `close-git` palette command and Ctrl+Shift+W with the Git pane focused
  also close the Git view.
- Projects sidebar **+** is projects-only: add the focused folder or a folder
  path. Tern's top-bar **+** opens the spawn chooser for an **agent**,
  **terminal** or **browser**.
- Projects panel is searchable/filterable and shows a project count, pinned
  marker, missing-folder state, colour avatar, open-tab count and active row.
- Per-project **⋯** actions: open, new agent/terminal/browser/Files block, pin
  or unpin, move up/down, colour picker, rename, change folder path, copy path,
  remove (confirmed). The old registry fields are preserved.
- One Tern session per project (session name = workspace name). Clicking a
  project switches to its session; a missing session is created with a
  CastIron session tab started in the project folder.
- Add the focused folder as a project (`+` in the panel or palette command).
- Add a project by path, rename, remove from the project list (does not delete
  files or Tern sessions), reload from disk.
- Active project follows the current Tern session; switching marks the project
  active and updates `lastActiveAt`.

Next for project/workspace management:

- Per-project session history: list recent omp sessions for the project, show
  title/time, resume the chosen session (`castiron --resume …`).
- Project search/filter in the sidebar; pin and reorder projects; drag to reorder.
- Project context actions: open Files/Git/Notes/New terminal at the project
  root; reveal folder; copy path; open in editor.
- Project colors/avatars (registry already carries `color`), archived projects,
  missing-folder state, trust/permission state per project.
- Project-level session state: working / needs approval / done / failed badges
  aggregated from Tern agents and panes.
- Worktree-isolated agent tasks per project (branch/worktree chooser, cleanup).
- Linked multi-repo tasks/repo sets (from the old desktop).
- Auto-register folders opened through Tern's Files/Open Folder into Projects.
- Folder picker and workspace creation dialog (currently path prompt / focused folder).

## Not migrated from the previous Electron CastIron Desktop

### Workspace / session lifecycle

- Per-workspace session lists, recent sessions, resume-last-session, active
  workspace/session restore.
- Session tags and auto-tags, inline rename, fork/branch lineage tree, chat
  search/jump, one-click context compaction.
- Workspace repo sets, linked tasks across repositories, repo bar and Git
  conveyor (Commit / Commit+Push / Push / PR / suggest commit message).

### Views / dashboards

- Home dashboard with usage stats (sessions/messages/tokens/active days/streaks/
  peak hour/favorite model).
- Mission Control (workspace activity/background work aggregation).
- Timeline view.
- Workflow runs viewer (pi-dynamic-workflows, abort/resume).
- Package browser (pi.dev packages search/update checks).
- Skills browser with skill groups/search.
- Notes panel/picker and custom models/providers editor.
- Diagnostics panel (engine/PATH/provider/errors).
- Extension UI dialogs and extension status rows.

### Review / safety / editing

- Review panel: permission mode, pending approvals, changed files, session status.
- Turn checkpoints (capture before/after, compare, restore file/turn).
- Diff viewer with per-file discard.
- Integrated file tree / diff / editor side-panel tool toggles (Tern has native
  Files/Git/editor blocks instead).
- File preview and browser element picker into chat.

### Chat / composer

- Attachments via pick/paste/drop, draft persistence per conversation.
- Model/role picker (Smol/Slow/Advisor roles, reasoning effort), prompt queue
  while running, next-step suggestions, Stop after silence.
- Multi-agent Council planning UI.
- Chat import from Claude Code/Codex.
- Voice dictation and STT settings.
- TypeSafe Jev integration.
- Quick Chat system-wide compact window.
- Keep-awake modes, update banner, focus mode, CastIron-specific shortcuts/themes settings.
- CastIron branding/logo and About/home actions (New Task, Linked task,
  Connect via SSH equivalents).
- CastIron model presets UI (`castiron`, `castiron-minimax`, `castiron-nexum`).

## Features to borrow from Codex Desktop

- Parallel agents with built-in Git worktrees per task/chat, branch and worktree
  cleanup.
- Command-center sidebar: threads grouped by project, active/needs-input/failed
  status, pinned threads, search.
- Cloud/local handoff and remote steering (Tern already has remote hosts,
  phones and web; add omp session handoff and remote approvals).
- Automations / scheduled tasks and event-triggered background runs (daily
  review, dependency audit, on-comment/on-PR triggers).
- Skills explorer (browse team skills, install from projects).
- Diff review with inline comments, accept/reject hunks, revert.
- MCP/connectors management UI (GitHub, Linear, Notion, Slack auth/status).
- Artifact/preview panel for screenshots, images, generated files and browser
  previews.
- Task status/approval notifications with jump-to-session.
- Model/effort/plan-mode controls per task and presets.

## Features to borrow from Claude Code Desktop

- Parallel sessions sidebar with active/recent sessions and per-session status
  (working / needs approval / done / failed).
- Worktree-isolated sessions (`--worktree` behavior, merge/cleanup flow).
- Diff view with inline comments and accept/reject edits.
- Permission modes (Auto, Accept edits, Plan, Ask) per session/workspace,
  approval prompts and permission rules.
- Checkpoints / rewind for code and conversation state.
- Slash commands / skills / hooks / subagents / MCP management surfaces and
  per-session controls.
- Scheduled tasks ("routines": daily review, weekly audit, briefings).
- Background task monitor and mobile/desktop approval notifications.
- Context usage meter and compaction controls, model/effort picker, plan mode.
- Drag/drop files, images and pasted screenshots into the composer.
- Session sharing links and "open/resume on another device".
- Browser/connectors surface for web tasks where applicable.

## Suggested priority

1. Project/workspace management completion (session history/resume, status,
   per-project actions, search/pin/reorder).
2. Parallel worktrees + per-session status + diff review with comments and
   accept/reject.
3. Checkpoints/rewind + permission modes/approval UI.
4. Automations/scheduled tasks + notifications.
5. Packages/Skills/Diagnostics/Models/Settings panels.
6. Dashboard/Mission Control/Timeline/Workflows/Quick Chat/Voice/Council/
   TypeSafe/linked tasks.
7. CastIron branding, model preset UI, chat import, browser picker.
