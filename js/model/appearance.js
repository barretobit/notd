// Accent themes and font sizes. Every theme shares the same near-black
// background from style.css; a theme only changes the accent colors.

const DEFAULT_ACCENT_MUTED_OPACITY = 0.18;

export const THEMES = [
  { id: 'indigo', name: 'Indigo', accent: '#7c8cff', accentHover: '#9aa6ff' },
  { id: 'violet', name: 'Violet', accent: '#b083ff', accentHover: '#c6a3ff' },
  { id: 'rose', name: 'Rose', accent: '#ff5fa8', accentHover: '#ff86bd' },
  { id: 'crimson', name: 'Crimson', accent: '#f9425a', accentHover: '#fb6f81' },
  { id: 'amber', name: 'Amber', accent: '#ffa726', accentHover: '#ffc25c' },
  { id: 'gold', name: 'Gold', accent: '#ffd60a', accentHover: '#ffe14d' },
  { id: 'emerald', name: 'Emerald', accent: '#2ee6a0', accentHover: '#5cf0b6' },
  { id: 'teal', name: 'Teal', accent: '#14c9b9', accentHover: '#4ddbcd' },
  { id: 'sky', name: 'Sky', accent: '#34d0ff', accentHover: '#66ddff' },
  { id: 'graphite', name: 'Graphite', accent: '#c4c9d4', accentHover: '#dfe2e9', accentMutedOpacity: 0.16 },
  { id: 'coral', name: 'Coral', accent: '#ff6b5b', accentHover: '#ff8f83' },
  { id: 'tangerine', name: 'Tangerine', accent: '#ff8c3d', accentHover: '#ffa768' },
  { id: 'lime', name: 'Lime', accent: '#a8e02f', accentHover: '#c0ec5c' },
  { id: 'mint', name: 'Mint', accent: '#3ddc97', accentHover: '#6ce6b3' },
  { id: 'jade', name: 'Jade', accent: '#2dd4a7', accentHover: '#5ee0bc' },
  { id: 'turquoise', name: 'Turquoise', accent: '#22d3c9', accentHover: '#5bdfd7' },
  { id: 'cyan', name: 'Cyan', accent: '#22e2e2', accentHover: '#5ceaea' },
  { id: 'cerulean', name: 'Cerulean', accent: '#3399ff', accentHover: '#66b3ff' },
  { id: 'cobalt', name: 'Cobalt', accent: '#4361ee', accentHover: '#7086f2' },
  { id: 'periwinkle', name: 'Periwinkle', accent: '#939bff', accentHover: '#b3b9ff' },
  { id: 'lavender', name: 'Lavender', accent: '#c8a2ff', accentHover: '#d9c0ff' },
  { id: 'orchid', name: 'Orchid', accent: '#d770e0', accentHover: '#e295e8' },
  { id: 'magenta', name: 'Magenta', accent: '#ef4bd6', accentHover: '#f376e0' },
  { id: 'fuchsia', name: 'Fuchsia', accent: '#ff4fc0', accentHover: '#ff7ad0' },
  { id: 'ruby', name: 'Ruby', accent: '#ff3366', accentHover: '#ff6088' },
  { id: 'scarlet', name: 'Scarlet', accent: '#ff4438', accentHover: '#ff7166' },
  { id: 'terracotta', name: 'Terracotta', accent: '#e0703f', accentHover: '#e88f68' },
  { id: 'copper', name: 'Copper', accent: '#e08a5b', accentHover: '#e8a67d' },
  { id: 'bronze', name: 'Bronze', accent: '#cc9a4a', accentHover: '#d8b06f' },
  { id: 'olive', name: 'Olive', accent: '#b8b23f', accentHover: '#c8c268' },
  { id: 'forest', name: 'Forest', accent: '#52c25b', accentHover: '#79d180' },
  { id: 'steel', name: 'Steel', accent: '#6fa3c9', accentHover: '#8fb8d6' },
  { id: 'wine', name: 'Wine', accent: '#a83252', accentHover: '#c05a76' },
  { id: 'plum', name: 'Plum', accent: '#a855d6', accentHover: '#bd7ce0' },
];

// `scale` multiplies the smaller fixed sizes used by the sidebar and the
// gallery cards; `pixels` is the editor's body text size.
export const FONT_SIZES = [
  { id: 'small', label: 'S', pixels: 13, scale: 0.87 },
  { id: 'medium', label: 'M', pixels: 15, scale: 1 },
  { id: 'large', label: 'L', pixels: 17, scale: 1.13 },
  { id: 'extra-large', label: 'XL', pixels: 19, scale: 1.27 },
];

export const DEFAULT_THEME_ID = 'indigo';
export const DEFAULT_FONT_SIZE_ID = 'medium';

// Ids written to `.notd.json` by earlier versions, mapped to current ids.
const LEGACY_THEME_IDS = { slate: 'sky' };
const LEGACY_FONT_SIZE_IDS = { sm: 'small', md: 'medium', lg: 'large', xl: 'extra-large' };

function findTheme(themeId) {
  return THEMES.find((theme) => theme.id === themeId);
}

function findFontSize(fontSizeId) {
  return FONT_SIZES.find((fontSize) => fontSize.id === fontSizeId);
}

export function normalizeThemeId(themeId) {
  const currentId = LEGACY_THEME_IDS[themeId] || themeId;
  return findTheme(currentId) ? currentId : DEFAULT_THEME_ID;
}

export function normalizeFontSizeId(fontSizeId) {
  const currentId = LEGACY_FONT_SIZE_IDS[fontSizeId] || fontSizeId;
  return findFontSize(currentId) ? currentId : DEFAULT_FONT_SIZE_ID;
}

function hexToRgba(hexColor, opacity) {
  const red = parseInt(hexColor.slice(1, 3), 16);
  const green = parseInt(hexColor.slice(3, 5), 16);
  const blue = parseInt(hexColor.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
}

export function applyTheme(themeId) {
  const theme = findTheme(normalizeThemeId(themeId));
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--accent', theme.accent);
  rootStyle.setProperty('--accent-hover', theme.accentHover);
  rootStyle.setProperty(
    '--accent-muted',
    hexToRgba(theme.accent, theme.accentMutedOpacity ?? DEFAULT_ACCENT_MUTED_OPACITY)
  );
}

export function applyFontSize(fontSizeId) {
  const fontSize = findFontSize(normalizeFontSizeId(fontSizeId));
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--base-font-size', `${fontSize.pixels}px`);
  rootStyle.setProperty('--font-scale', String(fontSize.scale));
}
