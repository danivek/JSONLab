import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, click, drag, mountPage, press, setSize, toast } from '../helpers/dom.js';

const contentKey = (id) => StorageUtils.KEYS.WORKSPACE_CONTENT + id;
const left = () => App.editors[0];
const right = () => App.editors[1];
const shown = (id) => byId(id).style.display !== 'none';

async function start({ mode, content, state } = {}) {
  if (mode) StorageUtils.save(StorageUtils.KEYS.GLOBAL_VIEW_MODE, mode);
  for (const [id, value] of Object.entries(content ?? {})) {
    await StorageUtils.saveToIndexedDB(contentKey(id), value);
  }
  if (state) location.hash = new URL(await ShareUtils.generateShareUrl(JSON.stringify(state))).hash;
  App.bindHeaderEvents();
  await App.init();
  if (state) await vi.waitFor(() => expect(toast()).toBeDefined());
}

beforeEach(() => {
  mountPage();
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('App start', () => {
  it('starts when the DOM is ready', async () => {
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await vi.waitFor(() => expect(console.log).toHaveBeenCalledWith('JSON Lab initialized'));
    expect(App.editors).toHaveLength(2);
  });

  it('loads the example in both editors on the first visit', async () => {
    await start();
    expect(left().getValue()).toBe(TextEditor.getDefaultJson());
    expect(right().getValue()).toBe(TextEditor.getDefaultJson());
    expect(App.activeEditor).toBe(left());
    expect(shown('editor-wrapper-right')).toBe(false);
  });

  it('restores the saved content', async () => {
    await start({ content: { left: '[1]', right: '[2]' } });
    expect([left().getValue(), right().getValue()]).toEqual(['[1]', '[2]']);
  });

  it('keeps the right content when only the left one is missing', async () => {
    await start({ content: { right: '[2]' } });
    expect(left().getValue()).toBe(TextEditor.getDefaultJson());
    expect(right().getValue()).toBe('[2]');
  });
});

describe('App modes', () => {
  it.each([
    ['normal', 'editors-container'],
    ['split', 'editors-container'],
    ['compare', 'compare-panel'],
    ['query', 'query-panel'],
    ['schema', 'schema-panel'],
  ])('opens %s from the header', async (mode, panelId) => {
    await start();
    click(byId(`btn-mode-${mode}`));
    const panels = ['editors-container', 'compare-panel', 'query-panel', 'schema-panel'];
    expect(panels.filter(shown)).toEqual([panelId]);
    expect(document.querySelector('.header-actions .active').id).toBe(`btn-mode-${mode}`);
    expect(StorageUtils.load(StorageUtils.KEYS.GLOBAL_VIEW_MODE)).toBe(mode);
    expect(shown('editors-splitter')).toBe(mode === 'split');
  });

  it('switches with partial elements', async () => {
    await start();
    App.copyToRightBtn = null;
    ['editor-wrapper-left', 'editor-wrapper-right', 'editors-splitter'].forEach((id) => byId(id).remove());
    await App.switchGlobalMode('normal');
    await App.switchGlobalMode('split');
    expect(shown('editors-container')).toBe(true);
    expect(() => App.initSplitResizer()).not.toThrow();
  });

  it('copies between the editors', async () => {
    await start({ mode: 'split', content: { left: '[1]', right: '[2]' } });
    click(document.querySelector('.btn-copy-right'));
    expect(right().getValue()).toBe('[1]');
    expect(toast()).toBe('Copied to Right Editor');
    right().setValue('[3]');
    click(document.querySelector('[title="Copy content to Left Editor"]'));
    expect(left().getValue()).toBe('[3]');
    expect(toast()).toBe('Copied to Left Editor');
  });

  it('resizes the split view within limits', async () => {
    await start({ mode: 'split' });
    setSize(byId('editors-container'), { width: 1000 });
    drag(byId('editors-splitter'), [500, 0], [250, 0]);
    expect(byId('editor-wrapper-left').style.flex).toBe('0 0 25%');
    drag(byId('editors-splitter'), [500, 0], [0, 0]);
    expect(byId('editor-wrapper-left').style.flex).toBe('0 0 10%');
    expect(left().editor.layout).toHaveBeenCalled();
  });
});

describe('App theme', () => {
  it('updates every open editor', async () => {
    await start();
    for (const mode of ['compare', 'query', 'schema']) await App.switchGlobalMode(mode);
    const { diffEditor, patchEditor } = App.compareManager;
    const { queryInputEditor, queryOutputEditor } = App.queryManager;
    const { payloadEditor, schemaEditor } = App.schemaManager;
    const editors = [
      left().editor, right().editor, diffEditor, patchEditor, queryInputEditor, queryOutputEditor,
      payloadEditor.editor, schemaEditor.editor,
    ];
    editors.forEach((editor) => editor.layout.mockClear());
    click(byId('btn-theme'));
    expect(monaco.editor.setTheme).toHaveBeenLastCalledWith('json-dark');
    editors.forEach((editor) => expect(editor.layout).toHaveBeenCalledOnce());
  });

  it('skips editors that are not ready, and a missing Monaco', () => {
    App.editors = [{ editor: null }];
    App.updateTheme();
    expect(monaco.editor.setTheme).toHaveBeenCalledOnce();
    vi.stubGlobal('monaco', undefined);
    expect(() => App.updateTheme()).not.toThrow();
  });
});

describe('App actions and shortcuts', () => {
  it('forwards global actions to the active editor', () => {
    const actions = {
      format: 'format', compact: 'compact', validate: 'validate', repair: 'repair', undo: 'undo',
      redo: 'redo', copyToClipboard: 'copyToClipboard', clear: 'confirmClear', switchMode: 'switchMode',
    };
    const editor = Object.fromEntries(Object.values(actions).map((name) => [name, vi.fn()]));
    Object.keys(actions).forEach((name) => expect(() => App[name]()).not.toThrow());
    App.activeEditor = editor;
    Object.keys(actions).forEach((name) => App[name]('tree'));
    Object.values(editor).forEach((method) => expect(method).toHaveBeenCalledOnce());
    expect(editor.switchMode).toHaveBeenCalledWith('tree');
  });

  it('handles the keyboard shortcuts', async () => {
    await start({ content: { left: '[1]' } });
    left().setValue('[2]');
    press('z');
    expect(left().getValue()).toBe('[2]');
    press('z', { ctrlKey: true });
    expect(left().getValue()).toBe('[1]');
    press('y', { metaKey: true });
    expect(left().getValue()).toBe('[2]');
    press('F', { ctrlKey: true, shiftKey: true });
    expect(left().getValue()).toBe('[\n  2\n]');
    press('d', { ctrlKey: true, shiftKey: true });
    expect(Theme.get()).toBe('light');
    press('d', { ctrlKey: true });
    expect(Theme.get()).toBe('dark');
  });

  it('opens and closes the shortcuts popover', async () => {
    await start();
    const popover = byId('shortcuts-popover');
    const isOpen = () => !popover.classList.contains('hidden');
    const toggle = () => click(byId('btn-shortcuts'));
    toggle();
    click(popover);
    press('a');
    expect(isOpen()).toBe(true);
    press('Escape');
    expect(isOpen()).toBe(false);
    toggle();
    click(document.body);
    expect(isOpen()).toBe(false);
    toggle();
    toggle();
    expect(isOpen()).toBe(false);
  });

  it('ignores a missing popover', () => {
    byId('shortcuts-popover').remove();
    expect(() => App.initShortcutsPopover()).not.toThrow();
  });

  it('replaces the toast and removes it after 3 seconds', () => {
    vi.useFakeTimers();
    App.showToast('first');
    App.showToast('second', 'error');
    expect(document.querySelectorAll('.toast')).toHaveLength(1);
    expect(document.querySelector('.toast').className).toBe('toast error');
    vi.advanceTimersByTime(3000);
    expect(toast()).toBeUndefined();
  });
});

describe('App URL import', () => {
  const respond = (body, init) =>
    vi.spyOn(window, 'fetch').mockImplementation(async () => new Response(body, init));

  it('imports into the editor that opened the modal', async () => {
    await start();
    respond('a,b\n1,2');
    App.pendingImportTarget = right();
    click(byId('btn-url-load'));
    expect(fetch).not.toHaveBeenCalled();
    byId('url-input').value = 'https://example.com/data.csv';
    click(byId('btn-url-load'));
    await vi.waitFor(() => expect(toast()).toBe('File loaded'));
    expect(JSON.parse(right().getValue())).toEqual([{ a: 1, b: 2 }]);
    expect(App.pendingImportTarget).toBeNull();
  });

  it('uses the active editor, then the left one', async () => {
    await start();
    respond('[7]');
    App.setActiveEditor(right());
    await App.importFromUrl('https://example.com/a.json');
    expect(JSON.parse(right().getValue())).toEqual([7]);
    App.activeEditor = null;
    await App.importFromUrl('https://example.com/a.json');
    expect(JSON.parse(left().getValue())).toEqual([7]);
  });

  it('cancels and reports network errors', async () => {
    await start();
    App.pendingImportTarget = right();
    click(byId('btn-url-cancel'));
    expect(App.pendingImportTarget).toBeNull();
    vi.spyOn(window, 'fetch').mockRejectedValue(new Error('offline'));
    await App.importFromUrl('https://example.com');
    expect(toast()).toBe('Failed to load URL: offline');
  });

  describe('fixed bugs', () => {
    it('#7 keeps the content when the server returns an error', async () => {
      await start({ content: { left: '[1]' } });
      respond('<h1>Not found</h1>', { status: 404 });
      await App.importFromUrl('https://example.com/a.json');
      expect(left().getValue()).toBe('[1]');
    });
    it('converts a file that the query of the URL names', async () => {
      await start({ content: { left: '[1]' } });
      respond('a\n1');
      await App.importFromUrl('https://example.com/export?file=report.csv&token=abc');
      expect(JSON.parse(left().getValue())).toEqual([{ a: 1 }]);
    });
    it('#10 converts YAML from a URL', async () => {
      await start({ content: { left: '[1]' } });
      respond('a: 1');
      await App.importFromUrl('https://example.com/a.yaml?version=2#top');
      expect(left().getValue()).toBe('{\n  "a": 1\n}');
    });
  });
});

describe('App sharing', () => {
  async function shareAndRead() {
    navigator.clipboard.writeText.mockClear();
    click(byId('btn-share-global'));
    await vi.waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledOnce());
    const url = new URL(navigator.clipboard.writeText.mock.lastCall[0]);
    return JSON.parse(await ShareUtils.decompress(url.hash.replace('#share=', '')));
  }

  it('shares the state of each mode', async () => {
    await start({ content: { left: '[1]', right: '[2]' } });
    const editors = { l: { c: '[1]', m: 'text' }, r: { c: '[2]', m: 'text' } };
    expect(await shareAndRead()).toEqual({ m: 'normal', ...editors });

    await App.switchGlobalMode('query');
    byId('query-input').value = '$[0]';
    expect(await shareAndRead()).toEqual({ m: 'query', ...editors, q: { i: '$[0]', e: 'jsonpath' } });
    document.querySelectorAll('[name=query-engine]').forEach((radio) => radio.remove());
    expect(App.getWorkspaceState().q.e).toBe('jsonpath');

    await App.switchGlobalMode('schema');
    expect(await shareAndRead()).toEqual({ m: 'schema', s: { p: '{}', s: '{}' } });

    document.querySelectorAll('.header-actions .active').forEach((el) => el.classList.remove('active'));
    expect(App.getWorkspaceState().m).toBe('normal');
  });

  it('reports a share error', async () => {
    await start();
    navigator.clipboard.writeText.mockRejectedValue(new Error('denied'));
    click(byId('btn-share-global'));
    await vi.waitFor(() => expect(toast()).toBe('Error creating snippet: denied'));
  });

  it('loads a shared workspace and cleans the URL', async () => {
    await start({ state: { m: 'split', l: { c: '[1]', m: 'tree' }, r: { c: '[2]', m: 'table' } } });
    expect(toast()).toBe('Shared workspace loaded!');
    expect([left().getValue(), left().mode]).toEqual(['[1]', 'tree']);
    expect([right().getValue(), right().mode]).toEqual(['[2]', 'table']);
    expect(location.hash).toBe('');
  });

  it('reports a damaged link', async () => {
    location.hash = '#share=%%%';
    await start();
    await vi.waitFor(() => expect(toast()).toBe('Failed to load shared workspace'));
  });

  it('loads a link that the user opens in the same tab, and asks before it replaces unsaved text', async () => {
    await start();
    left().setValue('{"own":1}');
    const confirm = vi.spyOn(Modal, 'confirm').mockResolvedValue(true);
    const url = await ShareUtils.generateShareUrl(JSON.stringify({ l: { c: '[1]' } }));
    location.hash = new URL(url).hash;
    await vi.waitFor(() => expect(toast()).toBe('Shared workspace loaded!'));
    expect(confirm).toHaveBeenCalledOnce();
    expect(left().getValue()).toBe('[1]');
  });

  it('asks only for the last link when a second one arrives', async () => {
    await start();
    left().setValue('{"own":1}');
    for (const content of ['[1]', '[2]']) {
      const url = await ShareUtils.generateShareUrl(JSON.stringify({ l: { c: content } }));
      location.hash = new URL(url).hash;
      await vi.waitFor(() => expect(byId('confirm-ok')).not.toBeNull());
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(document.querySelectorAll('#confirm-ok')).toHaveLength(1);
    expect(toast()).toBeUndefined();
    click(byId('confirm-ok'));
    await vi.waitFor(() => expect(toast()).toBe('Shared workspace loaded!'));
    expect(left().getValue()).toBe('[2]');
  });

  it('restores a shared query and runs it', async () => {
    await start({ content: { left: '{"a":0}', right: '[2]' } });
    await App.loadWorkspaceState({ m: 'query', l: { c: '{"a":1}' }, q: { i: 'a', e: 'jmespath' } });
    expect(document.querySelector('[name=query-engine]:checked').value).toBe('jmespath');
    expect(App.queryManager.queryOutputEditor.getValue()).toBe('1');
  });

  it('restores a schema when the schema editors are open', async () => {
    await start({ mode: 'schema' });
    const values = () =>
      [App.schemaManager.payloadEditor, App.schemaManager.schemaEditor].map((editor) => editor.getValue());
    await App.loadWorkspaceState({ m: 'schema', s: { p: '[1]', s: '{"type":"array"}' } });
    expect(values()).toEqual(['[1]', '{"type":"array"}']);
    await App.loadWorkspaceState({ m: 'schema', s: {} });
    expect(values()).toEqual(['{}', '{}']);
  });

  it('accepts incomplete and unknown states', async () => {
    await start({ content: { left: '[1]', right: '[2]' } });
    await App.loadWorkspaceState(null);
    await App.loadWorkspaceState({});
    expect([left().getValue(), right().getValue()]).toEqual(['[1]', '[2]']);
    await App.loadWorkspaceState({ m: 'unknown', l: {}, r: {} });
    expect([left().getValue(), right().getValue()]).toEqual(['{}', '{}']);
    expect(shown('editors-container')).toBe(true);

    await App.loadWorkspaceState({ m: 'query', q: {} });
    expect(byId('query-input').value).toBe('');
    expect(document.querySelector('[name=query-engine]:checked').value).toBe('jsonpath');
    byId('query-input').remove();
    await App.loadWorkspaceState({ m: 'query', q: {} });

    byId('schema-payload-container').remove();
    await App.loadWorkspaceState({ m: 'schema', s: {} });
    expect(App.schemaManager.payloadEditor).toBeNull();
  });
});

describe('App fixed bugs', () => {
  beforeEach(() => vi.spyOn(Modal, 'confirm').mockResolvedValue(true));
  const own = { left: '{"x":"OWN"}', right: '{"x":"OWN"}' };
  const shared = { l: { c: '{"x":"SHARED"}' }, r: { c: '{"x":"SHARED"}' } };

  it('#3 shows the shared content in query mode', async () => {
    await start({ content: own, state: { m: 'query', ...shared, q: { i: '$.x', e: 'jsonpath' } } });
    expect(App.queryManager.queryInputEditor.getValue()).toBe(shared.l.c);
  });
  it('#3 shows the shared content in compare mode', async () => {
    await start({ content: own, state: { m: 'compare', ...shared } });
    expect(App.compareManager.diffEditor.getModel().original.getValue()).toBe(shared.l.c);
  });
  it('#3 loads a shared schema on the first visit', async () => {
    await start({ state: { m: 'schema', s: { p: '[1]', s: '{"type":"array"}' } } });
    expect(App.schemaManager.payloadEditor.getValue()).toBe('[1]');
  });
  describe('#4 confirmation before a share link replaces content', () => {
    const state = { m: 'normal', ...shared };

    it('keeps the content when the user cancels', async () => {
      const confirm = vi.spyOn(Modal, 'confirm').mockResolvedValue(false);
      await start({ content: own, state });
      expect(confirm).toHaveBeenCalledOnce();
      expect(left().getValue()).toBe(own.left);
      expect(toast()).toBe('Shared workspace not loaded');
      expect(location.hash).toBe('');
    });

    it('replaces the content when the user accepts', async () => {
      await start({ content: own, state });
      expect(left().getValue()).toBe(shared.l.c);
    });

    it('also protects the schema editors', async () => {
      const confirm = vi.spyOn(Modal, 'confirm').mockResolvedValue(false);
      await start({ content: { 'schema-jsonschema': '{"type":"array"}' }, state: { m: 'schema', s: { p: '1', s: '{}' } } });
      expect(confirm).toHaveBeenCalledOnce();
    });

    it.each([
      ['a schema link without schema data', { m: 'schema', l: { c: '1' } }],
      ['an editor without content', { m: 'normal', r: {} }],
    ])('asks for %s', async (_, incomplete) => {
      const confirm = vi.spyOn(Modal, 'confirm').mockResolvedValue(false);
      await start({ content: own, state: incomplete });
      expect(confirm).toHaveBeenCalledOnce();
    });

    it('does not ask for disposable, identical or untouched content', async () => {
      const confirm = vi.spyOn(Modal, 'confirm');
      await start({ content: { left: ' {} ', right: shared.r.c }, state });
      expect(left().getValue()).toBe(shared.l.c);
      expect(await App.confirmReplace({ m: 'normal' })).toBe(true);
      expect(await App.confirmReplace({ m: 'schema' })).toBe(true);
      expect(confirm).not.toHaveBeenCalled();
    });
  });
  it('#8 leaves Ctrl+Z to the query field', async () => {
    await start({ content: { left: '[1]' }, mode: 'query' });
    left().setValue('[2]');
    // Monaco types in a textarea in Firefox and Safari
    const area = document.body.appendChild(document.createElement('textarea'));
    area.className = 'inputarea';
    const redo = vi.spyOn(App, 'redo');
    press('y', { metaKey: true }, area);
    expect(redo).toHaveBeenCalledOnce();
    press('z', { ctrlKey: true }, byId('query-input'));
    expect(left().getValue()).toBe('[2]');
  });
  it('#11 redoes with Ctrl+Shift+Z', async () => {
    await start({ content: { left: '[1]' } });
    left().setValue('[2]');
    App.undo();
    press('Z', { ctrlKey: true, shiftKey: true });
    expect(left().getValue()).toBe('[2]');
  });
  it('#17 keeps an empty editor empty after a reload', async () => {
    await start({ content: { left: '' } });
    expect(left().getValue()).toBe('');
  });
});
