"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_ME_TIME, QUERY_MY_WORK, QUERY_UNIT_BUCKETS, QUERY_UNASSIGNED_TASKS } from "@/lib/client/queries";
import { ASSIGN_USER_TASK, SET_TASK_STATUS, SET_TASK_UNITS } from "@/lib/client/mutations";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useToast } from "@/components/work/Toast";
import type { Task, UnitBucket } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import TaskKanban from "@/components/TaskKanban";
import TaskList from "@/components/TaskList";
import BulkTaskModal from "@/components/BulkTaskModal";
import TaskModal from "@/components/TaskModal";
import { isCompleteStatus, isWishlistStatus, TASK_STATUS } from "@/lib/taskStatus";
import { filterTaskForest, taskForestHasVisible } from "@/lib/client/taskTree";
import { getTaskDragId } from "@/lib/client/taskDrag";

const SHOW_EMPTY_BUCKETS_KEY = "all-tasks-show-empty-buckets";
const HIDE_WISHLIST_KEY = "all-tasks-hide-wishlist";
const HIDE_COMPLETED_KEY = "all-tasks-hide-completed";
const LEGACY_HIDE_WISHLIST_KEY = "suggested-hide-wishlist";
const VIEW_KEY = "tasks-bucket-view";
type BucketView = "list" | "kanban";
const UNASSIGNED_KEY = "__unassigned__";

function bucketKey(unitId: string | null): string {
  return unitId ?? UNASSIGNED_KEY;
}

function taskBelongsToBucket(task: Task, unitId: string | null): boolean {
  const ids = (task.units ?? []).map((unit) => unit._id);
  if (unitId == null) {
    return ids.length === 0;
  }
  return ids.includes(unitId);
}

function findTaskInBuckets(
  taskId: string,
  buckets: UnitBucket[],
  unassigned: Task[],
): Task | undefined {
  for (const bucket of buckets) {
    const found = bucket.tasks.find((task) => task._id === taskId);
    if (found) {
      return found;
    }
  }
  return unassigned.find((task) => task._id === taskId);
}


function TaskBucketTable({
  tasks,
  hideWishlist,
  hideCompleted,
  onOpen,
  onComplete,
  onAddSubtask,
  dropHint,
  canDrag,
  onTaskDragStart,
  onTaskDragEnd,
  onTaskDrop,
}: {
  tasks: Task[];
  hideWishlist: boolean;
  hideCompleted: boolean;
  onOpen: (taskId: string) => void;
  onComplete: (taskId: string) => void;
  onAddSubtask?: (task: Task) => void;
  dropHint?: boolean;
  canDrag?: boolean;
  onTaskDragStart?: (taskId: string) => void;
  onTaskDragEnd?: () => void;
  onTaskDrop?: (taskId: string) => void;
}) {
  if (tasks.length === 0) {
    return (
      <p className="task-rows-empty">{dropHint ? "Drop a task here." : "Nothing here yet."}</p>
    );
  }

  return (
    <TaskList
      tasks={tasks}
      hideWishlist={hideWishlist}
      hideCompleted={hideCompleted}
      onOpen={(task) => onOpen(task._id)}
      onComplete={(task) => onComplete(task._id)}
      onAddSubtask={onAddSubtask}
      canDrag={canDrag}
      onTaskDragStart={onTaskDragStart}
      onTaskDragEnd={onTaskDragEnd}
      onTaskDrop={onTaskDrop}
    />
  );
}

function TaskBucketSection({
  label,
  count,
  unitId,
  dropActive,
  canDrop,
  onDragOverBucket,
  onDragLeaveBucket,
  onDropTask,
  children,
}: {
  label: string;
  count: number;
  unitId: string | null;
  dropActive: boolean;
  canDrop: boolean;
  onDragOverBucket: (unitId: string | null) => void;
  onDragLeaveBucket: (unitId: string | null) => void;
  onDropTask: (unitId: string | null, event: DragEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <section
      className={dropActive ? "task-group is-drop-target" : "task-group"}
      onDragOver={
        canDrop
          ? (event: DragEvent<HTMLElement>) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              onDragOverBucket(unitId);
            }
          : undefined
      }
      onDragLeave={
        canDrop
          ? (event: DragEvent<HTMLElement>) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                onDragLeaveBucket(unitId);
              }
            }
          : undefined
      }
      onDrop={
        canDrop
          ? (event: DragEvent<HTMLElement>) => {
              event.preventDefault();
              onDropTask(unitId, event);
            }
          : undefined
      }
    >
      <header className="task-group-head">
        <h3>{label}</h3>
        <span className="task-group-count">{count}</span>
      </header>
      {children}
    </section>
  );
}

export default function AllTasks() {
  const { permissions } = usePermissions();
  const canViewAll = Boolean(permissions.canViewAllUnitBuckets);
  const { data, loading, refetch } = useQuery<{ unitBuckets: UnitBucket[] }>(
    QUERY_UNIT_BUCKETS,
  );
  const { data: unassignedData, refetch: refetchUnassigned } = useQuery<{
    unassignedTasks: Task[];
  }>(QUERY_UNASSIGNED_TASKS, { skip: !canViewAll });
  const [setTaskStatus] = useMutation(SET_TASK_STATUS);
  const [setTaskUnits] = useMutation(SET_TASK_UNITS);
  const [assignUserTask] = useMutation(ASSIGN_USER_TASK, {
    refetchQueries: ["MyWork", "MyCapacity", "OpenTasksAllGroups", "UnitBuckets", "UnassignedTasks"],
  });
  const { data: meData } = useQuery<{ me: { _id: string } }>(QUERY_ME_TIME);
  // Same variables as My tasks, so this reuses its cached result.
  const { data: myWorkData } = useQuery<{ myTasks: Task[] }>(QUERY_MY_WORK, {
    variables: { includeCompleted: false },
  });
  const toast = useToast();
  const [pickUpTask, setPickUpTask] = useState<Task | null>(null);
  const [activeTask, setActiveTask] = useState<string | null>(null);
  const [parentTask, setParentTask] = useState<Task | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showEmptyBuckets, setShowEmptyBuckets] = useState(false);
  const [hideWishlist, setHideWishlist] = useState(true);
  const [hideCompleted, setHideCompleted] = useState(true);
  const [view, setView] = useState<BucketView>("list");
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropBucketId, setDropBucketId] = useState<string | null>(null);

  const canMoveBuckets = Boolean(permissions.canManageTasks);
  const isDragging = dragTaskId != null;
  const buckets = data?.unitBuckets ?? [];
  const unassigned = unassignedData?.unassignedTasks ?? [];
  const bucketVisible = (tasks: Task[]) =>
    hideWishlist || hideCompleted
      ? filterTaskForest(tasks, (task) => {
          if (hideWishlist && isWishlistStatus(task.status)) {
            return false;
          }
          if (hideCompleted && isCompleteStatus(task.status)) {
            return false;
          }
          return true;
        })
      : tasks;
  const hasVisible = (tasks: Task[]) => taskForestHasVisible(bucketVisible(tasks));
  const visibleBuckets =
    showEmptyBuckets || isDragging
      ? buckets
      : buckets.filter((bucket) => hasVisible(bucket.tasks));
  const showUnassigned =
    canViewAll && (showEmptyBuckets || isDragging || hasVisible(unassigned));
  const emptyBucketCount =
    buckets.filter((bucket) => !hasVisible(bucket.tasks)).length +
    (canViewAll && !hasVisible(unassigned) ? 1 : 0);
  const dragTask = dragTaskId
    ? findTaskInBuckets(dragTaskId, buckets, unassigned)
    : undefined;

  useEffect(() => {
    const storedEmpty = window.localStorage.getItem(SHOW_EMPTY_BUCKETS_KEY);
    if (storedEmpty === "true") {
      setShowEmptyBuckets(true);
    }
    const storedHide =
      window.localStorage.getItem(HIDE_WISHLIST_KEY) ??
      window.localStorage.getItem(LEGACY_HIDE_WISHLIST_KEY);
    if (storedHide === "false") {
      setHideWishlist(false);
    }
    const storedCompleted = window.localStorage.getItem(HIDE_COMPLETED_KEY);
    if (storedCompleted === "false") {
      setHideCompleted(false);
    }
    const storedView = window.localStorage.getItem(VIEW_KEY);
    if (storedView === "list" || storedView === "kanban") {
      setView(storedView);
    }
  }, []);

  const persistShowEmptyBuckets = (next: boolean) => {
    setShowEmptyBuckets(next);
    window.localStorage.setItem(SHOW_EMPTY_BUCKETS_KEY, String(next));
  };

  const persistHideWishlist = (next: boolean) => {
    setHideWishlist(next);
    window.localStorage.setItem(HIDE_WISHLIST_KEY, String(next));
  };

  const persistHideCompleted = (next: boolean) => {
    setHideCompleted(next);
    window.localStorage.setItem(HIDE_COMPLETED_KEY, String(next));
  };

  const persistView = (next: BucketView) => {
    setView(next);
    window.localStorage.setItem(VIEW_KEY, next);
  };

  const refresh = () => {
    void refetch();
    if (canViewAll) {
      void refetchUnassigned();
    }
  };

  const openTask = (taskId: string | null) => {
    setParentTask(null);
    setActiveTask(taskId);
    setShowTaskModal(true);
  };

  const openSubtask = (task: Task) => {
    setActiveTask(null);
    setParentTask(task);
    setShowTaskModal(true);
  };

  const changeTaskStatus = (taskId: string, status: string) => {
    void setTaskStatus({ variables: { taskId, status } }).then(() => refresh());
  };

  // Ticking someone else's task asks you to pick it up instead, so the work
  // is credited to whoever actually does it. Leaders can still close anything.
  const canCloseAnyTask = Boolean(permissions.canManageTasks || permissions.isPlatformAdmin);
  const completeTask = (taskId: string) => {
    const task = findTaskInBuckets(taskId, buckets, unassigned);
    const me = meData?.me?._id;
    const isMine =
      Boolean(me && task?.responsible?.some((person) => person._id === me)) ||
      Boolean(myWorkData?.myTasks?.some((mine) => mine._id === taskId));
    if (task && !isMine && !canCloseAnyTask) {
      setPickUpTask(task);
      return;
    }
    changeTaskStatus(taskId, TASK_STATUS.complete);
  };
  const handleStatusChange = (taskId: string, status: string) =>
    status === TASK_STATUS.complete ? completeTask(taskId) : changeTaskStatus(taskId, status);

  const confirmPickUp = () => {
    const task = pickUpTask;
    setPickUpTask(null);
    if (!task) {
      return;
    }
    assignUserTask({ variables: { taskId: task._id } })
      .then(() => {
        refresh();
        toast({ message: `"${task.name}" is yours. Tick it again when it's done.` });
      })
      .catch(() => toast({ message: "Couldn't pick that task up. Try again." }));
  };

  const clearDrag = () => {
    setDragTaskId(null);
    setDropBucketId(null);
  };

  const moveTaskToBucket = (taskId: string, unitId: string | null, status?: string) => {
    const task = findTaskInBuckets(taskId, buckets, unassigned);
    if (!task) {
      return;
    }
    const ops: Promise<unknown>[] = [];
    if (!taskBelongsToBucket(task, unitId)) {
      ops.push(
        setTaskUnits({
          variables: { taskId, unitIds: unitId ? [unitId] : [] },
        }),
      );
    }
    if (status && task.status !== status) {
      ops.push(setTaskStatus({ variables: { taskId, status } }));
    }
    if (ops.length === 0) {
      return;
    }
    void Promise.all(ops).then(() => refresh());
  };

  const handleBucketDrop = (unitId: string | null, event: DragEvent<HTMLElement>) => {
    setDropBucketId(null);
    const taskId = getTaskDragId(event.dataTransfer);
    if (!taskId) {
      return;
    }
    moveTaskToBucket(taskId, unitId);
  };

  if (loading || !data?.unitBuckets) {
    return (
      <section className="work-panel">
        <div className="task-skeletons">
          <span />
          <span />
          <span />
        </div>
      </section>
    );
  }
  const countVisible = (tasks: Task[]) =>
    bucketVisible(tasks).filter((task) => !task.isStub).length;

  const renderBucket = (tasks: Task[], unitId: string | null) =>
    view === "kanban" ? (
      <TaskKanban
        tasks={tasks}
        hideWishlist={hideWishlist}
        hideCompleted={hideCompleted}
        onOpen={openTask}
        onStatusChange={handleStatusChange}
        onMoveToBucket={
          canMoveBuckets
            ? (taskId, status) => moveTaskToBucket(taskId, unitId, status)
            : undefined
        }
        onTaskDragStart={canMoveBuckets ? setDragTaskId : undefined}
        onTaskDragEnd={clearDrag}
      />
    ) : (
      <TaskBucketTable
        tasks={tasks}
        hideWishlist={hideWishlist}
        hideCompleted={hideCompleted}
        onOpen={openTask}
        onComplete={completeTask}
        onAddSubtask={permissions.canManageTasks ? openSubtask : undefined}
        dropHint={isDragging}
        canDrag={canMoveBuckets}
        onTaskDragStart={setDragTaskId}
        onTaskDragEnd={clearDrag}
        onTaskDrop={(taskId) => moveTaskToBucket(taskId, unitId)}
      />
    );

  return (
    <>
      <section className="work-panel all-tasks">
        <header className="work-panel-head all-tasks-head">
          <h2>All tasks</h2>
          <div className="work-panel-action">
            <div className="seg-control" role="group" aria-label="Layout">
              <button
                type="button"
                className={view === "list" ? "is-active" : undefined}
                onClick={() => persistView("list")}
              >
                <Icon name="list" /> List
              </button>
              <button
                type="button"
                className={view === "kanban" ? "is-active" : undefined}
                onClick={() => persistView("kanban")}
              >
                <Icon name="columns" /> Board
              </button>
            </div>
            {permissions.canManageTasks ? (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowBulkModal(true)}>
                  Bulk add
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openTask(null)}>
                  <Icon name="plus" /> New task
                </button>
              </>
            ) : null}
          </div>
        </header>
        <div className="filter-chips" role="group" aria-label="Show">
          <span className="filter-chips-label">Show</span>
          <button
            type="button"
            className={hideCompleted ? "group-chip" : "group-chip is-on"}
            aria-pressed={!hideCompleted}
            onClick={() => persistHideCompleted(!hideCompleted)}
          >
            Completed
          </button>
          <button
            type="button"
            className={hideWishlist ? "group-chip" : "group-chip is-on"}
            aria-pressed={!hideWishlist}
            onClick={() => persistHideWishlist(!hideWishlist)}
          >
            Wishlist
          </button>
          {emptyBucketCount > 0 || showEmptyBuckets ? (
            <button
              type="button"
              className={showEmptyBuckets ? "group-chip is-on" : "group-chip"}
              aria-pressed={showEmptyBuckets}
              onClick={() => persistShowEmptyBuckets(!showEmptyBuckets)}
            >
              Empty units
            </button>
          ) : null}
        </div>
      {buckets.length === 0 && !canViewAll ? (
        <p className="work-muted">
          You&apos;re not in a unit yet, so there are no unit tasks to show.
        </p>
      ) : null}
      {visibleBuckets.map((bucket) => (
        <TaskBucketSection
          key={bucket.unit._id}
          label={bucket.unit.name}
          count={countVisible(bucket.tasks)}
          unitId={bucket.unit._id}
          dropActive={
            dropBucketId === bucketKey(bucket.unit._id) &&
            Boolean(dragTask && !taskBelongsToBucket(dragTask, bucket.unit._id))
          }
          canDrop={canMoveBuckets}
          onDragOverBucket={(unitId) => setDropBucketId(bucketKey(unitId))}
          onDragLeaveBucket={(unitId) =>
            setDropBucketId((current) => (current === bucketKey(unitId) ? null : current))
          }
          onDropTask={handleBucketDrop}
        >
          {renderBucket(bucket.tasks, bucket.unit._id)}
        </TaskBucketSection>
      ))}

      {showUnassigned ? (
        <TaskBucketSection
          label="No unit"
          count={countVisible(unassigned)}
          unitId={null}
          dropActive={
            dropBucketId === UNASSIGNED_KEY &&
            Boolean(dragTask && !taskBelongsToBucket(dragTask, null))
          }
          canDrop={canMoveBuckets}
          onDragOverBucket={(unitId) => setDropBucketId(bucketKey(unitId))}
          onDragLeaveBucket={(unitId) =>
            setDropBucketId((current) => (current === bucketKey(unitId) ? null : current))
          }
          onDropTask={handleBucketDrop}
        >
          {renderBucket(unassigned, null)}
        </TaskBucketSection>
      ) : null}
      </section>

      {showTaskModal ? (
        <TaskModal
          activeTask={activeTask}
          parentTask={parentTask}
          showTaskModal={showTaskModal}
          setShowTaskModal={setShowTaskModal}
          onSaved={refresh}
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

      {showBulkModal ? (
        <BulkTaskModal
          open={showBulkModal}
          onClose={() => setShowBulkModal(false)}
          onSaved={refresh}
        />
      ) : null}

      <ConfirmDialog
        open={pickUpTask != null}
        header="Pick up this task?"
        message={`"${pickUpTask?.name ?? ""}" isn't assigned to you yet. Pick it up so it's yours, then tick it when it's done.`}
        confirmText="Pick up"
        cancelText="Not now"
        negative={false}
        onConfirm={confirmPickUp}
        onCancel={() => setPickUpTask(null)}
      />
    </>
  );
}
