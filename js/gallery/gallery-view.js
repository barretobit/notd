// The gallery home view: notes as cards on an open canvas, linked by lines
// when they share tags, gently floating. Secret notes sit apart in a
// static stack in the top-left corner, with no lines and no float.
//
// The layout (gallery-layout.js) is costly, so it only runs again when
// something that affects it changes: the set of notes, their tags, their
// secret flag or the canvas size. Other edits, like typing in a note,
// only refresh the card contents.
import { computeGalleryLayout } from './gallery-layout.js';
import { getDisplayTitle, getNoteSnippet } from '../model/note.js';
import { createElement } from '../ui/dom.js';
import { getIconMarkup } from '../ui/icons.js';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const FALLBACK_WIDTH = 900;
const FALLBACK_HEIGHT = 600;
const RESIZE_DELAY_MILLISECONDS = 150;
const MAX_TAGS_PER_CARD = 3;

const view = {
  linesSvg: null,
  cardsContainer: null,
  emptyState: null,
  onOpenNote: () => {},
  nodes: [],
  edges: [],
  secretNodes: [],
  notes: [],
  layoutKey: '',
  contentKey: '',
  animationFrameId: null,
};

export function initGallery({ linesSvg, cardsContainer, emptyState, onOpenNote }) {
  view.linesSvg = linesSvg;
  view.cardsContainer = cardsContainer;
  view.emptyState = emptyState;
  view.onOpenNote = onOpenNote;

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderGallery(view.notes), RESIZE_DELAY_MILLISECONDS);
  });
}

// The cards container exactly overlaps the SVG (see style.css), so its
// size drives both the layout and the SVG viewBox.
function getCanvasSize() {
  return {
    width: view.cardsContainer.clientWidth || FALLBACK_WIDTH,
    height: view.cardsContainer.clientHeight || FALLBACK_HEIGHT,
  };
}

function sortById(notes) {
  return [...notes].sort((first, second) => first.id.localeCompare(second.id));
}

function buildLayoutKey(notes, { width, height }) {
  const noteKeys = sortById(notes).map((note) => [note.id, note.secret, note.tags]);
  return JSON.stringify([width, height, noteKeys]);
}

function buildContentKey(notes) {
  return JSON.stringify(notes.map((note) => [note.id, note.title, getNoteSnippet(note), note.pinned, note.tags]));
}

export function renderGallery(notes) {
  view.notes = notes;

  if (!notes.length) {
    view.emptyState.classList.remove('hidden');
    view.cardsContainer.replaceChildren();
    view.linesSvg.replaceChildren();
    Object.assign(view, { nodes: [], edges: [], secretNodes: [], layoutKey: '', contentKey: '' });
    stopAnimation();
    return;
  }
  view.emptyState.classList.add('hidden');

  const canvasSize = getCanvasSize();
  const layoutKey = buildLayoutKey(notes, canvasSize);
  const contentKey = buildContentKey(notes);
  if (layoutKey === view.layoutKey && contentKey === view.contentKey) return;

  if (layoutKey !== view.layoutKey) {
    const layout = computeGalleryLayout(notes, { ...canvasSize, previousNodes: view.nodes });
    Object.assign(view, layout, { layoutKey });
  } else {
    attachCurrentNotes(notes);
  }
  view.contentKey = contentKey;
  renderCanvas(canvasSize);
  startAnimation();
}

// Points the existing layout's nodes at the current note objects, which
// may have been replaced (for example after notes are reloaded).
function attachCurrentNotes(notes) {
  const notesById = new Map(notes.map((note) => [note.id, note]));
  for (const node of [...view.nodes, ...view.secretNodes]) {
    node.note = notesById.get(node.note.id) || node.note;
  }
}

// ---------- Rendering ----------

function createLine(edge) {
  const line = document.createElementNS(SVG_NAMESPACE, 'line');
  const opacity = Math.min(0.3 + edge.sharedTagCount * 0.12, 0.75);
  line.setAttribute('opacity', opacity.toFixed(2));
  return line;
}

function createPositionedWrapper(node, card) {
  const wrapper = createElement('div', { className: 'gallery-card-float' }, [card]);
  wrapper.style.left = `${node.x}px`;
  wrapper.style.top = `${node.y}px`;
  card.addEventListener('click', () => view.onOpenNote(node.note.id));
  return wrapper;
}

function createNoteCard(note) {
  const card = createElement('div', { className: 'gallery-card' }, [
    createElement('div', { className: 'card-title' + (note.title ? '' : ' untitled'), text: getDisplayTitle(note) }),
    createElement('div', { className: 'card-snippet', text: getNoteSnippet(note) }),
  ]);
  if (note.tags.length) {
    const tagLabels = note.tags.slice(0, MAX_TAGS_PER_CARD).map((tag) => createElement('span', { text: tag }));
    card.append(createElement('div', { className: 'card-tags' }, tagLabels));
  }
  if (note.pinned) {
    card.append(createElement('div', { className: 'card-pin-badge', trustedHtml: getIconMarkup('pin', 2.5) }));
  }
  return card;
}

function createSecretCard(note) {
  return createElement('div', { className: 'gallery-card secret', trustedHtml: getIconMarkup('lock') }, [
    createElement('span', { text: getDisplayTitle(note) }),
  ]);
}

function renderCanvas({ width, height }) {
  view.linesSvg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const lines = view.edges.map((edge) => {
    edge.lineElement = createLine(edge);
    return edge.lineElement;
  });
  view.linesSvg.replaceChildren(...lines);

  const noteCards = view.nodes.map((node) => {
    node.element = createPositionedWrapper(node, createNoteCard(node.note));
    return node.element;
  });
  const secretCards = view.secretNodes.map((node) => createPositionedWrapper(node, createSecretCard(node.note)));
  view.cardsContainer.replaceChildren(...noteCards, ...secretCards);

  // Places cards and lines right away instead of on the next frame.
  drawFrame(performance.now());
}

// ---------- Float animation ----------

function drawFrame(timestamp) {
  const time = timestamp / 1000;
  for (const node of view.nodes) {
    node.floatOffsetX = Math.sin(time * node.floatSpeed + node.floatPhase) * node.floatAmplitudeX;
    node.floatOffsetY = Math.cos(time * node.floatSpeed * 0.8 + node.floatPhase) * node.floatAmplitudeY;
    // Whole pixels only: sub-pixel transforms make Chromium re-rasterize
    // the card text every frame, which looks blurry.
    node.element.style.transform =
      `translate(${Math.round(node.floatOffsetX)}px, ${Math.round(node.floatOffsetY)}px)`;
  }
  for (const edge of view.edges) {
    const start = view.nodes[edge.startIndex];
    const end = view.nodes[edge.endIndex];
    edge.lineElement.setAttribute('x1', start.x + start.floatOffsetX);
    edge.lineElement.setAttribute('y1', start.y + start.floatOffsetY);
    edge.lineElement.setAttribute('x2', end.x + end.floatOffsetX);
    edge.lineElement.setAttribute('y2', end.y + end.floatOffsetY);
  }
}

function startAnimation() {
  stopAnimation();
  const animate = (timestamp) => {
    drawFrame(timestamp);
    view.animationFrameId = requestAnimationFrame(animate);
  };
  view.animationFrameId = requestAnimationFrame(animate);
}

function stopAnimation() {
  cancelAnimationFrame(view.animationFrameId);
  view.animationFrameId = null;
}
