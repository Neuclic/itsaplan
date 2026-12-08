import { describe, it, expect, beforeEach } from 'bun:test';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';

// Dates relative to today, so a finished cycle stays finished whenever the suite runs.
function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function utcDay(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 10);
}

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columns = view.data!.columns;
  return {
    asOwner,
    columnId: columns[0]!.id,
    doneColumnId: columns.find((c) => c.stateType === 'completed')!.id,
  };
}

function createCycle(api: Api, startDate: string, endDate: string, name = 'Sprint') {
  return api.projects({ projectKey: 'MKT' }).cycles.post({ name, startDate, endDate });
}

describe('historical issues and cycles', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('keeps past start and due dates on create and update', async () => {
    const { asOwner, columnId } = await setup();
    const created = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      title: 'Already started',
      columnId,
      startDate: day(-20),
      dueDate: day(-10),
    });
    expect(created.status).toBe(201);
    expect(utcDay(created.data!.startDate!)).toBe(day(-20));
    expect(utcDay(created.data!.dueDate!)).toBe(day(-10));

    const patched = await asOwner
      .issues({ issueId: created.data!.id })
      .patch({ startDate: day(-30), dueDate: day(-12) });
    expect(patched.status).toBe(200);
    expect(utcDay(patched.data!.startDate!)).toBe(day(-30));
    expect(utcDay(patched.data!.dueDate!)).toBe(day(-12));
  });

  it('lets a member set past start and due dates', async () => {
    const { asOwner, columnId } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');
    const res = await asMember.projects({ projectKey: 'MKT' }).issues.post({
      title: 'Member dates',
      columnId,
      startDate: day(-5),
      dueDate: day(-1),
    });
    expect(res.status).toBe(201);
    expect(utcDay(res.data!.dueDate!)).toBe(day(-1));
  });

  it('records a completed issue on a past cycle without listing it as current activity', async () => {
    const { asOwner, columnId, doneColumnId } = await setup();
    const past = (await createCycle(asOwner, day(-14), day(-8), 'Sprint 0')).data!;
    expect(past.status).toBe('completed');
    const current = (await createCycle(asOwner, day(0), day(6), 'Sprint 1')).data!;

    const created = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      title: 'Shipped last sprint',
      columnId: doneColumnId,
      startDate: day(-14),
      dueDate: day(-9),
      completedAt: day(-10),
      cycleId: past.id,
    });
    expect(created.status).toBe(201);
    expect(created.data!.cycle).toMatchObject({ id: past.id, status: 'completed' });
    expect(utcDay(created.data!.completedAt!)).toBe(day(-10));

    const report = await asOwner.cycles({ cycleId: past.id }).report.get();
    expect(report.status).toBe(200);
    expect(report.data!.summary).toMatchObject({
      scope: { issues: 1 },
      planned: { issues: 1 },
      added: { issues: 0 },
      completed: { issues: 1 },
    });
    expect(report.data!.addedIssues).toEqual([]);

    const currentReport = await asOwner.cycles({ cycleId: current.id }).report.get();
    expect(currentReport.data!.summary.scope.issues).toBe(0);

    const fresh = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      title: 'Doing now',
      columnId,
    });
    const feed = await asOwner.projects({ projectKey: 'MKT' }).analytics.activity.get();
    const ids = feed.data!.items.map((item) => item.issueId);
    expect(ids).toContain(fresh.data!.id);
    expect(ids).not.toContain(created.data!.id);

    const issueFeed = await asOwner.issues({ issueId: created.data!.id }).feed.get({ query: {} });
    const entry = issueFeed.data!.items.find((item) => item.action === 'created');
    expect(entry?.payload.historical).toBe(true);
    expect(utcDay(entry!.createdAt)).toBe(day(-10));
  });

  it('assigns an already completed issue to a past cycle', async () => {
    const { asOwner, doneColumnId } = await setup();
    const past = (await createCycle(asOwner, day(-21), day(-15), 'Sprint 0')).data!;
    const issue = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({
        title: 'Done earlier',
        columnId: doneColumnId,
        completedAt: day(-18),
      })
    ).data!;

    const patched = await asOwner.issues({ issueId: issue.id }).patch({ cycleId: past.id });
    expect(patched.status).toBe(200);
    expect(patched.data!.cycle).toMatchObject({ id: past.id });

    const report = await asOwner.cycles({ cycleId: past.id }).report.get();
    expect(report.data!.summary).toMatchObject({
      planned: { issues: 1 },
      completed: { issues: 1 },
      added: { issues: 0 },
    });
  });

  it('rejects a completion date in the future, off a completed column, or on the current cycle', async () => {
    const { asOwner, columnId, doneColumnId } = await setup();
    const current = (await createCycle(asOwner, day(-1), day(6), 'Sprint 1')).data!;

    const future = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      title: 'Future',
      columnId: doneColumnId,
      completedAt: day(3),
    });
    expect(future.status).toBe(400);
    expect(future.error?.value).toMatchObject({ error: 'Completion date cannot be in the future' });

    const open = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      title: 'Open',
      columnId,
      completedAt: day(-2),
    });
    expect(open.status).toBe(400);
    expect(open.error?.value).toMatchObject({
      error: 'A completion date needs a completed column',
    });

    const running = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      title: 'This sprint',
      columnId: doneColumnId,
      cycleId: current.id,
      completedAt: day(-1),
    });
    expect(running.status).toBe(400);
    expect(running.error?.value).toMatchObject({
      error: 'Set a completion date on a finished cycle, or on an issue that is not in a cycle',
    });
  });

  it('rejects a completion date outside the past cycle', async () => {
    const { asOwner, doneColumnId } = await setup();
    const past = (await createCycle(asOwner, day(-14), day(-8))).data!;
    const res = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      title: 'Wrong week',
      columnId: doneColumnId,
      cycleId: past.id,
      completedAt: day(-20),
    });
    expect(res.status).toBe(400);
    expect(res.error?.value).toMatchObject({
      error: 'Completion date must fall within the cycle',
    });
  });

  it('refuses a member the historical completion and the past cycle', async () => {
    const { asOwner, doneColumnId } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');
    const past = (await createCycle(asOwner, day(-14), day(-8))).data!;
    const issue = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({
        title: 'Done',
        columnId: doneColumnId,
        completedAt: day(-10),
      })
    ).data!;

    const dated = await asMember.issues({ issueId: issue.id }).patch({ completedAt: day(-11) });
    expect(dated.status).toBe(403);

    const planned = await asMember.issues({ issueId: issue.id }).patch({ cycleId: past.id });
    expect(planned.status).toBe(403);
    expect((await asOwner.issues({ issueId: issue.id }).get()).data!.cycle).toBeNull();
  });

  it('lists finished cycles to an owner when asked, and not otherwise', async () => {
    const { asOwner } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');
    const past = (await createCycle(asOwner, day(-14), day(-8))).data!;

    const options = (api: Api, includeCompleted?: 'true') =>
      api
        .projects({ projectKey: 'MKT' })
        .cycles.options.get({ query: includeCompleted ? { includeCompleted } : {} });

    expect((await options(asOwner)).data!.map((c) => c.id)).not.toContain(past.id);
    expect((await options(asOwner, 'true')).data!.map((c) => c.id)).toContain(past.id);
    expect((await options(asMember, 'true')).data!.map((c) => c.id)).not.toContain(past.id);
  });
});
