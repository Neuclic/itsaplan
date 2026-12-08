import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { db, notificationDelivery, user } from '@repo/db';
import { asc, eq } from 'drizzle-orm';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { sweepDueReminders } from '../../due-reminders';

// The sweep the api runs each hour. It queues one push on the due date and one
// once the date has passed, for an assignee who turned the reminder on.

const ENV = ['WEB_PUSH_VAPID_PUBLIC_KEY', 'WEB_PUSH_VAPID_PRIVATE_KEY', 'WEB_PUSH_SUBJECT'];
const TODAY = '2026-12-08';
const none = {
  assigned: false,
  mentioned: false,
  commented: false,
  state_changed: false,
  reacted: false,
  due: false,
};
const off = {
  emailEvents: none,
  telegramEvents: none,
  slackEvents: none,
  discordEvents: none,
  pushEvents: none,
};

interface Member {
  api: Api;
  userId: string;
  email: string;
}

let saved: (string | undefined)[];

beforeEach(async () => {
  saved = ENV.map((name) => process.env[name]);
  await resetDb();
  process.env.WEB_PUSH_VAPID_PUBLIC_KEY =
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  process.env.WEB_PUSH_VAPID_PRIVATE_KEY = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
  process.env.WEB_PUSH_SUBJECT = 'mailto:ops@example.com';
});

afterEach(() => {
  ENV.forEach((name, i) => {
    if (saved[i] === undefined) delete process.env[name];
    else process.env[name] = saved[i];
  });
});

async function setup() {
  const ownerUser = await signUpTestUser();
  const api = authedApi(ownerUser.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const view = (await api.projects({ projectKey: 'MKT' }).get()).data!;
  const done = view.columns.find((column) => column.stateType === 'completed')!;
  const owner: Member = { api, userId: ownerUser.userId, email: ownerUser.email };
  const memberUser = await signUpTestUser();
  const invite = await api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: memberUser.email, role: 'member' });
  const memberApi = authedApi(memberUser.cookie);
  await memberApi.invites({ token: invite.data!.token }).accept.post();
  const member: Member = {
    api: memberApi,
    userId: memberUser.userId,
    email: memberUser.email,
  };
  return {
    owner,
    member,
    project: view.project,
    columnId: view.columns[0].id,
    doneColumnId: done.id,
  };
}

async function subscribe(member: Member): Promise<number> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const res = await member.api.push.subscriptions.post({
    endpoint: `https://example.com/push/${randomUUID()}`,
    keys: {
      p256dh: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString(
        'base64url',
      ),
      auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
    },
  });
  return res.data!.id;
}

function optIn(member: Member) {
  return member.api.account['notification-preferences'].patch({
    defaults: { ...off, pushEvents: { ...none, due: true } },
  });
}

function queued() {
  return db
    .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
    .from(notificationDelivery)
    .where(eq(notificationDelivery.channel, 'push'))
    .orderBy(asc(notificationDelivery.id));
}

async function addIssue(owner: Member, columnId: number, assigneeUserId: string, dueDate: string) {
  return (
    await owner.api.projects({ projectKey: 'MKT' }).issues.post({
      columnId,
      title: 'Task',
      assigneeUserId,
      dueDate,
    })
  ).data!;
}

describe('due reminders', () => {
  it('queues one push per browser on the due date, then one overdue push the next day', async () => {
    const { owner, member, project, columnId } = await setup();
    const browsers = [await subscribe(member), await subscribe(member)];
    await optIn(member);
    const issue = await addIssue(owner, columnId, member.userId, TODAY);

    expect(await sweepDueReminders(TODAY)).toBe(1);
    expect(await sweepDueReminders(TODAY)).toBe(0);

    const dueRows = await queued();
    expect(dueRows.map((row) => Number(row.recipient)).sort()).toEqual(browsers.sort());
    for (const row of dueRows) {
      expect(row.payload).toEqual({
        title: `${issue.identifier} Task`,
        text: 'Due today',
        url: `${process.env.APP_URL}/${project.teamRef}/issue/${issue.identifier}`,
        tag: `due-${issue.id}-${TODAY}-due`,
      });
    }

    expect(await sweepDueReminders('2026-12-09')).toBe(1);
    expect(await sweepDueReminders('2026-12-10')).toBe(0);
    const overdue = (await queued()).slice(dueRows.length);
    expect(overdue).toHaveLength(browsers.length);
    for (const row of overdue) {
      expect(row.payload).toMatchObject({
        text: 'Overdue',
        tag: `due-${issue.id}-${TODAY}-overdue`,
      });
    }
  });

  it('queues one overdue push when the due date is already past', async () => {
    const { owner, member, columnId } = await setup();
    await subscribe(member);
    await optIn(member);
    const issue = await addIssue(owner, columnId, member.userId, '2026-12-07');

    expect(await sweepDueReminders(TODAY)).toBe(1);
    expect(await sweepDueReminders('2026-12-09')).toBe(0);

    const rows = await queued();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.payload).toMatchObject({
      text: 'Overdue',
      tag: `due-${issue.id}-2026-12-07-overdue`,
    });
  });

  it('queues again for a new due date and for a new assignee', async () => {
    const { owner, member, columnId } = await setup();
    await subscribe(member);
    await subscribe(owner);
    await optIn(member);
    await optIn(owner);
    const issue = await addIssue(owner, columnId, member.userId, TODAY);
    expect(await sweepDueReminders(TODAY)).toBe(1);

    await owner.api.issues({ issueId: issue.id }).patch({
      dueDate: '2026-12-09',
      assigneeUserId: owner.userId,
    });
    expect(await sweepDueReminders('2026-12-09')).toBe(1);

    const rows = await queued();
    expect(rows).toHaveLength(2);
    expect(rows[1]!.payload).toMatchObject({
      text: 'Due today',
      tag: `due-${issue.id}-2026-12-09-due`,
    });
    expect(Number(rows[1]!.recipient)).not.toBe(Number(rows[0]!.recipient));
  });

  it('skips a future date, a closed issue, an archive, and an assignee who opted out', async () => {
    const { owner, member, columnId, doneColumnId } = await setup();
    await subscribe(member);
    await optIn(member);
    await addIssue(owner, columnId, member.userId, '2026-12-09');
    await addIssue(owner, doneColumnId, member.userId, TODAY);
    const archived = await addIssue(owner, columnId, member.userId, TODAY);
    await owner.api.issues({ issueId: archived.id }).archive.post({});
    await addIssue(owner, columnId, owner.userId, TODAY);
    await subscribe(owner);

    expect(await sweepDueReminders(TODAY)).toBe(0);
    expect(await queued()).toEqual([]);
  });

  it('follows a project that turns the reminder off', async () => {
    const { owner, member, columnId } = await setup();
    await subscribe(member);
    await optIn(member);
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      ...off,
      pushEvents: none,
    });
    await addIssue(owner, columnId, member.userId, TODAY);

    expect(await sweepDueReminders(TODAY)).toBe(0);
    expect(await queued()).toEqual([]);
  });

  it('waits for a subscription, and sends nothing while push is off or the account is inactive', async () => {
    const { owner, member, columnId } = await setup();
    await optIn(member);
    await addIssue(owner, columnId, member.userId, TODAY);
    expect(await sweepDueReminders(TODAY)).toBe(0);

    await subscribe(member);
    delete process.env.WEB_PUSH_SUBJECT;
    expect(await sweepDueReminders(TODAY)).toBe(0);

    process.env.WEB_PUSH_SUBJECT = 'mailto:ops@example.com';
    await db.update(user).set({ active: false }).where(eq(user.id, member.userId));
    expect(await sweepDueReminders(TODAY)).toBe(0);
    expect(await queued()).toEqual([]);
  });
});
