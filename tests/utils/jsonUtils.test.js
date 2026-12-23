import { describe, expect, it, vi } from 'vitest';

describe('JsonUtils', () => {
  it('formats JSON with the requested indentation', () => {
    expect(JsonUtils.format('{"a":[1]}')).toBe('{\n  "a": [\n    1\n  ]\n}');
    expect(JsonUtils.format('{"a":1}', 4)).toBe('{\n    "a": 1\n}');
    expect(() => JsonUtils.format('{')).toThrow('Format error:');
  });

  it('formats like JSON.stringify, also with empty containers and tricky strings', () => {
    const data = { a: [], b: {}, c: [[], [{}]], d: 'x: {"y", [1]}\\', e: [1, null, true] };
    expect(JsonUtils.format(JSON.stringify(data))).toBe(JSON.stringify(data, null, 2));
    expect(JsonUtils.compact(JSON.stringify(data, null, 2))).toBe(JSON.stringify(data));
    expect(JsonUtils.format('5')).toBe('5');
  });

  it('formats JS paths and JSON Pointers', () => {
    const path = ['a', 0, '1', 'b c', 'q"', 'x/y~z'];
    expect(JsonUtils.getJsPath(path)).toBe('.a[0][1]["b c"]["q\\""]["x/y~z"]');
    expect(JsonUtils.getJsonPointer(path)).toBe('/a/0/1/b c/q"/x~1y~0z');
    expect(JsonUtils.getJsonPointer([])).toBe('');
  });

  it.each(['1234567890123456', '0.12345678901234567', '1e400', '-1.5E3', '1.0', '-12'])(
    'keeps the exact value of %s',
    (text) => expect(Number(JSON.stringify(JsonUtils.parse(text)))).toBe(Number(text))
  );

  it('formats huge strings with escapes', () => {
    const text = JSON.stringify(['x\n'.repeat(4e6)]);
    expect(JsonUtils.compact(JsonUtils.format(text)) === text).toBe(true);
  });

  it('formats and compacts without loss', () => {
    const text = '{"a":1.0,"a":1e400}';
    expect(JsonUtils.compact(JsonUtils.format(text))).toBe(text);
  });

  it('parses without loss', () => {
    const text = '{"id":12345678901234567890,"d":0.12345678901234567890,"n":1.5,"big":1e400}';
    const data = JsonUtils.parse(text);
    expect(JSON.stringify(data)).toBe(text);
    expect(data.n).toBe(1.5);
    expect(JsonUtils.getType(data.id)).toBe('number');
    expect(JsonUtils.stringifySorted(data)).toContain('"id": 12345678901234567890');
  });

  it('rounds numbers in a browser without raw JSON', () => {
    vi.spyOn(JSON, 'rawJSON', 'get').mockReturnValue(undefined);
    vi.spyOn(JSON, 'isRawJSON', 'get').mockReturnValue(undefined);
    expect(JsonUtils.parse('[12345678901234567890]')).toEqual([12345678901234567000]);
    expect(JsonUtils.isRawNumber({})).toBe(false);
  });

  it('compacts JSON', () => {
    expect(JsonUtils.compact('{ "a": [1, 2] }')).toBe('{"a":[1,2]}');
    expect(() => JsonUtils.compact('{')).toThrow('Compact error:');
  });

  it('validates JSON and finds the error line when the engine gives a position', () => {
    expect(JsonUtils.validate('{}')).toEqual({ valid: true, error: null });
    expect(JsonUtils.validate('{\n"a": 1\n"b": 2}')).toMatchObject({ valid: false, line: 3 });
    expect(JsonUtils.validate('')).toMatchObject({ valid: false, line: null });
  });

  it('repairs JSON', () => {
    expect(JsonUtils.repair("{a: 'x',}")).toBe('{"a": "x"}');
    expect(() => JsonUtils.repair('')).toThrow('Could not repair JSON:');
  });

  it('parses safely', () => {
    expect(JsonUtils.safeParse('[1]')).toEqual([1]);
    expect(JsonUtils.safeParse('[')).toBeNull();
  });

  it.each([[null, 'null'], [[], 'array'], [{}, 'object'], ['x', 'string'], [1, 'number']])(
    'gives the type of %j',
    (value, type) => expect(JsonUtils.getType(value)).toBe(type)
  );

  it('gives the size in bytes, KB and MB', () => {
    expect(JsonUtils.getSize('é\n')).toEqual({ bytes: 3, lines: 2, sizeStr: '3 bytes' });
    expect(JsonUtils.getSize('x'.repeat(1536)).sizeStr).toBe('1.5 KB');
    expect(JsonUtils.getSize('x'.repeat(2 * 1024 * 1024)).sizeStr).toBe('2.0 MB');
  });

  it('clones deeply', () => {
    const source = { a: { b: 1 } };
    const copy = JsonUtils.clone(source);
    copy.a.b = 2;
    expect(source.a.b).toBe(1);
  });

  describe('getPathAtOffset', () => {
    // The | character marks the cursor
    it.each([
      ['{"a": |1}', ['a']],
      ['{"a": {"b": |1}}', ['a', 'b']],
      ['{"a": [1, |2]}', ['a', 1]],
      ['[[1], [2, |3]]', [1, 1]],
      ['[{"a": 1}, {"b": |2}]', [1, 'b']],
      ['{"a": {"b": 1}, "c": |2}', ['c']],
      ['{"a": [1], "c": |2}', ['c']],
      ['{"a": {"b": 1} |, "c": 2}', []],
      ['{"a": "x|y"}', ['a']],
      ['{"a": "x\\"|y"}', ['a']],
      ['{|"a": 1}', []],
      ['|1', []],
      ['1, |2', []],
      ['}]|1', []],
      ['{[|1', [0]],
      ['{{|', []],
      ['{{|1', []],
    ])('%s', (text, path) => {
      expect(JsonUtils.getPathAtOffset(text.replace('|', ''), text.indexOf('|'))).toEqual(path);
    });

    it('handles offsets outside the text', () => {
      expect(JsonUtils.getPathAtOffset('', 0)).toBeNull();
      expect(JsonUtils.getPathAtOffset('{}', -1)).toBeNull();
      expect(JsonUtils.getPathAtOffset('{"a": 12', 99)).toEqual(['a']);
      expect(JsonUtils.getPathAtOffset('{"a": "open', 99)).toEqual(['a']);
    });
  });

  it('sorts keys deeply in both directions', () => {
    const data = { b: [{ d: 1, c: null }, {}, []], a: 'é"' };
    const sorted = { a: 'é"', b: [{ c: null, d: 1 }, {}, []] };
    expect(JsonUtils.stringifySorted(data)).toBe(JSON.stringify(sorted, null, 2));
    const descending = { b: [{ d: 1, c: null }, {}, []], a: 'é"' };
    expect(JsonUtils.stringifySorted(data, true)).toBe(JSON.stringify(descending, null, 2));
  });

  it('sorts whole-number keys in both directions', () => {
    const data = { 10: 1, 9: 1, a: 1 };
    expect(JsonUtils.stringifySorted(data).match(/\w+(?=":)/g)).toEqual(['9', '10', 'a']);
    expect(JsonUtils.stringifySorted(data, true).match(/\w+(?=":)/g)).toEqual(['a', '10', '9']);
  });

  it('sorts a "__proto__" key', () => {
    expect(JsonUtils.stringifySorted(JSON.parse('{"b":1,"__proto__":2}'))).toBe('{\n  "__proto__": 2,\n  "b": 1\n}');
  });

  it('keeps large numbers from and to YAML', () => {
    const data = JsonUtils.fromYaml('a: 12345678901234567890\nb: 0xFFFFFFFFFFFFFFFF\nc: 12\nd: 1.5\ne: 1a');
    expect(JSON.stringify(data)).toBe(
      '{"a":12345678901234567890,"b":18446744073709551615,"c":12,"d":1.5,"e":"1a"}'
    );
    const text = '{"a":-12345678901234567890,"b":0.12345678901234567890,"c":12,"d":1.5}';
    expect(JsonUtils.toYaml(JsonUtils.parse(text))).toBe(
      'a: -12345678901234567890\nb: 0.12345678901234567890\nc: 12\nd: 1.5\n'
    );
  });

  it('keeps YAML numbers that JSON cannot store as text', () => {
    expect(JsonUtils.fromYaml('[.inf, -.INF, .nan]')).toEqual(['.inf', '-.INF', '.nan']);
  });

  it.each([
    ['0.12345678901234567890', '0.12345678901234567890'],
    ['-123456789012345678901.5', '-123456789012345678901.5'],
    ['1e400', '1e400'],
    ['+.12345678901234567890', '0.12345678901234567890'],
    ['-.12345678901234567890', '-0.12345678901234567890'],
    ['0012345678901234567890.e2', '12345678901234567890e2'],
    ['+1.5', '1.5'],
    ['9'.repeat(400), '9'.repeat(400)],
  ])('keeps the YAML number %s', (yaml, json) => {
    expect(JSON.stringify(JsonUtils.fromYaml(yaml))).toBe(json);
  });

  it('formats with whitespace edits only', () => {
    const apply = (text) =>
      JsonUtils.getFormatEdits(text).reduceRight(
        (result, edit) => result.slice(0, edit.start) + edit.text + result.slice(edit.end),
        text
      );
    for (const text of ['{"a b":[1, {"c":" x "}],\n\n"d":{}}', ' [ ] ', '5\n', '[1.0,12345678901234567890]']) {
      expect(apply(text)).toBe(JsonUtils.format(text));
    }
    expect(JsonUtils.getFormatEdits('{\n  "a": 1\n}')).toEqual([]);
  });

  it.each([
    // "|" is the cursor
    ['{"a":1|}', '{\n  "a": 1|\n}'],
    ['{"a":12|3,"b":[]}', '{\n  "a": 12|3,\n  "b": []\n}'],
    ['{|"a":1}', '{\n  |"a": 1\n}'],
    ['{"a":|1}', '{\n  "a": |1\n}'],
    ['[1,  |  2]', '[\n  1,\n  |2\n]'],
    ['{"a":"x |"}', '{\n  "a": "x |"\n}'],
    ['|[1]', '|[\n  1\n]'],
    ['[1]|', '[\n  1\n]|'],
  ])('moves the cursor of %j with the format', (before, after) => {
    const text = before.replace('|', '');
    const edits = JsonUtils.getFormatEdits(text);
    const offset = JsonUtils.moveOffset(text, edits, before.indexOf('|'));
    const formatted = JsonUtils.format(text);
    expect(`${formatted.slice(0, offset)}|${formatted.slice(offset)}`).toBe(after);
  });

  it('refuses YAML aliases that expand to too much data', () => {
    let bomb = 'a0: &a0 [x,x,x,x,x,x,x,x,x,x]\n';
    for (let i = 1; i < 9; i++) bomb += `a${i}: &a${i} [${Array(10).fill(`*a${i - 1}`)}]\n`;
    expect(() => JsonUtils.fromYaml(bomb)).toThrow('the aliases expand to too much data');
    expect(() => JsonUtils.fromYaml('&a [*a]')).toThrow('the aliases expand to too much data');
  });

  it.each([
    ['1.500000000000000000', true], ['5.884401258431454e-06', true], ['1E5', true], ['0.0', true], ['-0', true],
    ['12345678901234567000', true], ['12345678901234567890', false], ['1e-400', false], ['1e400', false],
    ['0.12345678901234567890', false],
  ])('knows if JavaScript can hold %s: %s', (source, expected) => {
    expect(JsonUtils.isExactNumber(source)).toBe(expected);
  });

  it('decodes escapes when it formats and compacts', () => {
    const text = '{"\\u00e9":"a\\/b\\n\\"\\u2028"}';
    expect(JsonUtils.compact(text)).toBe('{"é":"a/b\\n\\"\\u2028"}');
    expect(JsonUtils.format(text)).toBe('{\n  "é": "a/b\\n\\"\\u2028"\n}');
    // Autoformat changes the whitespace only
    expect(JsonUtils.getFormatEdits(text).every((edit) => /^\s+$/.test(edit.text))).toBe(true);
  });

  it('puts quotes around text that YAML 1.1 reads as a number', () => {
    expect(JsonUtils.toYaml({ start: '12:30', batch: '2024_01', num: 12, dec: 1.5 })).toBe(
      "start: '12:30'\nbatch: '2024_01'\nnum: 12\ndec: 1.5\n"
    );
  });

  it('accepts large numbers as YAML keys', () => {
    const yaml = 'a: &a\n  123456789012345678: x\n  1: y\nb:\n  <<: *a';
    expect(JsonUtils.fromYaml(yaml)).toEqual({
      a: { '123456789012345678': 'x', 1: 'y' },
      b: { '123456789012345678': 'x', 1: 'y' },
    });
    expect(() => JsonUtils.fromYaml('123456789012345678: x\n123456789012345678: y')).toThrow('duplicated');
  });

  it('accepts many merge keys and very large arrays', () => {
    const keys = Array.from({ length: 20 }, (_, i) => `  k${i}: 1\n`).join('');
    const yaml = `d: &d\n${keys}r:\n${'  - <<: *d\n'.repeat(600)}`;
    expect(JsonUtils.fromYaml(yaml).r).toHaveLength(600);
    expect(() => JsonUtils.checkExpandedSize(Array(1400000).fill(1), 1e7)).not.toThrow();
  });

  it('writes the result of a query with the digits of the source', () => {
    const write = (source, pick) => JsonUtils.stringifyResult(pick(JSON.parse(source)), JsonUtils.getNumberSources(source));
    const first = (data) => data[0];
    expect(write('[12345678901234567890, 1.50, 1.5]', first)).toEqual({ text: '12345678901234567890', isRounded: false });
    expect(write('[12345678901234567890, 1.50, 1.5]', (data) => data[1])).toEqual({ text: '1.5', isRounded: false });
    // Both have the same rounded value: the source of the result is not known
    for (const other of ['12345678901234567891', '12345678901234567000']) {
      const source = `[12345678901234567890, ${other}, 12345678901234567890]`;
      expect(write(source, first)).toEqual({ text: '12345678901234567000', isRounded: true });
    }
    expect(write('[1]', first)).toEqual({ text: '1', isRounded: false });
  });

  it.each([
    ['12345678901234567000', true], // looks like the first number
    ['18014398509481988', true], // too large, and not in the source
    ['3', false],
    ['12345678901234560000', false], // in the source, and exact
  ])('warns about the computed result %s: %s', (result, isRounded) => {
    const sources = JsonUtils.getNumberSources('[12345678901234567890, 12345678901234560000, 1]');
    expect(JsonUtils.stringifyResult(Number(result), sources, true).isRounded).toBe(isRounded);
  });

  it('converts to and from YAML', () => {
    expect(JsonUtils.toYaml({ a: [1, 'x'] })).toBe('a:\n  - 1\n  - x\n');
    expect(JsonUtils.fromYaml('a:\n  - 1\n  - x\n')).toEqual({ a: [1, 'x'] });
  });

  it('keeps YAML dates as written', () => {
    expect(JsonUtils.fromYaml('d: 2024-01-01')).toEqual({ d: '2024-01-01' });
  });

  it('merges YAML anchors', () => {
    expect(JsonUtils.fromYaml('base: &b\n  x: 1\nitem:\n  <<: *b\n  y: 2')).toEqual({
      base: { x: 1 },
      item: { x: 1, y: 2 },
    });
  });

  it('reports a missing YAML library', () => {
    vi.stubGlobal('jsyaml', undefined);
    expect(() => JsonUtils.toYaml({})).toThrow('js-yaml library not loaded');
    expect(() => JsonUtils.fromYaml('')).toThrow('js-yaml library not loaded');
  });

  describe('fixed bugs', () => {
    it('#5 keeps large integers when it formats', () => {
      expect(JsonUtils.format('12345678901234567890')).toBe('12345678901234567890');
    });
    it('#5 keeps large integers when it compacts', () => {
      expect(JsonUtils.compact('12345678901234567890')).toBe('12345678901234567890');
    });
  });
});
