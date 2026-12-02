"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { activityText, errorMessage } from "@/lib/format";

export type Loan = FunctionReturnType<typeof api.loans.myRequests>[number];

const STATUS_STYLE: Record<string, string> = {
  requested: "text-warn",
  approved: "text-accent",
  declined: "text-danger",
  cancelled: "text-muted",
  returned: "text-muted",
};

export default function LoanList({ mode }: { mode: "requests" | "incoming" }) {
  const loans = useQuery(mode === "requests" ? api.loans.myRequests : api.loans.incoming);
  if (loans === undefined) return <p className="text-sm text-muted">Loading...</p>;
  if (loans.length === 0) {
    return (
      <p className="text-sm text-muted">
        {mode === "requests" ? "You have not asked to borrow anything yet." : "Nobody has asked to borrow your tools yet."}
      </p>
    );
  }
  return (
    <ul className="space-y-3">
      {loans.map((l) => (
        <LoanCard key={l._id} loan={l} />
      ))}
    </ul>
  );
}

export function LoanCard({ loan, readOnly = false }: { loan: Loan; readOnly?: boolean }) {
  const decide = useMutation(api.loans.decide);
  const cancel = useMutation(api.loans.cancel);
  const markReturned = useMutation(api.loans.markReturned);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const who = loan.viewerIsOwner ? `${loan.borrowerFirstName} wants to borrow` : `From ${loan.ownerFirstName}`;

  return (
    <li className="card space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{loan.toolName}</p>
          <p className="text-xs text-muted">
            {who} · {loan.startDate} to {loan.endDate}
          </p>
        </div>
        <span className={`chip ${STATUS_STYLE[loan.status] ?? ""}`}>
          {loan.overdue ? "overdue" : loan.status}
        </span>
      </div>

      {loan.activity.length > 0 && (
        <ul className="text-xs text-muted">
          {loan.activity.map((a, i) => (
            <li key={i}>{activityText(a)}</li>
          ))}
        </ul>
      )}

      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          {loan.viewerIsOwner && loan.status === "requested" && (
            <>
              <button className="btn btn-primary" disabled={busy} onClick={() => run(() => decide({ loanId: loan._id, decision: "approved" }))}>
                Approve
              </button>
              <button className="btn btn-danger" disabled={busy} onClick={() => run(() => decide({ loanId: loan._id, decision: "declined" }))}>
                Decline
              </button>
            </>
          )}
          {loan.viewerIsOwner && loan.status === "approved" && (
            <button className="btn" disabled={busy} onClick={() => run(() => markReturned({ loanId: loan._id }))}>
              Mark returned
            </button>
          )}
          {!loan.viewerIsOwner && loan.status === "requested" && (
            <button className="btn" disabled={busy} onClick={() => run(() => cancel({ loanId: loan._id }))}>
              Cancel request
            </button>
          )}
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </li>
  );
}
