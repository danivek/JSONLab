import { expect, test } from '@playwright/test';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { json, left, mode, open, saved, setText, shareLink, text, toast, type } from './helpers.js';

test('starts without errors and shows the highlighted example', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  await expect(left(page).locator('.view-lines')).toContainText('"company"');
  await expect(left(page).locator('.status-validation')).toHaveText('Valid JSON');
  const colors = await left(page)
    .locator('.view-line span span')
    .evaluateAll((spans) => new Set(spans.map((span) => getComputedStyle(span).color)).size);
  expect(colors).toBeGreaterThan(2);
  expect(errors).toEqual([]);
});

test('saves typed text and restores it after a reload', async ({ page }) => {
  await open(page);
  await type(page, '#editor-wrapper-left', '{"typed":true}');
  await expect.poll(() => json(page)).toEqual({ typed: true });
  await expect.poll(() => saved(page)).toContain('typed');
  await open(page);
  expect(await json(page)).toEqual({ typed: true });
});

test('repairs, formats with the shortcut and undoes', async ({ page }) => {
  await open(page);
  await setText(page, "{a: 'x'}");
  await page.getByRole('button', { name: 'Auto Repair' }).click();
  expect(await text(page)).toBe('{"a": "x"}');
  await page.locator('#btn-shortcuts').focus();
  await page.keyboard.press('ControlOrMeta+Shift+F');
  expect(await text(page)).toBe('{\n  "a": "x"\n}');
  await left(page).locator('.btn-undo').click();
  expect(await text(page)).toBe('{"a": "x"}');
});

test('formats automatically with the real Monaco formatter', async ({ page }) => {
  await open(page);
  await setText(page, '{}');
  await left(page).locator('.btn-autoformat').click();
  await setText(page, '{"id":12345678901234567890}');
  await expect.poll(() => text(page)).toBe('{\n  "id": 12345678901234567890\n}');
});

test('keeps the cursor and the undo steps when it formats automatically', async ({ page }) => {
  await open(page);
  await left(page).locator('.btn-autoformat').click();
  await type(page, '#editor-wrapper-left', '{"a":"x "}');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => text(page)).toBe('{\n  "a": "x "\n}');
  await page.keyboard.type('y');
  expect(await json(page)).toEqual({ a: 'x y' });
});

test('formats the schema after an edit restarts the JSON worker', async ({ page }) => {
  await open(page);
  await mode(page, 'schema');
  await expect(page.locator('.btn-schema-generate')).toBeVisible();
  await page.locator('#schema-jsonschema-container .btn-autoformat').click();
  const schemaEditor = (action, value) =>
    page.evaluate(([a, v]) => window.App.schemaManager.schemaEditor[a](v), [action, value]);
  for (const type of ['object', 'array', 'string']) {
    await schemaEditor('setValue', `{"type":"${type}"}`);
    await expect.poll(() => schemaEditor('getValue')).toBe(`{\n  "type": "${type}"\n}`);
  }
});

test('edits in the tree and shows the table', async ({ page }) => {
  await open(page);
  await setText(page, '[{"a":1,"b":"x"},{"a":2}]');
  await left(page).getByTitle('Tree Mode').click();
  await left(page).locator('.tree-node-header', { hasText: 'b: "x"' }).click({ button: 'right' });
  await page.locator('.context-menu').getByText('Remove Element').click();
  expect(await json(page)).toEqual([{ a: 1 }, { a: 2 }]);
  await left(page).getByTitle('Table Mode').click();
  await expect(left(page).locator('.json-table tbody tr')).toHaveText(['01', '12']);
});

test('imports CSV and YAML files and exports JSON', async ({ page }) => {
  await open(page);
  const input = left(page).locator('.hidden-file-input');
  await input.setInputFiles({ name: 'd.csv', mimeType: 'text/csv', buffer: Buffer.from('a;b\n1;x') });
  await expect.poll(() => json(page)).toEqual([{ a: 1, b: 'x' }]);
  await input.setInputFiles({ name: 'd.yml', mimeType: 'text/yaml', buffer: Buffer.from('a:\n  - é') });
  await expect.poll(() => json(page)).toEqual({ a: ['é'] });

  const download = page.waitForEvent('download');
  await left(page).getByTitle('Export File').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('data-left.json');
  expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toEqual({ a: ['é'] });
});

test('imports from a URL', async ({ page }) => {
  await page.route('https://example.com/data.json', (route) =>
    route.fulfill({ json: { remote: 1 }, headers: { 'access-control-allow-origin': '*' } })
  );
  await open(page);
  await left(page).getByTitle('Import from URL').click();
  await page.locator('#url-input').fill('https://example.com/data.json');
  await page.locator('#btn-url-load').click();
  await expect(page.locator('#url-modal')).toBeHidden();
  await expect.poll(() => json(page)).toEqual({ remote: 1 });
});

test('copies as YAML to the clipboard', async ({ page }) => {
  await open(page);
  await setText(page, '{"a":[1,"x"]}');
  await left(page).getByTitle('Copy as YAML').click();
  await expect(toast(page)).toHaveText('Copied as YAML to clipboard');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('a:\n  - 1\n  - x\n');
});

test('resizes the split view with the mouse', async ({ page }) => {
  await open(page);
  await mode(page, 'split');
  const splitter = await page.locator('#editors-splitter').boundingBox();
  const y = splitter.y + 200;
  await page.mouse.move(splitter.x + splitter.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(300, y, { steps: 5 });
  await page.mouse.up();
  const { width } = await left(page).boundingBox();
  expect(Math.abs(width - 300)).toBeLessThan(5);
});

test('compares, and applies an edited patch to the right side', async ({ page }) => {
  await open(page);
  await setText(page, '{\n  "a": 1\n}', 0);
  await setText(page, '{\n  "a": 2\n}', 1);
  await mode(page, 'compare');
  await expect(page.locator('#diff-summary')).toHaveText('~ a: 1 → 2');
  await expect(page.locator('#monaco-diff-container .line-insert').first()).toBeVisible();
  await page.locator('[name=diff-view][value=patch]').check();
  await expect(page.locator('#diff-patch-editor .view-lines')).toContainText('"replace"');
  await type(page, '#diff-patch-editor', '[{"op":"add","path":"/b","value":3}]');
  await expect.poll(() => json(page, 1)).toEqual({ a: 1, b: 3 });
});

test('queries and applies the result', async ({ page }) => {
  await open(page);
  await setText(page, '{"items":[{"n":1},{"n":2}]}');
  await mode(page, 'query');
  await page.locator('[name=query-engine][value=jmespath]').check();
  await page.locator('#query-input').fill('items[].n');
  await expect(page.locator('#query-editor-output .view-line')).toHaveCount(4);
  await page.locator('#btn-query-apply').click();
  expect(await json(page)).toEqual([1, 2]);
});

test('toggles the theme with the shortcut from the editor', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await left(page).locator('.view-lines').click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('keeps the theme after a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await page.locator('#btn-theme').click();
  await expect(left(page).locator('.monaco-editor').first()).toHaveCSS('background-color', 'rgb(30, 30, 30)');
  await open(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('opens its own share link in another browser session', async ({ page, browser }) => {
  await open(page);
  await setText(page, '{"shared":"é"}');
  await page.locator('#btn-share-global').click();
  await expect(toast(page)).toHaveText('Workspace URL copied to clipboard!');
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const context = await browser.newContext();
  const other = await context.newPage();
  await open(other, link);
  await expect(toast(other)).toHaveText('Shared workspace loaded!');
  expect(await json(other)).toEqual({ shared: 'é' });
  await context.close();
});

test('works offline after the first visit', async ({ page, context }) => {
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await open(page);
  await setText(page, '{"a":1}');
  await expect(left(page).locator('.status-validation')).toHaveText('Valid JSON');
  const hasIcons = () => document.fonts.load('16px codicon').then((fonts) => fonts.length > 0);
  expect(await page.evaluate(hasIcons)).toBe(true);
});

test('undoes toolbar actions from the text and from the toolbar', async ({ page }) => {
  await open(page);
  await setText(page, '{"b":1,"a":2}');
  await left(page).locator('.btn-sort').click();
  await left(page).locator('.view-lines').click();
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toBe('{"b":1,"a":2}');
  await left(page).locator('.btn-redo').click();
  expect(await text(page)).toBe('{\n  "a": 2,\n  "b": 1\n}');
  await left(page).locator('.btn-undo').click();
  expect(await text(page)).toBe('{"b":1,"a":2}');
  await expect(left(page).locator('.btn-redo')).toBeEnabled();
});

test('lets the user type a number slowly with autoformat', async ({ page }) => {
  await open(page);
  await left(page).locator('.btn-autoformat').click();
  await type(page, '#editor-wrapper-left', '{"a":1');
  await expect.poll(() => text(page)).toBe('{\n  "a": 1\n}');
  await page.keyboard.type('23');
  expect(await json(page)).toEqual({ a: 123 });
});

test('undoes the automatic format first, then the typed text', async ({ page }) => {
  await open(page);
  await setText(page, '[]');
  await left(page).locator('.btn-autoformat').click();
  await page.evaluate(() => {
    const { editor } = window.App.editors[0];
    editor.setPosition({ lineNumber: 1, column: 2 });
    editor.focus();
  });
  await page.keyboard.type('1,22');
  await expect.poll(() => text(page)).toBe('[\n  1,\n  22\n]');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toBe('[1,22]');
  await page.keyboard.press('ControlOrMeta+z');
  expect(await text(page)).toBe('[]');
});

test('keeps all cursors when it formats automatically', async ({ page }) => {
  await open(page);
  await left(page).locator('.btn-autoformat').click();
  await setText(page, '[1,\n2,\n3]');
  await page.evaluate(() => {
    const { editor } = window.App.editors[0];
    const cursor = (line, column) => ({
      selectionStartLineNumber: line, selectionStartColumn: column, positionLineNumber: line, positionColumn: column,
    });
    editor.setSelections([cursor(1, 3), cursor(2, 2)]);
    editor.focus();
  });
  await expect.poll(() => text(page)).toBe('[\n  1,\n  2,\n  3\n]');
  await page.keyboard.type('0');
  expect(await json(page)).toEqual([10, 20, 3]);
});

test('keeps the cursor visible when autoformat makes the text longer', async ({ page }) => {
  await open(page);
  await left(page).locator('.btn-autoformat').click();
  const row = (n) => `{"id":${n},"a":1,"b":2,"c":3,"d":4}`;
  await setText(page, `[\n${Array.from({ length: 300 }, (_, n) => row(n)).join(',\n')}\n]`);
  await page.evaluate(() => {
    const { editor } = window.App.editors[0];
    editor.setPosition({ lineNumber: 20, column: 1 });
    editor.focus();
  });
  await expect.poll(() => text(page)).toContain('\n    "id": 0,');
  const isVisible = () => {
    const { editor } = window.App.editors[0];
    const { lineNumber } = editor.getPosition();
    return lineNumber === 128 && editor.getVisibleRanges().some((r) => r.startLineNumber <= lineNumber && lineNumber <= r.endLineNumber);
  };
  await expect.poll(() => page.evaluate(isVisible)).toBe(true); // the scroll is smooth
});

test('keeps all toolbar buttons inside narrow panes', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await open(page);
  await mode(page, 'split');
  for (const pane of [left(page), page.locator('#editor-wrapper-right')]) {
    const { x, width } = await pane.boundingBox();
    const button = await pane.locator('.btn-clear').boundingBox();
    expect(button.x + button.width).toBeLessThanOrEqual(x + width);
  }
});

test('opens one pair of schema editors after a double click', async ({ page }) => {
  await open(page);
  await page.locator('#btn-mode-schema').dblclick();
  await expect(page.locator('.btn-schema-generate')).toBeVisible();
  await expect(page.locator('#schema-panel .editor-instance')).toHaveCount(2);
});

test('opens Compare again without an error', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
  await open(page);
  for (const name of ['compare', 'normal', 'compare']) await mode(page, name);
  await expect(page.locator('#diff-summary')).toContainText('No differences');
  expect(errors).toEqual([]);
});

test('loads a share link in an open tab, and asks first', async ({ page }) => {
  await open(page);
  await setText(page, '{"own":1}');
  const link = shareLink({ m: 'normal', l: { c: '{"shared":1}', m: 'text' } });
  const last = shareLink({ m: 'normal', l: { c: '{"shared":2}', m: 'text' } });
  for (const url of [link, last]) {
    await page.evaluate((hash) => (window.location.hash = hash), url.slice(1));
    await expect(page.locator('#confirm-ok')).toBeVisible();
    await page.waitForTimeout(300);
  }
  // Only the last link asks
  await page.locator('#confirm-ok').click();
  await expect.poll(() => json(page)).toEqual({ shared: 2 });
  await expect(page.locator('#confirm-ok')).toHaveCount(0);
});

// The numbers are the same as in the unit tests.
test.describe('fixed bugs', () => {
  const payload = '<img src=x onerror=window.hacked=true>';
  const hacked = (page) => page.evaluate(() => window.hacked === true);
  const openShared = async (page, state) => {
    await open(page, shareLink(state));
    await expect(toast(page)).toHaveText('Shared workspace loaded!');
  };

  test('#1 does not run a script from the table title', async ({ page }) => {
    await openShared(page, { m: 'normal', l: { c: JSON.stringify({ [payload]: [{ a: 1 }] }), m: 'table' } });
    await page.waitForTimeout(300);
    expect(await hacked(page)).toBe(false);
  });

  test('#1 does not run a script from a table tooltip', async ({ page }) => {
    const cell = '" onmouseover="window.hacked=true';
    await openShared(page, { m: 'normal', l: { c: JSON.stringify([{ a: cell }]), m: 'table' } });
    await left(page).locator('.json-table tbody td').nth(1).hover();
    expect(await hacked(page)).toBe(false);
  });

  test('#1 does not run a script from the cursor path', async ({ page }) => {
    await openShared(page, { m: 'normal', l: { c: JSON.stringify({ [payload]: 1 }), m: 'text' } });
    await left(page).locator('.view-lines').click();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(300);
    expect(await hacked(page)).toBe(false);
  });

  test('#2 validates a payload against a schema', async ({ page }) => {
    await open(page);
    await mode(page, 'schema');
    await expect(page.locator('#schema-payload-container .view-line').first()).toBeVisible();
    await type(page, '#schema-jsonschema-container', '{"type":"object","required":["name"]}');
    await expect(page.locator('#schema-errors-list')).toContainText('Missing property "name"');
    await type(page, '#schema-payload-container', '{"name":1}');
    await expect(page.locator('#schema-errors-list')).toContainText('Document is valid');
  });

  for (const [name, container] of [['compare', '#monaco-diff-container .original'], ['query', '#query-editor-input']]) {
    test(`#3 shows the shared content in ${name} mode`, async ({ page }) => {
      const editor = { c: '{"shared":1}', m: 'text' };
      await page.goto(shareLink({ m: name, l: editor, r: editor, q: { i: '$', e: 'jsonpath' } }));
      await expect(toast(page)).toHaveText('Shared workspace loaded!');
      await expect(page.locator(`${container} .view-lines`)).toContainText('shared');
    });
  }

  test('#3 loads a shared schema and does not run a script from its errors', async ({ page }) => {
    const schema = JSON.stringify({ type: 'object', required: [payload] });
    await openShared(page, { m: 'schema', s: { p: '{"shared":1}', s: schema } });
    await expect(page.locator('#schema-payload-container .view-lines')).toContainText('shared');
    await expect(page.locator('#schema-errors-list')).toContainText('<img src=x');
    expect(await hacked(page)).toBe(false);
  });

  test('#4 asks before a share link replaces saved content', async ({ page }) => {
    await open(page);
    await setText(page, '{"own":1}');
    await expect.poll(() => saved(page)).toBe('{"own":1}');
    await page.goto('about:blank');
    await open(page, shareLink({ m: 'normal', l: { c: '{"shared":1}', m: 'text' } }));
    await page.locator('#confirm-cancel').click();
    await expect(toast(page)).toHaveText('Shared workspace not loaded');
    expect(await json(page)).toEqual({ own: 1 });
  });

  test('#5 keeps large numbers with every action', async ({ page }) => {
    await open(page);
    const content = '{"id":12345678901234567890}';
    await setText(page, content);
    for (const action of ['.btn-format', '.btn-sort', '.btn-compact']) {
      await left(page).locator(action).click();
      expect(await text(page)).toContain('12345678901234567890');
    }
    expect(await text(page)).toBe(content);
  });

  test('#8 leaves undo to the query field', async ({ page }) => {
    await open(page);
    await setText(page, '[1]');
    await mode(page, 'query');
    await page.locator('#query-input').pressSequentially('$.a');
    await page.keyboard.press('ControlOrMeta+z');
    expect(await text(page)).toBe('[1]');
  });
});
