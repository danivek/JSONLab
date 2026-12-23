import { beforeEach, describe, expect, it, vi } from 'vitest';
import { click, createJsonEditor, toast } from '../helpers/dom.js';

let container, tree;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  tree = new TreeView(container);
});

const node = (...path) =>
  [...document.querySelectorAll('.tree-node')].find((el) => el.dataset.path === JSON.stringify(path));
const header = (...path) => node(...path).querySelector('.tree-node-header');
const paths = () => [...container.querySelectorAll('.tree-node')].map((el) => el.dataset.path);
const rightClick = (element) =>
  element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
const menuItems = () => [...document.querySelectorAll('.context-menu-item')];
const choose = async (label) => {
  click(menuItems().find((item) => item.textContent.trim() === label));
  await Promise.resolve();
};
const copied = () => navigator.clipboard.writeText.mock.lastCall[0];

describe('TreeView rendering', () => {
  it('renders every type, expanded on first load', () => {
    tree.render('{"s":"x","n":1,"t":true,"f":false,"z":null,"o":{"k":1},"l":[1]}');
    const text = (key) => header(key).textContent;
    expect(['s', 'n', 't', 'f', 'z', 'o', 'l'].map(text)).toEqual([
      's: "x"', 'n: 1', 't: true', 'f: false', 'z: null', '▶o: Object{1}', '▶l: Array[1]',
    ]);
    expect(node('o', 'k')).toBeDefined();
    expect(node('l', '0')).toBeDefined();
  });

  it('accepts parsed data and primitives', () => {
    tree.render(5);
    expect(container.textContent).toBe('5');
  });

  it('shows messages for invalid and empty data', () => {
    tree.render('{');
    expect(container.textContent).toContain('Invalid JSON');
    container.innerHTML = '';
    tree.render('null');
    expect(container.textContent).toBe('No data to display');
    tree.render();
    expect(container.children).toHaveLength(1);
  });

  it('collapses and expands one node', () => {
    tree.render('{"a":{"b":1}}');
    const toggle = header('a').querySelector('.tree-toggle');
    click(toggle);
    expect(node('a', 'b')).toBeUndefined();
    click(toggle);
    expect(node('a', 'b')).toBeDefined();
  });

  it('collapses and expands all nodes', () => {
    tree.expandAll();
    expect(container.textContent).toBe('No data to display');
    tree.render('{"a":{"b":1}}');
    tree.collapseAll();
    expect(paths()).toEqual(['[]']);
    tree.expandAll();
    expect(paths()).toEqual(['[]', '["a"]', '["a","b"]']);
  });

  it('loads long lists in chunks', () => {
    tree.render(Array.from({ length: 250 }, (_, i) => i));
    const more = () => container.querySelector('.tree-load-more');
    expect(more().textContent).toBe('Load 100 more… (150 remaining)');
    click(more());
    expect(more().textContent).toBe('Load 50 more… (50 remaining)');
    click(more());
    expect(more()).toBeNull();
    expect(paths()).toHaveLength(251);
  });

  it('clears the view', () => {
    tree.render('{"a":1}');
    tree.clear();
    expect(tree.data).toBeNull();
    expect(container.textContent).toBe('No data to display');
  });
});

describe('TreeView paths', () => {
  it('formats JS paths and JSON pointers', () => {
    const path = ['a', 0, '1', 'b c', 'q"', 'x/y~z'];
    expect(tree.getJsPath(path)).toBe('.a[0][1]["b c"]["q\\""]["x/y~z"]');
    expect(tree.getJsonPointer(path)).toBe('/a/0/1/b c/q"/x~1y~0z');
  });

  it('selects the clicked node and updates the status bar of its editor', async () => {
    const editor = await createJsonEditor();
    editor.setValue('{"a":1,"b":2}');
    editor.switchMode('tree');
    click(header('a'));
    click(header('b'));
    expect(document.querySelectorAll('.tree-node-header.selected')).toHaveLength(1);
    expect(header('b').classList.contains('selected')).toBe(true);
    expect(editor.statusBar.textContent).toContain('JSONPointer: /b');
  });

  it('ignores a click on the empty toggle of a leaf', () => {
    tree.render('{"a":1}');
    click(header('a').querySelector('.tree-toggle'));
    expect(container.querySelector('.selected')).toBeNull();
  });

  it('selects a node that has no owner', () => {
    tree.render('{"a":1}');
    click(header('a'));
    expect(header('a').classList.contains('selected')).toBe(true);
  });
});

describe('TreeView context menu', () => {
  it('copies the key, the value and the paths of a leaf', async () => {
    tree.render('{"a":{"b":7}}');
    rightClick(header('a'));
    for (const [label, text, message] of [
      ['Copy Key', 'b', 'Key copied'],
      ['Copy Value', '7', 'Content copied'],
      ['Copy JS Path', '.a.b', 'JS Path copied'],
      ['Copy JSON Pointer', '/a/b', 'JSON Pointer copied'],
    ]) {
      rightClick(header('a', 'b'));
      await choose(label);
      expect(copied()).toBe(text);
      expect(toast()).toBe(message);
    }
    expect(menuItems()).toHaveLength(0);
    expect(container.querySelectorAll('.selected')).toHaveLength(1);
  });

  it('limits the menu of the root', () => {
    tree.render('{"a":1}');
    rightClick(header());
    expect(menuItems().map((item) => item.textContent.trim())).toEqual([
      'Copy Content (JSON)', 'Copy JS Path', 'Copy JSON Pointer', 'Extract (Replace content)',
    ]);
  });

  it('closes on a click elsewhere', () => {
    tree.render('{"a":1}');
    rightClick(header('a'));
    click(document.body);
    expect(menuItems()).toHaveLength(0);
  });

  it('reports a copy failure', async () => {
    navigator.clipboard.writeText.mockRejectedValue(new Error('denied'));
    tree.render('{"a":1}');
    rightClick(header('a'));
    await choose('Copy Value');
    await vi.waitFor(() => expect(toast()).toBe('Copy failed'));
  });

  it('copies silently without the App and without icons', async () => {
    window.App = window.lucide = undefined;
    tree.render('{"a":{"b":1}}');
    rightClick(header('a'));
    await choose('Copy Key');
    expect(copied()).toBe('a');
    rightClick(header('a'));
    await choose('Extract (Replace content)');
    expect(JSON.parse(copied())).toEqual({ b: 1 });
    navigator.clipboard.writeText.mockRejectedValue(new Error('denied'));
    rightClick(header('a'));
    await choose('Copy Key');
    expect(toast()).toBeUndefined();
  });

  it('extracts silently when the App global is gone', async () => {
    const setValue = vi.fn();
    tree.editor = { setValue };
    window.App = undefined;
    tree.render('{"a":{"b":1}}');
    rightClick(header('a'));
    await choose('Extract (Replace content)');
    expect(JSON.parse(setValue.mock.lastCall[0])).toEqual({ b: 1 });
  });

  it('stays inside the window', () => {
    const rect = { right: 5000, bottom: 5000, width: 200, height: 100 };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect);
    tree.render('{"a":1}');
    rightClick(header('a'));
    const { style } = document.querySelector('.context-menu');
    expect(style.left).toBe(`${window.innerWidth - 210}px`);
    expect(style.top).toBe(`${window.innerHeight - 110}px`);
  });
});

describe('TreeView edits', () => {
  let editor;
  beforeEach(async () => {
    editor = await createJsonEditor();
    editor.switchMode('tree');
  });

  it('extracts a node into the editor', async () => {
    editor.setValue('{"a":{"b":1}}');
    rightClick(header('a'));
    await choose('Extract (Replace content)');
    expect(JSON.parse(editor.getValue())).toEqual({ b: 1 });
    expect(toast()).toBe('Extracted JSON into editor');
  });

  it('removes object keys and array items', async () => {
    editor.setValue('{"l":[1,2,3],"k":1}');
    editor.treeView.expandAll();
    rightClick(header('l', '1'));
    await choose('Remove Element');
    rightClick(header('k'));
    await choose('Remove Element');
    expect(JSON.parse(editor.getValue())).toEqual({ l: [1, 3] });
  });

  it('keeps large numbers when it removes a node, and copies them exactly', async () => {
    editor.setValue('{"id":12345678901234567890,"k":1}');
    editor.treeView.expandAll();
    expect(header('id').textContent).toBe('id: 12345678901234567890');
    rightClick(header('id'));
    expect(menuItems().map((item) => item.textContent.trim())).not.toContain('Extract (Replace content)');
    await choose('Copy Value');
    expect(copied()).toBe('12345678901234567890');
    rightClick(header('k'));
    await choose('Remove Element');
    expect(editor.getValue()).toBe('{\n  "id": 12345678901234567890\n}');
  });

  it('removes only the element with an empty key', async () => {
    editor.setValue('{"a":{"":"x","k":1}}');
    editor.treeView.expandAll();
    rightClick(header('a', ''));
    await choose('Copy Value');
    expect(copied()).toBe('x');
    rightClick(header('a', ''));
    await choose('Remove Element');
    expect(JSON.parse(editor.getValue())).toEqual({ a: { k: 1 } });
  });

  it('removes from a tree without an owner and never removes the root', () => {
    tree.render('{"a":1,"b":2}');
    tree.removeNodeAtPath(['a']);
    tree.removeNodeAtPath([]);
    tree.removeNodeAtPath(null);
    expect(tree.data).toEqual({ b: 2 });
  });
});

describe('TreeView fixed bugs', () => {
  it('#13 gives an empty key its own path', () => {
    tree.render('{"a":{"":1}}');
    expect(new Set(paths()).size).toBe(3);
  });
  it('#18 replaces the old tree when the data becomes null', () => {
    tree.render('{"a":1}');
    tree.render('null');
    expect(node('a')).toBeUndefined();
  });
  it('#19 uses an empty JSON Pointer for the root', () => {
    expect(tree.getJsonPointer([])).toBe('');
  });
});
