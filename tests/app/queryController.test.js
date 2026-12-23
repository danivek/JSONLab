import { beforeEach, describe, expect, it, vi } from 'vitest';
import { byId, click, mountPage } from '../helpers/dom.js';

let app, controller;
const output = () => controller.queryOutputEditor.getValue();

beforeEach(() => {
  mountPage();
  app = { editors: [{ getValue: () => '{"a":[1,2]}', setValue: vi.fn() }], showToast: vi.fn() };
  controller = new QueryController(app);
});

describe('QueryController', () => {
  it('loads the left editor and runs the query after typing', () => {
    vi.useFakeTimers();
    controller.init();
    expect(controller.queryInputEditor.getValue()).toBe('{"a":[1,2]}');
    expect(output()).toBe('');
    byId('query-input').value = '$.a[*]';
    byId('query-input').dispatchEvent(new Event('input'));
    expect(output()).toBe('');
    vi.advanceTimersByTime(300);
    expect(JSON.parse(output())).toEqual([1, 2]);
  });

  it('runs again when the engine changes, once per change after a second init', () => {
    controller.init();
    controller.init();
    expect(monaco.editor.create).toHaveBeenCalledTimes(2);
    const run = vi.spyOn(controller, 'runQuery');
    byId('query-input').value = 'a[0]';
    const radio = document.querySelector('[name=query-engine][value=jmespath]');
    radio.checked = true;
    radio.dispatchEvent(new Event('change'));
    expect(run).toHaveBeenCalledOnce();
    expect(output()).toBe('1');
  });

  it('applies a valid result', () => {
    controller.init();
    controller.queryOutputEditor.setValue('[1]');
    click(byId('btn-query-apply'));
    expect(app.editors[0].setValue).toHaveBeenCalledWith('[1]');
    expect(app.showToast).toHaveBeenCalledWith('Query result applied to editor', 'success');
  });

  it('keeps large numbers, or warns when it cannot', () => {
    app.editors[0].getValue = () => '[12345678901234567890,1]';
    controller.init();
    byId('query-input').value = '$';
    controller.runQuery();
    controller.applyQueryResult();
    expect(app.editors[0].setValue.mock.lastCall[0]).toContain('12345678901234567890');
    expect(app.showToast).toHaveBeenLastCalledWith('Query result applied to editor', 'success');

    controller.queryInputEditor.setValue('[12345678901234567890,12345678901234567891]');
    controller.runQuery();
    controller.applyQueryResult();
    expect(app.showToast).toHaveBeenLastCalledWith('Query result applied, but some large numbers can be rounded');

    // The sum is ...891, but the engine gives the rounded value of ...890
    app.showToast.mockClear();
    document.querySelector('[name=query-engine][value=jmespath]').checked = true;
    controller.queryInputEditor.setValue('[12345678901234567890,1]');
    byId('query-input').value = 'sum(@)';
    controller.runQuery();
    controller.applyQueryResult();
    expect(app.showToast).toHaveBeenLastCalledWith('Query result applied, but some large numbers can be rounded');
  });

  it('refuses to apply an error, an empty result or invalid JSON', () => {
    controller.init();
    byId('query-input').value = 'a[';
    document.querySelector('[value=jmespath]').checked = true;
    controller.runQuery();
    expect(output()).toMatch(/^Error: Query error \(jmespath\)/);
    controller.applyQueryResult();
    controller.queryOutputEditor.setValue('');
    controller.applyQueryResult();
    controller.queryOutputEditor.setValue('{');
    controller.applyQueryResult();
    expect(app.showToast.mock.calls.map(([message]) => message)).toEqual([
      'Invalid query result to apply', 'Invalid query result to apply', 'Result is not valid JSON',
    ]);
    expect(app.editors[0].setValue).not.toHaveBeenCalled();
  });

  it('does not apply without a target editor', () => {
    controller.init();
    app.editors = [];
    controller.queryOutputEditor.setValue('[1]');
    controller.applyQueryResult();
    expect(app.showToast).not.toHaveBeenCalled();
  });

  it('uses JSONPath by default and needs QueryUtils', () => {
    controller.init();
    document.querySelectorAll('[name=query-engine]').forEach((radio) => radio.remove());
    byId('query-input').value = '$.a[0]';
    controller.runQuery();
    expect(JSON.parse(output())).toEqual([1]);
    controller.queryOutputEditor.setValue('old');
    vi.stubGlobal('QueryUtils', undefined);
    controller.runQuery();
    expect(output()).toBe('old');
  });

  it('works on a partial page', () => {
    byId('btn-query-apply').remove();
    byId('query-editor-input').remove();
    controller.init();
    expect(controller.queryInputEditor).toBeNull();
    byId('query-input').remove();
    controller.init();
    controller.bindEvents(new AbortController().signal);
    controller.runQuery();
    expect(monaco.editor.create).not.toHaveBeenCalled();
  });
});
