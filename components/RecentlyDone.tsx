"use client";

import { useQuery } from "@apollo/client";
import { useMemo, useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_MY_WORK } from "@/lib/client/queries";
import type { MyTaskStats, Task } from "@/lib/client/types";
import { isCompleteStatus } from "@/lib/taskStatus";
import { EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";
import TaskModal from "@/components/TaskModal";

const FIRST = 5;
const MAX = 20;

function doneWhen(iso?: string | null) {
  if (!iso) {
    return null;
  }
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) {
    return null;
  }
  const days = Math.floor((Date.now() - then.getTime()) / 86_400_000);
  if (days <= 0) {
    return "Today";
  }
  if (days === 1) {
    return "Yesterday";
  }
  if (days < 7) {
    return `${days} days ago`;
  }
  return then.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

/** Your own finished tasks, newest first: a small reminder of what you've done. */
export default function RecentlyDone() {
  const [showMore, setShowMore] = useState(false);
  const [activeTask, setActiveTask] = useState<string | null>(null);
  // Same query and variables as My tasks with "Show completed" on, so they share one cache entry.
  const { data, loading } = useQuery<{ myTasks: Task[]; myTaskStats: MyTaskStats }>(QUERY_MY_WORK, {
    variables: { includeCompleted: true },
  });
  const done = useMemo(
    () =>
      (data?.myTasks ?? [])
        .filter((task) => !task.isStub && isCompleteStatus(task.status))
        .sort((a, b) => Date.parse(b.completedAt ?? "0") - Date.parse(a.completedAt ?? "0"))
        .slice(0, MAX),
    [data?.myTasks],
  );
  const total = data?.myTaskStats?.completedTotal ?? done.length;
  const shown = showMore ? done : done.slice(0, FIRST);
  const multiGroup = new Set(done.map((task) => task.group?._id)).size > 1;

  return (
    <Panel
      title="Recently done"
      badge={total ? <span className="count-badge count-badge-muted">{total}</span> : null}
    >
      {loading && !data ? (
        <SkeletonRows count={3} />
      ) : done.length === 0 ? (
        <EmptyState title="Nothing finished yet">Tasks you complete will show up here.</EmptyState>
      ) : (
        <>
          <ul className="done-list">
            {shown.map((task) => {
              const when = doneWhen(task.completedAt);
              return (
                <li key={task._id}>
                  <button type="button" className="done-row" onClick={() => setActiveTask(task._id)}>
                    <span className="done-tick" aria-hidden="true">
                      <Icon name="check" />
                    </span>
                    <span className="done-text">
                      <span className="done-name">{task.name}</span>
                      <span className="done-meta">
                        {[when, multiGroup ? task.group?.name : null].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {done.length > FIRST ? (
            <button type="button" className="work-toggle" onClick={() => setShowMore((current) => !current)}>
              {showMore ? "Show fewer" : `Show ${done.length - FIRST} more`}
            </button>
          ) : null}
        </>
      )}
      {activeTask ? (
        <TaskModal
          activeTask={activeTask}
          parentTask={null}
          showTaskModal
          setShowTaskModal={(open: boolean) => {
            if (!open) {
              setActiveTask(null);
            }
          }}
          onSaved={() => undefined}
        />
      ) : null}
    </Panel>
  );
}
