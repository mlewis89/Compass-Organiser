"use client";

import { Suspense, useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import BoardPostList from "@/components/BoardPostList";
import EventList from "@/components/EventList";
import MyTasks from "@/components/MyTasks";
import MyStats from "@/components/MyStats";
import UpForGrabs from "@/components/UpForGrabs";
import UnitBucketStats from "@/components/UnitBucketStats";
import PendingReports from "@/components/PendingReports";
import Contributions from "@/components/Contributions";
import GroupFilter from "@/components/work/GroupFilter";
import { useGroupFilter } from "@/lib/client/useGroupFilter";
import { useGroupModules } from "@/lib/client/useGroupModules";
import { usePermissions } from "@/lib/client/usePermissions";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 17) {
    return "Good afternoon";
  }
  return "Good evening";
}

export default function DashboardPage() {
  // useSearchParams (inside useGroupFilter) needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const { user } = useUser();
  // The hour differs between the server and the phone, so greet after mount.
  const [hello, setHello] = useState("Hello");
  useEffect(() => setHello(greeting()), []);
  const { enabledModules, activeGroup, loading } = useGroupModules();
  const filter = useGroupFilter();
  const multiGroup = filter.groups.length > 1;
  const subtitle = filter.selectedGroup
    ? filter.selectedGroup.name
    : multiGroup
      ? "All your groups"
      : activeGroup?.name ?? null;
  const { permissions } = usePermissions();

  const showTasks = enabledModules.tasks;
  const showSide = enabledModules.noticeBoard || enabledModules.events || enabledModules.memberStats;

  return (
    <div className="dash">
      <header className="dash-head">
        <h1>
          {hello}
          {user?.firstName ? `, ${user.firstName}` : ""}
        </h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </header>

      {showTasks ? (
        <GroupFilter groups={filter.groups} selected={filter.selected} onSelect={filter.select} />
      ) : null}

      {!loading && !showTasks && !showSide ? (
        <p className="work-muted">
          No modules are enabled for this group yet. Group leaders can turn features on under
          Settings.
        </p>
      ) : null}

      <div className={showSide ? "dash-grid" : "dash-grid is-single"}>
        <div className="dash-main">
          {showTasks ? (
            <>
              <MyTasks groupSlug={filter.selected} />
              {permissions.canReviewReports ? <PendingReports compact /> : null}
              <UpForGrabs groupSlug={filter.selected} />
              {permissions.canManageTasks ? <Contributions /> : null}
            </>
          ) : null}
        </div>
        {showSide ? (
          <aside className="dash-side">
            {enabledModules.events ? <EventList compact /> : null}
            {enabledModules.noticeBoard ? <BoardPostList compact /> : null}
            {showTasks ? <UnitBucketStats /> : null}
            {enabledModules.memberStats ? <MyStats /> : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
