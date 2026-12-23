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

// The modules find each other on window. Tests can remove one: beforeEach puts it back.
const modules = Object.fromEntries(
  [
    'App', 'CompareController', 'CsvUtils', 'DiffUtils', 'DomUtils', 'EditorToolbar', 'JsonEditor',
    'JsonUtils', 'Modal', 'QueryController', 'QueryUtils', 'SchemaController', 'SchemaUtils',
    'ShareUtils', 'StorageUtils', 'TableView', 'TextEditor', 'Theme', 'TreeView',
    'CompressionStream', 'DecompressionStream',
  ].map((name) => [name, window[name]])
);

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

beforeEach(() => {
  Object.assign(window, modules, {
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
    copyToRightBtn: undefined, pendingImportTarget: null,
  });
  Modal.activeModal = null;

  // Many modules add listeners on document and never remove them.
  document.addEventListener = (...args) => {
    documentListeners.push(args);
    addDocumentListener(...args);
  };
});

afterEach(() => {
  vi.useRealTimers();
  timers.splice(0).forEach((timer) => clearTimeout(timer));
  documentListeners.splice(0).forEach((args) => document.removeEventListener(...args));
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  localStorage.clear();
  history.replaceState(null, '', '/');
});
