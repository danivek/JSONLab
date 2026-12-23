import { deflateRawSync } from 'node:zlib';

/** Open the app and wait until both editors are ready. */
export async function open(page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => window.App.copyToRightBtn);
}

/** Same format as ShareUtils.generateShareUrl */
export const shareLink = (state) =>
  `/#share=${deflateRawSync(JSON.stringify(state)).toString('base64url')}`;

export const text = (page, index = 0) => page.evaluate((i) => window.App.editors[i].getValue(), index);
export const setText = (page, value, index = 0) =>
  page.evaluate(([i, v]) => window.App.editors[i].setValue(v), [index, value]);
export const json = async (page, index) => JSON.parse(await text(page, index));

/** Put one or more cursors, as [line, column], in the left editor */
export const setCursors = (page, ...cursors) =>
  page.evaluate((positions) => {
    const { editor } = window.App.editors[0];
    editor.setSelections(positions.map(([line, column]) => new window.monaco.Selection(line, column, line, column)));
    editor.focus();
  }, cursors);

/** Replace the text of a visible Monaco editor with the keyboard. */
export async function type(page, container, value) {
  await page.locator(`${container} .monaco-editor .view-lines`).first().click();
  await page.keyboard.press('ControlOrMeta+a');
  // Monaco adds closing characters when you type over a selection: delete it first
  await page.keyboard.press('Backspace');
  await page.keyboard.type(value);
}

/** Content that the app saved: it writes with a delay */
export const saved = (page) =>
  page.evaluate(() => StorageUtils.loadFromIndexedDB(StorageUtils.KEYS.WORKSPACE_CONTENT + 'left'));

export const left = (page) => page.locator('#editor-wrapper-left');
export const mode = (page, name) => page.locator(`#btn-mode-${name}`).click();
export const toast = (page) => page.locator('.toast');
