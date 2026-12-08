import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readInboxListPrefs, writeInboxListPrefs } from './inboxListPrefs';

describe('inboxListPrefs', () => {
  it('starts with the filters only and grouping off', () => {
    assert.deepEqual(readInboxListPrefs(null), { filters: {}, groupByIssue: false });
    assert.deepEqual(readInboxListPrefs([]), { filters: {}, groupByIssue: false });
    assert.deepEqual(readInboxListPrefs({ includeRead: false, includeSnoozed: true }), {
      filters: { includeRead: false, includeSnoozed: true },
      groupByIssue: false,
    });
  });

  it('keeps grouping out of the filters the API receives', () => {
    const prefs = readInboxListPrefs({
      types: ['commented'],
      groupByIssue: true,
      includeRead: false,
    });
    assert.equal(prefs.groupByIssue, true);
    assert.deepEqual(prefs.filters, { types: ['commented'], includeRead: false });
    assert.equal('groupByIssue' in prefs.filters, false);
  });

  it('writes the toggle only while it is on', () => {
    assert.deepEqual(
      writeInboxListPrefs({ filters: { includeSnoozed: true }, groupByIssue: true }),
      { includeSnoozed: true, groupByIssue: true },
    );
    assert.deepEqual(
      writeInboxListPrefs({ filters: { includeSnoozed: true }, groupByIssue: false }),
      { includeSnoozed: true },
    );
  });
});
