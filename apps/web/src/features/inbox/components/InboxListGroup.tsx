'use client';

import { ChevronRight, Clock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { formatDurationShort } from '@/utils/dates';
import { notificationEventText, notificationSubject } from '@/utils/inboxNotification';
import { cn } from '@/lib/utils';
import InboxListItem from './InboxListItem';

// The collapsed row for one issue: its title, the newest event, and how many
// loaded notifications sit under it. Opening it lists those events, each with
// its own actions. The count is the loaded window, not a server total.
export default function InboxListGroup({
  notifications,
  expanded,
  selectedId,
  onToggle,
  onSelect,
  onToggleRead,
  onSnooze,
  onDelete,
}: {
  notifications: Notification[];
  expanded: boolean;
  selectedId: number | null;
  onToggle: () => void;
  onSelect: (n: Notification) => void;
  onToggleRead: (n: Notification, read: boolean) => void;
  onSnooze: (n: Notification, until: string | null) => void;
  onDelete: (n: Notification) => void;
}) {
  const t = useTranslations('inbox');
  const te = useTranslations('inbox.event');
  const tDocuments = useTranslations('documents');
  const latest = notifications[0];
  const subject = notificationSubject(latest, tDocuments('untitled'));
  const eventText = notificationEventText(latest, te);
  const unread = notifications.some((n) => n.readAt == null);
  const snoozed =
    latest.snoozedUntil != null && new Date(latest.snoozedUntil).getTime() > Date.now();
  const selected = notifications.some((n) => n.id === selectedId);
  const countLabel = t('groupCount', { count: notifications.length });

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className={cn(
          'flex w-full items-start gap-3 border-b px-4 py-3 text-start transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          !expanded && selected ? 'bg-accent' : 'hover:bg-accent/50',
        )}
      >
        <ChevronRight
          className={cn(
            'mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200 rtl:rotate-180',
            expanded && 'rotate-90 rtl:rotate-90',
          )}
        />
        <div className="min-w-0 flex-1">
          <span
            className={cn(
              'block truncate text-sm',
              unread ? 'font-medium text-foreground' : 'text-muted-foreground',
            )}
          >
            {subject}
          </span>
          <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            {snoozed && <Clock className="size-3 shrink-0" />}
            <span className="truncate" title={eventText}>
              {eventText}
            </span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          <span className="text-xs text-muted-foreground">
            {formatDurationShort(latest.createdAt)}
          </span>
          <span
            className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums"
            title={countLabel}
            aria-label={countLabel}
          >
            {notifications.length}
          </span>
          {unread && <span className="size-2 rounded-full bg-primary" />}
        </div>
      </button>
      {expanded && (
        <div className="bg-muted/30 ps-6">
          {notifications.map((n) => (
            <InboxListItem
              key={n.id}
              notification={n}
              selected={n.id === selectedId}
              onSelect={() => onSelect(n)}
              onToggleRead={(read) => onToggleRead(n, read)}
              onSnooze={(until) => onSnooze(n, until)}
              onDelete={() => onDelete(n)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
