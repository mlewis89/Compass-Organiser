"use client";

import Link from "next/link";
import { useMutation, useQuery } from "@apollo/client";
import { useState } from "react";
import { QUERY_MY_CAPACITY, QUERY_OPEN_TASKS_ALL_GROUPS } from "@/lib/client/queries";
import { ASSIGN_USER_TASK } from "@/lib/client/mutations";
import type { Task } from "@/lib/client/types";
import TaskCard from "@/components/work/TaskCard";
import TaskModal from "@/components/TaskModal";
import { useToast } from "@/components/work/Toast";

const REFETCH = ["MyWork", "MyCapacity", "OpenTasksAllGroups", "SuggestedTasks", "UnitBuckets", "UnassignedTasks"];

/** Open, unclaimed tasks that suit you, from every group you belong to. */
export default function UpForGrabs({
  limit = 6,
  groupSlug = null,
  title = "Up for grabs",
  seeAllHref = "/tasks",
}: {
  limit?: number;
  groupSlug?: string | null;
  title?: string;
  /** Hidden when null, e.g. on the Tasks page itself. */
  seeAllHref?: string | null;
}) {
  const toast = useToast();
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [activeTask, setActiveTask] = useState<string | null>(null);
  const [showAnyway, setShowAnyway] = useState(false);
  const { data: capacityData, loading: capacityLoading } = useQuery<{
    myTaskStats: { openCount: number; availability: number };
  }>(QUERY_MY_CAPACITY);
  const capacity = capacityData?.myTaskStats;
  // Once your plate is full we stop offering more, so people don't overcommit.
  const atCapacity = capacity ? capacity.openCount >= capacity.availability : false;
  const hideSuggestions = atCapacity && !showAnyway;
  const { data, loading } = useQuery<{ openTasksAllGroups: Task[] }>(
    QUERY_OPEN_TASKS_ALL_GROUPS,
    { variables: { limit, groupSlug }, skip: capacityLoading || hideSuggestions },
  );
  const [assign] = useMutation(ASSIGN_USER_TASK, {
    refetchQueries: REFETCH,
    awaitRefetchQueries: true,
  });
  const tasks = data?.openTasksAllGroups ?? [];
  const multiGroup = new Set(tasks.map((task) => task.group?._id)).size > 1;

  const pickUp = (task: Task) => {
    setPickingId(task._id);
    void assign({ variables: { taskId: task._id } })
      .then((result) => {
        if (result.errors?.length) {
          throw result.errors[0];
        }
        toast({
          message: `"${task.name}" is yours. Thanks for pitching in!`,
          celebrate: true,
        });
      })
      .catch(() => toast({ message: "Someone may have just grabbed that one. Try another?" }))
      .finally(() => setPickingId(null));
  };

  return (
    <section className="work-panel">
      <header className="work-panel-head">
        <h2>{title}</h2>
        {seeAllHref ? (
          <Link href={seeAllHref} className="work-link">
            See all
          </Link>
        ) : null}
      </header>
      {hideSuggestions && capacity ? (
        <div className="work-empty capacity-full">
          <strong>Your plate is full.</strong>
          <span>
            {capacity.availability === 0
              ? "Your availability is set to 0, so we won't suggest anything for now."
              : `You've taken on ${capacity.openCount} task${capacity.openCount === 1 ? "" : "s"} and your availability is ${capacity.availability}.`}{" "}
            Finish or hand one back, or raise your availability, to see more.
          </span>
          <div className="capacity-actions">
            <Link href="/tasks#availability" className="btn btn-ghost btn-sm">
              Change availability
            </Link>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowAnyway(true)}
            >
              Show anyway
            </button>
          </div>
        </div>
      ) : (loading && !data) || capacityLoading ? (
        <div className="task-skeletons" aria-label="Loading tasks">
          <span />
          <span />
        </div>
      ) : tasks.length === 0 ? (
        <div className="work-empty">
          <strong>All caught up.</strong>
          <span>No open tasks match your skills right now. Add more skills to see more.</span>
        </div>
      ) : (
        <div className="task-cards">
          {tasks.map((task) => (
            <TaskCard
              key={task._id}
              task={task}
              showGroup={multiGroup}
              onOpen={(t) => setActiveTask(t._id)}
              actions={
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={pickingId !== null}
                  onClick={() => pickUp(task)}
                >
                  {pickingId === task._id ? "Adding…" : "Pick up"}
                </button>
              }
            />
          ))}
        </div>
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
    </section>
  );
}
