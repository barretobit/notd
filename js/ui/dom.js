// Helpers for building DOM elements. User content always goes in through
// `text` (textContent), never as HTML.

// Options: className, text, title, type, trustedHtml (fixed markup such as
// icons, never user content).
export function createElement(tagName, options = {}, children = []) {
  const element = document.createElement(tagName);
  if (options.className) element.className = options.className;
  if (options.text !== undefined) element.textContent = options.text;
  if (options.title) element.title = options.title;
  if (options.type) element.type = options.type;
  if (options.trustedHtml) element.innerHTML = options.trustedHtml;
  for (const child of children) {
    if (child) element.append(child);
  }
  return element;
}

export function createButton(label, className, onClick) {
  const button = createElement('button', { className, text: label, type: 'button' });
  if (onClick) button.addEventListener('click', onClick);
  return button;
}
