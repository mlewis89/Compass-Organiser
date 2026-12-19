"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useState } from "react";
import { Icon } from "semantic-ui-react";
import { QUERY_EVENTS, QUERY_SINGLE_EVENT } from "@/lib/client/queries";
import { ADD_EVENT, DELETE_EVENT, UPDATE_EVENT } from "@/lib/client/mutations";
import type { EventItem } from "@/lib/client/types";
import { fromLocalInput, toLocalDateTimeInput } from "@/lib/client/taskChoices";
import ConfirmDialog from "@/components/ConfirmDialog";
import Sheet from "@/components/ui/Sheet";
import SwitchRow from "@/components/ui/SwitchRow";
import { useToast } from "@/components/work/Toast";

const STATUS_CHOICES = [
  { value: "planned", label: "Planned" },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
];

type FormState = {
  title: string;
  start: string;
  end: string;
  location: string;
  description: string;
  plan: string;
  riskManagement: string;
  status: string;
  cost: string;
  isPublic: boolean;
};

const emptyForm: FormState = {
  title: "",
  start: "",
  end: "",
  location: "",
  description: "",
  plan: "",
  riskManagement: "",
  status: "planned",
  cost: "",
  isPublic: false,
};

function toForm(event: EventItem): FormState {
  return {
    title: event.title ?? "",
    start: toLocalDateTimeInput(event.startDate),
    end: toLocalDateTimeInput(event.endDate),
    location: event.location ?? "",
    description: event.description ?? "",
    plan: event.plan ?? "",
    riskManagement: event.riskManagement ?? "",
    status: event.status || "planned",
    cost: event.cost ? String(event.cost) : "",
    isPublic: Boolean(event.isPublic),
  };
}

/** Two hours after a datetime-local value, for a sensible default end time. */
function plusTwoHours(start: string) {
  const date = new Date(start);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  date.setHours(date.getHours() + 2);
  return toLocalDateTimeInput(date.toISOString());
}

type Props = {
  eventId: string | null;
  open: boolean;
  groupSlug?: string;
  onClose: () => void;
  onSaved?: (eventId: string) => void;
  onDeleted?: () => void;
};

export default function EventFormModal({
  eventId,
  open,
  groupSlug,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const isCreateMode = !eventId;
  const toast = useToast();
  const [form, setForm] = useState<FormState>(emptyForm);
  const [showLeaderNotes, setShowLeaderNotes] = useState(false);
  const [deleteCheckOpen, setDeleteCheckOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data } = useQuery<{ singleEvent: EventItem }>(QUERY_SINGLE_EVENT, {
    variables: { eventId, groupSlug },
    skip: !eventId,
  });

  useEffect(() => {
    if (isCreateMode) {
      setForm(emptyForm);
      setShowLeaderNotes(false);
    } else if (data?.singleEvent) {
      const next = toForm(data.singleEvent);
      setForm(next);
      setShowLeaderNotes(Boolean(next.plan || next.riskManagement));
    }
    setError(null);
  }, [data, isCreateMode, open]);

  const refetchQueries = [{ query: QUERY_EVENTS, variables: { groupSlug } }];
  const [addEvent] = useMutation(ADD_EVENT, { refetchQueries });
  const [updateEvent] = useMutation(UPDATE_EVENT, { refetchQueries });
  const [deleteEvent] = useMutation(DELETE_EVENT, { refetchQueries });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const endBeforeStart = Boolean(form.start && form.end && form.end < form.start);
  const customStatus = !STATUS_CHOICES.some((choice) => choice.value === form.status);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.title.trim() || endBeforeStart || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    const variables = {
      title: form.title.trim(),
      // Sent as full timestamps so the server never guesses the time zone.
      startDate: fromLocalInput(form.start),
      endDate: fromLocalInput(form.end),
      isPublic: form.isPublic,
      description: form.description,
      location: form.location,
      plan: form.plan,
      riskManagement: form.riskManagement,
      status: form.status,
      cost: form.cost ? Number.parseFloat(form.cost) : undefined,
    };
    const request = isCreateMode
      ? addEvent({ variables: { eventData: variables } }).then((result) => {
          const created = result.data?.addEvent as EventItem | undefined;
          toast({ message: "Event added." });
          onClose();
          if (created?._id) {
            onSaved?.(created._id);
          }
        })
      : updateEvent({ variables: { eventId, eventData: variables } }).then(() => {
          toast({ message: "Changes saved." });
          onSaved?.(eventId);
        });
    void request
      .catch((caught: Error) => setError(caught.message || "Couldn't save the event."))
      .finally(() => setSaving(false));
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={isCreateMode ? "New event" : "Edit event"}
      subtitle={isCreateMode ? "Members see it on their dashboard and can say they're going." : undefined}
    >
      <form className="sheet-form" onSubmit={submit}>
        <label className="field-block">
          <span className="field-label">Title</span>
          <input
            className="task-title-input"
            placeholder="e.g. Cubs night hike"
            value={form.title}
            onChange={(event) => set("title", event.target.value)}
            required
            autoFocus={isCreateMode}
          />
        </label>

        <div className="form-grid">
          <label className="field-block">
            <span className="field-label">Starts</span>
            <input
              type="datetime-local"
              className="text-input"
              value={form.start}
              onChange={(event) => {
                const start = event.target.value;
                setForm((current) => ({
                  ...current,
                  start,
                  end: !current.end || current.end < start ? plusTwoHours(start) : current.end,
                }));
              }}
            />
          </label>
          <label className="field-block">
            <span className="field-label">Ends</span>
            <input
              type="datetime-local"
              className="text-input"
              value={form.end}
              min={form.start || undefined}
              aria-invalid={endBeforeStart}
              onChange={(event) => set("end", event.target.value)}
            />
          </label>
        </div>
        {endBeforeStart ? <p className="field-error">The event ends before it starts.</p> : null}

        <label className="field-block">
          <span className="field-label">Where</span>
          <span className="input-with-icon">
            <Icon name="map marker alternate" />
            <input
              className="text-input"
              placeholder="Scout hall, a park, an address…"
              value={form.location}
              onChange={(event) => set("location", event.target.value)}
            />
          </span>
        </label>

        <label className="field-block">
          <span className="field-label">Details</span>
          <textarea
            className="text-input"
            rows={3}
            placeholder="What to bring, what to wear, who to ask."
            value={form.description}
            onChange={(event) => set("description", event.target.value)}
          />
        </label>

        <div className="form-grid">
          <div className="field-block">
            <span className="field-label" id="event-status-label">
              Status
            </span>
            <div className="choice-chips" role="radiogroup" aria-labelledby="event-status-label">
              {[...STATUS_CHOICES, ...(customStatus ? [{ value: form.status, label: form.status }] : [])].map(
                (choice) => (
                  <button
                    key={choice.value}
                    type="button"
                    role="radio"
                    aria-checked={form.status === choice.value}
                    className={form.status === choice.value ? "group-chip is-on" : "group-chip"}
                    onClick={() => set("status", choice.value)}
                  >
                    {choice.label}
                  </button>
                ),
              )}
            </div>
          </div>
          <label className="field-block">
            <span className="field-label">Cost</span>
            <span className="input-with-icon">
              <Icon name="dollar sign" />
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                className="text-input"
                placeholder="Free"
                value={form.cost}
                onChange={(event) => set("cost", event.target.value)}
              />
            </span>
          </label>
        </div>

        <div className="switch-list">
          <SwitchRow
            label="Show on the public page"
            description="Anyone with your group's link can see it, not just members."
            checked={form.isPublic}
            onChange={(checked) => set("isPublic", checked)}
          />
        </div>

        <button
          type="button"
          className="disclosure"
          aria-expanded={showLeaderNotes}
          onClick={() => setShowLeaderNotes((current) => !current)}
        >
          <Icon name={showLeaderNotes ? "chevron down" : "chevron right"} />
          Plan and risk management
          <span className="work-muted">Leaders only</span>
        </button>
        {showLeaderNotes ? (
          <>
            <label className="field-block">
              <span className="field-label">Plan</span>
              <textarea
                className="text-input"
                rows={4}
                placeholder="Run sheet, activities, who's doing what."
                value={form.plan}
                onChange={(event) => set("plan", event.target.value)}
              />
            </label>
            <label className="field-block">
              <span className="field-label">Risk management</span>
              <textarea
                className="text-input"
                rows={4}
                placeholder="Hazards, controls, first aid, emergency contacts."
                value={form.riskManagement}
                onChange={(event) => set("riskManagement", event.target.value)}
              />
            </label>
          </>
        ) : null}

        {error ? <p className="field-error">{error}</p> : null}

        <div className="sheet-actions">
          {!isCreateMode ? (
            <div className="sheet-actions-start">
              <button
                type="button"
                className="icon-btn danger"
                aria-label="Delete event"
                onClick={() => setDeleteCheckOpen(true)}
              >
                <Icon name="trash alternate outline" />
              </button>
            </div>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={!form.title.trim() || endBeforeStart || saving}
          >
            {saving ? "Saving…" : isCreateMode ? "Add event" : "Save"}
          </button>
        </div>
      </form>
      <ConfirmDialog
        open={deleteCheckOpen}
        header="Delete this event?"
        message={`"${form.title}" will be removed for everyone.`}
        onCancel={() => setDeleteCheckOpen(false)}
        onConfirm={() => {
          void deleteEvent({ variables: { eventId } }).then(() => {
            setDeleteCheckOpen(false);
            toast({ message: "Event deleted." });
            onClose();
            onDeleted?.();
          });
        }}
      />
    </Sheet>
  );
}
