import { vi } from 'vitest';

/**
 * In-memory stand-in for the parts of the Monaco API that JSONLab uses.
 * jsdom has no layout engine, so the real editor cannot render there.
 */
class Emitter {
  listeners = [];
  on = (listener) => {
    this.listeners.push(listener);
  };
  fire(event) {
    this.listeners.forEach((listener) => listener(event));
  }
}

let modelCount = 0;

function createModel(initialValue = '') {
  const change = new Emitter();
  const uri = `inmemory://model/${++modelCount}`;
  let value = initialValue;
  return {
    uri: { toString: () => uri },
    getValue: () => value,
    setValue(next) {
      // Same behavior as the real text model
      if (next === null || next === undefined) throw new Error('Illegal argument');
      value = next;
      change.fire();
    },
    getOffsetAt: ({ lineNumber, column }) =>
      value
        .split('\n')
        .slice(0, lineNumber - 1)
        .reduce((total, line) => total + line.length + 1, column - 1),
    onDidChangeContent: change.on,
    dispose: vi.fn(),
  };
}

function createEditor(container, options = {}) {
  const model = createModel(options.value);
  const focus = new Emitter();
  const cursor = new Emitter();
  const formatDocument = vi.fn(async () => {
    const formatted = JSON.stringify(JSON.parse(model.getValue()), null, 2);
    if (formatted !== model.getValue()) model.setValue(formatted);
  });
  return {
    getModel: () => model,
    getValue: () => model.getValue(),
    setValue: (value) => model.setValue(value),
    onDidChangeModelContent: model.onDidChangeContent,
    onDidFocusEditorWidget: focus.on,
    onDidChangeCursorPosition: cursor.on,
    getAction: vi.fn(() => ({ run: formatDocument })),
    trigger: vi.fn(),
    layout: vi.fn(),
    focus: vi.fn(),
    setPosition: vi.fn(),
    revealLineInCenter: vi.fn(),
    hasWidgetFocus: vi.fn(() => false),
    // Test helpers
    formatDocument,
    fireFocus: () => focus.fire(),
    fireCursor: (position) => cursor.fire({ position }),
  };
}

function createDiffEditor() {
  const update = new Emitter();
  const original = createEditor();
  const modified = createEditor();
  let model = null;
  return {
    getModel: () => model,
    setModel: (next) => {
      model = next;
    },
    getOriginalEditor: () => original,
    getModifiedEditor: () => modified,
    onDidUpdateDiff: update.on,
    layout: vi.fn(),
    // Test helper
    fireUpdate: () => update.fire(),
  };
}

export function createFakeMonaco() {
  const markers = new Emitter();
  return {
    editor: {
      defineTheme: vi.fn(),
      setTheme: vi.fn(),
      create: vi.fn(createEditor),
      createModel: vi.fn(createModel),
      createDiffEditor: vi.fn(createDiffEditor),
      getModelMarkers: vi.fn(() => []),
      onDidChangeMarkers: markers.on,
      // Test helper
      fireMarkers: (uris) => markers.fire(uris),
    },
    languages: { json: { jsonDefaults: { setDiagnosticsOptions: vi.fn() } } },
  };
}
