// The Trash panel: notes moved to the `.trash` subfolder, which can be
// restored or deleted for good.
import { appState } from '../state.js';
import { getDisplayTitle, formatNoteDate } from '../model/note.js';
import {
  loadTrashedNotes,
  restoreTrashedNote,
  deleteTrashedNote,
  emptyTrash,
} from '../model/note-repository.js';
import { reloadNotes } from '../actions.js';
import { createElement, createButton } from './dom.js';
import { createSidePanel } from './side-panel.js';
import { showConfirmDialog } from './modals.js';
import { showToast } from './toast.js';

const elements = {
  openButton: document.getElementById('open-trash-button'),
  closeButton: document.getElementById('close-trash-button'),
  panel: document.getElementById('trash-panel'),
  backdrop: document.getElementById('trash-backdrop'),
  emptyTrashButton: document.getElementById('empty-trash-button'),
  trashList: document.getElementById('trash-list'),
};

const sidePanel = createSidePanel({ panelElement: elements.panel, backdropElement: elements.backdrop });

export const isTrashPanelOpen = sidePanel.isOpen;
export const closeTrashPanel = sidePanel.close;

// Each render reads the folder asynchronously; only the latest one may
// fill the list, or two quick renders would show every item twice.
let latestRenderId = 0;

export function initTrashPanel() {
  elements.openButton.addEventListener('click', () => {
    renderTrash();
    sidePanel.open();
  });
  elements.closeButton.addEventListener('click', sidePanel.close);
  elements.emptyTrashButton.addEventListener('click', confirmEmptyTrash);
}

// Secret notes keep their title hidden here too.
function getTrashTitle(note) {
  return note.secret ? 'Secret note' : getDisplayTitle(note);
}

async function renderTrash() {
  const renderId = ++latestRenderId;
  let trashedNotes;
  try {
    trashedNotes = await loadTrashedNotes(appState.directoryHandle);
  } catch {
    trashedNotes = null;
  }
  if (renderId !== latestRenderId) return;

  elements.emptyTrashButton.classList.toggle('hidden', !trashedNotes?.length);
  if (!trashedNotes) {
    elements.trashList.replaceChildren(createElement('div', { className: 'trash-empty', text: 'Could not read the Trash folder.' }));
    return;
  }
  if (trashedNotes.length === 0) {
    elements.trashList.replaceChildren(createElement('div', { className: 'trash-empty', text: 'Trash is empty.' }));
    return;
  }
  elements.trashList.replaceChildren(...trashedNotes.map(createTrashItem));
}

function createTrashItem(note) {
  const deletedText = note.deletedAt ? `Deleted ${formatNoteDate(note.deletedAt)}` : 'Deleted';
  return createElement('div', { className: 'trash-item' }, [
    createElement('div', { className: 'trash-item-title', text: getTrashTitle(note) }),
    createElement('div', { className: 'trash-item-date', text: deletedText }),
    createElement('div', { className: 'trash-item-actions' }, [
      createButton('Restore', 'button button-ghost', () => restoreNote(note)),
      createButton('Delete Forever', 'button button-ghost button-danger', () => confirmPermanentDelete(note)),
    ]),
  ]);
}

async function restoreNote(note) {
  try {
    await restoreTrashedNote(appState.directoryHandle, note);
    await reloadNotes();
  } catch {
    showToast('Could not restore note.');
    return;
  }
  renderTrash();
  showToast('Note restored');
}

async function confirmPermanentDelete(note) {
  const isConfirmed = await showConfirmDialog({
    title: 'Delete permanently?',
    message: `"${getTrashTitle(note)}" will be permanently deleted. This cannot be undone.`,
    confirmLabel: 'Delete Forever',
  });
  if (!isConfirmed) return;
  try {
    await deleteTrashedNote(appState.directoryHandle, note);
    showToast('Permanently deleted');
  } catch {
    showToast('Could not delete note.');
  }
  renderTrash();
}

async function confirmEmptyTrash() {
  const isConfirmed = await showConfirmDialog({
    title: 'Empty Trash?',
    message: 'All notes in Trash will be permanently deleted. This cannot be undone.',
    confirmLabel: 'Empty Trash',
  });
  if (!isConfirmed) return;
  try {
    await emptyTrash(appState.directoryHandle);
    showToast('Trash emptied');
  } catch {
    showToast('Could not empty Trash.');
  }
  renderTrash();
}
