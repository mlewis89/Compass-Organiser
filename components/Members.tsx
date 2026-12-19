"use client";

import { useQuery } from "@apollo/client";
import { useMemo, useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_MEMBERS } from "@/lib/client/queries";
import type { Member } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import AddMemberModal from "@/components/AddMemberModal";
import MemberModal from "@/components/MemberModal";
import { Avatar, EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";

const SECTION_NAMES: Record<string, string> = {
  JOEYS: "Joeys",
  CUBS: "Cubs",
  SCOUTS: "Scouts",
  VENT: "Venturers",
  ROVER: "Rovers",
};

function memberName(member: Member) {
  const first = member.preferredName || member.firstName;
  const full = [first, member.lastName].filter(Boolean).join(" ");
  return full || member.displayName || member.email || "Unnamed";
}

function sectionName(value?: string | null) {
  if (!value) {
    return null;
  }
  return SECTION_NAMES[value] ?? value.charAt(0) + value.slice(1).toLowerCase();
}

/** Member directory: search, filter by section, tap for the profile. */
export default function Members() {
  const { data, loading, refetch } = useQuery<{ members: Member[] }>(QUERY_MEMBERS);
  const { permissions } = usePermissions();
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<string | null>(null);

  const members = useMemo(
    () => [...(data?.members ?? [])].sort((a, b) => memberName(a).localeCompare(memberName(b))),
    [data],
  );
  const sections = useMemo(
    () => [...new Set(members.map((member) => member.section).filter((value): value is string => Boolean(value)))],
    [members],
  );
  const needle = query.trim().toLowerCase();
  const shown = members.filter((member) => {
    if (section && member.section !== section) {
      return false;
    }
    if (!needle) {
      return true;
    }
    return [memberName(member), member.email, member.scoutRego, member.phone]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(needle));
  });
  const invited = members.filter((member) => member.accountStatus === "invited").length;

  return (
    <>
      <Panel
        title="Members"
        badge={members.length ? <span className="work-chip">{members.length}</span> : null}
        action={
          permissions.canManageMembers ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAddModal(true)}>
              <Icon name="user plus" /> Invite
            </button>
          ) : null
        }
      >
        <div className="list-tools">
          <label className="search-field">
            <Icon name="search" />
            <input
              type="search"
              placeholder="Search by name, email or rego"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search members"
            />
          </label>
          {sections.length > 1 ? (
            <div className="filter-chips" role="group" aria-label="Section">
              <button
                type="button"
                className={section ? "group-chip" : "group-chip is-on"}
                onClick={() => setSection(null)}
              >
                Everyone
              </button>
              {sections.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={section === value ? "group-chip is-on" : "group-chip"}
                  onClick={() => setSection(section === value ? null : value)}
                >
                  {sectionName(value)}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {invited > 0 ? (
          <p className="work-muted">
            {invited} invitation{invited === 1 ? " hasn't" : "s haven't"} been accepted yet.
          </p>
        ) : null}

        {loading && !data ? (
          <SkeletonRows count={4} />
        ) : shown.length === 0 ? (
          <EmptyState title={members.length ? "No one matches" : "No members yet"}>
            {members.length ? "Try a different name or section." : "Invite your leaders and helpers to get started."}
          </EmptyState>
        ) : (
          <ul className="member-list">
            {shown.map((member) => {
              const name = memberName(member);
              return (
                <li key={member._id}>
                  <button type="button" className="member-row" onClick={() => setActiveMemberId(member._id)}>
                    <Avatar name={name} size="lg" />
                    <span className="member-main">
                      <span className="member-name">
                        {name}
                        {member.accountStatus === "invited" ? (
                          <span className="pill pill-accent">Invited</span>
                        ) : null}
                      </span>
                      <span className="member-sub">{member.email || member.phone || "No contact details"}</span>
                    </span>
                    <span className="member-tags">
                      {sectionName(member.section) ? (
                        <span className="pill pill-brand">{sectionName(member.section)}</span>
                      ) : null}
                      {member.status && member.status !== "active" ? (
                        <span className="pill pill-muted">{member.status}</span>
                      ) : null}
                      {member.taskAvailabity != null ? (
                        <span className="member-load" title="Tasks at a time">
                          <Icon name="check square outline" />
                          {member.taskAvailabity}
                        </span>
                      ) : null}
                    </span>
                    <Icon name="angle right" className="member-chevron" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {activeMemberId ? (
        <MemberModal
          userId={activeMemberId}
          open={Boolean(activeMemberId)}
          onClose={() => setActiveMemberId(null)}
          onChanged={() => void refetch()}
        />
      ) : null}
      {showAddModal ? (
        <AddMemberModal open={showAddModal} onClose={() => setShowAddModal(false)} onAdded={() => void refetch()} />
      ) : null}
    </>
  );
}
