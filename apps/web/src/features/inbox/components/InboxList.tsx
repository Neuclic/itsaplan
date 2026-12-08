'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Notification } from '@/lib/api/endpoints/notifications';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { groupInboxNotifications } from '../utils/groupInboxNotifications';
import InboxListGroup from './InboxListGroup';
import InboxListItem from './InboxListItem';

// The scrollable notification list. Empty and loading states render in place. New
// pages load automatically when the bottom sentinel scrolls into view; selection
// and paging are owned by the page.
export default function InboxList({
  items,
  groupByIssue,
  isLoading,
  selectedId,
  onSelect,
  onToggleRead,
  onSnooze,
  onDelete,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
}: {
  items: Notification[];
  groupByIssue: boolean;
  isLoading: boolean;
  selectedId: number | null;
  onSelect: (n: Notification) => void;
  onToggleRead: (n: Notification, read: boolean) => void;
  onSnooze: (n: Notification, until: string | null) => void;
  onDelete: (n: Notification) => void;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
}) {
  const t = useTranslations('inbox');
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const rows = useMemo(() => groupInboxNotifications(items, groupByIssue), [items, groupByIssue]);

  const toggleGroup = (issueId: number) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(issueId)) next.delete(issueId);
      else next.add(issueId);
      return next;
    });
  };

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isFetchingNextPage) onLoadMore();
      },
      // Start loading a bit before the sentinel is fully visible.
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, onLoadMore]);

  if (isLoading) return <ListSkeleton rows={6} className="p-3" rowClassName="h-16" />;
  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
        {t('empty')}
      </div>
    );
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {rows.map((row) =>
        row.kind === 'issue' ? (
          <InboxListGroup
            key={`issue-${row.issueId}`}
            notifications={row.notifications}
            expanded={expanded.has(row.issueId)}
            selectedId={selectedId}
            onToggle={() => toggleGroup(row.issueId)}
            onSelect={onSelect}
            onToggleRead={onToggleRead}
            onSnooze={onSnooze}
            onDelete={onDelete}
          />
        ) : (
          <InboxListItem
            key={row.notification.id}
            notification={row.notification}
            selected={row.notification.id === selectedId}
            onSelect={() => onSelect(row.notification)}
            onToggleRead={(read) => onToggleRead(row.notification, read)}
            onSnooze={(until) => onSnooze(row.notification, until)}
            onDelete={() => onDelete(row.notification)}
          />
        ),
      )}
      {hasNextPage && <div ref={sentinelRef} className="h-px" />}
      {isFetchingNextPage && <ListSkeleton rows={2} className="p-3" rowClassName="h-16" />}
    </div>
  );
}
