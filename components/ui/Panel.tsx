import type { ReactNode } from "react";

type PanelProps = {
  title: ReactNode;
  /** Small count or status shown beside the title. */
  badge?: ReactNode;
  /** Link or button on the right of the header. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
};

/** The one card shape every screen uses: title row, then content. */
export function Panel({ title, badge, action, className, children }: PanelProps) {
  return (
    <section className={className ? `work-panel ${className}` : "work-panel"}>
      <header className="work-panel-head">
        <h2>
          {title}
          {badge}
        </h2>
        {action ? <div className="work-panel-action">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="work-empty">
      <strong>{title}</strong>
      {children ? <span>{children}</span> : null}
    </div>
  );
}

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?"
  );
}

const AVATAR_TONES = ["#dfe7fb", "#fde7d2", "#dcf3e6", "#f6dcef", "#e7e2fb", "#fff1c2"];

/** Initials avatar with a stable colour per name, like Linear or Slack. */
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  let hash = 0;
  for (const char of name) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return (
    <span
      className={`avatar avatar-${size}`}
      style={{ background: AVATAR_TONES[hash % AVATAR_TONES.length] }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/** Calendar-style date block: month on top, day below. */
export function DateTile({ value }: { value?: string | null }) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return <span className="date-tile is-empty">TBC</span>;
  }
  return (
    <span className="date-tile">
      <small>{date.toLocaleDateString("en-AU", { month: "short" })}</small>
      <b>{date.getDate()}</b>
    </span>
  );
}

export function SkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <div className="task-skeletons" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}
