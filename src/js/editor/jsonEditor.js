/**
 * JsonEditor - Encapsulates a single editor instance (Toolbar + Editor + StatusBar)
 */
export default class JsonEditor {
  constructor(container, id, initialMode = 'text') {
    this.container = container;
    this.id = id;

    // Load saved state
    this.mode = StorageUtils.load(StorageUtils.KEYS.WORKSPACE_MODE + this.id, initialMode);
    this.autoFormatEnabled = StorageUtils.load(StorageUtils.KEYS.WORKSPACE_AUTOFORMAT + this.id, 'false') === 'true';
    
    this.isFormatting = false;
    this.autoFormatTimer = null;
    this.saveDebounceTimer = null;
    this.editor = null; // Monaco instance

    this.wrapper = DomUtils.createElement('div', { className: 'editor-instance' });
    this.container.appendChild(this.wrapper);

    this.ready = this.init();
  }

  async init() {
    this.createPrimaryToolbar();

    this.toolbarContainer = DomUtils.createElement('div');
    this.wrapper.appendChild(this.toolbarContainer);
    this.toolbar = new EditorToolbar(this.toolbarContainer, this);
    this.toolbar.updateAutoFormatState?.(this.autoFormatEnabled);

    this.mainContent = DomUtils.createElement('div', {
      className: 'editor-main-content',
      style: { flex: '1', position: 'relative', overflow: 'hidden' }
    });
    this.wrapper.appendChild(this.mainContent);

    this.createPanels();
    this.createStatusBar();

    await this.initMonaco();
    this.switchMode(this.mode);
  }

  createPrimaryToolbar() {
    this.primaryToolbar = DomUtils.createElement('div', { className: 'toolbar primary-toolbar' });
    this.primaryToolbar.innerHTML = `
      <div class="toolbar-group toolbar-group-left">
        <button class="btn btn-secondary btn-new" title="New / Clear Editor"><i data-lucide="file-plus" class="icon"></i> New</button>
        <button class="btn btn-secondary btn-import-file" title="Import File"><i data-lucide="folder-open" class="icon"></i> Import</button>
        <button class="btn btn-secondary btn-import-url" title="Import from URL"><i data-lucide="link" class="icon"></i> URL</button>
        <button class="btn btn-secondary btn-export" title="Export File"><i data-lucide="save" class="icon"></i> Export</button>
        <button class="btn btn-secondary btn-example" title="Load Example JSON"><i data-lucide="file-up" class="icon"></i> Load Example</button>
      </div>
      <div class="toolbar-group toolbar-group-right"></div>
      <input type="file" class="hidden-file-input" accept=".json,.csv,.txt,.yaml,.yml" hidden>
    `;
    this.wrapper.appendChild(this.primaryToolbar);

    const fileInput = this.primaryToolbar.querySelector('.hidden-file-input');
    const on = (sel, fn) => this.primaryToolbar.querySelector(sel).addEventListener('click', fn);

    on('.btn-new', () => this.clear());
    on('.btn-import-file', () => fileInput.click());
    on('.btn-import-url', () => {
      App.pendingImportTarget = this;
      Modal.show('url-modal');
    });
    on('.btn-export', () => this.exportFile());
    on('.btn-example', () => {
      this.setValue(TextEditor.getDefaultJson());
      App.showToast('Example JSON loaded', 'success');
    });

    fileInput.addEventListener('change', (e) => {
      if (e.target.files[0]) this.importFile(e.target.files[0]);
      e.target.value = '';
    });

    if (window.lucide) lucide.createIcons({ root: this.primaryToolbar });
  }

  importFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => this.handleImportContent(e.target.result, file.name);
    reader.readAsText(file);
  }

  /**
   * Load imported text. The first name with a known extension selects the conversion.
   * Valid JSON stays as is: a server can send it for /report.csv?format=json.
   */
  handleImportContent(content, ...names) {
    const extension = names
      .map((name) => name.split('.').pop().toLowerCase())
      .find((end) => /^(csv|json|ya?ml)$/.test(end));
    const isJson = !extension || extension === 'json' || JsonUtils.validate(content).valid;
    const format = isJson ? 'JSON' : extension === 'csv' ? 'CSV' : 'YAML';
    let valueToSet = content;
    try {
      if (format === 'CSV') {
        const delimiter = CsvUtils.detectDelimiter(content);
        valueToSet = JSON.stringify(CsvUtils.csvToJson(content, delimiter), null, 2);
      } else if (format === 'YAML') {
        valueToSet = JSON.stringify(JsonUtils.fromYaml(content), null, 2);
      } else {
        try { valueToSet = JsonUtils.format(content); } catch { /* ignore format error */ }
      }
    } catch (e) {
      App.showToast(`${format} Error: ${e.message}`, 'error');
      return;
    }

    this.setValue(valueToSet);
    App.showToast('File loaded', 'success');
  }

  exportFile() {
    const content = this.getValue();
    if (!content) return;
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = DomUtils.createElement('a', { href: url, download: `data-${this.id}.json` });
    a.click();
    URL.revokeObjectURL(url);
  }

  addPrimaryButton(config) {
    if (!this.primaryToolbar) return;
    const group = this.primaryToolbar.querySelector(config.position === 'left' ? '.toolbar-group-left' : '.toolbar-group-right');
    if (!group) return;

    const btn = DomUtils.createElement('button', {
      className: `btn btn-secondary btn-sm ${config.className || ''}`,
      title: config.title
    });
    btn.innerHTML = `<i data-lucide="${config.icon}" class="icon"></i> ${config.label || ''}`;
    btn.onclick = config.onClick;

    if (config.position === 'left') group.insertBefore(btn, group.firstChild);
    else group.appendChild(btn);

    if (window.lucide) lucide.createIcons({ root: btn });
    return btn;
  }

  createPanels() {
    const createPanel = (id, classNm, inner) => {
      const p = DomUtils.createElement('div', { className: 'editor-panel', id: `${id}-${this.id}` });
      p.innerHTML = inner;
      this.mainContent.appendChild(p);
      return p;
    };

    this.textPanel = createPanel('text-panel', '', `<div class="monaco-container" id="monaco-${this.id}"></div>`);
    this.treePanel = createPanel('tree-panel', '', `<div class="tree-container" id="tree-view-${this.id}"></div>`);
    this.tablePanel = createPanel('table-panel', '', `<div class="table-container" id="table-view-${this.id}"><p class="table-placeholder">Table view works best with arrays of objects</p></div>`);
  }

  createStatusBar() {
    this.statusBar = DomUtils.createElement('footer', { className: 'status-bar' });
    this.statusBar.innerHTML = `
      <div class="status-left">
        <span class="status-validation">Ready</span>
        <span class="status-path"></span>
      </div>
      <div class="status-right">
        <span class="status-size">0 bytes</span>
        <span class="status-lines">0 lines</span>
      </div>
    `;
    this.wrapper.appendChild(this.statusBar);
  }

  async initMonaco() {
    const container = this.textPanel.querySelector('.monaco-container');
    const initialValue = await StorageUtils.loadFromIndexedDB(StorageUtils.KEYS.WORKSPACE_CONTENT + this.id, '{}');

    this.editor = monaco.editor.create(container, {
      language: 'json',
      theme: Theme.getMonacoTheme(),
      value: initialValue,
      automaticLayout: true,
      folding: true,
      wordWrap: 'on',
      tabSize: 2,
      minimap: { enabled: false },
      formatOnPaste: true,
      formatOnType: true,
      bracketPairColorization: { enabled: true, independentColorPoolPerBracketType: true },
      guides: { bracketPairs: 'active' },
      renderLineHighlight: 'all',
      cursorBlinking: 'smooth',
      smoothScrolling: true,
    });

    // The default line end depends on the system, but the app writes LF
    this.editor.getModel().setEOL(monaco.editor.EndOfLineSequence.LF);
    this.editor.onDidChangeModelContent((e) => this.onContentChange(e));
    this.editor.onDidFocusEditorWidget(() => App.setActiveEditor(this));
    this.editor.onDidChangeCursorPosition((e) => this.onCursorChange(e));
    this.updateStatusBar();
  }

  onCursorChange(e) {
    if (!window.JsonUtils) return;
    try {
      const model = this.editor.getModel();
      const pathArray = JsonUtils.getPathAtOffset(model.getValue(), model.getOffsetAt(e.position));
      this.updatePathDisplay(
        pathArray ? JsonUtils.getJsPath(pathArray).replace(/^\./, '') : '',
        pathArray ? JsonUtils.getJsonPointer(pathArray) : ''
      );
    } catch {
      this.updatePathDisplay('', '');
    }
  }

  updatePathDisplay(jsPath, jsonPointer) {
    const pathEl = this.statusBar.querySelector('.status-path');
    if (!pathEl) return;
    if (!jsPath && !jsonPointer) { pathEl.innerHTML = ''; return; }

    pathEl.innerHTML = `
      <span class="path-separator"> | </span>
      <span class="path-display" title="Click to copy JS Path">JS: <code></code></span>
      <span class="path-separator"> | </span>
      <span class="path-display" title="Click to copy JSONPointer">JSONPointer: <code></code></span>
    `;

    // The keys come from the document: never put them in the HTML
    const [jsCode, pointerCode] = pathEl.querySelectorAll('code');
    jsCode.textContent = jsPath;
    pointerCode.textContent = jsonPointer;

    pathEl.querySelectorAll('.path-display').forEach(el => {
      el.onclick = () => {
        navigator.clipboard.writeText(el.querySelector('code').textContent);
        App.showToast('Path copied', 'success');
      };
    });
  }

  switchMode(requestedMode) {
    // The mode can come from a share link or from the storage
    const mode = ['text', 'tree', 'table'].includes(requestedMode) ? requestedMode : 'text';
    this.mode = mode;
    StorageUtils.save(StorageUtils.KEYS.WORKSPACE_MODE + this.id, mode);
    this.toolbar?.setActiveTab?.(mode);

    [this.textPanel, this.treePanel, this.tablePanel].forEach(p => p.classList.remove('active'));
    
    const content = this.getValue();
    switch (mode) {
      case 'text': this.textPanel.classList.add('active'); break;
      case 'tree':
        this.treePanel.classList.add('active');
        if (!this.treeView) this.treeView = new TreeView(this.treePanel.querySelector('.tree-container'), this);
        this.treeView.render(content);
        break;
      case 'table':
        this.tablePanel.classList.add('active');
        if (!this.tableView && window.TableView) this.tableView = new TableView(this.tablePanel.querySelector('.table-container'));
        this.tableView?.render(content);
        break;
    }
  }

  getValue() { return this.editor?.getValue() || ''; }
  /** An edit, because the setValue of Monaco clears its undo steps */
  setValue(value) {
    if (!this.editor) return;
    const model = this.editor.getModel();
    const current = model.getValue();
    const text = value.replace(/\r\n?/g, '\n');
    if (text !== current) {
      // Replace only the part that changes: each undo step keeps a copy of it
      const shortest = Math.min(current.length, text.length);
      let start = 0;
      while (start < shortest && current[start] === text[start]) start++;
      let end = 0;
      while (end < shortest - start && current.at(-1 - end) === text.at(-1 - end)) end++;
      // Do not cut an emoji: its two halves must stay together
      if (/[\uD800-\uDBFF]/.test(text.charAt(start - 1))) start--;
      if (/[\uDC00-\uDFFF]/.test(text.charAt(text.length - end))) end--;
      const range = monaco.Range.fromPositions(
        model.getPositionAt(start),
        model.getPositionAt(current.length - end)
      );
      this.editor.pushUndoStop();
      this.editor.executeEdits('setValue', [{ range, text: text.slice(start, text.length - end) }]);
      this.editor.pushUndoStop();
    }
    this.editor.setPosition({ lineNumber: 1, column: 1 });
    this.editor.setScrollTop(0);
    this.refreshView();
  }

  /** The tree and the table do not follow the text */
  refreshView() {
    if (this.mode !== 'text') this.switchMode(this.mode);
  }

  onContentChange({ isUndoing, isRedoing }) {
    clearTimeout(this.autoFormatTimer);
    // A format after an undo would remove the redo steps
    if (!this.isFormatting && !isUndoing && !isRedoing) this.scheduleAutoFormat();
    this.updateStatusBar();
    this.scheduleSave();
  }

  scheduleAutoFormat() {
    if (this.autoFormatEnabled && this.mode === 'text' && JsonUtils.validate(this.getValue()).valid) {
      this.autoFormatTimer = setTimeout(() => this.autoFormat(), 800);
    }
  }

  /** Not the Monaco format action: it needs the JSON worker, which can stop before it answers */
  autoFormat() {
    const model = this.editor.getModel();
    const text = model.getValue();
    const edits = JsonUtils.getFormatEdits(text);
    if (edits.length === 0) return;

    const { lineNumber, column } = this.editor.getPosition();
    const top = this.editor.getTopForPosition(lineNumber, column) - this.editor.getScrollTop();
    const isVisible = top >= 0 && top < this.editor.getLayoutInfo().height;
    // Monaco loses the cursors when there are more than 1,000 edits
    const move = (position) => JsonUtils.moveOffset(text, edits, model.getOffsetAt(position));
    const selections = this.editor
      .getSelections()
      .map((selection) => [move(selection.getSelectionStart()), move(selection.getPosition())]);

    const operations = edits.map(({ start, end, text: space }) => ({
      range: monaco.Range.fromPositions(model.getPositionAt(start), model.getPositionAt(end)),
      text: space,
    }));
    // Undo steps of its own: one undo must not also remove the typed text
    this.editor.pushUndoStop();
    this.isFormatting = true;
    this.editor.executeEdits('autoformat', operations);
    this.isFormatting = false;
    this.editor.pushUndoStop();

    this.editor.setSelections(
      selections.map((offsets) =>
        monaco.Selection.fromPositions(...offsets.map((offset) => model.getPositionAt(offset)))
      )
    );
    if (isVisible) this.editor.revealPositionInCenterIfOutsideViewport(this.editor.getPosition());
  }

  /** Debounce IndexedDB writes to avoid excessive I/O on every keystroke */
  scheduleSave() {
    clearTimeout(this.saveDebounceTimer);
    this.saveDebounceTimer = setTimeout(() => {
      StorageUtils.saveToIndexedDB(StorageUtils.KEYS.WORKSPACE_CONTENT + this.id, this.getValue());
    }, 500);
  }

  updateStatusBar() {
    const content = this.getValue();
    const sizeInfo = JsonUtils.getSize(content);
    this.statusBar.querySelector('.status-size').textContent = sizeInfo.sizeStr;
    this.statusBar.querySelector('.status-lines').textContent = `${sizeInfo.lines} lines`;

    const validation = JsonUtils.validate(content);
    const statusEl = this.statusBar.querySelector('.status-validation');
    statusEl.className = `status-validation ${validation.valid ? 'success' : 'error'}`;
    statusEl.textContent = validation.valid ? 'Valid JSON' : `Error: ${validation.error}`;

    if (!validation.valid && window.JsonUtils) {
      try {
        const repaired = JsonUtils.repair(content);
        if (repaired !== content && JsonUtils.validate(repaired).valid) {
          const btn = DomUtils.createElement('button', { className: 'btn btn-primary btn-repair-status', title: 'Attempt to fix common JSON errors' });
          btn.innerHTML = '<i data-lucide="wrench" style="width:12px;height:12px;vertical-align:middle;margin-right:4px;"></i>Auto Repair';
          btn.onclick = () => this.repair();
          statusEl.appendChild(btn);
          if (window.lucide) lucide.createIcons({ root: btn });
        }
      } catch { /* ignore repair failure */ }
    }
    const model = this.editor.getModel();
    this.toolbar?.updateUndoRedo(model.canUndo(), model.canRedo());
  }

  toggleAutoFormat() {
    this.autoFormatEnabled = !this.autoFormatEnabled;
    StorageUtils.save(StorageUtils.KEYS.WORKSPACE_AUTOFORMAT + this.id, String(this.autoFormatEnabled));
    this.toolbar?.updateAutoFormatState?.(this.autoFormatEnabled);
    if (this.autoFormatEnabled) this.format();
    else clearTimeout(this.autoFormatTimer);
    App.showToast(`Autoformat ${this.autoFormatEnabled ? 'enabled' : 'disabled'}`, this.autoFormatEnabled ? 'success' : 'info');
  }

  format() { try { this.setValue(JsonUtils.format(this.getValue())); } catch (e) { console.error(e); } }
  compact() { try { this.setValue(JsonUtils.compact(this.getValue())); } catch (e) { console.error(e); } }
  validate() { App.showToast(this.statusBar.querySelector('.status-validation').textContent); }
  repair() { try { this.setValue(JsonUtils.repair(this.getValue())); } catch (e) { console.error(e); } }
  
  sort(descending = false) {
    try {
      this.setValue(JsonUtils.stringifySorted(JsonUtils.parse(this.getValue()), descending));
      App.showToast(`JSON keys sorted ${descending ? 'descending' : 'alphabetically'}`, 'success');
    } catch (e) {
      App.showToast('Cannot sort: ' + e.message, 'error');
    }
  }

  expandAll() {
    if (this.mode === 'text') this.editor?.trigger('anyString', 'editor.unfoldAll');
    else if (this.mode === 'tree') this.treeView?.expandAll();
  }

  collapseAll() {
    if (this.mode === 'text') this.editor?.trigger('anyString', 'editor.foldAll');
    else if (this.mode === 'tree') this.treeView?.collapseAll();
  }

  undo() { this.editor.getModel().undo(); this.refreshView(); }
  redo() { this.editor.getModel().redo(); this.refreshView(); }

  async copyToClipboard() {
    try {
      await navigator.clipboard.writeText(this.getValue());
      App.showToast('Copied to clipboard', 'success');
    } catch (e) {
      App.showToast('Failed to copy: ' + e.message, 'error');
    }
  }

  async copyAsYaml() {
    try {
      await navigator.clipboard.writeText(JsonUtils.toYaml(JsonUtils.parse(this.getValue())));
      App.showToast('Copied as YAML to clipboard', 'success');
    } catch (e) {
      App.showToast('Failed to convert to YAML: ' + e.message, 'error');
    }
  }

  async confirmClear() {
    if (JsonUtils.isBlank(this.getValue())) { this.clear(); return; }
    if (await Modal.confirm('Are you sure you want to clear the editor? This action cannot be undone.', 'Clear Editor')) this.clear();
  }

  clear() { this.setValue('{}'); }
}

window.JsonEditor = JsonEditor;
