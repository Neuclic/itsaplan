import {
  db,
  dueReminder,
  issue,
  notificationDelivery,
  project,
  projectColumn,
  projectMember,
  team,
  user,
  getWebPushConfig,
  type DeliveryPayload,
} from '@repo/db';
import { and, eq, isNotNull, isNull, lte, notExists, notInArray, or, sql } from 'drizzle-orm';
import { getPreferencesForUsers } from '#modules/notification-preferences/service';
import { getPushSubscriptionIds } from '#modules/push/service';
import { outsideLockedWorkspaces } from '#shared/workspace-locks';
import { issueUrl, teamRef } from '#modules/teams/ref';

// One push to the assignee on the due date, and one the first sweep after it.
// Both wait until the assignee has ticked `due` on Push for that project.

const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Kind = 'due' | 'overdue';

interface Candidate {
  issueId: number;
  projectId: number;
  title: string;
  seq: number;
  dueDate: string;
  assigneeUserId: string;
  projectKey: string;
  teamId: number;
  teamSlug: string | null;
}

async function databaseToday(): Promise<string> {
  const rows = (await db.execute(sql`select current_date::text as today`)) as unknown as {
    today: string;
  }[];
  const today = rows[0]?.today;
  if (!today || !DATE.test(today)) throw new Error('The database returned no current date');
  return today;
}

// Queues the reminders that are due on `today` (YYYY-MM-DD). The database date is
// used when the caller leaves it out. Returns how many issues got a new reminder.
export async function sweepDueReminders(today?: string): Promise<number> {
  const vapid = getWebPushConfig();
  if (!vapid) return 0;
  const day = today ?? (await databaseToday());
  if (!DATE.test(day)) throw new Error('today must be YYYY-MM-DD');

  const open = await outsideLockedWorkspaces(issue.projectId);
  const rows = await db
    .select({
      issueId: issue.id,
      projectId: issue.projectId,
      title: issue.title,
      seq: issue.sequenceNumber,
      dueDate: issue.dueDate,
      assigneeUserId: issue.assigneeUserId,
      projectKey: project.key,
      teamId: team.id,
      teamSlug: team.slug,
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .innerJoin(
      projectMember,
      and(
        eq(projectMember.projectId, issue.projectId),
        eq(projectMember.userId, issue.assigneeUserId),
      ),
    )
    .innerJoin(user, eq(user.id, issue.assigneeUserId))
    .where(
      and(
        isNull(issue.archivedAt),
        isNull(project.archivedAt),
        isNotNull(issue.assigneeUserId),
        isNotNull(issue.dueDate),
        lte(issue.dueDate, day),
        notInArray(projectColumn.stateType, ['completed', 'canceled']),
        or(isNull(user.active), eq(user.active, true)),
        // A recorded reminder stays out of the next sweep. A new date or assignee does not.
        notExists(
          db
            .select({ one: sql`1` })
            .from(dueReminder)
            .where(
              and(
                eq(dueReminder.issueId, issue.id),
                eq(dueReminder.userId, issue.assigneeUserId),
                eq(dueReminder.dueDate, issue.dueDate),
                sql`${dueReminder.kind} = case when ${issue.dueDate} = ${day}::date then 'due' else 'overdue' end`,
              ),
            ),
        ),
        open,
      ),
    );

  const byProject = new Map<number, Candidate[]>();
  for (const row of rows) {
    if (row.dueDate == null || row.assigneeUserId == null) continue;
    const item: Candidate = { ...row, dueDate: row.dueDate, assigneeUserId: row.assigneeUserId };
    const list = byProject.get(item.projectId) ?? [];
    list.push(item);
    byProject.set(item.projectId, list);
  }

  let queued = 0;
  for (const [projectId, items] of byProject) {
    const userIds = [...new Set(items.map((item) => item.assigneeUserId))];
    const [prefs, subscriptions] = await Promise.all([
      getPreferencesForUsers(projectId, userIds),
      getPushSubscriptionIds(userIds, vapid.publicKey),
    ]);
    for (const item of items) {
      if (!prefs.get(item.assigneeUserId)?.pushEvents.due) continue;
      const subscriptionIds = subscriptions.get(item.assigneeUserId);
      if (!subscriptionIds?.length) continue;
      const kind: Kind = item.dueDate === day ? 'due' : 'overdue';
      if (await queueReminder(item, kind, subscriptionIds)) queued += 1;
    }
  }
  return queued;
}

async function queueReminder(
  item: Candidate,
  kind: Kind,
  subscriptionIds: number[],
): Promise<boolean> {
  const ref = teamRef({ id: item.teamId, slug: item.teamSlug });
  const key = `${item.projectKey}-${item.seq}`;
  const url = issueUrl(ref, item.projectKey, item.seq);
  const payload: DeliveryPayload = {
    title: `${key} ${item.title}`,
    text: kind === 'due' ? 'Due today' : 'Overdue',
    tag: `due-${item.issueId}-${item.dueDate}-${kind}`,
    ...(url ? { url } : {}),
  };
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(dueReminder)
      .values({
        userId: item.assigneeUserId,
        issueId: item.issueId,
        dueDate: item.dueDate,
        kind,
      })
      .onConflictDoNothing({
        target: [dueReminder.userId, dueReminder.issueId, dueReminder.dueDate, dueReminder.kind],
      })
      .returning({ id: dueReminder.id });
    if (inserted.length === 0) return false;
    await tx.insert(notificationDelivery).values(
      subscriptionIds.map((id) => ({
        projectId: item.projectId,
        channel: 'push' as const,
        recipient: String(id),
        payload,
      })),
    );
    return true;
  });
}
