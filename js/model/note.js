// Note model and its file format.
//
// Each note is a plain Markdown file named `<id>.md`, with a small
// frontmatter header:
//
//   ---
//   id: 1755430000000-a1b2c3
//   title: My note title
//   tags: work, ideas
//   secret: false
//   pinned: false
//   created: 2026-08-17T10:00:00.000Z
//   updated: 2026-08-17T10:05:00.000Z
//   ---
//   Note body in Markdown...
//
// Notes must stay readable in any text editor, so the frontmatter is
// parsed by hand instead of with a YAML library.

const MARKDOWN_EXTENSION_PATTERN = /\.md$/i;
const BYTE_ORDER_MARK_PATTERN = new RegExp('^' + String.fromCharCode(0xfeff));
const FRONTMATTER_PATTERN = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/;
const FRONTMATTER_FIELD_PATTERN = /^([a-zA-Z]+):\s*(.*)$/;
const UNTITLED_LABEL = 'Untitled';
const EMPTY_SNIPPET = 'No additional text';

export function getFileNameForId(noteId) {
  return `${noteId}.md`;
}

export function getIdFromFileName(fileName) {
  return fileName.replace(MARKDOWN_EXTENSION_PATTERN, '');
}

function generateNoteId() {
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  return `${Date.now()}-${randomSuffix}`;
}

export function createNote() {
  const id = generateNoteId();
  const now = new Date().toISOString();
  return {
    id,
    fileName: getFileNameForId(id),
    title: '',
    tags: [],
    secret: false,
    pinned: false,
    deletedAt: null,
    created: now,
    updated: now,
    content: '',
  };
}

function isValidDate(value) {
  return value !== '' && !Number.isNaN(new Date(value).getTime());
}

export function parseTags(text) {
  return text.split(',').map((tag) => tag.trim()).filter(Boolean);
}

export function parseNoteFile(fileName, rawText) {
  // Files edited on Windows or saved with a byte order mark must parse the
  // same way, or their frontmatter would end up inside the note body.
  const text = rawText.replace(BYTE_ORDER_MARK_PATTERN, '').replace(/\r\n?/g, '\n');
  const now = new Date().toISOString();
  const note = {
    id: getIdFromFileName(fileName),
    fileName,
    title: '',
    tags: [],
    secret: false,
    pinned: false,
    deletedAt: null,
    created: now,
    updated: now,
    content: text,
  };

  const frontmatterMatch = text.match(FRONTMATTER_PATTERN);
  if (!frontmatterMatch) return note;

  const [, frontmatter, body] = frontmatterMatch;
  for (const line of frontmatter.split('\n')) {
    const fieldMatch = line.match(FRONTMATTER_FIELD_PATTERN);
    if (!fieldMatch) continue;
    const key = fieldMatch[1];
    const value = fieldMatch[2].trim();

    switch (key) {
      case 'id':
        if (value) note.id = value;
        break;
      case 'title':
        note.title = value;
        break;
      case 'tags':
        note.tags = parseTags(value);
        break;
      case 'secret':
        note.secret = value.toLowerCase() === 'true';
        break;
      case 'pinned':
        note.pinned = value.toLowerCase() === 'true';
        break;
      case 'deletedAt':
        note.deletedAt = isValidDate(value) ? value : null;
        break;
      case 'created':
        if (isValidDate(value)) note.created = value;
        break;
      case 'updated':
        if (isValidDate(value)) note.updated = value;
        break;
      default:
        break;
    }
  }
  note.content = body.replace(/^\n/, '');
  return note;
}

export function serializeNote(note) {
  const lines = [
    '---',
    `id: ${note.id}`,
    `title: ${note.title || ''}`,
    `tags: ${note.tags.join(', ')}`,
    `secret: ${note.secret ? 'true' : 'false'}`,
    `pinned: ${note.pinned ? 'true' : 'false'}`,
  ];
  if (note.deletedAt) lines.push(`deletedAt: ${note.deletedAt}`);
  lines.push(`created: ${note.created}`, `updated: ${note.updated}`, '---', '');
  return lines.join('\n') + (note.content || '');
}

export function getDisplayTitle(note) {
  return note.title || UNTITLED_LABEL;
}

// Lines that carry no readable text (rules and code fences) are skipped
// when picking the line to preview.
function isDecorativeLine(line) {
  return /^(```|-{3,}$|\*{3,}$|_{3,}$)/.test(line);
}

// A line without its Markdown markers: heading, quote and list markers at
// the start, link syntax and emphasis markers anywhere.
function getPlainLineText(line) {
  return line
    .replace(/^(?:#{1,6}(?:\s+|$)|>\s*|[-*+](?:\s+|$)(?:\[[ xX]\]\s*)?|\d+\.(?:\s+|$))/, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|\*|~~|`/g, '')
    .trim();
}

// A short plain-text preview: the first line of the body with readable
// text, without its Markdown markers. Empty list items are skipped.
export function getNoteSnippet(note) {
  for (const line of (note.content || '').split('\n')) {
    const trimmedLine = line.trim();
    if (!trimmedLine || isDecorativeLine(trimmedLine)) continue;
    const plainText = getPlainLineText(trimmedLine);
    if (plainText) return plainText;
  }
  return EMPTY_SNIPPET;
}

// Time of day for today's dates, "Aug 17" for this year, "Aug 17, 2025"
// for older ones.
export function formatNoteDate(isoDate) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

function toTimestamp(isoDate) {
  const time = new Date(isoDate).getTime();
  return Number.isNaN(time) ? 0 : time;
}

const NOTE_COMPARATORS = {
  updated: (first, second) => toTimestamp(second.updated) - toTimestamp(first.updated),
  created: (first, second) => toTimestamp(second.created) - toTimestamp(first.created),
  title: (first, second) => getDisplayTitle(first).localeCompare(getDisplayTitle(second)),
  deleted: (first, second) =>
    toTimestamp(second.deletedAt || second.updated) - toTimestamp(first.deletedAt || first.updated),
};

// Returns the comparator for a sort order: 'updated' (newest first),
// 'created' (newest first), 'title' (A to Z) or 'deleted' (newest first).
export function getNoteComparator(sortOrder) {
  return NOTE_COMPARATORS[sortOrder] || NOTE_COMPARATORS.updated;
}
