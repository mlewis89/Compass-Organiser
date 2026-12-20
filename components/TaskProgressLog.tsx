"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_TASK_PROGRESS_LOG } from "@/lib/client/queries";
import { ADD_TASK_UPDATE, DELETE_TASK_UPDATE } from "@/lib/client/mutations";
import type { TaskProgressLog as ProgressLog } from "@/lib/client/types";
import { PROGRESS_NOTE_MAX, PROGRESS_STEPS } from "@/lib/taskProgress";
import { Avatar } from "@/components/ui/Panel";
import { useToast } from "@/components/work/Toast";

const REFETCH = ["TaskProgressLog", "SingleTask", "MyWork", "UnitBuckets", "UnassignedTasks"];

function postedWhen(iso: string) {
  const then = new Date(iso);
  const minutes = Math.floor((Date.now() - then.getTime()) / 60_000);
  if (Number.isNaN(minutes)) {
    return "";
  }
  if (minutes < 1) {
    return "Just now";
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  }
  if (hours < 48) {
    return "Yesterday";
  }
  return then.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

type Props = {
  taskId: string;
  done: boolean;
  meId?: string;
};

/** Progress notes on a task, newest first, with a box to add one. */
export default function TaskProgressLog({ taskId, done, meId }: Props) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [step, setStep] = useState<number | null>(null);
  const { data, loading } = useQuery<{ taskProgressLog: ProgressLog }>(QUERY_TASK_PROGRESS_LOG, {
    variables: { taskId },
    fetchPolicy: "cache-and-network",
  });
  const [addUpdate, { loading: posting }] = useMutation(ADD_TASK_UPDATE, {
    refetchQueries: REFETCH,
  });
  const [deleteUpdate] = useMutation(DELETE_TASK_UPDATE, { refetchQueries: REFETCH });

  const log = data?.taskProgressLog;
  const entries = log?.entries ?? [];
  const progress = done ? 100 : (log?.progress ?? null);
  const canPost = Boolean(log?.canPost) && !done;
  const trimmed = note.trim();

  const post = () => {
    if (!trimmed || posting) {
      return;
    }
    addUpdate({ variables: { taskId, note: trimmed, progress: step } })
      .then(() => {
        setNote("");
        setStep(null);
        toast({ message: "Update posted." });
      })
      .catch((error: Error) =>
        toast({ message: error.message || "Couldn't post that update. Try again." }),
      );
  };

  if (loading && !log) {
    return null;
  }
  if (!canPost && entries.length === 0) {
    return null;
  }

  return (
    <section className="progress-log" aria-labelledby={`progress-${taskId}`}>
      <div className="progress-log-head">
        <h3 id={`progress-${taskId}`}>Progress</h3>
        {progress !== null ? (
          <span className="progress-figure">{done ? "Done" : `${progress}%`}</span>
        ) : null}
      </div>
      {progress !== null ? (
        <div
          className="progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label="How far along"
        >
          <span style={{ width: `${progress}%` }} />
        </div>
      ) : null}

      {canPost ? (
        <form
          className="progress-compose"
          onSubmit={(event) => {
            event.preventDefault();
            post();
          }}
        >
          <textarea
            className="text-input"
            rows={2}
            maxLength={PROGRESS_NOTE_MAX}
            placeholder="What's happened so far? e.g. Bought the paint, starting Saturday"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                post();
              }
            }}
            aria-label="Progress update"
          />
          <div className="progress-compose-row">
            <div className="choice-chips" role="group" aria-label="How far along">
              {PROGRESS_STEPS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`group-chip${step === item.value ? " is-on" : ""}`}
                  aria-pressed={step === item.value}
                  onClick={() => setStep(step === item.value ? null : item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!trimmed || posting}>
              Post update
            </button>
          </div>
        </form>
      ) : null}

      {entries.length > 0 ? (
        <ol className="progress-entries">
          {entries.map((entry) => {
            const name = entry.author?.displayName ?? "Someone";
            const step = PROGRESS_STEPS.find((item) => item.value === entry.progress);
            return (
              <li key={entry._id} className="progress-entry">
                <Avatar name={name} size="sm" />
                <div className="progress-entry-body">
                  <div className="progress-entry-meta">
                    <strong>{entry.author?._id && entry.author._id === meId ? "You" : name}</strong>
                    <time dateTime={entry.createdAt}>{postedWhen(entry.createdAt)}</time>
                    {entry.progress !== null && entry.progress !== undefined ? (
                      <span className="pill pill-progress">
                        {step ? step.label : `${entry.progress}%`}
                      </span>
                    ) : null}
                  </div>
                  <p>{entry.note}</p>
                </div>
                {entry.canDelete ? (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Delete this update"
                    title="Delete"
                    onClick={() =>
                      void deleteUpdate({ variables: { updateId: entry._id } }).catch(() =>
                        toast({ message: "Couldn't delete that update." }),
                      )
                    }
                  >
                    <Icon name="trash alternate outline" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="field-help">No updates yet. Post one so others can see how it&apos;s going.</p>
      )}
    </section>
  );
}
