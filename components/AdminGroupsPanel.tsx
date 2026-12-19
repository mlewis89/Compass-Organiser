"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useMemo, useState } from "react";
import { Icon } from "semantic-ui-react";
import {
  QUERY_ADMIN_GROUP_MEMBERS,
  QUERY_ADMIN_GROUPS,
  QUERY_ORPHANED_USERS,
  QUERY_ROLES,
} from "@/lib/client/queries";
import {
  ASSIGN_USER_TO_GROUP,
  CREATE_GROUP,
  REMOVE_USER_FROM_GROUP,
  UPDATE_GROUP,
} from "@/lib/client/mutations";
import type { AdminGroup, Member, Role } from "@/lib/client/types";
import { roleLabel } from "@/lib/client/roleLabel";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Avatar, EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";
import Sheet from "@/components/ui/Sheet";
import { useToast } from "@/components/work/Toast";

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function personName(person: Pick<Member, "displayName" | "firstName" | "lastName" | "email">) {
  return (
    person.displayName?.trim() ||
    [person.firstName, person.lastName].filter(Boolean).join(" ").trim() ||
    person.email ||
    "Unnamed"
  );
}

function errorText(caught: unknown) {
  return caught instanceof Error && caught.message ? caught.message : "Something went wrong. Try again.";
}

/** New group: name, and a web address made from it that can be tweaked. */
function NewGroupSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (groupId: string) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createGroup, { loading }] = useMutation(CREATE_GROUP, {
    refetchQueries: ["AdminGroups"],
    awaitRefetchQueries: true,
  });
  const finalSlug = slugTouched ? slug : slugify(name);

  const close = () => {
    setName("");
    setSlug("");
    setSlugTouched(false);
    setError(null);
    onClose();
  };

  return (
    <Sheet open={open} onClose={close} title="New group" subtitle="Leaders can be added once it exists.">
      <form
        className="sheet-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim() || !finalSlug || loading) {
            return;
          }
          setError(null);
          void createGroup({ variables: { group: { name: name.trim(), slug: finalSlug } } })
            .then((result) => {
              const created = result.data?.createGroup as AdminGroup | undefined;
              toast({ message: `${created?.name ?? "Group"} created.` });
              if (created?._id) {
                onCreated(created._id);
              }
              close();
            })
            .catch((caught) => setError(errorText(caught)));
        }}
      >
        <label className="field-block">
          <span className="field-label">Name</span>
          <input
            className="task-title-input"
            placeholder="e.g. 1st Riverbend Scouts"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoFocus
          />
        </label>
        <label className="field-block">
          <span className="field-label">Web address</span>
          <span className="slug-field">
            <span className="slug-prefix">/r/</span>
            <input
              className="text-input"
              value={finalSlug}
              onChange={(event) => {
                setSlugTouched(true);
                setSlug(slugify(event.target.value));
              }}
              required
            />
          </span>
          <span className="field-help">Used in the group&apos;s QR code link. Lowercase letters, numbers and dashes.</span>
        </label>
        {error ? <p className="field-error">{error}</p> : null}
        <div className="sheet-actions">
          <button type="button" className="btn btn-ghost" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim() || !finalSlug || loading}>
            {loading ? "Creating…" : "Create group"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

export default function AdminGroupsPanel() {
  const toast = useToast();
  const { data: groupsData, loading: groupsLoading } = useQuery<{ adminGroups: AdminGroup[] }>(QUERY_ADMIN_GROUPS);
  const { data: orphansData } = useQuery<{ orphanedUsers: Member[] }>(QUERY_ORPHANED_USERS);
  const { data: rolesData } = useQuery<{ roles: Role[] }>(QUERY_ROLES);

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [addUserId, setAddUserId] = useState("");
  const [addRoleIds, setAddRoleIds] = useState<string[]>([]);
  const [orphanGroup, setOrphanGroup] = useState<Record<string, string>>({});
  const [confirmRemove, setConfirmRemove] = useState<Member | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);

  const groups = useMemo(
    () => [...(groupsData?.adminGroups ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [groupsData?.adminGroups],
  );
  const orphans = orphansData?.orphanedUsers ?? [];
  const roles = rolesData?.roles ?? [];
  const selected = groups.find((group) => group._id === selectedGroupId) ?? groups[0] ?? null;
  const activeGroups = groups.filter((group) => group.status === "active");
  const visibleGroups = search.trim()
    ? groups.filter((group) =>
        `${group.name} ${group.slug}`.toLowerCase().includes(search.trim().toLowerCase()),
      )
    : groups;

  const { data: membersData, loading: membersLoading } = useQuery<{ adminGroupMembers: Member[] }>(
    QUERY_ADMIN_GROUP_MEMBERS,
    { variables: { groupId: selected?._id }, skip: !selected },
  );
  const members = useMemo(
    () => [...(membersData?.adminGroupMembers ?? [])].sort((a, b) => personName(a).localeCompare(personName(b))),
    [membersData?.adminGroupMembers],
  );

  const refetchQueries = ["AdminGroups", "OrphanedUsers", "AdminGroupMembers"];
  const [updateGroup, { loading: updating }] = useMutation(UPDATE_GROUP, { refetchQueries });
  const [assignUser, { loading: assigning }] = useMutation(ASSIGN_USER_TO_GROUP, { refetchQueries });
  const [removeUser] = useMutation(REMOVE_USER_FROM_GROUP, { refetchQueries });

  const setStatus = (group: AdminGroup, status: "active" | "inactive") =>
    void updateGroup({ variables: { groupId: group._id, group: { status } } })
      .then(() => toast({ message: `${group.name} is now ${status === "active" ? "active" : "switched off"}.` }))
      .catch((caught) => toast({ message: errorText(caught) }));

  const assign = (userId: string, groupId: string, roleIds: string[], label: string) =>
    assignUser({ variables: { userId, groupId, roleIds } })
      .then(() => toast({ message: `${label} added to ${groups.find((g) => g._id === groupId)?.name ?? "the group"}.` }))
      .catch((caught) => {
        toast({ message: errorText(caught) });
        throw caught;
      });

  return (
    <div className="admin-groups">
      <div className="split-grid admin-split">
        <Panel
          title="Groups"
          badge={groups.length ? <span className="count-badge count-badge-muted">{groups.length}</span> : null}
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowNew(true)}>
              <Icon name="plus" /> New group
            </button>
          }
        >
          {groups.length > 6 ? (
            <label className="search-field">
              <Icon name="search" />
              <input
                type="search"
                placeholder="Search groups"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          ) : null}
          {groupsLoading && !groupsData ? (
            <SkeletonRows count={4} />
          ) : visibleGroups.length === 0 ? (
            <EmptyState title={groups.length ? "No match" : "No groups yet"}>
              {groups.length ? "Try another name." : "Create the first one to get started."}
            </EmptyState>
          ) : (
            <ul className="member-list">
              {visibleGroups.map((group) => {
                const isSelected = group._id === selected?._id;
                return (
                  <li key={group._id}>
                    <button
                      type="button"
                      className={isSelected ? "member-row is-selected" : "member-row"}
                      aria-current={isSelected ? "true" : undefined}
                      onClick={() => {
                        setSelectedGroupId(group._id);
                        setAddUserId("");
                        setAddRoleIds([]);
                      }}
                    >
                      <Avatar name={group.name} />
                      <span className="member-main">
                        <span className="member-name">
                          {group.name}
                          {group.status !== "active" ? <span className="pill pill-muted">Off</span> : null}
                        </span>
                        <span className="member-sub">/r/{group.slug}</span>
                      </span>
                      <span className="member-load" title="Members">
                        <Icon name="user outline" />
                        {group.memberCount ?? 0}
                      </span>
                      <Icon name="chevron right" className="member-chevron" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        {selected ? (
          <section className="work-panel">
            <header className="admin-group-head">
              <Avatar name={selected.name} size="lg" />
              <div className="admin-group-title">
                <h2>{selected.name}</h2>
                <p>
                  /r/{selected.slug} · {selected.memberCount ?? 0} member{selected.memberCount === 1 ? "" : "s"}
                </p>
              </div>
              <span className={selected.status === "active" ? "pill pill-ok" : "pill pill-muted"}>
                {selected.status === "active" ? "Active" : "Switched off"}
              </span>
            </header>

            <h3 className="admin-subhead">Members</h3>
            {membersLoading && !membersData ? (
              <SkeletonRows count={3} />
            ) : members.length === 0 ? (
              <EmptyState title="No members yet">Add someone below to get this group started.</EmptyState>
            ) : (
              <ul className="member-list">
                {members.map((member) => {
                  const name = personName(member);
                  return (
                    <li key={member._id} className="member-row member-row-static">
                      <Avatar name={name} />
                      <span className="member-main">
                        <span className="member-name">
                          {name}
                          {member.accountStatus && member.accountStatus !== "active" ? (
                            <span className="pill pill-warn">{member.accountStatus}</span>
                          ) : null}
                        </span>
                        <span className="member-sub">{member.email}</span>
                      </span>
                      <span className="member-tags role-tags">
                        {(member.role ?? []).slice(0, 2).map((role) => (
                          <span key={role._id} className="pill pill-muted">
                            {roleLabel(role.name)}
                          </span>
                        ))}
                        {(member.role ?? []).length > 2 ? (
                          <span className="pill pill-muted">+{(member.role ?? []).length - 2}</span>
                        ) : null}
                      </span>
                      <button
                        type="button"
                        className="icon-btn danger"
                        aria-label={`Remove ${name} from ${selected.name}`}
                        onClick={() => setConfirmRemove(member)}
                      >
                        <Icon name="user delete" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <form
              className="admin-add"
              onSubmit={(event) => {
                event.preventDefault();
                const person = orphans.find((user) => user._id === addUserId);
                if (!person) {
                  return;
                }
                void assign(person._id, selected._id, addRoleIds, personName(person))
                  .then(() => {
                    setAddUserId("");
                    setAddRoleIds([]);
                  })
                  .catch(() => undefined);
              }}
            >
              <h3 className="admin-subhead">Add someone without a group</h3>
              {orphans.length === 0 ? (
                <p className="work-muted">
                  Everyone with an account is in a group. To bring in someone new, invite them from the group&apos;s
                  Settings → Members.
                </p>
              ) : (
                <>
                  <select
                    className="text-input"
                    aria-label="Person to add"
                    value={addUserId}
                    onChange={(event) => setAddUserId(event.target.value)}
                  >
                    <option value="">Choose a person…</option>
                    {orphans.map((user) => (
                      <option key={user._id} value={user._id}>
                        {personName(user)}
                        {user.email && user.email !== personName(user) ? ` (${user.email})` : ""}
                      </option>
                    ))}
                  </select>
                  {addUserId ? (
                    <div className="field-block">
                      <span className="field-label">
                        Roles <span className="work-muted">optional</span>
                      </span>
                      <div className="choice-chips">
                        {roles.map((role) => {
                          const on = addRoleIds.includes(role._id);
                          return (
                            <button
                              key={role._id}
                              type="button"
                              aria-pressed={on}
                              className={on ? "group-chip is-on" : "group-chip"}
                              onClick={() =>
                                setAddRoleIds((current) =>
                                  on ? current.filter((id) => id !== role._id) : [...current, role._id],
                                )
                              }
                            >
                              {roleLabel(role.name)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                  <div className="report-actions">
                    <button type="submit" className="btn btn-primary btn-sm" disabled={!addUserId || assigning}>
                      {assigning ? "Adding…" : `Add to ${selected.name}`}
                    </button>
                  </div>
                </>
              )}
            </form>

            <div className="admin-danger">
              <div>
                <strong>{selected.status === "active" ? "Switch this group off" : "Switch this group back on"}</strong>
                <p className="work-muted">
                  {selected.status === "active"
                    ? "Members lose access and its QR code stops working. Nothing is deleted."
                    : "Members get access again and its QR code works."}
                </p>
              </div>
              <button
                type="button"
                className={selected.status === "active" ? "btn btn-ghost btn-sm btn-danger" : "btn btn-primary btn-sm"}
                disabled={updating}
                onClick={() =>
                  selected.status === "active" ? setConfirmDeactivate(true) : setStatus(selected, "active")
                }
              >
                {selected.status === "active" ? "Switch off" : "Switch on"}
              </button>
            </div>
          </section>
        ) : null}
      </div>

      <Panel
        title="People without a group"
        badge={orphans.length ? <span className="count-badge">{orphans.length}</span> : null}
      >
        <p className="work-muted">They have an account but can&apos;t see anything until they&apos;re in a group.</p>
        {orphans.length === 0 ? (
          <EmptyState title="All sorted">Everyone with an account belongs to a group.</EmptyState>
        ) : (
          <ul className="member-list">
            {orphans.map((user) => {
              const name = personName(user);
              const groupId = orphanGroup[user._id] ?? "";
              return (
                <li key={user._id} className="member-row member-row-static orphan-row">
                  <Avatar name={name} />
                  <span className="member-main">
                    <span className="member-name">{name}</span>
                    <span className="member-sub">{user.email}</span>
                  </span>
                  <select
                    className="text-input"
                    aria-label={`Group for ${name}`}
                    value={groupId}
                    onChange={(event) => setOrphanGroup((current) => ({ ...current, [user._id]: event.target.value }))}
                  >
                    <option value="">Choose a group…</option>
                    {activeGroups.map((group) => (
                      <option key={group._id} value={group._id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!groupId || assigning}
                    onClick={() => void assign(user._id, groupId, [], name).catch(() => undefined)}
                  >
                    Add
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <NewGroupSheet open={showNew} onClose={() => setShowNew(false)} onCreated={setSelectedGroupId} />

      <ConfirmDialog
        open={Boolean(confirmRemove)}
        header="Remove from group?"
        message={
          confirmRemove && selected
            ? `${personName(confirmRemove)} will lose access to ${selected.name}. Their account stays.`
            : ""
        }
        onCancel={() => setConfirmRemove(null)}
        onConfirm={() => {
          const member = confirmRemove;
          setConfirmRemove(null);
          if (!member || !selected) {
            return;
          }
          void removeUser({ variables: { userId: member._id, groupId: selected._id } })
            .then(() => toast({ message: `${personName(member)} removed from ${selected.name}.` }))
            .catch((caught) => toast({ message: errorText(caught) }));
        }}
      />
      <ConfirmDialog
        open={confirmDeactivate}
        header={`Switch off ${selected?.name ?? "this group"}?`}
        message="Members lose access and its QR code stops working. You can switch it back on any time."
        onCancel={() => setConfirmDeactivate(false)}
        onConfirm={() => {
          setConfirmDeactivate(false);
          if (selected) {
            setStatus(selected, "inactive");
          }
        }}
      />
    </div>
  );
}
