// Modal dialogs. Open modals form a stack: Escape cancels the topmost one
// and never reaches the panels underneath.
import { createElement, createButton } from './dom.js';

const openModals = [];

document.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Escape' || openModals.length === 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openModals[openModals.length - 1].onEscape();
  },
  true
);

// Registers an open modal so Escape cancels it. Returns the function that
// unregisters it once the modal closes.
export function registerOpenModal(onEscape) {
  const entry = { onEscape };
  openModals.push(entry);
  return () => {
    const index = openModals.indexOf(entry);
    if (index !== -1) openModals.splice(index, 1);
  };
}

// Builds and shows a modal box: a title, an optional message, any extra
// content and a row of action buttons. `onCancel` runs on Escape and on a
// click outside the box. Returns a function that closes the modal.
export function openModal({ title, message, content = [], actions = [], actionsClassName = 'modal-actions', onCancel }) {
  const overlay = createElement('div', { className: 'modal-overlay' });
  const box = createElement('div', { className: 'modal-box' }, [
    createElement('h3', { text: title }),
    message ? createElement('p', { text: message }) : null,
    ...content,
    createElement('div', { className: actionsClassName }, actions),
  ]);
  overlay.append(box);

  let isClosed = false;
  const unregister = registerOpenModal(onCancel);
  const close = () => {
    if (isClosed) return;
    isClosed = true;
    unregister();
    overlay.remove();
  };

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) onCancel();
  });
  document.body.append(overlay);
  return close;
}

// Asks the user to confirm an action. Resolves with true on confirm, false
// on cancel. Focus starts on Cancel, so Enter never confirms by accident.
export function showConfirmDialog({ title, message, confirmLabel = 'Delete' }) {
  return new Promise((resolve) => {
    const finish = (isConfirmed) => {
      closeModal();
      resolve(isConfirmed);
    };
    const cancelButton = createButton('Cancel', 'button button-ghost', () => finish(false));
    const confirmButton = createButton(confirmLabel, 'button button-danger', () => finish(true));
    const closeModal = openModal({
      title,
      message,
      actions: [cancelButton, confirmButton],
      onCancel: () => finish(false),
    });
    cancelButton.focus();
  });
}
