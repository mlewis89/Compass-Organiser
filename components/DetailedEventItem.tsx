"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_ME_TIME, QUERY_SINGLE_EVENT } from "@/lib/client/queries";
import { JOIN_EVENT, LEAVE_EVENT, SET_EVENT_ATTENDEE } from "@/lib/client/mutations";
import { useCompassContext } from "@/lib/client/CompassContext";
import type { EventItem } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import EventFormModal from "@/components/EventFormModal";
import { Avatar, DateTile, EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";

function whenLabel(start?: string | null, end?: string | null) {
  if (!start) {
    return "Date to be confirmed";
  }
  const from = new Date(start);
  if (Number.isNaN(from.getTime())) {
    return "Date to be confirmed";
  }
  const day = from.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long" });
  const time = (date: Date) => date.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" });
  const to = end ? new Date(end) : null;
  if (!to || Number.isNaN(to.getTime())) {
    return `${day}, ${time(from)}`;
  }
  if (to.toDateString() === from.toDateString()) {
    return `${day}, ${time(from)} to ${time(to)}`;
  }
  return `${day}, ${time(from)} to ${to.toLocaleDateString("en-AU", { day: "numeric", month: "short" })} ${time(to)}`;
}

/** Event detail sheet: when, where, who's going and an RSVP button. */
export default function DetailedEventItem({ groupSlug }: { groupSlug?: string }) {
  const [state] = useCompassContext();
  const { permissions } = usePermissions();
  const ref = useRef<HTMLDivElement>(null);
  const { data: meData } = useQuery<{ me: { _id: string } }>(QUERY_ME_TIME);
  const [showFormModal, setShowFormModal] = useState(false);
  const { data, loading, refetch } = useQuery<{ singleEvent: EventItem }>(QUERY_SINGLE_EVENT, {
    variables: { eventId: state.activeEventId, groupSlug },
    skip: !state.activeEventId,
  });

  const refetchQueries = [
    { query: QUERY_SINGLE_EVENT, variables: { eventId: state.activeEventId, groupSlug } },
  ];
  const [joinEvent, joinState] = useMutation(JOIN_EVENT, { refetchQueries });
  const [leaveEvent, leaveState] = useMutation(LEAVE_EVENT, { refetchQueries });
  const [setEventAttendee] = useMutation(SET_EVENT_ATTENDEE, { refetchQueries });

  // On phones the detail sits under the list: bring it into view when picked.
  useEffect(() => {
    if (state.activeEventId && window.matchMedia("(max-width: 991px)").matches) {
      ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [state.activeEventId]);

  if (!state.activeEventId) {
    return (
      <div ref={ref}>
        <Panel title="Event details">
          <EmptyState title="Pick an event">Its details, and who&apos;s going, show here.</EmptyState>
        </Panel>
      </div>
    );
  }

  const event = data?.singleEvent;
  if (loading || !event) {
    return (
      <div ref={ref}>
        <Panel title="Event details">
          <SkeletonRows count={3} />
        </Panel>
      </div>
    );
  }

  const currentUserId = meData?.me?._id;
  const attending = event.attending ?? [];
  const isAttending = attending.some((attendee) => attendee._id === currentUserId);
  const busy = joinState.loading || leaveState.loading;

  return (
    <div ref={ref}>
      <section className="work-panel event-detail">
        <header className="event-detail-head">
          <DateTile value={event.startDate} />
          <div>
            <h2>{event.title}</h2>
            <div className="agenda-meta">
              {event.status ? <span className="pill pill-brand">{event.status}</span> : null}
              <span className={event.isPublic ? "pill pill-ok" : "pill pill-muted"}>
                {event.isPublic ? "Public" : "Members only"}
              </span>
            </div>
          </div>
          {permissions.canManageEvents ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowFormModal(true)}>
              <Icon name="pencil" /> Edit
            </button>
          ) : null}
        </header>

        <dl className="fact-list">
          <div>
            <dt>
              <Icon name="clock outline" /> When
            </dt>
            <dd>{whenLabel(event.startDate, event.endDate)}</dd>
          </div>
          {event.location ? (
            <div>
              <dt>
                <Icon name="map marker alternate" /> Where
              </dt>
              <dd>{event.location}</dd>
            </div>
          ) : null}
          {event.organisor?.displayName ? (
            <div>
              <dt>
                <Icon name="user outline" /> Organiser
              </dt>
              <dd>{event.organisor.displayName}</dd>
            </div>
          ) : null}
          {event.cost ? (
            <div>
              <dt>
                <Icon name="dollar" /> Cost
              </dt>
              <dd>${event.cost}</dd>
            </div>
          ) : null}
        </dl>

        {event.description ? <p className="event-description">{event.description}</p> : null}

        {currentUserId ? (
          <button
            type="button"
            className={isAttending ? "btn btn-ghost rsvp-btn" : "btn btn-primary rsvp-btn"}
            disabled={busy}
            onClick={() =>
              void (isAttending
                ? leaveEvent({ variables: { eventId: event._id } })
                : joinEvent({ variables: { eventId: event._id } }))
            }
          >
            {isAttending ? (
              <>
                <Icon name="check" /> You&apos;re going. Change your mind?
              </>
            ) : (
              "I'm going"
            )}
          </button>
        ) : null}

        <h3 className="event-subhead">
          Going <span className="task-group-count">{attending.length}</span>
        </h3>
        {attending.length === 0 ? (
          <p className="work-muted">Nobody yet. Be the first!</p>
        ) : (
          <ul className="people-chips">
            {attending.map((person) => (
              <li key={person._id}>
                <Avatar name={person.displayName ?? "?"} size="sm" />
                {person.displayName}
                {permissions.canManageEvents ? (
                  <button
                    type="button"
                    aria-label={`Remove ${person.displayName} from this event`}
                    onClick={() =>
                      void setEventAttendee({
                        variables: { eventId: event._id, userId: person._id, attending: false },
                      })
                    }
                  >
                    <Icon name="close" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {event.plan || event.riskManagement ? (
          <>
            <h3 className="event-subhead">Plan</h3>
            {event.plan ? <p className="event-description">{event.plan}</p> : null}
            {event.riskManagement ? (
              <>
                <h3 className="event-subhead">Risk management</h3>
                <p className="event-description">{event.riskManagement}</p>
              </>
            ) : null}
          </>
        ) : null}
      </section>
      {showFormModal ? (
        <EventFormModal
          eventId={event._id}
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
    </div>
  );
}
