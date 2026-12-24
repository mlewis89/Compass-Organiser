import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activityRecipients,
  assignedRecipients,
  notificationText,
  type RecipientPrefs,
} from "../../lib/notifications/rules";

const on: RecipientPrefs = { notifyAssigned: true, notifyTaskActivity: true, notifyUnitActivity: false };
const unitFan: RecipientPrefs = { ...on, notifyUnitActivity: true };
const quiet: RecipientPrefs = { notifyAssigned: false, notifyTaskActivity: false, notifyUnitActivity: false };

function audience(overrides: Partial<Parameters<typeof activityRecipients>[0]> = {}) {
  const prefs = new Map<string, RecipientPrefs>([
    ["actor", on], ["assignee", on], ["creator", on], ["reporter", on], ["fan", on],
    ["muted", on], ["unitFan", unitFan], ["unitPlain", on], ["quiet", quiet], ["leftGroup", on],
  ]);
  return {
    actorId: "actor",
    assignees: ["assignee", "actor", "muted"],
    creatorId: "creator",
    reporterIds: ["reporter"],
    follows: new Map([["fan", true], ["muted", false]]),
    unitMemberIds: ["unitFan", "unitPlain", "muted"],
    activeMemberIds: new Set(["actor", "assignee", "creator", "reporter", "fan", "muted", "unitFan", "unitPlain", "quiet"]),
    prefs,
    ...overrides,
  };
}

test("activity goes to people on, behind or following the task, never the actor", () => {
  const got = activityRecipients(audience()).sort();
  assert.deepEqual(got, ["assignee", "creator", "fan", "reporter", "unitFan"]);
});

test("muting, preferences and leaving the group stop activity notifications", () => {
  const got = activityRecipients(
    audience({ assignees: ["quiet", "leftGroup"], creatorId: null, reporterIds: [], unitMemberIds: [] }),
  );
  assert.deepEqual(got, ["fan"]);
});

test("assignment skips the person assigning and anyone who turned it off", () => {
  const prefs = new Map<string, RecipientPrefs>([["a", on], ["b", quiet], ["actor", on]]);
  const got = assignedRecipients(["a", "b", "actor", "a"], "actor", prefs, new Set(["a", "b", "actor"]));
  assert.deepEqual(got, ["a"]);
});

test("notification text is short and names the task", () => {
  const t = notificationText("progress", {
    actor: "Liam",
    taskName: "Fix the door",
    groupName: "1st Scouts",
    note: "x".repeat(300),
    progressLabel: "Halfway",
  });
  assert.equal(t.title, "Liam posted an update on Fix the door");
  assert.ok(t.body.startsWith("Halfway: "));
  assert.ok(t.body.length <= 150);
  assert.equal(notificationText("assigned", { actor: null, taskName: "Mow", groupName: "G" }).title, "Someone gave you a task");
});
