# Notd

A free, offline-first notes app. Pick a folder on your computer and Notd reads
and writes your notes there as plain Markdown files — no account, no cloud,
no telemetry.

Same philosophy as [LibertyFinance](https://github.com/barretobit/LibertyFinance)
(folder-backed, zero-dependency, runs entirely in the browser), rebuilt as a
Notion/Simplenote-style notes tool with a modern, minimal, dark-only UI.

## Features

- **Your files, your folder** — each note is a `.md` file with a small
  frontmatter header (title, tags, created/updated). Fully portable, readable
  in any text editor.
- **Markdown editing with live preview** — Edit / Preview / Split modes.
- **Tags + search** — flat note list, filter by tag or full-text search.
- **Autosave** — writes to disk ~600ms after you stop typing.
- **Nothing leaves your machine** — no network calls, no analytics.

## Running it

The File System Access API (used to read/write your folder) requires a
secure context, so you can't just double-click `index.html` — serve it over
`localhost`:

```bash
node server.js
```

Then open `http://localhost:5173`.

## Usage

1. Click **Choose a folder to get started** and pick (or create) a folder on
   your computer.
2. Click **New note**, start typing.
3. Your notes are saved as `<id>.md` files in that folder.

Your browser will remember the folder (via IndexedDB) across reloads. If it
asks you to "Reconnect", that's just the browser re-confirming permission —
your data hasn't moved.

## Browser support

Requires a Chromium-based browser (Chrome, Edge, Arc, Brave...) — the File
System Access API isn't implemented in Firefox or Safari yet.

## Project structure

```
index.html        welcome screen + app shell
css/style.css      dark theme, layout
js/storage.js      File System Access wrapper + IndexedDB handle persistence
js/notes.js        note model, frontmatter parse/serialize
js/markdown.js      dependency-free Markdown -> HTML renderer
js/app.js           UI wiring: sidebar, editor, search, tags, autosave
server.js          minimal static file server for local preview
```
