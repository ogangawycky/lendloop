"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CATEGORIES, errorMessage, todayIso } from "@/lib/format";

export default function BrowseTools() {
  const [category, setCategory] = useState("");
  const tools = useQuery(api.tools.listForMembers, category ? { category } : {});
  const [borrowing, setBorrowing] = useState<Id<"tools"> | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3">
        <div>
          <label className="label" htmlFor="cat">
            Category
          </label>
          <select id="cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tools === undefined ? (
        <p className="text-sm text-muted">Loading...</p>
      ) : tools.length === 0 ? (
        <p className="text-sm text-muted">No tools in this category yet.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {tools.map((t) => (
            <li key={t._id} className="card space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{t.name}</p>
                  <p className="text-xs text-muted">
                    {t.category} · {t.condition} · lent by {t.isMine ? "you" : t.ownerFirstName}
                    {t.ownerTrusted ? " · Trusted Lender" : ""}
                  </p>
                </div>
                <span className={`chip ${t.availability === "available" ? "text-accent" : "text-warn"}`}>
                  {t.availability}
                </span>
              </div>
              {t.description && <p className="text-sm">{t.description}</p>}
              {!t.isMine &&
                (borrowing === t._id ? (
                  <BorrowForm toolId={t._id} onDone={() => setBorrowing(null)} />
                ) : (
                  <button className="btn" onClick={() => setBorrowing(t._id)}>
                    Request to borrow
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BorrowForm({ toolId, onDone }: { toolId: Id<"tools">; onDone: () => void }) {
  const request = useMutation(api.loans.request);
  const [startDate, setStart] = useState(todayIso());
  const [endDate, setEnd] = useState(todayIso());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request({ toolId, startDate, endDate });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">From</label>
          <input type="date" className="input" min={todayIso()} value={startDate} onChange={(e) => setStart(e.target.value)} required />
        </div>
        <div>
          <label className="label">Until</label>
          <input type="date" className="input" min={startDate} value={endDate} onChange={(e) => setEnd(e.target.value)} required />
        </div>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy}>
          Send request
        </button>
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
