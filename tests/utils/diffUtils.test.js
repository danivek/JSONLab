import { describe, expect, it, vi } from 'vitest';

describe('DiffUtils', () => {
  it('compares objects, arrays and primitives', () => {
    const before = { same: 1, gone: 1, changed: 'a', type: 1, shape: [], list: [1, { x: 1 }, 3], n: null };
    const after = { same: 1, changed: 'b', type: '1', shape: {}, list: [1, { x: 2 }], n: null, fresh: 1 };
    expect(DiffUtils.compare(before, after)).toEqual([
      { type: 'removed', path: 'gone', value: 1 },
      { type: 'modified', path: 'changed', oldValue: 'a', newValue: 'b' },
      { type: 'modified', path: 'type', oldValue: 1, newValue: '1' },
      { type: 'modified', path: 'shape', oldValue: [], newValue: {} },
      { type: 'modified', path: 'list[1].x', oldValue: 1, newValue: 2 },
      { type: 'removed', path: 'list[2]', value: 3 },
      { type: 'added', path: 'fresh', value: 1 },
    ]);
    expect(DiffUtils.compare([1], [1, 2])).toEqual([{ type: 'added', path: '[1]', value: 2 }]);
  });

  it('compares with null at the root', () => {
    expect(DiffUtils.compare(null, 1)).toEqual([
      { type: 'modified', path: '', oldValue: null, newValue: 1 },
    ]);
    expect(DiffUtils.compare(null, null)).toEqual([]);
  });

  it('compares keys named like Object.prototype members and large numbers', () => {
    expect(DiffUtils.compare({}, { toString: 1 })).toEqual([{ type: 'added', path: 'toString', value: 1 }]);
    expect(DiffUtils.compare({ toString: 1 }, {})).toEqual([{ type: 'removed', path: 'toString', value: 1 }]);
    const [before, after] = ['12345678901234567890', '12345678901234567891'].map((n) => JsonUtils.parse(n));
    expect(DiffUtils.formatDiffs(DiffUtils.compare(before, after))).toBe(
      '~ (root): 12345678901234567890 → 12345678901234567891'
    );
  });

  it('generates a JSON Patch', () => {
    expect(DiffUtils.generateJsonPatch({ a: 1 }, { a: 2 })).toEqual([
      { op: 'replace', path: '/a', value: 2 },
    ]);
  });

  it('returns an empty patch without the library', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('jsonpatch', undefined);
    expect(DiffUtils.generateJsonPatch({ a: 1 }, { a: 2 })).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
  });

  const diffs = [
    { type: 'added', path: '', value: '<b>' },
    { type: 'removed', path: 'r', value: { k: 1 } },
    { type: 'modified', path: '<i>', oldValue: 1, newValue: true },
    { type: 'unknown', path: 'x' },
  ];

  it('formats diffs as text', () => {
    expect(DiffUtils.formatDiffs([])).toBe('No differences found.');
    expect(DiffUtils.formatDiffs(diffs)).toBe('+ (root): "<b>"\n- r: {"k":1}\n~ <i>: 1 → true\n');
  });

  it('formats diffs as escaped HTML', () => {
    expect(DiffUtils.formatDiffsHtml([])).toContain('No differences found.');
    const box = document.createElement('div');
    box.innerHTML = DiffUtils.formatDiffsHtml(diffs);
    expect(box.querySelector('b, i')).toBeNull();
    expect([...box.children].map((el) => [el.className, el.textContent])).toEqual([
      ['diff-added', '+ (root): "<b>"'],
      ['diff-removed', '- r: {"k":1}'],
      ['diff-modified', '~ <i>: 1 → true'],
    ]);
  });

  describe('fixed bugs', () => {
    it('#15 reports null to a value as a modification', () => {
      expect(DiffUtils.compare({ a: null }, { a: 5 })[0].type).toBe('modified');
    });
    it('#15 reports a value to null as a modification', () => {
      expect(DiffUtils.compare({ a: 5 }, { a: null })[0].type).toBe('modified');
    });
  });
});
