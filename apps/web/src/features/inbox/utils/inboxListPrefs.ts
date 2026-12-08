import type { NotificationFilters } from '@/lib/api/endpoints/notifications';

export type InboxListPrefs = {
  filters: NotificationFilters;
  groupByIssue: boolean;
};

// `groupByIssue` is stored with the filters and removed before they are sent.
// Mark all and delete all post `filters` to the API, so the display toggle cannot
// change which notifications those actions match.
export function readInboxListPrefs(raw: unknown): InboxListPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { filters: {}, groupByIssue: false };
  }
  const { groupByIssue, ...filters } = raw as NotificationFilters & { groupByIssue?: unknown };
  return { filters, groupByIssue: groupByIssue === true };
}

export function writeInboxListPrefs(
  prefs: InboxListPrefs,
): NotificationFilters & { groupByIssue?: true } {
  return prefs.groupByIssue ? { ...prefs.filters, groupByIssue: true } : { ...prefs.filters };
}
