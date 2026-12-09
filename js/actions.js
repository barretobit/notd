// Actions shared by several parts of the UI: each one changes the app
// state, writes the change to disk and tells the user when that fails.
import { appState, notifyNotesChanged } from './state.js';
import { saveSettings } from './model/settings.js';
import { loadNotes, writeNote } from './model/note-repository.js';
import { showToast } from './ui/toast.js';

// Returns true when the settings were written to disk.
export async function saveCurrentSettings() {
  if (!appState.directoryHandle) return false;
  try {
    await saveSettings(appState.directoryHandle, appState.settings);
    return true;
  } catch {
    showToast('Could not save settings to disk.');
    return false;
  }
}

// Writes a note without touching its `updated` date. Used for metadata
// changes such as pinning, which should not move the note to the top of
// the "Last updated" order.
export async function saveNoteMetadata(note) {
  if (!appState.directoryHandle) return false;
  try {
    await writeNote(appState.directoryHandle, note);
    return true;
  } catch {
    showToast('Could not save note to disk.');
    return false;
  }
}

export async function toggleNotePinned(note) {
  note.pinned = !note.pinned;
  notifyNotesChanged();
  await saveNoteMetadata(note);
}

export async function reloadNotes() {
  appState.notes = await loadNotes(appState.directoryHandle);
  notifyNotesChanged();
}
