// Turns the rich-text editor's DOM back into plain Markdown: the inverse
// of render-markdown.js. The DOM is only the live view; the Markdown text
// produced here is what gets written to the note file.

const BLOCK_TAG_NAMES = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DIV', 'FOOTER',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN',
  'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'UL',
]);
const LIST_TAG_NAMES = new Set(['UL', 'OL']);
const HEADING_TAG_PATTERN = /^H([1-6])$/;
const NON_BREAKING_SPACE = String.fromCharCode(0x00a0);
const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);

export function isBlockNode(node) {
  return node.nodeType === Node.ELEMENT_NODE && BLOCK_TAG_NAMES.has(node.tagName);
}

function isListElement(node) {
  return node.nodeType === Node.ELEMENT_NODE && LIST_TAG_NAMES.has(node.tagName);
}

function containsBlockChildren(element) {
  return Array.from(element.childNodes).some(isBlockNode);
}

// Puts a Markdown marker around text, keeping surrounding whitespace
// outside it: "**word** " renders as bold, "**word **" does not.
function wrapWithMarker(marker, text) {
  const [, leadingSpace, core, trailingSpace] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return core ? `${leadingSpace}${marker}${core}${marker}${trailingSpace}` : text;
}

// The text of `node` as it should be saved. Browsers type non-breaking
// spaces into editable content, and the editor adds zero-width spaces to
// hold the caret after live-formatted text (see rich-text-editor.js);
// the file only holds plain spaces.
function getPlainText(node) {
  return node.textContent.replaceAll(NON_BREAKING_SPACE, ' ').replaceAll(ZERO_WIDTH_SPACE, '');
}

function serializeInlineNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return getPlainText(node);
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  switch (node.tagName) {
    case 'BR':
      return '\n';
    case 'STRONG':
    case 'B':
      return wrapWithMarker('**', serializeInlineNodes(node.childNodes));
    case 'EM':
    case 'I':
      return wrapWithMarker('*', serializeInlineNodes(node.childNodes));
    case 'DEL':
    case 'S':
    case 'STRIKE':
      return wrapWithMarker('~~', serializeInlineNodes(node.childNodes));
    case 'CODE': {
      const code = getPlainText(node);
      return code ? `\`${code}\`` : '';
    }
    case 'A': {
      const label = serializeInlineNodes(node.childNodes);
      return label.trim() ? `[${label}](${node.getAttribute('href') || ''})` : '';
    }
    case 'INPUT':
    case 'IMG':
      return '';
    default:
      return serializeInlineNodes(node.childNodes);
  }
}

function serializeInlineNodes(nodes) {
  let markdown = '';
  for (const node of nodes) markdown += serializeInlineNode(node);
  return markdown;
}

// A heading, list item or table cell is a single Markdown line, so line
// breaks inside it become spaces.
function serializeSingleLine(nodes) {
  return serializeInlineNodes(nodes).replace(/\s*\n\s*/g, ' ').trim();
}

function serializeListItem(item, marker) {
  const checkbox = item.querySelector(':scope > input[type="checkbox"]');
  const inlineNodes = [];
  const nestedLists = [];
  for (const child of item.childNodes) {
    if (child === checkbox) continue;
    if (isListElement(child)) nestedLists.push(child);
    else inlineNodes.push(child);
  }
  const prefix = checkbox ? `- [${checkbox.checked ? 'x' : ' '}]` : marker;
  // Nested lists are flattened: the renderer has no indentation levels,
  // and flattening keeps their text instead of dropping it.
  return [`${prefix} ${serializeSingleLine(inlineNodes)}`, ...nestedLists.map(serializeList)];
}

function serializeList(list) {
  const isOrdered = list.tagName === 'OL';
  const lines = [];
  let itemNumber = 1;
  for (const child of list.children) {
    if (child.tagName === 'LI') {
      lines.push(...serializeListItem(child, isOrdered ? `${itemNumber}.` : '-'));
      itemNumber++;
    } else if (isListElement(child)) {
      lines.push(serializeList(child));
    }
  }
  return lines.filter(Boolean).join('\n');
}

function serializeContainer(element) {
  return containsBlockChildren(element)
    ? serializeBlockSequence(element.childNodes)
    : serializeInlineNodes(element.childNodes).trim();
}

function serializeBlockquote(blockquote) {
  const text = serializeContainer(blockquote);
  return text ? text.split('\n').map((line) => `> ${line}`).join('\n') : '';
}

function serializeTable(table) {
  const rows = Array.from(table.querySelectorAll('tr'), (row) => {
    const cells = Array.from(row.children, (cell) => serializeSingleLine(cell.childNodes));
    return `| ${cells.join(' | ')} |`;
  });
  if (!rows.length) return '';
  const columnCount = table.querySelector('tr').children.length;
  rows.splice(1, 0, `| ${Array(columnCount).fill('-').join(' | ')} |`);
  return rows.join('\n');
}

function serializeBlock(element) {
  const headingMatch = element.tagName.match(HEADING_TAG_PATTERN);
  if (headingMatch) {
    const text = serializeSingleLine(element.childNodes);
    return text ? `${'#'.repeat(Number(headingMatch[1]))} ${text}` : '';
  }

  switch (element.tagName) {
    case 'UL':
    case 'OL':
      return serializeList(element);
    case 'BLOCKQUOTE':
      return serializeBlockquote(element);
    case 'PRE':
      return '```\n' + element.textContent.replace(/\n$/, '') + '\n```';
    case 'HR':
      return '---';
    case 'TABLE':
      return serializeTable(element);
    default:
      return serializeContainer(element);
  }
}

// Serializes sibling nodes as Markdown blocks separated by blank lines.
// Loose inline content between blocks (the browser leaves the first line
// typed into an empty editor as bare text) is grouped into one paragraph
// rather than split at every formatting change.
function serializeBlockSequence(nodes) {
  const blocks = [];
  let inlineRun = [];

  const flushInlineRun = () => {
    blocks.push(serializeInlineNodes(inlineRun).trim());
    inlineRun = [];
  };

  for (const node of nodes) {
    if (isBlockNode(node)) {
      flushInlineRun();
      blocks.push(serializeBlock(node));
    } else {
      inlineRun.push(node);
    }
  }
  flushInlineRun();

  // Empty blocks (such as the <p><br></p> a browser keeps so an empty line
  // stays clickable) add nothing to the Markdown.
  return blocks.filter(Boolean).join('\n\n');
}

export function htmlToMarkdown(container) {
  return serializeBlockSequence(container.childNodes);
}
