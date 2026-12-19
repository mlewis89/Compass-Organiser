"use client";

import { useMemo, useState, type DragEvent } from "react";
import { Icon } from "semantic-ui-react";
import type { Task } from "@/lib/client/types";
import { buildTaskTree, filterTaskForest, type TaskTreeNode } from "@/lib/client/taskTree";
import { isCompleteStatus, isWishlistStatus } from "@/lib/taskStatus";
import { getTaskDragId, setTaskDragData } from "@/lib/client/taskDrag";
import { dueLabel } from "@/components/work/TaskCard";
import { Avatar } from "@/components/ui/Panel";

const STATUS: Record<string, { text: string; tone: string }> = {
  complete: { text: "Done", tone: "pill-ok" },
  inProgress: { text: "In progress", tone: "pill-brand" },
  toDo: { text: "To do", tone: "pill-muted" },
  wishlist: { text: "Wishlist", tone: "pill-accent" },
};

function durationLabel(hours?: number | null) {
  if (hours == null) {
    return null;
  }
  if (hours < 1) {
    return `${Math.round(hours * 60)} min`;
  }
  return hours === 1 ? "1 hr" : `${hours} hrs`;
}

type TaskListProps = {
  tasks: Task[];
  hideWishlist?: boolean;
  hideCompleted?: boolean;
  onOpen?: (task: Task) => void;
  onComplete?: (task: Task) => void;
  onAddSubtask?: (task: Task) => void;
  canDrag?: boolean;
  onTaskDragStart?: (taskId: string) => void;
  onTaskDragEnd?: () => void;
  onTaskDrop?: (taskId: string) => void;
};

/**
 * Grouped task rows in the style of Linear and Todoist: a round tick, the
 * name, then status, due date and who's on it. Subtasks nest under their
 * parent and can be folded away.
 */
export default function TaskList({
  tasks,
  hideWishlist = false,
  hideCompleted = false,
  onOpen,
  onComplete,
  onAddSubtask,
  canDrag = false,
  onTaskDragStart,
  onTaskDragEnd,
  onTaskDrop,
}: TaskListProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const tree = useMemo(() => {
    const source =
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
    return buildTaskTree(source);
  }, [tasks, hideWishlist, hideCompleted]);

  const rows = useMemo(() => {
    const out: TaskTreeNode[] = [];
    const walk = (nodes: TaskTreeNode[]) => {
      for (const node of nodes) {
        out.push(node);
        if (!collapsed.has(node._id)) {
          walk(node.children);
        }
      }
    };
    walk(tree);
    return out;
  }, [tree, collapsed]);

  const toggle = (taskId: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });

  const listDrop = onTaskDrop
    ? {
        onDragOver: (event: DragEvent<HTMLUListElement>) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        },
        onDrop: (event: DragEvent<HTMLUListElement>) => {
          event.preventDefault();
          event.stopPropagation();
          const taskId = getTaskDragId(event.dataTransfer);
          if (taskId) {
            onTaskDrop(taskId);
          }
        },
      }
    : {};

  return (
    <ul className="task-rows" {...listDrop}>
      {rows.map((task) => {
        const done = isCompleteStatus(task.status);
        const status = task.status ? STATUS[task.status] : undefined;
        const due = done ? null : dueLabel(task.dueDate);
        const people = (task.responsible ?? []).map((person) => person.displayName ?? "").filter(Boolean);
        const draggable = canDrag && !task.isStub;
        const hasChildren = task.children.length > 0;
        return (
          <li
            key={task._id}
            className={[
              "task-row",
              done ? "is-done" : null,
              task.isStub ? "is-stub" : null,
              draggable ? "is-draggable" : null,
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ paddingLeft: `${0.35 + task.depth * 1.6}rem` }}
            draggable={draggable}
            onDragStart={
              draggable
                ? (event) => {
                    event.stopPropagation();
                    setTaskDragData(event.dataTransfer, task._id);
                    onTaskDragStart?.(task._id);
                  }
                : undefined
            }
            onDragEnd={draggable ? onTaskDragEnd : undefined}
          >
            {hasChildren ? (
              <button
                type="button"
                className="task-row-fold"
                aria-expanded={!collapsed.has(task._id)}
                aria-label={collapsed.has(task._id) ? `Show subtasks of ${task.name}` : `Hide subtasks of ${task.name}`}
                onClick={() => toggle(task._id)}
              >
                <Icon name={collapsed.has(task._id) ? "angle right" : "angle down"} />
              </button>
            ) : (
              <span className="task-row-fold" aria-hidden="true" />
            )}
            {onComplete && !task.isStub ? (
              <button
                type="button"
                className={done ? "task-tick is-checked" : "task-tick"}
                aria-pressed={done}
                disabled={done}
                aria-label={done ? `${task.name} is done` : `Mark "${task.name}" as done`}
                onClick={() => onComplete(task)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 12.5l4 4 8-9" />
                </svg>
              </button>
            ) : null}
            <button
              type="button"
              className="task-row-main"
              disabled={task.isStub || !onOpen}
              onClick={() => onOpen?.(task)}
            >
              <span className="task-row-name">
                {task.name || "Untitled task"}
                {hasChildren ? <span className="task-row-count">{task.children.length}</span> : null}
              </span>
              <span className="task-row-meta">
                {status && !task.isStub ? <span className={`pill ${status.tone}`}>{status.text}</span> : null}
                {due ? <span className={due.urgent ? "task-due is-urgent" : "task-due"}>{due.text}</span> : null}
                {durationLabel(task.duration) ? <span>{durationLabel(task.duration)}</span> : null}
                {task.origin === "report" ? <span className="task-tag">Reported</span> : null}
              </span>
            </button>
            <span className="task-row-people" title={people.join(", ") || "Nobody yet"}>
              {people.length ? (
                people.slice(0, 3).map((name) => <Avatar key={name} name={name} size="sm" />)
              ) : (
                <span className="task-row-nobody">Unclaimed</span>
              )}
            </span>
            {onAddSubtask && !task.isStub ? (
              <button
                type="button"
                className="icon-btn task-row-add"
                aria-label={`Add a subtask to ${task.name}`}
                title="Add subtask"
                onClick={() => onAddSubtask(task)}
              >
                <Icon name="plus" />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
