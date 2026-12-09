// The sidebar: new-note button, search, tag filter chips, sort menu and
// the note list.
import { appState, resetFilters } from '../state.js';
import { getDisplayTitle, getNoteSnippet, formatNoteDate, getNoteComparator } from '../model/note.js';
import { saveCurrentSettings, toggleNotePinned } from '../actions.js';
import { createElement } from './dom.js';
import { getIconMarkup } from './icons.js';

const MAX_TAGS_PER_ITEM = 2;

const elements = {
  workspaceName: document.getElementById('workspace-name'),
  newNoteButton: document.getElementById('new-note-button'),
  searchInput: document.getElementById('search-input'),
  tagFilter: document.getElementById('tag-filter'),
  sortButton: document.getElementById('sort-button'),
  sortLabel: document.getElementById('sort-label'),
  sortMenu: document.getElementById('sort-menu'),
  sortOptions: document.querySelectorAll('#sort-menu .sort-option'),
  noteList: document.getElementById('note-list'),
  noteCount: document.getElementById('note-count'),
};

let openNote = () => {};

export function initSidebar({ onOpenNote, onCreateNote }) {
  openNote = onOpenNote;

  elements.newNoteButton.addEventListener('click', () => {
    clearFilters();
    onCreateNote();
  });

  elements.searchInput.addEventListener('input', () => {
    appState.searchQuery = elements.searchInput.value;
    renderNoteList();
  });

  elements.sortButton.addEventListener('click', (event) => {
    event.stopPropagation();
    elements.sortMenu.classList.toggle('hidden');
  });
  document.addEventListener('click', closeSortMenu);
  for (const option of elements.sortOptions) {
    option.addEventListener('click', () => selectSortOrder(option.dataset.sort));
  }
}

export function setWorkspaceName(name) {
  elements.workspaceName.textContent = name;
}

export function clearFilters() {
  resetFilters();
  elements.searchInput.value = '';
}

export function renderSidebar() {
  renderTagFilter();
  renderNoteList();
  updateSortMenu();
}

// ---------- Sort menu ----------

function closeSortMenu() {
  elements.sortMenu.classList.add('hidden');
}

async function selectSortOrder(sortOrder) {
  closeSortMenu();
  if (!appState.settings) return;
  appState.settings.sortBy = sortOrder;
  updateSortMenu();
  renderNoteList();
  await saveCurrentSettings();
}

function updateSortMenu() {
  const sortOrder = appState.settings?.sortBy || 'updated';
  for (const option of elements.sortOptions) {
    const isSelected = option.dataset.sort === sortOrder;
    option.classList.toggle('active', isSelected);
    if (isSelected) elements.sortLabel.textContent = option.textContent;
  }
}

// ---------- Tag filter ----------

function renderTagFilter() {
  // Tags of secret notes are left out, so they reveal nothing about them.
  const tags = new Set();
  for (const note of appState.notes) {
    if (!note.secret) note.tags.forEach((tag) => tags.add(tag));
  }
  // A filter on a tag that no longer exists would hide every note with no
  // chip left to clear it.
  if (appState.activeTag && !tags.has(appState.activeTag)) appState.activeTag = null;

  elements.tagFilter.replaceChildren();
  for (const tag of Array.from(tags).sort()) {
    const chip = createElement('button', {
      className: 'tag-chip' + (tag === appState.activeTag ? ' active' : ''),
      text: tag,
      type: 'button',
    });
    chip.addEventListener('click', () => {
      appState.activeTag = appState.activeTag === tag ? null : tag;
      renderTagFilter();
      renderNoteList();
    });
    elements.tagFilter.append(chip);
  }
}

// ---------- Note list ----------

// Secret notes are listed (as a locked row) only while no search or tag
// filter is active, so a search never matches their hidden content.
function getVisibleNotes() {
  const query = appState.searchQuery.trim().toLowerCase();
  const isFiltering = Boolean(query || appState.activeTag);
  return appState.notes.filter((note) => {
    if (note.secret) return !isFiltering;
    if (appState.activeTag && !note.tags.includes(appState.activeTag)) return false;
    if (!query) return true;
    return note.title.toLowerCase().includes(query) || note.content.toLowerCase().includes(query);
  });
}

function renderNoteList() {
  const noteCount = appState.notes.length;
  elements.noteCount.textContent = `${noteCount} note${noteCount === 1 ? '' : 's'}`;
  elements.noteList.replaceChildren();

  const visibleNotes = getVisibleNotes();
  if (visibleNotes.length === 0) {
    const message = noteCount === 0 ? 'No notes yet. Create your first one.' : 'No notes match your search.';
    elements.noteList.append(createElement('div', { className: 'empty-list', text: message }));
    return;
  }

  const compareNotes = getNoteComparator(appState.settings?.sortBy);
  const pinnedNotes = visibleNotes.filter((note) => note.pinned).sort(compareNotes);
  const otherNotes = visibleNotes.filter((note) => !note.pinned).sort(compareNotes);
  const showSectionLabels = pinnedNotes.length > 0 && otherNotes.length > 0;

  if (showSectionLabels) elements.noteList.append(createSectionLabel('Pinned'));
  elements.noteList.append(...pinnedNotes.map(createNoteItem));
  if (showSectionLabels) elements.noteList.append(createSectionLabel('Notes'));
  elements.noteList.append(...otherNotes.map(createNoteItem));
}

function createSectionLabel(text) {
  return createElement('div', { className: 'list-section-label', text });
}

function createSecretRow(note) {
  return createElement('div', { className: 'note-item-secret', trustedHtml: getIconMarkup('lock') }, [
    createElement('span', { text: getDisplayTitle(note) }),
  ]);
}

function createNoteSummary(note) {
  const meta = createElement('div', { className: 'note-item-meta' }, [
    createElement('span', { className: 'note-item-date', text: formatNoteDate(note.updated) }),
  ]);
  if (note.tags.length) {
    const tagChips = note.tags
      .slice(0, MAX_TAGS_PER_ITEM)
      .map((tag) => createElement('span', { className: 'note-item-tag', text: tag }));
    meta.append(createElement('div', { className: 'note-item-tags' }, tagChips));
  }
  return [
    createElement('div', {
      className: 'note-item-title' + (note.title ? '' : ' untitled'),
      text: getDisplayTitle(note),
    }),
    createElement('div', { className: 'note-item-snippet', text: getNoteSnippet(note) }),
    meta,
  ];
}

function createPinButton(note) {
  const button = createElement('button', {
    className: 'note-item-pin-button' + (note.pinned ? ' pinned' : ''),
    title: note.pinned ? 'Unpin' : 'Pin to top',
    type: 'button',
    trustedHtml: getIconMarkup('pin'),
  });
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleNotePinned(note);
  });
  return button;
}

function createNoteItem(note) {
  const item = createElement('div', {
    className: 'note-item' + (note.id === appState.activeNoteId ? ' active' : ''),
  });
  if (note.secret) {
    item.append(createSecretRow(note));
  } else {
    item.append(...createNoteSummary(note));
  }
  item.append(createPinButton(note));
  item.addEventListener('click', () => openNote(note.id));
  return item;
}
