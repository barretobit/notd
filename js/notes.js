// Note model + frontmatter (de)serialization.
//
// Each note is stored as a plain .md file:
//
//   ---
//   id: 1755430000000-a1b2c3
//   title: My note title
//   tags: work, ideas
//   created: 2026-08-17T10:00:00.000Z
//   updated: 2026-08-17T10:05:00.000Z
//   ---
//   Note body in markdown...
//
// Keeping notes as portable plain-text files (readable in any editor) is
// the whole point of a folder-backed app, so frontmatter is hand-rolled
// instead of pulling in a YAML library.

export function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function parseNoteFile(filename, raw) {
  const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const fallbackId = filename.replace(/\.md$/i, '');
  const note = {
    id: fallbackId,
    title: '',
    tags: [],
    secret: false,
    pinned: false,
    deletedAt: null,
    created: new Date().toISOString(),
    updated: new Date().toISOString(),
    content: raw,
    filename,
  };

  if (!fmMatch) return note;

  const [, fmBlock, body] = fmMatch;
  for (const line of fmBlock.split('\n')) {
    const m = line.match(/^([a-zA-Z]+):\s*(.*)$/);
    if (!m) continue;
    const [, key, value] = m;
    if (key === 'id') note.id = value.trim() || fallbackId;
    else if (key === 'title') note.title = value.trim();
    else if (key === 'tags') note.tags = value.split(',').map((t) => t.trim()).filter(Boolean);
    else if (key === 'secret') note.secret = value.trim().toLowerCase() === 'true';
    else if (key === 'pinned') note.pinned = value.trim().toLowerCase() === 'true';
    else if (key === 'deletedAt') note.deletedAt = value.trim() || null;
    else if (key === 'created') note.created = value.trim();
    else if (key === 'updated') note.updated = value.trim();
  }
  note.content = body.replace(/^\n/, '');
  return note;
}

export function serializeNote(note) {
  const fm = [
    '---',
    `id: ${note.id}`,
    `title: ${note.title || ''}`,
    `tags: ${note.tags.join(', ')}`,
    `secret: ${note.secret ? 'true' : 'false'}`,
    `pinned: ${note.pinned ? 'true' : 'false'}`,
  ];
  if (note.deletedAt) fm.push(`deletedAt: ${note.deletedAt}`);
  fm.push(`created: ${note.created}`, `updated: ${note.updated}`, '---', '');
  return fm.join('\n') + (note.content || '');
}

export function createNote() {
  const now = new Date().toISOString();
  return {
    id: makeId(),
    title: '',
    tags: [],
    secret: false,
    pinned: false,
    deletedAt: null,
    created: now,
    updated: now,
    content: '',
    filename: null, // assigned on first save
  };
}

export function snippetFor(note) {
  const firstLine = (note.content || '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return 'No additional text';
  return firstLine.replace(/^#+\s*/, '').replace(/[*_`>#-]/g, '').trim() || 'No additional text';
}

export function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  });
}
