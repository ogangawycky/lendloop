export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function errorMessage(err: unknown): string {
  // ConvexError carries the user-facing message in `data`.
  if (err && typeof err === "object" && "data" in err && typeof (err as { data: unknown }).data === "string") {
    return (err as { data: string }).data;
  }
  return "Something went wrong. Please try again.";
}

const ACTIVITY_LABEL: Record<string, string> = {
  queued: "queued",
  delivered: "handed to n8n",
  retrying: "retrying",
  sent: "sent",
  failed: "failed",
  skipped: "skipped (automation off)",
};

export function activityText(a: { kind: string; status: string; at: number }): string {
  const what = a.kind === "overdue_reminder" ? "Reminder" : "Notification";
  return `${what} ${ACTIVITY_LABEL[a.status] ?? a.status} ${timeAgo(a.at)}`;
}

export const CATEGORIES = ["power tools", "hand tools", "garden", "kitchen", "camping", "cleaning", "other"];
export const CONDITIONS = ["new", "good", "fair", "worn"];
