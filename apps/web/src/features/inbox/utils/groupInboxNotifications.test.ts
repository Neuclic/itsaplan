import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { groupInboxNotifications } from './groupInboxNotifications';

function note(partial: Partial<Notification> & Pick<Notification, 'id'>): Notification {
  return {
    type: 'commented',
    actorUserId: null,
    actorName: null,
    readAt: null,
    snoozedUntil: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    issueId: null,
    issueSeq: null,
    issueTitle: null,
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

const issue = (id: number, issueId: number) =>
  note({ id, issueId, issueSeq: issueId, issueTitle: `Issue ${issueId}` });

const ids = (rows: ReturnType<typeof groupInboxNotifications>) =>
  rows.map((row) =>
    row.kind === 'notification' ? row.notification.id : row.notifications.map((n) => n.id),
  );

describe('groupInboxNotifications', () => {
  const items = [
    issue(1, 10),
    issue(2, 20),
    issue(3, 10),
    note({ id: 4, documentId: 7, documentTitle: 'Notes' }),
    issue(5, 20),
    issue(6, 30),
  ];

  it('leaves every notification on its own row when grouping is off', () => {
    assert.deepEqual(ids(groupInboxNotifications(items, false)), [1, 2, 3, 4, 5, 6]);
  });

  it('collapses loaded notifications for one issue and keeps documents separate', () => {
    assert.deepEqual(ids(groupInboxNotifications(items, true)), [[1, 3], [2, 5], 4, 6]);
  });

  it('keeps a single loaded event as a plain row', () => {
    const rows = groupInboxNotifications([issue(6, 30)], true);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].kind, 'notification');
  });
});
