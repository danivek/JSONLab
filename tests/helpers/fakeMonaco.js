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
  let past = [];
  let future = [];
  const step = (from, to, event) => {
    if (from.length === 0) return;
    to.push(value);
    value = from.pop();
    change.fire({ isUndoing: false, isRedoing: false, ...event });
  };
  return {
    uri: { toString: () => uri },
    getValue: () => value,
    setValue(next) {
      // Same behavior as the real text model
      if (next === null || next === undefined) throw new Error('Illegal argument');
      value = next;
      [past, future] = [[], []];
      change.fire({ isUndoing: false, isRedoing: false });
    },
    // Test helper: an edit is an undo step, but setValue is not
    edit(next) {
      past.push(value);
      future = [];
      value = next;
      change.fire({ isUndoing: false, isRedoing: false });
    },
    undo: () => step(past, future, { isUndoing: true }),
    redo: () => step(future, past, { isRedoing: true }),
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    setEOL: vi.fn(),
    getOffsetAt: ({ lineNumber, column }) =>
      value
        .split('\n')
        .slice(0, lineNumber - 1)
        .reduce((total, line) => total + line.length + 1, column - 1),
    getPositionAt(offset) {
      const lines = value.slice(0, offset).split('\n');
      return { lineNumber: lines.length, column: lines.at(-1).length + 1 };
    },
    onDidChangeContent: change.on,
    dispose: vi.fn(),
  };
}

function createEditor(container, options = {}) {
  const model = createModel(options.value);
  const focus = new Emitter();
  const cursor = new Emitter();
  const formatDocument = vi.fn();
  let position = { lineNumber: 1, column: 1 };
  return {
    getModel: () => model,
    getValue: () => model.getValue(),
    setValue: (value) => model.setValue(value),
    onDidChangeModelContent: model.onDidChangeContent,
    onDidFocusEditorWidget: focus.on,
    onDidChangeCursorPosition: cursor.on,
    executeEdits: vi.fn((source, edits) => {
      const text = model.getValue();
      let end = 0;
      let result = '';
      for (const { range, text: added } of edits) {
        result += text.slice(end, model.getOffsetAt(range.start)) + added;
        end = model.getOffsetAt(range.end);
      }
      model.edit(result + text.slice(end));
    }),
    getAction: vi.fn(() => ({ run: formatDocument })),
    trigger: vi.fn(),
    layout: vi.fn(),
    focus: vi.fn(),
    getPosition: () => position,
    setPosition: vi.fn((next) => {
      position = next;
    }),
    getSelections: () => [{ getSelectionStart: () => position, getPosition: () => position }],
    setSelections: vi.fn(([{ cursor }]) => {
      position = cursor;
    }),
    pushUndoStop: vi.fn(),
    getTopForPosition: (lineNumber) => (lineNumber - 1) * 20,
    getScrollTop: vi.fn(() => 0),
    setScrollTop: vi.fn(),
    getLayoutInfo: () => ({ height: 400 }),
    revealPositionInCenterIfOutsideViewport: vi.fn(),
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
  let model = null;
  return {
    getModel: () => model,
    setModel: (next) => {
      model = next;
    },
    onDidUpdateDiff: update.on,
    layout: vi.fn(),
    // Test helper
    fireUpdate: () => update.fire(),
  };
}

export function createFakeMonaco() {
  const markers = new Emitter();
  return {
    Range: { fromPositions: (start, end) => ({ start, end }) },
    Selection: { fromPositions: (anchor, cursor) => ({ anchor, cursor }) },
    editor: {
      EndOfLineSequence: { LF: 0 },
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
