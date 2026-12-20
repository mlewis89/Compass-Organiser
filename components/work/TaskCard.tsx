"use client";

import { type ReactNode } from "react";
import type { Task } from "@/lib/client/types";
import { isCompleteStatus } from "@/lib/taskStatus";

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Overdue", "Due today", "Due Fri 23 Dec"; hidden when far off (most tasks default to a year out). */
export function dueLabel(dueDate?: string | null): { text: string; urgent: boolean } | null {
  if (!dueDate) {
    return null;
  }
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) {
    return null;
  }
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const days = Math.floor((due.getTime() - startOfToday.getTime()) / DAY_MS);
  if (days < 0) {
    return { text: "Overdue", urgent: true };
  }
  if (days === 0) {
    return { text: "Due today", urgent: true };
  }
  if (days === 1) {
    return { text: "Due tomorrow", urgent: true };
  }
  if (days > 30) {
    return null;
  }
  return {
    text: `Due ${due.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}`,
    urgent: days <= 3,
  };
}

function durationLabel(hours?: number | null) {
  if (hours == null) {
    return null;
  }
  if (hours < 1) {
    return `${Math.round(hours * 60)} min`;
  }
  return hours === 1 ? "1 hr" : `${hours} hrs`;
}

type Props = {
  task: Task;
  showGroup?: boolean;
  completing?: boolean;
  onToggleComplete?: (task: Task) => void;
  onOpen?: (task: Task) => void;
  actions?: ReactNode;
};

export default function TaskCard({
  task,
  showGroup,
  completing,
  onToggleComplete,
  onOpen,
  actions,
}: Props) {
  const done = isCompleteStatus(task.status) || completing;
  const due = done ? null : dueLabel(task.dueDate);
  const showProgress = !done && typeof task.progress === "number" && task.progress > 0;
  const meta = [
    showGroup ? task.group?.name : null,
    task.parent?.name ? `in ${task.parent.name}` : null,
    durationLabel(task.duration),
    task.status === "inProgress" && !showProgress ? "In progress" : null,
    task.status === "wishlist" ? "Wishlist" : null,
  ].filter(Boolean);

  return (
    <div className={`task-card${done ? " is-done" : ""}${completing ? " is-completing" : ""}`}>
      {onToggleComplete ? (
        <button
          type="button"
          className="task-tick"
          aria-pressed={Boolean(done)}
          aria-label={done ? `Mark "${task.name}" as not done` : `Mark "${task.name}" as done`}
          onClick={() => onToggleComplete(task)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 12.5l4 4 8-9" />
          </svg>
        </button>
      ) : null}
      <button type="button" className="task-card-body" onClick={() => onOpen?.(task)}>
        <span className="task-card-name">{task.name}</span>
        {meta.length > 0 || due || task.origin === "report" ? (
          <span className="task-card-meta">
            {due ? (
              <span className={due.urgent ? "task-due is-urgent" : "task-due"}>{due.text}</span>
            ) : null}
            {task.origin === "report" ? <span className="task-tag">Reported</span> : null}
            {meta.join(" · ")}
          </span>
        ) : null}
        {showProgress ? (
          <span className="task-card-progress" aria-label={`${task.progress}% done`}>
            <span className="progress-track is-thin">
              <span style={{ width: `${task.progress}%` }} />
            </span>
            <span className="task-card-progress-figure">{task.progress}%</span>
          </span>
        ) : null}
      </button>
      {actions ? <div className="task-card-actions">{actions}</div> : null}
    </div>
  );
}
