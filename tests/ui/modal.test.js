import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, click, press } from '../helpers/dom.js';

describe('Modal.show and Modal.hide', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML =
      '<div id="m" class="hidden"><input id="field"></div><div id="plain" class="hidden"></div>';
  });
  const isOpen = (id = 'm') => !byId(id).classList.contains('hidden');

  it('shows the modal and focuses the first input', () => {
    Modal.show('m');
    vi.advanceTimersByTime(100);
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(byId('field'));
  });

  it('closes on Escape only', () => {
    Modal.show('plain');
    press('a');
    expect(isOpen('plain')).toBe(true);
    press('Escape');
    expect(isOpen('plain')).toBe(false);
    expect(() => Modal.escapeHandler({ key: 'Escape' })).not.toThrow();
  });

  it('closes on a backdrop click, not on a content click', () => {
    Modal.show('m');
    click(byId('field'));
    expect(isOpen()).toBe(true);
    click(byId('m'));
    expect(isOpen()).toBe(false);
  });

  it('adds one backdrop listener, however often it opens', () => {
    const hide = vi.spyOn(Modal, 'hide');
    Modal.show('m');
    Modal.show('m');
    click(byId('m'));
    expect(hide).toHaveBeenCalledOnce();
  });

  it('ignores an unknown modal', () => {
    Modal.show('unknown');
    Modal.hide('unknown');
    expect(Modal.activeModal).toBeNull();
  });
});

describe('Modal.alert and Modal.confirm', () => {
  const modal = () => document.querySelector('.modal');

  it.each(['#alert-ok', '.modal'])('alert closes on %s', async (selector) => {
    const closed = Modal.alert('Message');
    expect(modal().textContent).toContain('Alert');
    click(modal().querySelector('p'));
    expect(modal()).not.toBeNull();
    click(document.querySelector(selector));
    await closed;
    expect(modal()).toBeNull();
  });

  it.each([['#confirm-ok', true], ['#confirm-cancel', false], ['.modal', false]])(
    'confirm answers on %s with %s',
    async (selector, answer) => {
      const answered = Modal.confirm('Sure?');
      expect(modal().textContent).toContain('Confirm');
      click(modal().querySelector('p'));
      expect(modal()).not.toBeNull();
      click(document.querySelector(selector));
      expect(await answered).toBe(answer);
      expect(modal()).toBeNull();
    }
  );

  it('confirm answers no when its signal stops it', async () => {
    const controller = new AbortController();
    const answered = Modal.confirm('Sure?', 'Title', controller.signal);
    controller.abort();
    expect(await answered).toBe(false);
    expect(await Modal.confirm('Sure?', 'Title', controller.signal)).toBe(false);
    expect(modal()).toBeNull();
  });

  it('uses a custom title', () => {
    Modal.alert('m', 'Custom alert');
    Modal.confirm('m', 'Custom confirm');
    expect([...document.querySelectorAll('h2')].map((h) => h.textContent)).toEqual([
      'Custom alert', 'Custom confirm',
    ]);
  });
});
