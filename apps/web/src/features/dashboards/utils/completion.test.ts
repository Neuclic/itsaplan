import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StateType } from '@/lib/api/endpoints/columns';
import { progressPercent } from '@/utils/progress';
import {
  completionCounts,
  countableIssues,
  initiativeCompletions,
  type CompletionIssue,
} from './completion';

const STATES: Record<number, StateType> = {
  1: 'started',
  2: 'completed',
  3: 'canceled',
  4: 'backlog',
};

const stateOf = (columnId: number) => STATES[columnId];

function issue(
  columnId: number,
  initiative: { id: number; title: string } | null = null,
): CompletionIssue {
  return { columnId, initiative };
}

describe('completionCounts', () => {
  it('counts done against open plus done and leaves canceled out', () => {
    const counts = completionCounts([issue(1), issue(2), issue(2), issue(3), issue(4)], stateOf);
    assert.deepEqual(counts, { completed: 2, canceled: 1, total: 5 });
    assert.equal(countableIssues(counts), 4);
    assert.equal(progressPercent(counts), 50);
  });

  it('counts an issue in an unknown column as still open', () => {
    const counts = completionCounts([issue(9)], stateOf);
    assert.deepEqual(counts, { completed: 0, canceled: 0, total: 1 });
    assert.equal(progressPercent(counts), 0);
  });

  it('has nothing to measure when every issue is canceled', () => {
    const counts = completionCounts([issue(3), issue(3)], stateOf);
    assert.equal(countableIssues(counts), 0);
    assert.equal(progressPercent(counts), 0);
  });
});

describe('initiativeCompletions', () => {
  it('groups by initiative and skips a group that is only canceled', () => {
    const rows = initiativeCompletions(
      [
        issue(2, { id: 2, title: 'Beta' }),
        issue(1, { id: 1, title: 'Alpha' }),
        issue(2, { id: 1, title: 'Alpha' }),
        issue(3, { id: 3, title: 'Dropped' }),
        issue(4, null),
      ],
      stateOf,
    );
    assert.deepEqual(
      rows.map((row) => [row.id, row.title, row.percent, countableIssues(row)]),
      [
        [1, 'Alpha', 50, 2],
        [2, 'Beta', 100, 1],
      ],
    );
  });
});
