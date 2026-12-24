import { normaliseLogoUrl } from "@/lib/logoUrl";
import { PROGRESS_NOTE_MAX, normaliseProgress, normaliseProgressNote } from "@/lib/taskProgress";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { GraphQLError } from "graphql";
import { clerkClient } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { getDb } from "@/lib/db";
import { getAppUrl } from "@/lib/env";
import {
  AuthenticationError,
  GroupNotConfiguredError,
  requireUser,
  signToken,
} from "@/lib/auth/jwt";
import {
  findGroupById,
  findGroupBySlug,
  hasActiveMembership,
  listActiveGroups,
  listUserActiveGroups,
  requireMembership,
} from "@/lib/tenancy";
import {
  GROUP_ADMIN_ROLES,
  LEADER_ROLES,
  MODULE_SETTINGS_ROLES,
  canViewAllUnitBuckets,
  getGroupEnabledModules,
  getMemberRoles,
  hasAnyRole,
  isPlatformAdmin,
  requireModule,
  requireOwnerOrRole,
  requirePlatformAdmin,
  requireRole,
} from "@/lib/authz";
import {
  expandEnabledModules,
  isModuleEnabled,
  mergeModuleUpdates,
  type StoredEnabledModules,
} from "@/lib/groupModules";
import {
  TASK_STATUS,
  isTaskOpen,
  isTaskStatus,
  isWishlistStatus,
} from "@/lib/taskStatus";
import { pickSuggestedTasks } from "@/lib/suggestedTasks";
import { notifyTask } from "@/lib/notifications/notify";
import { notificationMutations, notificationQueries } from "@/lib/graphql/notificationResolvers";
import {
  appFeedback,
  boardPosts,
  eventAttendees,
  events,
  families,
  familyMembers,
  groups,
  membershipRoles,
  memberships,
  reports,
  roles,
  skills,
  taskResponsible,
  taskSkills,
  taskUnits,
  tasks,
  unitMembers,
  units,
  userGuardians,
  userSkills,
  userTasks,
  taskUpdates,
  users,
} from "@/db/schema";
import { dateString, mapUser, toDate, type UserRow } from "@/lib/graphql/mappers";
import type { GraphQLContext } from "@/lib/graphql/context";

type SkillInput = { _id?: string; name?: string; parentId?: string };
type SkillCatalogInput = {
  name?: string;
  parentId?: string | null;
  status?: string;
};
type CreateSkillInput = {
  name: string;
  parentId?: string | null;
  groupId?: string | null;
};
type UserInput = {
  _id?: string;
  firstName?: string;
  lastName?: string;
  preferredName?: string;
  scoutName?: string;
  scoutRego?: string;
  status?: string;
  gender?: string;
  dob?: string;
  section?: string;
  email?: string;
  phone?: string;
  taskAvailabity?: number;
};
type TaskInput = {
  name?: string;
  description?: string;
  status?: string;
  dueDate?: string;
  duration?: number;
  priority?: number;
  requiredSkills?: SkillInput[];
  responsible?: UserInput[] | null;
  units?: { _id?: string }[] | null;
  parentTaskId?: string | null;
};
type OutlineTaskInput = {
  name: string;
  children?: OutlineTaskInput[] | null;
  responsible?: UserInput[] | null;
  units?: { _id?: string }[] | null;
  requiredSkills?: SkillInput[] | null;
  priority?: number | null;
  duration?: number | null;
};
type EventInput = {
  title?: string;
  startDate?: string;
  endDate?: string;
  isPublic?: boolean;
  description?: string;
  location?: string;
  plan?: string;
  riskManagement?: string;
  status?: string;
  cost?: number;
};
type PostInput = {
  title?: string;
  content?: string;
  image?: string;
  isPublic?: boolean;
  expiryDate?: string;
  Priority?: number;
  priority?: number;
};

function defaultDueDate() {
  const date = new Date();
  date.setDate(date.getDate() + 365);
  return date;
}

async function loadUserById(id: string | null | undefined) {
  if (!id) {
    return null;
  }
  const db = getDb();
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row ? mapUser(row) : null;
}

async function loadUsersByIds(ids: string[]) {
  if (ids.length === 0) {
    return [];
  }
  const db = getDb();
  const rows = await db.select().from(users).where(inArray(users.id, ids));
  const byId = new Map(rows.map((row) => [row.id, mapUser(row)]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

async function loadResponsibleUserIds(taskId: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ userId: taskResponsible.userId })
    .from(taskResponsible)
    .where(eq(taskResponsible.taskId, taskId));
  return rows.map((row) => row.userId);
}

/** Replaces the named people on a task. Returns the people newly added. */
async function setTaskResponsible(
  taskId: string,
  people: UserInput[] | null | undefined,
): Promise<string[]> {
  if (people === undefined) {
    return [];
  }
  const db = getDb();
  const before = new Set(
    (
      await db
        .select({ userId: taskResponsible.userId })
        .from(taskResponsible)
        .where(eq(taskResponsible.taskId, taskId))
    ).map((row) => row.userId),
  );
  const userIds = [
    ...new Set(
      (people ?? [])
        .map((person) => person._id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  await db.delete(taskResponsible).where(eq(taskResponsible.taskId, taskId));
  if (userIds.length === 0) {
    return [];
  }
  await db
    .insert(taskResponsible)
    .values(userIds.map((userId) => ({ taskId, userId })));
  for (const userId of userIds) {
    await ensureUserTaskAssignment(userId, taskId);
  }
  return userIds.filter((userId) => !before.has(userId));
}

async function loadMembersForUnit(unitId: string) {
  const db = getDb();
  const rows = await db
    .select({ user: users })
    .from(unitMembers)
    .innerJoin(users, eq(unitMembers.userId, users.id))
    .where(eq(unitMembers.unitId, unitId));
  return rows.map(({ user }) => mapUser(user));
}

async function mapUnit(unit: typeof units.$inferSelect) {
  return {
    ...unit,
    _id: unit.id,
    members: await loadMembersForUnit(unit.id),
  };
}

async function loadUnitsForTask(taskId: string) {
  const db = getDb();
  const rows = await db
    .select({ unit: units })
    .from(taskUnits)
    .innerJoin(units, eq(taskUnits.unitId, units.id))
    .where(eq(taskUnits.taskId, taskId));
  return Promise.all(rows.map(({ unit }) => mapUnit(unit)));
}

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = out.get(k);
    if (list) {
      list.push(item);
    } else {
      out.set(k, [item]);
    }
  }
  return out;
}

/** One query for every task's skills (avoids an N+1 per task). */
async function loadSkillsForTasks(taskIds: string[]) {
  const out = new Map<string, ReturnType<typeof mapSkillRow>[]>();
  if (taskIds.length === 0) {
    return out;
  }
  const rows = await getDb()
    .select({ taskId: taskSkills.taskId, skill: skills })
    .from(taskSkills)
    .innerJoin(skills, eq(taskSkills.skillId, skills.id))
    .where(inArray(taskSkills.taskId, taskIds));
  for (const [taskId, list] of groupBy(rows, (row) => row.taskId)) {
    out.set(taskId, list.map(({ skill }) => mapSkillRow(skill)));
  }
  return out;
}

async function loadResponsibleForTasks(taskIds: string[]) {
  const out = new Map<string, ReturnType<typeof mapUser>[]>();
  if (taskIds.length === 0) {
    return out;
  }
  const rows = await getDb()
    .select({ taskId: taskResponsible.taskId, user: users })
    .from(taskResponsible)
    .innerJoin(users, eq(taskResponsible.userId, users.id))
    .where(inArray(taskResponsible.taskId, taskIds));
  for (const [taskId, list] of groupBy(rows, (row) => row.taskId)) {
    out.set(taskId, list.map(({ user }) => mapUser(user)));
  }
  return out;
}

async function loadUnitsForTasks(taskIds: string[]) {
  const out = new Map<
    string,
    Array<typeof units.$inferSelect & { _id: string; members: ReturnType<typeof mapUser>[] }>
  >();
  if (taskIds.length === 0) {
    return out;
  }
  const db = getDb();
  const rows = await db
    .select({ taskId: taskUnits.taskId, unit: units })
    .from(taskUnits)
    .innerJoin(units, eq(taskUnits.unitId, units.id))
    .where(inArray(taskUnits.taskId, taskIds));
  const unitIds = [...new Set(rows.map((row) => row.unit.id))];
  const memberRows =
    unitIds.length > 0
      ? await db
          .select({ unitId: unitMembers.unitId, user: users })
          .from(unitMembers)
          .innerJoin(users, eq(unitMembers.userId, users.id))
          .where(inArray(unitMembers.unitId, unitIds))
      : [];
  const membersByUnit = groupBy(memberRows, (row) => row.unitId);
  for (const [taskId, list] of groupBy(rows, (row) => row.taskId)) {
    out.set(
      taskId,
      list.map(({ unit }) => ({
        ...unit,
        _id: unit.id,
        members: (membersByUnit.get(unit.id) ?? []).map(({ user }) => mapUser(user)),
      })),
    );
  }
  return out;
}

async function loadUnitMemberIdsForTask(taskId: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ userId: unitMembers.userId })
    .from(taskUnits)
    .innerJoin(unitMembers, eq(taskUnits.unitId, unitMembers.unitId))
    .where(eq(taskUnits.taskId, taskId));
  return [...new Set(rows.map((row) => row.userId))];
}

async function loadTaskOwnerIds(task: {
  id: string;
  createdByUserId: string | null;
}): Promise<Array<string | null | undefined>> {
  const [responsibleIds, unitMemberIds] = await Promise.all([
    loadResponsibleUserIds(task.id),
    loadUnitMemberIdsForTask(task.id),
  ]);
  return [task.createdByUserId, ...responsibleIds, ...unitMemberIds];
}

async function requireGroupUnit(
  groupId: string,
  unitId: string,
): Promise<typeof units.$inferSelect> {
  const db = getDb();
  const [unit] = await db
    .select()
    .from(units)
    .where(and(eq(units.id, unitId), eq(units.groupId, groupId)))
    .limit(1);
  if (!unit) {
    throw new GraphQLError("Unit not found");
  }
  return unit;
}

type ApproveReportInput = {
  name?: string | null;
  description?: string | null;
  dueDate?: string | null;
  duration?: number | null;
  priority?: number | null;
  personIds?: string[] | null;
  unitIds?: string[] | null;
  skillIds?: string[] | null;
};

/** Skills a group can use: approved platform skills and the group's own. */
async function requireVisibleSkillIds(groupId: string, skillIds: string[]) {
  if (skillIds.length === 0) {
    return;
  }
  const rows = await getDb()
    .select({ id: skills.id })
    .from(skills)
    .where(
      and(
        inArray(skills.id, skillIds),
        eq(skills.status, "approved"),
        or(eq(skills.scope, "platform"), eq(skills.groupId, groupId)),
      ),
    );
  if (rows.length !== skillIds.length) {
    throw new GraphQLError("One or more skills aren't available to this group");
  }
}

async function userHasAllSkills(userId: string, skillIds: string[]) {
  if (skillIds.length === 0) {
    return true;
  }
  const rows = await getDb()
    .select({ skillId: userSkills.skillId })
    .from(userSkills)
    .where(and(eq(userSkills.userId, userId), inArray(userSkills.skillId, skillIds)));
  return new Set(rows.map((row) => row.skillId)).size === skillIds.length;
}

async function requireGroupUnitIds(groupId: string, unitIds: string[]) {
  if (unitIds.length === 0) {
    return;
  }
  const db = getDb();
  const rows = await db
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.groupId, groupId), inArray(units.id, unitIds)));
  if (rows.length !== unitIds.length) {
    throw new GraphQLError("One or more units do not belong to the active group");
  }
}

async function requireActiveGroupMemberIds(groupId: string, userIds: string[]) {
  if (userIds.length === 0) {
    return;
  }
  const db = getDb();
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.groupId, groupId),
        eq(memberships.status, "active"),
        inArray(memberships.userId, userIds),
      ),
    );
  if (rows.length !== userIds.length) {
    throw new GraphQLError("One or more members are not active in this group");
  }
}

async function setTaskUnits(
  taskId: string,
  groupId: string,
  unitInputs: { _id?: string }[] | null | undefined,
) {
  if (unitInputs === undefined) {
    return;
  }
  const db = getDb();
  const unitIds = [
    ...new Set(
      (unitInputs ?? [])
        .map((unit) => unit._id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  await requireGroupUnitIds(groupId, unitIds);
  await db.delete(taskUnits).where(eq(taskUnits.taskId, taskId));
  if (unitIds.length === 0) {
    return;
  }
  await db.insert(taskUnits).values(unitIds.map((unitId) => ({ taskId, unitId })));
}

type SkillGroupSummary = {
  _id: string;
  name: string;
  slug: string;
  status: string | null;
  enabledModules: ReturnType<typeof expandEnabledModules>;
};

function mapSkillRow(
  skill: typeof skills.$inferSelect,
  extras?: {
    isActiveForUser?: boolean;
    taskCount?: number;
    userCount?: number;
    group?: SkillGroupSummary | null;
  },
) {
  return {
    ...skill,
    _id: skill.id,
    parentId: skill.parentId,
    groupId: skill.groupId,
    createdByUserId: skill.createdByUserId,
    isActiveForUser: extras?.isActiveForUser,
    taskCount: extras?.taskCount,
    userCount: extras?.userCount,
    group: extras?.group,
  };
}

async function findVisibleSkillByName(groupId: string, name: string) {
  const db = getDb();
  const trimmed = name.trim();
  const [groupMatch] = await db
    .select()
    .from(skills)
    .where(
      and(
        eq(skills.scope, "group"),
        eq(skills.groupId, groupId),
        eq(skills.name, trimmed),
        ne(skills.status, "archived"),
      ),
    )
    .limit(1);
  if (groupMatch) {
    return groupMatch;
  }
  const [platformMatch] = await db
    .select()
    .from(skills)
    .where(
      and(
        eq(skills.scope, "platform"),
        eq(skills.status, "approved"),
        eq(skills.name, trimmed),
      ),
    )
    .limit(1);
  return platformMatch ?? null;
}

async function resolveRequiredSkillIds(
  skillInputs: SkillInput[],
  groupId: string,
  userId: string,
): Promise<string[]> {
  const db = getDb();
  const ids: string[] = [];
  for (const input of skillInputs) {
    if (input._id) {
      ids.push(input._id);
      continue;
    }
    const name = input.name?.trim();
    if (!name) {
      continue;
    }
    const existing = await findVisibleSkillByName(groupId, name);
    if (existing) {
      ids.push(existing.id);
      continue;
    }
    const [created] = await db
      .insert(skills)
      .values({
        name,
        parentId: input.parentId || null,
        scope: "group",
        groupId,
        status: "approved",
        createdByUserId: userId,
      })
      .returning();
    if (created) {
      ids.push(created.id);
    }
  }
  return [...new Set(ids)];
}

async function loadSkillUsageMap(skillIds: string[]) {
  const usage = new Map<string, { taskCount: number; userCount: number }>();
  for (const id of skillIds) {
    usage.set(id, { taskCount: 0, userCount: 0 });
  }
  if (skillIds.length === 0) {
    return usage;
  }
  const db = getDb();
  const taskRows = await db
    .select({ skillId: taskSkills.skillId, value: count() })
    .from(taskSkills)
    .where(inArray(taskSkills.skillId, skillIds))
    .groupBy(taskSkills.skillId);
  const userRows = await db
    .select({ skillId: userSkills.skillId, value: count() })
    .from(userSkills)
    .where(inArray(userSkills.skillId, skillIds))
    .groupBy(userSkills.skillId);
  for (const row of taskRows) {
    const current = usage.get(row.skillId) ?? { taskCount: 0, userCount: 0 };
    current.taskCount = Number(row.value ?? 0);
    usage.set(row.skillId, current);
  }
  for (const row of userRows) {
    const current = usage.get(row.skillId) ?? { taskCount: 0, userCount: 0 };
    current.userCount = Number(row.value ?? 0);
    usage.set(row.skillId, current);
  }
  return usage;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUuid(id: string, label: string) {
  if (!UUID_RE.test(id)) {
    throw new GraphQLError(`Invalid ${label}`);
  }
  return id.toLowerCase();
}

async function hydrateCatalogSkills(rows: (typeof skills.$inferSelect)[]) {
  const usage = await loadSkillUsageMap(rows.map((skill) => skill.id));
  const groupIds = [
    ...new Set(
      rows
        .map((skill) => skill.groupId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const groupById = new Map<string, SkillGroupSummary>();
  if (groupIds.length > 0) {
    const db = getDb();
    const groupRows = await db
      .select()
      .from(groups)
      .where(inArray(groups.id, groupIds));
    for (const group of groupRows) {
      groupById.set(group.id, mapGroup(group));
    }
  }
  return rows.map((skill) =>
    mapSkillRow(skill, {
      ...usage.get(skill.id),
      group: skill.groupId ? (groupById.get(skill.groupId) ?? null) : null,
    }),
  );
}

async function mergeSkillsImpl(targetId: string, sourceIds: string[]) {
  const target = requireUuid(targetId, "target skill");
  const sources = [
    ...new Set(
      sourceIds
        .filter((id) => id !== targetId)
        .map((id) => requireUuid(id, "source skill")),
    ),
  ];
  if (sources.length === 0) {
    throw new GraphQLError("Select at least one skill to merge");
  }
  const existingTarget = await getSkillOrThrow(target);
  const db = getDb();
  const sourceRows = await db
    .select()
    .from(skills)
    .where(inArray(skills.id, sources));
  if (sourceRows.length !== sources.length) {
    throw new GraphQLError("One or more skills to merge were not found");
  }
  if (existingTarget.scope !== "platform") {
    throw new GraphQLError(
      "Keep a platform skill when merging. Promote the group skill first, or choose a platform skill to keep.",
    );
  }

  const sourceSet = new Set(sources);
  let nextParent = existingTarget.parentId;
  const seen = new Set<string>();
  while (nextParent && sourceSet.has(nextParent)) {
    if (seen.has(nextParent)) {
      nextParent = null;
      break;
    }
    seen.add(nextParent);
    const ancestor = await getSkillOrThrow(nextParent);
    nextParent = ancestor.parentId;
  }

  if (nextParent !== existingTarget.parentId) {
    await db
      .update(skills)
      .set({ parentId: nextParent })
      .where(eq(skills.id, target));
  }

  const taskLinks = await db
    .select()
    .from(taskSkills)
    .where(inArray(taskSkills.skillId, sources));
  if (taskLinks.length > 0) {
    await db
      .insert(taskSkills)
      .values(taskLinks.map((row) => ({ taskId: row.taskId, skillId: target })))
      .onConflictDoNothing();
    await db.delete(taskSkills).where(inArray(taskSkills.skillId, sources));
  }

  const userLinks = await db
    .select()
    .from(userSkills)
    .where(inArray(userSkills.skillId, sources));
  if (userLinks.length > 0) {
    await db
      .insert(userSkills)
      .values(userLinks.map((row) => ({ userId: row.userId, skillId: target })))
      .onConflictDoNothing();
    await db.delete(userSkills).where(inArray(userSkills.skillId, sources));
  }

  await db
    .update(skills)
    .set({ parentId: target })
    .where(and(inArray(skills.parentId, sources), ne(skills.id, target)));

  await db.delete(skills).where(inArray(skills.id, sources));

  if (existingTarget.status !== "approved") {
    await db
      .update(skills)
      .set({ status: "approved", groupId: null })
      .where(eq(skills.id, target));
  }

  const [merged] = await db
    .select()
    .from(skills)
    .where(eq(skills.id, target))
    .limit(1);
  if (!merged) {
    throw new GraphQLError("Skill not found");
  }
  const [hydrated] = await hydrateCatalogSkills([merged]);
  return hydrated ?? mapSkillRow(merged);
}

async function getSkillOrThrow(skillId: string) {
  const db = getDb();
  const [skill] = await db.select().from(skills).where(eq(skills.id, skillId)).limit(1);
  if (!skill) {
    throw new GraphQLError("Skill not found");
  }
  return skill;
}

async function assertSkillAssignable(skillId: string, groupId: string) {
  const skill = await getSkillOrThrow(skillId);
  if (skill.status === "archived") {
    throw new GraphQLError("That skill is archived");
  }
  const inPlatformCatalog =
    skill.scope === "platform" && skill.status === "approved";
  const inGroupCatalog = skill.scope === "group" && skill.groupId === groupId;
  if (!inPlatformCatalog && !inGroupCatalog) {
    throw new GraphQLError("That skill is not available in this group");
  }
  return skill;
}

async function requireSkillCatalogAccess(
  user: NonNullable<GraphQLContext["user"]>,
  skill: typeof skills.$inferSelect,
  groupId: string | null,
) {
  if (skill.scope === "platform") {
    requirePlatformAdmin(user);
    return;
  }
  if (!skill.groupId || skill.groupId !== groupId) {
    throw new GraphQLError("Skill does not belong to the active group");
  }
  await requireModule(groupId, "skills");
  await requireRole(user, groupId, GROUP_ADMIN_ROLES);
}

type TaskRow = typeof tasks.$inferSelect;

type ParentSummary = { _id: string; name: string };

async function loadTasksByIds(ids: string[]): Promise<TaskRow[]> {
  if (ids.length === 0) {
    return [];
  }
  const db = getDb();
  return db.select().from(tasks).where(inArray(tasks.id, ids));
}

/** Ancestors and descendants of the seed rows, staying in the same groups. */
async function expandTaskForest(seed: TaskRow[]): Promise<TaskRow[]> {
  const byId = new Map(seed.map((task) => [task.id, task]));
  const db = getDb();

  let missingParentIds = [
    ...new Set(
      [...byId.values()]
        .map((task) => task.parentTaskId)
        .filter((id): id is string => id != null && !byId.has(id)),
    ),
  ];
  while (missingParentIds.length > 0) {
    const parents = await db
      .select()
      .from(tasks)
      .where(inArray(tasks.id, missingParentIds));
    const next: string[] = [];
    for (const parent of parents) {
      byId.set(parent.id, parent);
      if (parent.parentTaskId && !byId.has(parent.parentTaskId)) {
        next.push(parent.parentTaskId);
      }
    }
    missingParentIds = next;
  }

  let frontier = [...byId.keys()];
  while (frontier.length > 0) {
    const children = await db
      .select()
      .from(tasks)
      .where(inArray(tasks.parentTaskId, frontier));
    const next: string[] = [];
    for (const child of children) {
      if (!byId.has(child.id)) {
        byId.set(child.id, child);
        next.push(child.id);
      }
    }
    frontier = next;
  }

  return [...byId.values()];
}

async function loadDescendantCounts(
  taskIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map(taskIds.map((id) => [id, 0]));
  if (taskIds.length === 0) {
    return counts;
  }
  const belonging = new Map<string, Set<string>>();
  for (const id of taskIds) {
    belonging.set(id, new Set([id]));
  }
  const db = getDb();
  let frontier = [...taskIds];
  while (frontier.length > 0) {
    const children = await db
      .select({ id: tasks.id, parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(inArray(tasks.parentTaskId, frontier));
    const next: string[] = [];
    for (const child of children) {
      const parentSeeds = belonging.get(child.parentTaskId ?? "") ?? new Set();
      const seeds = belonging.get(child.id) ?? new Set();
      for (const seed of parentSeeds) {
        if (seed !== child.id && !seeds.has(seed)) {
          seeds.add(seed);
          counts.set(seed, (counts.get(seed) ?? 0) + 1);
        }
      }
      belonging.set(child.id, seeds);
      next.push(child.id);
    }
    frontier = next;
  }
  return counts;
}

function includeAncestorStubs(
  visible: TaskRow[],
  forest: TaskRow[],
): { rows: TaskRow[]; stubIds: Set<string> } {
  const forestById = new Map(forest.map((task) => [task.id, task]));
  const included = new Map(visible.map((task) => [task.id, task]));
  const stubIds = new Set<string>();
  for (const task of visible) {
    let parentId = task.parentTaskId;
    while (parentId) {
      if (included.has(parentId)) {
        break;
      }
      const parent = forestById.get(parentId);
      if (!parent) {
        break;
      }
      included.set(parent.id, parent);
      stubIds.add(parent.id);
      parentId = parent.parentTaskId;
    }
  }
  return { rows: [...included.values()], stubIds };
}

async function visibleTaskForest(
  seed: TaskRow[],
  userId: string,
  groupId: string,
  viewAll: boolean,
): Promise<{ rows: TaskRow[]; stubIds: Set<string> }> {
  const forest = await expandTaskForest(seed);
  const visible = await filterVisibleTasks(forest, userId, groupId, viewAll);
  return includeAncestorStubs(visible, forest);
}

async function mapTasks(
  rows: TaskRow[],
  stubIds: Set<string> = new Set(),
) {
  if (rows.length === 0) {
    return [];
  }
  const parentIds = [
    ...new Set(
      rows
        .map((task) => task.parentTaskId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const knownIds = new Set(rows.map((task) => task.id));
  const missingParentIds = parentIds.filter((id) => !knownIds.has(id));
  const extraParents = await loadTasksByIds(missingParentIds);
  const parentById = new Map<string, ParentSummary>();
  for (const task of rows) {
    parentById.set(task.id, { _id: task.id, name: task.name });
  }
  for (const parent of extraParents) {
    parentById.set(parent.id, { _id: parent.id, name: parent.name });
  }
  const realIds = rows.filter((task) => !stubIds.has(task.id)).map((task) => task.id);
  const creatorIds = [
    ...new Set(
      rows
        .filter((task) => !stubIds.has(task.id))
        .map((task) => task.createdByUserId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [descendantCounts, skillsByTask, responsibleByTask, unitsByTask, creators] =
    await Promise.all([
      loadDescendantCounts(rows.map((task) => task.id)),
      loadSkillsForTasks(realIds),
      loadResponsibleForTasks(realIds),
      loadUnitsForTasks(realIds),
      loadUsersByIds(creatorIds),
    ]);
  const creatorById = new Map(
    creators.map((creator) => [creator!._id as string, creator]),
  );
  const groupIds = [...new Set(rows.map((task) => task.groupId))];
  const groupRows =
    groupIds.length > 0
      ? await getDb()
          .select({ id: groups.id, name: groups.name, slug: groups.slug })
          .from(groups)
          .where(inArray(groups.id, groupIds))
      : [];
  const groupById = new Map(
    groupRows.map((group) => [
      group.id,
      { _id: group.id, name: group.name, slug: group.slug },
    ]),
  );
  return rows.map((task) => {
    const isStub = stubIds.has(task.id);
    return {
      ...task,
      _id: task.id,
      Name: task.name,
      Priority: task.priority,
      dueDate: dateString(task.dueDate),
      completedAt: dateString(task.completedAt),
      parentTaskId: task.parentTaskId,
      parent: task.parentTaskId
        ? (parentById.get(task.parentTaskId) ?? null)
        : null,
      descendantCount: descendantCounts.get(task.id) ?? 0,
      isStub,
      group: groupById.get(task.groupId) ?? null,
      requiredSkills: isStub ? [] : (skillsByTask.get(task.id) ?? []),
      responsible: isStub ? [] : (responsibleByTask.get(task.id) ?? []),
      units: isStub ? [] : (unitsByTask.get(task.id) ?? []),
      createdBy:
        isStub || !task.createdByUserId
          ? null
          : (creatorById.get(task.createdByUserId) ?? null),
    };
  });
}

async function mapTask(
  task: TaskRow,
  stubIds: Set<string> = new Set(),
) {
  const [mapped] = await mapTasks([task], stubIds);
  return mapped;
}

async function resolveParentTaskId(
  groupId: string,
  parentTaskId: string | null | undefined,
  taskId?: string,
): Promise<string | null | undefined> {
  if (parentTaskId === undefined) {
    return undefined;
  }
  if (parentTaskId === null || parentTaskId === "") {
    return null;
  }
  if (taskId && parentTaskId === taskId) {
    throw new GraphQLError("A task cannot be its own parent");
  }
  const db = getDb();
  const [parent] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, parentTaskId), eq(tasks.groupId, groupId)))
    .limit(1);
  if (!parent) {
    throw new GraphQLError("Parent task not found");
  }
  if (taskId) {
    let cursor: string | null = parentTaskId;
    const seen = new Set<string>();
    while (cursor) {
      if (cursor === taskId) {
        throw new GraphQLError("A task cannot be nested under its own descendant");
      }
      if (seen.has(cursor)) {
        break;
      }
      seen.add(cursor);
      const [row] = await db
        .select({ parentTaskId: tasks.parentTaskId })
        .from(tasks)
        .where(eq(tasks.id, cursor))
        .limit(1);
      cursor = row?.parentTaskId ?? null;
    }
  }
  return parentTaskId;
}

/** Tasks claimed via user_tasks or personally responsible. */
async function loadTasksForUser(
  userId: string,
  groupId?: string | null,
): Promise<TaskRow[]> {
  const db = getDb();
  const claimedWhere = groupId
    ? and(eq(userTasks.userId, userId), eq(tasks.groupId, groupId))
    : eq(userTasks.userId, userId);
  const responsibleWhere = groupId
    ? and(eq(taskResponsible.userId, userId), eq(tasks.groupId, groupId))
    : eq(taskResponsible.userId, userId);

  const [claimed, responsible] = await Promise.all([
    db
      .select({ task: tasks })
      .from(userTasks)
      .innerJoin(tasks, eq(userTasks.taskId, tasks.id))
      .where(claimedWhere),
    db
      .select({ task: tasks })
      .from(taskResponsible)
      .innerJoin(tasks, eq(taskResponsible.taskId, tasks.id))
      .where(responsibleWhere),
  ]);

  const byId = new Map<string, TaskRow>();
  for (const { task } of claimed) {
    byId.set(task.id, task);
  }
  for (const { task } of responsible) {
    byId.set(task.id, task);
  }
  return [...byId.values()];
}

async function loadUserUnitIds(userId: string, groupId: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ unitId: unitMembers.unitId })
    .from(unitMembers)
    .innerJoin(units, eq(unitMembers.unitId, units.id))
    .where(and(eq(unitMembers.userId, userId), eq(units.groupId, groupId)));
  return rows.map((row) => row.unitId);
}

async function loadClaimedTaskIds(userId: string): Promise<Set<string>> {
  const db = getDb();
  const rows = await db
    .select({ taskId: userTasks.taskId })
    .from(userTasks)
    .where(eq(userTasks.userId, userId));
  return new Set(rows.map((row) => row.taskId));
}

async function loadTaskIdsWithResponsible(taskIds: string[]): Promise<Set<string>> {
  if (taskIds.length === 0) {
    return new Set();
  }
  const db = getDb();
  const rows = await db
    .select({ taskId: taskResponsible.taskId })
    .from(taskResponsible)
    .where(inArray(taskResponsible.taskId, taskIds));
  return new Set(rows.map((row) => row.taskId));
}

async function loadUnitIdsByTaskIds(
  taskIds: string[],
): Promise<Map<string, string[]>> {
  const byTask = new Map<string, string[]>();
  if (taskIds.length === 0) {
    return byTask;
  }
  const db = getDb();
  const rows = await db
    .select({ taskId: taskUnits.taskId, unitId: taskUnits.unitId })
    .from(taskUnits)
    .where(inArray(taskUnits.taskId, taskIds));
  for (const row of rows) {
    const current = byTask.get(row.taskId) ?? [];
    current.push(row.unitId);
    byTask.set(row.taskId, current);
  }
  return byTask;
}

async function filterVisibleTasks(
  rows: TaskRow[],
  userId: string,
  groupId: string,
  viewAll: boolean,
): Promise<TaskRow[]> {
  if (viewAll) {
    return rows;
  }
  const [userUnitIds, claimedIds, unitIdsByTask, responsibleIds] = await Promise.all([
    loadUserUnitIds(userId, groupId).then((ids) => new Set(ids)),
    loadClaimedTaskIds(userId),
    loadUnitIdsByTaskIds(rows.map((row) => row.id)),
    getDb()
      .select({ taskId: taskResponsible.taskId })
      .from(taskResponsible)
      .where(eq(taskResponsible.userId, userId))
      .then((list) => new Set(list.map((row) => row.taskId))),
  ]);
  return rows.filter((task) => {
    const taskUnitIds = unitIdsByTask.get(task.id) ?? [];
    return (
      taskUnitIds.length === 0 ||
      task.createdByUserId === userId ||
      claimedIds.has(task.id) ||
      responsibleIds.has(task.id) ||
      taskUnitIds.some((unitId) => userUnitIds.has(unitId))
    );
  });
}

async function loadVisibleUnits(
  userId: string,
  groupId: string,
  viewAll: boolean,
): Promise<(typeof units.$inferSelect)[]> {
  const db = getDb();
  if (viewAll) {
    return db
      .select()
      .from(units)
      .where(eq(units.groupId, groupId))
      .orderBy(asc(units.name));
  }
  const rows = await db
    .select({ unit: units })
    .from(unitMembers)
    .innerJoin(units, eq(unitMembers.unitId, units.id))
    .where(and(eq(unitMembers.userId, userId), eq(units.groupId, groupId)))
    .orderBy(asc(units.name));
  return rows.map(({ unit }) => unit);
}

async function loadTasksForUnit(unitId: string, groupId: string): Promise<TaskRow[]> {
  const db = getDb();
  const rows = await db
    .select({ task: tasks })
    .from(taskUnits)
    .innerJoin(tasks, eq(taskUnits.taskId, tasks.id))
    .where(and(eq(taskUnits.unitId, unitId), eq(tasks.groupId, groupId)))
    .orderBy(desc(tasks.priority));
  return rows.map(({ task }) => task);
}

async function mapUnitBucket(
  unit: typeof units.$inferSelect,
  groupId: string,
  userId: string,
  viewAll: boolean,
) {
  const unitTasks = await loadTasksForUnit(unit.id, groupId);
  const openTasks = unitTasks.filter(isTaskOpen);
  const withResponsible = await loadTaskIdsWithResponsible(
    openTasks.map((task) => task.id),
  );
  const { rows, stubIds } = await visibleTaskForest(
    unitTasks,
    userId,
    groupId,
    viewAll,
  );
  return {
    unit: await mapUnit(unit),
    tasks: await mapTasks(rows, stubIds),
    allocated: openTasks.filter((task) => withResponsible.has(task.id)).length,
    total: openTasks.length,
  };
}

/**
 * Load a task the user may act on in ANY group they belong to (not only the
 * active-group cookie), so "My tasks" can span every organisation.
 */

// ---- Task progress log ----------------------------------------------------

/** People on a task (picked it up or named on it) may log progress; leaders too. */
async function canLogTaskProgress(
  user: NonNullable<GraphQLContext["user"]>,
  task: TaskRow,
): Promise<boolean> {
  const db = getDb();
  const [claimed, named] = await Promise.all([
    db
      .select({ userId: userTasks.userId })
      .from(userTasks)
      .where(and(eq(userTasks.taskId, task.id), eq(userTasks.userId, user._id)))
      .limit(1),
    db
      .select({ userId: taskResponsible.userId })
      .from(taskResponsible)
      .where(and(eq(taskResponsible.taskId, task.id), eq(taskResponsible.userId, user._id)))
      .limit(1),
  ]);
  if (claimed.length > 0 || named.length > 0) {
    return true;
  }
  return isTaskLeader(user, task.groupId);
}

async function isTaskLeader(user: NonNullable<GraphQLContext["user"]>, groupId: string) {
  try {
    await requireRole(user, groupId, LEADER_ROLES);
    return true;
  } catch {
    return false;
  }
}

/** Copy the newest logged figure onto the task (null when none is left). */
async function syncTaskProgress(taskId: string) {
  const db = getDb();
  const [latest] = await db
    .select({ progress: taskUpdates.progress })
    .from(taskUpdates)
    .where(and(eq(taskUpdates.taskId, taskId), isNotNull(taskUpdates.progress)))
    .orderBy(desc(taskUpdates.createdAt))
    .limit(1);
  await db
    .update(tasks)
    .set({ progress: latest?.progress ?? null })
    .where(eq(tasks.id, taskId));
}

function mapTaskUpdate(
  row: typeof taskUpdates.$inferSelect,
  author: typeof users.$inferSelect | null,
  canDelete: boolean,
) {
  return {
    _id: row.id,
    note: row.note,
    progress: row.progress,
    createdAt: row.createdAt.toISOString(),
    author: author ? mapUser(author) : null,
    canDelete,
  };
}

async function loadTaskForMember(
  user: NonNullable<GraphQLContext["user"]>,
  taskId: string,
): Promise<TaskRow | null> {
  requireUuid(taskId, "taskId");
  const db = getDb();
  const [row] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!row) {
    return null;
  }
  if (!isPlatformAdmin(user.email) && !(await hasActiveMembership(user._id, row.groupId))) {
    throw AuthenticationError;
  }
  await requireModule(row.groupId, "tasks");
  return row;
}

function completionFields(status: string | null | undefined, userId: string) {
  if (status === undefined || status === null) {
    return {};
  }
  return status === TASK_STATUS.complete
    ? { completedAt: new Date(), completedByUserId: userId }
    : { completedAt: null, completedByUserId: null };
}

/** Open, unclaimed tasks in one group that suit this person (skills + unit fence). */
async function suggestTaskRowsForGroup(
  user: NonNullable<GraphQLContext["user"]>,
  targetId: string,
  groupId: string,
  skillIds: string[],
  limit: number,
): Promise<TaskRow[]> {
  const db = getDb();
  const [matching, unskilled, userUnitIdList, viewAll] = await Promise.all([
    skillIds.length === 0
      ? Promise.resolve([] as Array<{ task: TaskRow }>)
      : db
          .select({ task: tasks })
          .from(taskSkills)
          .innerJoin(tasks, eq(taskSkills.taskId, tasks.id))
          .where(
            and(eq(tasks.groupId, groupId), inArray(taskSkills.skillId, skillIds)),
          ),
    db
      .select({ task: tasks })
      .from(tasks)
      .leftJoin(taskSkills, eq(tasks.id, taskSkills.taskId))
      .where(and(eq(tasks.groupId, groupId), isNull(taskSkills.taskId))),
    loadUserUnitIds(targetId, groupId),
    canViewAllUnitBuckets(user, groupId),
  ]);

  const unique = new Map<string, TaskRow>();
  const skillMatchedIds = new Set<string>();
  for (const { task } of matching) {
    unique.set(task.id, task);
    skillMatchedIds.add(task.id);
  }
  for (const { task } of unskilled) {
    unique.set(task.id, task);
  }

  const candidateIds = [...unique.keys()];
  if (candidateIds.length === 0) {
    return [];
  }

  const [claimedRows, responsibleRows, unitIdsByTask] = await Promise.all([
    db
      .select({ taskId: userTasks.taskId })
      .from(userTasks)
      .where(inArray(userTasks.taskId, candidateIds)),
    db
      .select({ taskId: taskResponsible.taskId })
      .from(taskResponsible)
      .where(inArray(taskResponsible.taskId, candidateIds)),
    loadUnitIdsByTaskIds(candidateIds),
  ]);
  const takenIds = new Set([
    ...claimedRows.map((row) => row.taskId),
    ...responsibleRows.map((row) => row.taskId),
  ]);
  return pickSuggestedTasks({
    candidates: [...unique.values()],
    skillMatchedIds,
    takenIds,
    unitIdsByTask,
    userUnitIds: new Set(userUnitIdList),
    viewAll,
    limit,
  });
}

async function ensureUserTaskAssignment(userId: string, taskId: string) {
  const db = getDb();
  await db
    .insert(userTasks)
    .values({ userId, taskId })
    .onConflictDoNothing();
}

async function mapEvent(event: typeof events.$inferSelect) {
  const db = getDb();
  const attendees = await db
    .select({ userId: eventAttendees.userId })
    .from(eventAttendees)
    .where(eq(eventAttendees.eventId, event.id));

  return {
    ...event,
    _id: event.id,
    startDate: dateString(event.startDate),
    endDate: dateString(event.endDate),
    organisor: await loadUserById(event.organiserUserId),
    attending: await loadUsersByIds(attendees.map((row) => row.userId)),
  };
}

async function mapPost(post: typeof boardPosts.$inferSelect) {
  return {
    ...post,
    _id: post.id,
    Priority: post.priority,
    expiryDate: dateString(post.expiryDate),
    createdBy: await loadUserById(post.createdByUserId),
  };
}

async function hydrateUser(user: UserRow, groupId: string | null) {
  const db = getDb();
  const mapped = mapUser(user);

  const skillRows = await db
    .select({ skill: skills })
    .from(userSkills)
    .innerJoin(skills, eq(userSkills.skillId, skills.id))
    .where(eq(userSkills.userId, user.id));

  const assigned = await loadTasksForUser(user.id);

  const guardianRows = await db
    .select({ guardian: users })
    .from(userGuardians)
    .innerJoin(users, eq(userGuardians.guardianUserId, users.id))
    .where(eq(userGuardians.userId, user.id));

  const familyJoin = await db
    .select({ family: families })
    .from(familyMembers)
    .innerJoin(families, eq(familyMembers.familyId, families.id))
    .where(eq(familyMembers.userId, user.id))
    .limit(1);

  let family = null;
  if (familyJoin[0]) {
    const members = await db
      .select({ user: users })
      .from(familyMembers)
      .innerJoin(users, eq(familyMembers.userId, users.id))
      .where(eq(familyMembers.familyId, familyJoin[0].family.id));
    family = {
      _id: familyJoin[0].family.id,
      users: members.map(({ user: member }) => mapUser(member)),
    };
  }

  let roleList: Array<Record<string, unknown>> = [];
  if (groupId) {
    const [membership] = await db
      .select()
      .from(memberships)
      .where(
        and(eq(memberships.userId, user.id), eq(memberships.groupId, groupId)),
      )
      .limit(1);

    if (membership) {
      const roleRows = await db
        .select({ role: roles })
        .from(membershipRoles)
        .innerJoin(roles, eq(membershipRoles.roleId, roles.id))
        .where(eq(membershipRoles.membershipId, membership.id));

      roleList = await Promise.all(
        roleRows.map(async ({ role }) => {
          const reportsTo = role.reportsToRoleId
            ? (
                await db
                  .select()
                  .from(roles)
                  .where(eq(roles.id, role.reportsToRoleId))
                  .limit(1)
              )[0]
            : null;
          const mappedRole = {
            ...role,
            _id: role.id,
            prequistes: role.prerequisites,
            RequiredTraining: role.requiredTraining,
            reportsTo: reportsTo
              ? {
                  ...reportsTo,
                  _id: reportsTo.id,
                  prequistes: reportsTo.prerequisites,
                  RequiredTraining: reportsTo.requiredTraining,
                }
              : null,
          };
          return { ...mappedRole, ReportsTo: mappedRole.reportsTo };
        }),
      );
    }
  }

  return {
    ...mapped,
    skills: skillRows.map(({ skill }) => mapSkillRow(skill)),
    myTasks: await mapTasks(await expandTaskForest(assigned)),
    parentGardian: guardianRows.map(({ guardian }) => mapUser(guardian)),
    ParentGardian: guardianRows.map(({ guardian }) => mapUser(guardian)),
    family,
    Family: family,
    role: roleList,
  };
}

async function mapRole(role: typeof roles.$inferSelect) {
  const db = getDb();
  const reportsTo = role.reportsToRoleId
    ? (
        await db.select().from(roles).where(eq(roles.id, role.reportsToRoleId)).limit(1)
      )[0]
    : null;
  const mappedReportsTo = reportsTo
    ? {
        ...reportsTo,
        _id: reportsTo.id,
        prequistes: reportsTo.prerequisites,
        RequiredTraining: reportsTo.requiredTraining,
      }
    : null;
  return {
    ...role,
    _id: role.id,
    prequistes: role.prerequisites,
    RequiredTraining: role.requiredTraining,
    reportsTo: mappedReportsTo,
    ReportsTo: mappedReportsTo,
  };
}

function requireGroup(groupId: string | null) {
  if (!groupId) {
    throw GroupNotConfiguredError;
  }
  return groupId;
}

function mapGroup(group: {
  id: string;
  name: string;
  slug: string;
  status: string | null;
  enabledModules?: unknown;
  publicReportsEnabled?: boolean | null;
  requireMemberReportApproval?: boolean | null;
  logoUrl?: string | null;
}) {
  return {
    _id: group.id,
    name: group.name,
    slug: group.slug,
    status: group.status,
    enabledModules: expandEnabledModules(group.enabledModules),
    publicReportsEnabled: group.publicReportsEnabled ?? true,
    requireMemberReportApproval: group.requireMemberReportApproval ?? false,
    logoUrl: group.logoUrl ?? null,
  };
}

async function scopedGroupId(
  context: GraphQLContext,
  groupSlug?: string | null,
) {
  if (groupSlug) {
    const group = await findGroupBySlug(groupSlug);
    if (!group) {
      return null;
    }
    return group.id;
  }
  return context.groupId;
}

async function deleteEventImpl(
  { eventId }: { eventId: string },
  context: GraphQLContext,
) {
  const user = requireUser(context.user);
  const groupId = requireGroup(context.groupId);
  await requireModule(groupId, "events");
  const db = getDb();
  const [existingEvent] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
    .limit(1);
  if (!existingEvent) {
    return null;
  }
  await requireOwnerOrRole(user, groupId, [existingEvent.organiserUserId], LEADER_ROLES);
  const [removed] = await db
    .delete(events)
    .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
    .returning();
  return removed ? mapEvent(removed) : null;
}

async function canSeePrivateContent(
  context: GraphQLContext,
  groupId: string,
) {
  if (!context.user) {
    return false;
  }
  return hasActiveMembership(context.user._id, groupId);
}

// ---------------------------------------------------------------------------
// Cross-organisation "my work", contribution stats and QR fault/idea reports
// ---------------------------------------------------------------------------

const REPORT_KINDS = ["fault", "idea"] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Groups this person is an active member of where the tasks module is on. */
async function taskGroupIdsForUser(userId: string): Promise<string[]> {
  const rows = await listUserActiveGroups(userId);
  return rows
    .filter((group) => isModuleEnabled(group.enabledModules, "tasks"))
    .map((group) => group.id);
}

/** Tasks claimed by / naming this person, limited to the given groups. */
async function loadAssignedRowsAcrossGroups(
  userId: string,
  groupIds: string[],
): Promise<TaskRow[]> {
  if (groupIds.length === 0) {
    return [];
  }
  const rows = await loadTasksForUser(userId);
  const allowed = new Set(groupIds);
  return rows.filter((task) => allowed.has(task.groupId));
}

function cleanText(value: string | null | undefined, max: number): string | null {
  if (value == null) {
    return null;
  }
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.slice(0, max);
}

function cleanMultiline(value: string | null | undefined, max: number): string | null {
  if (value == null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function reportTaskName(kind: string, title: string) {
  return `${kind === "idea" ? "Idea" : "Fault"}: ${title}`;
}

function reportTaskDescription(report: {
  description: string | null;
  location: string | null;
  reporterName?: string | null;
}) {
  const parts: string[] = [];
  if (report.description) {
    parts.push(report.description);
  }
  if (report.location) {
    parts.push(`Location: ${report.location}`);
  }
  if (report.reporterName) {
    parts.push(`Reported by: ${report.reporterName}`);
  }
  return parts.join("\n\n") || null;
}

async function createTaskFromReport(
  report: {
    groupId: string;
    kind: string;
    title: string;
    description: string | null;
    location: string | null;
    reporterName?: string | null;
  },
  createdByUserId: string | null,
  assigneeId: string | null,
  overrides: {
    name?: string | null;
    description?: string | null;
    dueDate?: Date | null;
    duration?: number | null;
    priority?: number | null;
  } = {},
): Promise<TaskRow> {
  const db = getDb();
  const status =
    report.kind === "idea" && !assigneeId ? TASK_STATUS.wishlist : TASK_STATUS.toDo;
  const [created] = await db
    .insert(tasks)
    .values({
      groupId: report.groupId,
      name: overrides.name?.trim() || reportTaskName(report.kind, report.title),
      description: reportTaskDescription(
        overrides.description === undefined || overrides.description === null
          ? report
          : { ...report, description: overrides.description.trim() || null },
      ),
      status,
      dueDate: overrides.dueDate ?? defaultDueDate(),
      duration: overrides.duration ?? 1,
      priority: overrides.priority ?? (report.kind === "fault" ? 6 : 4),
      createdByUserId,
      origin: "report",
    })
    .returning();
  if (assigneeId) {
    await ensureUserTaskAssignment(assigneeId, created.id);
  }
  return created;
}

async function mapReport(row: typeof reports.$inferSelect) {
  const [reporter, taskRow] = await Promise.all([
    loadUserById(row.reporterUserId),
    row.taskId ? loadTasksByIds([row.taskId]).then((list) => list[0]) : null,
  ]);
  return {
    ...row,
    _id: row.id,
    createdAt: dateString(row.createdAt),
    reporter,
    task: taskRow ? await mapTask(taskRow) : null,
  };
}

async function loadPendingReport(reportId: string, groupId: string) {
  requireUuid(reportId, "reportId");
  const [row] = await getDb()
    .select()
    .from(reports)
    .where(and(eq(reports.id, reportId), eq(reports.groupId, groupId)))
    .limit(1);
  if (!row) {
    throw new GraphQLError("Report not found");
  }
  if (row.status !== "pending") {
    throw new GraphQLError("This report has already been reviewed");
  }
  return row;
}

const extraQueries = {
  myTasks: async (
    _parent: unknown,
    { includeCompleted }: { includeCompleted?: boolean | null },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const groupIds = await taskGroupIdsForUser(user._id);
    const assigned = await loadAssignedRowsAcrossGroups(user._id, groupIds);
    const forest = await expandTaskForest(assigned);
    if (includeCompleted) {
      return mapTasks(forest);
    }
    const open = forest.filter((task) => task.status !== TASK_STATUS.complete);
    const { rows, stubIds } = includeAncestorStubs(open, forest);
    return mapTasks(rows, stubIds);
  },
  myTaskStats: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
    const user = requireUser(context.user);
    const db = getDb();
    const groupIds = await taskGroupIdsForUser(user._id);
    const [assigned, [profile], completedRows] = await Promise.all([
      loadAssignedRowsAcrossGroups(user._id, groupIds),
      db
        .select({ taskAvailability: users.taskAvailability })
        .from(users)
        .where(eq(users.id, user._id))
        .limit(1),
      db
        .select({ completedAt: tasks.completedAt })
        .from(tasks)
        .where(eq(tasks.completedByUserId, user._id)),
    ]);
    const openCount = assigned.filter(isTaskOpen).length;
    const availability = profile?.taskAvailability ?? 0;
    const now = Date.now();
    const within = (days: number) =>
      completedRows.filter(
        (row) => row.completedAt && now - row.completedAt.getTime() <= days * DAY_MS,
      ).length;
    return {
      openCount,
      availability,
      overCapacity: openCount > availability,
      completedLast7Days: within(7),
      completedLast30Days: within(30),
      completedTotal: completedRows.length,
    };
  },
  openTasksAllGroups: async (
    _parent: unknown,
    { limit, groupSlug }: { limit?: number | null; groupSlug?: string | null },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const cap = Math.min(Math.max(limit ?? 10, 1), 50);
    const db = getDb();
    const [memberGroupIds, owned, onlyGroup] = await Promise.all([
      taskGroupIdsForUser(user._id),
      db
        .select({ skillId: userSkills.skillId })
        .from(userSkills)
        .where(eq(userSkills.userId, user._id)),
      groupSlug ? findGroupBySlug(groupSlug) : Promise.resolve(null),
    ]);
    // Optional filter to one organisation; only groups the user can work in.
    const groupIds = groupSlug
      ? memberGroupIds.filter((id) => id === onlyGroup?.id)
      : memberGroupIds;
    const skillIds = owned.map((row) => row.skillId);
    const perGroup = await Promise.all(
      groupIds.map((groupId) =>
        suggestTaskRowsForGroup(user, user._id, groupId, skillIds, cap),
      ),
    );
    // Round-robin across groups so one busy organisation does not crowd out the rest.
    const merged: TaskRow[] = [];
    for (let i = 0; merged.length < cap; i += 1) {
      let added = false;
      for (const list of perGroup) {
        if (list[i] && merged.length < cap) {
          merged.push(list[i]);
          added = true;
        }
      }
      if (!added) {
        break;
      }
    }
    return mapTasks(merged);
  },
  contributions: async (
    _parent: unknown,
    { days }: { days?: number | null },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const groupId = requireGroup(context.groupId);
    await requireModule(groupId, "tasks");
    await requireRole(user, groupId, LEADER_ROLES);
    const windowDays = Math.min(Math.max(days ?? 30, 1), 365);
    const since = new Date(Date.now() - windowDays * DAY_MS);
    const db = getDb();
    const [memberRows, claimedRows, responsibleRows, completedRows] = await Promise.all([
      db
        .select({ user: users })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(and(eq(memberships.groupId, groupId), eq(memberships.status, "active"))),
      db
        .select({ userId: userTasks.userId, task: tasks })
        .from(userTasks)
        .innerJoin(tasks, eq(userTasks.taskId, tasks.id))
        .where(eq(tasks.groupId, groupId)),
      db
        .select({ userId: taskResponsible.userId, task: tasks })
        .from(taskResponsible)
        .innerJoin(tasks, eq(taskResponsible.taskId, tasks.id))
        .where(eq(tasks.groupId, groupId)),
      db
        .select({ userId: tasks.completedByUserId, completedAt: tasks.completedAt })
        .from(tasks)
        .where(
          and(
            eq(tasks.groupId, groupId),
            gte(tasks.completedAt, since),
          ),
        ),
    ]);
    const openByUser = new Map<string, Set<string>>();
    for (const row of [...claimedRows, ...responsibleRows]) {
      if (!isTaskOpen(row.task)) {
        continue;
      }
      const set = openByUser.get(row.userId) ?? new Set<string>();
      set.add(row.task.id);
      openByUser.set(row.userId, set);
    }
    const completedByUser = new Map<string, { count: number; last: Date | null }>();
    for (const row of completedRows) {
      if (!row.userId) {
        continue;
      }
      const entry = completedByUser.get(row.userId) ?? { count: 0, last: null };
      entry.count += 1;
      if (row.completedAt && (!entry.last || row.completedAt > entry.last)) {
        entry.last = row.completedAt;
      }
      completedByUser.set(row.userId, entry);
    }
    return memberRows
      .map(({ user: member }) => {
        const done = completedByUser.get(member.id);
        return {
          user: mapUser(member),
          openAssigned: openByUser.get(member.id)?.size ?? 0,
          completed: done?.count ?? 0,
          availability: member.taskAvailability,
          lastCompletedAt: dateString(done?.last ?? null),
        };
      })
      .sort(
        (a, b) =>
          b.completed - a.completed ||
          b.openAssigned - a.openAssigned ||
          a.user.displayName.localeCompare(b.user.displayName),
      );
  },
  reportPage: async (
    _parent: unknown,
    { slug }: { slug: string },
    context: GraphQLContext,
  ) => {
    const group = await findGroupBySlug(slug);
    if (!group || group.status !== "active") {
      return null;
    }
    const isMember = context.user
      ? isPlatformAdmin(context.user.email) ||
        (await hasActiveMembership(context.user._id, group.id))
      : false;
    return {
      groupName: group.name,
      slug: group.slug,
      publicReportsEnabled: group.publicReportsEnabled,
      requireMemberReportApproval: group.requireMemberReportApproval,
      logoUrl: group.logoUrl ?? null,
      tasksEnabled: isModuleEnabled(group.enabledModules, "tasks"),
      signedIn: Boolean(context.user),
      isMember,
    };
  },
  pendingReports: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
    const user = requireUser(context.user);
    const groupId = requireGroup(context.groupId);
    await requireModule(groupId, "tasks");
    await requireRole(user, groupId, LEADER_ROLES);
    const rows = await getDb()
      .select()
      .from(reports)
      .where(and(eq(reports.groupId, groupId), eq(reports.status, "pending")))
      .orderBy(desc(reports.createdAt));
    return Promise.all(rows.map(mapReport));
  },
};

const extraMutations = {
  submitReport: async (
    _parent: unknown,
    {
      report,
    }: {
      report: {
        groupSlug: string;
        kind: string;
        title: string;
        description?: string | null;
        location?: string | null;
        reporterName?: string | null;
        reporterContact?: string | null;
        assignToMe?: boolean | null;
        website?: string | null;
      };
    },
    context: GraphQLContext,
  ) => {
    // Honeypot: real people never fill the hidden "website" field.
    if (report.website && report.website.trim() !== "") {
      return { status: "pending", message: "Thanks, your report was received.", task: null };
    }
    const kind = REPORT_KINDS.find((value) => value === report.kind);
    if (!kind) {
      throw new GraphQLError("Choose fault or idea");
    }
    const title = cleanText(report.title, 120);
    if (!title || title.length < 3) {
      throw new GraphQLError("Please add a short title (3+ characters)");
    }
    const description = cleanMultiline(report.description, 2000);
    const location = cleanText(report.location, 120);
    const reporterName = cleanText(report.reporterName, 80);
    const reporterContact = cleanText(report.reporterContact, 120);

    const group = await findGroupBySlug(report.groupSlug);
    if (!group || group.status !== "active") {
      throw new GraphQLError("Group not found");
    }
    if (!isModuleEnabled(group.enabledModules, "tasks")) {
      throw new GraphQLError("This group is not taking reports right now");
    }

    const db = getDb();
    const user = context.user;
    const isMember = user
      ? isPlatformAdmin(user.email) || (await hasActiveMembership(user._id, group.id))
      : false;

    if (!isMember) {
      if (!group.publicReportsEnabled) {
        throw new GraphQLError("This group is not taking public reports right now");
      }
      // Light flood control for an unauthenticated form.
      const [recent] = await db
        .select({ value: count() })
        .from(reports)
        .where(
          and(
            eq(reports.groupId, group.id),
            gte(reports.createdAt, new Date(Date.now() - 10 * 60 * 1000)),
          ),
        );
      if (Number(recent?.value ?? 0) >= 30) {
        throw new GraphQLError("Lots of reports are coming in. Please try again shortly.");
      }
    }

    const needsApproval = !isMember || group.requireMemberReportApproval;
    if (needsApproval) {
      await db.insert(reports).values({
        groupId: group.id,
        kind,
        title,
        description,
        location,
        reporterName: reporterName ?? (user ? `${user.firstName} ${user.lastName}`.trim() : null),
        reporterContact: reporterContact ?? (user ? user.email : null),
        reporterUserId: user?._id ?? null,
        assignToReporter: Boolean(isMember && report.assignToMe),
        status: "pending",
      });
      return {
        status: "pending",
        message: !isMember
          ? `Thanks! A leader at ${group.name} will take a look.`
          : report.assignToMe
            ? `Thanks! A leader at ${group.name} will check it. If they add it as a task, it'll show up in your tasks.`
            : `Thanks! A leader at ${group.name} will check it before it goes up for grabs.`,
        task: null,
      };
    }

    // Signed-in member, auto-accepted. Reports carry no required skills, so the
    // reporter always "has the skills" and is assigned unless they opted out.
    const assigneeId = report.assignToMe === false ? null : user!._id;
    const created = await createTaskFromReport(
      { groupId: group.id, kind, title, description, location },
      user!._id,
      assigneeId,
    );
    await db.insert(reports).values({
      groupId: group.id,
      kind,
      title,
      description,
      location,
      reporterUserId: user!._id,
      assignToReporter: Boolean(assigneeId),
      status: "approved",
      taskId: created.id,
      reviewedAt: new Date(),
    });
    return {
      status: "created",
      message: assigneeId
        ? "It's in your tasks. You can hand it back any time."
        : "It's up for grabs, so anyone in the group can pick it up.",
      task: await mapTask(created),
    };
  },
  approveReport: async (
    _parent: unknown,
    { reportId, task }: { reportId: string; task?: ApproveReportInput | null },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const groupId = requireGroup(context.groupId);
    await requireModule(groupId, "tasks");
    await requireRole(user, groupId, LEADER_ROLES);
    const chosenUnitIds = [...new Set((task?.unitIds ?? []).filter(Boolean))];
    await requireGroupUnitIds(groupId, chosenUnitIds);
    const chosenSkillIds = [...new Set((task?.skillIds ?? []).filter(Boolean))];
    await requireVisibleSkillIds(groupId, chosenSkillIds);
    // When the leader names people, that's final; each must be an active member.
    const chosenPeople =
      task?.personIds == null ? null : [...new Set(task.personIds.filter(Boolean))];
    if (chosenPeople) {
      for (const personId of chosenPeople) {
        if (!(await hasActiveMembership(personId, groupId))) {
          throw new GraphQLError("Everyone assigned must be an active member of this group");
        }
      }
    }
    const dueDate = task?.dueDate ? toDate(task.dueDate) : null;
    const overrides = {
      name: task?.name ?? null,
      description: task?.description ?? null,
      dueDate: dueDate ?? null,
      duration:
        typeof task?.duration === "number" ? Math.min(Math.max(task.duration, 0), 100) : null,
      priority:
        typeof task?.priority === "number" ? Math.min(Math.max(Math.round(task.priority), 0), 10) : null,
    };
    const report = await loadPendingReport(reportId, groupId);
    let assigneeId: string | null = null;
    if (chosenPeople) {
      assigneeId = chosenPeople[0] ?? null;
    } else if (report.assignToReporter && report.reporterUserId) {
      // A reporter who offered keeps the job only if they have every skill it needs;
      // otherwise it goes to the general pool.
      const eligible =
        (await hasActiveMembership(report.reporterUserId, groupId)) &&
        (await userHasAllSkills(report.reporterUserId, chosenSkillIds));
      assigneeId = eligible ? report.reporterUserId : null;
    }
    const created = await createTaskFromReport(
      report,
      report.reporterUserId ?? user._id,
      assigneeId,
      overrides,
    );
    for (const personId of chosenPeople?.slice(1) ?? []) {
      await ensureUserTaskAssignment(personId, created.id);
    }
    if (chosenUnitIds.length) {
      await getDb()
        .insert(taskUnits)
        .values(chosenUnitIds.map((unitId) => ({ taskId: created.id, unitId })));
    }
    if (chosenSkillIds.length) {
      await getDb()
        .insert(taskSkills)
        .values(chosenSkillIds.map((skillId) => ({ taskId: created.id, skillId })));
    }
    const [updated] = await getDb()
      .update(reports)
      .set({
        status: "approved",
        taskId: created.id,
        reviewedByUserId: user._id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(reports.id, report.id))
      .returning();
    const assignedIds = [
      ...new Set([assigneeId, ...(chosenPeople?.slice(1) ?? [])].filter((id): id is string => Boolean(id))),
    ];
    notifyTask({ kind: "assigned", taskId: created.id, actorId: user._id, userIds: assignedIds });
    if (report.reporterUserId && !assignedIds.includes(report.reporterUserId)) {
      notifyTask({ kind: "reportApproved", taskId: created.id, actorId: user._id, userId: report.reporterUserId });
    }
    return mapReport(updated);
  },
  rejectReport: async (
    _parent: unknown,
    { reportId }: { reportId: string },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const groupId = requireGroup(context.groupId);
    await requireModule(groupId, "tasks");
    await requireRole(user, groupId, LEADER_ROLES);
    const report = await loadPendingReport(reportId, groupId);
    const [updated] = await getDb()
      .update(reports)
      .set({
        status: "rejected",
        reviewedByUserId: user._id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(reports.id, report.id))
      .returning();
    return mapReport(updated);
  },
  updateGroupReportSettings: async (
    _parent: unknown,
    {
      settings,
    }: {
      settings: {
        publicReportsEnabled?: boolean | null;
        requireMemberReportApproval?: boolean | null;
        logoUrl?: string | null;
      };
    },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const groupId = requireGroup(context.groupId);
    await requireRole(user, groupId, MODULE_SETTINGS_ROLES);
    const patch: Partial<typeof groups.$inferInsert> = { updatedAt: new Date() };
    if (typeof settings.publicReportsEnabled === "boolean") {
      patch.publicReportsEnabled = settings.publicReportsEnabled;
    }
    if (typeof settings.requireMemberReportApproval === "boolean") {
      patch.requireMemberReportApproval = settings.requireMemberReportApproval;
    }
    if (typeof settings.logoUrl === "string") {
      try {
        patch.logoUrl = normaliseLogoUrl(settings.logoUrl);
      } catch (caught) {
        throw new GraphQLError(caught instanceof Error ? caught.message : "Invalid logo link.");
      }
    }
    const [updated] = await getDb()
      .update(groups)
      .set(patch)
      .where(eq(groups.id, groupId))
      .returning();
    return updated ? mapGroup(updated) : null;
  },
};

// ---------------------------------------------------------------------------
// App feedback (feature requests / bugs) for platform admins
// ---------------------------------------------------------------------------

const FEEDBACK_KINDS = ["bug", "feature", "other"] as const;
const FEEDBACK_STATUSES = ["new", "planned", "done", "declined"] as const;

async function mapFeedback(
  row: typeof appFeedback.$inferSelect,
  options: { includeUser: boolean },
) {
  const [user, group] = await Promise.all([
    options.includeUser ? loadUserById(row.userId) : null,
    row.groupId ? findGroupById(row.groupId) : null,
  ]);
  return {
    ...row,
    _id: row.id,
    createdAt: dateString(row.createdAt),
    updatedAt: dateString(row.updatedAt),
    user,
    groupName: group?.name ?? null,
  };
}

const feedbackQueries = {
  myAppFeedback: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
    const user = requireUser(context.user);
    const rows = await getDb()
      .select()
      .from(appFeedback)
      .where(eq(appFeedback.userId, user._id))
      .orderBy(desc(appFeedback.createdAt))
      .limit(50);
    return Promise.all(rows.map((row) => mapFeedback(row, { includeUser: false })));
  },
  adminAppFeedback: async (
    _parent: unknown,
    { status }: { status?: string | null },
    context: GraphQLContext,
  ) => {
    requirePlatformAdmin(context.user);
    const filter =
      status && FEEDBACK_STATUSES.includes(status as (typeof FEEDBACK_STATUSES)[number])
        ? eq(appFeedback.status, status)
        : undefined;
    const rows = await getDb()
      .select()
      .from(appFeedback)
      .where(filter)
      .orderBy(desc(appFeedback.createdAt))
      .limit(200);
    return Promise.all(rows.map((row) => mapFeedback(row, { includeUser: true })));
  },
  adminAppFeedbackCounts: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
    requirePlatformAdmin(context.user);
    const rows = await getDb()
      .select({ status: appFeedback.status, value: count() })
      .from(appFeedback)
      .groupBy(appFeedback.status);
    const counts = { new: 0, planned: 0, done: 0, declined: 0 };
    for (const row of rows) {
      if (row.status in counts) {
        counts[row.status as keyof typeof counts] = Number(row.value);
      }
    }
    return counts;
  },
};

const feedbackMutations = {
  submitAppFeedback: async (
    _parent: unknown,
    {
      feedback,
    }: { feedback: { kind: string; title: string; details?: string | null; pageUrl?: string | null } },
    context: GraphQLContext,
  ) => {
    const user = requireUser(context.user);
    const kind = FEEDBACK_KINDS.find((value) => value === feedback.kind);
    if (!kind) {
      throw new GraphQLError("Choose bug, feature or other");
    }
    const title = cleanText(feedback.title, 140);
    if (!title || title.length < 3) {
      throw new GraphQLError("Please add a short summary (3+ characters)");
    }
    const db = getDb();
    const [recent] = await db
      .select({ value: count() })
      .from(appFeedback)
      .where(
        and(
          eq(appFeedback.userId, user._id),
          gte(appFeedback.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
        ),
      );
    if (Number(recent?.value ?? 0) >= 10) {
      throw new GraphQLError("Thanks for all the feedback! Please try again in a little while.");
    }
    let pageUrl = cleanText(feedback.pageUrl, 300);
    if (pageUrl && !pageUrl.startsWith("/")) {
      pageUrl = null; // only keep in-app paths
    }
    const userAgent = await headers()
      .then((list) => cleanText(list.get("user-agent"), 300))
      .catch(() => null);
    const [created] = await db
      .insert(appFeedback)
      .values({
        userId: user._id,
        groupId: context.groupId,
        kind,
        title,
        details: cleanMultiline(feedback.details, 4000),
        pageUrl,
        userAgent,
      })
      .returning();
    return mapFeedback(created, { includeUser: false });
  },
  updateAppFeedback: async (
    _parent: unknown,
    {
      feedbackId,
      status,
      adminNote,
    }: { feedbackId: string; status?: string | null; adminNote?: string | null },
    context: GraphQLContext,
  ) => {
    requirePlatformAdmin(context.user);
    requireUuid(feedbackId, "feedbackId");
    const patch: Partial<typeof appFeedback.$inferInsert> = { updatedAt: new Date() };
    if (status != null) {
      if (!FEEDBACK_STATUSES.includes(status as (typeof FEEDBACK_STATUSES)[number])) {
        throw new GraphQLError("Unknown status");
      }
      patch.status = status;
    }
    if (adminNote !== undefined) {
      patch.adminNote = cleanMultiline(adminNote, 2000);
    }
    const [updated] = await getDb()
      .update(appFeedback)
      .set(patch)
      .where(eq(appFeedback.id, feedbackId))
      .returning();
    if (!updated) {
      throw new GraphQLError("Feedback not found");
    }
    return mapFeedback(updated, { includeUser: true });
  },
};

export const resolvers = {
  User: {
    _id: (parent: { id?: string; _id?: string }) => parent._id ?? parent.id,
    displayName: (parent: UserRow & { displayName?: string }) =>
      parent.displayName ?? mapUser(parent).displayName,
    taskAvailabity: (parent: { taskAvailability?: number; taskAvailabity?: number }) =>
      parent.taskAvailabity ?? parent.taskAvailability,
    taskAvailability: (parent: { taskAvailability?: number; taskAvailabity?: number }) =>
      parent.taskAvailability ?? parent.taskAvailabity,
    Section: (parent: { section?: string | null; Section?: string | null }) =>
      parent.Section ?? parent.section,
  },
  BoardPost: {
    _id: (parent: { id?: string; _id?: string }) => parent._id ?? parent.id,
    Priority: (parent: { priority?: number | null; Priority?: number | null }) =>
      parent.Priority ?? parent.priority,
  },
  Task: {
    _id: (parent: { id?: string; _id?: string }) => parent._id ?? parent.id,
    Name: (parent: { name?: string | null; Name?: string | null }) =>
      parent.Name ?? parent.name,
    Priority: (parent: { priority?: number | null; Priority?: number | null }) =>
      parent.Priority ?? parent.priority,
  },
  Unit: {
    _id: (parent: { id?: string; _id?: string }) => parent._id ?? parent.id,
  },
  Event: {
    _id: (parent: { id?: string; _id?: string }) => parent._id ?? parent.id,
  },
  Skill: {
    _id: (parent: { id?: string; _id?: string }) => parent._id ?? parent.id,
    group: async (parent: {
      group?: SkillGroupSummary | null;
      groupId?: string | null;
    }) => {
      if (parent.group) {
        return parent.group;
      }
      if (!parent.groupId) {
        return null;
      }
      const group = await findGroupById(parent.groupId);
      return group ? mapGroup(group) : null;
    },
  },
  Query: {
    ...extraQueries,
    ...feedbackQueries,
    ...notificationQueries,
    publicGroup: async (_parent: unknown, { slug }: { slug: string }) => {
      const group = await findGroupBySlug(slug);
      if (!group) {
        return null;
      }
      return mapGroup(group);
    },
    boardPosts: async (
      _parent: unknown,
      { groupSlug }: { groupSlug?: string | null },
      context: GraphQLContext,
    ) => {
      const groupId = await scopedGroupId(context, groupSlug);
      if (!groupId) {
        return [];
      }
      const modules = await getGroupEnabledModules(groupId);
      if (!isModuleEnabled(modules, "noticeBoard")) {
        return [];
      }
      const db = getDb();
      const includePrivate = await canSeePrivateContent(context, groupId);
      const rows = includePrivate
        ? await db
            .select()
            .from(boardPosts)
            .where(eq(boardPosts.groupId, groupId))
            .orderBy(desc(boardPosts.priority))
        : await db
            .select()
            .from(boardPosts)
            .where(
              and(eq(boardPosts.groupId, groupId), eq(boardPosts.isPublic, true)),
            )
            .orderBy(desc(boardPosts.priority));
      return Promise.all(rows.map(mapPost));
    },
    events: async (
      _parent: unknown,
      { groupSlug }: { groupSlug?: string | null },
      context: GraphQLContext,
    ) => {
      const groupId = await scopedGroupId(context, groupSlug);
      if (!groupId) {
        return [];
      }
      const modules = await getGroupEnabledModules(groupId);
      if (!isModuleEnabled(modules, "events")) {
        return [];
      }
      const db = getDb();
      const includePrivate = await canSeePrivateContent(context, groupId);
      const rows = includePrivate
        ? await db
            .select()
            .from(events)
            .where(eq(events.groupId, groupId))
            .orderBy(events.startDate)
        : await db
            .select()
            .from(events)
            .where(and(eq(events.groupId, groupId), eq(events.isPublic, true)))
            .orderBy(events.startDate);
      return Promise.all(rows.map(mapEvent));
    },
    singleEvent: async (
      _parent: unknown,
      { eventId, groupSlug }: { eventId: string; groupSlug?: string | null },
      context: GraphQLContext,
    ) => {
      const groupId = await scopedGroupId(context, groupSlug);
      if (!groupId) {
        return null;
      }
      const modules = await getGroupEnabledModules(groupId);
      if (!isModuleEnabled(modules, "events")) {
        return null;
      }
      const db = getDb();
      const [row] = await db
        .select()
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
        .limit(1);
      if (!row) {
        return null;
      }
      const includePrivate = await canSeePrivateContent(context, groupId);
      if (!includePrivate && !row.isPublic) {
        return null;
      }
      return mapEvent(row);
    },
    tasks: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const db = getDb();
      const rows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.groupId, groupId))
        .orderBy(desc(tasks.priority));
      const viewAll = await canViewAllUnitBuckets(user, groupId);
      const visible = await filterVisibleTasks(rows, user._id, groupId, viewAll);
      const { rows: forest, stubIds } = includeAncestorStubs(visible, rows);
      return mapTasks(forest, stubIds);
    },
    userTasks: async (
      _parent: unknown,
      { userId }: { userId?: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const targetId = userId || user._id;
      const rows = await loadTasksForUser(targetId, groupId);
      return mapTasks(await expandTaskForest(rows));
    },
    suggestedTasks: async (
      _parent: unknown,
      args: {
        userId?: string;
        numberOfTasks?: number;
        userSkills?: SkillInput[];
      },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const db = getDb();
      const targetId = args.userId || user._id;

      let skillIds = (args.userSkills ?? [])
        .map((skill) => skill._id)
        .filter((id): id is string => Boolean(id));
      let limit = args.numberOfTasks;

      if (skillIds.length === 0 || limit == null) {
        const [profile] = await db
          .select()
          .from(users)
          .where(eq(users.id, targetId))
          .limit(1);
        if (!profile) {
          return [];
        }
        if (skillIds.length === 0) {
          const owned = await db
            .select({ skillId: userSkills.skillId })
            .from(userSkills)
            .where(eq(userSkills.userId, targetId));
          skillIds = owned.map((row) => row.skillId);
        }
        if (limit == null) {
          limit = profile.taskAvailability;
        }
      }

      if (limit == null || limit <= 0) {
        return [];
      }
      return mapTasks(
        await suggestTaskRowsForGroup(user, targetId, groupId, skillIds, limit),
      );
    },
    members: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      const db = getDb();
      const rows = await db
        .select({ user: users })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(
          and(eq(memberships.groupId, groupId), eq(memberships.status, "active")),
        );
      return rows
        .map(({ user }) => mapUser(user))
        .sort((a, b) => {
          const sectionCmp = (a.section ?? "").localeCompare(b.section ?? "");
          if (sectionCmp !== 0) {
            return sectionCmp;
          }
          return a.displayName.localeCompare(b.displayName);
        });
    },
    me: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      const user = requireUser(context.user);
      const db = getDb();
      const [row] = await db
        .select()
        .from(users)
        .where(eq(users.id, user._id))
        .limit(1);
      if (!row) {
        return null;
      }
      return hydrateUser(row, context.groupId);
    },
    pageSkills: async (
      _parent: unknown,
      { userId }: { userId?: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "skills");
      const targetId = userId || user._id;
      const db = getDb();
      const visible = await db
        .select()
        .from(skills)
        .where(
          and(
            ne(skills.status, "archived"),
            or(
              and(eq(skills.scope, "platform"), eq(skills.status, "approved")),
              and(eq(skills.scope, "group"), eq(skills.groupId, groupId)),
            ),
          ),
        )
        .orderBy(asc(skills.name));
      const owned = await db
        .select({ skillId: userSkills.skillId })
        .from(userSkills)
        .where(eq(userSkills.userId, targetId));
      const ownedSet = new Set(owned.map((row) => row.skillId));
      return visible.map((skill) =>
        mapSkillRow(skill, { isActiveForUser: ownedSet.has(skill.id) }),
      );
    },
    groupSkills: async (
      _parent: unknown,
      { includeArchived }: { includeArchived?: boolean },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "skills");
      await requireRole(user, groupId, GROUP_ADMIN_ROLES);
      const db = getDb();
      const conditions = [
        eq(skills.scope, "group"),
        eq(skills.groupId, groupId),
      ];
      if (!includeArchived) {
        conditions.push(ne(skills.status, "archived"));
      }
      const rows = await db
        .select()
        .from(skills)
        .where(and(...conditions))
        .orderBy(asc(skills.name));
      return hydrateCatalogSkills(rows);
    },
    platformSkills: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      requirePlatformAdmin(user);
      const db = getDb();
      const rows = await db
        .select()
        .from(skills)
        .where(eq(skills.scope, "platform"))
        .orderBy(asc(skills.name));
      return hydrateCatalogSkills(rows);
    },
    adminGroupSkills: async (
      _parent: unknown,
      { includeArchived }: { includeArchived?: boolean },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      requirePlatformAdmin(user);
      const db = getDb();
      const conditions = [eq(skills.scope, "group")];
      if (!includeArchived) {
        conditions.push(ne(skills.status, "archived"));
      }
      const rows = await db
        .select()
        .from(skills)
        .where(and(...conditions))
        .orderBy(asc(skills.name));
      return hydrateCatalogSkills(rows);
    },
    myStats: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "memberStats");
      const db = getDb();

      const counts = await db
        .select({
          section: users.section,
          value: sql<number>`count(*)`.mapWith(Number),
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(
          and(eq(memberships.groupId, groupId), eq(memberships.status, "active")),
        )
        .groupBy(users.section);

      const bySection = new Map(
        counts.map((row) => [row.section ?? "", row.value]),
      );
      return [
        { name: "Joeys", value: String(bySection.get("JOEYS") ?? 0) },
        { name: "Cubs", value: String(bySection.get("CUBS") ?? 0) },
        { name: "Scouts", value: String(bySection.get("SCOUTS") ?? 0) },
        { name: "Venturers", value: String(bySection.get("VENT") ?? 0) },
        { name: "Rovers", value: String(bySection.get("ROVER") ?? 0) },
      ];
    },
    taskProgressLog: async (
      _parent: unknown,
      { taskId }: { taskId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const task = await loadTaskForMember(user, taskId);
      if (!task) {
        throw new GraphQLError("Task not found");
      }
      const [rows, canPost, leader] = await Promise.all([
        getDb()
          .select({ update: taskUpdates, author: users })
          .from(taskUpdates)
          .leftJoin(users, eq(taskUpdates.userId, users.id))
          .where(eq(taskUpdates.taskId, task.id))
          .orderBy(desc(taskUpdates.createdAt))
          .limit(100),
        canLogTaskProgress(user, task),
        isTaskLeader(user, task.groupId),
      ]);
      return {
        taskId: task.id,
        progress: task.progress,
        canPost,
        entries: rows.map(({ update, author }) =>
          mapTaskUpdate(update, author, leader || update.userId === user._id),
        ),
      };
    },
    singleTask: async (
      _parent: unknown,
      { taskId }: { taskId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const row = await loadTaskForMember(user, taskId);
      if (!row) {
        return null;
      }
      const viewAll = await canViewAllUnitBuckets(user, row.groupId);
      const visible = await filterVisibleTasks([row], user._id, row.groupId, viewAll);
      return visible[0] ? mapTask(visible[0]) : null;
    },
    units: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const db = getDb();
      const rows = await db
        .select()
        .from(units)
        .where(eq(units.groupId, groupId))
        .orderBy(asc(units.name));
      return Promise.all(rows.map(mapUnit));
    },
    singleUnit: async (
      _parent: unknown,
      { unitId }: { unitId: string },
      context: GraphQLContext,
    ) => {
      requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const unit = await requireGroupUnit(groupId, unitId);
      return mapUnit(unit);
    },
    unitBuckets: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const viewAll = await canViewAllUnitBuckets(user, groupId);
      const visibleUnits = await loadVisibleUnits(user._id, groupId, viewAll);
      return Promise.all(visibleUnits.map((unit) =>
        mapUnitBucket(unit, groupId, user._id, viewAll),
      ));
    },
    unassignedTasks: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const viewAll = await canViewAllUnitBuckets(user, groupId);
      if (!viewAll) {
        return [];
      }
      const db = getDb();
      const rows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.groupId, groupId))
        .orderBy(desc(tasks.priority));
      const assignedIds = new Set(
        (
          await db
            .select({ taskId: taskUnits.taskId })
            .from(taskUnits)
            .innerJoin(tasks, eq(taskUnits.taskId, tasks.id))
            .where(eq(tasks.groupId, groupId))
        ).map((row) => row.taskId),
      );
      const unassigned = rows.filter((task) => !assignedIds.has(task.id));
      return mapTasks(await expandTaskForest(unassigned));
    },
    singleMember: async (
      _parent: unknown,
      { userId }: { userId: string },
      context: GraphQLContext,
    ) => {
      requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      const db = getDb();
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      return row ? hydrateUser(row, groupId) : null;
    },
    roles: async (_parent: unknown, _args: unknown, context: GraphQLContext) => {
      requireUser(context.user);
      const db = getDb();
      const rows = await db.select().from(roles).orderBy(roles.name);
      return Promise.all(rows.map(mapRole));
    },
    myPermissions: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const platformAdmin = isPlatformAdmin(user.email);
      if (!context.groupId) {
        return {
          roles: platformAdmin ? ["GroupLeader"] : [],
          canManageTasks: platformAdmin,
          canManageEvents: platformAdmin,
          canManagePosts: platformAdmin,
          canManageMembers: platformAdmin,
          canManageGroupModules: platformAdmin,
          canViewAllUnitBuckets: platformAdmin,
          canReviewReports: platformAdmin,
          isPlatformAdmin: platformAdmin,
        };
      }
      const userRoles = await getMemberRoles(user._id, context.groupId, user.email);
      return {
        roles: userRoles,
        canManageTasks: hasAnyRole(userRoles, LEADER_ROLES),
        canManageEvents: hasAnyRole(userRoles, LEADER_ROLES),
        canManagePosts: hasAnyRole(userRoles, LEADER_ROLES),
        canManageMembers: hasAnyRole(userRoles, GROUP_ADMIN_ROLES),
        canManageGroupModules: hasAnyRole(userRoles, MODULE_SETTINGS_ROLES),
        canViewAllUnitBuckets: await canViewAllUnitBuckets(user, context.groupId),
        canReviewReports: hasAnyRole(userRoles, LEADER_ROLES),
        isPlatformAdmin: platformAdmin,
      };
    },
    myGroups: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      if (isPlatformAdmin(user.email)) {
        const rows = await listActiveGroups();
        return rows.map(mapGroup);
      }
      const rows = await listUserActiveGroups(user._id);
      return rows.map(mapGroup);
    },
    activeGroup: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      requireUser(context.user);
      if (!context.groupId) {
        return null;
      }
      const group = await findGroupById(context.groupId);
      if (!group) {
        return null;
      }
      return mapGroup(group);
    },
    adminGroups: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      const db = getDb();
      const rows = await db
        .select({
          id: groups.id,
          name: groups.name,
          slug: groups.slug,
          status: groups.status,
          memberCount: count(memberships.id),
        })
        .from(groups)
        .leftJoin(
          memberships,
          and(
            eq(memberships.groupId, groups.id),
            eq(memberships.status, "active"),
          ),
        )
        .groupBy(groups.id)
        .orderBy(asc(groups.name));
      return rows.map((row) => ({
        _id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        memberCount: Number(row.memberCount),
      }));
    },
    orphanedUsers: async (
      _parent: unknown,
      _args: unknown,
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      const db = getDb();
      const rows = await db
        .select()
        .from(users)
        .where(
          sql`not exists (
            select 1 from ${memberships}
            where ${memberships.userId} = ${users.id}
              and ${memberships.status} = 'active'
          )`,
        )
        .orderBy(asc(users.email));
      return rows.map((row) => mapUser(row));
    },
    adminGroupMembers: async (
      _parent: unknown,
      { groupId }: { groupId: string },
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      const db = getDb();
      const rows = await db
        .select({ user: users })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(
          and(eq(memberships.groupId, groupId), eq(memberships.status, "active")),
        )
        .orderBy(asc(users.lastName), asc(users.firstName));
      return Promise.all(rows.map(({ user }) => hydrateUser(user, groupId)));
    },
  },
  Mutation: {
    ...extraMutations,
    ...feedbackMutations,
    ...notificationMutations,
    addUser: async (
      _parent: unknown,
      { user }: { user: { firstName: string; lastName: string; email: string; password: string } },
      context: GraphQLContext,
    ) => {
      const groupId = requireGroup(context.groupId);
      const db = getDb();
      const passwordHash = await bcrypt.hash(user.password, 10);
      const [created] = await db
        .insert(users)
        .values({
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email.toLowerCase(),
          passwordHash,
        })
        .returning();

      await db.insert(memberships).values({
        userId: created.id,
        groupId,
        status: "active",
      });

      const mapped = mapUser(created);
      return {
        token: signToken({
          _id: created.id,
          email: created.email,
          firstName: created.firstName,
          lastName: created.lastName,
        }),
        user: mapped,
      };
    },
    login: async (
      _parent: unknown,
      { email, password }: { email: string; password: string },
    ) => {
      const db = getDb();
      const [found] = await db
        .select()
        .from(users)
        .where(eq(users.email, email.toLowerCase()))
        .limit(1);

      if (!found?.passwordHash) {
        throw AuthenticationError;
      }
      const ok = await bcrypt.compare(password, found.passwordHash);
      if (!ok) {
        throw AuthenticationError;
      }

      return {
        token: signToken({
          _id: found.id,
          email: found.email,
          firstName: found.firstName,
          lastName: found.lastName,
        }),
        user: mapUser(found),
      };
    },
    updateUser: async (
      _parent: unknown,
      { user }: { user: UserInput },
      context: GraphQLContext,
    ) => {
      const current = requireUser(context.user);
      const targetId = user._id || current._id;
      if (targetId !== current._id) {
        await requireRole(current, context.groupId, GROUP_ADMIN_ROLES);
      }
      const db = getDb();
      const [updated] = await db
        .update(users)
        .set({
          firstName: user.firstName,
          lastName: user.lastName,
          preferredName: user.preferredName,
          scoutName: user.scoutName,
          scoutRego: user.scoutRego,
          status: user.status,
          gender: user.gender,
          dob: toDate(user.dob) ?? undefined,
          section: user.section,
          email: user.email?.toLowerCase(),
          phone: user.phone,
          taskAvailability: user.taskAvailabity,
          updatedAt: new Date(),
        })
        .where(eq(users.id, targetId))
        .returning();
      return updated ? hydrateUser(updated, context.groupId) : null;
    },
    updateUserTime: async (
      _parent: unknown,
      { taskAvailabity }: { taskAvailabity: number },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      const db = getDb();
      const [updated] = await db
        .update(users)
        .set({ taskAvailability: taskAvailabity, updatedAt: new Date() })
        .where(eq(users.id, user._id))
        .returning();
      return updated ? mapUser(updated) : null;
    },
    assignUserSkill: async (
      _parent: unknown,
      { skillId, userId }: { skillId?: string; userId?: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "skills");
      if (!skillId) {
        throw new GraphQLError("Skill is required");
      }
      await assertSkillAssignable(skillId, groupId);
      const targetId = userId || user._id;
      if (targetId !== user._id) {
        await requireRole(user, context.groupId, GROUP_ADMIN_ROLES);
      }
      const db = getDb();
      await db
        .insert(userSkills)
        .values({ userId: targetId, skillId })
        .onConflictDoNothing();
      const [row] = await db.select().from(users).where(eq(users.id, targetId));
      return row ? hydrateUser(row, context.groupId) : null;
    },
    removeUserSkill: async (
      _parent: unknown,
      { skillId, userId }: { skillId?: string; userId?: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "skills");
      if (!skillId) {
        return null;
      }
      const targetId = userId || user._id;
      if (targetId !== user._id) {
        await requireRole(user, context.groupId, GROUP_ADMIN_ROLES);
      }
      const db = getDb();
      await db
        .delete(userSkills)
        .where(and(eq(userSkills.userId, targetId), eq(userSkills.skillId, skillId)));
      const [row] = await db.select().from(users).where(eq(users.id, targetId));
      return row ? hydrateUser(row, context.groupId) : null;
    },
    createSkill: async (
      _parent: unknown,
      { skill }: { skill: CreateSkillInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "skills");
      await requireRole(user, groupId, LEADER_ROLES);
      const name = skill.name.trim();
      if (!name) {
        throw new GraphQLError("Skill name is required");
      }
      const existing = await findVisibleSkillByName(groupId, name);
      if (existing) {
        return mapSkillRow(existing);
      }
      const db = getDb();
      const [created] = await db
        .insert(skills)
        .values({
          name,
          parentId: skill.parentId || null,
          scope: "group",
          groupId,
          status: "approved",
          createdByUserId: user._id,
        })
        .returning();
      return created ? mapSkillRow(created) : null;
    },
    updateSkillCatalog: async (
      _parent: unknown,
      { skillId, skill }: { skillId: string; skill: SkillCatalogInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const existing = await getSkillOrThrow(skillId);
      await requireSkillCatalogAccess(user, existing, context.groupId);
      const db = getDb();
      const [updated] = await db
        .update(skills)
        .set({
          name: skill.name?.trim() || existing.name,
          parentId:
            skill.parentId === undefined ? existing.parentId : skill.parentId || null,
          status: skill.status ?? existing.status,
        })
        .where(eq(skills.id, skillId))
        .returning();
      return updated ? mapSkillRow(updated) : null;
    },
    archiveSkill: async (
      _parent: unknown,
      { skillId }: { skillId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const existing = await getSkillOrThrow(skillId);
      await requireSkillCatalogAccess(user, existing, context.groupId);
      const db = getDb();
      const [updated] = await db
        .update(skills)
        .set({ status: "archived" })
        .where(eq(skills.id, skillId))
        .returning();
      return updated ? mapSkillRow(updated) : null;
    },
    promoteGroupSkill: async (
      _parent: unknown,
      { skillId }: { skillId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      requirePlatformAdmin(user);
      const existing = await getSkillOrThrow(skillId);
      if (existing.scope !== "group") {
        throw new GraphQLError("Only group skills can be promoted");
      }
      if (existing.status === "archived") {
        throw new GraphQLError(
          "Archived skills cannot be promoted. Restore the skill first, or merge it into a platform skill.",
        );
      }
      const db = getDb();
      const [platformExisting] = await db
        .select()
        .from(skills)
        .where(
          and(eq(skills.scope, "platform"), eq(skills.name, existing.name)),
        )
        .limit(1);
      let removedPendingId: string | null = null;
      if (platformExisting) {
        const leftoverPending =
          platformExisting.status === "pending"
            ? await loadSkillUsageMap([platformExisting.id])
            : null;
        const leftoverUsage = leftoverPending?.get(platformExisting.id);
        const unusedPendingCopy =
          leftoverUsage &&
          leftoverUsage.taskCount === 0 &&
          leftoverUsage.userCount === 0;
        if (!unusedPendingCopy) {
          throw new GraphQLError(
            `A platform skill named “${existing.name}” already exists. Merge into it instead.`,
          );
        }
        await db.delete(skills).where(eq(skills.id, platformExisting.id));
        removedPendingId = platformExisting.id;
      }
      let parentId = existing.parentId;
      if (removedPendingId && parentId === removedPendingId) {
        parentId = null;
      }
      if (parentId) {
        const parent = await getSkillOrThrow(parentId);
        if (parent.scope !== "platform" || parent.status !== "approved") {
          parentId = null;
        }
      }
      const [updated] = await db
        .update(skills)
        .set({
          scope: "platform",
          groupId: null,
          status: "approved",
          parentId,
        })
        .where(eq(skills.id, skillId))
        .returning();
      if (!updated) {
        throw new GraphQLError("Skill not found");
      }
      const [hydrated] = await hydrateCatalogSkills([updated]);
      return hydrated ?? mapSkillRow(updated);
    },
    mergeSkills: async (
      _parent: unknown,
      { targetId, sourceIds }: { targetId: string; sourceIds: string[] },
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      return mergeSkillsImpl(targetId, sourceIds);
    },
    createPlatformSkill: async (
      _parent: unknown,
      { skill }: { skill: CreateSkillInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      requirePlatformAdmin(user);
      const name = skill.name.trim();
      if (!name) {
        throw new GraphQLError("Skill name is required");
      }
      const db = getDb();
      const [existing] = await db
        .select()
        .from(skills)
        .where(and(eq(skills.scope, "platform"), eq(skills.name, name)))
        .limit(1);
      if (existing) {
        if (existing.status !== "approved") {
          const [restored] = await db
            .update(skills)
            .set({
              status: "approved",
              parentId: skill.parentId || existing.parentId,
            })
            .where(eq(skills.id, existing.id))
            .returning();
          return restored ? mapSkillRow(restored) : null;
        }
        return mapSkillRow(existing);
      }
      const [created] = await db
        .insert(skills)
        .values({
          name,
          parentId: skill.parentId || null,
          scope: "platform",
          status: "approved",
          createdByUserId: user._id,
        })
        .returning();
      return created ? mapSkillRow(created) : null;
    },
    assignUserTask: async (
      _parent: unknown,
      { taskId, userId }: { taskId: string; userId?: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const existingTask = await loadTaskForMember(user, taskId);
      if (!existingTask) {
        throw new GraphQLError("Task not found");
      }
      const targetId = userId || user._id;
      if (targetId !== user._id) {
        await requireRole(user, existingTask.groupId, LEADER_ROLES);
        await requireActiveGroupMemberIds(existingTask.groupId, [targetId]);
      }
      const db = getDb();
      if (isWishlistStatus(existingTask.status)) {
        await db
          .update(tasks)
          .set({ status: TASK_STATUS.toDo, updatedAt: new Date() })
          .where(eq(tasks.id, existingTask.id));
      }
      if (targetId !== user._id) {
        const [already] = await db
          .select({ userId: userTasks.userId })
          .from(userTasks)
          .where(and(eq(userTasks.userId, targetId), eq(userTasks.taskId, taskId)))
          .limit(1);
        if (!already) {
          notifyTask({ kind: "assigned", taskId, actorId: user._id, userIds: [targetId] });
        }
      }
      // Picking up names you on the task too, so lists show who's on it
      // (hand-back already clears both).
      await Promise.all([
        db.insert(userTasks).values({ userId: targetId, taskId }).onConflictDoNothing(),
        db.insert(taskResponsible).values({ userId: targetId, taskId }).onConflictDoNothing(),
      ]);
      const [row] = await db.select().from(users).where(eq(users.id, targetId));
      return row ? mapUser(row) : null;
    },
    removeUserFromTask: async (
      _parent: unknown,
      { taskId, userId }: { taskId: string; userId?: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const existingTask = await loadTaskForMember(user, taskId);
      if (!existingTask) {
        throw new GraphQLError("Task not found");
      }
      const targetId = userId || user._id;
      if (targetId !== user._id) {
        await requireRole(user, existingTask.groupId, LEADER_ROLES);
      }
      const db = getDb();
      // Unassigning drops both the claim and any "responsible" naming, so the
      // task goes back to the general pool.
      await Promise.all([
        db
          .delete(userTasks)
          .where(and(eq(userTasks.userId, targetId), eq(userTasks.taskId, taskId))),
        db
          .delete(taskResponsible)
          .where(
            and(eq(taskResponsible.userId, targetId), eq(taskResponsible.taskId, taskId)),
          ),
      ]);
      const [row] = await db.select().from(users).where(eq(users.id, targetId));
      return row ? mapUser(row) : null;
    },
    addBoardPost: async (
      _parent: unknown,
      { postData }: { postData: PostInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "noticeBoard");
      await requireRole(user, groupId, LEADER_ROLES);
      const db = getDb();
      const [created] = await db
        .insert(boardPosts)
        .values({
          groupId,
          title: postData.title,
          content: postData.content,
          image: postData.image,
          isPublic: postData.isPublic ?? false,
          expiryDate: toDate(postData.expiryDate),
          createdByUserId: user._id,
          priority: postData.priority ?? postData.Priority,
        })
        .returning();
      return mapPost(created);
    },
    updateBoardPost: async (
      _parent: unknown,
      { postId, postData }: { postId: string; postData?: PostInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "noticeBoard");
      const db = getDb();
      const [existingPost] = await db
        .select()
        .from(boardPosts)
        .where(and(eq(boardPosts.id, postId), eq(boardPosts.groupId, groupId)))
        .limit(1);
      if (!existingPost) {
        return null;
      }
      await requireOwnerOrRole(
        user,
        groupId,
        [existingPost.createdByUserId],
        LEADER_ROLES,
      );
      const [updated] = await db
        .update(boardPosts)
        .set({
          title: postData?.title,
          content: postData?.content,
          image: postData?.image,
          isPublic: postData?.isPublic,
          expiryDate: toDate(postData?.expiryDate) ?? undefined,
          priority: postData?.priority ?? postData?.Priority,
          updatedAt: new Date(),
        })
        .where(and(eq(boardPosts.id, postId), eq(boardPosts.groupId, groupId)))
        .returning();
      return updated ? mapPost(updated) : null;
    },
    deleteBoardPost: async (
      _parent: unknown,
      { postId }: { postId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "noticeBoard");
      const db = getDb();
      const [existingPost] = await db
        .select()
        .from(boardPosts)
        .where(and(eq(boardPosts.id, postId), eq(boardPosts.groupId, groupId)))
        .limit(1);
      if (!existingPost) {
        return null;
      }
      await requireOwnerOrRole(
        user,
        groupId,
        [existingPost.createdByUserId],
        LEADER_ROLES,
      );
      const [removed] = await db
        .delete(boardPosts)
        .where(and(eq(boardPosts.id, postId), eq(boardPosts.groupId, groupId)))
        .returning();
      return removed ? mapPost(removed) : null;
    },
    addEvent: async (
      _parent: unknown,
      { eventData }: { eventData: EventInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "events");
      await requireRole(user, groupId, LEADER_ROLES);
      const db = getDb();
      const [created] = await db
        .insert(events)
        .values({
          groupId,
          title: eventData.title ?? "Untitled event",
          organiserUserId: user._id,
          startDate: toDate(eventData.startDate),
          endDate: toDate(eventData.endDate),
          isPublic: eventData.isPublic ?? false,
          description: eventData.description,
          location: eventData.location,
          plan: eventData.plan,
          riskManagement: eventData.riskManagement,
          status: eventData.status,
          cost: eventData.cost,
        })
        .returning();
      return mapEvent(created);
    },
    updateEvent: async (
      _parent: unknown,
      { eventId, eventData }: { eventId: string; eventData: EventInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "events");
      const db = getDb();
      const [existingEvent] = await db
        .select()
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
        .limit(1);
      if (!existingEvent) {
        return null;
      }
      await requireOwnerOrRole(
        user,
        groupId,
        [existingEvent.organiserUserId],
        LEADER_ROLES,
      );
      const [updated] = await db
        .update(events)
        .set({
          title: eventData.title,
          startDate: toDate(eventData.startDate) ?? undefined,
          endDate: toDate(eventData.endDate) ?? undefined,
          isPublic: eventData.isPublic,
          description: eventData.description,
          location: eventData.location,
          plan: eventData.plan,
          riskManagement: eventData.riskManagement,
          status: eventData.status,
          cost: eventData.cost,
          updatedAt: new Date(),
        })
        .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
        .returning();
      return updated ? mapEvent(updated) : null;
    },
    deletEvent: async (
      _parent: unknown,
      args: { eventId: string },
      context: GraphQLContext,
    ) => deleteEventImpl(args, context),
    deleteEvent: async (
      _parent: unknown,
      args: { eventId: string },
      context: GraphQLContext,
    ) => deleteEventImpl(args, context),
    joinEvent: async (
      _parent: unknown,
      { eventId }: { eventId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "events");
      await requireMembership(user, groupId);
      const db = getDb();
      const [event] = await db
        .select()
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
        .limit(1);
      if (!event) {
        return null;
      }
      await db
        .insert(eventAttendees)
        .values({ eventId, userId: user._id })
        .onConflictDoNothing();
      return mapEvent(event);
    },
    leaveEvent: async (
      _parent: unknown,
      { eventId }: { eventId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "events");
      const db = getDb();
      const [event] = await db
        .select()
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
        .limit(1);
      if (!event) {
        return null;
      }
      await db
        .delete(eventAttendees)
        .where(
          and(eq(eventAttendees.eventId, eventId), eq(eventAttendees.userId, user._id)),
        );
      return mapEvent(event);
    },
    setEventAttendee: async (
      _parent: unknown,
      {
        eventId,
        userId,
        attending,
      }: { eventId: string; userId: string; attending: boolean },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "events");
      const db = getDb();
      const [event] = await db
        .select()
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.groupId, groupId)))
        .limit(1);
      if (!event) {
        return null;
      }
      await requireOwnerOrRole(user, groupId, [event.organiserUserId], LEADER_ROLES);
      if (attending) {
        await db
          .insert(eventAttendees)
          .values({ eventId, userId })
          .onConflictDoNothing();
      } else {
        await db
          .delete(eventAttendees)
          .where(
            and(eq(eventAttendees.eventId, eventId), eq(eventAttendees.userId, userId)),
          );
      }
      return mapEvent(event);
    },
    addTask: async (
      _parent: unknown,
      { taskData }: { taskData: TaskInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      await requireRole(user, groupId, LEADER_ROLES);
      const parentTaskId = await resolveParentTaskId(
        groupId,
        taskData.parentTaskId,
      );
      const db = getDb();
      const [created] = await db
        .insert(tasks)
        .values({
          groupId,
          name: taskData.name ?? "Untitled task",
          description: taskData.description,
          status: taskData.status ?? "toDo",
          dueDate: toDate(taskData.dueDate) ?? defaultDueDate(),
          duration: taskData.duration,
          priority: taskData.priority,
          createdByUserId: user._id,
          parentTaskId: parentTaskId ?? null,
        })
        .returning();

      const skillIds = await resolveRequiredSkillIds(
        taskData.requiredSkills ?? [],
        groupId,
        user._id,
      );
      if (skillIds.length > 0) {
        await db.insert(taskSkills).values(
          skillIds.map((skillId) => ({ taskId: created.id, skillId })),
        );
      }
      const named = await setTaskResponsible(created.id, taskData.responsible ?? []);
      notifyTask({ kind: "assigned", taskId: created.id, actorId: user._id, userIds: named });
      let unitInputs = taskData.units;
      if (
        parentTaskId &&
        (!unitInputs || unitInputs.length === 0)
      ) {
        const parentUnits = await loadUnitsForTask(parentTaskId);
        unitInputs = parentUnits.map((unit) => ({ _id: unit._id }));
      }
      await setTaskUnits(created.id, groupId, unitInputs ?? []);
      return mapTask(created);
    },
    addTasks: async (
      _parent: unknown,
      {
        roots,
        units,
        parentTaskId,
      }: {
        roots: OutlineTaskInput[];
        units?: { _id?: string }[] | null;
        parentTaskId?: string | null;
      },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      await requireRole(user, groupId, LEADER_ROLES);
      const resolvedParentId =
        (await resolveParentTaskId(groupId, parentTaskId)) ?? null;
      let rootUnits = units ?? [];
      if (resolvedParentId && rootUnits.length === 0) {
        const parentUnits = await loadUnitsForTask(resolvedParentId);
        rootUnits = parentUnits.map((unit) => ({ _id: unit._id }));
      }
      const db = getDb();
      const createdRows: TaskRow[] = [];
      const dueDate = defaultDueDate();

      const insertNode = async (
        node: OutlineTaskInput,
        parentId: string | null,
        inheritedUnits: { _id?: string }[],
      ) => {
        const unitInputs =
          node.units && node.units.length > 0 ? node.units : inheritedUnits;
        const [created] = await db
          .insert(tasks)
          .values({
            groupId,
            name: node.name.trim() || "Untitled task",
            status: "toDo",
            dueDate,
            duration: node.duration ?? 2,
            priority: node.priority ?? 5,
            createdByUserId: user._id,
            parentTaskId: parentId,
          })
          .returning();
        const skillIds = await resolveRequiredSkillIds(
          node.requiredSkills ?? [],
          groupId,
          user._id,
        );
        if (skillIds.length > 0) {
          await db.insert(taskSkills).values(
            skillIds.map((skillId) => ({ taskId: created.id, skillId })),
          );
        }
        await setTaskUnits(created.id, groupId, unitInputs);
        const named = await setTaskResponsible(created.id, node.responsible ?? []);
        notifyTask({ kind: "assigned", taskId: created.id, actorId: user._id, userIds: named });
        createdRows.push(created);
        for (const child of node.children ?? []) {
          await insertNode(child, created.id, unitInputs);
        }
      };

      for (const root of roots) {
        await insertNode(root, resolvedParentId, rootUnits);
      }
      return mapTasks(createdRows);
    },
    updateTask: async (
      _parent: unknown,
      { taskId, taskData }: { taskId: string; taskData: TaskInput },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const existingTask = await loadTaskForMember(user, taskId);
      if (!existingTask) {
        return null;
      }
      const groupId = existingTask.groupId;
      const db = getDb();
      await requireOwnerOrRole(
        user,
        groupId,
        await loadTaskOwnerIds(existingTask),
        LEADER_ROLES,
      );
      const parentTaskId = await resolveParentTaskId(
        groupId,
        taskData.parentTaskId,
        taskId,
      );
      const [updated] = await db
        .update(tasks)
        .set({
          name: taskData.name,
          description: taskData.description,
          status: taskData.status,
          dueDate: toDate(taskData.dueDate) ?? undefined,
          duration: taskData.duration,
          priority: taskData.priority,
          ...(parentTaskId !== undefined ? { parentTaskId } : {}),
          ...(taskData.status !== undefined &&
          taskData.status !== existingTask.status
            ? completionFields(taskData.status, user._id)
            : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(tasks.id, taskId), eq(tasks.groupId, groupId)))
        .returning();
      if (!updated) {
        return null;
      }
      if (taskData.requiredSkills) {
        const skillIds = await resolveRequiredSkillIds(
          taskData.requiredSkills,
          groupId,
          user._id,
        );
        await db.delete(taskSkills).where(eq(taskSkills.taskId, taskId));
        if (skillIds.length > 0) {
          await db
            .insert(taskSkills)
            .values(skillIds.map((skillId) => ({ taskId, skillId })));
        }
      }
      const named = await setTaskResponsible(taskId, taskData.responsible);
      await setTaskUnits(taskId, groupId, taskData.units);
      notifyTask({ kind: "assigned", taskId, actorId: user._id, userIds: named });
      const justDone =
        updated.status === TASK_STATUS.complete && existingTask.status !== TASK_STATUS.complete;
      const changedDetails =
        (taskData.name !== undefined && taskData.name !== existingTask.name) ||
        (taskData.description !== undefined && taskData.description !== existingTask.description) ||
        (taskData.dueDate !== undefined &&
          (updated.dueDate?.getTime() ?? null) !== (existingTask.dueDate?.getTime() ?? null));
      if (justDone) {
        notifyTask({ kind: "completed", taskId, actorId: user._id, skipUserIds: named });
      } else if (changedDetails) {
        notifyTask({ kind: "updated", taskId, actorId: user._id, skipUserIds: named });
      }
      return mapTask(updated);
    },
    addTaskUpdate: async (
      _parent: unknown,
      { taskId, note, progress }: { taskId: string; note: string; progress?: number | null },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const task = await loadTaskForMember(user, taskId);
      if (!task) {
        throw new GraphQLError("Task not found");
      }
      if (!(await canLogTaskProgress(user, task))) {
        throw AuthenticationError;
      }
      const cleanNote = normaliseProgressNote(note);
      if (!cleanNote) {
        throw new GraphQLError(`Write a short update (up to ${PROGRESS_NOTE_MAX} characters).`);
      }
      const cleanProgress = normaliseProgress(progress);
      if (cleanProgress === undefined) {
        throw new GraphQLError("Progress must be between 0 and 100.");
      }
      const db = getDb();
      const [row] = await db
        .insert(taskUpdates)
        .values({ taskId: task.id, userId: user._id, note: cleanNote, progress: cleanProgress })
        .returning();
      // Logging progress on something not started yet means it has started.
      const startNow = task.status === TASK_STATUS.toDo || isWishlistStatus(task.status);
      if (cleanProgress !== null || startNow) {
        await db
          .update(tasks)
          .set({
            ...(cleanProgress !== null ? { progress: cleanProgress } : {}),
            ...(startNow ? { status: TASK_STATUS.inProgress } : {}),
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, task.id));
      }
      notifyTask({ kind: "progress", taskId: task.id, actorId: user._id, note: cleanNote, progress: cleanProgress });
      const [author] = await db.select().from(users).where(eq(users.id, user._id));
      return mapTaskUpdate(row, author ?? null, true);
    },
    deleteTaskUpdate: async (
      _parent: unknown,
      { updateId }: { updateId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      requireUuid(updateId, "updateId");
      const db = getDb();
      const [row] = await db
        .select()
        .from(taskUpdates)
        .where(eq(taskUpdates.id, updateId))
        .limit(1);
      if (!row) {
        return false;
      }
      const task = await loadTaskForMember(user, row.taskId);
      if (!task) {
        return false;
      }
      if (row.userId !== user._id && !(await isTaskLeader(user, task.groupId))) {
        throw AuthenticationError;
      }
      await db.delete(taskUpdates).where(eq(taskUpdates.id, row.id));
      await syncTaskProgress(task.id);
      return true;
    },
    setTaskStatus: async (
      _parent: unknown,
      { taskId, status }: { taskId: string; status: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      if (!isTaskStatus(status)) {
        throw new GraphQLError("Unknown task status");
      }
      const existingTask = await loadTaskForMember(user, taskId);
      if (!existingTask) {
        return null;
      }
      await requireOwnerOrRole(
        user,
        existingTask.groupId,
        await loadTaskOwnerIds(existingTask),
        LEADER_ROLES,
      );
      const db = getDb();
      const wasComplete = existingTask.status === TASK_STATUS.complete;
      const [updated] = await db
        .update(tasks)
        .set({
          status,
          ...(wasComplete && status === TASK_STATUS.complete
            ? {}
            : completionFields(status, user._id)),
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, taskId))
        .returning();
      if (updated && status === TASK_STATUS.complete && !wasComplete) {
        notifyTask({ kind: "completed", taskId, actorId: user._id });
      }
      return updated ? mapTask(updated) : null;
    },
    setTaskUnits: async (
      _parent: unknown,
      { taskId, unitIds }: { taskId: string; unitIds: string[] },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      await requireRole(user, groupId, LEADER_ROLES);
      const db = getDb();
      const [existingTask] = await db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.groupId, groupId)))
        .limit(1);
      if (!existingTask) {
        return null;
      }
      await setTaskUnits(
        taskId,
        groupId,
        unitIds.map((unitId) => ({ _id: unitId })),
      );
      const [updated] = await db
        .update(tasks)
        .set({ updatedAt: new Date() })
        .where(and(eq(tasks.id, taskId), eq(tasks.groupId, groupId)))
        .returning();
      return updated ? mapTask(updated) : null;
    },
    deleteTask: async (
      _parent: unknown,
      { taskId }: { taskId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const existingTask = await loadTaskForMember(user, taskId);
      if (!existingTask) {
        return null;
      }
      const groupId = existingTask.groupId;
      const db = getDb();
      await requireOwnerOrRole(
        user,
        groupId,
        await loadTaskOwnerIds(existingTask),
        LEADER_ROLES,
      );
      const [removed] = await db
        .delete(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.groupId, groupId)))
        .returning();
      return removed ? mapTask(removed) : null;
    },
    addUnit: async (
      _parent: unknown,
      { unit }: { unit: { name: string } },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      await requireRole(user, groupId, LEADER_ROLES);
      const name = unit.name.trim();
      if (!name) {
        throw new GraphQLError("Unit name is required");
      }
      const db = getDb();
      const [duplicate] = await db
        .select({ id: units.id })
        .from(units)
        .where(and(eq(units.groupId, groupId), eq(units.name, name)))
        .limit(1);
      if (duplicate) {
        throw new GraphQLError("A unit with that name already exists");
      }
      const [created] = await db
        .insert(units)
        .values({ groupId, name })
        .returning();
      return mapUnit(created);
    },
    updateUnit: async (
      _parent: unknown,
      { unitId, unit }: { unitId: string; unit: { name?: string } },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      await requireRole(user, groupId, LEADER_ROLES);
      await requireGroupUnit(groupId, unitId);
      const name = unit.name?.trim();
      if (!name) {
        throw new GraphQLError("Unit name is required");
      }
      const db = getDb();
      const [duplicate] = await db
        .select({ id: units.id })
        .from(units)
        .where(
          and(eq(units.groupId, groupId), eq(units.name, name), ne(units.id, unitId)),
        )
        .limit(1);
      if (duplicate) {
        throw new GraphQLError("A unit with that name already exists");
      }
      const [updated] = await db
        .update(units)
        .set({ name, updatedAt: new Date() })
        .where(and(eq(units.id, unitId), eq(units.groupId, groupId)))
        .returning();
      return updated ? mapUnit(updated) : null;
    },
    deleteUnit: async (
      _parent: unknown,
      { unitId }: { unitId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      await requireRole(user, groupId, LEADER_ROLES);
      const existing = await requireGroupUnit(groupId, unitId);
      const mapped = await mapUnit(existing);
      const db = getDb();
      await db
        .delete(units)
        .where(and(eq(units.id, unitId), eq(units.groupId, groupId)));
      return mapped;
    },
    setUnitMembers: async (
      _parent: unknown,
      { unitId, userIds }: { unitId: string; userIds: string[] },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireModule(groupId, "tasks");
      await requireRole(user, groupId, LEADER_ROLES);
      await requireGroupUnit(groupId, unitId);
      const uniqueIds = [...new Set(userIds.filter(Boolean))];
      await requireActiveGroupMemberIds(groupId, uniqueIds);
      const db = getDb();
      await db.delete(unitMembers).where(eq(unitMembers.unitId, unitId));
      if (uniqueIds.length > 0) {
        await db
          .insert(unitMembers)
          .values(uniqueIds.map((memberId) => ({ unitId, userId: memberId })));
      }
      const refreshed = await requireGroupUnit(groupId, unitId);
      return mapUnit(refreshed);
    },
    inviteMember: async (
      _parent: unknown,
      { member }: { member: { email: string; roleIds?: string[] } },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireRole(user, groupId, GROUP_ADMIN_ROLES);
      const db = getDb();
      const email = member.email.toLowerCase();
      const roleIds = (member.roleIds ?? []).filter(
        (id): id is string => Boolean(id),
      );

      let [existingUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      let invitationSent = false;

      if (!existingUser) {
        const clerk = await clerkClient();
        const clerkUsers = await clerk.users.getUserList({ emailAddress: [email] });
        const matchedClerkUser = clerkUsers.data[0];

        const localPart = email.split("@")[0] || "New";
        const firstName = matchedClerkUser?.firstName?.trim() || localPart;
        const lastName = matchedClerkUser?.lastName?.trim() || "Member";

        const [created] = await db
          .insert(users)
          .values({
            email,
            externalAuthId: matchedClerkUser?.id ?? null,
            firstName,
            lastName,
            passwordHash: null,
          })
          .returning();
        existingUser = created;

        if (!matchedClerkUser) {
          try {
            await clerk.invitations.createInvitation({
              emailAddress: email,
              notify: true,
              redirectUrl: `${getAppUrl()}/sign-up`,
            });
            invitationSent = true;
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (!/already exists|pending invitation/i.test(message)) {
              throw error;
            }
            invitationSent = true;
          }
        }
      }

      const [membership] = await db
        .insert(memberships)
        .values({ userId: existingUser.id, groupId, status: "active" })
        .onConflictDoUpdate({
          target: [memberships.userId, memberships.groupId],
          set: { status: "active", updatedAt: new Date() },
        })
        .returning();

      if (roleIds.length > 0 && membership) {
        await db
          .insert(membershipRoles)
          .values(roleIds.map((roleId) => ({ membershipId: membership.id, roleId })))
          .onConflictDoNothing();
      }

      return {
        user: await hydrateUser(existingUser, groupId),
        invitationSent,
      };
    },
    resendInvite: async (
      _parent: unknown,
      { userId }: { userId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireRole(user, groupId, GROUP_ADMIN_ROLES);
      const db = getDb();
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (!row) {
        throw new GraphQLError("Member not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }
      if (row.externalAuthId) {
        return { user: await hydrateUser(row, groupId), invitationSent: false };
      }

      const clerk = await clerkClient();
      const pending = await clerk.invitations.getInvitationList({
        status: "pending",
        query: row.email,
        limit: 10,
      });
      const existingInvitation = pending.data.find(
        (invite) => invite.emailAddress.toLowerCase() === row.email.toLowerCase(),
      );
      if (existingInvitation) {
        await clerk.invitations.revokeInvitation(existingInvitation.id);
      }
      await clerk.invitations.createInvitation({
        emailAddress: row.email,
        notify: true,
        redirectUrl: `${getAppUrl()}/sign-up`,
      });
      return { user: await hydrateUser(row, groupId), invitationSent: true };
    },
    setMemberStatus: async (
      _parent: unknown,
      { userId, status }: { userId: string; status: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireRole(user, groupId, GROUP_ADMIN_ROLES);
      const db = getDb();
      await db
        .update(memberships)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(memberships.userId, userId), eq(memberships.groupId, groupId)));
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      return row ? hydrateUser(row, groupId) : null;
    },
    removeMember: async (
      _parent: unknown,
      { userId }: { userId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireRole(user, groupId, GROUP_ADMIN_ROLES);
      const db = getDb();
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      await db
        .delete(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.groupId, groupId)));
      return row ? mapUser(row) : null;
    },
    updateMember: async (
      _parent: unknown,
      { userId, user: userInput }: { userId: string; user: UserInput },
      context: GraphQLContext,
    ) => {
      const current = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireOwnerOrRole(current, groupId, [userId], GROUP_ADMIN_ROLES);
      const db = getDb();
      const [updated] = await db
        .update(users)
        .set({
          firstName: userInput.firstName,
          lastName: userInput.lastName,
          preferredName: userInput.preferredName,
          scoutName: userInput.scoutName,
          scoutRego: userInput.scoutRego,
          status: userInput.status,
          gender: userInput.gender,
          dob: toDate(userInput.dob) ?? undefined,
          section: userInput.section,
          email: userInput.email?.toLowerCase(),
          phone: userInput.phone,
          taskAvailability: userInput.taskAvailabity,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId))
        .returning();
      return updated ? hydrateUser(updated, groupId) : null;
    },
    assignMemberRole: async (
      _parent: unknown,
      { userId, roleId }: { userId: string; roleId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireRole(user, groupId, GROUP_ADMIN_ROLES);
      const db = getDb();
      const [membership] = await db
        .select()
        .from(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.groupId, groupId)))
        .limit(1);
      if (!membership) {
        return null;
      }
      await db
        .insert(membershipRoles)
        .values({ membershipId: membership.id, roleId })
        .onConflictDoNothing();
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      return row ? hydrateUser(row, groupId) : null;
    },
    removeMemberRole: async (
      _parent: unknown,
      { userId, roleId }: { userId: string; roleId: string },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireRole(user, groupId, GROUP_ADMIN_ROLES);
      const db = getDb();
      const [membership] = await db
        .select()
        .from(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.groupId, groupId)))
        .limit(1);
      if (!membership) {
        return null;
      }
      await db
        .delete(membershipRoles)
        .where(
          and(
            eq(membershipRoles.membershipId, membership.id),
            eq(membershipRoles.roleId, roleId),
          ),
        );
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      return row ? hydrateUser(row, groupId) : null;
    },
    createGroup: async (
      _parent: unknown,
      { group }: { group: { name: string; slug: string } },
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      const db = getDb();
      const slug = group.slug.trim().toLowerCase().replace(/\s+/g, "-");
      try {
        const [created] = await db
          .insert(groups)
          .values({
            name: group.name.trim(),
            slug,
            status: "active",
          })
          .returning();
        return {
          _id: created.id,
          name: created.name,
          slug: created.slug,
          status: created.status,
          memberCount: 0,
        };
      } catch (error) {
        throw new GraphQLError("Could not create group (slug may already exist)", {
          extensions: { code: "BAD_USER_INPUT", cause: String(error) },
        });
      }
    },
    updateGroup: async (
      _parent: unknown,
      {
        groupId,
        group,
      }: {
        groupId: string;
        group: { name?: string; slug?: string; status?: string };
      },
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      const db = getDb();
      const updates: {
        name?: string;
        slug?: string;
        status?: string;
        updatedAt: Date;
      } = { updatedAt: new Date() };
      if (group.name !== undefined) {
        updates.name = group.name.trim();
      }
      if (group.slug !== undefined) {
        updates.slug = group.slug.trim().toLowerCase().replace(/\s+/g, "-");
      }
      if (group.status !== undefined) {
        updates.status = group.status;
      }
      const [updated] = await db
        .update(groups)
        .set(updates)
        .where(eq(groups.id, groupId))
        .returning();
      if (!updated) {
        throw new GraphQLError("Group not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }
      const [countRow] = await db
        .select({ memberCount: count(memberships.id) })
        .from(memberships)
        .where(
          and(eq(memberships.groupId, groupId), eq(memberships.status, "active")),
        );
      return {
        _id: updated.id,
        name: updated.name,
        slug: updated.slug,
        status: updated.status,
        memberCount: Number(countRow?.memberCount ?? 0),
      };
    },
    updateGroupModules: async (
      _parent: unknown,
      {
        modules,
      }: {
        modules: Partial<StoredEnabledModules>;
      },
      context: GraphQLContext,
    ) => {
      const user = requireUser(context.user);
      const groupId = requireGroup(context.groupId);
      await requireRole(user, groupId, MODULE_SETTINGS_ROLES);
      const db = getDb();
      const [existing] = await db
        .select()
        .from(groups)
        .where(eq(groups.id, groupId))
        .limit(1);
      if (!existing) {
        throw new GraphQLError("Group not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }
      const nextModules = mergeModuleUpdates(existing.enabledModules, modules);
      const [updated] = await db
        .update(groups)
        .set({
          enabledModules: nextModules,
          updatedAt: new Date(),
        })
        .where(eq(groups.id, groupId))
        .returning();
      if (!updated) {
        throw new GraphQLError("Group not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }
      return mapGroup(updated);
    },
    assignUserToGroup: async (
      _parent: unknown,
      {
        userId,
        groupId,
        roleIds,
      }: { userId: string; groupId: string; roleIds?: string[] },
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      const db = getDb();
      const group = await findGroupById(groupId);
      if (!group) {
        throw new GraphQLError("Group not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }
      const [existingUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!existingUser) {
        throw new GraphQLError("User not found", {
          extensions: { code: "NOT_FOUND" },
        });
      }
      const [membership] = await db
        .insert(memberships)
        .values({ userId, groupId, status: "active" })
        .onConflictDoUpdate({
          target: [memberships.userId, memberships.groupId],
          set: { status: "active", updatedAt: new Date() },
        })
        .returning();
      const ids = (roleIds ?? []).filter((id): id is string => Boolean(id));
      if (ids.length > 0 && membership) {
        await db
          .insert(membershipRoles)
          .values(ids.map((roleId) => ({ membershipId: membership.id, roleId })))
          .onConflictDoNothing();
      }
      return hydrateUser(existingUser, groupId);
    },
    removeUserFromGroup: async (
      _parent: unknown,
      { userId, groupId }: { userId: string; groupId: string },
      context: GraphQLContext,
    ) => {
      requirePlatformAdmin(context.user);
      const db = getDb();
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      await db
        .delete(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.groupId, groupId)));
      return row ? mapUser(row) : null;
    },
  },
};
