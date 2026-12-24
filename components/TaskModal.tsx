"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useMemo, useState } from "react";
import { Form, FormField, Icon, Modal } from "semantic-ui-react";
import {
  QUERY_ME_TASKS,
  QUERY_ME_TIME,
  QUERY_MEMBERS,
  QUERY_SINGLE_TASK,
  QUERY_TASKS,
  QUERY_UNIT_BUCKETS,
  QUERY_UNITS,
  QUERY_UNASSIGNED_TASKS,
} from "@/lib/client/queries";
import {
  ADD_TASK,
  ASSIGN_USER_TASK,
  DELETE_TASK,
  REMOVE_USER_TASK,
  SET_TASK_STATUS,
  UPDATE_TASK,
} from "@/lib/client/mutations";
import type { Member, Skill, Task, UnitSummary } from "@/lib/client/types";
import { isCompleteStatus, TASK_STATUS, TASK_STATUS_OPTIONS } from "@/lib/taskStatus";
import { usePermissions } from "@/lib/client/usePermissions";
import { DURATION_CHOICES, PRIORITY_CHOICES, priorityLabel } from "@/lib/client/taskChoices";
import ConfirmDialog from "@/components/ConfirmDialog";
import TaskProgressLog from "@/components/TaskProgressLog";
import FollowTaskButton from "@/components/FollowTaskButton";
import PeopleUnitsSelect from "@/components/PeopleUnitsSelect";
import SkillPicker from "@/components/SkillPicker";
import { Avatar } from "@/components/ui/Panel";
import { useToast } from "@/components/work/Toast";

const STATUS_PILL: Record<string, { text: string; tone: string }> = {
  complete: { text: "Done", tone: "pill-ok" },
  inProgress: { text: "In progress", tone: "pill-brand" },
  toDo: { text: "To do", tone: "pill-muted" },
  wishlist: { text: "Wishlist", tone: "pill-accent" },
};

function hoursLabel(value?: number | null) {
  const hours = Number(value ?? 0);
  if (!hours) {
    return "Not set";
  }
  if (hours < 1) {
    return `${Math.round(hours * 60)} min`;
  }
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

function dueText(value?: string | null) {
  if (!value) {
    return "No due date";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "No due date"
    : date.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** yyyy-mm-dd for <input type="date">, from whatever the API stored. */
function dateInputValue(value?: string | null) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function memberLabel(member: Pick<Member, "displayName" | "firstName" | "lastName" | "preferredName" | "scoutName">) {
  return (
    member.displayName?.trim() ||
    member.preferredName?.trim() ||
    member.scoutName?.trim() ||
    [member.firstName, member.lastName].filter(Boolean).join(" ").trim() ||
    "Unnamed member"
  );
}

const emptyTask: Task = {
  _id: "",
  name: "",
  description: "",
  duration: 2,
  priority: 5,
  status: "toDo",
  dueDate: "",
  requiredSkills: [],
  responsible: [],
  units: [],
  createdBy: { _id: "", displayName: "" },
  parentTaskId: null,
  parent: null,
  descendantCount: 0,
};

type Props = {
  activeTask: string | null;
  parentTask?: Task | null;
  showTaskModal: boolean;
  setShowTaskModal: (open: boolean) => void;
  onSaved?: () => void;
  onCreateSubtask?: (parent: Task) => void;
};

export default function TaskModal({
  activeTask,
  parentTask = null,
  showTaskModal,
  setShowTaskModal,
  onSaved,
  onCreateSubtask,
}: Props) {
  const isCreateMode = !activeTask;
  const isSubtaskCreate = isCreateMode && Boolean(parentTask);
  const [taskData, setTaskData] = useState<Task>(emptyTask);
  const [deleteCheckOpen, setDeleteCheckOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { permissions } = usePermissions();
  const toast = useToast();
  const { data: meData } = useQuery<{ me: { _id: string } }>(QUERY_ME_TIME, { skip: !showTaskModal });

  const { data } = useQuery<{ singleTask: Task }>(QUERY_SINGLE_TASK, {
    variables: { taskId: activeTask },
    skip: !activeTask,
  });
  const { data: membersData } = useQuery<{ members: Member[] }>(QUERY_MEMBERS, {
    skip: !showTaskModal,
  });
  const { data: unitsData } = useQuery<{ units: UnitSummary[] }>(QUERY_UNITS, {
    skip: !showTaskModal,
  });

  useEffect(() => {
    setEditing(false);
  }, [activeTask]);

  useEffect(() => {
    if (isCreateMode) {
      setTaskData({
        ...emptyTask,
        parentTaskId: parentTask?._id ?? null,
        parent: parentTask
          ? { _id: parentTask._id, name: parentTask.name }
          : null,
        units: parentTask?.units ?? [],
      });
    } else if (data?.singleTask) {
      setTaskData(data.singleTask);
    }
  }, [data, isCreateMode, parentTask]);

  const memberOptions = useMemo(() => {
    const members = membersData?.members ?? [];
    const options = members.map((member) => ({
      key: member._id,
      value: member._id,
      text: memberLabel(member),
    }));
    for (const person of taskData.responsible ?? []) {
      if (person._id && !options.some((option) => option.value === person._id)) {
        options.unshift({
          key: person._id,
          value: person._id,
          text: person.displayName?.trim() || "Current responsible",
        });
      }
    }
    return options;
  }, [membersData?.members, taskData.responsible]);

  const unitOptions = useMemo(() => {
    const list = unitsData?.units ?? [];
    const options = list.map((unit) => ({
      key: unit._id,
      value: unit._id,
      text: unit.name,
    }));
    for (const unit of taskData.units ?? []) {
      if (unit._id && !options.some((option) => option.value === unit._id)) {
        options.unshift({
          key: unit._id,
          value: unit._id,
          text: unit.name || "Current unit",
        });
      }
    }
    return options;
  }, [unitsData?.units, taskData.units]);

  const refetchQueries = [
    { query: QUERY_TASKS },
    { query: QUERY_UNIT_BUCKETS },
    { query: QUERY_UNASSIGNED_TASKS },
    { query: QUERY_ME_TASKS },
  ];

  const workRefetch = ["MyWork", "MyCapacity", "OpenTasksAllGroups", "UnitBuckets", "UnassignedTasks", "SingleTask"];
  const [removeUserFromTask] = useMutation(REMOVE_USER_TASK, { refetchQueries: workRefetch });
  const [assignUserTask] = useMutation(ASSIGN_USER_TASK, { refetchQueries: workRefetch });
  const [setTaskStatus] = useMutation(SET_TASK_STATUS, { refetchQueries: workRefetch });
  const [addTask] = useMutation(ADD_TASK, { refetchQueries });
  const [updateTask] = useMutation(UPDATE_TASK, { refetchQueries });
  const [deleteTask] = useMutation(DELETE_TASK, { refetchQueries });

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setTaskData({ ...taskData, [name]: value });
  };

  const canManage = Boolean(permissions.canManageTasks) || isCreateMode;

  const handleClose = () => setShowTaskModal(false);

  const handleSkillsChange = (skills: Skill[]) => {
    setTaskData({ ...taskData, requiredSkills: skills });
  };

  const me = meData?.me?._id;
  const people = taskData.responsible ?? [];
  const mine = Boolean(me && people.some((person) => person._id === me));
  const done = isCompleteStatus(taskData.status);
  const status = STATUS_PILL[taskData.status ?? "toDo"] ?? STATUS_PILL.toDo;
  const showForm = isCreateMode || editing;

  const run = (action: Promise<unknown>, message: string, celebrate = false, close = false) => {
    setBusy(true);
    void action
      .then(() => {
        toast({ message, celebrate });
        onSaved?.();
        if (close) {
          setShowTaskModal(false);
        }
      })
      .catch(() => toast({ message: "That didn't work. Try again?" }))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      centered={false}
      open={showTaskModal}
      onClose={handleClose}
      aria-labelledby="task-sheet-title"
      size="small"
      className="task-sheet"
    >
      <header className="sheet-head">
        <div>
          {!showForm && taskData.parent?.name ? (
            <span className="sheet-crumb">{taskData.parent.name}</span>
          ) : null}
          <h2 id="task-sheet-title">
            {isCreateMode
              ? isSubtaskCreate
                ? "New subtask"
                : "New task"
              : editing
                ? "Edit task"
                : taskData.name || "Task"}
          </h2>
          {!showForm ? (
            <div className="agenda-meta">
              <span className={`pill ${status.tone}`}>{status.text}</span>
              {taskData.origin === "report" ? <span className="task-tag">Reported</span> : null}
            </div>
          ) : null}
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={handleClose}>
          <Icon name="close" />
        </button>
      </header>

      <div className="sheet-body">
        {showForm ? (
          <Form
            className="task-form"
            onSubmit={(event) => {
              event.preventDefault();
              const variables = {
                name: taskData.name,
                description: taskData.description,
                duration: parseFloat(String(taskData.duration ?? 0)),
                priority: parseInt(String(taskData.priority ?? 0), 10),
                status: taskData.status,
                dueDate: taskData.dueDate || undefined,
                requiredSkills: (taskData.requiredSkills ?? []).map((skill) => ({
                  _id: skill._id || undefined,
                  name: skill.name,
                  parentId: skill.parentId || undefined,
                })),
                responsible: (taskData.responsible ?? [])
                  .filter((person) => person._id)
                  .map((person) => ({ _id: person._id })),
                units: (taskData.units ?? [])
                  .filter((unit) => unit._id)
                  .map((unit) => ({ _id: unit._id })),
                ...(isCreateMode && taskData.parentTaskId
                  ? { parentTaskId: taskData.parentTaskId }
                  : {}),
              };
              if (isCreateMode) {
                void addTask({ variables: { taskData: variables } }).then(() => {
                  setShowTaskModal(false);
                  toast({ message: `Added "${taskData.name}".` });
                  onSaved?.();
                });
              } else {
                void updateTask({
                  variables: { taskId: taskData._id, taskData: variables },
                }).then(() => {
                  setEditing(false);
                  toast({ message: "Changes saved." });
                  onSaved?.();
                });
              }
            }}
          >
            <FormField>
              <label htmlFor="task-name">{isSubtaskCreate ? "Subtask" : "Task"}</label>
              <input
                id="task-name"
                className="task-title-input"
                name="name"
                placeholder="What needs doing?"
                value={taskData.name ?? ""}
                onChange={handleInputChange}
                disabled={!canManage}
                required
                autoFocus={isCreateMode}
              />
            </FormField>
            <FormField>
              <label htmlFor="task-description">Details</label>
              <textarea
                id="task-description"
                name="description"
                rows={3}
                placeholder="Anything people should know: where, what to bring, who to ask."
                value={taskData.description ?? ""}
                onChange={(event) => setTaskData({ ...taskData, description: event.target.value })}
                disabled={!canManage}
              />
            </FormField>
            <div className="form-grid">
              <FormField>
                <label htmlFor="task-status">Status</label>
                <select
                  id="task-status"
                  className="text-input"
                  value={taskData.status ?? "toDo"}
                  onChange={(event) => setTaskData({ ...taskData, status: event.target.value })}
                >
                  {TASK_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.text}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField>
                <label htmlFor="task-due">Due</label>
                <input
                  id="task-due"
                  type="date"
                  className="text-input"
                  value={dateInputValue(taskData.dueDate)}
                  onChange={(event) =>
                    setTaskData({
                      ...taskData,
                      dueDate: event.target.value ? new Date(`${event.target.value}T17:00:00`).toISOString() : "",
                    })
                  }
                  disabled={!canManage}
                />
              </FormField>
            </div>
            <FormField>
              <label>How long will it take?</label>
              <div className="choice-chips" role="radiogroup" aria-label="Duration">
                {DURATION_CHOICES.map((hours) => (
                  <button
                    key={hours}
                    type="button"
                    role="radio"
                    aria-checked={Number(taskData.duration) === hours}
                    className={Number(taskData.duration) === hours ? "group-chip is-on" : "group-chip"}
                    disabled={!canManage}
                    onClick={() => setTaskData({ ...taskData, duration: hours })}
                  >
                    {hours < 1 ? "30 min" : hours === 1 ? "1 hr" : `${hours} hrs`}
                  </button>
                ))}
              </div>
            </FormField>
            <FormField>
              <label>Priority</label>
              <div className="choice-chips" role="radiogroup" aria-label="Priority">
                {PRIORITY_CHOICES.map((choice) => {
                  const on = priorityLabel(taskData.priority) === choice.label;
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={on ? "group-chip is-on" : "group-chip"}
                      disabled={!canManage}
                      onClick={() => setTaskData({ ...taskData, priority: choice.value })}
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </div>
            </FormField>
            <FormField>
              <label>Skills needed</label>
              <SkillPicker
                mode="task"
                selectedIds={(taskData.requiredSkills ?? []).map((s) => s._id)}
                onChange={handleSkillsChange}
                disabled={!canManage}
                allowCreate={canManage}
              />
            </FormField>
            <FormField>
              <label>Who&apos;s on it</label>
              <PeopleUnitsSelect
                placeholder="Search members or units…"
                memberOptions={memberOptions}
                unitOptions={unitOptions}
                personIds={(taskData.responsible ?? [])
                  .map((person) => person._id)
                  .filter(Boolean)}
                unitIds={(taskData.units ?? [])
                  .map((unit) => unit._id)
                  .filter((id): id is string => Boolean(id))}
                disabled={!canManage}
                onChange={({ personIds, unitIds }) => {
                  setTaskData({
                    ...taskData,
                    responsible: personIds.map((memberId) => {
                      const selected = memberOptions.find(
                        (option) => option.value === memberId,
                      );
                      const existing = (taskData.responsible ?? []).find(
                        (person) => person._id === memberId,
                      );
                      return {
                        _id: memberId,
                        displayName:
                          selected?.text ?? existing?.displayName ?? "",
                      };
                    }),
                    units: unitIds.map((unitId) => {
                      const selected = unitOptions.find(
                        (option) => option.value === unitId,
                      );
                      const existing = (taskData.units ?? []).find(
                        (unit) => unit._id === unitId,
                      );
                      return {
                        _id: unitId,
                        name: selected?.text ?? existing?.name ?? "",
                      };
                    }),
                  });
                }}
              />
            </FormField>
            {taskData.parent?.name || isSubtaskCreate ? (
              <p className="work-muted">
                Part of <b>{taskData.parent?.name || parentTask?.name || "another task"}</b>
              </p>
            ) : null}
            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => (isCreateMode ? handleClose() : setEditing(false))}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={!taskData.name?.trim()}>
                {isCreateMode ? (isSubtaskCreate ? "Add subtask" : "Add task") : "Save"}
              </button>
            </div>
          </Form>
        ) : (
          <>
            {taskData.description ? (
              <p className="event-description">{taskData.description}</p>
            ) : (
              <p className="work-muted">No extra details.</p>
            )}

            <dl className="fact-list">
              <div>
                <dt>
                  <Icon name="calendar outline" /> Due
                </dt>
                <dd>{dueText(taskData.dueDate)}</dd>
              </div>
              <div>
                <dt>
                  <Icon name="clock outline" /> Takes
                </dt>
                <dd>{hoursLabel(taskData.duration)}</dd>
              </div>
              <div>
                <dt>
                  <Icon name="flag outline" /> Priority
                </dt>
                <dd>{priorityLabel(taskData.priority)}</dd>
              </div>
              <div>
                <dt>
                  <Icon name="user outline" /> Who
                </dt>
                <dd>
                  {people.length ? (
                    <span className="people-inline">
                      {people.map((person) => (
                        <span key={person._id}>
                          <Avatar name={person.displayName ?? "?"} size="sm" />
                          {person._id === me ? "You" : person.displayName}
                        </span>
                      ))}
                    </span>
                  ) : (
                    "Nobody yet"
                  )}
                </dd>
              </div>
              {(taskData.units ?? []).length ? (
                <div>
                  <dt>
                    <Icon name="users" /> Unit
                  </dt>
                  <dd>{(taskData.units ?? []).map((unit) => unit.name).join(", ")}</dd>
                </div>
              ) : null}
              {(taskData.requiredSkills ?? []).length ? (
                <div>
                  <dt>
                    <Icon name="wrench" /> Skills
                  </dt>
                  <dd>
                    <span className="chip-list">
                      {(taskData.requiredSkills ?? []).map((skill) => (
                        <span key={skill._id || skill.name} className={skill.isActiveForUser ? "skill-chip" : "pill pill-muted"}>
                          {skill.name}
                        </span>
                      ))}
                    </span>
                  </dd>
                </div>
              ) : null}
              {(taskData.descendantCount ?? 0) > 0 ? (
                <div>
                  <dt>
                    <Icon name="sitemap" /> Subtasks
                  </dt>
                  <dd>{taskData.descendantCount}</dd>
                </div>
              ) : null}
            </dl>
            <div className="sheet-foot-row">
              {taskData.createdBy?.displayName ? (
                <p className="sheet-foot-note">Added by {taskData.createdBy.displayName}</p>
              ) : (
                <span />
              )}
              {taskData._id && !taskData.isStub && me ? <FollowTaskButton taskId={taskData._id} /> : null}
            </div>
            {taskData._id && !taskData.isStub ? (
              <TaskProgressLog taskId={taskData._id} done={done} meId={me} />
            ) : null}

            <div className="sheet-actions">
              {canManage ? (
                <div className="sheet-actions-start">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
                    <Icon name="pencil" /> Edit
                  </button>
                  {onCreateSubtask ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCreateSubtask(taskData)}>
                      <Icon name="plus" /> Subtask
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="Delete task"
                    title="Delete task"
                    onClick={() => setDeleteCheckOpen(true)}
                  >
                    <Icon name="trash alternate outline" />
                  </button>
                </div>
              ) : null}
              {mine && !done ? (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() =>
                      run(
                        removeUserFromTask({ variables: { taskId: taskData._id } }),
                        "Handed back. Someone else can pick it up.",
                        false,
                        true,
                      )
                    }
                  >
                    Hand back
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() =>
                      run(
                        setTaskStatus({ variables: { taskId: taskData._id, status: TASK_STATUS.complete } }),
                        `Nice work! "${taskData.name}" is done.`,
                        true,
                        true,
                      )
                    }
                  >
                    <Icon name="check" /> Mark done
                  </button>
                </>
              ) : null}
              {!mine && !done && me ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() =>
                    run(
                      assignUserTask({ variables: { taskId: taskData._id } }),
                      `"${taskData.name}" is yours. Thanks for pitching in!`,
                      true,
                    )
                  }
                >
                  Pick up
                </button>
              ) : null}
            </div>
          </>
        )}
      </div>
      <ConfirmDialog
        open={deleteCheckOpen}
        header="Confirm Delete"
        message={
          (taskData.descendantCount ?? 0) > 0
            ? `Are you sure you want to delete "${taskData.name}" and its ${taskData.descendantCount} nested task${taskData.descendantCount === 1 ? "" : "s"}?`
            : `Are you sure you want to delete the ${taskData.name} task?`
        }
        onCancel={() => setDeleteCheckOpen(false)}
        onConfirm={() => {
          void deleteTask({ variables: { taskId: taskData._id } }).then(() => onSaved?.());
          setDeleteCheckOpen(false);
          setShowTaskModal(false);
        }}
      />
    </Modal>
  );
}
