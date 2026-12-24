import { after } from "next/server";
import { and, count, eq, gte, inArray, isNull } from "drizzle-orm";
import {
  groups,
  memberships,
  notifications,
  reports,
  taskFollowers,
  taskResponsible,
  tasks,
  taskUnits,
  unitMembers,
  users,
  userTasks,
} from "@/db/schema";
import { getDb } from "@/lib/db";
import { displayName } from "@/lib/graphql/mappers";
import { progressLabel } from "@/lib/taskProgress";
import {
  activityRecipients,
  assignedRecipients,
  notificationText,
  taskLink,
  type NotificationKind,
  type RecipientPrefs,
} from "@/lib/notifications/rules";
import { sendPush } from "@/lib/notifications/push";

export type TaskEvent =
  | { kind: "assigned"; taskId: string; actorId: string | null; userIds: string[] }
  | { kind: "completed" | "updated"; taskId: string; actorId: string | null; skipUserIds?: string[] }
  | { kind: "progress"; taskId: string; actorId: string | null; note: string; progress: number | null }
  | { kind: "reportApproved"; taskId: string; actorId: string | null; userId: string };

/**
 * Tell people about something that happened to a task. Runs after the
 * response is sent, and never throws: a failed notification must not fail
 * the change that caused it.
 */
export function notifyTask(event: TaskEvent) {
  const run = () =>
    deliver(event).catch((error) => console.error("[notify] failed", event.kind, error));
  try {
    after(run);
  } catch {
    // Outside a request (scripts, tests): just run it.
    void run();
  }
}

async function deliver(event: TaskEvent) {
  const db = getDb();
  const [task] = await db
    .select({ id: tasks.id, name: tasks.name, groupId: tasks.groupId, createdByUserId: tasks.createdByUserId })
    .from(tasks)
    .where(eq(tasks.id, event.taskId))
    .limit(1);
  if (!task) return;

  const [[group], actorRows, activeRows] = await Promise.all([
    db.select({ name: groups.name }).from(groups).where(eq(groups.id, task.groupId)).limit(1),
    event.actorId
      ? db.select().from(users).where(eq(users.id, event.actorId)).limit(1)
      : Promise.resolve([]),
    db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.groupId, task.groupId), eq(memberships.status, "active"))),
  ]);
  const activeMemberIds = new Set(activeRows.map((row) => row.userId));
  const actor = actorRows[0] ? displayName(actorRows[0]) : null;

  let recipientIds: string[];
  if (event.kind === "assigned" || event.kind === "reportApproved") {
    const ids = event.kind === "assigned" ? event.userIds : [event.userId];
    const prefs = await loadPrefs(ids);
    recipientIds =
      event.kind === "assigned"
        ? assignedRecipients(ids, event.actorId, prefs, activeMemberIds)
        : ids.filter((id) => id !== event.actorId && activeMemberIds.has(id) && prefs.get(id)?.notifyTaskActivity !== false);
  } else {
    const [responsibleRows, claimRows, reporterRows, followRows, unitRows] = await Promise.all([
      db.select({ userId: taskResponsible.userId }).from(taskResponsible).where(eq(taskResponsible.taskId, task.id)),
      db.select({ userId: userTasks.userId }).from(userTasks).where(eq(userTasks.taskId, task.id)),
      db.select({ userId: reports.reporterUserId }).from(reports).where(eq(reports.taskId, task.id)),
      db.select({ userId: taskFollowers.userId, following: taskFollowers.following }).from(taskFollowers).where(eq(taskFollowers.taskId, task.id)),
      db
        .select({ userId: unitMembers.userId })
        .from(taskUnits)
        .innerJoin(unitMembers, eq(unitMembers.unitId, taskUnits.unitId))
        .where(eq(taskUnits.taskId, task.id)),
    ]);
    const assignees = [...responsibleRows, ...claimRows].map((row) => row.userId);
    const reporterIds = reporterRows.map((row) => row.userId).filter((id): id is string => Boolean(id));
    const follows = new Map(followRows.map((row) => [row.userId, row.following]));
    const unitMemberIds = unitRows.map((row) => row.userId);
    const everyone = [...assignees, ...reporterIds, ...follows.keys(), ...unitMemberIds];
    if (task.createdByUserId) everyone.push(task.createdByUserId);
    const prefs = await loadPrefs(everyone);
    const skip = new Set("skipUserIds" in event ? event.skipUserIds ?? [] : []);
    recipientIds = activityRecipients({
      actorId: event.actorId,
      assignees,
      creatorId: task.createdByUserId,
      reporterIds,
      follows,
      unitMemberIds,
      activeMemberIds,
      prefs,
    }).filter((id) => !skip.has(id));
  }
  if (recipientIds.length === 0) return;

  // Several edits in a row shouldn't ping people each time.
  if (event.kind === "updated") {
    const since = new Date(Date.now() - 15 * 60 * 1000);
    const recent = await db
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(
        and(
          eq(notifications.taskId, task.id),
          eq(notifications.kind, "updated"),
          isNull(notifications.readAt),
          gte(notifications.createdAt, since),
          inArray(notifications.userId, recipientIds),
        ),
      );
    const already = new Set(recent.map((row) => row.userId));
    recipientIds = recipientIds.filter((id) => !already.has(id));
    if (recipientIds.length === 0) return;
  }

  const text = notificationText(event.kind as NotificationKind, {
    actor,
    taskName: task.name ?? "",
    groupName: group?.name ?? "",
    note: event.kind === "progress" ? event.note : null,
    progressLabel: event.kind === "progress" ? progressLabel(event.progress) : null,
  });
  const url = taskLink(task.id);
  await db.insert(notifications).values(
    recipientIds.map((userId) => ({
      userId,
      groupId: task.groupId,
      taskId: task.id,
      actorUserId: event.actorId,
      kind: event.kind,
      title: text.title,
      body: text.body,
      url,
    })),
  );

  const unread = await db
    .select({ userId: notifications.userId, value: count() })
    .from(notifications)
    .where(and(inArray(notifications.userId, recipientIds), isNull(notifications.readAt)))
    .groupBy(notifications.userId);
  const unreadBy = new Map(unread.map((row) => [row.userId, Number(row.value)]));
  await sendPush(
    recipientIds.map((userId) => ({
      userId,
      payload: { ...text, url, tag: `task-${task.id}`, badge: unreadBy.get(userId) ?? 1 },
    })),
  );
}

async function loadPrefs(ids: string[]): Promise<Map<string, RecipientPrefs>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await getDb()
    .select({
      id: users.id,
      notifyAssigned: users.notifyAssigned,
      notifyTaskActivity: users.notifyTaskActivity,
      notifyUnitActivity: users.notifyUnitActivity,
    })
    .from(users)
    .where(inArray(users.id, unique));
  return new Map(rows.map((row) => [row.id, row]));
}
