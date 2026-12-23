import { beforeEach, describe, expect, it, vi } from 'vitest';

let logError;
beforeEach(() => {
  logError = vi.spyOn(console, 'error').mockImplementation(() => {});
});

const failingRequest = (message) => {
  const request = { error: new Error(message) };
  queueMicrotask(() => request.onerror());
  return request;
};

/** Make every request of an object store method fail. */
function failRequests(method) {
  const db = {
    transaction: () => ({
      objectStore: () => ({
        [method]: () => failingRequest('disk'),
      }),
    }),
  };
  vi.spyOn(StorageUtils, 'initDB').mockResolvedValue(db);
}

describe('StorageUtils with localStorage', () => {
  it('saves strings as is and other values as JSON', () => {
    StorageUtils.save('s', 'text');
    StorageUtils.save('o', { a: 1 });
    expect(StorageUtils.load('s')).toBe('text');
    expect(StorageUtils.load('o')).toBe('{"a":1}');
  });

  it('returns the default value for a missing key', () => {
    expect(StorageUtils.load('missing')).toBeNull();
    expect(StorageUtils.load('missing', 'x')).toBe('x');
  });

  it('survives an unavailable localStorage', () => {
    vi.stubGlobal('localStorage', undefined);
    StorageUtils.save('k', 'v');
    expect(StorageUtils.load('k', 'default')).toBe('default');
    expect(logError).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});

describe('StorageUtils with IndexedDB', () => {
  it('saves and loads values, also after the store exists', async () => {
    expect(await StorageUtils.saveToIndexedDB('k', 'v')).toBe(true);
    expect(await StorageUtils.loadFromIndexedDB('k')).toBe('v');
    expect(await StorageUtils.loadFromIndexedDB('missing')).toBeNull();
    expect(await StorageUtils.loadFromIndexedDB('missing', 'x')).toBe('x');
  });

  it('keeps an existing store on upgrade', async () => {
    const createObjectStore = vi.fn();
    const request = { result: { objectStoreNames: { contains: () => true }, createObjectStore } };
    window.indexedDB = { open: () => request };
    const opened = StorageUtils.initDB();
    request.onupgradeneeded({ target: request });
    request.onsuccess();
    expect(await opened).toBe(request.result);
    expect(createObjectStore).not.toHaveBeenCalled();
  });

  it('returns a fallback when the database does not open', async () => {
    window.indexedDB = { open: () => failingRequest('blocked') };
    expect(await StorageUtils.saveToIndexedDB('k', 'v')).toBe(false);
    expect(await StorageUtils.loadFromIndexedDB('k', 'x')).toBe('x');
    expect(logError).toHaveBeenCalledTimes(2);
  });

  it('rejects when a request fails', async () => {
    failRequests('put');
    await expect(StorageUtils.saveToIndexedDB('k', 'v')).rejects.toThrow('disk');
    failRequests('get');
    await expect(StorageUtils.loadFromIndexedDB('k')).rejects.toThrow('disk');
  });
});
