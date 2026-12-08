import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationFilters } from '@/lib/api/endpoints/notifications';
import {
  readInboxListPrefs,
  writeInboxListPrefs,
  type InboxListPrefs,
} from '../utils/inboxListPrefs';

// The inbox toolbar's type filter and display toggles, kept per project in
// localStorage so reopening the inbox restores the last choices. Grouping is a
// display choice in that same entry; `filters` is what the list and the bulk
// actions send.

const STORE_KEY = 'planner_inbox_filters';

function readStore(): Record<string, unknown> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function useInboxFilters(projectKey: string) {
  // Applied in an effect so the server render and the first client render both
  // start from the defaults. localStorage is read after mount.
  const [prefs, setPrefs] = useState<InboxListPrefs>({ filters: {}, groupByIssue: false });
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    const stored = readInboxListPrefs(readStore()[projectKey]);
    prefsRef.current = stored;
    setPrefs(stored);
  }, [projectKey]);

  const persist = useCallback(
    (next: InboxListPrefs) => {
      prefsRef.current = next;
      setPrefs(next);
      const store = readStore();
      store[projectKey] = writeInboxListPrefs(next);
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
      } catch {
        // Storage unavailable (private mode / quota): the choice still applies.
      }
    },
    [projectKey],
  );

  const changeFilters = useCallback(
    (filters: NotificationFilters) =>
      persist({ filters, groupByIssue: prefsRef.current.groupByIssue }),
    [persist],
  );

  const setGroupByIssue = useCallback(
    (groupByIssue: boolean) => persist({ filters: prefsRef.current.filters, groupByIssue }),
    [persist],
  );

  return {
    filters: prefs.filters,
    groupByIssue: prefs.groupByIssue,
    changeFilters,
    setGroupByIssue,
  };
}
