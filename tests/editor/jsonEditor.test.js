import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, click, createJsonEditor, toast } from '../helpers/dom.js';

let editor;
const button = (selector) => editor.wrapper.querySelector(selector);
const stored = (id = 'left') =>
  StorageUtils.loadFromIndexedDB(StorageUtils.KEYS.WORKSPACE_CONTENT + id);
const fakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

beforeEach(async () => {
  editor = await createJsonEditor();
  App.editors = [editor];
});

describe('JsonEditor start', () => {
  it('restores the content, the mode and autoformat', async () => {
    await StorageUtils.saveToIndexedDB(StorageUtils.KEYS.WORKSPACE_CONTENT + 'x', '[1]');
    StorageUtils.save(StorageUtils.KEYS.WORKSPACE_MODE + 'x', 'tree');
    StorageUtils.save(StorageUtils.KEYS.WORKSPACE_AUTOFORMAT + 'x', 'true');
    const restored = await createJsonEditor('x');
    expect([restored.getValue(), restored.mode, restored.autoFormatEnabled]).toEqual(['[1]', 'tree', true]);
  });

  it('uses text mode by default and accepts calls before Monaco is ready', () => {
    vi.stubGlobal('lucide', undefined);
    const early = new JsonEditor(document.body, 'early');
    expect(early.mode).toBe('text');
    early.setValue('ignored');
    expect(early.getValue()).toBe('');
    return early.ready;
  });

  it('becomes the active editor on focus', () => {
    editor.editor.fireFocus();
    expect(App.activeEditor).toBe(editor);
  });
});

describe('JsonEditor primary toolbar', () => {
  it('creates, loads the example and opens the URL modal', () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="url-modal" class="hidden"></div>');
    click(button('.btn-example'));
    expect(editor.getValue()).toBe(TextEditor.getDefaultJson());
    click(button('.btn-new'));
    expect(editor.getValue()).toBe('{}');
    click(button('.btn-import-url'));
    expect(App.pendingImportTarget).toBe(editor);
    expect(byId('url-modal').className).toBe('');
  });

  it('imports the selected file', async () => {
    const input = button('.hidden-file-input');
    const openPicker = vi.spyOn(input, 'click').mockImplementation(() => {});
    click(button('.btn-import-file'));
    expect(openPicker).toHaveBeenCalledOnce();

    let files = [];
    Object.defineProperty(input, 'files', { get: () => files });
    input.dispatchEvent(new Event('change'));
    expect(toast()).toBeUndefined();
    files = [new File(['{"a":1}'], 'data.json')];
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(toast()).toBe('File loaded'));
    expect(editor.getValue()).toBe('{\n  "a": 1\n}');
  });

  it.each([['d.csv', 'a;b\n1;2', [{ a: 1, b: 2 }]], ['d.yaml', 'a: 1', { a: 1 }], ['D.YML', 'a: 2', { a: 2 }], ['D.CSV', 'a\n1', [{ a: 1 }]]])(
    'converts %s',
    async (name, content, expected) => {
      editor.importFile(new File([content], name));
      await vi.waitFor(() => expect(JSON.parse(editor.getValue())).toEqual(expected));
    }
  );

  it('reports conversion errors and keeps the content', () => {
    editor.setValue('[0]');
    editor.handleImportContent('a: b: c', 'd.yaml');
    expect(toast()).toMatch(/^YAML Error: /);
    editor.handleImportContent('', 'd.yaml');
    expect(toast()).toMatch(/^YAML Error: .*empty/);
    vi.spyOn(CsvUtils, 'csvToJson').mockImplementation(() => {
      throw new Error('bad row');
    });
    editor.handleImportContent('a', 'd.csv');
    expect(toast()).toBe('CSV Error: bad row');
    expect(editor.getValue()).toBe('[0]');
  });

  it.each([
    ['[1]', ['/report.csv', 'json'], [1]],
    ['[1]', ['/data.json', 'old.csv'], [1]],
    ['a\n1', ['/export', 'report.csv', 'abc'], [{ a: 1 }]],
  ])('selects the format of %j from %j', (content, names, expected) => {
    editor.handleImportContent(content, ...names);
    expect(JSON.parse(editor.getValue())).toEqual(expected);
  });

  it('loads text that is not JSON as is', () => {
    editor.handleImportContent('{oops', 'd.json');
    expect(editor.getValue()).toBe('{oops');
  });

  it('exports the content, but not an empty editor', () => {
    const names = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      names.push(this.download);
    });
    click(button('.btn-export'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    editor.setValue('');
    editor.exportFile();
    expect(names).toEqual(['data-left.json']);
  });

  it('adds custom buttons on each side', () => {
    const onClick = vi.fn();
    const left = editor.addPrimaryButton({ icon: 'x', title: 'L', label: 'Go', className: 'c', position: 'left', onClick });
    vi.stubGlobal('lucide', undefined);
    const right = editor.addPrimaryButton({ icon: 'x', title: 'R', position: 'right' });
    click(left);
    expect(onClick).toHaveBeenCalledOnce();
    expect(button('.toolbar-group-left').firstChild).toBe(left);
    expect(button('.primary-toolbar .toolbar-group-right').lastChild).toBe(right);
    editor.primaryToolbar.innerHTML = '';
    expect(editor.addPrimaryButton({ icon: 'x' })).toBeUndefined();
    editor.primaryToolbar = null;
    expect(editor.addPrimaryButton({ icon: 'x' })).toBeUndefined();
  });
});

describe('JsonEditor paths', () => {
  const path = () => editor.statusBar.querySelector('.status-path');

  it('shows the path at the cursor and copies it on click', () => {
    editor.setValue('{"a b":\n[1, {"c": 2}]}');
    editor.editor.fireCursor({ lineNumber: 2, column: 11 });
    const [js, pointer] = path().querySelectorAll('.path-display');
    expect(js.textContent).toBe('JS: ["a b"][1].c');
    click(pointer);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('/a b/1/c');
    expect(toast()).toBe('Path copied');
  });

  it('clears the path when it cannot be computed', () => {
    editor.updatePathDisplay('.a', '/a');
    vi.spyOn(JsonUtils, 'getPathAtOffset').mockReturnValueOnce(null);
    editor.onCursorChange({ position: { lineNumber: 1, column: 1 } });
    expect(path().innerHTML).toBe('');

    editor.updatePathDisplay('.a', '/a');
    JsonUtils.getPathAtOffset.mockImplementation(() => {
      throw new Error('x');
    });
    editor.onCursorChange({ position: { lineNumber: 1, column: 1 } });
    expect(path().innerHTML).toBe('');
  });

  it('does nothing without JsonUtils or without the status element', () => {
    path().remove();
    editor.updatePathDisplay('.a', '/a');
    vi.stubGlobal('JsonUtils', undefined);
    editor.onCursorChange({});
    expect(path()).toBeNull();
  });
});

describe('JsonEditor modes', () => {
  const activePanel = () => editor.mainContent.querySelector('.editor-panel.active')?.id;

  it('switches between text, tree and table and refreshes the current view', () => {
    editor.setValue('[{"a":1}]');
    editor.switchMode('tree');
    expect(activePanel()).toBe('tree-panel-left');
    editor.switchMode('table');
    editor.setValue('[{"a":2}]');
    expect(activePanel()).toBe('table-panel-left');
    expect(button('.json-table tbody').textContent).toBe('02');
    editor.switchMode('tree');
    expect(button('.tree-container').textContent).toContain('a: 2');
    editor.switchMode('text');
    expect(activePanel()).toBe('text-panel-left');
    expect(StorageUtils.load(StorageUtils.KEYS.WORKSPACE_MODE + 'left')).toBe('text');
  });

  it('uses text mode for an unknown mode', () => {
    editor.switchMode('unknown');
    expect(activePanel()).toBe('text-panel-left');
    expect(editor.mode).toBe('text');
  });

  it('expands and collapses in text and tree modes only', () => {
    editor.expandAll();
    editor.collapseAll();
    expect(editor.editor.trigger.mock.calls.map((call) => call[1])).toEqual(['editor.unfoldAll', 'editor.foldAll']);
    editor.setValue('{"a":{"b":1}}');
    editor.switchMode('tree');
    editor.collapseAll();
    expect(button('.tree-container').textContent).not.toContain('b: 1');
    editor.expandAll();
    expect(button('.tree-container').textContent).toContain('b: 1');
    editor.switchMode('table');
    editor.expandAll();
    editor.collapseAll();
    expect(editor.editor.trigger).toHaveBeenCalledTimes(2);
  });
});

describe('JsonEditor content changes', () => {
  it('saves once after a series of changes', async () => {
    const save = vi.spyOn(StorageUtils, 'saveToIndexedDB');
    fakeTimers();
    editor.setValue('[1]');
    editor.setValue('[2]');
    vi.advanceTimersByTime(500);
    expect(save).toHaveBeenCalledOnce();
    await save.mock.results[0].value;
    expect(await stored()).toBe('[2]');
  });

  it('shows the size and the validity', () => {
    editor.setValue('{\n}');
    expect(editor.statusBar.textContent).toMatch(/Valid JSON[\s\S]*3 bytes[\s\S]*2 lines/);
  });

  it('offers a repair for repairable content', () => {
    editor.setValue('{a: 1}');
    expect(button('.status-validation').className).toContain('error');
    click(button('.btn-repair-status'));
    expect(editor.getValue()).toBe('{"a": 1}');

    vi.stubGlobal('lucide', undefined);
    editor.setValue('{a: 1}');
    expect(button('.btn-repair-status')).not.toBeNull();
  });

  it('offers no repair when the repair fails or changes nothing', () => {
    editor.setValue('');
    expect(button('.btn-repair-status')).toBeNull();
    vi.spyOn(JsonUtils, 'repair').mockImplementation((text) => text);
    editor.setValue('{a: 1}');
    expect(button('.btn-repair-status')).toBeNull();
  });

  it('formats valid text after a delay when autoformat is on', () => {
    editor.setValue('{"a":1}');
    editor.toggleAutoFormat();
    expect(editor.getValue()).toBe('{\n  "a": 1\n}');
    expect(toast()).toBe('Autoformat enabled');

    fakeTimers();
    const format = vi.spyOn(editor, 'autoFormat');
    const wait = () => vi.advanceTimersByTime(800);
    editor.setValue('{bad');
    wait();
    expect(format).not.toHaveBeenCalled();
    editor.setValue('{"a":2}');
    wait();
    expect(editor.getValue()).toBe('{\n  "a": 2\n}');
    const save = vi.spyOn(StorageUtils, 'saveToIndexedDB');
    vi.advanceTimersByTime(500);
    expect(save.mock.lastCall[1]).toBe('{\n  "a": 2\n}');
    expect(format).toHaveBeenCalledOnce();

    // An undo or a redo is not a reason to format
    editor.undo();
    wait();
    expect(editor.getValue()).toBe('{"a":2}');
    editor.redo();
    editor.setValue('{"a":3}');
    editor.setValue('{"a":3');
    wait();
    expect(format).toHaveBeenCalledOnce();

    // Formatted text needs no change
    editor.setValue('{\n  "a": 4\n}');
    editor.editor.executeEdits.mockClear();
    wait();
    expect(format).toHaveBeenCalledTimes(2);
    expect(editor.editor.executeEdits).not.toHaveBeenCalled();

    editor.setValue('{"a":5}');
    editor.toggleAutoFormat();
    expect(toast()).toBe('Autoformat disabled');
    wait();
    expect(editor.getValue()).toBe('{"a":5}');
  });

  it('keeps the cursor visible when autoformat moves it, but does not scroll to a hidden cursor', () => {
    const { revealPositionInCenterIfOutsideViewport: reveal, getScrollTop } = editor.editor;
    editor.setValue('{"a":1}');
    editor.autoFormat();
    expect(reveal).toHaveBeenCalledOnce();
    editor.setValue('{"a":1}');
    getScrollTop.mockReturnValue(1000);
    editor.autoFormat();
    expect(reveal).toHaveBeenCalledOnce();
  });

  it('keeps the cursor next to a value when autoformat adds a line end', () => {
    editor.setValue('{"a":1}');
    editor.editor.setPosition({ lineNumber: 1, column: 7 });
    editor.autoFormat();
    expect(editor.editor.getPosition()).toEqual({ lineNumber: 2, column: 9 });
  });

  it('replaces only the changed part, and never half of an emoji', () => {
    const edits = () => editor.editor.executeEdits.mock.lastCall[1];
    editor.setValue('["ab😀c"]');
    editor.setValue('["ab😁c"]');
    expect(edits()[0].text).toBe('😁');
    // U+1F600 and U+1FA00 have the same second half
    editor.setValue('["ab\u{1F600}c"]');
    editor.setValue('["ab\u{1FA00}c"]');
    expect(edits()[0].text).toBe('\u{1FA00}');
    expect(editor.getValue()).toBe('["ab\u{1FA00}c"]');
    editor.setValue('[1,\r\n2]');
    expect(editor.getValue()).toBe('[1,\n2]');
    editor.editor.executeEdits.mockClear();
    editor.setValue('[1,\n2]');
    expect(editor.editor.executeEdits).not.toHaveBeenCalled();
  });
});

describe('JsonEditor actions', () => {
  it('formats, compacts, repairs and sorts', () => {
    editor.setValue('{"b":1,"a":2}');
    editor.format();
    expect(editor.getValue()).toBe('{\n  "b": 1,\n  "a": 2\n}');
    editor.sort();
    expect(toast()).toBe('JSON keys sorted alphabetically');
    editor.compact();
    expect(editor.getValue()).toBe('{"a":2,"b":1}');
    editor.sort(true);
    expect(toast()).toBe('JSON keys sorted descending');
    expect(Object.keys(JSON.parse(editor.getValue()))).toEqual(['b', 'a']);
    editor.setValue("['x']");
    editor.repair();
    expect(editor.getValue()).toBe('["x"]');
    editor.validate();
    expect(toast()).toBe('Valid JSON');
  });

  it('keeps invalid content when an action fails', () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => {});
    editor.setValue('');
    editor.format();
    editor.compact();
    editor.repair();
    expect(logError).toHaveBeenCalledTimes(3);
    editor.sort();
    expect(toast()).toMatch(/^Cannot sort: /);
    expect(editor.getValue()).toBe('');
  });

  it('undoes, redoes and drops the redo steps after a new change', () => {
    ['[1]', '[2]'].forEach((value) => editor.setValue(value));
    editor.undo();
    editor.undo();
    editor.undo();
    expect(editor.getValue()).toBe('{}');
    editor.redo();
    expect(editor.getValue()).toBe('[1]');
    editor.setValue('[3]');
    editor.redo();
    expect(editor.getValue()).toBe('[3]');
  });

  it('shows the undone content in the tree and updates the buttons', () => {
    const enabled = () => ['.btn-undo', '.btn-redo'].map((selector) => !button(selector).disabled);
    expect(enabled()).toEqual([false, false]);
    editor.setValue('{"a":1}');
    editor.switchMode('tree');
    editor.setValue('{"b":1}');
    editor.undo();
    expect(button('.tree-container').textContent).toContain('a: 1');
    expect(enabled()).toEqual([true, true]);
  });

  it('copies as JSON and as YAML', async () => {
    editor.setValue('{"a":1}');
    await editor.copyToClipboard();
    expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith('{"a":1}');
    expect(toast()).toBe('Copied to clipboard');
    await editor.copyAsYaml();
    expect(navigator.clipboard.writeText).toHaveBeenLastCalledWith('a: 1\n');
    expect(toast()).toBe('Copied as YAML to clipboard');
  });

  it('reports copy errors', async () => {
    navigator.clipboard.writeText.mockRejectedValue(new Error('denied'));
    await editor.copyToClipboard();
    expect(toast()).toBe('Failed to copy: denied');
    await editor.copyAsYaml();
    expect(toast()).toBe('Failed to convert to YAML: denied');
  });

  it('asks before it clears real content only', async () => {
    const confirm = vi.spyOn(Modal, 'confirm').mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    for (const empty of ['', '{}', ' [] ']) {
      editor.setValue(empty);
      await editor.confirmClear();
      expect(editor.getValue()).toBe('{}');
    }
    expect(confirm).not.toHaveBeenCalled();
    editor.setValue('[1]');
    await editor.confirmClear();
    expect(editor.getValue()).toBe('[1]');
    await editor.confirmClear();
    expect(editor.getValue()).toBe('{}');
  });
});

describe('JsonEditor fixed bugs', () => {
  it('#5 keeps large integers when it sorts and copies as YAML', async () => {
    editor.setValue('{"b":12345678901234567890,"a":1}');
    editor.sort();
    expect(editor.getValue()).toContain('12345678901234567890');
    await editor.copyAsYaml();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('a: 1\nb: 12345678901234567890\n');
  });
  it('#1 escapes the path (XSS)', () => {
    editor.updatePathDisplay('["<img src=x>"]', '/<img src=x>');
    expect(editor.statusBar.querySelector('img')).toBeNull();
  });
  it('#1 escapes the validation error (XSS)', () => {
    editor.setValue('<img src=x>');
    expect(editor.statusBar.querySelector('img')).toBeNull();
  });
});
