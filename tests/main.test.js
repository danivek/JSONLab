import { beforeAll, describe, expect, it, vi } from 'vitest';

// Workers do not exist in jsdom. Everything else, Monaco included, is the real code.
vi.mock('monaco-editor/editor/editor.worker?worker', () => ({ default: class EditorWorker {} }));
vi.mock('monaco-editor/languages/features/json/json.worker?worker', () => ({ default: class JsonWorker {} }));

describe('main', () => {
  let globals;
  // Loaded once: setup.js replaces the globals before each test
  beforeAll(async () => {
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    document.queryCommandSupported = () => false;
    await import('../src/js/main.js');
    globals = Object.fromEntries(
      ['monaco', 'lucide', 'JSONRepair', 'jmespath', 'JSONPath', 'jsonquery', 'jsonpatch', 'jsyaml'].map(
        (name) => [name, window[name]]
      )
    );
  }, 60000);

  it('exposes the real libraries on window', () => {
    expect(globals.monaco.editor.create).toBeTypeOf('function');
    expect(globals.JSONRepair.jsonrepair('[1,]')).toBe('[1]');
    expect(globals.jmespath.search({ a: 1 }, 'a')).toBe(1);
    expect(globals.JSONPath.JSONPath({ path: '$.a', json: { a: 1 } })).toEqual([1]);
    expect(globals.jsonquery({ a: 1 }, '.a')).toBe(1);
    expect(globals.jsonpatch.compare({}, { a: 1 })).toHaveLength(1);
    expect(globals.jsyaml.load('a: 1')).toEqual({ a: 1 });
  });

  it('replaces icon placeholders, with or without options', () => {
    document.body.innerHTML = '<p><i data-lucide="copy"></i></p>';
    globals.lucide.createIcons();
    expect(document.querySelector('svg.lucide-copy')).not.toBeNull();
    document.body.innerHTML = '<p><i data-lucide="link"></i></p>';
    globals.lucide.createIcons({ root: document.querySelector('p') });
    expect(document.querySelector('svg.lucide-link')).not.toBeNull();
  });

  it('gives a worker for JSON and one for the rest', () => {
    const { getWorker } = self.MonacoEnvironment;
    expect(getWorker('', 'json').constructor.name).toBe('JsonWorker');
    expect(getWorker('', 'editorWorkerService').constructor.name).toBe('EditorWorker');
  });

  it('exposes the JSON language settings that the schema mode needs', () => {
    expect(globals.monaco.languages.json?.jsonDefaults).toBeDefined();
  });
});
