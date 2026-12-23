import { beforeEach, describe, expect, it, vi } from 'vitest';
import { click } from '../helpers/dom.js';

let editor, toolbar;
const button = (selector) => toolbar.element.querySelector(selector);

beforeEach(() => {
  editor = new Proxy({}, { get: (target, name) => (target[name] ??= vi.fn()) });
  toolbar = new EditorToolbar(document.body, editor);
});

describe('EditorToolbar', () => {
  it.each([
    ['.btn-format', 'format', []],
    ['.btn-compact', 'compact', []],
    ['.btn-autoformat', 'toggleAutoFormat', []],
    ['.btn-sort', 'sort', [false]],
    ['.btn-sort-desc', 'sort', [true]],
    ['.btn-expand', 'expandAll', []],
    ['.btn-collapse', 'collapseAll', []],
    ['.btn-copy', 'copyToClipboard', []],
    ['.btn-copy-yaml', 'copyAsYaml', []],
    ['.btn-clear', 'confirmClear', []],
    ['[data-mode=tree]', 'switchMode', ['tree']],
  ])('%s calls %s', (selector, method, args) => {
    click(button(selector));
    expect(editor[method]).toHaveBeenCalledExactlyOnceWith(...args);
  });

  it('enables undo and redo on request', () => {
    toolbar.updateUndoRedo(true, false);
    expect([button('.btn-undo').disabled, button('.btn-redo').disabled]).toEqual([false, true]);
    toolbar.updateUndoRedo(true, true);
    click(button('.btn-undo'));
    click(button('.btn-redo'));
    expect(editor.undo).toHaveBeenCalledOnce();
    expect(editor.redo).toHaveBeenCalledOnce();
  });

  it('marks the active tab', () => {
    toolbar.setActiveTab('table');
    const active = toolbar.element.querySelectorAll('.mode-tab.active');
    expect([...active].map((tab) => tab.dataset.mode)).toEqual(['table']);
  });

  it('shows the autoformat state', () => {
    toolbar.updateAutoFormatState(true);
    expect(button('.btn-autoformat').classList.contains('active')).toBe(true);
    toolbar.updateAutoFormatState(false);
    expect(button('.btn-autoformat').classList.contains('active')).toBe(false);
  });

  it('adds custom buttons on each side', () => {
    const onClick = vi.fn();
    const right = toolbar.addButton({ icon: 'x', title: 'R', onClick });
    const first = toolbar.addButton({ icon: 'x', title: 'L1', label: 'One', className: 'l', position: 'left' });
    const second = toolbar.addButton({ icon: 'x', title: 'L2', position: 'left' });
    click(right);
    click(first);
    expect(onClick).toHaveBeenCalledOnce();
    expect(right.parentElement.classList.contains('toolbar-group-right')).toBe(true);
    expect([...button('.toolbar-group-custom-left').children]).toEqual([first, second]);
    expect(first.textContent.trim()).toBe('One');
  });

  it('works without icons and with removed elements', () => {
    vi.stubGlobal('lucide', undefined);
    toolbar = new EditorToolbar(document.body, editor);
    expect(toolbar.addButton({ icon: 'x', title: 'R' })).toBeInstanceOf(HTMLButtonElement);
    toolbar.element.innerHTML = '';
    toolbar.bindEvents();
    toolbar.updateUndoRedo(true, true);
    toolbar.updateAutoFormatState(true);
    expect(toolbar.addButton({ icon: 'x', title: 'R' })).toBeUndefined();
    toolbar.element = null;
    expect(() => toolbar.setActiveTab('text')).not.toThrow();
  });
});
