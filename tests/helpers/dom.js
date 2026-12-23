import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve('src/index.html'), 'utf8');
const bodyHtml = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

/** Put the body of the real index.html in the document. Its scripts do not run. */
export function mountPage() {
  document.body.innerHTML = bodyHtml;
}

export async function createJsonEditor(id = 'left') {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const editor = new JsonEditor(container, id);
  await editor.ready;
  return editor;
}

export const byId = (id) => document.getElementById(id);
export const toast = () => document.querySelector('.toast')?.textContent;
export const click = (element) =>
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
export const press = (key, options = {}, target = document) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));

/** Drag a resize handle from one point to another. */
export function drag(handle, from, to) {
  const at = (type, [clientX, clientY]) =>
    new MouseEvent(type, { clientX, clientY, bubbles: true, cancelable: true });
  handle.dispatchEvent(at('mousedown', from));
  document.dispatchEvent(at('mousemove', to));
  document.dispatchEvent(at('mouseup', to));
}

export function setSize(element, { width = 0, height = 0 }) {
  Object.defineProperty(element, 'offsetWidth', { configurable: true, value: width });
  Object.defineProperty(element, 'offsetHeight', { configurable: true, value: height });
  element.getBoundingClientRect = () => ({
    left: 0, top: 0, width, height, right: width, bottom: height,
  });
}
