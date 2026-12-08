import type { Notification } from '@/lib/api/endpoints/notifications';

export type InboxListEntry =
  | { kind: 'notification'; notification: Notification }
  | { kind: 'issue'; issueId: number; notifications: Notification[] };

// With grouping off, each notification is its own row. With grouping on, every
// loaded notification for one issue becomes one row at the newest event's place,
// newest first inside the row. One loaded event stays a plain row. A document
// notification has no issue and stays a plain row. The count is this loaded
// window: a later page joins the issue's row when it arrives.
export function groupInboxNotifications(
  items: Notification[],
  groupByIssue: boolean,
): InboxListEntry[] {
  if (!groupByIssue) {
    return items.map((notification) => ({ kind: 'notification', notification }));
  }

  const byIssue = new Map<number, Notification[]>();
  for (const item of items) {
    if (item.issueId == null) continue;
    const list = byIssue.get(item.issueId);
    if (list) list.push(item);
    else byIssue.set(item.issueId, [item]);
  }

  const seen = new Set<number>();
  const rows: InboxListEntry[] = [];
  for (const item of items) {
    if (item.issueId == null) {
      rows.push({ kind: 'notification', notification: item });
      continue;
    }
    if (seen.has(item.issueId)) continue;
    seen.add(item.issueId);
    const notifications = byIssue.get(item.issueId) ?? [item];
    if (notifications.length === 1) {
      rows.push({ kind: 'notification', notification: item });
    } else {
      rows.push({ kind: 'issue', issueId: item.issueId, notifications });
    }
  }
  return rows;
}
