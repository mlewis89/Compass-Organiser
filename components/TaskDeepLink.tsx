"use client";

import { useRouter, useSearchParams } from "next/navigation";
import TaskModal from "@/components/TaskModal";

/** Opens /tasks?task=<id> straight into that task, e.g. from a notification. */
export default function TaskDeepLink() {
  const params = useSearchParams();
  const router = useRouter();
  const taskId = params.get("task");
  if (!taskId) return null;
  return (
    <TaskModal
      activeTask={taskId}
      showTaskModal
      setShowTaskModal={(open) => {
        if (!open) router.replace("/tasks", { scroll: false });
      }}
    />
  );
}
