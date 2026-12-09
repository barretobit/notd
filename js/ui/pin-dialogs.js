// Dialogs that ask for the secret-notes PIN or let the user choose one.
import { appState } from '../state.js';
import { PIN_LENGTH, verifyPin, clearPin } from '../model/pin.js';
import { saveCurrentSettings } from '../actions.js';
import { createElement, createButton } from './dom.js';
import { openModal, showConfirmDialog } from './modals.js';

function createPinInput(placeholder = '') {
  const input = createElement('input', { className: 'pin-input', type: 'password' });
  input.inputMode = 'numeric';
  input.maxLength = PIN_LENGTH;
  input.autocomplete = 'off';
  input.placeholder = placeholder;
  return input;
}

// Keeps only digits, at most PIN_LENGTH of them, so pasted or typed input
// can never be longer or non-numeric. Returns the cleaned value.
function sanitizePinInput(input) {
  const digits = input.value.replace(/\D/g, '').slice(0, PIN_LENGTH);
  if (digits !== input.value) input.value = digits;
  return digits;
}

function isComplete(input) {
  return sanitizePinInput(input).length === PIN_LENGTH;
}

// Resolves with true once the correct PIN is entered, or after the user
// resets the PIN through "Forgot PIN?". Resolves with false on cancel.
export function promptForPin() {
  return new Promise((resolve) => {
    const input = createPinInput();
    const errorMessage = createElement('div', { className: 'pin-error' });
    let isVerifying = false;
    let isFinished = false;

    const finish = (isUnlocked) => {
      if (isFinished) return;
      isFinished = true;
      closeModal();
      resolve(isUnlocked);
    };

    const tryUnlock = async () => {
      if (isVerifying || !isComplete(input)) return;
      isVerifying = true;
      const isCorrect = await verifyPin(appState.settings, input.value);
      isVerifying = false;
      if (isCorrect) {
        finish(true);
        return;
      }
      errorMessage.textContent = 'Incorrect PIN.';
      input.value = '';
      input.focus();
    };

    const resetPin = async () => {
      const isConfirmed = await showConfirmDialog({
        title: 'Reset PIN?',
        message:
          'This removes PIN protection for all secret notes in this folder. They stay marked secret, ' +
          'but they will open without a PIN until you set a new one.',
        confirmLabel: 'Reset',
      });
      if (!isConfirmed) return;
      clearPin(appState.settings);
      await saveCurrentSettings();
      finish(true);
    };

    const forgotButton = createButton('Forgot PIN?', 'pin-forgot', resetPin);
    const cancelButton = createButton('Cancel', 'button button-ghost', () => finish(false));
    const unlockButton = createButton('Unlock', 'button button-primary', tryUnlock);

    const closeModal = openModal({
      title: 'Enter PIN',
      message: `This note is secret. Enter your ${PIN_LENGTH}-digit PIN to open it.`,
      content: [input, errorMessage],
      actionsClassName: 'modal-actions modal-actions-spread',
      actions: [forgotButton, createElement('div', { className: 'modal-actions' }, [cancelButton, unlockButton])],
      onCancel: () => finish(false),
    });

    input.addEventListener('input', () => {
      errorMessage.textContent = '';
      if (isComplete(input)) tryUnlock();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') tryUnlock();
    });
    input.focus();
  });
}

// Resolves with the new PIN once it is entered twice, or null on cancel.
export function promptForNewPin(title) {
  return new Promise((resolve) => {
    const pinInput = createPinInput('New PIN');
    const confirmationInput = createPinInput('Confirm PIN');
    const errorMessage = createElement('div', { className: 'pin-error' });

    const finish = (pin) => {
      closeModal();
      resolve(pin);
    };

    const trySubmit = () => {
      if (!isComplete(pinInput)) {
        errorMessage.textContent = `PIN must be ${PIN_LENGTH} digits.`;
        return;
      }
      if (!isComplete(confirmationInput)) return;
      if (pinInput.value !== confirmationInput.value) {
        errorMessage.textContent = "PINs don't match.";
        confirmationInput.value = '';
        confirmationInput.focus();
        return;
      }
      finish(pinInput.value);
    };

    const closeModal = openModal({
      title,
      message: `Choose a ${PIN_LENGTH}-digit PIN. You'll need it to open any secret note.`,
      content: [pinInput, confirmationInput, errorMessage],
      actions: [
        createButton('Cancel', 'button button-ghost', () => finish(null)),
        createButton('Set PIN', 'button button-primary', trySubmit),
      ],
      onCancel: () => finish(null),
    });

    pinInput.addEventListener('input', () => {
      errorMessage.textContent = '';
      if (isComplete(pinInput)) confirmationInput.focus();
    });
    confirmationInput.addEventListener('input', () => {
      errorMessage.textContent = '';
      if (isComplete(confirmationInput)) trySubmit();
    });
    for (const input of [pinInput, confirmationInput]) {
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') trySubmit();
      });
    }
    pinInput.focus();
  });
}
