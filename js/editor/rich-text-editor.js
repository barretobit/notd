// The live (WYSIWYG) Markdown editor: a contenteditable element that looks
// like formatted text. The Markdown that gets saved is always re-derived
// from its DOM (see serialize-markdown.js), never typed directly.
//
// On top of the browser's native editing it adds:
// - Markdown shortcuts: typing "# ", "- ", "1. ", "[] " or "> " at the
//   start of a line, or closing **bold**, *italic* or `code`, formats live;
// - checklists, which have no native editing command;
// - Enter handling for headings and checklist items;
// - the formatting toolbar.
import { renderMarkdown } from '../markdown/render-markdown.js';
import { htmlToMarkdown, isBlockNode } from '../markdown/serialize-markdown.js';

const BLOCK_SELECTOR = 'h1, h2, h3, h4, h5, h6, p, div, li, blockquote';
const HEADING_TAG_PATTERN = /^H[1-6]$/;

const BLOCK_SHORTCUTS = [
  { pattern: /^(#{1,3})\s$/, apply: (match) => document.execCommand('formatBlock', false, `H${match[1].length}`) },
  { pattern: /^[-*]\s$/, apply: () => toggleList('insertUnorderedList') },
  { pattern: /^1\.\s$/, apply: () => toggleList('insertOrderedList') },
  { pattern: /^\[ ?\]\s$/, apply: () => toggleChecklist() },
  { pattern: /^>\s$/, apply: () => document.execCommand('formatBlock', false, 'BLOCKQUOTE') },
];

const INLINE_SHORTCUTS = [
  { pattern: /\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, tagName: 'strong' },
  { pattern: /(?<!\*)\*([^*\s](?:[^*]*[^*\s])?)\*$/, tagName: 'em' },
  { pattern: /`([^`]+)`$/, tagName: 'code' },
];

// Typed right after live-formatted text, the browser would carry on in the
// same format. A zero-width space after the formatted element holds the
// caret outside it. It is removed as soon as text is typed next to it, and
// it is never saved (see serialize-markdown.js).
const CARET_ANCHOR = String.fromCharCode(0x200b);

const TOOLBAR_ACTIONS = {
  'bold': () => document.execCommand('bold'),
  'heading-1': () => toggleHeading(1),
  'heading-2': () => toggleHeading(2),
  'heading-3': () => toggleHeading(3),
  'bulleted-list': () => toggleList('insertUnorderedList'),
  'numbered-list': () => toggleList('insertOrderedList'),
  'checklist': () => toggleChecklist(),
};

let editorElement = null;
let notifyChange = () => {};
let isComposing = false;
let isApplyingShortcut = false;

export function initRichTextEditor({ editor, toolbar, onChange }) {
  editorElement = editor;
  notifyChange = onChange;

  // New lines become <p> elements, and bold/italic become <b>/<i> instead
  // of styled <span>s, which the Markdown serializer would not recognize.
  document.execCommand('defaultParagraphSeparator', false, 'p');
  document.execCommand('styleWithCSS', false, false);

  editor.addEventListener('keydown', handleEnterKey);
  editor.addEventListener('compositionstart', () => {
    isComposing = true;
  });
  editor.addEventListener('compositionend', () => {
    isComposing = false;
    handleTypedText();
    notifyChange();
  });
  editor.addEventListener('input', (event) => {
    if (isComposing) return;
    // Only typing triggers shortcuts. Deleting text down to "# " should
    // not turn the line into a heading.
    if (event.inputType === 'insertText') handleTypedText();
    notifyChange();
  });
  // Checkboxes are real checkbox elements that toggle natively; only the
  // Markdown needs refreshing.
  editor.addEventListener('change', (event) => {
    if (event.target.matches('input[type="checkbox"]')) notifyChange();
  });

  for (const button of toolbar.querySelectorAll('.format-button')) {
    // Keeps the editor's selection: a focused button would collapse it
    // before the command runs.
    button.addEventListener('mousedown', (event) => event.preventDefault());
    button.addEventListener('click', () => {
      const action = TOOLBAR_ACTIONS[button.dataset.action];
      if (!action) return;
      editor.focus();
      action();
      notifyChange();
    });
  }
}

export function setEditorMarkdown(markdown) {
  editorElement.innerHTML = renderMarkdown(markdown);
}

export function getEditorMarkdown() {
  return htmlToMarkdown(editorElement);
}

// ---------- Selection helpers ----------

function getSelectionRange() {
  const selection = window.getSelection();
  return selection.rangeCount ? selection.getRangeAt(0) : null;
}

function selectRange(range) {
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaret(node, offset) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  selectRange(range);
}

function placeCaretBefore(node) {
  const range = document.createRange();
  range.setStartBefore(node);
  range.collapse(true);
  selectRange(range);
}

// Puts the caret at the end of the line in `block`: before its trailing
// <br>, if any, since a caret after that <br> sits outside the line.
function placeCaretAtLineEnd(block) {
  const lastChild = block.lastChild;
  if (lastChild?.nodeName === 'BR') {
    placeCaretBefore(lastChild);
  } else if (lastChild?.nodeType === Node.TEXT_NODE) {
    placeCaret(lastChild, lastChild.length);
  } else {
    const range = document.createRange();
    range.selectNodeContents(block);
    range.collapse(false);
    selectRange(range);
  }
}

// The block element (paragraph, heading, list item...) holding the caret.
// Never the editor itself: replacing the editor element would remove it
// from the page.
function getCurrentBlock() {
  const range = getSelectionRange();
  if (!range) return null;
  let node = range.startContainer;
  if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
  if (!node || node === editorElement || !editorElement.contains(node)) return null;
  const block = node.closest(BLOCK_SELECTOR);
  return block && block !== editorElement && editorElement.contains(block) ? block : null;
}

// Typing into an empty editor leaves the first line as bare inline nodes
// directly inside the editor. Returns those neighbors of `node` (itself a
// direct child of the editor) up to the nearest blocks on either side.
function getLooseInlineRun(node) {
  let first = node;
  while (first.previousSibling && !isBlockNode(first.previousSibling)) first = first.previousSibling;
  const run = [];
  for (let current = first; current && !isBlockNode(current); current = current.nextSibling) {
    run.push(current);
  }
  return run;
}

// Wraps the loose inline content holding the caret in a <p>, so it can be
// treated like any other block. Returns null when the caret is elsewhere.
function wrapLooseLineInParagraph() {
  const range = getSelectionRange();
  if (!range) return null;
  const { startContainer, startOffset } = range;
  if (startContainer === editorElement || !editorElement.contains(startContainer)) return null;

  let lineNode = startContainer;
  while (lineNode.parentNode !== editorElement) lineNode = lineNode.parentNode;
  if (isBlockNode(lineNode)) return null;

  const run = getLooseInlineRun(lineNode);
  const paragraph = document.createElement('p');
  editorElement.insertBefore(paragraph, run[0]);
  paragraph.append(...run);
  // Moving nodes resets the selection, so put the caret back.
  placeCaret(startContainer, startOffset);
  return paragraph;
}

// Gives an emptied block a <br>, which keeps it one line tall and lets
// the caret enter it.
function ensureNotCollapsed(block) {
  if (!block.textContent && !block.querySelector('br, input')) block.append(document.createElement('br'));
}

// Removes everything after the caret from `block` and returns it as a
// fragment, so Enter can carry the rest of the line to the next block.
function extractContentAfterCaret(block) {
  const range = getSelectionRange();
  if (!range.collapsed) range.deleteContents();
  const tailRange = document.createRange();
  tailRange.setStart(range.endContainer, range.endOffset);
  tailRange.setEnd(block, block.childNodes.length);
  const tail = tailRange.extractContents();
  // Splitting at the end of formatted text leaves empty copies of its
  // formatting elements; carried over, they would format the next line.
  return tail.textContent ? tail : document.createDocumentFragment();
}

// ---------- Checklists ----------

function createCheckbox() {
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.setAttribute('contenteditable', 'false');
  return checkbox;
}

// Right after the non-editable checkbox the browser cannot hold the caret:
// typed text lands there once, then the caret leaves the editor. An empty
// item therefore keeps exactly one <br> after the checkbox, and the caret
// goes before it. The browser removes the <br> once text is typed.
function addCaretPlaceholder(item) {
  if (item.textContent) return;
  const checkbox = getChecklistCheckbox(item);
  while (checkbox.nextSibling) checkbox.nextSibling.remove();
  item.append(document.createElement('br'));
}

// `content` is a node, a fragment or a list of nodes to move into the item.
function createChecklistItem(content = []) {
  const item = document.createElement('li');
  item.className = 'task-item';
  item.append(createCheckbox());
  item.append(...(content instanceof Node ? [content] : content));
  addCaretPlaceholder(item);
  return item;
}

function getChecklistCheckbox(element) {
  return element?.tagName === 'LI' ? element.querySelector(':scope > input[type="checkbox"]') : null;
}

function isChecklistItem(element) {
  return Boolean(getChecklistCheckbox(element));
}

// Puts the caret at the start of the item's text.
function placeCaretAfterCheckbox(item) {
  const textWalker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
  for (let textNode = textWalker.nextNode(); textNode; textNode = textWalker.nextNode()) {
    if (textNode.length) {
      placeCaret(textNode, 0);
      return;
    }
  }
  placeCaretAtLineEnd(item);
}

// Takes `item` out of its list and puts `replacement` in its exact place,
// splitting the list around it so the items before and after keep their
// order. Inserting before or after the whole list would move the line.
function replaceListItem(item, replacement) {
  const list = item.parentElement;
  const itemsAfter = [];
  for (let sibling = item.nextSibling; sibling; sibling = sibling.nextSibling) itemsAfter.push(sibling);
  const hasItemsBefore = item.previousSibling !== null;
  item.remove();

  if (hasItemsBefore) {
    list.after(replacement);
  } else {
    list.before(replacement);
  }
  if (itemsAfter.length) {
    const listAfter = document.createElement(list.tagName);
    listAfter.append(...itemsAfter);
    replacement.after(listAfter);
  }
  if (!list.children.length) list.remove();
}

// Turns the current line into a checklist item, or back into a paragraph
// if it already is one.
function toggleChecklist() {
  const block = getCurrentBlock() || wrapLooseLineInParagraph();

  if (!block) {
    const item = createChecklistItem();
    const list = document.createElement('ul');
    list.append(item);
    editorElement.append(list);
    placeCaretAtLineEnd(item);
    return;
  }

  if (isChecklistItem(block)) {
    getChecklistCheckbox(block).remove();
    const paragraph = document.createElement('p');
    paragraph.append(...block.childNodes);
    ensureNotCollapsed(paragraph);
    replaceListItem(block, paragraph);
    placeCaretAtLineEnd(paragraph);
    return;
  }

  if (block.tagName === 'LI') {
    // A bulleted or numbered item becomes a checklist item in place;
    // wrapping it in a new list would nest one list inside another.
    block.classList.add('task-item');
    block.prepend(createCheckbox());
    addCaretPlaceholder(block);
    placeCaretAtLineEnd(block);
    return;
  }

  const item = createChecklistItem(Array.from(block.childNodes));
  const list = document.createElement('ul');
  list.append(item);
  block.replaceWith(list);
  placeCaretAtLineEnd(item);
}

// ---------- Enter key ----------

// Enter at a heading continues with body text instead of another heading,
// Enter on an empty quote line leaves the quote, and Enter in a checklist
// adds an item (or leaves the list from an empty one). None of this is
// what the browser does natively.
function handleEnterKey(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  const block = getCurrentBlock();
  if (!block) return;

  if (HEADING_TAG_PATTERN.test(block.tagName)) {
    event.preventDefault();
    const paragraph = document.createElement('p');
    paragraph.append(extractContentAfterCaret(block));
    ensureNotCollapsed(paragraph);
    ensureNotCollapsed(block);
    block.after(paragraph);
    placeCaret(paragraph, 0);
    notifyChange();
    return;
  }

  // Enter on an empty quote line leaves the quote, like in a list.
  if (block.tagName === 'BLOCKQUOTE' && block.textContent.trim() === '') {
    event.preventDefault();
    const paragraph = document.createElement('p');
    paragraph.append(document.createElement('br'));
    block.replaceWith(paragraph);
    placeCaret(paragraph, 0);
    notifyChange();
    return;
  }

  if (isChecklistItem(block)) {
    event.preventDefault();
    if (block.textContent.trim() === '') {
      const paragraph = document.createElement('p');
      paragraph.append(document.createElement('br'));
      replaceListItem(block, paragraph);
      placeCaret(paragraph, 0);
    } else {
      const newItem = createChecklistItem(extractContentAfterCaret(block));
      block.after(newItem);
      placeCaretAfterCheckbox(newItem);
    }
    notifyChange();
  }
}

// ---------- Markdown shortcuts ----------

function handleTypedText() {
  removeCaretAnchor();
  applyMarkdownShortcuts();
}

// Drops the caret anchor from the text holding the caret once real text
// was typed next to it.
function removeCaretAnchor() {
  const range = getSelectionRange();
  if (!range?.collapsed) return;
  const textNode = range.startContainer;
  if (textNode.nodeType !== Node.TEXT_NODE || textNode.length < 2) return;
  const anchorIndex = textNode.data.indexOf(CARET_ANCHOR);
  if (anchorIndex === -1) return;
  const caretOffset = range.startOffset;
  textNode.deleteData(anchorIndex, 1);
  placeCaret(textNode, anchorIndex < caretOffset ? caretOffset - 1 : caretOffset);
}

function applyMarkdownShortcuts() {
  if (isApplyingShortcut) return;
  const range = getSelectionRange();
  if (!range || !range.collapsed) return;
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE || !editorElement.contains(node)) return;

  isApplyingShortcut = true;
  try {
    if (!applyBlockShortcut(node, range.startOffset)) applyInlineShortcut(node, range.startOffset);
  } catch {
    // Best effort: if a shortcut fails, the typed text simply stays as is.
  } finally {
    isApplyingShortcut = false;
  }
}

// The paragraph holding `textNode`, or null when it is in another kind of
// block (heading, list item...) or loose in the editor.
function getParagraph(textNode) {
  const block = textNode.parentElement?.closest('p, div');
  return block && block !== editorElement && editorElement.contains(block) ? block : null;
}

// The full text of the line holding `textNode`, or null when that line is
// not a plain paragraph.
function getLineText(textNode) {
  if (textNode.parentElement === editorElement) {
    return getLooseInlineRun(textNode).map((node) => node.textContent).join('');
  }
  return getParagraph(textNode)?.textContent ?? null;
}

// A block shortcut applies when the marker is the whole line typed so far.
function applyBlockShortcut(textNode, caretOffset) {
  const textBeforeCaret = textNode.textContent.slice(0, caretOffset);
  if (getLineText(textNode) !== textBeforeCaret) return false;
  const shortcut = BLOCK_SHORTCUTS.find(({ pattern }) => pattern.test(textBeforeCaret));
  if (!shortcut) return false;

  // The marker is the whole line, so the line is emptied. A lone <br>
  // keeps it selectable: on an empty text node the browser's formatting
  // commands do nothing and the caret jumps elsewhere, and leftover empty
  // formatting elements would end up nested inside the new block.
  const line = textNode.parentElement === editorElement ? wrapLooseLineInParagraph() : getParagraph(textNode);
  const placeholder = document.createElement('br');
  line.replaceChildren(placeholder);
  placeCaretBefore(placeholder);
  shortcut.apply(textBeforeCaret.match(shortcut.pattern));
  return true;
}

function applyInlineShortcut(textNode, caretOffset) {
  const textBeforeCaret = textNode.textContent.slice(0, caretOffset);
  for (const { pattern, tagName } of INLINE_SHORTCUTS) {
    const match = textBeforeCaret.match(pattern);
    if (!match) continue;

    const markedRange = document.createRange();
    markedRange.setStart(textNode, match.index);
    markedRange.setEnd(textNode, caretOffset);
    markedRange.deleteContents();

    const formattedElement = document.createElement(tagName);
    formattedElement.textContent = match[1];
    markedRange.insertNode(formattedElement);

    const caretAnchor = document.createTextNode(CARET_ANCHOR);
    formattedElement.after(caretAnchor);
    placeCaret(caretAnchor, CARET_ANCHOR.length);
    return true;
  }
  return false;
}

// ---------- Block formatting ----------

// `command` is 'insertUnorderedList' or 'insertOrderedList'. Chrome builds
// a list made from a paragraph inside that paragraph, which is invalid
// HTML and leaves paragraph spacing around the list; the list is lifted
// out of it.
function toggleList(command) {
  document.execCommand(command);
  const list = getCurrentBlock()?.closest('ul, ol');
  const paragraph = list?.parentElement;
  if (paragraph?.tagName !== 'P' || !editorElement.contains(paragraph)) return;
  const hasOtherContent = Array.from(paragraph.childNodes).some(
    (node) => node !== list && node.textContent.trim() !== '',
  );
  if (hasOtherContent) return;

  const { startContainer, startOffset } = getSelectionRange();
  paragraph.replaceWith(list);
  // Moving nodes resets the selection, so put the caret back.
  placeCaret(startContainer, startOffset);
}

function toggleHeading(level) {
  const headingTag = `H${level}`;
  const isSameHeading = getCurrentBlock()?.tagName === headingTag;
  document.execCommand('formatBlock', false, isSameHeading ? 'P' : headingTag);
}
