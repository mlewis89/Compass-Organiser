"use client";

import { useUser } from "@clerk/nextjs";
import BoardPostList from "@/components/BoardPostList";
import EventList from "@/components/EventList";
import MyTasks from "@/components/MyTasks";
import MyStats from "@/components/MyStats";
import UpForGrabs from "@/components/UpForGrabs";
import UnitBucketStats from "@/components/UnitBucketStats";
import PendingReports from "@/components/PendingReports";
import Contributions from "@/components/Contributions";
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
  const { user } = useUser();
  const { enabledModules, activeGroup, loading } = useGroupModules();
  const { permissions } = usePermissions();

  const showTasks = enabledModules.tasks;
  const showSide = enabledModules.noticeBoard || enabledModules.events || enabledModules.memberStats;

  return (
    <div className="dash">
      <header className="dash-head">
        <h1>
          {greeting()}
          {user?.firstName ? `, ${user.firstName}` : ""}
        </h1>
        {activeGroup ? <p>{activeGroup.name}</p> : null}
      </header>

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
              <MyTasks />
              {permissions.canReviewReports ? <PendingReports compact /> : null}
              <UpForGrabs />
              {permissions.canManageTasks ? <Contributions /> : null}
            </>
          ) : null}
        </div>
        {showSide ? (
          <aside className="dash-side">
            {enabledModules.events ? <EventList /> : null}
            {enabledModules.noticeBoard ? <BoardPostList /> : null}
            {showTasks ? <UnitBucketStats /> : null}
            {enabledModules.memberStats ? <MyStats /> : null}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
