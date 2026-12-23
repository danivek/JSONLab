import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, click, drag, mountPage, setSize } from '../helpers/dom.js';

let app, controller;
const panel = () => byId('schema-errors-list');
const diagnostics = () => monaco.languages.json.jsonDefaults.setDiagnosticsOptions;

beforeEach(() => {
  mountPage();
  app = { showToast: vi.fn() };
  controller = new SchemaController(app);
});

describe('SchemaController', () => {
  it('creates the editors once', async () => {
    // A double click on the mode button
    await Promise.all([controller.init(), controller.init()]);
    expect(monaco.editor.create).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.btn-example')).toBeNull();
    expect(document.querySelectorAll('.btn-schema-generate')).toHaveLength(1);
  });

  it('does nothing without its containers', async () => {
    byId('schema-payload-container').remove();
    await controller.init();
    controller.validatePayload();
    expect(monaco.editor.create).not.toHaveBeenCalled();
    expect(diagnostics()).not.toHaveBeenCalled();
  });

  it('gives the schema to Monaco and shows the markers of the payload', async () => {
    await controller.init();
    monaco.editor.getModelMarkers.mockReturnValue([
      { startLineNumber: 3, startColumn: 5, message: 'Incorrect type' },
      { startLineNumber: 4, message: 'Missing' },
    ]);
    controller.schemaEditor.setValue('{"type":"array"}');
    const { schemas } = diagnostics().mock.lastCall[0];
    expect(schemas[0]).toMatchObject({
      schema: { type: 'array' },
      fileMatch: [controller.payloadEditor.editor.getModel().uri.toString()],
    });
    const items = [...panel().querySelectorAll('.schema-error-item')];
    const calls = diagnostics().mock.calls.length;
    controller.payloadEditor.setValue('[2]');
    expect(diagnostics()).toHaveBeenCalledTimes(calls); // each call restarts the JSON worker
    expect(items.map((item) => item.textContent.trim())).toEqual(['Line 3: Incorrect type', 'Line 4: Missing']);

    const { editor } = controller.payloadEditor;
    editor.setPosition.mockClear();
    items.forEach(click);
    expect(editor.setPosition.mock.calls).toEqual([
      [{ lineNumber: 3, column: 5 }], [{ lineNumber: 4, column: 1 }],
    ]);
    expect(editor.revealLineInCenter).toHaveBeenLastCalledWith(4);
    expect(editor.focus).toHaveBeenCalledTimes(2);
  });

  it('shows a valid payload and an invalid schema', async () => {
    await controller.init();
    controller.showSchemaErrors([]);
    expect(panel().textContent).toContain('Document is valid');
    controller.schemaEditor.setValue('{');
    expect(panel().textContent.trim()).toBe('Invalid JSON Schema syntax');
    expect(panel().querySelector('.clickable')).toBeNull();
  });

  it('shows the result of the worker when it arrives', async () => {
    await controller.init();
    const { uri } = controller.payloadEditor.editor.getModel();
    monaco.editor.getModelMarkers.mockReturnValue([{ startLineNumber: 1, message: 'Late' }]);
    monaco.editor.fireMarkers(['inmemory://other']);
    expect(panel().textContent).toContain('Document is valid');
    monaco.editor.fireMarkers([uri]);
    expect(panel().textContent).toContain('Line 1: Late');
    // A late result does not hide the error of the schema itself
    controller.schemaEditor.setValue('{');
    monaco.editor.fireMarkers([uri]);
    expect(panel().textContent.trim()).toBe('Invalid JSON Schema syntax');
  });

  it('uses an object schema when the schema is empty', async () => {
    await controller.init();
    controller.schemaEditor.setValue('');
    expect(diagnostics().mock.lastCall[0].schemas[0].schema).toEqual({ type: 'object' });
  });

  it('shows results without icons and ignores a missing panel', () => {
    vi.stubGlobal('lucide', undefined);
    controller.showSchemaErrors(null);
    expect(panel().textContent).toContain('Document is valid');
    controller.showSchemaErrors(['Problem']);
    expect(panel().textContent.trim()).toBe('Problem');
    panel().remove();
    expect(() => controller.showSchemaErrors([])).not.toThrow();
  });

  it('generates a schema from the payload', async () => {
    await controller.init();
    controller.payloadEditor.setValue('[1]');
    click(document.querySelector('.btn-schema-generate'));
    expect(JSON.parse(controller.schemaEditor.getValue())).toEqual({ type: 'array', items: { type: 'integer' } });
    controller.payloadEditor.setValue('');
    controller.generateSchema();
    expect(JSON.parse(controller.schemaEditor.getValue())).toEqual({ type: 'object', properties: {} });
    expect(app.showToast).toHaveBeenLastCalledWith('Schema generated!', 'success');

    app.showToast.mockClear();
    vi.stubGlobal('SchemaUtils', undefined);
    controller.generateSchema();
    expect(app.showToast).not.toHaveBeenCalled();
    controller.payloadEditor.setValue('{');
    controller.generateSchema();
    expect(app.showToast.mock.lastCall[0]).toMatch(/^Invalid JSON payload: /);
  });

  it('resizes the panes within limits', async () => {
    await controller.init();
    setSize(byId('schema-editors-container'), { width: 1000 });
    setSize(byId('schema-panel'), { height: 500 });
    setSize(byId('schema-errors-container'), { height: 150 });
    const left = byId('schema-payload-container');
    const errors = byId('schema-errors-container');
    drag(byId('schema-splitter'), [500, 0], [300, 0]);
    expect(left.style.flex).toBe('0 0 30%');
    drag(byId('schema-splitter'), [500, 0], [5000, 0]);
    expect(left.style.flex).toBe('0 0 90%');
    drag(byId('schema-resize-handle'), [0, 300], [0, 250]);
    expect(errors.style.height).toBe('200px');
    drag(byId('schema-resize-handle'), [0, 300], [0, -900]);
    expect(errors.style.height).toBe('400px');
    expect(controller.payloadEditor.editor.layout).toHaveBeenCalledTimes(4);
  });

  it('works without handles and replaces an old abort controller', async () => {
    byId('schema-resize-handle').remove();
    byId('schema-splitter').remove();
    const old = (controller.schemaAbortController = new AbortController());
    await controller.init();
    expect(old.signal.aborted).toBe(true);
  });

  describe('fixed bugs', () => {
    it('#1 escapes validation messages (XSS)', () => {
      controller.showSchemaErrors([{ startLineNumber: 1, message: 'Missing property "<img src=x>"' }]);
      expect(panel().querySelector('img')).toBeNull();
    });
    it('#12 writes tree changes to the payload', async () => {
      await controller.init();
      const { payloadEditor } = controller;
      payloadEditor.setValue('{"a":1,"b":2}');
      payloadEditor.switchMode('tree');
      payloadEditor.treeView.removeNodeAtPath(['a']);
      expect(JSON.parse(payloadEditor.getValue())).toEqual({ b: 2 });
    });
  });
});
