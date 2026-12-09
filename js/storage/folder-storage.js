// Thin wrapper over the File System Access API: reading, writing and
// deleting the plain files that hold the notes and settings.
//
// Every write and delete goes through one queue. Without it, two saves of
// the same file (an autosave and a flush on close, for example) could run
// at the same time and leave the older content on disk.

const MARKDOWN_EXTENSION = '.md';
const TRASH_DIRECTORY_NAME = '.trash';
const READ_WRITE_PERMISSION = { mode: 'readwrite' };

let pendingFileOperation = Promise.resolve();

function enqueueFileOperation(operation) {
  const result = pendingFileOperation.then(operation, operation);
  pendingFileOperation = result.catch(() => {});
  return result;
}

function isMarkdownFile(name, handle) {
  return handle.kind === 'file' && name.toLowerCase().endsWith(MARKDOWN_EXTENSION);
}

export function isFileSystemAccessSupported() {
  return typeof window.showDirectoryPicker === 'function';
}

export function pickDirectory() {
  return window.showDirectoryPicker(READ_WRITE_PERMISSION);
}

// Checks read/write access to a folder. Asking the user (request: true)
// only works from a click or key press.
export async function hasReadWritePermission(directoryHandle, { request = false } = {}) {
  if ((await directoryHandle.queryPermission(READ_WRITE_PERMISSION)) === 'granted') return true;
  if (!request) return false;
  return (await directoryHandle.requestPermission(READ_WRITE_PERMISSION)) === 'granted';
}

export async function listMarkdownFileNames(directoryHandle) {
  const fileNames = [];
  for await (const [name, handle] of directoryHandle.entries()) {
    if (isMarkdownFile(name, handle)) fileNames.push(name);
  }
  return fileNames;
}

// Reads every Markdown file directly inside the folder (subfolders such as
// `.trash` are skipped) and returns [{ fileName, content }].
export async function readMarkdownFiles(directoryHandle) {
  const files = [];
  for await (const [name, handle] of directoryHandle.entries()) {
    if (!isMarkdownFile(name, handle)) continue;
    const file = await handle.getFile();
    files.push({ fileName: name, content: await file.text() });
  }
  return files;
}

// Returns the file's text, or null when the file does not exist.
export async function readTextFile(directoryHandle, fileName) {
  try {
    const fileHandle = await directoryHandle.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return await file.text();
  } catch (error) {
    if (error.name === 'NotFoundError') return null;
    throw error;
  }
}

export function writeTextFile(directoryHandle, fileName, content) {
  return enqueueFileOperation(async () => {
    const fileHandle = await directoryHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  });
}

// Deleting a file that is already gone counts as success.
export function deleteFile(directoryHandle, fileName) {
  return enqueueFileOperation(async () => {
    try {
      await directoryHandle.removeEntry(fileName);
    } catch (error) {
      if (error.name !== 'NotFoundError') throw error;
    }
  });
}

// The trash is a `.trash` subfolder. Returns null when it does not exist
// and `create` is false.
export async function getTrashDirectory(directoryHandle, { create = false } = {}) {
  try {
    return await directoryHandle.getDirectoryHandle(TRASH_DIRECTORY_NAME, { create });
  } catch (error) {
    if (error.name === 'NotFoundError') return null;
    throw error;
  }
}
