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
import SwitchRow from "@/components/ui/SwitchRow";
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

  const [logoDraft, setLogoDraft] = useState("");
  const [logoBroken, setLogoBroken] = useState(false);
  useEffect(() => {
    setLogoDraft(group?.logoUrl ?? "");
  }, [group?.logoUrl]);
  useEffect(() => {
    setLogoBroken(false);
  }, [logoDraft]);
  const logoChanged = logoDraft.trim() !== (group?.logoUrl ?? "");
  const saveLogo = (value: string) =>
    void save({ variables: { settings: { logoUrl: value } } })
      .then((result) => {
        if (result.errors?.length) {
          throw result.errors[0];
        }
        toast({ message: value ? "Logo saved." : "Logo removed." });
      })
      .catch((caught: Error) => toast({ message: caught.message || "Couldn't save the logo." }));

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
              {group.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="qr-poster-logo" src={group.logoUrl} alt="" />
              ) : null}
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
          <div className="switch-list">
            <SwitchRow
              label="Accept reports from the public"
              description="People without an account can report faults and ideas. These always wait for a leader to approve them."
              disabled={!canEdit || saving || !group}
              checked={group?.publicReportsEnabled ?? true}
              onChange={(checked) => toggle("publicReportsEnabled", checked)}
            />
            <SwitchRow
              label="Members' reports need approval too"
              description="Off: a member's report becomes a task straight away, assigned to them unless they untick it. On: it waits here for a leader."
              disabled={!canEdit || saving || !group}
              checked={group?.requireMemberReportApproval ?? false}
              onChange={(checked) => toggle("requireMemberReportApproval", checked)}
            />
          </div>
          {!canEdit ? (
            <p className="work-muted">Only Group Leaders and Assistant Group Leaders can change these.</p>
          ) : null}
        </section>

        <section className="work-panel no-print">
          <header className="work-panel-head">
            <h2>Logo</h2>
          </header>
          <p className="work-muted">
            Shown at the top of your report page and on the poster, so people know it&apos;s yours.
          </p>
          <div className="logo-setting">
            <div className="logo-preview" aria-hidden="true">
              {logoDraft.trim() && !logoBroken ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoDraft.trim()} alt="" onError={() => setLogoBroken(true)} />
              ) : (
                <span>{group?.name?.slice(0, 1) ?? "?"}</span>
              )}
            </div>
            <form
              className="logo-form"
              onSubmit={(event) => {
                event.preventDefault();
                saveLogo(logoDraft.trim());
              }}
            >
              <label className="field-block">
                <span className="field-label">Link to your logo image</span>
                <input
                  type="url"
                  className="text-input"
                  placeholder="https://yourgroup.org.au/logo.png"
                  value={logoDraft}
                  disabled={!canEdit || !group}
                  onChange={(event) => setLogoDraft(event.target.value)}
                />
                <span className={logoBroken ? "field-error" : "field-help"}>
                  {logoBroken
                    ? "That link didn't load as an image. Check it opens the picture on its own."
                    : "Right-click your logo on your website and copy the image address. A square PNG works best."}
                </span>
              </label>
              <div className="report-actions">
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={!canEdit || saving || !logoChanged || logoBroken}
                >
                  Save logo
                </button>
                {group?.logoUrl ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={!canEdit || saving}
                    onClick={() => saveLogo("")}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            </form>
          </div>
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
