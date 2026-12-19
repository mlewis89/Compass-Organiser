"use client";

import Link from "next/link";
import { useQuery } from "@apollo/client";
import { useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_EVENTS } from "@/lib/client/queries";
import { useCompassContext } from "@/lib/client/CompassContext";
import { UPDATE_ACTIVE_EVENT } from "@/lib/client/actions";
import type { EventItem } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import EventFormModal from "@/components/EventFormModal";
import { DateTile, EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";

function timeLabel(event: EventItem) {
  if (!event.startDate) {
    return null;
  }
  const start = new Date(event.startDate);
  if (Number.isNaN(start.getTime())) {
    return null;
  }
  const weekday = start.toLocaleDateString("en-AU", { weekday: "short" });
  const hasTime = start.getHours() !== 0 || start.getMinutes() !== 0;
  return hasTime
    ? `${weekday} ${start.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`
    : weekday;
}

type Props = {
  groupSlug?: string;
  /** Dashboard card: show the next few and link to the events page. */
  compact?: boolean;
};

/** Agenda-style list of upcoming events, like a calendar app's schedule view. */
export default function EventList({ groupSlug, compact = false }: Props) {
  const [state, dispatch] = useCompassContext();
  const { data, loading, refetch } = useQuery<{ events: EventItem[] }>(QUERY_EVENTS, {
    variables: { groupSlug },
  });
  const { permissions } = usePermissions();
  const canManage = permissions.canManageEvents;
  const [editEventId, setEditEventId] = useState<string | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const all = data?.events ?? [];
  const events = compact ? all.slice(0, 4) : all;

  return (
    <>
      <Panel
        title="Upcoming events"
        className="agenda-panel"
        action={
          canManage ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setEditEventId(null);
                setShowFormModal(true);
              }}
            >
              <Icon name="plus" /> New
            </button>
          ) : null
        }
      >
        {loading && !data ? (
          <SkeletonRows count={2} />
        ) : events.length === 0 ? (
          <EmptyState title="Nothing on the calendar">
            {canManage ? "Add the next meeting, camp or working bee." : "Check back soon."}
          </EmptyState>
        ) : (
          <ul className="agenda">
            {events.map((event) => {
              const time = timeLabel(event);
              const active = !compact && state.activeEventId === event._id;
              const body = (
                <>
                  <DateTile value={event.startDate} />
                  <span className="agenda-body">
                    <span className="agenda-title">{event.title}</span>
                    <span className="agenda-meta">
                      {time ? <span>{time}</span> : null}
                      {event.location ? <span>{event.location}</span> : null}
                      {event.organisor?.displayName ? (
                        <span>{event.organisor.displayName}</span>
                      ) : null}
                      {!event.isPublic ? <span className="pill pill-muted">Members only</span> : null}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={event._id} className={active ? "agenda-row is-active" : "agenda-row"}>
                  {compact ? (
                    <Link
                      href="/events"
                      className="agenda-main"
                      onClick={() => dispatch({ type: UPDATE_ACTIVE_EVENT, payload: event._id })}
                    >
                      {body}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="agenda-main"
                      aria-pressed={active}
                      onClick={() => dispatch({ type: UPDATE_ACTIVE_EVENT, payload: event._id })}
                    >
                      {body}
                    </button>
                  )}
                  {canManage ? (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Edit ${event.title}`}
                      onClick={() => {
                        setEditEventId(event._id);
                        setShowFormModal(true);
                      }}
                    >
                      <Icon name="pencil" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {compact && all.length > events.length ? (
          <Link href="/events" className="panel-foot-link">
            See all {all.length} events
          </Link>
        ) : null}
      </Panel>
      {showFormModal ? (
        <EventFormModal
          eventId={editEventId}
          open={showFormModal}
          groupSlug={groupSlug}
          onClose={() => setShowFormModal(false)}
          onSaved={() => {
            setShowFormModal(false);
            void refetch();
          }}
          onDeleted={() => void refetch()}
        />
      ) : null}
    </>
  );
}
