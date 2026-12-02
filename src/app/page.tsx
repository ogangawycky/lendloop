"use client";

import Link from "next/link";
import { Show, SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export default function Home() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <div className="space-y-10">
      <section className="space-y-4 pt-6">
        <h1 className="text-4xl font-semibold tracking-tight">LendLoop</h1>
        <p className="text-lg text-muted">Borrow what you need. Lend what you don&apos;t.</p>
        <Show when="signed-out">
          <SignInButton mode="modal">
            <button className="btn btn-primary">Sign in to lend or borrow</button>
          </SignInButton>
        </Show>
        <Show when="signed-in">
          <Link href="/app" className="btn btn-primary">
            Go to your dashboard
          </Link>
        </Show>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Available now</h2>
        {tools === undefined ? (
          <p className="text-sm text-muted">Loading tools...</p>
        ) : tools.length === 0 ? (
          <p className="text-sm text-muted">No tools listed yet. Be the first to lend one.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((t) => (
              <li key={t._id} className="card flex items-center justify-between gap-3">
                <span className="font-medium">{t.name}</span>
                <span className="chip">{t.category}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
