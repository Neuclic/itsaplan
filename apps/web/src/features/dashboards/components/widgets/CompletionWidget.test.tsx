import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { ShellCtx, type ShellContext } from '@/context/shellContext';
import type { StateType } from '@/lib/api/endpoints/columns';
import dashboards from '../../../../../messages/en/dashboards.json';
import CompletionWidget from './CompletionWidget';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

function render(initiativesEnabled: boolean) {
  const column = (id: number, stateType: StateType) => ({ id, stateType });
  const shell = {
    project: {
      project: { initiativesEnabled },
      columns: [column(1, 'started'), column(2, 'completed'), column(3, 'canceled')],
      issues: [
        { columnId: 1, initiative: { id: 10, title: 'Alpha' } },
        { columnId: 2, initiative: { id: 10, title: 'Alpha' } },
        { columnId: 2, initiative: { id: 11, title: 'Beta' } },
        { columnId: 3, initiative: null },
      ],
    },
  } as unknown as ShellContext;
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ dashboards }} timeZone="UTC">
        <ShellCtx.Provider value={shell}>
          <CompletionWidget />
        </ShellCtx.Provider>
      </NextIntlClientProvider>,
    ),
  );
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const { createRoot } = await import('react-dom/client');
  const element = document.querySelector('#root');
  assert.ok(element);
  root = createRoot(element);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('CompletionWidget', () => {
  it('shows the project percentage and each initiative', () => {
    render(true);
    const text = document.body.textContent ?? '';
    assert.ok(text.includes('67%'));
    assert.ok(text.includes('2 of 3 done'));
    assert.ok(text.includes('Alpha'));
    assert.ok(text.includes('1 of 2 done'));
    assert.ok(text.includes('50%'));
    assert.ok(text.includes('Beta'));
    assert.ok(text.includes('1 of 1 done'));
    assert.ok(text.includes('100%'));
  });

  it('hides initiative rows when initiatives are off', () => {
    render(false);
    const text = document.body.textContent ?? '';
    assert.ok(text.includes('67%'));
    assert.equal(text.includes('Alpha'), false);
  });

  it('says there is nothing to count when every issue is canceled', () => {
    const shell = {
      project: {
        project: { initiativesEnabled: true },
        columns: [{ id: 3, stateType: 'canceled' }],
        issues: [{ columnId: 3, initiative: null }],
      },
    } as unknown as ShellContext;
    act(() =>
      root.render(
        <NextIntlClientProvider locale="en" messages={{ dashboards }} timeZone="UTC">
          <ShellCtx.Provider value={shell}>
            <CompletionWidget />
          </ShellCtx.Provider>
        </NextIntlClientProvider>,
      ),
    );
    assert.ok(document.body.textContent?.includes(dashboards.completion.empty));
  });
});
