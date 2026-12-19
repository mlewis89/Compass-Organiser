"use client";

import { useMutation, useQuery } from "@apollo/client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { QUERY_GROUP_REPORT_SETTINGS } from "@/lib/client/queries";
import { UPDATE_GROUP_REPORT_SETTINGS } from "@/lib/client/mutations";
import type { GroupSummary } from "@/lib/client/types";
import { usePermissions } from "@/lib/client/usePermissions";
import PendingReports from "@/components/PendingReports";
import RequireGroupModule from "@/components/RequireGroupModule";
import { useToast } from "@/components/work/Toast";

function appOrigin() {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) {
    return configured.replace(/\/$/, "");
  }
  return typeof window === "undefined" ? "" : window.location.origin;
}

export default function QrSettingsPage() {
  const toast = useToast();
  const { permissions } = usePermissions();
  const { data } = useQuery<{ activeGroup: GroupSummary | null }>(QUERY_GROUP_REPORT_SETTINGS);
  const [save, { loading: saving }] = useMutation(UPDATE_GROUP_REPORT_SETTINGS, {
    refetchQueries: ["GroupReportSettings"],
  });
  const group = data?.activeGroup;
  const [svg, setSvg] = useState<string>("");
  const url = group ? `${appOrigin()}/r/${group.slug}` : "";

  useEffect(() => {
    if (!url) {
      return;
    }
    void QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1f2a44" } }).then(setSvg);
  }, [url]);

  const downloadPng = async () => {
    const dataUrl = await QRCode.toDataURL(url, { width: 1200, margin: 2, errorCorrectionLevel: "M" });
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${group?.slug ?? "group"}-compass-qr.png`;
    link.click();
  };

  const toggle = (field: "publicReportsEnabled" | "requireMemberReportApproval", value: boolean) =>
    void save({ variables: { settings: { [field]: value } } }).then((result) => {
      toast({ message: result.errors?.length ? "Couldn't save that setting." : "Saved." });
    });

  const canEdit = permissions.canManageGroupModules || permissions.isPlatformAdmin;

  return (
    <RequireGroupModule module="tasks">
      <div className="qr-settings">
        <section className="work-panel">
          <header className="work-panel-head">
            <h2>Hall QR code</h2>
          </header>
          <p className="work-muted">
            Print this and put it up at the hall. Members who scan it go straight to open tasks.
            Anyone else can report a fault or share an idea.
          </p>
          {group ? (
            <div className="qr-poster">
              <p className="qr-poster-group">{group.name}</p>
              <h3>Spotted a problem? Got an idea?</h3>
              <div className="qr-poster-code" dangerouslySetInnerHTML={{ __html: svg }} />
              <p className="qr-poster-cta">Scan to report it, or to pick up a job</p>
              <p className="qr-poster-url">{url.replace(/^https?:\/\//, "")}</p>
            </div>
          ) : (
            <div className="task-skeletons">
              <span />
            </div>
          )}
          <div className="report-actions no-print">
            <button type="button" className="btn btn-primary" onClick={() => window.print()} disabled={!svg}>
              Print poster
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => void downloadPng()} disabled={!url}>
              Download PNG
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!url}
              onClick={() =>
                void navigator.clipboard
                  .writeText(url)
                  .then(() => toast({ message: "Link copied." }))
                  .catch(() => toast({ message: url }))
              }
            >
              Copy link
            </button>
          </div>
        </section>

        <section className="work-panel no-print">
          <header className="work-panel-head">
            <h2>Report settings</h2>
          </header>
          <label className="check-field">
            <input
              type="checkbox"
              disabled={!canEdit || saving || !group}
              checked={group?.publicReportsEnabled ?? true}
              onChange={(event) => toggle("publicReportsEnabled", event.target.checked)}
            />
            <span>
              <strong>Accept reports from the public</strong>
              <small>
                People without an account can report faults and ideas. These always wait for a
                leader to approve them.
              </small>
            </span>
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              disabled={!canEdit || saving || !group}
              checked={group?.requireMemberReportApproval ?? false}
              onChange={(event) => toggle("requireMemberReportApproval", event.target.checked)}
            />
            <span>
              <strong>Members&apos; reports need approval too</strong>
              <small>
                Off: a member&apos;s report becomes a task straight away (assigned to them unless
                they untick it). On: it waits here for a leader.
              </small>
            </span>
          </label>
          {!canEdit ? (
            <p className="work-muted">Only Group Leaders and Assistant Group Leaders can change these.</p>
          ) : null}
        </section>

        {permissions.canReviewReports ? (
          <div className="no-print">
            <PendingReports />
          </div>
        ) : null}
      </div>
    </RequireGroupModule>
  );
}
