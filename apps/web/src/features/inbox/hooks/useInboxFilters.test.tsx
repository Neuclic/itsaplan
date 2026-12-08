import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useInboxFilters } from './useInboxFilters';

const STORE_KEY = 'planner_inbox_filters';
const replacedGlobals = ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT'] as const;

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let prefs: ReturnType<typeof useInboxFilters>;

function Probe({ projectKey = 'WEB' }: { projectKey?: string }) {
  prefs = useInboxFilters(projectKey);
  return null;
}

function stored() {
  return JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Record<string, unknown>;
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    localStorage: { configurable: true, value: dom.window.localStorage },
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

describe('useInboxFilters', () => {
  it('keeps grouping out of the filters bulk actions send', () => {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ WEB: { types: ['commented'], groupByIssue: true } }),
    );
    act(() => root.render(<Probe />));
    assert.equal(prefs.groupByIssue, true);
    assert.deepEqual(prefs.filters, { types: ['commented'] });

    act(() => prefs.changeFilters({ ...prefs.filters, includeRead: false }));
    assert.equal(prefs.groupByIssue, true);
    assert.deepEqual(prefs.filters, { types: ['commented'], includeRead: false });
    assert.deepEqual(stored().WEB, {
      types: ['commented'],
      includeRead: false,
      groupByIssue: true,
    });

    act(() => prefs.setGroupByIssue(false));
    assert.equal(prefs.groupByIssue, false);
    assert.deepEqual(prefs.filters, { types: ['commented'], includeRead: false });
    assert.deepEqual(stored().WEB, { types: ['commented'], includeRead: false });
  });

  it('stores grouping per project and leaves it off until chosen', () => {
    act(() => root.render(<Probe />));
    assert.equal(prefs.groupByIssue, false);
    act(() => prefs.setGroupByIssue(true));
    act(() => root.render(<Probe key="other" projectKey="API" />));
    assert.equal(prefs.groupByIssue, false);
    act(() => root.render(<Probe key="web" projectKey="WEB" />));
    assert.equal(prefs.groupByIssue, true);
  });
});
