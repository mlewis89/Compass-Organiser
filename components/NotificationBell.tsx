"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useCallback, useEffect, useState } from "react";
import { Icon } from "semantic-ui-react";
import Sheet from "@/components/ui/Sheet";
import SwitchRow from "@/components/ui/SwitchRow";
import { QUERY_NOTIFICATIONS, QUERY_NOTIFICATION_SETTINGS } from "@/lib/client/queries";
import {
  MARK_NOTIFICATIONS_READ,
  REMOVE_PUSH_SUBSCRIPTION,
  SAVE_PUSH_SUBSCRIPTION,
  UPDATE_NOTIFICATION_SETTINGS,
} from "@/lib/client/mutations";
import { postedWhen } from "@/lib/client/timeAgo";
import {
  currentPushState,
  setAppBadge,
  subscribeThisDevice,
  unsubscribeThisDevice,
  type PushState,
} from "@/lib/client/push";

type Item = {
  _id: string;
  kind: string;
  title: string;
  body: string | null;
  url: string;
  groupName: string | null;
  read: boolean;
  createdAt: string;
};

type Feed = { notifications: { unreadCount: number; items: Item[] } };

type Settings = {
  notifyAssigned: boolean;
  notifyTaskActivity: boolean;
  notifyUnitActivity: boolean;
  pushAvailable: boolean;
  vapidPublicKey: string | null;
};

const KIND_ICON: Record<string, string> = {
  assigned: "user plus",
  completed: "check circle outline",
  progress: "comment alternate outline",
  updated: "pencil",
  reportApproved: "flag outline",
};

export default function NotificationBell({ showGroups }: { showGroups: boolean }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"inbox" | "settings">("inbox");
  const { data, refetch } = useQuery<Feed>(QUERY_NOTIFICATIONS, {
    variables: { limit: 30 },
    pollInterval: 60_000,
    fetchPolicy: "cache-and-network",
  });
  const [markRead] = useMutation(MARK_NOTIFICATIONS_READ);
  const unread = data?.notifications.unreadCount ?? 0;
  const items = data?.notifications.items ?? [];

  useEffect(() => {
    setAppBadge(unread);
  }, [unread]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refetch();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refetch]);

  const openItem = async (item: Item) => {
    if (!item.read) {
      await markRead({ variables: { ids: [item._id] } }).catch(() => undefined);
    }
    // /go/task/* is a server redirect, so do a full navigation.
    window.location.assign(item.url);
  };

  const markAll = async () => {
    await markRead({ variables: { ids: null } }).catch(() => undefined);
    await refetch();
  };

  return (
    <>
      <button
        type="button"
        className="topbar-icon-link topbar-bell"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        title="Notifications"
        onClick={() => {
          setView("inbox");
          setOpen(true);
        }}
      >
        <Icon name="bell outline" />
        {unread > 0 ? <span className="count-badge">{unread > 99 ? "99+" : unread}</span> : null}
      </button>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Notifications"
        subtitle={view === "inbox" ? (unread > 0 ? `${unread} unread` : "You're all caught up") : "Choose what you hear about"}
      >
        <div className="notif-tabs">
          <div className="seg-control" role="tablist" aria-label="Notifications">
            <button
              type="button"
              role="tab"
              aria-selected={view === "inbox"}
              className={view === "inbox" ? "is-active" : undefined}
              onClick={() => setView("inbox")}
            >
              Inbox
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "settings"}
              className={view === "settings" ? "is-active" : undefined}
              onClick={() => setView("settings")}
            >
              Settings
            </button>
          </div>
          {view === "inbox" && unread > 0 ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void markAll()}>
              Mark all read
            </button>
          ) : null}
        </div>

        {view === "inbox" ? (
          items.length === 0 ? (
            <div className="notif-empty">
              <Icon name="bell outline" size="big" />
              <p>Nothing yet. You&apos;ll hear here when someone gives you a task or something you follow changes.</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setView("settings")}>
                Turn on phone notifications
              </button>
            </div>
          ) : (
            <ul className="notif-list">
              {items.map((item) => (
                <li key={item._id}>
                  <button
                    type="button"
                    className={item.read ? "notif-item" : "notif-item is-unread"}
                    onClick={() => void openItem(item)}
                  >
                    <span className={`notif-icon is-${item.kind}`} aria-hidden="true">
                      <Icon name={(KIND_ICON[item.kind] ?? "bell outline") as never} />
                    </span>
                    <span className="notif-text">
                      <strong>{item.title}</strong>
                      {item.body ? <span>{item.body}</span> : null}
                      <small>
                        <time dateTime={item.createdAt}>{postedWhen(item.createdAt)}</time>
                        {showGroups && item.groupName && !item.body?.includes(item.groupName) ? ` · ${item.groupName}` : null}
                      </small>
                    </span>
                    {!item.read ? <span className="notif-dot" aria-label="Unread" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          <NotificationSettingsPanel />
        )}
      </Sheet>
    </>
  );
}

function NotificationSettingsPanel() {
  const { data } = useQuery<{ notificationSettings: Settings }>(QUERY_NOTIFICATION_SETTINGS);
  const [update] = useMutation(UPDATE_NOTIFICATION_SETTINGS);
  const [save] = useMutation(SAVE_PUSH_SUBSCRIPTION);
  const [remove] = useMutation(REMOVE_PUSH_SUBSCRIPTION);
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const settings = data?.notificationSettings;

  const refreshPush = useCallback(() => {
    currentPushState().then(setPush).catch(() => setPush("unsupported"));
  }, []);
  useEffect(refreshPush, [refreshPush]);

  const toggle = (key: "notifyAssigned" | "notifyTaskActivity" | "notifyUnitActivity", value: boolean) => {
    void update({
      variables: { settings: { [key]: value } },
      optimisticResponse: settings
        ? { updateNotificationSettings: { __typename: "NotificationSettings", ...settings, [key]: value } }
        : undefined,
    });
  };

  const turnOn = async () => {
    if (!settings?.vapidPublicKey) return;
    setBusy(true);
    setError(null);
    try {
      const result = await subscribeThisDevice(settings.vapidPublicKey);
      if (typeof result === "string") {
        setPush(result);
      } else {
        await save({ variables: { subscription: result } });
        setPush("on");
      }
    } catch {
      setError("Couldn't turn notifications on here. Try again, or check this browser's settings.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    const endpoint = await unsubscribeThisDevice().catch(() => null);
    if (endpoint) await remove({ variables: { endpoint } }).catch(() => undefined);
    setPush("off");
    setBusy(false);
  };

  return (
    <div className="notif-settings">
      <section className="notif-device">
        <h3>On this device</h3>
        {!settings ? null : !settings.pushAvailable ? (
          <p className="work-muted">Phone notifications aren&apos;t set up for Compass yet. You&apos;ll still see everything here in the bell.</p>
        ) : push === "needsInstall" ? (
          <p className="work-muted">
            On iPhone and iPad, add Compass to your Home Screen first (Share, then <strong>Add to Home Screen</strong>), then open it from there and turn notifications on.
          </p>
        ) : push === "unsupported" ? (
          <p className="work-muted">This browser can&apos;t show notifications. You&apos;ll still see everything here in the bell.</p>
        ) : push === "denied" ? (
          <p className="work-muted">Notifications are blocked for Compass in this browser&apos;s settings. Allow them there, then come back.</p>
        ) : (
          <SwitchRow
            label="Notifications on this device"
            description={push === "on" ? "You'll get a notification here even when Compass is closed." : "Get a notification here even when Compass is closed."}
            checked={push === "on"}
            disabled={busy || push === null}
            onChange={(next) => void (next ? turnOn() : turnOff())}
          />
        )}
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </section>

      <section>
        <h3>Tell me when</h3>
        <SwitchRow
          label="Someone gives me a task"
          checked={settings?.notifyAssigned ?? true}
          disabled={!settings}
          onChange={(value) => toggle("notifyAssigned", value)}
        />
        <SwitchRow
          label="A task I follow changes"
          description="Progress notes, edits and when it's done, on tasks you're on, created, reported or follow."
          checked={settings?.notifyTaskActivity ?? true}
          disabled={!settings}
          onChange={(value) => toggle("notifyTaskActivity", value)}
        />
        <SwitchRow
          label="Anything in my units changes"
          description="The same, for every task in the units you belong to. Can be busy."
          checked={settings?.notifyUnitActivity ?? false}
          disabled={!settings}
          onChange={(value) => toggle("notifyUnitActivity", value)}
        />
      </section>
    </div>
  );
}
