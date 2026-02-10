# Deskbot

Deskbot is an Electron + Node.js desktop agent, rewritten from the Python `nanobot` project.
It provides a local chat UI, tool-driven agent loop, skills, reminders (cron), and heartbeat tasks.

## Features

- Electron desktop UI with real-time chat updates
- Agent loop with tool calls (`read_file`, `write_file`, `edit_file`, `list_dir`, `exec`, `web_search`, `web_fetch`, `spawn`, `cron_add`)
- Workspace-based memory and skills loading
- Built-in skills + workspace skill installation/import
- Local reminder scheduling and heartbeat service
- SQLite-based settings persistence

## Quick Start

```bash
npm install
npm run dev
```

Daemon mode:

```bash
npm run daemon
```

## Project Structure

```text
deskbot/
  main/          # Electron main process, IPC, runtime bootstrap
  preload/       # Safe API bridge for renderer
  renderer/      # UI (HTML/CSS/JS)
  src/           # Agent loop, tools, providers, skills, workspace logic
  db/init.sql    # SQLite base schema initialization script
```

## Database

Deskbot persists local settings in SQLite (`deskbot.db` in Electron `userData` path).

Initialize base schema manually:

```bash
sqlite3 deskbot.db < db/init.sql
```

The schema is idempotent and safe to run multiple times.

## Notes

- Local databases and journals are excluded by `.gitignore`.
- API keys and local runtime data should never be committed.
