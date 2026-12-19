"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useMemo, useState } from "react";
import { Icon } from "semantic-ui-react";
import {
  QUERY_ADMIN_GROUP_SKILLS,
  QUERY_PLATFORM_SKILLS,
} from "@/lib/client/queries";
import {
  ARCHIVE_SKILL,
  CREATE_PLATFORM_SKILL,
  MERGE_SKILLS,
  PROMOTE_GROUP_SKILL,
  UPDATE_SKILL_CATALOG,
} from "@/lib/client/mutations";
import type { Skill } from "@/lib/client/types";
import ConfirmDialog from "@/components/ConfirmDialog";
import SearchMultiSelect from "@/components/SearchMultiSelect";
import { EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";
import { useToast } from "@/components/work/Toast";

function skillLabel(skill: Skill) {
  const where = skill.scope === "platform" ? "shared" : (skill.group?.name ?? "a group");
  const note = skill.status === "archived" ? ", archived" : skill.status === "pending" ? ", pending" : "";
  return `${skill.name} (${where}${note})`;
}

function usage(skill: Skill) {
  const tasks = skill.taskCount ?? 0;
  const people = skill.userCount ?? 0;
  return `${tasks} task${tasks === 1 ? "" : "s"} · ${people} ${people === 1 ? "person" : "people"}`;
}

export default function PlatformSkillsPanel() {
  const [includeArchivedGroups, setIncludeArchivedGroups] = useState(false);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergeSourceIds, setMergeSourceIds] = useState<string[]>([]);

  const {
    data: platformData,
    refetch: refetchPlatform,
    loading: loadingPlatform,
  } = useQuery<{ platformSkills: Skill[] }>(QUERY_PLATFORM_SKILLS);

  const {
    data: groupData,
    refetch: refetchGroups,
    loading: loadingGroups,
  } = useQuery<{ adminGroupSkills: Skill[] }>(QUERY_ADMIN_GROUP_SKILLS, {
    variables: { includeArchived: includeArchivedGroups },
  });

  const [createSkill, { loading: creating }] = useMutation(CREATE_PLATFORM_SKILL);
  const [updateSkill] = useMutation(UPDATE_SKILL_CATALOG);
  const [archiveSkill] = useMutation(ARCHIVE_SKILL);
  const [promoteSkill, { loading: promoting }] = useMutation(PROMOTE_GROUP_SKILL);
  const [mergeSkills, { loading: merging }] = useMutation(MERGE_SKILLS);

  const platformCatalog = platformData?.platformSkills ?? [];
  const platformDefaults = platformCatalog.filter(
    (skill) => skill.status !== "pending",
  );
  const groupSkills = groupData?.adminGroupSkills ?? [];
  const parentOptions = useMemo(
    () =>
      platformDefaults.filter(
        (skill) => !skill.parentId && skill.status === "approved",
      ),
    [platformDefaults],
  );
  const parentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const skill of [...platformCatalog, ...groupSkills]) {
      map.set(skill._id, skill.name ?? "");
    }
    return map;
  }, [platformCatalog, groupSkills]);

  const mergeCandidates = useMemo(() => {
    const byId = new Map<string, Skill>();
    for (const skill of [...platformCatalog, ...groupSkills]) {
      byId.set(skill._id, skill);
    }
    return [...byId.values()].sort((a, b) =>
      (a.name ?? "").localeCompare(b.name ?? ""),
    );
  }, [platformCatalog, groupSkills]);

  const mergeTarget =
    mergeCandidates.find((skill) => skill._id === mergeTargetId) ?? null;
  const mergeSources = mergeCandidates.filter((skill) =>
    mergeSourceIds.includes(skill._id),
  );
  const mergeSourceTaskCount = mergeSources.reduce(
    (sum, skill) => sum + (skill.taskCount ?? 0),
    0,
  );
  const mergeSourceUserCount = mergeSources.reduce(
    (sum, skill) => sum + (skill.userCount ?? 0),
    0,
  );
  const canMerge =
    mergeTarget?.scope === "platform" &&
    mergeSources.length > 0 &&
    !mergeSourceIds.includes(mergeTargetId);

  const refresh = async () => {
    await Promise.all([refetchPlatform(), refetchGroups()]);
  };

  const fail = (caught: unknown) =>
    toast({ message: caught instanceof Error && caught.message ? caught.message : "Something went wrong." });

  const query = search.trim().toLowerCase();
  const shownPlatform = query
    ? platformDefaults.filter((skill) => (skill.name ?? "").toLowerCase().includes(query))
    : platformDefaults;
  const keepOptions = mergeCandidates
    .filter((skill) => skill.scope === "platform" && skill.status === "approved")
    .map((skill) => ({ key: skill._id, value: skill._id, text: skill.name ?? "Unnamed", description: usage(skill) }));
  const sourceOptions = mergeCandidates
    .filter((skill) => skill._id !== mergeTargetId)
    .map((skill) => ({ key: skill._id, value: skill._id, text: skillLabel(skill), description: usage(skill) }));

  return (
    <div className="admin-skills split-grid">
      <Panel
        title="Shared skills"
        badge={platformDefaults.length ? <span className="count-badge count-badge-muted">{platformDefaults.length}</span> : null}
      >
        <p className="work-muted">Every group sees these in its skill pickers. Rename one by editing its name.</p>
        <form
          className="add-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) {
              return;
            }
            void createSkill({ variables: { skill: { name: name.trim(), parentId: parentId || undefined } } })
              .then(() => {
                toast({ message: `"${name.trim()}" added.` });
                setName("");
                setParentId("");
                return refresh();
              })
              .catch(fail);
          }}
        >
          <input
            className="text-input"
            placeholder="New shared skill, e.g. First aid"
            aria-label="New shared skill name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <select
            className="text-input"
            aria-label="Parent skill (optional)"
            value={parentId}
            onChange={(event) => setParentId(event.target.value)}
          >
            <option value="">No parent</option>
            {parentOptions.map((skill) => (
              <option key={skill._id} value={skill._id}>
                Under {skill.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary" disabled={creating || !name.trim()}>
            {creating ? "Adding…" : "Add"}
          </button>
        </form>
        {platformDefaults.length > 8 ? (
          <label className="search-field admin-search">
            <Icon name="search" />
            <input
              type="search"
              placeholder="Search shared skills"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        ) : null}
        {loadingPlatform && !platformData ? (
          <SkeletonRows count={4} />
        ) : shownPlatform.length === 0 ? (
          <EmptyState title={platformDefaults.length ? "No match" : "No shared skills yet"}>
            {platformDefaults.length ? "Try another word." : "Add the first one above."}
          </EmptyState>
        ) : (
          <ul className="member-list">
            {shownPlatform.map((skill) => {
              const archived = skill.status === "archived";
              return (
                <li key={skill._id} className={archived ? "skill-row is-archived" : "skill-row"}>
                  <span className="unit-icon" aria-hidden="true">
                    <Icon name="wrench" />
                  </span>
                  <span className="member-main">
                    <input
                      className="inline-edit"
                      aria-label={`Rename ${skill.name ?? "skill"}`}
                      defaultValue={skill.name ?? ""}
                      onBlur={(event) => {
                        const next = event.target.value.trim();
                        if (!next || next === skill.name) {
                          return;
                        }
                        void updateSkill({ variables: { skillId: skill._id, skill: { name: next } } })
                          .then(() => {
                            toast({ message: `Renamed to "${next}".` });
                            return refresh();
                          })
                          .catch(fail);
                      }}
                    />
                    <span className="member-sub">
                      {skill.parentId ? `Under ${parentNameById.get(skill.parentId) ?? "another skill"} · ` : ""}
                      {usage(skill)}
                    </span>
                  </span>
                  {archived ? <span className="pill pill-muted">Archived</span> : null}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const action = archived
                        ? updateSkill({ variables: { skillId: skill._id, skill: { status: "approved" } } })
                        : archiveSkill({ variables: { skillId: skill._id } });
                      void action
                        .then(() => {
                          toast({ message: archived ? `"${skill.name}" restored.` : `"${skill.name}" archived.` });
                          return refresh();
                        })
                        .catch(fail);
                    }}
                  >
                    {archived ? "Restore" : "Archive"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="admin-side">
        <Panel
          title="Made by groups"
          badge={groupSkills.length ? <span className="count-badge count-badge-muted">{groupSkills.length}</span> : null}
          action={
            <label className="inline-check">
              <input
                type="checkbox"
                checked={includeArchivedGroups}
                onChange={(event) => setIncludeArchivedGroups(event.target.checked)}
              />
              Show archived
            </label>
          }
        >
          <p className="work-muted">
            Skills a group added for itself. Share one to offer it to every group; its tasks and people stay linked.
          </p>
          {loadingGroups && !groupData ? (
            <SkeletonRows count={3} />
          ) : groupSkills.length === 0 ? (
            <EmptyState title="None yet">Skills groups make for themselves show up here.</EmptyState>
          ) : (
            <ul className="member-list">
              {groupSkills.map((skill) => {
                const archived = skill.status === "archived";
                return (
                  <li key={skill._id} className={archived ? "skill-row is-archived" : "skill-row"}>
                    <span className="member-main">
                      <span className="member-name">
                        {skill.name}
                        {archived ? <span className="pill pill-muted">Archived</span> : null}
                      </span>
                      <span className="member-sub">
                        {skill.group?.name ?? "A group"}
                        {skill.parentId ? ` · under ${parentNameById.get(skill.parentId) ?? "another skill"}` : ""} ·{" "}
                        {usage(skill)}
                      </span>
                    </span>
                    {!archived ? (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={promoting}
                        onClick={() =>
                          void promoteSkill({ variables: { skillId: skill._id } })
                            .then(() => {
                              toast({ message: `"${skill.name}" is now shared with every group.` });
                              return refresh();
                            })
                            .catch(fail)
                        }
                      >
                        Share
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Merge duplicates">
          <p className="work-muted">
            Same skill under different names? Pick the shared one to keep, then the ones to fold into it. Their tasks
            and people move across.
          </p>
          <div className="merge-steps">
            <div className="field-block">
              <span className="field-label">1. Keep</span>
              <select
                className="text-input"
                aria-label="Skill to keep"
                value={mergeTargetId}
                onChange={(event) => {
                  const id = event.target.value;
                  setMergeTargetId(id);
                  setMergeSourceIds((current) => current.filter((sourceId) => sourceId !== id));
                }}
              >
                <option value="">Choose a shared skill…</option>
                {keepOptions.map((option) => (
                  <option key={option.key} value={option.value}>
                    {option.text}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-block">
              <span className="field-label">2. Fold in</span>
              <SearchMultiSelect
                className="merge-sources"
                placeholder={mergeTargetId ? "Search skills to merge…" : "Choose the one to keep first"}
                aria-label="Skills to merge"
                options={sourceOptions}
                value={mergeSourceIds}
                disabled={!mergeTargetId}
                onChange={(ids) => setMergeSourceIds(ids.filter((id) => id !== mergeTargetId))}
              />
            </div>
            {canMerge && mergeTarget ? (
              <p className="merge-summary">
                <Icon name="info circle" />
                {mergeSources.length} skill{mergeSources.length === 1 ? "" : "s"} will become{" "}
                <b>{mergeTarget.name}</b>. {mergeSourceTaskCount} task{mergeSourceTaskCount === 1 ? "" : "s"} and{" "}
                {mergeSourceUserCount} {mergeSourceUserCount === 1 ? "person" : "people"} move across.
              </p>
            ) : null}
            <div className="report-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!canMerge || merging}
                onClick={() => setConfirmMerge(true)}
              >
                {merging ? "Merging…" : "Merge"}
              </button>
            </div>
          </div>
        </Panel>
      </div>

      <ConfirmDialog
        open={confirmMerge}
        header="Merge these skills?"
        message={
          mergeTarget
            ? `${mergeSources.map((skill) => skill.name).join(", ")} will be folded into ${mergeTarget.name}. This can't be undone.`
            : ""
        }
        onCancel={() => setConfirmMerge(false)}
        onConfirm={() => {
          setConfirmMerge(false);
          if (!canMerge || !mergeTarget) {
            return;
          }
          void mergeSkills({
            variables: { targetId: mergeTarget._id, sourceIds: mergeSources.map((skill) => skill._id) },
          })
            .then(() => {
              toast({ message: `Merged into "${mergeTarget.name}".` });
              setMergeSourceIds([]);
              return refresh();
            })
            .catch(fail);
        }}
      />
    </div>
  );
}
