"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { errorMessage } from "@/lib/format";
import { LoanCard } from "./LoanList";

export default function AdminPanel() {
  const users = useQuery(api.users.listForAdmin);
  const tools = useQuery(api.tools.listAllForAdmin);
  const loans = useQuery(api.loans.listAllForAdmin);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);
  const [error, setError] = useState("");

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-8">
      {error && <p className="text-sm text-danger">{error}</p>}

      <section className="space-y-2">
        <h2 className="font-semibold">Members</h2>
        {users === undefined ? (
          <p className="text-sm text-muted">Loading...</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {users.map((u) => (
              <li key={u._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                <span>
                  {u.name} <span className="text-muted">({u.email})</span> {u.role === "admin" && <span className="chip">admin</span>}
                </span>
                <button className="btn" onClick={() => run(() => setTrusted({ userId: u._id, trusted: !u.trustedLender }))}>
                  {u.trustedLender ? "Remove Trusted Lender" : "Mark Trusted Lender"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Listings</h2>
        {tools === undefined ? (
          <p className="text-sm text-muted">Loading...</p>
        ) : tools.length === 0 ? (
          <p className="text-sm text-muted">No listings.</p>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-card">
            {tools.map((t) => (
              <li key={t._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                <span>
                  {t.name} <span className="text-muted">· {t.category} · {t.ownerName}</span>
                </span>
                <button
                  className="btn btn-danger"
                  onClick={() => confirm(`Remove "${t.name}"?`) && run(() => removeTool({ toolId: t._id }))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">All loans</h2>
        {loans === undefined ? (
          <p className="text-sm text-muted">Loading...</p>
        ) : loans.length === 0 ? (
          <p className="text-sm text-muted">No loans yet.</p>
        ) : (
          <ul className="space-y-3">
            {loans.map((l) => (
              <LoanCard key={l._id} loan={l} readOnly />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
