import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId } from '../helpers/dom.js';

let systemChange;
function setSystemTheme(dark) {
  window.matchMedia = vi.fn(() => ({
    matches: dark,
    addEventListener: (_, listener) => (systemChange = listener),
  }));
}

describe('Theme', () => {
  beforeEach(() => {
    document.body.innerHTML = '<i id="theme-icon"></i>';
    setSystemTheme(false);
  });

  it('uses the stored theme and ignores system changes', () => {
    StorageUtils.save(StorageUtils.KEYS.APP_THEME, 'dark');
    Theme.init();
    systemChange({ matches: false });
    expect(Theme.get()).toBe('dark');
    expect(Theme.getMonacoTheme()).toBe('json-dark');
  });

  it.each([[true, 'dark'], [false, 'light']])('follows the system (dark: %s)', (dark, theme) => {
    setSystemTheme(dark);
    Theme.init();
    expect(Theme.get()).toBe(theme);
    systemChange({ matches: !dark });
    expect(Theme.get()).not.toBe(theme);
  });

  it('toggles, saves the theme and updates the icon and Monaco', () => {
    const icon = byId('theme-icon');
    expect(Theme.get()).toBe('light');
    Theme.toggle();
    expect(StorageUtils.load(StorageUtils.KEYS.APP_THEME)).toBe('dark');
    expect(icon.dataset.lucide).toBe('sun');
    expect(monaco.editor.setTheme).toHaveBeenLastCalledWith('json-dark');
    Theme.toggle();
    expect(icon.dataset.lucide).toBe('moon');
    expect(monaco.editor.setTheme).toHaveBeenLastCalledWith('json-light');
  });

  it('works without the other modules and without the icon', () => {
    vi.stubGlobal('StorageUtils', undefined);
    vi.stubGlobal('App', undefined);
    vi.stubGlobal('lucide', undefined);
    Theme.init();
    systemChange({ matches: true });
    Theme.toggle();
    expect(Theme.get()).toBe('light');
    document.body.innerHTML = '';
    Theme.set('dark');
    expect(Theme.get()).toBe('dark');
  });
});
