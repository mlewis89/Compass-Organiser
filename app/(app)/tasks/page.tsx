"use client";

import MyTasks from "@/components/MyTasks";
import UpForGrabs from "@/components/UpForGrabs";
import TimeSlider from "@/components/TimeSlider";
import RecentlyDone from "@/components/RecentlyDone";
import MySkills from "@/components/MySkills";
import AllTasks from "@/components/AllTasks";
import RequireGroupModule from "@/components/RequireGroupModule";
import TaskDeepLink from "@/components/TaskDeepLink";
import { Suspense } from "react";

export default function TasksPage() {
  return (
    <RequireGroupModule module="tasks">
      <div className="page">
        <header className="page-head">
          <div>
            <h1>Tasks</h1>
            <p>What you&apos;re on, what suits you, and everything the group needs done.</p>
          </div>
        </header>
        <div className="dash-grid">
          <div className="dash-main">
            <MyTasks />
            <UpForGrabs title="Suggested for you" limit={8} seeAllHref={null} />
          </div>
          <aside className="dash-side">
            <TimeSlider />
            <MySkills />
            <RecentlyDone />
          </aside>
        </div>
        <AllTasks />
        <Suspense fallback={null}>
          <TaskDeepLink />
        </Suspense>
      </div>
    </RequireGroupModule>
  );
}
