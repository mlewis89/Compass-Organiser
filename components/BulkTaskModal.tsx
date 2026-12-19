"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "semantic-ui-react";
import {
  QUERY_MEMBERS,
  QUERY_ME_TASKS,
  QUERY_TASKS,
  QUERY_UNIT_BUCKETS,
  QUERY_UNITS,
  QUERY_UNASSIGNED_TASKS,
  QUERY_USER_SKILLS,
} from "@/lib/client/queries";
import { ADD_TASKS } from "@/lib/client/mutations";
import type { Member, Skill, UnitSummary } from "@/lib/client/types";
import {
  countOutlineTasks,
  DEFAULT_OUTLINE_DURATION,
  DEFAULT_OUTLINE_PRIORITY,
  flattenOutline,
  outlineToMutationRoots,
  parseTaskOutline,
  type OutlineAssignment,
} from "@/lib/client/parseTaskOutline";
import { buildSkillTree, flattenSkillTree } from "@/lib/client/skillTree";
import PeopleUnitsSelect from "@/components/PeopleUnitsSelect";
import SearchMultiSelect from "@/components/SearchMultiSelect";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/work/Toast";
import {
  DURATION_CHOICES,
  PRIORITY_CHOICES,
  durationChoiceLabel,
  priorityLabel,
} from "@/lib/client/taskChoices";

const PLACEHOLDER = `Event planning
  - Book venue
  - Send invitations
    - Design flyer
Weekend camp
  * Pack trailer`;

const DRAFT_KEY = "bulk-task-draft";

type BulkDraft = {
  text: string;
  assignments: Record<string, OutlineAssignment>;
};

function readDraft(): BulkDraft {
  if (typeof window === "undefined") {
    return { text: "", assignments: {} };
  }
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) {
      return { text: "", assignments: {} };
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return { text: "", assignments: {} };
    }
    const record = parsed as { text?: unknown; assignments?: unknown };
    return {
      text: typeof record.text === "string" ? record.text : "",
      assignments:
        record.assignments &&
        typeof record.assignments === "object" &&
        !Array.isArray(record.assignments)
          ? (record.assignments as Record<string, OutlineAssignment>)
          : {},
    };
  } catch {
    return { text: "", assignments: {} };
  }
}

function writeDraft(text: string, assignments: Record<string, OutlineAssignment>) {
  if (typeof window === "undefined") {
    return;
  }
  if (!text.trim() && Object.keys(assignments).length === 0) {
    window.localStorage.removeItem(DRAFT_KEY);
    return;
  }
  window.localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({ text, assignments } satisfies BulkDraft),
  );
}

function clearDraft() {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.removeItem(DRAFT_KEY);
}

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
};

function memberLabel(
  member: Pick<
    Member,
    "displayName" | "firstName" | "lastName" | "preferredName" | "scoutName"
  >,
) {
  return (
    member.displayName?.trim() ||
    member.preferredName?.trim() ||
    member.scoutName?.trim() ||
    [member.firstName, member.lastName].filter(Boolean).join(" ").trim() ||
    "Unnamed member"
  );
}

export default function BulkTaskModal({ open, onClose, onSaved }: Props) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [assignments, setAssignments] = useState<Record<string, OutlineAssignment>>(
    {},
  );
  const draftReady = useRef(false);

  useEffect(() => {
    if (!draftReady.current) {
      const draft = readDraft();
      setText(draft.text);
      setAssignments(draft.assignments);
      draftReady.current = true;
      return;
    }
    writeDraft(text, assignments);
  }, [text, assignments]);
  const forest = useMemo(() => parseTaskOutline(text), [text]);
  const previewRows = useMemo(() => flattenOutline(forest), [forest]);
  const taskCount = useMemo(() => countOutlineTasks(forest), [forest]);

  const { data: unitsData } = useQuery<{ units: UnitSummary[] }>(QUERY_UNITS, {
    skip: !open,
  });
  const { data: membersData } = useQuery<{ members: Member[] }>(QUERY_MEMBERS, {
    skip: !open,
  });
  const { data: skillsData } = useQuery<{ pageSkills: Skill[] }>(
    QUERY_USER_SKILLS,
    { skip: !open },
  );
  const unitOptions = useMemo(
    () =>
      (unitsData?.units ?? []).map((unit) => ({
        key: unit._id,
        value: unit._id,
        text: unit.name,
      })),
    [unitsData?.units],
  );
  const memberOptions = useMemo(
    () =>
      (membersData?.members ?? []).map((member) => ({
        key: member._id,
        value: member._id,
        text: memberLabel(member),
      })),
    [membersData?.members],
  );
  const skillOptions = useMemo(() => {
    const catalog = skillsData?.pageSkills ?? [];
    const byId = new Map(catalog.map((skill) => [skill._id, skill]));
    return flattenSkillTree(buildSkillTree(catalog)).map((skill) => ({
      key: skill._id,
      value: skill._id,
      text: skill.name?.trim() || "Unnamed skill",
      description: skill.parentId
        ? byId.get(skill.parentId)?.name?.trim() || undefined
        : undefined,
    }));
  }, [skillsData?.pageSkills]);

  const refetchQueries = [
    { query: QUERY_TASKS },
    { query: QUERY_UNIT_BUCKETS },
    { query: QUERY_UNASSIGNED_TASKS },
    { query: QUERY_ME_TASKS },
    "MyWork",
    "MyCapacity",
    "OpenTasksAllGroups",
  ];
  const [addTasks, { loading }] = useMutation(ADD_TASKS, { refetchQueries });

  const handleClose = () => {
    onClose();
  };

  const handleCreated = () => {
    setText("");
    setAssignments({});
    clearDraft();
    onClose();
    onSaved?.();
  };

  const updateAssignment = (
    path: string,
    patch: Partial<OutlineAssignment>,
  ) => {
    setAssignments((current) => ({
      ...current,
      [path]: { ...current[path], ...patch },
    }));
  };

  const [openRow, setOpenRow] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const summary = (path: string) => {
    const assignment = assignments[path];
    const parts = [
      durationChoiceLabel(assignment?.duration ?? DEFAULT_OUTLINE_DURATION),
      priorityLabel(assignment?.priority ?? DEFAULT_OUTLINE_PRIORITY),
    ];
    const people = assignment?.personIds?.length ?? 0;
    const units = assignment?.unitIds?.length ?? 0;
    const skills = assignment?.skillIds?.length ?? 0;
    if (people) {
      parts.push(`${people} ${people === 1 ? "person" : "people"}`);
    }
    if (units) {
      parts.push(`${units} unit${units === 1 ? "" : "s"}`);
    }
    if (skills) {
      parts.push(`${skills} skill${skills === 1 ? "" : "s"}`);
    }
    return parts.join(" · ");
  };

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      wide
      title="Bulk add tasks"
      subtitle="One task per line. Indent a line, or start it with a dash, to make it a subtask."
    >
      <form
        className="sheet-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (taskCount === 0 || loading) {
            return;
          }
          setError(null);
          void addTasks({
            variables: {
              roots: outlineToMutationRoots(forest, assignments),
            },
          })
            .then(() => {
              toast({
                message: `${taskCount === 1 ? "1 task" : `${taskCount} tasks`} added.`,
                celebrate: true,
              });
              handleCreated();
            })
            .catch((caught: Error) => setError(caught.message || "Couldn't add those tasks."));
        }}
      >
        <div className="bulk-layout">
          <label className="field-block bulk-outline">
            <span className="field-label">Your list</span>
            <textarea
              className="text-input bulk-task-paste"
              value={text}
              rows={14}
              placeholder={PLACEHOLDER}
              spellCheck
              onChange={(event) => setText(event.target.value)}
            />
            <span className="field-help">
              {text.trim() ? "Saved as a draft on this device until you add them." : "Paste from notes, an email or a spreadsheet."}
            </span>
          </label>

          <div className="field-block bulk-preview">
            <span className="field-label">
              Preview{" "}
              {taskCount ? (
                <span className="pill pill-muted">{taskCount === 1 ? "1 task" : `${taskCount} tasks`}</span>
              ) : null}
            </span>
            {previewRows.length === 0 ? (
              <div className="work-empty">
                <strong>Nothing yet.</strong>
                <span>Start typing and your tasks appear here. Tap one to set who, skills and time.</span>
              </div>
            ) : (
              <ul className="bulk-rows">
                {previewRows.map((row) => {
                  const isOpen = openRow === row.path;
                  const assignment = assignments[row.path];
                  return (
                    <li
                      key={row.path}
                      className={isOpen ? "bulk-row is-open" : "bulk-row"}
                      style={{ marginLeft: `${Math.min(row.depth, 4) * 1.25}rem` }}
                    >
                      <button
                        type="button"
                        className="bulk-row-head"
                        aria-expanded={isOpen}
                        onClick={() => setOpenRow(isOpen ? null : row.path)}
                      >
                        <span className="bulk-row-dot" aria-hidden="true" />
                        <span className="bulk-row-name">{row.name}</span>
                        <span className="bulk-row-summary">{summary(row.path)}</span>
                        <Icon name={isOpen ? "chevron up" : "chevron down"} />
                      </button>
                      {isOpen ? (
                        <div className="bulk-row-body">
                          <div className="field-block">
                            <span className="field-label">Who</span>
                            <PeopleUnitsSelect
                              className="bulk-task-preview-select"
                              placeholder="Search members or units…"
                              aria-label={`People and units for ${row.name}`}
                              memberOptions={memberOptions}
                              unitOptions={unitOptions}
                              personIds={assignment?.personIds ?? []}
                              unitIds={assignment?.unitIds ?? []}
                              onChange={({ personIds, unitIds }) => {
                                updateAssignment(row.path, { personIds, unitIds });
                              }}
                            />
                          </div>
                          <div className="field-block">
                            <span className="field-label">Skills needed</span>
                            <SearchMultiSelect
                              className="bulk-task-preview-select"
                              placeholder="Search skills…"
                              aria-label={`Skills for ${row.name}`}
                              options={skillOptions}
                              value={assignment?.skillIds ?? []}
                              onChange={(skillIds) => {
                                updateAssignment(row.path, { skillIds });
                              }}
                            />
                          </div>
                          <div className="field-block">
                            <span className="field-label">How long</span>
                            <div className="choice-chips" role="radiogroup" aria-label={`Duration for ${row.name}`}>
                              {DURATION_CHOICES.map((hours) => {
                                const on = (assignment?.duration ?? DEFAULT_OUTLINE_DURATION) === hours;
                                return (
                                  <button
                                    key={hours}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    className={on ? "group-chip is-on" : "group-chip"}
                                    onClick={() => updateAssignment(row.path, { duration: hours })}
                                  >
                                    {durationChoiceLabel(hours)}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="field-block">
                            <span className="field-label">Priority</span>
                            <div className="choice-chips" role="radiogroup" aria-label={`Priority for ${row.name}`}>
                              {PRIORITY_CHOICES.map((choice) => {
                                const on =
                                  priorityLabel(assignment?.priority ?? DEFAULT_OUTLINE_PRIORITY) === choice.label;
                                return (
                                  <button
                                    key={choice.label}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    className={on ? "group-chip is-on" : "group-chip"}
                                    onClick={() => updateAssignment(row.path, { priority: choice.value })}
                                  >
                                    {choice.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          {row.depth > 0 ? (
                            <p className="field-help">With no units set, it uses the units of the task above it.</p>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {error ? <p className="field-error">{error}</p> : null}

        <div className="sheet-actions">
          {text.trim() ? (
            <div className="sheet-actions-start">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setText("");
                  setAssignments({});
                  clearDraft();
                }}
              >
                Clear
              </button>
            </div>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={handleClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={taskCount === 0 || loading}>
            {loading
              ? "Adding…"
              : taskCount === 0
                ? "Add tasks"
                : taskCount === 1
                  ? "Add 1 task"
                  : `Add ${taskCount} tasks`}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
