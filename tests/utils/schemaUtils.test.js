import { describe, expect, it } from 'vitest';

describe('SchemaUtils', () => {
  it.each([
    [null, { type: 'null' }],
    ['x', { type: 'string' }],
    [1, { type: 'integer' }],
    [1.5, { type: 'number' }],
    [true, { type: 'boolean' }],
    [[], { type: 'array' }],
    [{}, { type: 'object', properties: {} }],
    [undefined, {}],
    [[1, 2], { type: 'array', items: { type: 'integer' } }],
    [[1, 'x', 2], { type: 'array', items: { anyOf: [{ type: 'integer' }, { type: 'string' }] } }],
    [{ a: 1 }, { type: 'object', properties: { a: { type: 'integer' } }, required: ['a'] }],
  ])('generates the schema of %j', (data, schema) => {
    expect(SchemaUtils.generateSchema(data)).toEqual(schema);
  });

  it('merges objects and requires only the common keys', () => {
    expect(SchemaUtils.generateSchema([{ a: 1, b: 'x' }, { a: 2 }]).items).toEqual({
      type: 'object',
      properties: { a: { type: 'integer' }, b: { type: 'string' } },
      required: ['a'],
    });
    expect(SchemaUtils.generateSchema([{ a: 1 }, { b: 1 }]).items).not.toHaveProperty('required');
  });

  it('ignores inherited keys', () => {
    const data = Object.assign(Object.create({ inherited: 1 }), { own: 1 });
    expect(Object.keys(SchemaUtils.generateSchema(data).properties)).toEqual(['own']);
  });

  it('merges nested arrays and optional keys', () => {
    expect(SchemaUtils.generateSchema([[], []]).items).toEqual({ type: 'array' });
    // The key "k" stays optional when already merged schemas are merged again
    const nested = SchemaUtils.generateSchema([[{ k: 1 }, {}], [{ k: 'x' }]]);
    expect(nested.items.items).toEqual({
      type: 'object',
      properties: { k: { anyOf: [{ type: 'integer' }, { type: 'string' }] } },
    });
    expect(SchemaUtils.generateSchema([{ a: [1, 'x'] }, { a: [true, 'y'] }]).items.properties.a.items).toEqual({
      anyOf: [{ type: 'integer' }, { type: 'string' }, { type: 'boolean' }],
    });
  });

  describe('fixed bugs', () => {
    it('#14 accepts every item type of nested arrays', () => {
      expect(JSON.stringify(SchemaUtils.generateSchema([[1], ['a']]))).toContain('string');
    });
    it('#14 accepts a key named like an Object.prototype member', () => {
      const { properties } = SchemaUtils.generateSchema([{ toString: 1 }]).items;
      expect(Object.keys(properties)).toEqual(['toString']);
    });
  });
});
