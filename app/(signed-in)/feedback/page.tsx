"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "@apollo/client";
import { Suspense, useState, type FormEvent } from "react";
import { QUERY_MY_APP_FEEDBACK } from "@/lib/client/queries";
import { SUBMIT_APP_FEEDBACK } from "@/lib/client/mutations";
import type { AppFeedbackItem } from "@/lib/client/types";
import { useToast } from "@/components/work/Toast";
import {
  FEEDBACK_KIND_LABEL,
  FeedbackStatus,
  shortDate,
} from "@/components/feedback/FeedbackBits";

type Kind = "feature" | "bug" | "other";

function FeedbackForm() {
  const toast = useToast();
  const params = useSearchParams();
  const pathname = usePathname();
  const fromPage = params.get("from");
  const [kind, setKind] = useState<Kind>("feature");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data } = useQuery<{ myAppFeedback: AppFeedbackItem[] }>(QUERY_MY_APP_FEEDBACK);
  const [submit, { loading }] = useMutation(SUBMIT_APP_FEEDBACK, {
    refetchQueries: ["MyAppFeedback"],
  });
  const mine = data?.myAppFeedback ?? [];

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const response = await submit({
      variables: {
        feedback: {
          kind,
          title,
          details,
          pageUrl: fromPage && fromPage.startsWith("/") ? fromPage : pathname,
        },
      },
    }).catch((caught: Error) => ({ errors: [caught], data: null }));
    if (response.errors?.length) {
      setError(response.errors[0].message);
      return;
    }
    setTitle("");
    setDetails("");
    toast({ message: "Thanks! The Compass team will take a look.", celebrate: true });
  };

  return (
    <div className="feedback-page">
      <form className="work-panel qr-form" onSubmit={(event) => void onSubmit(event)}>
        <h1 className="feedback-title">Help make Compass better</h1>
        <p className="work-muted">
          Found a bug or wish Compass did something? This goes to the people who build the app,
          not your group leaders.
        </p>
        <div className="seg-control qr-kind" role="radiogroup" aria-label="Type">
          {(["feature", "bug", "other"] as Kind[]).map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              className={kind === value ? "is-active" : undefined}
              onClick={() => setKind(value)}
            >
              {value === "feature" ? "Idea" : value === "bug" ? "Something's broken" : "Other"}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{kind === "bug" ? "What went wrong?" : "In a sentence"}</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={140}
            required
            placeholder={
              kind === "bug"
                ? "e.g. Ticking a task off does nothing on my phone"
                : "e.g. Remind me the day before a task is due"
            }
          />
        </label>
        <label className="field">
          <span>
            {kind === "bug" ? "What were you doing when it happened?" : "Tell us more"}{" "}
            <em>(optional)</em>
          </span>
          <textarea
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            rows={5}
            maxLength={4000}
          />
        </label>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary qr-submit" disabled={loading}>
          {loading ? "Sending…" : "Send feedback"}
        </button>
      </form>

      <section className="work-panel">
        <header className="work-panel-head">
          <h2>What you&apos;ve sent</h2>
        </header>
        {mine.length === 0 ? (
          <p className="work-muted">Nothing yet. We&apos;ll show what happens to each one here.</p>
        ) : (
          <ul className="fb-list">
            {mine.map((item) => (
              <li key={item._id}>
                <div className="fb-row">
                  <strong>{item.title}</strong>
                  <FeedbackStatus status={item.status} />
                </div>
                <small className="work-muted">
                  {FEEDBACK_KIND_LABEL[item.kind] ?? item.kind} · {shortDate(item.createdAt)}
                </small>
                {item.adminNote ? <p className="fb-note">{item.adminNote}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense>
      <FeedbackForm />
    </Suspense>
  );
}
