import { beforeEach, describe, expect, it } from 'vitest';

let container, table;
beforeEach(() => {
  container = document.createElement('div');
  table = new TableView(container);
});
const cells = () =>
  [...container.querySelectorAll('tbody tr')].map((tr) => [...tr.cells].map((td) => td.textContent));

describe('TableView', () => {
  it('renders an array of objects with the union of keys', () => {
    table.render(JSON.stringify([{ a: 1, b: 'x' }, { a: null, c: [1, 2] }, { b: true, c: { k: 1 } }, null]));
    expect([...container.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['#', 'a', 'b', 'c']);
    expect(cells()).toEqual([
      ['0', '1', '"x"', '-'],
      ['1', 'null', '-', 'Array[2]'],
      ['2', '-', 'true', 'Object{1}'],
      ['3', 'null', 'null', 'null'],
    ]);
  });

  it('truncates long strings but keeps them in the tooltip', () => {
    const long = 'x'.repeat(60);
    table.render([{ a: long }]);
    expect(cells()[0][1]).toBe(`"${'x'.repeat(50)}..."`);
    expect(container.querySelector('td[title]').title).toBe(long);
  });

  it('truncates before it escapes', () => {
    table.render([{ a: '<'.repeat(60) }]);
    expect(cells()[0][1]).toBe(`"${'<'.repeat(50)}..."`);
  });

  it('escapes keys and values', () => {
    table.render([{ '<img>': '<img>' }]);
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders an array of primitives', () => {
    table.render('[1,"a"]');
    expect(cells()).toEqual([['0', '1'], ['1', '"a"']]);
    table.render('[12345678901234567890]');
    expect(cells()).toEqual([['0', '12345678901234567890']]);
  });

  it('renders the first array property of an object', () => {
    table.render('{"x":1,"empty":[],"list":[{"a":1}]}');
    expect(container.querySelector('h3').textContent).toBe('list');
    expect(cells()).toEqual([['0', '1']]);
  });

  it.each([
    ['{"a":1}', 'Switch to Tree view'],
    ['null', 'Switch to Tree view'],
    ['3', 'Switch to Tree view'],
    ['[]', 'Empty array'],
    ['{', 'Invalid JSON'],
  ])('shows a message for %s', (json, message) => {
    table.render(json);
    expect(container.textContent).toContain(message);
  });

  it('clears the table and accepts a missing container', () => {
    table.render('[1]');
    table.clear();
    expect(table.data).toBeNull();
    expect(container.querySelector('table')).toBeNull();
    expect(() => new TableView(null).render('[1]')).not.toThrow();
  });

  describe('fixed bugs', () => {
    it('#1 escapes the title (XSS)', () => {
      table.render({ '<img src=x>': [{ a: 1 }] });
      expect(container.querySelector('img')).toBeNull();
    });
    it('#1 escapes quotes in tooltips (XSS)', () => {
      table.render([{ a: '" onmouseover="alert(1)' }]);
      expect(container.querySelector('[onmouseover]')).toBeNull();
    });
  });
});
