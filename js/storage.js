// Persists the chosen root FileSystemDirectoryHandle in IndexedDB so the
// user doesn't have to re-pick their folder on every reload, and wraps the
// File System Access API for reading/writing/deleting note files.

const DB_NAME = 'notd';
const DB_STORE = 'handles';
const HANDLE_KEY = 'rootDir';

function openHandleDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(DB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const req = tx.objectStore(DB_STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(key) {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export const Storage = {
  isSupported() {
    return typeof window.showDirectoryPicker === 'function';
  },

  async getSavedHandle() {
    try {
      return (await idbGet(HANDLE_KEY)) || null;
    } catch {
      return null;
    }
  },

  async forgetSavedHandle() {
    await idbDelete(HANDLE_KEY);
  },

  async verifyPermission(dirHandle, requestIfNeeded) {
    const opts = { mode: 'readwrite' };
    if ((await dirHandle.queryPermission(opts)) === 'granted') return true;
    if (!requestIfNeeded) return false;
    return (await dirHandle.requestPermission(opts)) === 'granted';
  },

  async pickFolder() {
    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await idbSet(HANDLE_KEY, dirHandle);
    return dirHandle;
  },

  // Loads every .md file in the folder, returning [{ filename, content }]
  async listNoteFiles(dirHandle) {
    const files = [];
    for await (const [name, handle] of dirHandle.entries()) {
      if (handle.kind !== 'file' || !name.toLowerCase().endsWith('.md')) continue;
      const file = await handle.getFile();
      const content = await file.text();
      files.push({ filename: name, content });
    }
    return files;
  },

  async writeNoteFile(dirHandle, filename, content) {
    await Storage.writeTextFile(dirHandle, filename, content);
  },

  async deleteNoteFile(dirHandle, filename) {
    try {
      await dirHandle.removeEntry(filename);
    } catch (err) {
      if (err.name !== 'NotFoundError') throw err;
    }
  },

  // Generic helpers, also used for the config file.
  async readTextFile(dirHandle, filename) {
    try {
      const fileHandle = await dirHandle.getFileHandle(filename);
      const file = await fileHandle.getFile();
      return await file.text();
    } catch (err) {
      if (err.name === 'NotFoundError') return null;
      throw err;
    }
  },

  async writeTextFile(dirHandle, filename, content) {
    const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  },

  // The trash lives in a .trash subfolder, invisible to listNoteFiles
  // (which only looks at direct file entries), so trashed notes never
  // show up in the main list.
  async getTrashDir(dirHandle, create) {
    try {
      return await dirHandle.getDirectoryHandle('.trash', { create: !!create });
    } catch (err) {
      if (err.name === 'NotFoundError') return null;
      throw err;
    }
  },
};
