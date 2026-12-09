// Remembers the chosen notes folder between visits. A directory handle
// cannot go into localStorage, but IndexedDB can store it as-is, so the
// app can reconnect to the same folder after a reload.

const DATABASE_NAME = 'notd';
const STORE_NAME = 'handles';
// Kept unchanged so folders remembered by earlier versions still reconnect.
const ROOT_DIRECTORY_KEY = 'rootDir';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Runs one request against the handle store and resolves with its result
// once the transaction has completed. The connection is always closed.
async function runStoreRequest(mode, createRequest) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const request = createRequest(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function loadSavedDirectoryHandle() {
  try {
    const handle = await runStoreRequest('readonly', (store) => store.get(ROOT_DIRECTORY_KEY));
    return handle || null;
  } catch {
    return null;
  }
}

export async function saveDirectoryHandle(directoryHandle) {
  try {
    await runStoreRequest('readwrite', (store) => store.put(directoryHandle, ROOT_DIRECTORY_KEY));
  } catch {
    // Best effort: without it, the user only has to pick the folder again
    // on the next visit.
  }
}
