import { jsonquery } from '@jsonquerylang/jsonquery';
import { IDBFactory } from 'fake-indexeddb';
import * as jsonpatch from 'fast-json-patch';
import jmespath from 'jmespath';
import * as jsyaml from 'js-yaml';
import { JSONPath } from 'jsonpath-plus';
import { jsonrepair } from 'jsonrepair';
import { afterEach, beforeEach, vi } from 'vitest';
import { createFakeMonaco } from './helpers/fakeMonaco.js';

import '../src/js/modules.js';

// Timers of one test (for example the delayed save of an editor) must not run in the next one.
const timers = [];
const startTimer = window.setTimeout;
window.setTimeout = (...args) => {
  const timer = startTimer(...args);
  timers.push(timer);
  return timer;
};

const documentListeners = [];
const addDocumentListener = document.addEventListener.bind(document);
const windowListeners = [];
const addWindowListener = window.addEventListener.bind(window);

beforeEach(() => {
  localStorage.clear();
  Object.assign(window, {
    monaco: createFakeMonaco(),
    lucide: { createIcons: vi.fn() },
    JSONRepair: { jsonrepair },
    JSONPath: { JSONPath },
    jmespath,
    jsonquery,
    jsonpatch,
    jsyaml,
    indexedDB: new IDBFactory(),
    matchMedia: vi.fn(() => ({ matches: false, addEventListener: vi.fn() })),
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async () => {}) },
  });
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();

  Object.assign(App, {
    editors: [], activeEditor: null, compareManager: null, queryManager: null, schemaManager: null,
    shareAbortController: null, copyToRightBtn: undefined, pendingImportTarget: null,
  });
  Modal.activeModal = null;

  // Many modules add listeners on document and never remove them.
  document.addEventListener = (...args) => {
    documentListeners.push(args);
    addDocumentListener(...args);
  };
  window.addEventListener = (...args) => {
    windowListeners.push(args);
    addWindowListener(...args);
  };
});

afterEach(() => {
  vi.useRealTimers();
  timers.splice(0).forEach((timer) => clearTimeout(timer));
  documentListeners.splice(0).forEach((args) => document.removeEventListener(...args));
  windowListeners.splice(0).forEach((args) => window.removeEventListener(...args));
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  history.replaceState(null, '', '/');
});
