import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Notification } from '@/lib/api/endpoints/notifications';
import common from '../../../../messages/en/common.json';
import documents from '../../../../messages/en/documents.json';
import inbox from '../../../../messages/en/inbox.json';
import InboxList from './InboxList';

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
let selectedId: number | null;

function note(partial: Partial<Notification> & Pick<Notification, 'id'>): Notification {
  return {
    type: 'commented',
    actorUserId: null,
    actorName: 'Ada',
    readAt: null,
    snoozedUntil: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    issueId: 10,
    issueSeq: 10,
    issueTitle: 'Ship grouping',
    issueStateType: null,
    issueCommentId: null,
    documentId: null,
    documentTitle: null,
    documentIcon: null,
    documentCommentId: null,
    projectId: 1,
    projectKey: 'WEB',
    projectName: 'Web',
    fromState: null,
    toState: null,
    reactionEmoji: null,
    ...partial,
  };
}

const items = [
  note({ id: 1, actorName: 'Ada' }),
  note({ id: 2, actorName: 'Bea', type: 'assigned' }),
  note({
    id: 3,
    issueId: null,
    issueSeq: null,
    issueTitle: null,
    documentId: 4,
    documentTitle: 'Notes',
  }),
];

function render(groupByIssue: boolean) {
  act(() =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ common, documents, inbox }} timeZone="UTC">
        <InboxList
          items={items}
          groupByIssue={groupByIssue}
          isLoading={false}
          selectedId={selectedId}
          onSelect={(n) => {
            selectedId = n.id;
          }}
          onToggleRead={() => {}}
          onSnooze={() => {}}
          onDelete={() => {}}
          hasNextPage={false}
          isFetchingNextPage={false}
          onLoadMore={() => {}}
        />
      </NextIntlClientProvider>,
    ),
  );
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/inbox' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  selectedId = null;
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

function groupSummary() {
  return document.querySelector<HTMLButtonElement>('.tabular-nums')?.closest('button') ?? null;
}

describe('InboxList grouping', () => {
  it('keeps one row per event when grouping is off', () => {
    render(false);
    assert.equal(groupSummary(), null);
    assert.equal(document.querySelectorAll('[role="button"]').length, 3);
    assert.match(document.body.textContent ?? '', /Bea assigned the issue to you/);
  });

  it('collapses an issue and expands it to the individual events', () => {
    render(true);
    const summary = groupSummary();
    assert.ok(summary);
    assert.equal(summary.getAttribute('aria-label'), null);
    assert.match(summary.textContent ?? '', /WEB-10 Ship grouping/);
    assert.match(summary.textContent ?? '', /Ada commented/);
    assert.equal(summary.querySelector('[aria-label="2 notifications"]')?.textContent, '2');
    assert.doesNotMatch(document.body.textContent ?? '', /Bea assigned the issue to you/);
    assert.match(document.body.textContent ?? '', /Notes/);
    // The document row keeps its own action. The grouped issue's actions appear once it opens.
    assert.equal(document.querySelectorAll('button[title="More"]').length, 1);

    act(() => summary.click());
    assert.equal(summary.getAttribute('aria-expanded'), 'true');
    assert.match(document.body.textContent ?? '', /Bea assigned the issue to you/);
    assert.equal(document.querySelectorAll('button[title="More"]').length, 3);

    const event = [...document.querySelectorAll<HTMLElement>('[role="button"]')].find((row) =>
      row.textContent?.includes('Bea assigned the issue to you'),
    );
    assert.ok(event);
    act(() => event.click());
    assert.equal(selectedId, 2);
  });
});
