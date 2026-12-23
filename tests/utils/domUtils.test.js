import { describe, expect, it, vi } from 'vitest';
import { drag } from '../helpers/dom.js';

describe('DomUtils', () => {
  it('creates an element with attributes, styles and children', () => {
    const child = document.createElement('b');
    const el = DomUtils.createElement(
      'div',
      { className: 'c', id: 'i', style: { color: 'red' } },
      ['text', child, 42]
    );
    expect(el.outerHTML).toBe('<div class="c" id="i" style="color: red;">text<b></b></div>');
    expect(DomUtils.createElement('p', { style: 'color: blue' }).style.color).toBe('blue');
    expect(DomUtils.createElement('p').outerHTML).toBe('<p></p>');
  });

  it('escapes HTML and quotes', () => {
    expect(DomUtils.escapeHtml('<a b="c">&')).toBe('&lt;a b=&quot;c&quot;&gt;&amp;');
  });

  it('calls onMove only during a drag', () => {
    const handle = document.createElement('div');
    const onMove = vi.fn();
    DomUtils.setupResizer(handle, onMove);
    handle.dispatchEvent(new MouseEvent('mousedown', { clientX: 1, clientY: 2 }));
    expect(handle.className).toBe('dragging');
    expect(document.body.className).toBe('resizing');
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 5 }));
    document.dispatchEvent(new MouseEvent('mouseup'));
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 9 }));
    expect(onMove).toHaveBeenCalledOnce();
    expect(onMove.mock.calls[0][1]).toEqual({ startX: 1, startY: 2 });
    expect(handle.className + document.body.className).toBe('');
  });

  it('uses custom initial data and stops after abort', () => {
    const handle = document.createElement('div');
    const onMove = vi.fn();
    const controller = new AbortController();
    DomUtils.setupResizer(handle, onMove, () => 'initial', controller.signal);
    drag(handle, [0, 0], [1, 1]);
    controller.abort();
    drag(handle, [0, 0], [1, 1]);
    expect(onMove.mock.calls.map((call) => call[1])).toEqual(['initial']);
  });

  it('ignores a missing handle', () => {
    expect(() => DomUtils.setupResizer(null, vi.fn())).not.toThrow();
  });
});
