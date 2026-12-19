"use client";

import Link from "next/link";
import { useMutation, useQuery } from "@apollo/client";
import { useState } from "react";
import { QUERY_PENDING_REPORTS, QUERY_UNITS } from "@/lib/client/queries";
import { APPROVE_REPORT, REJECT_REPORT } from "@/lib/client/mutations";
import type { PendingReport, UnitSummary } from "@/lib/client/types";
import { useToast } from "@/components/work/Toast";

const REFETCH = ["PendingReports", "UnitBuckets", "UnassignedTasks", "OpenTasksAllGroups", "MyWork", "MyCapacity"];

/** Leader queue for QR fault/idea reports that need approval before becoming tasks. */
export default function PendingReports({ compact = false }: { compact?: boolean }) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const { data, error } = useQuery<{ pendingReports: PendingReport[] }>(QUERY_PENDING_REPORTS);
  const [approve] = useMutation(APPROVE_REPORT, { refetchQueries: REFETCH });
  const [reject] = useMutation(REJECT_REPORT, { refetchQueries: REFETCH });
  const reports = data?.pendingReports ?? [];
  const { data: unitsData } = useQuery<{ units: UnitSummary[] }>(QUERY_UNITS, {
    skip: reports.length === 0,
  });
  const units = unitsData?.units ?? [];
  // Units picked per report before it's added as a task. Optional.
  const [unitPicks, setUnitPicks] = useState<Record<string, string[]>>({});
  const toggleUnit = (reportId: string, unitId: string) =>
    setUnitPicks((current) => {
      const picked = current[reportId] ?? [];
      return {
        ...current,
        [reportId]: picked.includes(unitId) ? picked.filter((id) => id !== unitId) : [...picked, unitId],
      };
    });

  if (error && !data) {
    return null;
  }
  if (compact && reports.length === 0) {
    return null;
  }

  const act = (report: PendingReport, approveIt: boolean) => {
    setBusyId(report._id);
    const unitIds = unitPicks[report._id] ?? [];
    void (approveIt
      ? approve({ variables: { reportId: report._id, unitIds } })
      : reject({ variables: { reportId: report._id } }))
      .then((result) => {
        if (result.errors?.length) {
          throw result.errors[0];
        }
        toast({
          message: approveIt
            ? `Added "${report.title}" to ${
                unitIds.length
                  ? units
                      .filter((unit) => unitIds.includes(unit._id))
                      .map((unit) => unit.name)
                      .join(" and ")
                  : "the task list"
              }.`
            : `Dismissed "${report.title}".`,
        });
      })
      .catch(() => toast({ message: "Couldn't update that report. Try again." }))
      .finally(() => setBusyId(null));
  };

  return (
    <section className="work-panel">
      <header className="work-panel-head">
        <h2>
          Reports to review
          {reports.length > 0 ? <span className="count-badge">{reports.length}</span> : null}
        </h2>
        <Link href="/settings/qr" className="work-link">
          QR code &amp; settings
        </Link>
      </header>
      {reports.length === 0 ? (
        <p className="work-muted">Nothing waiting. New faults and ideas from your QR code show up here.</p>
      ) : (
        <ul className="report-list">
          {reports.map((report) => (
            <li key={report._id} className="report-item">
              <div className="report-item-head">
                <span className={`report-kind is-${report.kind}`}>
                  {report.kind === "idea" ? "Idea" : "Fault"}
                </span>
                <strong>{report.title}</strong>
              </div>
              {report.description ? <p>{report.description}</p> : null}
              <p className="work-muted">
                {[
                  report.location ? `At ${report.location}` : null,
                  report.reporter?.displayName ?? report.reporterName ?? "Anonymous",
                  report.reporterContact,
                  report.createdAt
                    ? new Date(report.createdAt).toLocaleDateString("en-AU", {
                        day: "numeric",
                        month: "short",
                      })
                    : null,
                  report.assignToReporter ? "Reporter offered to do it" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {units.length ? (
                <div className="report-units">
                  <span className="field-label" id={`units-${report._id}`}>
                    Unit <span className="work-muted">optional</span>
                  </span>
                  <div className="choice-chips" role="group" aria-labelledby={`units-${report._id}`}>
                    {units.map((unit) => {
                      const on = (unitPicks[report._id] ?? []).includes(unit._id);
                      return (
                        <button
                          key={unit._id}
                          type="button"
                          aria-pressed={on}
                          className={on ? "group-chip is-on" : "group-chip"}
                          disabled={busyId !== null}
                          onClick={() => toggleUnit(report._id, unit._id)}
                        >
                          {unit.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              <div className="report-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busyId !== null}
                  onClick={() => act(report, true)}
                >
                  Add as task
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={busyId !== null}
                  onClick={() => act(report, false)}
                >
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
