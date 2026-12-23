import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, click, drag, mountPage, setSize } from '../helpers/dom.js';

let app, controller;
const fakeEditor = (value) => ({
  getValue: () => value,
  setValue: vi.fn((next) => (value = next)),
});
const models = () => controller.diffEditor.getModel();
const summary = () => byId('diff-summary').textContent;
const patch = () => JSON.parse(controller.patchEditor.getValue());
const replaceB = [{ op: 'replace', path: '/a', value: 2 }];

beforeEach(() => {
  mountPage();
  app = { editors: [fakeEditor('{"a":1}'), fakeEditor('{"a":2}')], showToast: vi.fn() };
  controller = new CompareController(app);
});

describe('CompareController diff', () => {
  it('shows the summary and the patch of both editors', () => {
    controller.init();
    expect(summary()).toBe('~ a: 1 → 2');
    controller.diffEditor.fireUpdate();
    expect(patch()).toEqual(replaceB);
  });

  it('reuses the editors and disposes the old models', () => {
    controller.init();
    const old = models();
    // Monaco logs an error when it loses a model that it shows
    old.original.dispose.mockImplementation(() => expect(models()).not.toBe(old));
    app.editors[0].setValue('{"a":2}');
    controller.init();
    expect(monaco.editor.createDiffEditor).toHaveBeenCalledOnce();
    expect(old.original.dispose).toHaveBeenCalledOnce();
    expect(old.modified.dispose).toHaveBeenCalledOnce();
    expect(summary()).toContain('No differences found.');
  });

  it('writes edits back to the main editors, only when they differ', () => {
    controller.init();
    models().original.setValue('{"a":3}');
    models().modified.setValue('{"a":4}');
    models().original.setValue('{"a":3}');
    models().modified.setValue('{"a":4}');
    expect(app.editors[0].setValue.mock.calls).toEqual([['{"a":3}']]);
    expect(app.editors[1].setValue.mock.calls).toEqual([['{"a":4}']]);
    app.editors = [];
    expect(() => {
      models().original.setValue('1');
      models().modified.setValue('1');
    }).not.toThrow();
  });

  it('reports invalid JSON and keeps the last patch', () => {
    controller.init();
    controller.diffEditor.fireUpdate();
    models().original.setValue('{');
    controller.updateDiffSummary();
    expect(summary()).toBe('Invalid JSON for diff summary.');
    expect(patch()).toEqual(replaceB);
  });

  it('does not overwrite the patch while the user edits it', () => {
    controller.init();
    controller.patchEditor.hasWidgetFocus.mockReturnValue(true);
    controller.updateDiffSummary();
    expect(controller.patchEditor.getValue()).toBe('');
  });

  it('needs DiffUtils and the summary element', () => {
    controller.updateDiffSummary();
    controller.init();
    vi.stubGlobal('DiffUtils', undefined);
    controller.updateDiffSummary();
    expect(summary()).toBe('No changes detected.');
    byId('diff-summary').remove();
    expect(() => controller.updateDiffSummary()).not.toThrow();
  });
});

describe('CompareController patch editor', () => {
  it('applies a typed patch to the right side', () => {
    controller.init();
    controller.patchEditor.setValue('[{"op":"add","path":"/b","value":5}]');
    expect(JSON.parse(models().modified.getValue())).toEqual({ a: 1, b: 5 });
    expect(JSON.parse(app.editors[1].getValue())).toEqual({ a: 1, b: 5 });
    const { length } = app.editors[1].setValue.mock.calls;
    controller.patchEditor.setValue('[{"op":"add","path":"/b","value":5} ]');
    expect(app.editors[1].setValue).toHaveBeenCalledTimes(length);
  });

  it('keeps large numbers in the patch and in the patched text', () => {
    app.editors = [fakeEditor('{"id":12345678901234567890}'), fakeEditor('{"id":12345678901234567891}')];
    controller.init();
    controller.updateDiffSummary();
    expect(controller.patchEditor.getValue()).toContain('"value": 12345678901234567891');
    controller.patchEditor.setValue('[{"op":"add","path":"/n","value":98765432109876543210}]');
    expect(app.editors[1].getValue()).toBe('{\n  "id": 12345678901234567890,\n  "n": 98765432109876543210\n}');
  });

  it('ignores an incomplete patch and accepts empty editors', () => {
    controller.init();
    controller.patchEditor.setValue('[{');
    expect(models().modified.getValue()).toBe('{"a":2}');
    models().original.setValue('');
    app.editors = [];
    controller.patchEditor.setValue('');
    expect(models().modified.getValue()).toBe('{}');
  });

  it('needs the patch library', () => {
    controller.init();
    vi.stubGlobal('jsonpatch', undefined);
    controller.patchEditor.setValue('[]');
    expect(models().modified.getValue()).toBe('{"a":2}');
  });

  it('switches between the summary and the patch', () => {
    vi.useFakeTimers();
    controller.init();
    const select = (value) =>
      document.querySelector(`[name=diff-view][value=${value}]`).dispatchEvent(new Event('change'));
    const hidden = () =>
      ['diff-summary', 'diff-patch-editor', 'diff-patch-toolbar'].map((id) => byId(id).classList.contains('hidden'));
    select('patch');
    expect(hidden()).toEqual([true, false, false]);
    vi.advanceTimersByTime(10);
    expect(controller.patchEditor.layout).toHaveBeenCalledOnce();
    select('summary');
    expect(hidden()).toEqual([false, true, true]);
    controller.patchEditor = null;
    select('patch');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('runs the patch toolbar', async () => {
    controller.init();
    controller.diffEditor.fireUpdate();
    const { patchEditor } = controller;
    click(byId('btn-patch-format'));
    expect(patchEditor.formatDocument).toHaveBeenCalledOnce();
    click(byId('btn-patch-undo'));
    click(byId('btn-patch-redo'));
    expect(patchEditor.trigger.mock.calls.map((call) => call[1])).toEqual(['undo', 'redo']);
    click(byId('btn-patch-copy'));
    await vi.waitFor(() => expect(app.showToast).toHaveBeenCalledWith('Patches copied to clipboard', 'success'));
    expect(JSON.parse(navigator.clipboard.writeText.mock.lastCall[0])).toEqual(replaceB);
    click(byId('btn-patch-clear'));
    expect(patchEditor.getValue()).toBe('[]');
    expect(JSON.parse(models().modified.getValue())).toEqual({ a: 1 });
  });

  it('ignores the toolbar without a patch editor', () => {
    byId('diff-patch-editor').remove();
    byId('btn-patch-format').remove();
    vi.stubGlobal('lucide', undefined);
    controller.init();
    ['copy', 'undo', 'redo', 'clear'].forEach((name) => click(byId(`btn-patch-${name}`)));
    expect(controller.patchEditor).toBeNull();
    expect(app.showToast).not.toHaveBeenCalled();
  });
});

describe('CompareController layout', () => {
  it('resizes the summary within limits', () => {
    controller.init();
    setSize(byId('compare-panel'), { height: 500 });
    setSize(byId('diff-summary-wrapper'), { height: 100 });
    const height = () => byId('compare-panel').style.getPropertyValue('--diff-summary-height');
    drag(byId('diff-resize-handle'), [0, 300], [0, 250]);
    expect(height()).toBe('150px');
    expect(controller.patchEditor.layout).not.toHaveBeenCalled();
    controller.currentDiffView = 'patch';
    drag(byId('diff-resize-handle'), [0, 300], [0, -900]);
    expect(height()).toBe('400px');
    expect(controller.patchEditor.layout).toHaveBeenCalledOnce();
  });

  it('works on a partial page', () => {
    byId('monaco-diff-container').remove();
    byId('diff-resize-handle').remove();
    controller.init();
    expect(controller.diffEditor).toBeNull();
  });
});
