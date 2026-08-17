import { Storage } from './storage.js';
import { parseNoteFile, serializeNote, createNote, snippetFor, formatDate } from './notes.js';
import { renderMarkdown } from './markdown.js';
import { htmlToMarkdown } from './wysiwyg.js';
import { Config, THEMES, FONT_SIZES, applyTheme, applyFontSize } from './config.js';
import { initGallery, renderGallery } from './gallery.js';

const els = {
  welcome: document.getElementById('welcome'),
  app: document.getElementById('app'),
  pickFolderBtn: document.getElementById('pick-folder-btn'),
  reconnectWrap: document.getElementById('reconnect-wrap'),
  reconnectBtn: document.getElementById('reconnect-btn'),
  unsupportedMsg: document.getElementById('unsupported-msg'),
  workspaceNameText: document.getElementById('workspace-name-text'),
  switchFolderBtn: document.getElementById('switch-folder-btn'),
  settingsBtn: document.getElementById('settings-btn'),
  newNoteBtn: document.getElementById('new-note-btn'),
  searchInput: document.getElementById('search-input'),
  tagFilterWrap: document.getElementById('tag-filter-wrap'),
  noteList: document.getElementById('note-list'),
  noteCount: document.getElementById('note-count'),

  sortBtn: document.getElementById('sort-btn'),
  sortLabel: document.getElementById('sort-label'),
  sortMenu: document.getElementById('sort-menu'),

  trashBtn: document.getElementById('trash-btn'),
  trashBackdrop: document.getElementById('trash-backdrop'),
  trashPanel: document.getElementById('trash-panel'),
  closeTrashBtn: document.getElementById('close-trash-btn'),
  emptyTrashBtn: document.getElementById('empty-trash-btn'),
  trashList: document.getElementById('trash-list'),

  gallerySvg: document.getElementById('gallery-svg'),
  galleryCards: document.getElementById('gallery-cards'),
  galleryEmpty: document.getElementById('gallery-empty'),

  panelBackdrop: document.getElementById('panel-backdrop'),
  editorPanel: document.getElementById('editor-panel'),
  saveIndicator: document.getElementById('save-indicator'),
  pinToggleBtn: document.getElementById('pin-toggle-btn'),
  secretToggleBtn: document.getElementById('secret-toggle-btn'),
  deleteNoteBtn: document.getElementById('delete-note-btn'),
  expandPanelBtn: document.getElementById('expand-panel-btn'),
  closePanelBtn: document.getElementById('close-panel-btn'),
  formatToolbar: document.getElementById('format-toolbar'),
  noteTitle: document.getElementById('note-title'),
  noteTagsRow: document.getElementById('note-tags-row'),
  tagsInput: document.getElementById('tags-input'),
  noteContent: document.getElementById('note-content'),

  settingsBackdrop: document.getElementById('settings-backdrop'),
  settingsPanel: document.getElementById('settings-panel'),
  closeSettingsBtn: document.getElementById('close-settings-btn'),
  themeGrid: document.getElementById('theme-grid'),
  fontsizeRow: document.getElementById('fontsize-row'),
  pinSection: document.getElementById('pin-section'),

  toast: document.getElementById('toast'),
};

const state = {
  dirHandle: null,
  config: null,
  notes: [],
  activeNoteId: null,
  panelMode: 'closed', // 'closed' | 'side' | 'full'
  searchQuery: '',
  activeTag: null,
  saveTimer: null,
};

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

function getActiveNote() {
  return state.notes.find((n) => n.id === state.activeNoteId) || null;
}

initGallery(
  { svg: els.gallerySvg, cardsWrap: els.galleryCards, emptyEl: els.galleryEmpty },
  (id) => openNote(id)
);

// ---------- Boot ----------
async function boot() {
  if (!Storage.isSupported()) {
    els.unsupportedMsg.classList.remove('hidden');
    els.pickFolderBtn.disabled = true;
    return;
  }

  const saved = await Storage.getSavedHandle();
  if (saved) {
    const granted = await Storage.verifyPermission(saved, false);
    if (granted) {
      await loadApp(saved);
      return;
    }
    els.reconnectWrap.classList.remove('hidden');
  }
}

els.pickFolderBtn.addEventListener('click', async () => {
  try {
    const dirHandle = await Storage.pickFolder();
    await loadApp(dirHandle);
  } catch (err) {
    if (err.name !== 'AbortError') showToast('Could not open that folder.');
  }
});

els.reconnectBtn.addEventListener('click', async () => {
  const saved = await Storage.getSavedHandle();
  if (!saved) return;
  const granted = await Storage.verifyPermission(saved, true);
  if (granted) {
    await loadApp(saved);
  } else {
    showToast('Permission denied for that folder.');
  }
});

els.switchFolderBtn.addEventListener('click', async () => {
  try {
    const dirHandle = await Storage.pickFolder();
    await loadApp(dirHandle);
  } catch (err) {
    if (err.name !== 'AbortError') showToast('Could not open that folder.');
  }
});

async function loadApp(dirHandle) {
  state.dirHandle = dirHandle;
  state.activeNoteId = null;
  state.searchQuery = '';
  state.activeTag = null;
  els.searchInput.value = '';

  els.welcome.classList.add('hidden');
  els.app.classList.remove('hidden');
  els.workspaceNameText.textContent = dirHandle.name;

  state.config = await Config.load(dirHandle);
  applyTheme(state.config.theme);
  applyFontSize(state.config.fontSize);
  updateSortUI();

  await reloadNotes();
  closePanel();
}

async function reloadNotes() {
  const files = await Storage.listNoteFiles(state.dirHandle);
  state.notes = files
    .map((f) => parseNoteFile(f.filename, f.content))
    .sort((a, b) => new Date(b.updated) - new Date(a.updated));
  renderTagFilter();
  renderNoteList();
  renderGallery(state.notes);
}

// ---------- Sidebar: note list ----------
function getFilteredNotes() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtering = !!q || !!state.activeTag;
  return state.notes.filter((n) => {
    if (n.secret) return !filtering;
    if (state.activeTag && !n.tags.includes(state.activeTag)) return false;
    if (!q) return true;
    return n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
  });
}

function getSortComparator() {
  const sortBy = state.config ? state.config.sortBy : 'updated';
  if (sortBy === 'created') return (a, b) => new Date(b.created) - new Date(a.created);
  if (sortBy === 'title') return (a, b) => (a.title || 'Untitled').localeCompare(b.title || 'Untitled');
  return (a, b) => new Date(b.updated) - new Date(a.updated);
}

function buildNoteItem(note) {
  const item = document.createElement('div');
  item.className = 'note-item' + (note.id === state.activeNoteId ? ' active' : '');
  item.dataset.id = note.id;

  if (note.secret) {
    const secretRow = document.createElement('div');
    secretRow.className = 'note-item-secret';
    secretRow.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = note.title || 'Untitled';
    secretRow.appendChild(nameSpan);
    item.appendChild(secretRow);
  } else {
    const title = document.createElement('div');
    title.className = 'note-item-title' + (note.title ? '' : ' untitled');
    title.textContent = note.title || 'Untitled';

    const snippet = document.createElement('div');
    snippet.className = 'note-item-snippet';
    snippet.textContent = snippetFor(note);

    const meta = document.createElement('div');
    meta.className = 'note-item-meta';

    const date = document.createElement('span');
    date.className = 'note-item-date';
    date.textContent = formatDate(note.updated);
    meta.appendChild(date);

    if (note.tags.length) {
      const tagsWrap = document.createElement('div');
      tagsWrap.className = 'note-item-tags';
      note.tags.slice(0, 2).forEach((t) => {
        const chip = document.createElement('span');
        chip.className = 'note-item-tag';
        chip.textContent = t;
        tagsWrap.appendChild(chip);
      });
      meta.appendChild(tagsWrap);
    }

    item.append(title, snippet, meta);
  }

  const pinBtn = document.createElement('button');
  pinBtn.className = 'note-item-pin-btn' + (note.pinned ? ' pinned' : '');
  pinBtn.title = note.pinned ? 'Unpin' : 'Pin to top';
  pinBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePin(note);
  });
  item.appendChild(pinBtn);

  item.addEventListener('click', () => openNote(note.id));
  return item;
}

async function togglePin(note) {
  note.pinned = !note.pinned;
  await saveNoteQuiet(note);
  renderNoteList();
  renderGallery(state.notes);
  if (note.id === state.activeNoteId) updatePinButton(note);
}

function renderNoteList() {
  const filtered = getFilteredNotes();
  els.noteCount.textContent = `${state.notes.length} note${state.notes.length === 1 ? '' : 's'}`;
  els.noteList.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-list';
    empty.textContent = state.notes.length === 0
      ? 'No notes yet. Create your first one.'
      : 'No notes match your search.';
    els.noteList.appendChild(empty);
    return;
  }

  const cmp = getSortComparator();
  const pinned = filtered.filter((n) => n.pinned).sort(cmp);
  const rest = filtered.filter((n) => !n.pinned).sort(cmp);

  if (pinned.length && rest.length) {
    const label = document.createElement('div');
    label.className = 'list-section-label';
    label.textContent = 'Pinned';
    els.noteList.appendChild(label);
  }
  pinned.forEach((note) => els.noteList.appendChild(buildNoteItem(note)));

  if (pinned.length && rest.length) {
    const label = document.createElement('div');
    label.className = 'list-section-label';
    label.textContent = 'Notes';
    els.noteList.appendChild(label);
  }
  rest.forEach((note) => els.noteList.appendChild(buildNoteItem(note)));
}

function renderTagFilter() {
  const tagSet = new Set();
  state.notes.forEach((n) => {
    if (!n.secret) n.tags.forEach((t) => tagSet.add(t));
  });
  els.tagFilterWrap.innerHTML = '';
  if (tagSet.size === 0) return;

  for (const tag of Array.from(tagSet).sort()) {
    const chip = document.createElement('div');
    chip.className = 'tag-chip' + (tag === state.activeTag ? ' active' : '');
    chip.textContent = tag;
    chip.addEventListener('click', () => {
      state.activeTag = state.activeTag === tag ? null : tag;
      renderTagFilter();
      renderNoteList();
    });
    els.tagFilterWrap.appendChild(chip);
  }
}

els.searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderNoteList();
});

// ---------- Sort dropdown ----------
const SORT_LABELS = { updated: 'Last updated', created: 'Date created', title: 'Title A–Z' };

function updateSortUI() {
  const sortBy = state.config ? state.config.sortBy : 'updated';
  els.sortLabel.textContent = SORT_LABELS[sortBy] || SORT_LABELS.updated;
  els.sortMenu.querySelectorAll('.sort-option').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sort === sortBy);
  });
}

els.sortBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  els.sortMenu.classList.toggle('hidden');
});

document.addEventListener('click', () => els.sortMenu.classList.add('hidden'));

els.sortMenu.querySelectorAll('.sort-option').forEach((btn) => {
  btn.addEventListener('click', async () => {
    state.config.sortBy = btn.dataset.sort;
    els.sortMenu.classList.add('hidden');
    updateSortUI();
    await Config.save(state.dirHandle, state.config);
    renderNoteList();
  });
});

// ---------- Panel open / close / expand ----------
function showPanel(mode) {
  state.panelMode = mode;
  els.editorPanel.classList.add('open');
  els.editorPanel.classList.toggle('full', mode === 'full');
  els.panelBackdrop.classList.toggle('show', mode === 'side');
  els.expandPanelBtn.title = mode === 'full' ? 'Exit full screen' : 'Full screen';
}

async function closePanel() {
  await flushSave();
  els.editorPanel.classList.remove('open', 'full');
  els.panelBackdrop.classList.remove('show');
  state.panelMode = 'closed';
  state.activeNoteId = null;
  renderNoteList();
  renderGallery(state.notes);
}

els.expandPanelBtn.addEventListener('click', () => {
  showPanel(state.panelMode === 'full' ? 'side' : 'full');
});

els.closePanelBtn.addEventListener('click', () => closePanel());
els.panelBackdrop.addEventListener('click', () => closePanel());

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.panelMode !== 'closed') closePanel();
});

// ---------- Opening a note (from sidebar or gallery) ----------
async function openNote(id) {
  const note = state.notes.find((n) => n.id === id);
  if (!note) return;

  if (note.secret && Config.hasPin(state.config)) {
    const ok = await promptVerifyPin();
    if (!ok) return;
  }

  if (state.activeNoteId && state.activeNoteId !== id) {
    await flushSave();
  }

  state.activeNoteId = id;
  els.noteTitle.value = note.title;
  els.noteContent.innerHTML = renderMarkdown(note.content);
  renderTagsRow(note);
  updateSecretButton(note);
  updatePinButton(note);
  setSaveIndicator('Saved');
  renderNoteList();
  showPanel(state.panelMode === 'full' ? 'full' : 'side');
}

function updateSecretButton(note) {
  els.secretToggleBtn.classList.toggle('active', !!note.secret);
  els.secretToggleBtn.title = note.secret ? 'Remove secret' : 'Mark as secret';
}

function updatePinButton(note) {
  els.pinToggleBtn.classList.toggle('active', !!note.pinned);
  els.pinToggleBtn.title = note.pinned ? 'Unpin note' : 'Pin note';
}

els.pinToggleBtn.addEventListener('click', () => {
  const note = getActiveNote();
  if (!note) return;
  togglePin(note);
});

function renderTagsRow(note) {
  els.noteTagsRow.querySelectorAll('.note-tag-pill').forEach((el) => el.remove());
  note.tags.forEach((tag) => {
    const pill = document.createElement('span');
    pill.className = 'note-tag-pill';
    const label = document.createElement('span');
    label.textContent = tag;
    const removeBtn = document.createElement('button');
    removeBtn.textContent = '×';
    removeBtn.title = 'Remove tag';
    removeBtn.addEventListener('click', () => {
      const n = getActiveNote();
      if (!n) return;
      n.tags = n.tags.filter((t) => t !== tag);
      renderTagsRow(n);
      renderTagFilter();
      debounceSave();
    });
    pill.append(label, removeBtn);
    els.noteTagsRow.insertBefore(pill, els.tagsInput);
  });
}

els.tagsInput.addEventListener('keydown', (e) => {
  const note = getActiveNote();
  if (!note) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    const value = els.tagsInput.value.trim().replace(/,$/, '');
    if (value && !note.tags.includes(value)) {
      note.tags.push(value);
      renderTagsRow(note);
      renderTagFilter();
      debounceSave();
    }
    els.tagsInput.value = '';
  } else if (e.key === 'Backspace' && els.tagsInput.value === '' && note.tags.length) {
    note.tags.pop();
    renderTagsRow(note);
    renderTagFilter();
    debounceSave();
  }
});

els.noteTitle.addEventListener('input', () => {
  const note = getActiveNote();
  if (!note) return;
  note.title = els.noteTitle.value;
  debounceSave();
});

// ---------- Live (WYSIWYG) editor ----------
// The editor is a contenteditable surface: note.content (the plain
// Markdown that actually gets saved) is always re-derived from the DOM via
// htmlToMarkdown after every edit, rather than being typed directly.
document.execCommand('defaultParagraphSeparator', false, 'p');
// Without this, execCommand('bold') etc. can emit <span style="..."> instead
// of <b>/<i>, which the Markdown serializer below wouldn't recognize.
document.execCommand('styleWithCSS', false, false);

function syncNoteContent() {
  const note = getActiveNote();
  if (!note) return;
  note.content = htmlToMarkdown(els.noteContent);
  debounceSave();
}

function placeCursorAt(node, offset) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function placeCursorAtEnd(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function currentBlock() {
  const sel = window.getSelection();
  if (!sel.rangeCount) return null;
  let node = sel.getRangeAt(0).startContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  return node ? node.closest('h1, h2, h3, p, div, li, blockquote') : null;
}

function makeChecklistItem(text) {
  const li = document.createElement('li');
  li.className = 'task-item';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.setAttribute('contenteditable', 'false');
  li.appendChild(checkbox);
  li.appendChild(document.createTextNode(text || ''));
  return li;
}

function isChecklistItem(el) {
  return !!el && el.tagName === 'LI' && !!el.querySelector(':scope > input[type="checkbox"]');
}

// Pulls `li` out of its enclosing <ul> and puts `replacementEl` in its
// exact position, splitting the list around it so items before/after keep
// their order — a plain insertBefore(list) would always jump the result
// to the top of the list regardless of where the item actually was.
function replaceChecklistItem(li, replacementEl) {
  const list = li.parentElement;
  const container = list.parentElement;

  const itemsAfter = [];
  let sib = li.nextSibling;
  while (sib) {
    itemsAfter.push(sib);
    sib = sib.nextSibling;
  }
  let newList = null;
  if (itemsAfter.length) {
    newList = document.createElement('ul');
    itemsAfter.forEach((item) => newList.appendChild(item));
  }

  const hasItemsBefore = li.previousSibling !== null;
  li.remove();

  if (hasItemsBefore) {
    container.insertBefore(replacementEl, list.nextSibling);
  } else {
    container.insertBefore(replacementEl, list);
    list.remove();
  }
  if (newList) container.insertBefore(newList, replacementEl.nextSibling);
}

// Converts the current block into a checklist item, or back to a plain
// paragraph if it already is one — there's no native execCommand for this.
function toggleChecklist() {
  const block = currentBlock();

  if (isChecklistItem(block)) {
    const p = document.createElement('p');
    p.textContent = block.textContent;
    replaceChecklistItem(block, p);
    placeCursorAtEnd(p);
    return;
  }

  const text = block ? block.textContent : '';
  const ul = document.createElement('ul');
  const li = makeChecklistItem(text);
  ul.appendChild(li);

  if (block && block.parentElement) {
    block.parentElement.replaceChild(ul, block);
  } else {
    els.noteContent.appendChild(ul);
  }
  placeCursorAtEnd(li);
}

// Enter after a heading should continue as body text, not another
// heading; Enter on a checklist item should add/exit checklist items —
// neither matches the browser's native contenteditable defaults.
els.noteContent.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey) return;
  const block = currentBlock();
  if (!block) return;

  if (/^H[1-3]$/.test(block.tagName)) {
    e.preventDefault();
    const p = document.createElement('p');
    p.appendChild(document.createElement('br'));
    block.parentElement.insertBefore(p, block.nextSibling);
    placeCursorAtEnd(p);
    syncNoteContent();
    return;
  }

  if (isChecklistItem(block)) {
    e.preventDefault();
    if (block.textContent.trim() === '') {
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      replaceChecklistItem(block, p);
      placeCursorAtEnd(p);
    } else {
      const newLi = makeChecklistItem('');
      block.parentElement.insertBefore(newLi, block.nextSibling);
      placeCursorAtEnd(newLi);
    }
    syncNoteContent();
  }
});

// Typing '# ', '- ', '1. ', '[] ' or '> ' at the start of a line — or
// finishing **bold**/*italic*/`code` — transforms live, Notion/Bear-style.
let transforming = false;
function handleAutoTransform() {
  if (transforming) return;
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return;
  const offset = range.startOffset;

  try {
    transforming = true;
    if (tryBlockTransform(node, offset)) return;
    tryInlineTransform(node, offset);
  } catch {
    // Best-effort: if anything goes wrong, just fall back to plain typing.
  } finally {
    transforming = false;
  }
}

function tryBlockTransform(node, offset) {
  const textBefore = node.textContent.slice(0, offset);
  const parent = node.parentElement;
  const block = parent ? parent.closest('p, div') : null;
  if (!block || block.textContent !== textBefore) return false;

  const headingMatch = textBefore.match(/^(#{1,3})\s$/);
  if (headingMatch) {
    node.textContent = node.textContent.slice(offset);
    placeCursorAt(node, 0);
    document.execCommand('formatBlock', false, `H${headingMatch[1].length}`);
    return true;
  }
  if (/^[-*]\s$/.test(textBefore)) {
    node.textContent = node.textContent.slice(offset);
    placeCursorAt(node, 0);
    document.execCommand('insertUnorderedList');
    return true;
  }
  if (/^1\.\s$/.test(textBefore)) {
    node.textContent = node.textContent.slice(offset);
    placeCursorAt(node, 0);
    document.execCommand('insertOrderedList');
    return true;
  }
  if (/^\[ ?\]\s$/.test(textBefore)) {
    node.textContent = node.textContent.slice(offset);
    placeCursorAt(node, 0);
    toggleChecklist();
    return true;
  }
  if (/^>\s$/.test(textBefore)) {
    node.textContent = node.textContent.slice(offset);
    placeCursorAt(node, 0);
    document.execCommand('formatBlock', false, 'BLOCKQUOTE');
    return true;
  }
  return false;
}

function tryInlineTransform(node, offset) {
  const text = node.textContent.slice(0, offset);
  const patterns = [
    { re: /\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, tag: 'strong' },
    { re: /(?<!\*)\*([^*\s](?:[^*]*[^*\s])?)\*$/, tag: 'em' },
    { re: /`([^`]+)`$/, tag: 'code' },
  ];
  for (const { re, tag } of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const range = document.createRange();
    range.setStart(node, m.index);
    range.setEnd(node, offset);
    range.deleteContents();
    const el = document.createElement(tag);
    el.textContent = m[1];
    range.insertNode(el);
    const after = document.createRange();
    after.setStartAfter(el);
    after.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(after);
    return true;
  }
  return false;
}

let composing = false;
els.noteContent.addEventListener('compositionstart', () => { composing = true; });
els.noteContent.addEventListener('compositionend', () => {
  composing = false;
  handleAutoTransform();
  syncNoteContent();
});

els.noteContent.addEventListener('input', () => {
  if (composing) return;
  handleAutoTransform();
  syncNoteContent();
});

// Checkboxes are real, live checkbox elements — clicking one just toggles
// it natively; we only need to re-derive and save the Markdown afterward.
els.noteContent.addEventListener('change', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type === 'checkbox') {
    syncNoteContent();
  }
});

// ---------- Formatting toolbar ----------
function toggleHeading(level) {
  const tag = `H${level}`;
  const block = currentBlock();
  const isSame = block && block.tagName === tag;
  document.execCommand('formatBlock', false, isSame ? 'P' : tag);
}

const FORMAT_ACTIONS = {
  bold: () => document.execCommand('bold'),
  h1: () => toggleHeading(1),
  h2: () => toggleHeading(2),
  h3: () => toggleHeading(3),
  ul: () => document.execCommand('insertUnorderedList'),
  ol: () => document.execCommand('insertOrderedList'),
  checklist: () => toggleChecklist(),
};

els.formatToolbar.querySelectorAll('.format-btn').forEach((btn) => {
  // Prevent the button from stealing focus/collapsing the editor's
  // selection before the click handler runs the actual command.
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    els.noteContent.focus();
    const action = FORMAT_ACTIONS[btn.dataset.action];
    if (!action) return;
    action();
    syncNoteContent();
  });
});

// ---------- Secret notes / PIN ----------
els.secretToggleBtn.addEventListener('click', async () => {
  const note = getActiveNote();
  if (!note) return;

  if (!note.secret) {
    if (!Config.hasPin(state.config)) {
      const pin = await promptSetPin('Set a PIN to protect secret notes');
      if (!pin) return;
      await Config.setPin(state.config, pin);
      await Config.save(state.dirHandle, state.config);
    }
    note.secret = true;
    showToast('Note marked secret');
  } else {
    note.secret = false;
    showToast('Note is no longer secret');
  }

  updateSecretButton(note);
  renderTagFilter();
  await flushSave();
  renderNoteList();
  renderGallery(state.notes);
});

const PIN_LENGTH = 4;

// Strips non-digits and caps at PIN_LENGTH, so pasted or typed input can
// never end up longer/non-numeric even though the field is type=password.
function sanitizePinInput(input) {
  const digits = input.value.replace(/\D/g, '').slice(0, PIN_LENGTH);
  if (digits !== input.value) input.value = digits;
  return digits;
}

function promptVerifyPin() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-box">
        <h3>Enter PIN</h3>
        <p>This note is secret. Enter your 4-digit PIN to open it.</p>
        <input class="pin-input" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" autocomplete="off">
        <div class="pin-error"></div>
        <div class="modal-actions" style="justify-content: space-between; align-items: center;">
          <button class="pin-forgot" data-action="forgot">Forgot PIN?</button>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-ghost" data-action="cancel">Cancel</button>
            <button class="btn btn-primary" data-action="confirm">Unlock</button>
          </div>
        </div>
      </div>
    `;
    const input = overlay.querySelector('.pin-input');
    const errorEl = overlay.querySelector('.pin-error');
    let verifying = false;

    function finish(result) {
      overlay.remove();
      resolve(result);
    }

    async function tryVerify() {
      if (verifying || sanitizePinInput(input).length !== PIN_LENGTH) return;
      verifying = true;
      const ok = await Config.verifyPin(state.config, input.value);
      verifying = false;
      if (ok) {
        finish(true);
      } else {
        errorEl.textContent = 'Incorrect PIN.';
        input.value = '';
        input.focus();
      }
    }

    overlay.addEventListener('click', (e) => {
      const action = e.target.dataset.action;
      if (e.target === overlay || action === 'cancel') finish(false);
      else if (action === 'confirm') tryVerify();
      else if (action === 'forgot') {
        confirmModal(
          'Reset PIN?',
          'This removes PIN protection for all secret notes in this folder. They stay marked secret (hidden from lists) but will open without a PIN until you set a new one.',
          async () => {
            Config.clearPin(state.config);
            await Config.save(state.dirHandle, state.config);
            finish(true);
          },
          'Reset'
        );
      }
    });
    input.addEventListener('input', () => {
      errorEl.textContent = '';
      if (sanitizePinInput(input).length === PIN_LENGTH) tryVerify();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') tryVerify();
    });
    document.body.appendChild(overlay);
    input.focus();
  });
}

function promptSetPin(title) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-box">
        <h3>${title}</h3>
        <p>Choose a 4-digit PIN. You'll need it to open any secret note.</p>
        <input class="pin-input" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" autocomplete="off" placeholder="New PIN">
        <input class="pin-input" type="password" inputmode="numeric" maxlength="${PIN_LENGTH}" autocomplete="off" placeholder="Confirm PIN">
        <div class="pin-error"></div>
        <div class="modal-actions">
          <button class="btn btn-ghost" data-action="cancel">Cancel</button>
          <button class="btn btn-primary" data-action="confirm">Set PIN</button>
        </div>
      </div>
    `;
    const [pinInput, confirmInput] = overlay.querySelectorAll('.pin-input');
    const errorEl = overlay.querySelector('.pin-error');

    function finish(result) {
      overlay.remove();
      resolve(result);
    }

    function trySubmit() {
      if (sanitizePinInput(pinInput).length !== PIN_LENGTH) {
        errorEl.textContent = `PIN must be ${PIN_LENGTH} digits.`;
        return;
      }
      if (sanitizePinInput(confirmInput).length !== PIN_LENGTH) return;
      if (pinInput.value !== confirmInput.value) {
        errorEl.textContent = "PINs don't match.";
        confirmInput.value = '';
        confirmInput.focus();
        return;
      }
      finish(pinInput.value);
    }

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.dataset.action === 'cancel') finish(null);
      else if (e.target.dataset.action === 'confirm') trySubmit();
    });
    pinInput.addEventListener('input', () => {
      errorEl.textContent = '';
      if (sanitizePinInput(pinInput).length === PIN_LENGTH) confirmInput.focus();
    });
    confirmInput.addEventListener('input', () => {
      errorEl.textContent = '';
      if (sanitizePinInput(confirmInput).length === PIN_LENGTH) trySubmit();
    });
    [pinInput, confirmInput].forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') trySubmit();
      });
    });
    document.body.appendChild(overlay);
    pinInput.focus();
  });
}

// ---------- Settings ----------
els.settingsBtn.addEventListener('click', () => {
  renderSettings();
  els.settingsPanel.classList.add('open');
  els.settingsBackdrop.classList.add('show');
});

function closeSettings() {
  els.settingsPanel.classList.remove('open');
  els.settingsBackdrop.classList.remove('show');
}
els.closeSettingsBtn.addEventListener('click', closeSettings);
els.settingsBackdrop.addEventListener('click', closeSettings);

document.getElementById('back-to-welcome-btn').addEventListener('click', () => {
  closeSettings();
  closePanel();
  state.dirHandle = null;
  state.config = null;
  state.notes = [];
  state.activeNoteId = null;
  state.searchQuery = '';
  state.activeTag = null;
  els.searchInput.value = '';
  els.noteList.innerHTML = '';
  els.tagFilterWrap.innerHTML = '';
  els.noteCount.textContent = '0 notes';
  els.app.classList.add('hidden');
  els.welcome.classList.remove('hidden');
});

function renderSettings() {
  els.themeGrid.innerHTML = '';
  THEMES.forEach((theme) => {
    const btn = document.createElement('button');
    btn.className = 'theme-swatch' + (state.config.theme === theme.id ? ' active' : '');
    btn.innerHTML = `<span class="swatch-dot" style="background:${theme.accent}"></span><span class="swatch-label">${theme.name}</span>`;
    btn.addEventListener('click', async () => {
      state.config.theme = theme.id;
      applyTheme(theme.id);
      await Config.save(state.dirHandle, state.config);
      renderSettings();
    });
    els.themeGrid.appendChild(btn);
  });

  els.fontsizeRow.innerHTML = '';
  FONT_SIZES.forEach((size) => {
    const btn = document.createElement('button');
    btn.className = 'fontsize-btn' + (state.config.fontSize === size.id ? ' active' : '');
    btn.textContent = size.label;
    btn.addEventListener('click', async () => {
      state.config.fontSize = size.id;
      applyFontSize(size.id);
      await Config.save(state.dirHandle, state.config);
      renderSettings();
    });
    els.fontsizeRow.appendChild(btn);
  });

  els.pinSection.innerHTML = '';
  const hasPin = Config.hasPin(state.config);
  if (!hasPin) {
    const btn = document.createElement('button');
    btn.className = 'btn btn-ghost';
    btn.textContent = 'Set a PIN';
    btn.addEventListener('click', async () => {
      const pin = await promptSetPin('Set a PIN');
      if (!pin) return;
      await Config.setPin(state.config, pin);
      await Config.save(state.dirHandle, state.config);
      showToast('PIN set');
      renderSettings();
    });
    els.pinSection.appendChild(btn);
  } else {
    const changeBtn = document.createElement('button');
    changeBtn.className = 'btn btn-ghost';
    changeBtn.textContent = 'Change PIN';
    changeBtn.style.marginRight = '8px';
    changeBtn.addEventListener('click', async () => {
      const ok = await promptVerifyPin();
      if (!ok) return;
      const pin = await promptSetPin('Set a new PIN');
      if (!pin) return;
      await Config.setPin(state.config, pin);
      await Config.save(state.dirHandle, state.config);
      showToast('PIN updated');
      renderSettings();
    });

    const removeBtn = document.createElement('button');
    removeBtn.className = 'btn btn-ghost btn-danger';
    removeBtn.textContent = 'Remove PIN protection';
    removeBtn.addEventListener('click', () => {
      confirmModal(
        'Remove PIN protection?',
        'Secret notes will stay hidden from lists, but anyone with the app open will be able to view them without a PIN.',
        async () => {
          Config.clearPin(state.config);
          await Config.save(state.dirHandle, state.config);
          showToast('PIN protection removed');
          renderSettings();
        },
        'Remove'
      );
    });

    els.pinSection.append(changeBtn, removeBtn);
  }
}

// ---------- Saving ----------
function setSaveIndicator(text) {
  els.saveIndicator.textContent = text;
}

function debounceSave() {
  setSaveIndicator('Editing...');
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(saveCurrentNote, 600);
}

async function flushSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  await saveCurrentNote();
}

async function saveCurrentNote() {
  const note = getActiveNote();
  if (!note || !state.dirHandle) return;
  note.updated = new Date().toISOString();
  if (!note.filename) note.filename = `${note.id}.md`;
  try {
    await Storage.writeNoteFile(state.dirHandle, note.filename, serializeNote(note));
    setSaveIndicator('Saved');
    state.notes.sort((a, b) => new Date(b.updated) - new Date(a.updated));
    renderNoteList();
    renderTagFilter();
    renderGallery(state.notes);
  } catch (err) {
    setSaveIndicator('Save failed');
    showToast('Could not save note to disk.');
  }
}

// Writes a note's current in-memory state to disk without touching
// `updated` — used for metadata-only changes like pinning, which shouldn't
// bump a note to the top of the "last updated" sort.
async function saveNoteQuiet(note) {
  if (!state.dirHandle) return;
  if (!note.filename) note.filename = `${note.id}.md`;
  try {
    await Storage.writeNoteFile(state.dirHandle, note.filename, serializeNote(note));
  } catch {
    showToast('Could not save note to disk.');
  }
}

// ---------- Create / delete ----------
els.newNoteBtn.addEventListener('click', async () => {
  if (!state.dirHandle) return;
  await flushSave();
  const note = createNote();
  note.filename = `${note.id}.md`;
  state.notes.unshift(note);
  try {
    await Storage.writeNoteFile(state.dirHandle, note.filename, serializeNote(note));
  } catch {
    showToast('Could not create note file.');
  }
  state.searchQuery = '';
  els.searchInput.value = '';
  state.activeTag = null;
  await openNote(note.id);
  els.noteTitle.focus();
});

els.deleteNoteBtn.addEventListener('click', () => {
  const note = getActiveNote();
  if (!note) return;
  confirmModal(
    'Move this note to Trash?',
    `"${note.title || 'Untitled'}" will be moved to Trash. You can restore it from there later.`,
    async () => {
      clearTimeout(state.saveTimer);
      state.saveTimer = null;
      await moveNoteToTrash(note);
      state.notes = state.notes.filter((n) => n.id !== note.id);
      state.activeNoteId = null;
      els.editorPanel.classList.remove('open', 'full');
      els.panelBackdrop.classList.remove('show');
      state.panelMode = 'closed';
      renderNoteList();
      renderTagFilter();
      renderGallery(state.notes);
      showToast('Moved to Trash');
    },
    'Move to Trash'
  );
});

// ---------- Trash ----------
async function moveNoteToTrash(note) {
  note.deletedAt = new Date().toISOString();
  if (!note.filename) note.filename = `${note.id}.md`;
  try {
    const trashDir = await Storage.getTrashDir(state.dirHandle, true);
    await Storage.writeTextFile(trashDir, note.filename, serializeNote(note));
    await Storage.deleteNoteFile(state.dirHandle, note.filename);
  } catch {
    showToast('Could not move note to Trash.');
  }
}

els.trashBtn.addEventListener('click', () => {
  renderTrash();
  els.trashPanel.classList.add('open');
  els.trashBackdrop.classList.add('show');
});

function closeTrash() {
  els.trashPanel.classList.remove('open');
  els.trashBackdrop.classList.remove('show');
}
els.closeTrashBtn.addEventListener('click', closeTrash);
els.trashBackdrop.addEventListener('click', closeTrash);

async function renderTrash() {
  els.trashList.innerHTML = '';
  const trashDir = await Storage.getTrashDir(state.dirHandle, false);
  const files = trashDir ? await Storage.listNoteFiles(trashDir) : [];
  const items = files
    .map((f) => parseNoteFile(f.filename, f.content))
    .sort((a, b) => new Date(b.deletedAt || b.updated) - new Date(a.deletedAt || a.updated));

  els.emptyTrashBtn.style.display = items.length ? '' : 'none';

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'trash-empty';
    empty.textContent = 'Trash is empty.';
    els.trashList.appendChild(empty);
    return;
  }

  for (const note of items) {
    const item = document.createElement('div');
    item.className = 'trash-item';

    const title = document.createElement('div');
    title.className = 'trash-item-title';
    title.textContent = note.secret ? 'Secret note' : (note.title || 'Untitled');

    const date = document.createElement('div');
    date.className = 'trash-item-date';
    date.textContent = note.deletedAt ? `Deleted ${formatDate(note.deletedAt)}` : 'Deleted';

    const actions = document.createElement('div');
    actions.className = 'trash-item-actions';

    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'btn btn-ghost';
    restoreBtn.textContent = 'Restore';
    restoreBtn.addEventListener('click', () => restoreNote(note));

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'btn btn-ghost btn-danger';
    deleteBtn.textContent = 'Delete Forever';
    deleteBtn.addEventListener('click', () => permanentlyDeleteTrashItem(note));

    actions.append(restoreBtn, deleteBtn);
    item.append(title, date, actions);
    els.trashList.appendChild(item);
  }
}

async function restoreNote(note) {
  const trashDir = await Storage.getTrashDir(state.dirHandle, false);
  if (!trashDir) return;
  note.deletedAt = null;
  try {
    await Storage.writeTextFile(state.dirHandle, note.filename, serializeNote(note));
    await Storage.deleteNoteFile(trashDir, note.filename);
  } catch {
    showToast('Could not restore note.');
    return;
  }
  await reloadNotes();
  renderTrash();
  showToast('Note restored');
}

function permanentlyDeleteTrashItem(note) {
  confirmModal(
    'Delete permanently?',
    `"${note.title || 'Untitled'}" will be permanently deleted. This cannot be undone.`,
    async () => {
      const trashDir = await Storage.getTrashDir(state.dirHandle, false);
      if (trashDir) await Storage.deleteNoteFile(trashDir, note.filename);
      renderTrash();
      showToast('Permanently deleted');
    },
    'Delete Forever'
  );
}

els.emptyTrashBtn.addEventListener('click', () => {
  confirmModal(
    'Empty Trash?',
    'All notes in Trash will be permanently deleted. This cannot be undone.',
    async () => {
      const trashDir = await Storage.getTrashDir(state.dirHandle, false);
      if (trashDir) {
        const files = await Storage.listNoteFiles(trashDir);
        for (const f of files) {
          await Storage.deleteNoteFile(trashDir, f.filename);
        }
      }
      renderTrash();
      showToast('Trash emptied');
    },
    'Empty Trash'
  );
});

function confirmModal(title, message, onConfirm, confirmLabel) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal-box">
      <h3>${title}</h3>
      <p>${message}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-action="cancel">Cancel</button>
        <button class="btn btn-danger" data-action="confirm">${confirmLabel || 'Delete'}</button>
      </div>
    </div>
  `;
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.dataset.action === 'cancel') {
      overlay.remove();
    } else if (e.target.dataset.action === 'confirm') {
      overlay.remove();
      onConfirm();
    }
  });
  document.body.appendChild(overlay);
}

// Save before the tab closes.
window.addEventListener('beforeunload', () => {
  if (state.saveTimer) saveCurrentNote();
});

boot();
