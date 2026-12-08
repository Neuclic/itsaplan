import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { progressPercent } from '@/utils/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { completionCounts, countableIssues, initiativeCompletions } from '../../utils/completion';
import WidgetEmpty from './WidgetEmpty';

// Project completion from the issues already on the board: done issues over the
// ones that are done or still open. Canceled issues are left out. Each initiative
// uses the same count, from the initiative link the board issue already carries.
export default function CompletionWidget() {
  const t = useTranslations('dashboards');
  const { project } = useShell();
  const { initiatives } = useProjectFeatures();

  const view = useMemo(() => {
    if (!project) return null;
    const stateByColumn = new Map(project.columns.map((column) => [column.id, column.stateType]));
    const stateOf = (columnId: number) => stateByColumn.get(columnId);
    const counts = completionCounts(project.issues, stateOf);
    return {
      counts,
      percent: progressPercent(counts),
      rows: initiatives ? initiativeCompletions(project.issues, stateOf) : [],
    };
  }, [initiatives, project]);

  if (!view) return <Skeleton className="h-10 w-20" />;

  const counted = countableIssues(view.counts);
  if (counted === 0) return <WidgetEmpty>{t('completion.empty')}</WidgetEmpty>;

  return (
    <div className="flex h-full flex-col gap-3">
      <div>
        <div className="text-4xl font-semibold tracking-tight tabular-nums">{view.percent}%</div>
        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
          {t('completion.doneOf', { done: view.counts.completed, total: counted })}
        </p>
      </div>
      {view.rows.length > 0 && (
        <ul className="space-y-1.5">
          {view.rows.map((row) => (
            <li key={row.id} className="flex items-baseline gap-3 text-sm">
              <span dir="auto" className="min-w-0 flex-1 truncate">
                {row.title}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {t('completion.doneOf', { done: row.completed, total: countableIssues(row) })}
              </span>
              <span className="w-12 shrink-0 text-end font-medium tabular-nums">
                {row.percent}%
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
