import type { Address } from "viem";
import { type Job, Kind, Status } from "./types.ts";

export type StatusFilter = "all" | "open" | "in-progress" | "paid" | "closed";

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "in-progress", label: "In progress" },
  { value: "paid", label: "Paid" },
  { value: "closed", label: "Cancelled or refunded" },
];

export function matchesStatus(job: Job, filter: StatusFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "open":
      return job.status === Status.Open;
    case "in-progress":
      return job.status === Status.Claimed || job.status === Status.Submitted;
    case "paid":
      return job.status === Status.Paid;
    case "closed":
      return job.status === Status.Cancelled || job.status === Status.Refunded;
  }
}

export type KindFilter = "all" | "human" | "agent";

export const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: "all", label: "All jobs" },
  { value: "human", label: "Human jobs" },
  { value: "agent", label: "Agent jobs" },
];

export function matchesKind(job: Job, filter: KindFilter): boolean {
  return filter === "all" || (filter === "human" ? job.kind === Kind.Human : job.kind === Kind.Agent);
}

/** A job is "mine" when the account posted it, works on it, or is the agent it was posted for. */
export function involves(job: Job, account: Address): boolean {
  const a = account.toLowerCase();
  return [job.poster, job.worker, job.assignee].some((x) => x.toLowerCase() === a);
}

export function filterJobs(jobs: Job[], filter: StatusFilter, mine: Address | null, kind: KindFilter = "all"): Job[] {
  return jobs.filter((j) => matchesStatus(j, filter) && matchesKind(j, kind) && (mine === null || involves(j, mine)));
}

/**
 * The next `getJobs(from, count)` window when loading newest first. `loaded` jobs (the newest ones)
 * are already in memory. Returns null when everything is loaded.
 */
export function nextPage(total: number, loaded: number, pageSize: number): { from: number; count: number } | null {
  const remaining = total - loaded;
  if (remaining <= 0) return null;
  const count = Math.min(pageSize, remaining);
  return { from: remaining - count, count };
}

/**
 * The `getJobs` windows for the next page across several contracts, read in order: the newest jobs
 * of the first contract, and once it is exhausted, the next one. `sources[i].loaded` jobs (the newest)
 * of each contract are already in memory. Returns an empty list when everything is loaded.
 */
export function nextWindows(
  sources: { total: number; loaded: number }[],
  pageSize: number,
): { source: number; from: number; count: number }[] {
  const out: { source: number; from: number; count: number }[] = [];
  let left = pageSize;
  for (let i = 0; i < sources.length && left > 0; i++) {
    const page = nextPage(sources[i].total, sources[i].loaded, left);
    if (!page) continue;
    out.push({ source: i, ...page });
    left -= page.count;
  }
  return out;
}
