// The note editor panel: opens beside the gallery or full screen and
// holds the title, tags, toolbar buttons and the rich-text editor. Edits
// are saved automatically a moment after the user stops typing.
import { appState, findNote, getActiveNote, notifyNotesChanged } from '../state.js';
import { createNote, parseTags, getDisplayTitle } from '../model/note.js';
import { writeNote, moveNoteToTrash } from '../model/note-repository.js';
import { hasPin, setPin } from '../model/pin.js';
import { saveCurrentSettings, saveNoteMetadata, toggleNotePinned } from '../actions.js';
import { initRichTextEditor, setEditorMarkdown, getEditorMarkdown } from './rich-text-editor.js';
import { promptForPin, promptForNewPin } from '../ui/pin-dialogs.js';
import { showConfirmDialog } from '../ui/modals.js';
import { showToast } from '../ui/toast.js';
import { createElement, createButton } from '../ui/dom.js';

const AUTOSAVE_DELAY_MILLISECONDS = 600;

const PanelMode = Object.freeze({ CLOSED: 'closed', SIDE: 'side', FULL: 'full' });

const elements = {
  backdrop: document.getElementById('editor-backdrop'),
  panel: document.getElementById('editor-panel'),
  saveIndicator: document.getElementById('save-indicator'),
  pinToggleButton: document.getElementById('pin-toggle-button'),
  secretToggleButton: document.getElementById('secret-toggle-button'),
  deleteNoteButton: document.getElementById('delete-note-button'),
  expandButton: document.getElementById('expand-editor-button'),
  closeButton: document.getElementById('close-editor-button'),
  formatToolbar: document.getElementById('format-toolbar'),
  titleInput: document.getElementById('note-title'),
  tagsRow: document.getElementById('note-tags-row'),
  tagInput: document.getElementById('tag-input'),
  content: document.getElementById('note-content'),
};

let panelMode = PanelMode.CLOSED;
let autosaveTimer = null;
let hasUnsavedChanges = false;

export function initEditorPanel() {
  initRichTextEditor({
    editor: elements.content,
    toolbar: elements.formatToolbar,
    onChange: handleContentChange,
  });

  elements.titleInput.addEventListener('input', handleTitleInput);
  elements.tagInput.addEventListener('keydown', handleTagInputKeydown);
  elements.pinToggleButton.addEventListener('click', () => {
    const note = getActiveNote();
    if (note) toggleNotePinned(note);
  });
  elements.secretToggleButton.addEventListener('click', toggleActiveNoteSecret);
  elements.deleteNoteButton.addEventListener('click', moveActiveNoteToTrash);
  elements.expandButton.addEventListener('click', () => {
    showPanel(panelMode === PanelMode.FULL ? PanelMode.SIDE : PanelMode.FULL);
  });
  elements.closeButton.addEventListener('click', closeEditor);
  elements.backdrop.addEventListener('click', closeEditor);
}

export function isEditorOpen() {
  return panelMode !== PanelMode.CLOSED;
}

// ---------- Opening and closing ----------

function showPanel(mode) {
  panelMode = mode;
  elements.panel.classList.toggle('open', mode !== PanelMode.CLOSED);
  elements.panel.classList.toggle('full', mode === PanelMode.FULL);
  elements.backdrop.classList.toggle('show', mode === PanelMode.SIDE);
  elements.expandButton.title = mode === PanelMode.FULL ? 'Exit full screen' : 'Full screen';
}

function hidePanel() {
  showPanel(PanelMode.CLOSED);
  appState.activeNoteId = null;
  notifyNotesChanged();
}

export async function openNote(noteId) {
  const note = findNote(noteId);
  if (!note) return;
  if (noteId === appState.activeNoteId && isEditorOpen()) return;
  if (note.secret && hasPin(appState.settings) && !(await promptForPin())) return;

  await flushPendingSave();
  appState.activeNoteId = noteId;
  elements.titleInput.value = note.title;
  setEditorMarkdown(note.content);
  renderTagPills(note);
  refreshEditorToolbar();
  setSaveIndicator('Saved');
  showPanel(panelMode === PanelMode.FULL ? PanelMode.FULL : PanelMode.SIDE);
  notifyNotesChanged();
}

export async function closeEditor() {
  await flushPendingSave();
  if (isEditorOpen()) hidePanel();
}

export async function createAndOpenNote() {
  if (!appState.directoryHandle) return;
  await flushPendingSave();
  const note = createNote();
  try {
    await writeNote(appState.directoryHandle, note);
  } catch {
    showToast('Could not create note file.');
    return;
  }
  appState.notes.unshift(note);
  await openNote(note.id);
  elements.titleInput.focus();
}

// Shows the active note's pinned and secret state on the toolbar buttons.
export function refreshEditorToolbar() {
  const note = getActiveNote();
  if (!note) return;
  elements.pinToggleButton.classList.toggle('active', note.pinned);
  elements.pinToggleButton.title = note.pinned ? 'Unpin note' : 'Pin note';
  elements.secretToggleButton.classList.toggle('active', note.secret);
  elements.secretToggleButton.title = note.secret ? 'Remove secret' : 'Mark as secret';
}

// ---------- Title and tags ----------

function handleTitleInput() {
  const note = getActiveNote();
  if (!note) return;
  note.title = elements.titleInput.value;
  scheduleAutosave();
}

function handleContentChange() {
  const note = getActiveNote();
  if (!note) return;
  note.content = getEditorMarkdown();
  scheduleAutosave();
}

function updateTags(note, tags) {
  note.tags = tags;
  renderTagPills(note);
  notifyNotesChanged();
  scheduleAutosave();
}

function renderTagPills(note) {
  for (const pill of elements.tagsRow.querySelectorAll('.note-tag-pill')) pill.remove();
  for (const tag of note.tags) {
    const removeButton = createButton('×', '', () => {
      updateTags(note, note.tags.filter((existingTag) => existingTag !== tag));
    });
    removeButton.title = 'Remove tag';
    const pill = createElement('span', { className: 'note-tag-pill' }, [
      createElement('span', { text: tag }),
      removeButton,
    ]);
    elements.tagsRow.insertBefore(pill, elements.tagInput);
  }
}

// Enter adds the typed tag; Backspace in the empty field removes the last
// one. Tags are stored comma-separated, so "a, b" adds two tags.
function handleTagInputKeydown(event) {
  const note = getActiveNote();
  if (!note) return;

  if (event.key === 'Enter') {
    event.preventDefault();
    const newTags = parseTags(elements.tagInput.value).filter((tag) => !note.tags.includes(tag));
    elements.tagInput.value = '';
    if (newTags.length) updateTags(note, [...note.tags, ...new Set(newTags)]);
  } else if (event.key === 'Backspace' && elements.tagInput.value === '' && note.tags.length) {
    updateTags(note, note.tags.slice(0, -1));
  }
}

// ---------- Secret and trash ----------

async function toggleActiveNoteSecret() {
  const note = getActiveNote();
  if (!note) return;

  if (!note.secret && !hasPin(appState.settings)) {
    const pin = await promptForNewPin('Set a PIN to protect secret notes');
    if (!pin) return;
    await setPin(appState.settings, pin);
    if (!(await saveCurrentSettings())) return;
  }

  note.secret = !note.secret;
  showToast(note.secret ? 'Note marked secret' : 'Note is no longer secret');
  notifyNotesChanged();
  await saveNoteMetadata(note);
}

async function moveActiveNoteToTrash() {
  const note = getActiveNote();
  if (!note) return;
  const displayTitle = note.secret ? 'This secret note' : `"${getDisplayTitle(note)}"`;
  const isConfirmed = await showConfirmDialog({
    title: 'Move this note to Trash?',
    message: `${displayTitle} will be moved to Trash. You can restore it from there later.`,
    confirmLabel: 'Move to Trash',
  });
  if (!isConfirmed) return;

  // The trashed copy is written from memory, so pending edits go with it.
  cancelAutosave();
  try {
    await moveNoteToTrash(appState.directoryHandle, note);
  } catch {
    showToast('Could not move note to Trash.');
    return;
  }
  appState.notes = appState.notes.filter((existingNote) => existingNote.id !== note.id);
  hidePanel();
  showToast('Moved to Trash');
}

// ---------- Autosave ----------

function setSaveIndicator(text) {
  elements.saveIndicator.textContent = text;
}

function scheduleAutosave() {
  hasUnsavedChanges = true;
  setSaveIndicator('Editing...');
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveActiveNote, AUTOSAVE_DELAY_MILLISECONDS);
}

function cancelAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  hasUnsavedChanges = false;
}

// Saves right away if there are unsaved edits. Opening and closing a note
// without editing it does not rewrite the file or change its date.
export async function flushPendingSave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  if (hasUnsavedChanges) await saveActiveNote();
}

async function saveActiveNote() {
  autosaveTimer = null;
  hasUnsavedChanges = false;
  const note = getActiveNote();
  if (!note || !appState.directoryHandle) return;

  note.updated = new Date().toISOString();
  try {
    await writeNote(appState.directoryHandle, note);
    // Typing during the write already scheduled the next save.
    if (!hasUnsavedChanges) setSaveIndicator('Saved');
    notifyNotesChanged();
  } catch {
    hasUnsavedChanges = true;
    setSaveIndicator('Save failed');
    showToast('Could not save note to disk.');
  }
}
