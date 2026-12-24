/**
 * Pure rules for who hears about what, and what the notification says.
 * Kept free of the database so they can be tested on their own.
 */

export type NotificationKind = "assigned" | "completed" | "progress" | "updated" | "reportApproved";

export type RecipientPrefs = {
  notifyAssigned: boolean;
  notifyTaskActivity: boolean;
  notifyUnitActivity: boolean;
};

export type ActivityAudience = {
  actorId: string | null;
  /** People on the task (named or picked up). */
  assignees: string[];
  creatorId: string | null;
  reporterIds: string[];
  /** Explicit follow choices: true = following, false = muted. */
  follows: Map<string, boolean>;
  /** Members of the task's units. */
  unitMemberIds: string[];
  /** Only active members of the task's group are told anything. */
  activeMemberIds: Set<string>;
  prefs: Map<string, RecipientPrefs>;
};

/** Everyone with a reason to follow the task, before preferences apply. */
export function followerIds(audience: Omit<ActivityAudience, "unitMemberIds" | "prefs" | "activeMemberIds" | "actorId">): Set<string> {
  const ids = new Set<string>(audience.assignees);
  if (audience.creatorId) ids.add(audience.creatorId);
  for (const id of audience.reporterIds) ids.add(id);
  for (const [id, following] of audience.follows) {
    if (following) ids.add(id);
    else ids.delete(id);
  }
  return ids;
}

/** Who to tell when a task is completed, updated or gets a progress note. */
export function activityRecipients(audience: ActivityAudience): string[] {
  const out = new Set<string>();
  for (const id of followerIds(audience)) {
    if (audience.prefs.get(id)?.notifyTaskActivity) out.add(id);
  }
  for (const id of audience.unitMemberIds) {
    if (audience.follows.get(id) === false) continue;
    if (audience.prefs.get(id)?.notifyUnitActivity) out.add(id);
  }
  if (audience.actorId) out.delete(audience.actorId);
  return [...out].filter((id) => audience.activeMemberIds.has(id));
}

/** Who to tell that a task was given to them: new assignees other than the person doing it. */
export function assignedRecipients(
  newAssigneeIds: string[],
  actorId: string | null,
  prefs: Map<string, RecipientPrefs>,
  activeMemberIds: Set<string>,
): string[] {
  return [...new Set(newAssigneeIds)].filter(
    (id) => id !== actorId && activeMemberIds.has(id) && prefs.get(id)?.notifyAssigned !== false,
  );
}

function clip(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export type NotificationText = { title: string; body: string };

/** The words on the notification. `actor` is a first or scout name; null when unknown. */
export function notificationText(
  kind: NotificationKind,
  input: { actor: string | null; taskName: string; groupName: string; note?: string | null; progressLabel?: string | null },
): NotificationText {
  const who = input.actor?.trim() || "Someone";
  const task = clip(input.taskName || "a task", 80);
  switch (kind) {
    case "assigned":
      return { title: `${who} gave you a task`, body: `${task} · ${input.groupName}` };
    case "completed":
      return { title: `Done: ${task}`, body: `${who} marked it done · ${input.groupName}` };
    case "progress": {
      const note = input.note ? clip(input.note, 140) : "";
      const step = input.progressLabel ? `${input.progressLabel}: ` : "";
      return { title: `${who} posted an update on ${task}`, body: `${step}${note}` || input.groupName };
    }
    case "updated":
      return { title: `${task} was changed`, body: `${who} edited the details · ${input.groupName}` };
    case "reportApproved":
      return { title: "Your report is now a task", body: `${task} · ${input.groupName}` };
  }
}

/** Where tapping the notification goes. Opens the task in its own group. */
export function taskLink(taskId: string) {
  return `/go/task/${taskId}`;
}
