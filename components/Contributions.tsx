"use client";

import { useQuery } from "@apollo/client";
import { useState } from "react";
import { QUERY_CONTRIBUTIONS } from "@/lib/client/queries";
import type { Contribution } from "@/lib/client/types";
import { Avatar } from "@/components/ui/Panel";


function lastDone(value?: string | null) {
  if (!value) {
    return null;
  }
  return new Date(value).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

/** Leader view: who is completing tasks, who has capacity, who is overloaded. */
export default function Contributions() {
  const [days, setDays] = useState(30);
  const [showAll, setShowAll] = useState(false);
  const { data, loading, error } = useQuery<{ contributions: Contribution[] }>(
    QUERY_CONTRIBUTIONS,
    { variables: { days } },
  );
  if (error && !data) {
    return null;
  }
  const rows = data?.contributions ?? [];
  const maxDone = Math.max(1, ...rows.map((row) => row.completed));
  const idle = rows.filter((row) => row.completed === 0 && row.openAssigned === 0).length;

  return (
    <section className="work-panel">
      <header className="work-panel-head">
        <h2>Who&apos;s pitching in</h2>
        <div className="seg-control" role="group" aria-label="Time period">
          {[30, 90].map((value) => (
            <button
              key={value}
              type="button"
              className={days === value ? "is-active" : undefined}
              onClick={() => setDays(value)}
            >
              {value} days
            </button>
          ))}
        </div>
      </header>
      {loading && !data ? (
        <div className="task-skeletons">
          <span />
          <span />
        </div>
      ) : rows.length === 0 ? (
        <p className="work-muted">No members yet.</p>
      ) : (
        <>
          {idle > 0 ? (
            <p className="work-muted">
              {idle} member{idle === 1 ? " hasn't" : "s haven't"} picked anything up in the last{" "}
              {days} days. A personal ask often works better than a broadcast.
            </p>
          ) : null}
          <ul className="contrib-list">
            {(showAll ? rows : rows.slice(0, 6)).map((row) => {
              const name = row.user.displayName || `${row.user.firstName ?? ""} ${row.user.lastName ?? ""}`.trim();
              const over = row.openAssigned > row.availability;
              return (
                <li key={row.user._id}>
                  <Avatar name={name || "?"} />
                  <span className="contrib-main">
                    <span className="contrib-name">{name}</span>
                    <span className="contrib-bar" aria-hidden="true">
                      <span style={{ width: `${(row.completed / maxDone) * 100}%` }} />
                    </span>
                  </span>
                  <span className="contrib-stats">
                    <span>
                      <b>{row.completed}</b> done
                    </span>
                    {lastDone(row.lastCompletedAt) ? (
                      <small>last {lastDone(row.lastCompletedAt)}</small>
                    ) : null}
                  </span>
                  <span
                    className={over ? "contrib-load is-over" : "contrib-load"}
                    title="Open tasks / availability"
                  >
                    {row.openAssigned}/{row.availability} open
                  </span>
                </li>
              );
            })}
          </ul>
          {rows.length > 6 && !showAll ? (
            <button type="button" className="work-toggle" onClick={() => setShowAll(true)}>
              Show all {rows.length} members
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
