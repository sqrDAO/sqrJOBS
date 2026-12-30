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

/** The jobs loaded so far from one chain, newest first, and how many it has. */
export interface ChainList {
  jobs: Job[];
  total: number;
}

/**
 * One newest-first list from several chains. Each chain is loaded a page at a time, so jobs older than
 * the oldest one loaded from a chain that has more are held back: otherwise loading older jobs would
 * insert them in the middle of the list.
 */
export function mergeChains(lists: ChainList[]): Job[] {
  const cutoff = Math.max(0, ...lists.filter((l) => l.jobs.length < l.total).map((l) => l.jobs.at(-1)?.createdAt ?? 0));
  return lists
    .flatMap((l) => l.jobs)
    .filter((j) => j.createdAt >= cutoff)
    .sort((a, b) => b.createdAt - a.createdAt || (a.chain === b.chain ? Number(b.id - a.id) : a.chain < b.chain ? -1 : 1));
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

