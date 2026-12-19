"use client";

import { useMutation } from "@apollo/client";
import { useEffect, useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_BOARDPOST } from "@/lib/client/queries";
import { ADD_BOARD_POST, DELETE_BOARD_POST, UPDATE_BOARD_POST } from "@/lib/client/mutations";
import type { BoardPost } from "@/lib/client/types";
import { fromLocalInput, toLocalDateInput } from "@/lib/client/taskChoices";
import ConfirmDialog from "@/components/ConfirmDialog";
import Sheet from "@/components/ui/Sheet";
import SwitchRow from "@/components/ui/SwitchRow";
import { useToast } from "@/components/work/Toast";

/** Notices sort by priority, highest first; pinning just puts one on top. */
const PINNED_PRIORITY = 10;

type FormState = {
  title: string;
  content: string;
  image: string;
  expiry: string;
  pinned: boolean;
  isPublic: boolean;
};

function toForm(post: BoardPost | null): FormState {
  return {
    title: post?.title ?? "",
    content: post?.content ?? "",
    image: post?.image ?? "",
    expiry: toLocalDateInput(post?.expiryDate),
    pinned: Number(post?.Priority ?? 0) > 0,
    isPublic: Boolean(post?.isPublic),
  };
}

function todayInput() {
  return toLocalDateInput(new Date().toISOString());
}

type Props = {
  post: BoardPost | null;
  open: boolean;
  groupSlug?: string;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
};

export default function BoardPostFormModal({
  post,
  open,
  groupSlug,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const isCreateMode = !post;
  const toast = useToast();
  const [form, setForm] = useState<FormState>(toForm(post));
  const [showImage, setShowImage] = useState(Boolean(post?.image));
  const [deleteCheckOpen, setDeleteCheckOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(toForm(post));
    setShowImage(Boolean(post?.image));
    setError(null);
  }, [post, open]);

  const refetchQueries = [{ query: QUERY_BOARDPOST, variables: { groupSlug } }];
  const [addBoardPost] = useMutation(ADD_BOARD_POST, { refetchQueries });
  const [updateBoardPost] = useMutation(UPDATE_BOARD_POST, { refetchQueries });
  const [deleteBoardPost] = useMutation(DELETE_BOARD_POST, { refetchQueries });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.title.trim() || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    const variables = {
      title: form.title.trim(),
      content: form.content,
      image: form.image.trim(),
      isPublic: form.isPublic,
      // "Show until" means to the end of that day, in the leader's time zone.
      expiryDate: fromLocalInput(form.expiry, "23:59"),
      priority: form.pinned ? Math.max(PINNED_PRIORITY, Number(post?.Priority ?? 0)) : 0,
    };
    const request = isCreateMode
      ? addBoardPost({ variables: { postData: variables } })
      : updateBoardPost({ variables: { postId: post?._id, postData: variables } });
    void request
      .then(() => {
        toast({ message: isCreateMode ? "Notice posted." : "Changes saved." });
        onSaved();
      })
      .catch((caught: Error) => setError(caught.message || "Couldn't save the notice."))
      .finally(() => setSaving(false));
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isCreateMode ? "New notice" : "Edit notice"}
      subtitle={isCreateMode ? "Shows in everyone's Notices on the dashboard." : undefined}
    >
      <form className="sheet-form" onSubmit={submit}>
        <label className="field-block">
          <span className="field-label">Headline</span>
          <input
            className="task-title-input"
            placeholder="e.g. Working bee this Saturday"
            value={form.title}
            onChange={(event) => set("title", event.target.value)}
            required
            autoFocus={isCreateMode}
          />
        </label>

        <label className="field-block">
          <span className="field-label">Message</span>
          <textarea
            className="text-input"
            rows={5}
            placeholder="Keep it short: what's happening, when, and what people need to do."
            value={form.content}
            onChange={(event) => set("content", event.target.value)}
          />
        </label>

        {showImage ? (
          <label className="field-block">
            <span className="field-label">Image link</span>
            <span className="input-with-icon">
              <Icon name="image outline" />
              <input
                type="url"
                className="text-input"
                placeholder="https://…"
                value={form.image}
                onChange={(event) => set("image", event.target.value)}
              />
            </span>
          </label>
        ) : (
          <button type="button" className="disclosure" onClick={() => setShowImage(true)}>
            <Icon name="image outline" />
            Add an image link
          </button>
        )}

        <label className="field-block field-narrow">
          <span className="field-label">Show until</span>
          <input
            type="date"
            className="text-input"
            min={todayInput()}
            value={form.expiry}
            onChange={(event) => set("expiry", event.target.value)}
          />
          <span className="field-help">
            {form.expiry ? "It disappears after this day." : "Leave empty to keep it up until you remove it."}
          </span>
        </label>

        <div className="switch-list">
          <SwitchRow
            label="Pin to the top"
            description="Shows above other notices."
            checked={form.pinned}
            onChange={(checked) => set("pinned", checked)}
          />
          <SwitchRow
            label="Show on the public page"
            description="Anyone with your group's link can see it, not just members."
            checked={form.isPublic}
            onChange={(checked) => set("isPublic", checked)}
          />
        </div>

        {error ? <p className="field-error">{error}</p> : null}

        <div className="sheet-actions">
          {!isCreateMode ? (
            <div className="sheet-actions-start">
              <button
                type="button"
                className="icon-btn danger"
                aria-label="Delete notice"
                onClick={() => setDeleteCheckOpen(true)}
              >
                <Icon name="trash alternate outline" />
              </button>
            </div>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!form.title.trim() || saving}>
            {saving ? "Saving…" : isCreateMode ? "Post notice" : "Save"}
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={deleteCheckOpen}
        header="Delete this notice?"
        message={`"${form.title}" will be removed for everyone.`}
        onCancel={() => setDeleteCheckOpen(false)}
        onConfirm={() => {
          void deleteBoardPost({ variables: { postId: post?._id } }).then(() => {
            setDeleteCheckOpen(false);
            toast({ message: "Notice deleted." });
            onDeleted();
          });
        }}
      />
    </Sheet>
  );
}
