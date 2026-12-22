# Three sidebar list modes

[简体中文](README.zh.md)

Click the **Workspaces** or **Sessions** heading (or its arrow) in the left sidebar to cycle
through **All → Collapsed → Needs attention**.

Choose **Default session list view** under **Settings → General**, or **Default view** on the plugin page.
The choice is saved on this device and applies when you next open or reload the page.
It starts at **Needs attention**. Clicking the heading changes only the current page.
When you apply a default through a standalone Atlas Profile that supports device preferences,
this page switches to the saved view immediately.
Other open pages keep their current view.

- **Needs attention** keeps the current session, pinned sessions, sessions with pending approvals, plan reviews,
  questions, active turns/subagents, unread completions, or unsent drafts (when **Session draft** is enabled).
  Idle conversations start collapsed and can be expanded 5 at a time with **Show more idle conversations**.
  When sessions are grouped by workspace and none qualify, **Show full session list** switches to **All**.
- **All** counts sessions matching the archive filter.
  **Needs attention** shows a count when it keeps any sessions.
  **Collapsed** counts only sessions with activity or drafts.
  **Search** temporarily shows matching conversations and restores your mode when closed.
- With an ACP-aware sidebar, **Needs attention** also keeps the selected ACP conversation
  and those running, awaiting approval or holding unsent drafts.
  After takeover the native chat counts once.
- When you open a chat with **View archived chats**, **All** and **Needs attention** keep it
  in place and count it once, even when archives are hidden.
  Closing the viewer restores the current filter.
  A collapsed or hidden list stays closed.
- To show workspace names below titles in the flat list, enable **Session workspace subtitle** separately.
- **Collapsed** keeps the heading available. **Hide session list** hides both the heading and the list,
  leaving watched sessions, collapsed-rail icons and sidebar search available.
  Turn it off on the plugin page or under **Settings → General** to bring the heading back.

Enable **Three sidebar list modes** in **List Modular Improvement Plan**
or select the built directory in **Plugins → Add plugin**.
Remove any standalone `@miorin/dsh-workspace-list-toggle` first.
Use one installation per profile.

To build from source, run `pnpm --dir ../../packages/dsh-session-list install --frozen-lockfile`
and then `pnpm install --frozen-lockfile` here.
The plugin bundles its list helpers.

## Screenshots

**Needs attention** keeps the current session visible and lets you reveal more idle sessions (Chinese UI).

**Needs attention view**

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/main-dark.png"> <img
width="221" alt="Needs attention view with the current session and a button to reveal more idle sessions"
src="docs/assets/screenshots/main-light.png"> </picture>

[Project documentation](docs/README.md)
