"use client";

import type { GroupSummary } from "@/lib/client/types";

type Props = {
  groups: GroupSummary[];
  selected: string | null;
  onSelect: (slug: string | null) => void;
};

/** "All groups / Scouts / Footy club" chips. Hidden for people in one group. */
export default function GroupFilter({ groups, selected, onSelect }: Props) {
  if (groups.length < 2) return null;
  return (
    <div className="group-filter" role="tablist" aria-label="Show tasks for">
      <button
        type="button"
        role="tab"
        aria-selected={selected === null}
        className={selected === null ? "group-chip is-on" : "group-chip"}
        onClick={() => onSelect(null)}
      >
        All groups
      </button>
      {groups.map((group) => (
        <button
          key={group._id}
          type="button"
          role="tab"
          aria-selected={selected === group.slug}
          className={selected === group.slug ? "group-chip is-on" : "group-chip"}
          onClick={() => onSelect(group.slug)}
        >
          {group.name}
        </button>
      ))}
    </div>
  );
}
