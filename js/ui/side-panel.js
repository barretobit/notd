// A panel that slides in from the right over a dimmed backdrop (used by
// Settings and Trash). Clicking the backdrop closes it.

export function createSidePanel({ panelElement, backdropElement }) {
  const close = () => {
    panelElement.classList.remove('open');
    backdropElement.classList.remove('show');
  };
  const open = () => {
    panelElement.classList.add('open');
    backdropElement.classList.add('show');
  };
  const isOpen = () => panelElement.classList.contains('open');

  backdropElement.addEventListener('click', close);
  return { open, close, isOpen };
}
