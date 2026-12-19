"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useMemo, useState } from "react";
import { Icon, Message } from "semantic-ui-react";
import { EmptyState, Panel, SkeletonRows } from "@/components/ui/Panel";
import {
  QUERY_GROUP_SKILLS,
  QUERY_USER_SKILLS,
} from "@/lib/client/queries";
import {
  ARCHIVE_SKILL,
  CREATE_SKILL,
  UPDATE_SKILL_CATALOG,
} from "@/lib/client/mutations";
import type { Skill } from "@/lib/client/types";

export default function GroupSkillsPanel() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const { data, refetch, loading } = useQuery<{ groupSkills: Skill[] }>(
    QUERY_GROUP_SKILLS,
    { variables: { includeArchived } },
  );
  const { data: catalogData } = useQuery<{ pageSkills: Skill[] }>(QUERY_USER_SKILLS);

  const [createSkill, { loading: creating }] = useMutation(CREATE_SKILL, {
    refetchQueries: [{ query: QUERY_USER_SKILLS }, { query: QUERY_GROUP_SKILLS }],
  });
  const [updateSkill] = useMutation(UPDATE_SKILL_CATALOG);
  const [archiveSkill] = useMutation(ARCHIVE_SKILL);

  const skills = data?.groupSkills ?? [];
  const parentOptions = useMemo(() => {
    const visible = catalogData?.pageSkills ?? [];
    return visible.filter((skill) => !skill.parentId);
  }, [catalogData?.pageSkills]);
  const parentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const skill of [...skills, ...(catalogData?.pageSkills ?? [])]) {
      map.set(skill._id, skill.name ?? "");
    }
    return map;
  }, [skills, catalogData?.pageSkills]);

  const refresh = async () => {
    await refetch();
  };

  const handleCreate = async () => {
    setError(null);
    setMessage(null);
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    try {
      await createSkill({
        variables: {
          skill: { name: name.trim(), parentId: parentId || undefined },
        },
      });
      setName("");
      setParentId("");
      setMessage("Skill created");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create skill");
    }
  };

  return (
    <Panel
      title="Group skills"
      badge={skills.length ? <span className="work-chip">{skills.length}</span> : null}
      action={
        <label className="inline-check">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(event) => setIncludeArchived(event.target.checked)}
          />
          Show archived
        </label>
      }
    >
      <p className="work-muted">
        Skills made for this group, including ones added on tasks. Members pick these on their
        profile so we can suggest tasks that suit them.
      </p>

      <form
        className="add-row"
        onSubmit={(event) => {
          event.preventDefault();
          void handleCreate();
        }}
      >
        <input
          className="text-input"
          placeholder="New skill, e.g. First aid"
          aria-label="New skill name"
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

      {error ? <Message negative content={error} /> : null}
      {message ? <Message positive content={message} /> : null}

      {loading ? (
        <SkeletonRows count={3} />
      ) : skills.length === 0 ? (
        <EmptyState title="No group skills yet">Add the first one above.</EmptyState>
      ) : (
        <ul className="member-list">
          {skills.map((skill) => {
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
                      void updateSkill({
                        variables: { skillId: skill._id, skill: { name: next } },
                      }).then(() => refresh());
                    }}
                  />
                  <span className="member-sub">
                    {skill.parentId ? `Under ${parentNameById.get(skill.parentId) ?? "another skill"} · ` : ""}
                    {skill.taskCount ?? 0} task{skill.taskCount === 1 ? "" : "s"} · {skill.userCount ?? 0}{" "}
                    {skill.userCount === 1 ? "person" : "people"}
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
                    void action.then(() => refresh());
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
  );
}
