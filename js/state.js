// Shared in-memory state of the open folder. Every UI module reads and
// updates this one object, so there is a single source of truth.

export const appState = {
  directoryHandle: null,
  settings: null,
  notes: [],
  activeNoteId: null,
  searchQuery: '',
  activeTag: null,
};

export function findNote(noteId) {
  return appState.notes.find((note) => note.id === noteId) || null;
}

export function getActiveNote() {
  return findNote(appState.activeNoteId);
}

export function resetFilters() {
  appState.searchQuery = '';
  appState.activeTag = null;
}

// Modules that change notes call notifyNotesChanged(); app.js listens and
// re-renders the views that show notes (sidebar and gallery).
const notesChangedListeners = new Set();

export function onNotesChanged(listener) {
  notesChangedListeners.add(listener);
}

export function notifyNotesChanged() {
  for (const listener of notesChangedListeners) listener();
}
