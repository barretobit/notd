// Per-vault settings, stored as a small JSON file inside the chosen folder
// so preferences travel with the notes rather than living in browser
// storage. The PIN (used to gate secret notes) is never stored in plain
// text — only a salted SHA-256 hash, computed with the Web Crypto API.
import { Storage } from './storage.js';

const CONFIG_FILENAME = '.notd.json';

// Every theme shares the same neutral near-black background (defined in
// style.css); only the accent color shown here actually changes.
export const THEMES = [
  { id: 'indigo', name: 'Indigo', accent: '#7c8cff' },
  { id: 'violet', name: 'Violet', accent: '#b083ff' },
  { id: 'rose', name: 'Rose', accent: '#ff5fa8' },
  { id: 'crimson', name: 'Crimson', accent: '#f9425a' },
  { id: 'amber', name: 'Amber', accent: '#ffa726' },
  { id: 'gold', name: 'Gold', accent: '#ffd60a' },
  { id: 'emerald', name: 'Emerald', accent: '#2ee6a0' },
  { id: 'teal', name: 'Teal', accent: '#14c9b9' },
  { id: 'slate', name: 'Sky', accent: '#34d0ff' },
  { id: 'graphite', name: 'Graphite', accent: '#c4c9d4' },
  { id: 'coral', name: 'Coral', accent: '#ff6b5b' },
  { id: 'tangerine', name: 'Tangerine', accent: '#ff8c3d' },
  { id: 'lime', name: 'Lime', accent: '#a8e02f' },
  { id: 'mint', name: 'Mint', accent: '#3ddc97' },
  { id: 'jade', name: 'Jade', accent: '#2dd4a7' },
  { id: 'turquoise', name: 'Turquoise', accent: '#22d3c9' },
  { id: 'cyan', name: 'Cyan', accent: '#22e2e2' },
  { id: 'cerulean', name: 'Cerulean', accent: '#3399ff' },
  { id: 'cobalt', name: 'Cobalt', accent: '#4361ee' },
  { id: 'periwinkle', name: 'Periwinkle', accent: '#939bff' },
  { id: 'lavender', name: 'Lavender', accent: '#c8a2ff' },
  { id: 'orchid', name: 'Orchid', accent: '#d770e0' },
  { id: 'magenta', name: 'Magenta', accent: '#ef4bd6' },
  { id: 'fuchsia', name: 'Fuchsia', accent: '#ff4fc0' },
  { id: 'ruby', name: 'Ruby', accent: '#ff3366' },
  { id: 'scarlet', name: 'Scarlet', accent: '#ff4438' },
  { id: 'terracotta', name: 'Terracotta', accent: '#e0703f' },
  { id: 'copper', name: 'Copper', accent: '#e08a5b' },
  { id: 'bronze', name: 'Bronze', accent: '#cc9a4a' },
  { id: 'olive', name: 'Olive', accent: '#b8b23f' },
  { id: 'forest', name: 'Forest', accent: '#52c25b' },
  { id: 'steel', name: 'Steel', accent: '#6fa3c9' },
  { id: 'wine', name: 'Wine', accent: '#a83252' },
  { id: 'plum', name: 'Plum', accent: '#a855d6' },
];

export const FONT_SIZES = [
  { id: 'sm', label: 'S', px: 13 },
  { id: 'md', label: 'M', px: 15 },
  { id: 'lg', label: 'L', px: 17 },
  { id: 'xl', label: 'XL', px: 19 },
];

function defaultConfig() {
  return {
    theme: 'indigo',
    fontSize: 'md',
    sortBy: 'updated', // 'updated' | 'created' | 'title'
    pin: null, // { hash, salt } — both hex strings
  };
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

function randomSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return toHex(bytes.buffer);
}

export const Config = {
  async load(dirHandle) {
    const raw = await Storage.readTextFile(dirHandle, CONFIG_FILENAME);
    if (!raw) return defaultConfig();
    try {
      return { ...defaultConfig(), ...JSON.parse(raw) };
    } catch {
      return defaultConfig();
    }
  },

  async save(dirHandle, config) {
    await Storage.writeTextFile(dirHandle, CONFIG_FILENAME, JSON.stringify(config, null, 2));
  },

  hasPin(config) {
    return !!(config.pin && config.pin.hash && config.pin.salt);
  },

  async setPin(config, pin) {
    const salt = randomSalt();
    const hash = await sha256Hex(salt + pin);
    config.pin = { hash, salt };
  },

  async verifyPin(config, pin) {
    if (!Config.hasPin(config)) return false;
    const hash = await sha256Hex(config.pin.salt + pin);
    return hash === config.pin.hash;
  },

  clearPin(config) {
    config.pin = null;
  },
};

export function applyTheme(themeId) {
  const theme = THEMES.find((t) => t.id === themeId) ? themeId : THEMES[0].id;
  document.documentElement.setAttribute('data-theme', theme);
}

export function applyFontSize(fontSizeId) {
  const size = FONT_SIZES.find((f) => f.id === fontSizeId) ? fontSizeId : 'md';
  document.documentElement.setAttribute('data-font-size', size);
}
