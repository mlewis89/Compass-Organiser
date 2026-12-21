"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useMemo, useState } from "react";
import { Icon, type SemanticICONS } from "semantic-ui-react";
import { QUERY_MEMBERS, QUERY_UNITS, QUERY_USER_SKILLS } from "@/lib/client/queries";
import { APPROVE_REPORT } from "@/lib/client/mutations";
import type { Member, PendingReport, Skill, UnitSummary } from "@/lib/client/types";
import { buildSkillTree, flattenSkillTree } from "@/lib/client/skillTree";
import {
  DURATION_CHOICES,
  PRIORITY_CHOICES,
  durationChoiceLabel,
  fromLocalInput,
  priorityLabel,
} from "@/lib/client/taskChoices";
import PeopleUnitsSelect from "@/components/PeopleUnitsSelect";
import SearchMultiSelect from "@/components/SearchMultiSelect";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/work/Toast";

const REFETCH = [
  "PendingReports",
  "UnitBuckets",
  "UnassignedTasks",
  "OpenTasksAllGroups",
  "MyWork",
  "MyCapacity",
];

function memberLabel(member: Member) {
  return (
    member.displayName?.trim() ||
    member.preferredName?.trim() ||
    [member.firstName, member.lastName].filter(Boolean).join(" ").trim() ||
    "Unnamed member"
  );
}

type Draft = {
  name: string;
  description: string;
  due: string;
  duration: number;
  priority: number;
  personIds: string[];
  unitIds: string[];
  skillIds: string[];
};

function draftFor(report: PendingReport): Draft {
  return {
    name: `${report.kind === "idea" ? "Idea" : "Fault"}: ${report.title}`,
    description: report.description ?? "",
    due: "",
    duration: 1,
    priority: report.kind === "fault" ? 7 : 5,
    // The reporter offered to do it: start with them, the leader can change it.
    personIds: report.assignToReporter && report.reporter?._id ? [report.reporter._id] : [],
    unitIds: [],
    skillIds: [],
  };
}

/** One labelled line in the property list. */
function Prop({ icon, label, children }: { icon: SemanticICONS; label: string; children: React.ReactNode }) {
  return (
    <div className="prop-row">
      <span className="prop-label">
        <Icon name={icon} />
        {label}
      </span>
      <div className="prop-value">{children}</div>
    </div>
  );
}

type Props = {
  report: PendingReport | null;
  onClose: () => void;
};

/** Turn a fault or idea report into a task, adjusting it on the way like a quick create-task form. */
export default function ApproveReportSheet({ report, onClose }: Props) {
  const toast = useToast();
  const open = Boolean(report);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(report ? draftFor(report) : null);
    setError(null);
  }, [report]);

  const { data: membersData } = useQuery<{ members: Member[] }>(QUERY_MEMBERS, { skip: !open });
  const { data: unitsData } = useQuery<{ units: UnitSummary[] }>(QUERY_UNITS, { skip: !open });
  const { data: skillsData } = useQuery<{ pageSkills: Skill[] }>(QUERY_USER_SKILLS, { skip: !open });
  const [approve, { loading }] = useMutation(APPROVE_REPORT, { refetchQueries: REFETCH });

  const memberOptions = useMemo(
    () =>
      (membersData?.members ?? [])
        .filter((member) => member.status !== "inactive")
        .map((member) => ({ key: member._id, value: member._id, text: memberLabel(member) })),
    [membersData?.members],
  );
  const unitOptions = useMemo(
    () => (unitsData?.units ?? []).map((unit) => ({ key: unit._id, value: unit._id, text: unit.name })),
    [unitsData?.units],
  );
  const skillOptions = useMemo(() => {
    const catalog = (skillsData?.pageSkills ?? []).filter((skill) => !skill.status || skill.status === "approved");
    const byId = new Map(catalog.map((skill) => [skill._id, skill]));
    return flattenSkillTree(buildSkillTree(catalog)).map((skill) => ({
      key: skill._id,
      value: skill._id,
      text: skill.name?.trim() || "Unnamed skill",
      description: skill.parentId ? byId.get(skill.parentId)?.name?.trim() || undefined : undefined,
    }));
  }, [skillsData?.pageSkills]);

  if (!report || !draft) {
    return null;
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));

  const meta = [
    report.location ? `At ${report.location}` : null,
    report.reporter?.displayName ?? report.reporterName ?? "Anonymous",
    report.reporterContact,
  ]
    .filter(Boolean)
    .join(" · ");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.name.trim() || loading) {
      return;
    }
    setError(null);
    void approve({
      variables: {
        reportId: report._id,
        task: {
          name: draft.name.trim(),
          description: draft.description,
          dueDate: fromLocalInput(draft.due, "17:00") ?? null,
          duration: draft.duration,
          priority: draft.priority,
          personIds: draft.personIds,
          unitIds: draft.unitIds,
          skillIds: draft.skillIds,
        },
      },
    })
      .then((result) => {
        if (result.errors?.length) {
          throw result.errors[0];
        }
        toast({ message: `"${draft.name.trim()}" is on the task list.` });
        onClose();
      })
      .catch((caught: Error) => setError(caught.message || "Couldn't add that task."));
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add as task" subtitle={meta || undefined}>
      <form className="sheet-form" onSubmit={submit}>
        <input
          className="task-title-input"
          aria-label="Task name"
          value={draft.name}
          onChange={(event) => set("name", event.target.value)}
          required
        />
        <textarea
          className="text-input prop-notes"
          aria-label="Details"
          rows={2}
          placeholder="Add details"
          value={draft.description}
          onChange={(event) => set("description", event.target.value)}
        />

        <div className="prop-list">
          <Prop icon="calendar outline" label="Due">
            <input
              type="date"
              className="prop-input"
              aria-label="Due date"
              value={draft.due}
              onChange={(event) => set("due", event.target.value)}
            />
            {!draft.due ? <span className="prop-hint">No date</span> : null}
          </Prop>
          <Prop icon="clock outline" label="Takes">
            <div className="choice-chips" role="radiogroup" aria-label="How long">
              {DURATION_CHOICES.map((hours) => (
                <button
                  key={hours}
                  type="button"
                  role="radio"
                  aria-checked={draft.duration === hours}
                  className={draft.duration === hours ? "group-chip is-on" : "group-chip"}
                  onClick={() => set("duration", hours)}
                >
                  {durationChoiceLabel(hours)}
                </button>
              ))}
            </div>
          </Prop>
          <Prop icon="flag outline" label="Priority">
            <div className="choice-chips" role="radiogroup" aria-label="Priority">
              {PRIORITY_CHOICES.map((choice) => {
                const on = priorityLabel(draft.priority) === choice.label;
                return (
                  <button
                    key={choice.label}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={on ? "group-chip is-on" : "group-chip"}
                    onClick={() => set("priority", choice.value)}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </Prop>
          <Prop icon="user outline" label="Who">
            <PeopleUnitsSelect
              className="prop-select"
              placeholder="Anyone (leave open)"
              aria-label="Who does it"
              memberOptions={memberOptions}
              unitOptions={unitOptions}
              personIds={draft.personIds}
              unitIds={draft.unitIds}
              onChange={({ personIds, unitIds }) =>
                setDraft((current) => (current ? { ...current, personIds, unitIds } : current))
              }
            />
          </Prop>
          <Prop icon="wrench" label="Skills">
            <SearchMultiSelect
              className="prop-select"
              placeholder="None needed"
              aria-label="Skills needed"
              options={skillOptions}
              value={draft.skillIds}
              onChange={(skillIds) => set("skillIds", skillIds)}
            />
          </Prop>
        </div>

        {report.assignToReporter && report.reporter?._id ? (
          <p className="field-help">The reporter offered to do this, so they&apos;re filled in. Remove them to leave it open.</p>
        ) : null}
        {error ? <p className="field-error">{error}</p> : null}

        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!draft.name.trim() || loading}>
            {loading ? "Adding…" : "Add task"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
