# Changelog

## 0.4.1

- Fix the Model and Effort dropdowns jumping away from their controls in extended VS Code windows on macOS.

## 0.4.0 — 2026-11-19

- Add Google Antigravity CLI (`agy`) through ACP, with streamed answers, model and effort selection, and cancellation.
- Keep one chat transcript when switching Antigravity between Ask and Agent. Each mode reuses its own session, with a short recap of recent turns when needed.
- Run Antigravity Ask with read-only tools on the verified CLI version, `agy` 1.5.12. In Agent mode, requests that require approval appear as Allow/Deny cards.

## 0.3.6 — 2026-10-28

- Keep each VS Code window's chat when you use ContextBridge in another window. Before, the pickers saved your choices as user settings, so switching the provider in one window cleared the chat in every other window, and switching between Ask and Agent changed the mode everywhere.
- Remember the provider, mode, model and effort you pick for each workspace, without changing your settings. The `contextBridge.provider`, `contextBridge.mode`, `*.model` and `*.effort` settings are now defaults for workspaces where you haven't picked. Values written by earlier versions stay in your settings as defaults; remove them if you don't want them.
- Fix web links in answers opening twice (once directly and once through VS Code's "open external website?" prompt).
- Add **Copy Link Address** to the right-click menu on links in answers. File links are copied as an absolute path, with the line when the link names one.

## 0.3.5 — 2026-10-26

- Make your questions stand out from answers: they now appear as right-aligned bubbles tinted with the theme's accent color, with extra space before each new question.
- Shorten long attachment names with an ellipsis instead of overflowing the question box, dropping folders before the file name; the full path stays in the tooltip.
- Wrap long attached paths in the conversation.

## 0.3.4 — 2026-10-21

- Fix copying selected answer text with Command+C / Ctrl+C by keeping focus in the conversation.
- Add a visible focus outline when navigating to the conversation with the keyboard.

## 0.3.3 — 2026-10-21

- Add **ContextBridge: Toggle Chat**, with a status bar item and `⌃⌥⌘B` (`Ctrl+Alt+Shift+B`), because VS Code's title-bar Toggle Chat button only toggles Copilot Chat.

## 0.3.2 — 2026-10-19

- Keep your place while scrolled up during a streaming answer; the chat follows new output only when you are at the bottom.
- Keep unsent text in the question box when you switch to another view in the side bar and back.

## 0.3.1 — 2026-10-14

- Add a teal-and-blue bridge/chat logo for the Marketplace listing and Extensions view.
- Include the updated installation instructions and real Ask-mode screenshot in the listing README.

## 0.3.0 — 2026-10-14

- Publish to the Visual Studio Marketplace as **ContextBridge Chat**, ID `renormalizationtech.contextbridge-chat`.

- Add GitHub Copilot CLI through the official SDK, reusing its login and model catalog.
- Support streamed answers, resumed chats, model/effort selection, cancellation and Agent approval cards.
- Enforce Ask mode with per-turn read/search tool filtering and the existing checked Git tools.
- Remove Mock from the provider picker and settings; keep it as a test fixture.

## 0.2.1

- Show a live summary of uncommitted changes above the chat, with green additions and red deletions.
- Open changed files together in VS Code's multi-file diff editor.
- Attach the current editor file or selection automatically, with per-chat controls.
- Give Claude Code read-only Git tools in Ask mode.
- Document rebuilding and reinstalling VSIX packages after source changes.

## 0.2.0

- Add model and reasoning-effort pickers using the provider CLIs' available models and settings.
- Remember choices per chat and report the model and effort used for each answer.
- Handle unsupported efforts and unavailable models with visible feedback.

## 0.1.0

- Introduce Claude Code and Codex chat with explicit file and selection attachments.
- Add streaming, cancellation, enforced Ask mode and optional Agent mode with approvals.
- Save per-workspace chat history and resume provider conversations.
- Render Markdown, syntax-highlighted code and math, with copy controls.
