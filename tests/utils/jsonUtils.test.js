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
    expect(JSON.stringify(JsonUtils.sortKeys(data))).toContain('"id":12345678901234567890');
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
    const data = { b: [{ d: 1, c: null }], a: 2 };
    expect(JSON.stringify(JsonUtils.sortKeys(data))).toBe('{"a":2,"b":[{"c":null,"d":1}]}');
    expect(JSON.stringify(JsonUtils.sortKeys(data, true))).toBe('{"b":[{"d":1,"c":null}],"a":2}');
  });

  it('sorts a "__proto__" key', () => {
    const sorted = JsonUtils.sortKeys(JSON.parse('{"b":1,"__proto__":2}'));
    expect(JSON.stringify(sorted)).toBe('{"__proto__":2,"b":1}');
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
    expect(JsonUtils.getFormatEdits('{\r\n  "a": 1\r\n}')).toEqual([]);
  });

  it('refuses YAML aliases that expand to too much data', () => {
    let bomb = 'a0: &a0 [x,x,x,x,x,x,x,x,x,x]\n';
    for (let i = 1; i < 9; i++) bomb += `a${i}: &a${i} [${Array(10).fill(`*a${i - 1}`)}]\n`;
    expect(() => JsonUtils.fromYaml(bomb)).toThrow('the aliases expand to too much data');
    expect(() => JsonUtils.fromYaml('&a [*a]')).toThrow('the aliases expand to too much data');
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
