import type { StateType } from '@/lib/api/endpoints/columns';
import { progressPercent } from '@/utils/progress';

// An issue as the completion count reads it. The board already carries the column
// and the initiative, so the dashboard does not ask the server again.
export interface CompletionIssue {
  columnId: number;
  initiative: { id: number; title: string } | null;
}

export interface CompletionCounts {
  completed: number;
  canceled: number;
  total: number;
}

// Done against every issue that still counts. A canceled issue is left out of both
// sides: it was dropped, not finished, and counting it as done would read as progress.
// The same rule is what `progressPercent` applies to a cycle or an initiative.
export function completionCounts(
  issues: { columnId: number }[],
  stateOf: (columnId: number) => StateType | undefined,
): CompletionCounts {
  let completed = 0;
  let canceled = 0;
  for (const issue of issues) {
    const state = stateOf(issue.columnId);
    if (state === 'completed') completed++;
    else if (state === 'canceled') canceled++;
  }
  return { completed, canceled, total: issues.length };
}

// Issues that are done or still open. Canceled issues are not part of the percentage.
export function countableIssues(counts: CompletionCounts): number {
  return counts.total - counts.canceled;
}

export interface InitiativeCompletion extends CompletionCounts {
  id: number;
  title: string;
  percent: number;
}

// One row per initiative that has an issue left to count, in title order. An issue
// with no initiative stays in the project total and has no row of its own.
export function initiativeCompletions(
  issues: CompletionIssue[],
  stateOf: (columnId: number) => StateType | undefined,
): InitiativeCompletion[] {
  const groups = new Map<number, { title: string; issues: CompletionIssue[] }>();
  for (const issue of issues) {
    const initiative = issue.initiative;
    if (!initiative) continue;
    const group = groups.get(initiative.id);
    if (group) group.issues.push(issue);
    else groups.set(initiative.id, { title: initiative.title, issues: [issue] });
  }

  const rows: InitiativeCompletion[] = [];
  for (const [id, group] of groups) {
    const counts = completionCounts(group.issues, stateOf);
    if (countableIssues(counts) === 0) continue;
    rows.push({ id, title: group.title, ...counts, percent: progressPercent(counts) });
  }
  rows.sort((a, b) => a.title.localeCompare(b.title) || a.id - b.id);
  return rows;
}
