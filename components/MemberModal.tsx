"use client";

import { roleLabel } from "@/lib/client/roleLabel";
import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useState } from "react";
import {
  Button,
  Dropdown,
  Form,
  FormField,
  Icon,
  Input,
  Message,
  Modal,
} from "semantic-ui-react";
import { QUERY_MEMBERS, QUERY_ROLES, QUERY_SINGLE_MEMBER } from "@/lib/client/queries";
import {
  ASSIGN_MEMBER_ROLE,
  REMOVE_MEMBER,
  REMOVE_MEMBER_ROLE,
  RESEND_INVITE,
  SET_MEMBER_STATUS,
  UPDATE_MEMBER,
} from "@/lib/client/mutations";
import type { Member, Role } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import ConfirmDialog from "@/components/ConfirmDialog";
import { Avatar } from "@/components/ui/Panel";

const emptyMember: Member = {
  _id: "",
  firstName: "",
  lastName: "",
  preferredName: "",
  scoutName: "",
  scoutRego: "",
  status: "",
  gender: "",
  dob: "",
  section: "",
  email: "",
  phone: "",
};

type Props = {
  userId: string;
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
};

export default function MemberModal({ userId, open, onClose, onChanged }: Props) {
  const { permissions } = usePermissions();
  const [memberData, setMemberData] = useState<Member>(emptyMember);
  const [removeCheckOpen, setRemoveCheckOpen] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const { data, refetch } = useQuery<{ singleMember: Member }>(QUERY_SINGLE_MEMBER, {
    variables: { userId },
  });
  const { data: rolesData } = useQuery<{ roles: Role[] }>(QUERY_ROLES);

  useEffect(() => {
    if (data?.singleMember) {
      setMemberData(data.singleMember);
    }
  }, [data]);

  useEffect(() => {
    setResendMessage(null);
  }, [userId]);

  const refetchQueries = [{ query: QUERY_MEMBERS }];
  const [updateMember] = useMutation(UPDATE_MEMBER, { refetchQueries });
  const [setMemberStatus] = useMutation(SET_MEMBER_STATUS, { refetchQueries });
  const [removeMember] = useMutation(REMOVE_MEMBER, { refetchQueries });
  const [assignMemberRole] = useMutation(ASSIGN_MEMBER_ROLE, { refetchQueries });
  const [removeMemberRole] = useMutation(REMOVE_MEMBER_ROLE, { refetchQueries });
  const [resendInvite, { loading: resendLoading }] = useMutation(RESEND_INVITE, {
    refetchQueries,
  });

  const canManage = Boolean(permissions.canManageMembers);
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setMemberData({ ...memberData, [name]: value });
  };

  const currentRoleIds = new Set((memberData.role ?? []).map((role) => role._id));
  const roleOptions = (rolesData?.roles ?? []).map((role) => ({
    text: roleLabel(role.name),
    value: role._id,
  }));

  return (
    <Modal open={open} onClose={onClose} size="small" className="task-sheet" aria-labelledby="member-sheet-title">
      <header className="sheet-head">
        <div className="profile-head">
          <Avatar name={[memberData.preferredName || memberData.firstName, memberData.lastName].filter(Boolean).join(" ") || memberData.displayName || "?"} size="lg" />
          <div>
            <h2 id="member-sheet-title">
              {[memberData.preferredName || memberData.firstName, memberData.lastName].filter(Boolean).join(" ") ||
                memberData.displayName ||
                "Member"}
            </h2>
            <div className="agenda-meta">
              {memberData.accountStatus === "invited" ? (
                <span className="pill pill-accent">Invited</span>
              ) : null}
              <span className={memberData.status === "inactive" ? "pill pill-muted" : "pill pill-ok"}>
                {memberData.status === "inactive" ? "Inactive" : "Active"}
              </span>
              {(memberData.role ?? []).length ? (
                <span>{(memberData.role ?? []).map((role) => roleLabel(role.name)).join(", ")}</span>
              ) : null}
            </div>
          </div>
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="sheet-body">
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            void updateMember({
              variables: {
                userId,
                user: {
                  firstName: memberData.firstName,
                  lastName: memberData.lastName,
                  preferredName: memberData.preferredName,
                  scoutName: memberData.scoutName,
                  scoutRego: memberData.scoutRego,
                  status: memberData.status,
                  gender: memberData.gender,
                  dob: memberData.dob,
                  section: memberData.section,
                  email: memberData.email,
                  phone: memberData.phone,
                },
              },
            }).then(() => onChanged());
          }}
        >
          <div className="form-grid">
          <FormField
            control={Input}
            value={memberData.firstName ?? ""}
            label="First name"
            name="firstName"
            onChange={handleChange}
            disabled={!canManage}
          />
          <FormField
            control={Input}
            value={memberData.lastName ?? ""}
            label="Last name"
            name="lastName"
            onChange={handleChange}
            disabled={!canManage}
          />
          <FormField
            control={Input}
            value={memberData.scoutName ?? ""}
            label="Scout name"
            name="scoutName"
            onChange={handleChange}
            disabled={!canManage}
          />
          <FormField
            control={Input}
            value={memberData.email ?? ""}
            label="Email"
            name="email"
            onChange={handleChange}
            disabled={!canManage}
          />
          <FormField
            control={Input}
            value={memberData.phone ?? ""}
            label="Phone"
            name="phone"
            onChange={handleChange}
            disabled={!canManage}
          />
          <FormField>
            <label htmlFor="member-section">Section</label>
            <select
              id="member-section"
              className="text-input"
              name="section"
              value={memberData.section ?? ""}
              disabled={!canManage}
              onChange={(event) => setMemberData({ ...memberData, section: event.target.value || null })}
            >
              <option value="">None</option>
              <option value="JOEYS">Joeys</option>
              <option value="CUBS">Cubs</option>
              <option value="SCOUTS">Scouts</option>
              <option value="VENT">Venturers</option>
              <option value="ROVER">Rovers</option>
              {memberData.section && !["JOEYS", "CUBS", "SCOUTS", "VENT", "ROVER"].includes(memberData.section) ? (
                <option value={memberData.section}>{memberData.section}</option>
              ) : null}
            </select>
          </FormField>
          </div>
          <FormField>
            <label>Roles</label>
            {(memberData.role ?? []).map((role) => (
              <span key={role._id} className="skill-chip role-chip">
                {roleLabel(role.name)}
                {canManage ? (
                  <button
                    type="button"
                    aria-label={`Remove role ${roleLabel(role.name)}`}
                    onClick={() =>
                      void removeMemberRole({
                        variables: { userId, roleId: role._id },
                      }).then(() => refetch())
                    }
                  >
                    <Icon name="close" />
                  </button>
                ) : null}
              </span>
            ))}
            {canManage ? (
              <Dropdown
                placeholder="Add role"
                selection
                options={roleOptions.filter((option) => !currentRoleIds.has(option.value))}
                onChange={(_event, dropdownData) => {
                  const roleId = String(dropdownData.value ?? "");
                  if (roleId) {
                    void assignMemberRole({ variables: { userId, roleId } }).then(() =>
                      refetch(),
                    );
                  }
                }}
              />
            ) : null}
          </FormField>
          {canManage && memberData.accountStatus === "invited" ? (
            <FormField>
              <Message info>
                This member hasn&apos;t created their account yet.
              </Message>
              <Button
                type="button"
                loading={resendLoading}
                onClick={() =>
                  void resendInvite({ variables: { userId } }).then(() => {
                    setResendMessage(`Invitation resent to ${memberData.email}.`);
                  })
                }
              >
                Resend Invite
              </Button>
              {resendMessage ? <Message positive>{resendMessage}</Message> : null}
            </FormField>
          ) : null}
          <div className="sheet-actions">
            {canManage ? (
              <div className="sheet-actions-start">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    void setMemberStatus({
                      variables: {
                        userId,
                        status: memberData.status === "inactive" ? "active" : "inactive",
                      },
                    }).then(() => {
                      void refetch();
                      onChanged();
                    })
                  }
                >
                  {memberData.status === "inactive" ? "Reactivate" : "Deactivate"}
                </button>
                <button
                  type="button"
                  className="icon-btn danger"
                  aria-label="Remove from group"
                  title="Remove from group"
                  onClick={() => setRemoveCheckOpen(true)}
                >
                  <Icon name="user delete" />
                </button>
              </div>
            ) : null}
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Close
            </button>
            {canManage ? (
              <button type="submit" className="btn btn-primary">
                Save
              </button>
            ) : null}
          </div>
        </Form>
      </div>
      <ConfirmDialog
        open={removeCheckOpen}
        header="Confirm Remove"
        message={`Remove ${memberData.displayName ?? "this member"} from the group?`}
        onCancel={() => setRemoveCheckOpen(false)}
        onConfirm={() => {
          void removeMember({ variables: { userId } }).then(() => {
            setRemoveCheckOpen(false);
            onClose();
            onChanged();
          });
        }}
      />
    </Modal>
  );
}
