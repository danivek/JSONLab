import { describe, expect, it } from 'vitest';

describe('CsvUtils', () => {
  it('converts JSON to CSV with the union of keys and escaped cells', () => {
    const rows = [{ a: 1, b: 'x,y' }, { a: null, c: { k: 'v' } }, null, { b: 'say "hi"', c: 'l1\nl2' }];
    expect(CsvUtils.jsonToCsv(rows)).toBe(
      'a,b,c\n1,"x,y",\n,,"{""k"":""v""}"\n,,\n,"say ""hi""","l1\nl2"'
    );
    expect(CsvUtils.jsonToCsv([{ a: 'x,y', b: 'x;y' }], ';')).toBe('a;b\nx,y;"x;y"');
    expect(CsvUtils.jsonToCsv([])).toBe('');
    expect(() => CsvUtils.jsonToCsv({})).toThrow('JSON must be an array');
  });

  it('converts CSV to JSON with typed values', () => {
    const csv = 'n,t,f,z,o,l,bad,s,e\n1.5,TRUE,false,null,"{""k"":1}",[1],[x],text,\n';
    expect(CsvUtils.csvToJson(csv)).toEqual([
      { n: 1.5, t: true, f: false, z: null, o: { k: 1 }, l: [1], bad: '[x]', s: 'text', e: '' },
    ]);
  });

  it('skips empty rows and fills missing cells', () => {
    expect(CsvUtils.csvToJson('a,b\n\n1\n')).toEqual([{ a: 1, b: '' }]);
    expect(CsvUtils.csvToJson('')).toEqual([]);
  });

  it('parses quotes, CRLF and a last line without a line break', () => {
    expect(CsvUtils.parseCSVLines('a,"b ""q"", c"\r\n"x\ny",\rz')).toEqual([
      ['a', 'b "q", c'],
      ['x\ny', 'z'],
    ]);
    expect(CsvUtils.parseCSVLines('a,')).toEqual([['a', '']]);
  });

  it.each([['a,b', ','], ['a;b;c,d', ';'], ['a\tb', '\t'], ['a|b', '|'], ['abc', ',']])(
    'detects the delimiter of %j',
    (line, delimiter) => expect(CsvUtils.detectDelimiter(line + '\n1;2;3;4')).toBe(delimiter)
  );

  it.each([['1.50', 1.5], ['-0.5', -0.5], ['1700000000000000', 1700000000000000], ['0x10', '0x10'], ['1e5', 100000], ['-2.5E-3', -0.0025],
    ['.5', 0.5], ['1.500000000000000000', 1.5], ['5.884401258431454e-06', 5.884401258431454e-6], ['+33612345678', '+33612345678'], ['.', '.'], ['e5', 'e5']])(
    'reads %s',
    (text, value) => expect(CsvUtils.parseValue(text)).toBe(value)
  );

  it('keeps the decimals that JavaScript rounds as numbers', () => {
    const rows = CsvUtils.csvToJson('a,b\n.12345678901234567890,1e400');
    expect(JSON.stringify(rows)).toBe('[{"a":0.12345678901234567890,"b":1e400}]');
  });

  describe('fixed bugs', () => {
    it('#6 keeps leading zeros', () => {
      expect(CsvUtils.parseValue('00750')).toBe('00750');
    });
    it('#6 keeps large identifiers', () => {
      expect(String(CsvUtils.parseValue('12345678901234567890'))).toBe('12345678901234567890');
    });
    it('#6 keeps Infinity as text, because JSON cannot store it', () => {
      expect(CsvUtils.parseValue('Infinity')).toBe('Infinity');
    });
  });
});
