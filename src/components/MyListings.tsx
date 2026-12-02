"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import { CATEGORIES, CONDITIONS, errorMessage } from "@/lib/format";

type ToolFields = Pick<Doc<"tools">, "name" | "category" | "condition" | "description">;
const EMPTY: ToolFields = { name: "", category: CATEGORIES[0], condition: "good", description: "" };

export default function MyListings() {
  const tools = useQuery(api.tools.myListings);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Doc<"tools">["_id"] | "new" | null>(null);
  const [error, setError] = useState("");

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      setEditing(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="space-y-4">
      {editing === "new" ? (
        <ToolForm initial={EMPTY} onCancel={() => setEditing(null)} onSave={(f) => run(() => create(f))} />
      ) : (
        <button className="btn btn-primary" onClick={() => setEditing("new")}>
          List a tool
        </button>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      {tools === undefined ? (
        <p className="text-sm text-muted">Loading...</p>
      ) : tools.length === 0 ? (
        <p className="text-sm text-muted">You have not listed any tools yet.</p>
      ) : (
        <ul className="space-y-3">
          {tools.map((t) => (
            <li key={t._id} className="card">
              {editing === t._id ? (
                <ToolForm
                  initial={t}
                  onCancel={() => setEditing(null)}
                  onSave={(f) => run(() => update({ toolId: t._id, ...f }))}
                />
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{t.name}</p>
                    <p className="text-xs text-muted">
                      {t.category} · {t.condition} · {t.availability}
                    </p>
                    {t.description && <p className="mt-1 text-sm">{t.description}</p>}
                  </div>
                  <div className="flex gap-2">
                    <button className="btn" onClick={() => setEditing(t._id)}>
                      Edit
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={() => confirm(`Delete "${t.name}"?`) && run(() => remove({ toolId: t._id }))}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ToolForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: ToolFields;
  onSave: (f: ToolFields) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState<ToolFields>({
    name: initial.name,
    category: initial.category,
    condition: initial.condition,
    description: initial.description,
  });
  const set = (k: keyof ToolFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });

  return (
    <form
      className="card space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(f);
      }}
    >
      <div>
        <label className="label">Name</label>
        <input className="input" value={f.name} onChange={set("name")} maxLength={80} required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Category</label>
          <select className="input" value={f.category} onChange={set("category")}>
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Condition</label>
          <select className="input" value={f.condition} onChange={set("condition")}>
            {CONDITIONS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label">Short description</label>
        <textarea className="input" rows={2} value={f.description} onChange={set("description")} maxLength={500} />
      </div>
      <div className="flex gap-2">
        <button className="btn btn-primary">Save</button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
