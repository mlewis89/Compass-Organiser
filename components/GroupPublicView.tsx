"use client";

import BoardPostList from "@/components/BoardPostList";
import EventList from "@/components/EventList";
import DetailedEventItem from "@/components/DetailedEventItem";
import { EmptyState } from "@/components/ui/Panel";
import type { EnabledModules } from "@/lib/client/types";

type Props = {
  groupName: string;
  groupSlug: string;
  enabledModules: EnabledModules;
};

export default function GroupPublicView({ groupName, groupSlug, enabledModules }: Props) {
  const showNoticeBoard = enabledModules.noticeBoard;
  const showEvents = enabledModules.events;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{groupName}</h1>
          <p>Public notices and events. Members can log in for the full app.</p>
        </div>
      </header>
      {showNoticeBoard || showEvents ? (
        <div className={showNoticeBoard && showEvents ? "split-grid" : "page"}>
          {showNoticeBoard ? <BoardPostList groupSlug={groupSlug} /> : null}
          {showEvents ? (
            <div className="dash-side">
              <EventList groupSlug={groupSlug} />
              <DetailedEventItem groupSlug={groupSlug} />
            </div>
          ) : null}
        </div>
      ) : (
        <EmptyState title="Nothing public yet">This group hasn&apos;t shared any notices or events.</EmptyState>
      )}
    </div>
  );
}
