// The PIN that gates secret notes. Only a salted SHA-256 hash (Web Crypto
// API) is kept in the settings, never the PIN itself. A 4-digit PIN is easy
// to brute-force from its hash, so this is a privacy screen, not encryption.

export const PIN_LENGTH = 4;

function toHexadecimal(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256Hexadecimal(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toHexadecimal(digest);
}

function generateSalt() {
  return toHexadecimal(crypto.getRandomValues(new Uint8Array(16)).buffer);
}

export function isStoredPin(pin) {
  return Boolean(pin && typeof pin.hash === 'string' && pin.hash && typeof pin.salt === 'string' && pin.salt);
}

export function hasPin(settings) {
  return isStoredPin(settings?.pin);
}

export async function setPin(settings, pin) {
  const salt = generateSalt();
  settings.pin = { hash: await sha256Hexadecimal(salt + pin), salt };
}

export async function verifyPin(settings, pin) {
  if (!hasPin(settings)) return false;
  return (await sha256Hexadecimal(settings.pin.salt + pin)) === settings.pin.hash;
}

export function clearPin(settings) {
  settings.pin = null;
}
