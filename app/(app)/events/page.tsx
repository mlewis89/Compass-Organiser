"use client";

import EventList from "@/components/EventList";
import DetailedEventItem from "@/components/DetailedEventItem";
import RequireGroupModule from "@/components/RequireGroupModule";

export default function EventsPage() {
  return (
    <RequireGroupModule module="events">
      <div className="page">
        <header className="page-head">
          <div>
            <h1>Events</h1>
            <p>Meetings, camps and working bees. Tap one to see who&apos;s going.</p>
          </div>
        </header>
        <div className="split-grid">
          <EventList />
          <DetailedEventItem />
        </div>
      </div>
    </RequireGroupModule>
  );
}
