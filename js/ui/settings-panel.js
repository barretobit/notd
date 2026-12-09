// The Settings panel: accent theme, font size and the secret-notes PIN.
import { appState } from '../state.js';
import { THEMES, FONT_SIZES, applyTheme, applyFontSize } from '../model/appearance.js';
import { hasPin, setPin, clearPin } from '../model/pin.js';
import { saveCurrentSettings } from '../actions.js';
import { createElement, createButton } from './dom.js';
import { createSidePanel } from './side-panel.js';
import { showConfirmDialog } from './modals.js';
import { promptForPin, promptForNewPin } from './pin-dialogs.js';
import { showToast } from './toast.js';

const elements = {
  openButton: document.getElementById('open-settings-button'),
  closeButton: document.getElementById('close-settings-button'),
  panel: document.getElementById('settings-panel'),
  backdrop: document.getElementById('settings-backdrop'),
  themeGrid: document.getElementById('theme-grid'),
  fontSizeRow: document.getElementById('font-size-row'),
  pinSection: document.getElementById('pin-section'),
  backToWelcomeButton: document.getElementById('back-to-welcome-button'),
};

const sidePanel = createSidePanel({ panelElement: elements.panel, backdropElement: elements.backdrop });

export const isSettingsPanelOpen = sidePanel.isOpen;
export const closeSettingsPanel = sidePanel.close;

export function initSettingsPanel({ onBackToWelcome }) {
  elements.openButton.addEventListener('click', () => {
    renderSettings();
    sidePanel.open();
  });
  elements.closeButton.addEventListener('click', sidePanel.close);
  elements.backToWelcomeButton.addEventListener('click', () => {
    sidePanel.close();
    onBackToWelcome();
  });
}

function renderSettings() {
  renderThemeOptions();
  renderFontSizeOptions();
  renderPinOptions();
}

function renderThemeOptions() {
  const swatches = THEMES.map((theme) => {
    const color = createElement('span', { className: 'theme-swatch-color' });
    color.style.background = theme.accent;
    const swatch = createElement(
      'button',
      {
        className: 'theme-swatch' + (appState.settings.theme === theme.id ? ' active' : ''),
        title: theme.name,
        type: 'button',
      },
      [color, createElement('span', { className: 'theme-swatch-label', text: theme.name })]
    );
    swatch.addEventListener('click', async () => {
      appState.settings.theme = theme.id;
      applyTheme(theme.id);
      renderThemeOptions();
      await saveCurrentSettings();
    });
    return swatch;
  });
  elements.themeGrid.replaceChildren(...swatches);
}

function renderFontSizeOptions() {
  const buttons = FONT_SIZES.map((fontSize) =>
    createButton(
      fontSize.label,
      'font-size-button' + (appState.settings.fontSize === fontSize.id ? ' active' : ''),
      async () => {
        appState.settings.fontSize = fontSize.id;
        applyFontSize(fontSize.id);
        renderFontSizeOptions();
        await saveCurrentSettings();
      }
    )
  );
  elements.fontSizeRow.replaceChildren(...buttons);
}

async function chooseNewPin(dialogTitle, successMessage) {
  const pin = await promptForNewPin(dialogTitle);
  if (!pin) return;
  await setPin(appState.settings, pin);
  if (await saveCurrentSettings()) showToast(successMessage);
  renderPinOptions();
}

async function removePinProtection() {
  const isConfirmed = await showConfirmDialog({
    title: 'Remove PIN protection?',
    message:
      'Secret notes stay marked secret, but anyone with the app open will be able to view them without a PIN.',
    confirmLabel: 'Remove',
  });
  if (!isConfirmed) return;
  clearPin(appState.settings);
  if (await saveCurrentSettings()) showToast('PIN protection removed');
  renderPinOptions();
}

function renderPinOptions() {
  if (!hasPin(appState.settings)) {
    elements.pinSection.replaceChildren(
      createButton('Set a PIN', 'button button-ghost', () => chooseNewPin('Set a PIN', 'PIN set'))
    );
    return;
  }

  const changeButton = createButton('Change PIN', 'button button-ghost', async () => {
    if (await promptForPin()) await chooseNewPin('Set a new PIN', 'PIN updated');
  });
  const removeButton = createButton('Remove PIN protection', 'button button-ghost button-danger', removePinProtection);
  elements.pinSection.replaceChildren(changeButton, removeButton);
}
