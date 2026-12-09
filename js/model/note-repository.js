// Loads and saves notes as files in the chosen folder, including the
// `.trash` subfolder that holds soft-deleted notes.
import {
  readMarkdownFiles,
  listMarkdownFileNames,
  writeTextFile,
  deleteFile,
  getTrashDirectory,
} from '../storage/folder-storage.js';
import { parseNoteFile, serializeNote, getIdFromFileName, getNoteComparator } from './note.js';

function parseFiles(files) {
  return files.map(({ fileName, content }) => parseNoteFile(fileName, content));
}

// A note file copied by hand keeps its frontmatter id. Two notes sharing an
// id could not be told apart, so every duplicate after the first one falls
// back to an id built from its file name. The next save writes it to disk.
function ensureUniqueIds(notes) {
  const seenIds = new Set();
  for (const note of notes) {
    if (seenIds.has(note.id)) note.id = getIdFromFileName(note.fileName);
    while (seenIds.has(note.id)) note.id += '-copy';
    seenIds.add(note.id);
  }
  return notes;
}

export async function loadNotes(directoryHandle) {
  return ensureUniqueIds(parseFiles(await readMarkdownFiles(directoryHandle)));
}

export function writeNote(directoryHandle, note) {
  return writeTextFile(directoryHandle, note.fileName, serializeNote(note));
}

// Writes the trashed copy first, so a failure part-way never loses the note.
export async function moveNoteToTrash(directoryHandle, note) {
  const trashDirectory = await getTrashDirectory(directoryHandle, { create: true });
  const trashedNote = { ...note, deletedAt: new Date().toISOString() };
  await writeTextFile(trashDirectory, note.fileName, serializeNote(trashedNote));
  await deleteFile(directoryHandle, note.fileName);
}

// Trashed notes, most recently deleted first.
export async function loadTrashedNotes(directoryHandle) {
  const trashDirectory = await getTrashDirectory(directoryHandle);
  if (!trashDirectory) return [];
  const notes = parseFiles(await readMarkdownFiles(trashDirectory));
  return notes.sort(getNoteComparator('deleted'));
}

export async function restoreTrashedNote(directoryHandle, note) {
  const trashDirectory = await getTrashDirectory(directoryHandle);
  if (!trashDirectory) return;
  const restoredNote = { ...note, deletedAt: null };
  await writeTextFile(directoryHandle, note.fileName, serializeNote(restoredNote));
  await deleteFile(trashDirectory, note.fileName);
}

export async function deleteTrashedNote(directoryHandle, note) {
  const trashDirectory = await getTrashDirectory(directoryHandle);
  if (trashDirectory) await deleteFile(trashDirectory, note.fileName);
}

export async function emptyTrash(directoryHandle) {
  const trashDirectory = await getTrashDirectory(directoryHandle);
  if (!trashDirectory) return;
  for (const fileName of await listMarkdownFileNames(trashDirectory)) {
    await deleteFile(trashDirectory, fileName);
  }
}
