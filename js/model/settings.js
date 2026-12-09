// Per-folder settings, stored as `.notd.json` inside the notes folder so
// preferences travel with the notes instead of living in the browser.
import { readTextFile, writeTextFile } from '../storage/folder-storage.js';
import {
  DEFAULT_THEME_ID,
  DEFAULT_FONT_SIZE_ID,
  normalizeThemeId,
  normalizeFontSizeId,
} from './appearance.js';
import { isStoredPin } from './pin.js';

const SETTINGS_FILE_NAME = '.notd.json';
const SORT_ORDERS = ['updated', 'created', 'title'];
const DEFAULT_SORT_ORDER = 'updated';

export function createDefaultSettings() {
  return {
    theme: DEFAULT_THEME_ID,
    fontSize: DEFAULT_FONT_SIZE_ID,
    sortBy: DEFAULT_SORT_ORDER,
    pin: null, // { hash, salt }, both hexadecimal strings
  };
}

// Fills in missing or invalid values. Unknown keys are kept, so settings
// written by a newer version are not thrown away.
function normalizeSettings(storedSettings) {
  if (!storedSettings || typeof storedSettings !== 'object' || Array.isArray(storedSettings)) {
    return createDefaultSettings();
  }
  return {
    ...storedSettings,
    theme: normalizeThemeId(storedSettings.theme),
    fontSize: normalizeFontSizeId(storedSettings.fontSize),
    sortBy: SORT_ORDERS.includes(storedSettings.sortBy) ? storedSettings.sortBy : DEFAULT_SORT_ORDER,
    pin: isStoredPin(storedSettings.pin) ? storedSettings.pin : null,
  };
}

export async function loadSettings(directoryHandle) {
  const rawText = await readTextFile(directoryHandle, SETTINGS_FILE_NAME);
  if (!rawText) return createDefaultSettings();
  try {
    return normalizeSettings(JSON.parse(rawText));
  } catch {
    return createDefaultSettings();
  }
}

export function saveSettings(directoryHandle, settings) {
  return writeTextFile(directoryHandle, SETTINGS_FILE_NAME, JSON.stringify(settings, null, 2));
}
