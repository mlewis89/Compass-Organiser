import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { GraphQLError } from "graphql";
import {
  groups,
  notifications,
  pushSubscriptions,
  reports,
  taskFollowers,
  taskResponsible,
  tasks,
  users,
  userTasks,
} from "@/db/schema";
import { getDb } from "@/lib/db";
import { requireUser, AuthenticationError } from "@/lib/auth/jwt";
import { isPlatformAdmin } from "@/lib/authz";
import { hasActiveMembership } from "@/lib/tenancy";
import { pushConfigured, vapidPublicKey } from "@/lib/notifications/push";
import type { GraphQLContext } from "@/lib/graphql/context";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function uuidOrThrow(id: string, label: string) {
  if (!UUID_RE.test(id)) throw new GraphQLError(`Invalid ${label}`);
  return id.toLowerCase();
}

/** Why someone hears about a task without choosing to follow it. */
async function automaticFollowReason(userId: string, task: { id: string; createdByUserId: string | null }) {
  const db = getDb();
  const [[named], [claimed], [reported]] = await Promise.all([
    db.select({ id: taskResponsible.userId }).from(taskResponsible)
      .where(and(eq(taskResponsible.taskId, task.id), eq(taskResponsible.userId, userId))).limit(1),
    db.select({ id: userTasks.userId }).from(userTasks)
      .where(and(eq(userTasks.taskId, task.id), eq(userTasks.userId, userId))).limit(1),
    db.select({ id: reports.id }).from(reports)
      .where(and(eq(reports.taskId, task.id), eq(reports.reporterUserId, userId))).limit(1),
  ]);
  if (named || claimed) return "onTask";
  if (reported) return "reported";
  if (task.createdByUserId === userId) return "created";
  return null;
}

async function loadTaskForFollower(user: NonNullable<GraphQLContext["user"]>, taskId: string) {
  const id = uuidOrThrow(taskId, "taskId");
  const [task] = await getDb()
    .select({ id: tasks.id, groupId: tasks.groupId, createdByUserId: tasks.createdByUserId })
    .from(tasks)
    .where(eq(tasks.id, id))
    .limit(1);
  if (!task) throw new GraphQLError("Task not found");
  if (!isPlatformAdmin(user.email) && !(await hasActiveMembership(user._id, task.groupId))) {
    throw AuthenticationError;
  }
  return task;
}

async function followState(userId: string, task: { id: string; createdByUserId: string | null }) {
  const [row] = await getDb()
    .select({ following: taskFollowers.following })
    .from(taskFollowers)
    .where(and(eq(taskFollowers.taskId, task.id), eq(taskFollowers.userId, userId)))
    .limit(1);
  const reason = await automaticFollowReason(userId, task);
  return {
    taskId: task.id,
    following: row ? row.following : reason !== null,
    reason,
  };
}

async function settingsFor(userId: string) {
  const [row] = await getDb()
    .select({
      notifyAssigned: users.notifyAssigned,
      notifyTaskActivity: users.notifyTaskActivity,
      notifyUnitActivity: users.notifyUnitActivity,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return {
    notifyAssigned: row?.notifyAssigned ?? true,
    notifyTaskActivity: row?.notifyTaskActivity ?? true,
    notifyUnitActivity: row?.notifyUnitActivity ?? false,
    pushAvailable: pushConfigured(),
    vapidPublicKey: pushConfigured() ? vapidPublicKey() : null,
  };
}

export const notificationQueries = {
  notifications: async (
    _parent: unknown,
    { limit }: { limit?: number | null },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const take = Math.min(Math.max(limit ?? 30, 1), 100);
    const db = getDb();
    const [rows, [unread]] = await Promise.all([
      db
        .select({ n: notifications, groupName: groups.name })
        .from(notifications)
        .leftJoin(groups, eq(groups.id, notifications.groupId))
        .where(eq(notifications.userId, user._id))
        .orderBy(desc(notifications.createdAt))
        .limit(take),
      db
        .select({ value: count() })
        .from(notifications)
        .where(and(eq(notifications.userId, user._id), isNull(notifications.readAt))),
    ]);
    return {
      unreadCount: Number(unread?.value ?? 0),
      items: rows.map(({ n, groupName }) => ({
        _id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        url: n.url,
        groupName,
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  },
  notificationSettings: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
    const user = requireUser(context.user);
    return settingsFor(user._id);
  },
  taskFollow: async (_parent: unknown, { taskId }: { taskId: string }, context: GraphQLContext) => {
    const user = requireUser(context.user);
    const task = await loadTaskForFollower(user, taskId);
    return followState(user._id, task);
  },
};

export const notificationMutations = {
  markNotificationsRead: async (
    _parent: unknown,
    { ids }: { ids?: string[] | null },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const db = getDb();
    const scope = ids && ids.length > 0
      ? and(
          eq(notifications.userId, user._id),
          inArray(notifications.id, ids.map((id) => uuidOrThrow(id, "id"))),
        )
      : eq(notifications.userId, user._id);
    await db
      .update(notifications)
      .set({ readAt: new Date(), updatedAt: new Date() })
      .where(and(scope, isNull(notifications.readAt)));
    const [unread] = await db
      .select({ value: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, user._id), isNull(notifications.readAt)));
    return Number(unread?.value ?? 0);
  },
  updateNotificationSettings: async (
    _parent: unknown,
    { settings }: { settings: { notifyAssigned?: boolean | null; notifyTaskActivity?: boolean | null; notifyUnitActivity?: boolean | null } },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const patch: Partial<typeof users.$inferInsert> = {};
    if (typeof settings.notifyAssigned === "boolean") patch.notifyAssigned = settings.notifyAssigned;
    if (typeof settings.notifyTaskActivity === "boolean") patch.notifyTaskActivity = settings.notifyTaskActivity;
    if (typeof settings.notifyUnitActivity === "boolean") patch.notifyUnitActivity = settings.notifyUnitActivity;
    if (Object.keys(patch).length > 0) {
      await getDb().update(users).set({ ...patch, updatedAt: new Date() }).where(eq(users.id, user._id));
    }
    return settingsFor(user._id);
  },
  savePushSubscription: async (
    _parent: unknown,
    { subscription }: { subscription: { endpoint: string; p256dh: string; auth: string; userAgent?: string | null } },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    let endpoint: URL;
    try {
      endpoint = new URL(subscription.endpoint);
    } catch {
      throw new GraphQLError("Invalid push endpoint");
    }
    if (endpoint.protocol !== "https:" || subscription.endpoint.length > 1000) {
      throw new GraphQLError("Invalid push endpoint");
    }
    const keyOk = (value: string) => /^[A-Za-z0-9_-]{10,200}=*$/.test(value);
    if (!keyOk(subscription.p256dh) || !keyOk(subscription.auth)) {
      throw new GraphQLError("Invalid push keys");
    }
    const values = {
      userId: user._id,
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
      userAgent: subscription.userAgent?.slice(0, 300) ?? null,
    };
    // One endpoint belongs to one browser; if someone else signs in there it moves to them.
    await getDb()
      .insert(pushSubscriptions)
      .values(values)
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { ...values, updatedAt: new Date() },
      });
    return true;
  },
  removePushSubscription: async (
    _parent: unknown,
    { endpoint }: { endpoint: string },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    await getDb()
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, user._id)));
    return true;
  },
  setTaskFollowing: async (
    _parent: unknown,
    { taskId, following }: { taskId: string; following: boolean },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const task = await loadTaskForFollower(user, taskId);
    await getDb()
      .insert(taskFollowers)
      .values({ taskId: task.id, userId: user._id, following })
      .onConflictDoUpdate({
        target: [taskFollowers.taskId, taskFollowers.userId],
        set: { following, updatedAt: new Date() },
      });
    return followState(user._id, task);
  },
};
