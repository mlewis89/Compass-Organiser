"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApolloClient, useMutation, useQuery } from "@apollo/client";
import { useAuth } from "@clerk/nextjs";
import { useState, type FormEvent } from "react";
import { QUERY_REPORT_PAGE } from "@/lib/client/queries";
import { SUBMIT_REPORT } from "@/lib/client/mutations";
import type { ReportPageInfo } from "@/lib/client/types";

type Kind = "fault" | "idea";

type Props = { slug: string; groupName: string; logoUrl?: string | null };

export default function ReportPage({ slug, groupName, logoUrl = null }: Props) {
  const [logoFailed, setLogoFailed] = useState(false);
  const router = useRouter();
  const apollo = useApolloClient();
  const { isLoaded, isSignedIn } = useAuth();
  const { data, loading } = useQuery<{ reportPage: ReportPageInfo | null }>(QUERY_REPORT_PAGE, {
    variables: { slug },
    skip: !isLoaded,
    fetchPolicy: "network-only",
  });
  const info = data?.reportPage;
  const isMember = Boolean(info?.isMember);

  const [kind, setKind] = useState<Kind>("fault");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [website, setWebsite] = useState("");
  const [assignToMe, setAssignToMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ status: string; message: string; mine: boolean } | null>(null);
  const [opening, setOpening] = useState(false);
  const [submit, { loading: submitting }] = useMutation(SUBMIT_REPORT, {
    refetchQueries: ["MyWork", "MyCapacity", "PendingReports"],
  });

  const openTasks = async () => {
    setOpening(true);
    const response = await fetch("/api/active-group", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug }),
    });
    if (response.ok) {
      await apollo.resetStore().catch(() => undefined);
      // Show just this organisation's tasks; the dashboard filter can widen it.
      router.push(`/dashboard?group=${encodeURIComponent(slug)}`);
    } else {
      setOpening(false);
    }
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (title.trim().length < 3) {
      setError("Add a short title so a leader knows what it's about.");
      return;
    }
    try {
      const response = await submit({
        variables: {
          report: {
            groupSlug: slug,
            kind,
            title,
            description,
            location,
            reporterName: isMember ? null : name,
            reporterContact: isMember ? null : contact,
            assignToMe: isMember ? assignToMe : false,
            website,
          },
        },
      });
      const err = response.errors?.[0];
      if (err) {
        setError(err.message);
        return;
      }
      setResult({ ...response.data.submitReport, mine: isMember && assignToMe });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
    }
  };

  const reset = () => {
    setResult(null);
    setTitle("");
    setDescription("");
    setLocation("");
  };

  const reportsClosed = info && !isMember && !info.publicReportsEnabled;
  const tasksOff = info && !info.tasksEnabled;
  const signInHref = `/sign-in?redirect_url=${encodeURIComponent(`/r/${slug}`)}`;

  return (
    <div className="qr-page">
      <header className="qr-head">
        {logoUrl && !logoFailed ? (
          // The group's own branding; falls back to the Compass icon if the link breaks.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className="qr-head-logo"
            src={logoUrl}
            alt={`${groupName} logo`}
            onError={() => setLogoFailed(true)}
          />
        ) : (
          <img src="/icons/icon-192.png" alt="" width={56} height={56} />
        )}
        <p className="lp-eyebrow">{groupName}</p>
        <h1>{isMember ? "What would you like to do?" : "Spotted something?"}</h1>
        {!isMember ? (
          <p className="qr-sub">
            Report a fault or share an idea. A leader will take a look.
          </p>
        ) : null}
      </header>

      {isMember && info?.tasksEnabled ? (
        <button type="button" className="qr-tile" onClick={() => void openTasks()} disabled={opening}>
          <span className="qr-tile-icon" aria-hidden="true">✓</span>
          <span>
            <strong>{opening ? "Opening…" : "See open tasks"}</strong>
            <small>Jobs at {groupName} you can pick up</small>
          </span>
          <span aria-hidden="true" className="qr-tile-arrow">›</span>
        </button>
      ) : null}

      {loading && !info ? (
        <div className="task-skeletons">
          <span />
          <span />
        </div>
      ) : tasksOff ? (
        <div className="work-panel">
          <p>{groupName} isn&apos;t taking reports through Compass right now.</p>
        </div>
      ) : reportsClosed ? (
        <div className="work-panel">
          <p>
            {groupName} only takes reports from members at the moment.{" "}
            {isSignedIn ? null : <Link href={signInHref}>Log in</Link>}
          </p>
        </div>
      ) : result ? (
        <div className="work-panel qr-done" role="status">
          <span className="qr-done-icon" aria-hidden="true">✓</span>
          <h2>
            {result.status !== "created"
              ? "Sent for a leader to check"
              : result.mine
                ? "Added to your tasks"
                : "Added to open tasks"}
          </h2>
          <p>{result.message}</p>
          <div className="report-actions">
            <button type="button" className="btn btn-ghost" onClick={reset}>
              Report something else
            </button>
            {result.status === "created" ? (
              <Link href={`/dashboard?group=${encodeURIComponent(slug)}`} className="btn btn-primary">
                {result.mine ? "Go to my tasks" : "See open tasks"}
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <form className="work-panel qr-form" onSubmit={(event) => void onSubmit(event)}>
          <h2>{isMember ? "Report a fault or idea" : "Tell us about it"}</h2>
          <div className="seg-control qr-kind" role="radiogroup" aria-label="Type">
            {(["fault", "idea"] as Kind[]).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                className={kind === value ? "is-active" : undefined}
                onClick={() => setKind(value)}
              >
                {value === "fault" ? "Something's broken" : "I have an idea"}
              </button>
            ))}
          </div>

          <label className="field">
            <span>{kind === "fault" ? "What's wrong?" : "What's your idea?"}</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              placeholder={kind === "fault" ? "e.g. Kitchen tap is leaking" : "e.g. Hooks for wet raincoats"}
              required
            />
          </label>
          <label className="field">
            <span>
              More detail <em>(optional)</em>
            </span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={2000}
              rows={4}
            />
          </label>
          <label className="field">
            <span>
              Where? <em>(optional)</em>
            </span>
            <input
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              maxLength={120}
              placeholder="e.g. Main hall, back door"
            />
          </label>

          {isMember ? (
            <label className="check-field">
              <input
                type="checkbox"
                checked={assignToMe}
                onChange={(event) => setAssignToMe(event.target.checked)}
              />
              <span>
                <strong>I&apos;ll take care of it</strong>
                <small>
                  {info?.requireMemberReportApproval
                    ? "A leader checks it first. If they add it as a task, it'll be yours. You can hand it back later."
                    : "It goes straight into your tasks. Untick to leave it up for grabs. You can hand it back later."}
                </small>
              </span>
            </label>
          ) : (
            <>
              <label className="field">
                <span>
                  Your name <em>(optional)</em>
                </span>
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
              </label>
              <label className="field">
                <span>
                  Email or phone <em>(optional, only leaders see this)</em>
                </span>
                <input
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                  maxLength={120}
                />
              </label>
            </>
          )}

          {/* Honeypot: hidden from people, filled by bots. */}
          <label className="hp" aria-hidden="true">
            Website
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn btn-primary qr-submit" disabled={submitting}>
            {submitting ? "Sending…" : "Send"}
          </button>
          {isMember && info?.requireMemberReportApproval ? (
            <p className="work-muted">A leader at {groupName} checks reports before they become tasks.</p>
          ) : null}
        </form>
      )}

      {!isSignedIn && isLoaded ? (
        <p className="qr-foot">
          Member of {groupName}? <Link href={signInHref}>Log in</Link> to see open tasks.
        </p>
      ) : null}
      {isSignedIn && info && !isMember ? (
        <p className="qr-foot">
          You&apos;re not a member of {groupName} on Compass yet. Ask a leader to invite you.
        </p>
      ) : null}
    </div>
  );
}
