// Short status message shown at the bottom of the screen.

const TOAST_DURATION_MILLISECONDS = 2200;
const toastElement = document.getElementById('toast');
let hideTimer = null;

export function showToast(message) {
  toastElement.textContent = message;
  toastElement.classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => toastElement.classList.remove('show'), TOAST_DURATION_MILLISECONDS);
}
