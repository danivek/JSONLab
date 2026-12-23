import { describe, expect, it } from 'vitest';

const data = { items: [{ n: 1 }, { n: 2 }] };

describe('QueryUtils', () => {
  it('returns the data for an empty or root query', () => {
    expect(QueryUtils.query(data, '')).toBe(data);
    expect(QueryUtils.query(data, '$')).toBe(data);
  });

  it.each([
    [undefined, '$.items[*].n'],
    ['jsonpath', '$.items[*].n'],
    ['jmespath', 'items[].n'],
    ['jql', '.items | map(.n)'],
  ])('runs a %s query', (engine, query) => {
    expect(QueryUtils.query(data, query, engine)).toEqual([1, 2]);
  });

  it('accepts a JSONPath build that is itself the function', () => {
    window.JSONPath = window.JSONPath.JSONPath;
    expect(QueryUtils.query(data, '$.items[0].n')).toEqual([1]);
  });

  it.each([
    ['jsonpath', 'JSONPath', undefined, 'JSONPath Plus library not loaded'],
    ['jsonpath', 'JSONPath', {}, 'JSONPath Plus library not loaded'],
    ['jmespath', 'jmespath', undefined, 'JMESPath library not loaded'],
    ['jql', 'jsonquery', undefined, 'JQL library not loaded'],
  ])('reports a missing %s library', (engine, global, value, message) => {
    window[global] = value;
    expect(() => QueryUtils.query(data, 'x', engine)).toThrow(`Query error (${engine}): ${message}`);
  });

  it('rejects an unknown engine', () => {
    expect(() => QueryUtils.query(data, 'x', 'sql')).toThrow('Unsupported query engine: sql');
  });
});
