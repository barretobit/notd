# NOTD

> **Offline-First Notes App**: Write, organize and find your notes instantly, with a clean dark UI. Zero accounts, zero cloud, zero noise.

[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![HTML5](https://img.shields.io/badge/HTML-5-orange.svg)](https://developer.mozilla.org/en-US/docs/Web/HTML)
[![JavaScript](https://img.shields.io/badge/JavaScript-ES2022+-yellow.svg)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)

Notd is a **personal notes application** that runs **entirely in your browser**. No install, no `.exe`, no server: a pure static web app that reads and writes your notes as **plain Markdown files in a folder you choose**. Works on **Chrome, Edge, Arc, Brave** and any Chromium-based browser.

Same philosophy as [LibertyFinance](https://github.com/barretobit/LibertyFinance) (folder-backed, zero-dependency, runs entirely in the browser), rebuilt as a Notion/Simplenote-style notes tool with a modern, minimal, dark-only UI.

---

## Features

### Note Management

- Create and manage **unlimited notes**, each stored as a standalone `.md` file
- Every note has a small **frontmatter header** (title, tags, created/updated timestamps), fully portable, readable in **any text editor**
- **Pin** important notes to the top of your list
- **Soft-delete** notes to a trash folder; restore or delete permanently later
- **Empty trash** in one click

### Markdown Editing with WYSIWYG

- **contenteditable-based editor** that looks like rich text but writes pure Markdown
- **Auto-transforms**: typing `# `, `- `, `1. `, `[] `, `> ` at the start of a line instantly formats the block
- **Inline formatting toolbar**: Bold, H1/H2/H3, unordered list, ordered list, checklist
- **Checklists** that toggle directly in the editor with a single click
- Clean Markdown round-trip: the editor DOM is always re-serialized back to plain Markdown on save

### Tags & Search

- **Flat note list** with no nested folders, find everything through **tags** and **full-text search**
- Add or remove tags with keyboard shortcuts (Enter to add, Backspace to remove)
- **Tag filter chips** in the sidebar for quick filtering
- **Search** across all note content and titles in real time

### Autosave

- Writes to disk **~600 ms** after you stop typing
- Also saves on `beforeunload` so nothing is lost when you close the tab
- No save button, no "unsaved changes" warnings

### Secret Notes

- Mark any note as **secret** to hide it from the sidebar
- Access secret notes through a **4-digit PIN**
- PIN is stored as a **salted SHA-256 hash** (Web Crypto API), never in plain text
- Secret notes are rendered as a **static stack** in the gallery view, isolated from the main cluster

### Gallery View

- Notes displayed as **floating cards** on an open canvas
- Notes sharing tags are connected by **SVG lines** (tag edges), forming visible constellations
- **Force-directed layout** with custom physics: repulsion, springs, center gravity, damping
- 200 iterations of force settling, collision resolution, and line overlap avoidance
- Cards gently **float** with sine/cosine animation (per-card random phase and speed)
- **Union-find** algorithm for connected component detection across tag groups

### Theming & Settings

- **34 accent color themes**: Indigo, Violet, Rose, Crimson, Amber, Gold, Emerald, Teal, Sky, Graphite, and more
- **4 font sizes**: S (13px), M (15px), L (17px), XL (19px)
- **Sort order**: by last updated, created date, or title
- All settings stored as `.notd.json` **inside your data folder**, so preferences travel with your notes

---

## Architecture

> A simple, layered design: **static frontend + plain file storage**. No database, no server, no external services required.

```
+------------------------------------------------------------+
|                       NOTD (WEB)                           |
|                 local preview via server.js                |
|                                                            |
|  +----------------+   +---------------------------------+  |
|  |  index.html    |   |  App Shell (sidebar + editor)   |  |
|  | welcome screen |-->|  js/app.js - UI wiring + router |  |
|  +----------------+   +---------+-----------------------+  |
|                                 | reads / writes via       |
|                                 v                          |
|  +-------------------------------------------------+       |
|  |      js/storage.js - File System Access API     |       |
|  |          Folder mode (Chrome/Edge/Opera)        |       |
|  |     window.showDirectoryPicker -> real files    |       |
|  |   IndexedDB handle persistence (auto-reconnect) |       |
|  +-----------------------+-------------------------+       |
|                          |                                 |
|         YOUR DATA:  <id>.md - .notd.json - .trash          |
|                     (in a folder you choose)               |
+------------------------------------------------------------+
```

### Components

- `index.html`: the welcome screen and app shell (sidebar + editor panel + settings)
- `js/app.js`: the main application logic, including sidebar, editor, search, tags, autosave, trash, gallery
- `js/storage.js`: the **storage layer**: File System Access API wrapper with IndexedDB handle persistence for auto-reconnect
- `js/notes.js`: the **note model**: frontmatter parse/serialize, snippet generation, date formatting
- `js/markdown.js`: dependency-free **Markdown to HTML renderer** for preview mode
- `js/wysiwyg.js`: **Markdown serialization** from the contenteditable DOM back to plain text
- `js/config.js`: per-vault settings (`.notd.json`), theme/font management, PIN hashing via Web Crypto
- `js/gallery.js`: force-directed **gallery view** with floating cards, tag constellations, and secret note stack
- `server.js`: **local preview only** (minimal static file server on port 8420)

**Data storage**: plain Markdown files, one per note (plus `.notd.json` for settings and `.trash/` for deleted notes). Zero SQL, zero cloud.

---

## How It Works

### Note File Format

Each note is a self-contained `.md` file with a YAML-like frontmatter header:

```
---
id: 1718234567890-abc123
title: My First Note
tags: ideas, draft
secret: false
pinned: true
created: 2026-08-10T14:30:00.000Z
updated: 2026-08-10T16:45:00.000Z
---

This is the Markdown body of my note. It can contain
**bold**, *italic*, `code`, lists, headings, anything
that standard Markdown supports.
```

- **`id`**: timestamp + random suffix, used as the filename (`<id>.md`)
- **`title`**: displayed in the sidebar, editable in the editor
- **`tags`**: comma-separated, shown as filter chips
- **`secret`**: `true` or `false`, hidden from sidebar when `true`
- **`pinned`**: `true` or `false`, pinned notes sort to the top
- **`deletedAt`**: set when soft-deleted; used by the trash system

### Folder Structure

Your data folder looks like this:

```
my-notes/
  .notd.json            # settings (theme, font size, sort order, PIN hash)
  1718234567890-abc.md  # a note
  1718234567901-def.md  # another note
  1718234567912-ghi.md  # yet another note
  .trash/               # soft-deleted notes
    1718234567800-old.md
```

You can open any of these files in any text editor, version-control them with Git, or back them up by copying the folder.

---

## Storage & Compatibility

Your data always lives in **plain Markdown files**. How those files are read and written depends on your browser: browsers intentionally sandbox websites away from your hard drive, so the app can only touch files you pick.

### Folder mode (Chrome, Edge, Arc, Brave)

- Click **Choose a folder to get started** and pick (or create) a data folder. The app remembers it and reconnects automatically on your next visit.
- The button becomes **Reconnect** once connected. Click it anytime to re-confirm permission.
- Profiles are listed from that folder; **every save writes directly to the real `.md` file** on disk.
- A `.trash/` subfolder is created inside your data folder for soft-deleted notes.
- Settings are stored as `.notd.json` in the same folder.
- **Your files are just files**: copy them, back them up, open them in another device, anything.

### Browser support

Notd requires the **File System Access API** (`window.showDirectoryPicker`), which is only available in **Chromium-based browsers**:

| Browser | Supported | Notes                                  |
| ------- | --------- | -------------------------------------- |
| Chrome  | Yes       | Full support                           |
| Edge    | Yes       | Full support                           |
| Arc     | Yes       | Full support                           |
| Brave   | Yes       | Full support                           |
| Opera   | Yes       | Full support                           |
| Firefox | No        | File System Access API not implemented |
| Safari  | No        | File System Access API not implemented |

---

## PRIVACY: Your Data Never Leaves Your Machine

- **All your notes are stored as local files** in a folder you choose, never in a database, never on a server
- **No accounts, no sign up, no tracking, no analytics, no network calls whatsoever**
- The app keeps working offline once the page is loaded
- Delete your data folder and nobody can ever recover it. **What's yours stays yours.**

---

## Getting Started

### Just use it

The app runs locally on your machine:

```bash
node server.js
```

Then open `http://localhost:8420` in a Chromium-based browser.

### Usage

1. Click **Choose a folder to get started** and pick (or create) a folder on your computer.
2. Click **New note**, start typing.
3. Your notes are saved as `<id>.md` files in that folder.

Your browser will remember the folder (via IndexedDB) across reloads. If it asks you to "Reconnect", that's just the browser re-confirming permission, your data hasn't moved.

---

## Tech Stack

| Layer         | Technology                                                      |
| ------------- | --------------------------------------------------------------- |
| Hosting       | Local preview (`server.js`, port 8420)                          |
| Frontend      | HTML5 - CSS3 - Vanilla JavaScript (ES modules)                  |
| Storage       | File System Access API + IndexedDB (handle persistence)         |
| Data format   | Plain Markdown files with YAML-like frontmatter                 |
| UI theme      | Dark-only with 34 accent color themes via CSS custom properties |
| Editor        | contenteditable-based WYSIWYG with Markdown round-trip          |
| Markdown      | Dependency-free Markdown -> HTML renderer                       |
| Security      | Web Crypto API (salted SHA-256 for PIN hashing)                 |
| External deps | Zero, no frameworks, no CDNs, no packages                       |

---

## Repository Layout

```
Notd/
  index.html              # welcome screen + app shell
  css/style.css           # dark theme, layout, 34 accent variants
  js/
    app.js                # UI wiring: sidebar, editor, search, tags, autosave, trash, gallery
    config.js             # per-vault settings (.notd.json), themes, font sizes, PIN hashing
    gallery.js            # force-directed gallery view with floating cards and tag constellations
    markdown.js           # dependency-free Markdown -> HTML renderer
    notes.js              # note model: frontmatter parse/serialize, snippet generation
    storage.js            # File System Access wrapper + IndexedDB handle persistence
    wysiwyg.js            # contenteditable DOM -> Markdown serialization
  server.js               # minimal static file server (local preview only)
```

---

## License & Disclaimer

This is a **personal notes tool**, not a backup solution or cloud service.
Always keep a separate copy of your data folder if it matters to you.

---

Made with love by Joao Barreto (linkedin.com/in/barretobit).
