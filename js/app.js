// Entry point: connects the notes folder, wires the UI modules together
// and switches between the welcome screen and the app.
import { appState, onNotesChanged } from './state.js';
import {
  isFileSystemAccessSupported,
  pickDirectory,
  hasReadWritePermission,
} from './storage/folder-storage.js';
import { loadSavedDirectoryHandle, saveDirectoryHandle } from './storage/directory-handle-store.js';
import { loadSettings } from './model/settings.js';
import { loadNotes } from './model/note-repository.js';
import { applyTheme, applyFontSize } from './model/appearance.js';
import {
  initEditorPanel,
  openNote,
  closeEditor,
  createAndOpenNote,
  flushPendingSave,
  isEditorOpen,
  refreshEditorToolbar,
} from './editor/editor-panel.js';
import { initGallery, renderGallery } from './gallery/gallery-view.js';
import { initSidebar, renderSidebar, setWorkspaceName, clearFilters } from './ui/sidebar.js';
import { initSettingsPanel, isSettingsPanelOpen, closeSettingsPanel } from './ui/settings-panel.js';
import { initTrashPanel, isTrashPanelOpen, closeTrashPanel } from './ui/trash-panel.js';
import { initInfoDialogs } from './ui/info-dialogs.js';
import { showToast } from './ui/toast.js';

const elements = {
  welcomeScreen: document.getElementById('welcome'),
  appShell: document.getElementById('app'),
  pickFolderButton: document.getElementById('pick-folder-button'),
  reconnectWrapper: document.getElementById('reconnect-wrapper'),
  reconnectButton: document.getElementById('reconnect-button'),
  unsupportedMessage: document.getElementById('unsupported-message'),
  switchFolderButton: document.getElementById('switch-folder-button'),
};

// The folder remembered from the last visit. Kept here so the Reconnect
// click can ask for permission at once, while the click still counts as a
// user action.
let savedDirectoryHandle = null;

function refreshNoteViews() {
  renderSidebar();
  renderGallery(appState.notes);
  refreshEditorToolbar();
}

function showWelcomeScreen() {
  elements.appShell.classList.add('hidden');
  elements.welcomeScreen.classList.remove('hidden');
  elements.reconnectWrapper.classList.toggle('hidden', !savedDirectoryHandle);
}

function showAppShell() {
  elements.welcomeScreen.classList.add('hidden');
  elements.appShell.classList.remove('hidden');
}

// Loads a folder's settings and notes, then shows the app. Nothing in the
// app state changes unless the whole folder loads.
async function openFolder(directoryHandle) {
  let settings;
  let notes;
  try {
    settings = await loadSettings(directoryHandle);
    notes = await loadNotes(directoryHandle);
  } catch {
    showToast('Could not read that folder.');
    return false;
  }

  await closeEditor();
  closeSettingsPanel();
  closeTrashPanel();
  Object.assign(appState, { directoryHandle, settings, notes, activeNoteId: null });
  clearFilters();
  applyTheme(settings.theme);
  applyFontSize(settings.fontSize);
  setWorkspaceName(directoryHandle.name);
  // The app must be visible before rendering, so the gallery can measure
  // its canvas.
  showAppShell();
  refreshNoteViews();
  return true;
}

async function chooseFolder() {
  let directoryHandle;
  try {
    directoryHandle = await pickDirectory();
  } catch (error) {
    if (error.name !== 'AbortError') showToast('Could not open that folder.');
    return;
  }
  if (await openFolder(directoryHandle)) {
    savedDirectoryHandle = directoryHandle;
    await saveDirectoryHandle(directoryHandle);
  }
}

async function reconnectSavedFolder() {
  if (!savedDirectoryHandle) return;
  let isGranted = false;
  try {
    isGranted = await hasReadWritePermission(savedDirectoryHandle, { request: true });
  } catch {
    isGranted = false;
  }
  if (isGranted) {
    await openFolder(savedDirectoryHandle);
  } else {
    showToast('Permission denied for that folder.');
  }
}

async function switchFolder() {
  // Saves pending edits first: the folder picker can stay open for a while.
  await flushPendingSave();
  await chooseFolder();
}

async function returnToWelcomeScreen() {
  await closeEditor();
  Object.assign(appState, { directoryHandle: null, settings: null, notes: [], activeNoteId: null });
  clearFilters();
  refreshNoteViews();
  showWelcomeScreen();
}

// Escape closes the topmost layer: the Settings or Trash panel, then the
// editor. Open modals catch Escape first (see ui/modals.js).
function handleEscapeKey(event) {
  if (event.key !== 'Escape') return;
  if (isSettingsPanelOpen()) closeSettingsPanel();
  else if (isTrashPanelOpen()) closeTrashPanel();
  else if (isEditorOpen()) closeEditor();
}

async function boot() {
  if (!isFileSystemAccessSupported()) {
    elements.unsupportedMessage.classList.remove('hidden');
    elements.pickFolderButton.disabled = true;
    return;
  }

  savedDirectoryHandle = await loadSavedDirectoryHandle();
  if (!savedDirectoryHandle) return;

  let isGranted = false;
  try {
    isGranted = await hasReadWritePermission(savedDirectoryHandle);
  } catch {
    isGranted = false;
  }
  if (!isGranted || !(await openFolder(savedDirectoryHandle))) showWelcomeScreen();
}

initInfoDialogs();
initGallery({
  linesSvg: document.getElementById('gallery-lines'),
  cardsContainer: document.getElementById('gallery-cards'),
  emptyState: document.getElementById('gallery-empty'),
  onOpenNote: openNote,
});
initSidebar({ onOpenNote: openNote, onCreateNote: createAndOpenNote });
initEditorPanel();
initSettingsPanel({ onBackToWelcome: returnToWelcomeScreen });
initTrashPanel();
onNotesChanged(refreshNoteViews);

elements.pickFolderButton.addEventListener('click', chooseFolder);
elements.reconnectButton.addEventListener('click', reconnectSavedFolder);
elements.switchFolderButton.addEventListener('click', switchFolder);
document.addEventListener('keydown', handleEscapeKey);

// Saves pending edits when the tab is hidden or closed. Writing to disk is
// asynchronous, so the hidden-tab save is the one that reliably finishes.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPendingSave();
});
window.addEventListener('beforeunload', () => {
  flushPendingSave();
});

boot();
