"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_MEMBERS, QUERY_ROLES } from "@/lib/client/queries";
import { INVITE_MEMBER } from "@/lib/client/mutations";
import type { Role } from "@/lib/client/types";
import { roleLabel } from "@/lib/client/roleLabel";
import Sheet from "@/components/ui/Sheet";

type Props = {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
};

type Sent = { email: string; invitationSent: boolean };

export default function AddMemberModal({ open, onClose, onAdded }: Props) {
  const [email, setEmail] = useState("");
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [sent, setSent] = useState<Sent | null>(null);
  const { data: rolesData } = useQuery<{ roles: Role[] }>(QUERY_ROLES, { skip: !open });
  const [inviteMember, { error, loading, reset }] = useMutation(INVITE_MEMBER, {
    refetchQueries: [{ query: QUERY_MEMBERS }],
  });
  const roles = rolesData?.roles ?? [];
  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const startOver = () => {
    setEmail("");
    setRoleIds([]);
    setSent(null);
    reset();
  };

  const handleClose = () => {
    startOver();
    onClose();
  };

  const toggleRole = (id: string) =>
    setRoleIds((current) => (current.includes(id) ? current.filter((r) => r !== id) : [...current, id]));

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title={sent ? "Invite sent" : "Invite someone"}
      subtitle={sent ? undefined : "They'll get access to this group's tasks, events and notices."}
    >
      {sent ? (
        <div className="sheet-form">
          <div className="sent-card" role="status">
            <span className="sent-icon">
              <Icon name="check" />
            </span>
            <p>
              {sent.invitationSent ? (
                <>
                  We&apos;ve emailed <b>{sent.email}</b> a link to join. Their roles will be waiting when they
                  create their account.
                </>
              ) : (
                <>
                  <b>{sent.email}</b> already had an account, so they&apos;re in the group now.
                </>
              )}
            </p>
          </div>
          <div className="sheet-actions">
            <button type="button" className="btn btn-ghost" onClick={startOver}>
              Invite another
            </button>
            <button type="button" className="btn btn-primary" onClick={handleClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form
          className="sheet-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!emailLooksValid || loading) {
              return;
            }
            const address = email.trim();
            void inviteMember({ variables: { member: { email: address, roleIds } } })
              .then((result) => {
                setSent({
                  email: address,
                  invitationSent: Boolean(result.data?.inviteMember?.invitationSent),
                });
                onAdded();
              })
              .catch(() => undefined);
          }}
        >
          <label className="field-block">
            <span className="field-label">Email</span>
            <span className="input-with-icon">
              <Icon name="mail outline" />
              <input
                type="email"
                className="text-input"
                placeholder="name@example.com"
                autoComplete="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoFocus
              />
            </span>
          </label>

          <div className="field-block">
            <span className="field-label" id="invite-roles-label">
              Roles <span className="work-muted">optional</span>
            </span>
            {roles.length ? (
              <div className="choice-chips" role="group" aria-labelledby="invite-roles-label">
                {roles.map((role) => {
                  const on = roleIds.includes(role._id);
                  return (
                    <button
                      key={role._id}
                      type="button"
                      aria-pressed={on}
                      className={on ? "group-chip is-on" : "group-chip"}
                      onClick={() => toggleRole(role._id)}
                    >
                      {on ? <Icon name="check" /> : null}
                      {roleLabel(role.name)}
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="field-help">Loading roles…</span>
            )}
            <span className="field-help">You can change these later from their profile.</span>
          </div>

          {error ? <p className="field-error">{error.message}</p> : null}

          <div className="sheet-actions">
            <button type="button" className="btn btn-ghost" onClick={handleClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!emailLooksValid || loading}>
              {loading ? "Sending…" : "Send invite"}
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
