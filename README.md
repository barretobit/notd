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
- **Inline auto-transforms**: closing `**bold**`, `*italic*` or `` `code` `` formats the text as you type
- **Inline formatting toolbar**: Bold, H1/H2/H3, unordered list, ordered list, checklist
- **Checklists** that toggle directly in the editor with a single click
- **Enter** after a heading continues with body text; Enter on an empty checklist item or quote line leaves the list or quote
- Clean Markdown round-trip: the editor DOM is always re-serialized back to plain Markdown on save

### Tags & Search

- **Flat note list** with no nested folders, find everything through **tags** and **full-text search**
- Add or remove tags with keyboard shortcuts (Enter to add, Backspace to remove); `a, b` adds two tags at once
- **Tag filter chips** in the sidebar for quick filtering
- **Search** across all note content and titles in real time

### Autosave

- Writes to disk **~600 ms** after you stop typing
- Also saves when the tab is hidden or closed, so nothing is lost
- Opening and closing a note without editing it does not rewrite the file or change its date
- No save button, no "unsaved changes" warnings

### Secret Notes

- Mark any note as **secret**: it shows only its title (with a lock), and stays out of search and tag filters
- Access secret notes through a **4-digit PIN**
- PIN is stored as a **salted SHA-256 hash** (Web Crypto API), never in plain text
- Secret notes are rendered as a **static stack** in the gallery view, isolated from the main cluster
- This is a **privacy screen, not encryption**: the note files themselves stay plain Markdown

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
|  +------------------------------------------------------+  |
|  |  index.html + js/app.js (composition root)           |  |
|  |  js/ui/*      sidebar, panels, modals, toasts        |  |
|  |  js/editor/*  editor panel + live Markdown editor    |  |
|  |  js/gallery/* layout engine + card view              |  |
|  +--------------------------+---------------------------+  |
|                             | js/state.js, js/actions.js   |
|                             v                              |
|  +------------------------------------------------------+  |
|  |  js/model/*     notes, settings, themes, PIN         |  |
|  |  js/markdown/*  Markdown <-> editor HTML             |  |
|  +--------------------------+---------------------------+  |
|                             | reads / writes via           |
|                             v                              |
|  +------------------------------------------------------+  |
|  |  js/storage/*   File System Access API               |  |
|  |                 IndexedDB handle (auto-reconnect)    |  |
|  +--------------------------+---------------------------+  |
|                             |                              |
|         YOUR DATA:  <id>.md - .notd.json - .trash          |
|                     (in a folder you choose)               |
+------------------------------------------------------------+
```

Each layer only imports from the layers below it: storage knows nothing about notes, and the model and Markdown modules never import UI code.

### Components

- `index.html`: the welcome screen and app shell (sidebar, gallery, editor panel, settings and trash panels)
- `js/app.js`: the **composition root**: opens and switches folders, wires the modules together, global keyboard and lifecycle events
- `js/state.js`: the shared application state and the "notes changed" notification
- `js/actions.js`: small actions shared by several views (save settings, pin a note, reload notes)
- `js/storage/`: the **storage layer**
  - `folder-storage.js`: File System Access API wrapper with a serialized write queue
  - `directory-handle-store.js`: IndexedDB persistence of the chosen folder, for auto-reconnect
- `js/model/`: the **data model**
  - `note.js`: note file format (frontmatter parse/serialize), titles, snippets, dates, sort orders
  - `note-repository.js`: loading, saving, trashing and restoring note files
  - `settings.js`: per-folder settings (`.notd.json`)
  - `appearance.js`: accent themes and font sizes, applied as CSS custom properties
  - `pin.js`: PIN hashing via Web Crypto
- `js/markdown/`
  - `render-markdown.js`: dependency-free **Markdown to HTML renderer** that loads notes into the editor
  - `serialize-markdown.js`: **editor DOM to Markdown** serialization, the inverse of the renderer
- `js/editor/`
  - `rich-text-editor.js`: the contenteditable **WYSIWYG editor**: Markdown shortcuts, checklists, Enter handling, toolbar
  - `editor-panel.js`: the editor panel: open/close notes, title, tags, pin, secret, trash, autosave
- `js/gallery/`
  - `gallery-layout.js`: the pure **force-directed layout** computation (no DOM)
  - `gallery-view.js`: renders the floating cards, tag lines and secret note stack
- `js/ui/`: sidebar, settings and trash panels, modal dialogs, PIN dialogs, info dialogs, toasts and DOM helpers
- `server.js`: **local preview only** (minimal static file server on `127.0.0.1:8420`)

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
- **`secret`**: `true` or `false`; when `true`, only the title is shown and opening the note needs the PIN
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
- If the browser needs to re-confirm permission, the welcome screen shows **Reconnect to last folder**.
- **Every save writes directly to the real `.md` file** on disk.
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

The server only answers on `127.0.0.1` by default. Set `HOST` or `PORT` to change that, for example `PORT=9000 node server.js`.

### Usage

1. Click **Choose a folder to get started** and pick (or create) a folder on your computer.
2. Click **New note**, start typing.
3. Your notes are saved as `<id>.md` files in that folder.

Your browser will remember the folder (via IndexedDB) across reloads. If it asks you to "Reconnect", that's just the browser re-confirming permission, your data hasn't moved.

---

## Tech Stack

| Layer         | Technology                                                      |
| ------------- | --------------------------------------------------------------- |
| Hosting       | Local preview (`server.js`, `127.0.0.1:8420`)                   |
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
  index.html                      # welcome screen + app shell
  version.txt                     # release notes shown in the Versions dialog
  css/style.css                   # dark theme and layout (accent colors come from js/model/appearance.js)
  js/
    app.js                        # composition root: folder lifecycle, module wiring, global events
    state.js                      # shared application state + "notes changed" notification
    actions.js                    # actions shared by several views
    storage/
      folder-storage.js           # File System Access wrapper with a serialized write queue
      directory-handle-store.js   # IndexedDB persistence of the chosen folder
    model/
      note.js                     # note file format, titles, snippets, dates, sort orders
      note-repository.js          # load, save, trash, restore and delete note files
      settings.js                 # per-folder settings (.notd.json)
      appearance.js               # accent themes and font sizes
      pin.js                      # salted SHA-256 PIN hashing
    markdown/
      render-markdown.js          # Markdown -> HTML
      serialize-markdown.js       # editor DOM -> Markdown
    editor/
      rich-text-editor.js         # contenteditable WYSIWYG editor
      editor-panel.js             # editor panel, autosave, tags, pin, secret, trash
    gallery/
      gallery-layout.js           # force-directed layout (pure computation)
      gallery-view.js             # floating cards, tag lines, secret stack
    ui/
      sidebar.js                  # note list, search, tag filter, sort menu
      settings-panel.js           # theme, font size, PIN management
      trash-panel.js              # trash list, restore, delete forever, empty trash
      modals.js                   # modal stack and confirm dialogs
      pin-dialogs.js              # PIN entry and PIN setup dialogs
      info-dialogs.js             # How It Works and Versions dialogs
      side-panel.js               # shared slide-in panel behavior
      toast.js, icons.js, dom.js  # small UI helpers
  server.js                       # minimal static file server (local preview only)
```

---

## License & Disclaimer

This is a **personal notes tool**, not a backup solution or cloud service.
Always keep a separate copy of your data folder if it matters to you.

---

Made with love by Joao Barreto (linkedin.com/in/barretobit).
