"use client";

import Link from "next/link";
import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useMemo, useState } from "react";
import { Dropdown } from "semantic-ui-react";
import { QUERY_MY_WORK } from "@/lib/client/queries";
import { REMOVE_USER_TASK, SET_TASK_STATUS } from "@/lib/client/mutations";
import { useCompassContext } from "@/lib/client/CompassContext";
import { UPDATE_RERENDER_MYTASKS } from "@/lib/client/actions";
import type { MyTaskStats, Task } from "@/lib/client/types";
import TaskModal from "@/components/TaskModal";
import TaskCard from "@/components/work/TaskCard";
import { useToast } from "@/components/work/Toast";
import { usePermissions } from "@/lib/client/usePermissions";
import { TASK_STATUS, isCompleteStatus, interpretedPriority } from "@/lib/taskStatus";

const REFETCH = ["MyWork", "MyCapacity", "OpenTasksAllGroups", "SuggestedTasks", "UnitBuckets", "UnassignedTasks"];

function sortOpen(a: Task, b: Task) {
  const progress = (t: Task) => (t.status === TASK_STATUS.inProgress ? 0 : 1);
  if (progress(a) !== progress(b)) {
    return progress(a) - progress(b);
  }
  const due = (t: Task) => (t.dueDate ? Date.parse(t.dueDate) : Number.POSITIVE_INFINITY);
  if (due(a) !== due(b)) {
    return due(a) - due(b);
  }
  return interpretedPriority(b) - interpretedPriority(a);
}

function praise(count: number) {
  if (count <= 1) {
    return "Nice one! First task done this week.";
  }
  if (count < 5) {
    return `Nice one! That's ${count} done this week.`;
  }
  return `Legend! ${count} tasks done this week.`;
}

/** groupSlug narrows the list to one organisation; null/undefined shows all. */
export default function MyTasks({ groupSlug = null }: { groupSlug?: string | null }) {
  const [state, dispatch] = useCompassContext();
  const toast = useToast();
  const { permissions } = usePermissions();
  const [showCompleted, setShowCompleted] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [activeTask, setActiveTask] = useState<string | null>(null);
  const [parentTask, setParentTask] = useState<Task | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);

  const { data, loading, refetch } = useQuery<{
    myTasks: Task[];
    myTaskStats: MyTaskStats;
  }>(QUERY_MY_WORK, { variables: { includeCompleted: showCompleted } });
  const [setTaskStatus] = useMutation(SET_TASK_STATUS, { refetchQueries: REFETCH });
  const [handBack] = useMutation(REMOVE_USER_TASK, { refetchQueries: REFETCH });

  useEffect(() => {
    if (state.reRenderMyTasks) {
      void refetch();
      dispatch({ type: UPDATE_RERENDER_MYTASKS, payload: false });
    }
  }, [state.reRenderMyTasks, refetch, dispatch]);

  const stats = data?.myTaskStats;
  const all = useMemo(
    () =>
      (data?.myTasks ?? []).filter(
        (task) => !task.isStub && (!groupSlug || task.group?.slug === groupSlug),
      ),
    [data, groupSlug],
  );
  const open = useMemo(
    () => all.filter((task) => !isCompleteStatus(task.status)).sort(sortOpen),
    [all],
  );
  const done = useMemo(
    () =>
      all
        .filter((task) => isCompleteStatus(task.status))
        .sort((a, b) => Date.parse(b.completedAt ?? "0") - Date.parse(a.completedAt ?? "0")),
    [all],
  );
  const multiGroup = new Set(all.map((task) => task.group?._id)).size > 1;

  const complete = (task: Task) => {
    const previous = task.status ?? TASK_STATUS.toDo;
    setCompletingId(task._id);
    // Let the tick animation play before the card leaves the list.
    setTimeout(() => {
      void setTaskStatus({
        variables: { taskId: task._id, status: TASK_STATUS.complete },
      })
        .then((result) => {
          if (result.errors?.length) {
            throw result.errors[0];
          }
          toast({
            message: praise((stats?.completedLast7Days ?? 0) + 1),
            celebrate: true,
            actionLabel: "Undo",
            onAction: () =>
              void setTaskStatus({ variables: { taskId: task._id, status: previous } }),
          });
        })
        .catch(() => toast({ message: "Couldn't update that task. Try again." }))
        .finally(() => setCompletingId(null));
    }, 450);
  };

  const reopen = (task: Task) =>
    void setTaskStatus({ variables: { taskId: task._id, status: TASK_STATUS.toDo } });

  const giveBack = (task: Task) =>
    void handBack({ variables: { taskId: task._id } }).then((result) => {
      if (result.errors?.length) {
        toast({ message: "Couldn't hand that task back. Try again." });
        return;
      }
      toast({ message: `Handed back "${task.name}". It's back in the pool.` });
    });

  const openTask = (task: Task) => {
    setParentTask(null);
    setActiveTask(task._id);
    setShowTaskModal(true);
  };

  return (
    <section className="work-panel">
      <header className="work-panel-head">
        <h2>My tasks</h2>
        {stats ? (
          <span className="work-chip" title={`${stats.completedTotal} completed in total`}>
            {stats.completedLast7Days} done this week
          </span>
        ) : null}
      </header>

      {stats?.overCapacity ? (
        <div className="capacity-banner" role="alert">
          <strong>
            You&apos;ve taken on {stats.openCount} task{stats.openCount === 1 ? "" : "s"}, but
            your availability is {stats.availability}.
          </strong>
          <span>
            Hand one back, or <Link href="/tasks#availability">update your availability</Link>,
            so nothing gets stuck.
          </span>
        </div>
      ) : null}

      {loading && !data ? (
        <div className="task-skeletons" aria-label="Loading tasks">
          <span />
          <span />
          <span />
        </div>
      ) : open.length === 0 ? (
        <div className="work-empty">
          <strong>Nothing on your plate.</strong>
          <span>Pick something up from the list below.</span>
        </div>
      ) : (
        <div className="task-cards">
          {open.map((task) => (
            <TaskCard
              key={task._id}
              task={task}
              showGroup={multiGroup}
              completing={completingId === task._id}
              onToggleComplete={completingId ? undefined : complete}
              onOpen={openTask}
              actions={
                <Dropdown
                  icon="ellipsis horizontal"
                  className="task-more"
                  pointing="top right"
                  aria-label="More actions"
                >
                  <Dropdown.Menu>
                    {task.status !== TASK_STATUS.inProgress ? (
                      <Dropdown.Item
                        icon="play"
                        text="Start working on it"
                        onClick={() =>
                          void setTaskStatus({
                            variables: { taskId: task._id, status: TASK_STATUS.inProgress },
                          })
                        }
                      />
                    ) : null}
                    <Dropdown.Item icon="info circle" text="Details" onClick={() => openTask(task)} />
                    <Dropdown.Item icon="undo" text="Hand back" onClick={() => giveBack(task)} />
                  </Dropdown.Menu>
                </Dropdown>
              }
            />
          ))}
        </div>
      )}

      <button
        type="button"
        className="work-toggle"
        aria-expanded={showCompleted}
        onClick={() => setShowCompleted((value) => !value)}
      >
        {showCompleted ? "Hide completed" : "Show completed"}
      </button>
      {showCompleted ? (
        done.length === 0 ? (
          <p className="work-muted">No completed tasks yet.</p>
        ) : (
          <div className="task-cards">
            {done.map((task) => (
              <TaskCard
                key={task._id}
                task={task}
                showGroup={multiGroup}
                onToggleComplete={reopen}
                onOpen={openTask}
              />
            ))}
          </div>
        )
      ) : null}

      {showTaskModal ? (
        <TaskModal
          activeTask={activeTask}
          parentTask={parentTask}
          showTaskModal={showTaskModal}
          setShowTaskModal={setShowTaskModal}
          onSaved={() => void refetch()}
          onCreateSubtask={
            permissions.canManageTasks
              ? (parent) => {
                  setActiveTask(null);
                  setParentTask(parent);
                }
              : undefined
          }
        />
      ) : null}
    </section>
  );
}
