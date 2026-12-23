import { expect, it } from 'vitest';

it('TextEditor defines both themes', async () => {
  await TextEditor.load();
  const themes = monaco.editor.defineTheme.mock.calls.map(([name, { base }]) => [name, base]);
  expect(themes).toEqual([['json-light', 'vs'], ['json-dark', 'vs-dark']]);
});

it('TextEditor gives a formatted example', () => {
  const text = TextEditor.getDefaultJson();
  expect(JSON.stringify(JSON.parse(text), null, 2)).toBe(text);
  expect(JSON.parse(text)).toHaveProperty('company.id', 'CORP-ECORP-001');
});
