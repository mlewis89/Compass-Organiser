"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useState } from "react";
import { QUERY_ADMIN_APP_FEEDBACK } from "@/lib/client/queries";
import { UPDATE_APP_FEEDBACK } from "@/lib/client/mutations";
import type { AppFeedbackItem } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import { useToast } from "@/components/work/Toast";
import {
  FEEDBACK_KIND_LABEL,
  FEEDBACK_STATUS_LABEL,
  FeedbackStatus,
  shortDate,
} from "@/components/feedback/FeedbackBits";

const FILTERS = ["new", "planned", "done", "declined", "all"] as const;
type Filter = (typeof FILTERS)[number];
type Counts = Record<"new" | "planned" | "done" | "declined", number>;

function FeedbackCard({ item }: { item: AppFeedbackItem }) {
  const toast = useToast();
  const [note, setNote] = useState(item.adminNote ?? "");
  const [update, { loading }] = useMutation(UPDATE_APP_FEEDBACK, {
    refetchQueries: ["AdminAppFeedback", "AdminAppFeedbackCounts"],
  });

  const save = (status?: string) =>
    void update({
      variables: { feedbackId: item._id, status: status ?? null, adminNote: note },
    }).then((result) =>
      toast({
        message: result.errors?.length
          ? "Couldn't save."
          : status
            ? `Marked as ${FEEDBACK_STATUS_LABEL[status].toLowerCase()}.`
            : "Note saved.",
      }),
    );

  return (
    <li className="report-item">
      <div className="fb-row">
        <span className={`report-kind is-${item.kind === "bug" ? "fault" : "idea"}`}>
          {FEEDBACK_KIND_LABEL[item.kind] ?? item.kind}
        </span>
        <strong>{item.title}</strong>
        <FeedbackStatus status={item.status} />
      </div>
      {item.details ? <p>{item.details}</p> : null}
      <p className="work-muted">
        {[
          item.user?.displayName,
          item.user?.email,
          item.groupName,
          item.pageUrl ? `on ${item.pageUrl}` : null,
          shortDate(item.createdAt),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {item.userAgent ? <p className="fb-ua">{item.userAgent}</p> : null}
      <label className="field fb-note-field">
        <span>
          Reply to the sender <em>(they see this on their feedback page)</em>
        </span>
        <textarea value={note} rows={2} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="report-actions">
        {(["planned", "done", "declined"] as const).map((status) => (
          <button
            key={status}
            type="button"
            className={item.status === status ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
            disabled={loading}
            onClick={() => save(status)}
          >
            {FEEDBACK_STATUS_LABEL[status]}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={loading || note === (item.adminNote ?? "")}
          onClick={() => save()}
        >
          Save note
        </button>
      </div>
    </li>
  );
}

export default function AdminFeedbackPage() {
  const { permissions, loading: permissionsLoading } = usePermissions();
  const [filter, setFilter] = useState<Filter>("new");
  const { data, loading } = useQuery<{
    adminAppFeedback: AppFeedbackItem[];
    adminAppFeedbackCounts: Counts;
  }>(QUERY_ADMIN_APP_FEEDBACK, {
    variables: { status: filter === "all" ? null : filter },
    skip: !permissions.isPlatformAdmin,
  });

  if (!permissionsLoading && !permissions.isPlatformAdmin) {
    return <p className="work-muted">Only platform admins can see app feedback.</p>;
  }
  const counts = data?.adminAppFeedbackCounts;
  const items = data?.adminAppFeedback ?? [];

  return (
    <section className="work-panel">
      <header className="work-panel-head fb-admin-head">
        <h2>App feedback</h2>
        <div className="seg-control" role="group" aria-label="Filter">
          {FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              className={filter === value ? "is-active" : undefined}
              onClick={() => setFilter(value)}
            >
              {value === "all" ? "All" : FEEDBACK_STATUS_LABEL[value]}
              {counts && value !== "all" ? ` ${counts[value]}` : ""}
            </button>
          ))}
        </div>
      </header>
      {loading && !data ? (
        <div className="task-skeletons">
          <span />
          <span />
        </div>
      ) : items.length === 0 ? (
        <p className="work-muted">Nothing here.</p>
      ) : (
        <ul className="report-list">
          {items.map((item) => (
            <FeedbackCard key={`${item._id}-${item.updatedAt}`} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}
