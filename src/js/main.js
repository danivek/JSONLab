// Single entry point — imports all modules in dependency order.
// Each module registers itself on window.* so they can reference each other.

// External libraries — replaces CDN script tags

// Monaco: use the ESM entry points to tree-shake — only the editor, its features and the JSON language
// (avoids bundling TS/HTML/CSS workers which add ~9MB)
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/languages/features/json/json.worker?worker';
self.MonacoEnvironment = {
  getWorker(_, label) {
    if (label === 'json') return new JsonWorker();
    return new EditorWorker();
  },
};
import * as monaco from 'monaco-editor/editor';
import 'monaco-editor/features/register.all';
import { jsonDefaults } from 'monaco-editor/languages/features/json/register';
import { createIcons, icons } from 'lucide';
import { jsonrepair } from 'jsonrepair';
import jmespath from 'jmespath';
import { JSONPath } from 'jsonpath-plus';
import { jsonquery } from '@jsonquerylang/jsonquery';
import * as jsonpatch from 'fast-json-patch';
import * as jsyaml from 'js-yaml';

// The JSON language exports its settings, but does not add them to the Monaco API
window.monaco = { ...monaco, languages: { ...monaco.languages, json: { jsonDefaults } } };
// Ctrl/Cmd+D toggles the theme: Monaco must not use it to select the next match
monaco.editor.addKeybindingRule({
  keybinding: monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyD,
  command: null,
});
// On macOS, Monaco has no redo on Cmd+Y
monaco.editor.addKeybindingRule({
  keybinding: monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyY,
  command: 'redo',
});
window.lucide = { createIcons: (opts = {}) => createIcons({ icons, ...opts }) };
window.JSONRepair = { jsonrepair };
window.jmespath = jmespath;
window.JSONPath = { JSONPath };
window.jsonquery = jsonquery;
window.jsonpatch = jsonpatch;
window.jsyaml = jsyaml;
import './modules.js';
