// The welcome screen's "How It Works" and "Versions" dialogs. The version
// history is read from version.txt, in this format:
//
//   v0.1 - 17 Aug 2026
//   - First change
//   - Second change
import { createElement } from './dom.js';
import { registerOpenModal } from './modals.js';

const VERSION_HEADER_PATTERN = /^v(\d+(?:\.\d+)*)(?:\s*[—-]+\s*(.*))?$/i;

function createStaticDialog(overlay, { onOpen } = {}) {
  let unregister = null;

  const close = () => {
    overlay.classList.add('hidden');
    unregister?.();
    unregister = null;
  };
  const open = () => {
    if (unregister) return;
    overlay.classList.remove('hidden');
    unregister = registerOpenModal(close);
    onOpen?.();
  };

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  for (const closeButton of overlay.querySelectorAll('[data-close-dialog]')) {
    closeButton.addEventListener('click', close);
  }
  return { open };
}

function parseVersionHistory(text) {
  const versions = [];
  let currentVersion = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const headerMatch = line.match(VERSION_HEADER_PATTERN);
    if (headerMatch) {
      currentVersion = { version: `v${headerMatch[1]}`, date: (headerMatch[2] || '').trim(), changes: [] };
      versions.push(currentVersion);
    } else if (currentVersion && line.startsWith('-')) {
      currentVersion.changes.push(line.replace(/^-\s*/, ''));
    }
  }
  return versions;
}

function createStatusMessage(text) {
  return createElement('div', { className: 'versions-status', text });
}

function createVersionEntry({ version, date, changes }) {
  const heading = createElement('div', { className: 'versions-version', text: version }, [
    date ? createElement('span', { className: 'versions-date', text: date }) : null,
  ]);
  const changeList = changes.length
    ? createElement('ul', { className: 'versions-list' }, changes.map((change) => createElement('li', { text: change })))
    : createStatusMessage('No changes listed.');
  return createElement('div', { className: 'versions-entry' }, [heading, changeList]);
}

async function loadVersionHistory(container) {
  container.replaceChildren(createStatusMessage('Loading...'));
  try {
    const response = await fetch('version.txt', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const versions = parseVersionHistory(await response.text());
    container.replaceChildren(
      ...(versions.length ? versions.map(createVersionEntry) : [createStatusMessage('No version info found.')])
    );
  } catch {
    container.replaceChildren(createStatusMessage('Could not load version.txt'));
  }
}

export function initInfoDialogs() {
  const versionsBody = document.getElementById('versions-body');
  const tutorialDialog = createStaticDialog(document.getElementById('tutorial-overlay'));
  const versionsDialog = createStaticDialog(document.getElementById('versions-overlay'), {
    onOpen: () => loadVersionHistory(versionsBody),
  });
  document.getElementById('open-tutorial-button').addEventListener('click', tutorialDialog.open);
  document.getElementById('open-versions-button').addEventListener('click', versionsDialog.open);
}
