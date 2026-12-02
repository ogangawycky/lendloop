"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import BrowseTools from "@/components/BrowseTools";
import MyListings from "@/components/MyListings";
import LoanList from "@/components/LoanList";
import AdminPanel from "@/components/AdminPanel";

type Tab = "browse" | "listings" | "requests" | "incoming" | "admin";

export default function Dashboard() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const storeUser = useMutation(api.users.store);
  const [ready, setReady] = useState(false);
  const me = useQuery(api.users.me, ready ? {} : "skip");
  const [tab, setTab] = useState<Tab>("browse");

  // Create or refresh this user's row before showing member data.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    storeUser({}).then(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, storeUser]);

  if (isLoading || !ready || me === undefined) return <p className="text-sm text-muted">Loading...</p>;
  if (!isAuthenticated || me === null) return <p className="text-sm text-muted">Please sign in.</p>;

  const tabs: { id: Tab; label: string }[] = [
    { id: "browse", label: "All tools" },
    { id: "listings", label: "My listings" },
    { id: "requests", label: "My requests" },
    { id: "incoming", label: "Incoming requests" },
    ...(me.role === "admin" ? [{ id: "admin" as const, label: "Admin" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Hi {me.name.split(" ")[0]}</h1>
        <span className="text-sm text-muted">
          {me.role === "admin" ? "Admin" : "Member"}
          {me.trustedLender ? " · Trusted Lender" : ""}
        </span>
      </div>
      <div role="tablist" className="flex flex-wrap gap-2 border-b border-line pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`btn ${tab === t.id ? "btn-primary" : ""}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "browse" && <BrowseTools />}
      {tab === "listings" && <MyListings />}
      {tab === "requests" && <LoanList mode="requests" />}
      {tab === "incoming" && <LoanList mode="incoming" />}
      {tab === "admin" && me.role === "admin" && <AdminPanel />}
    </div>
  );
}
