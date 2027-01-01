import type { Address } from "viem";
import { type AgentStats, type Job, Status, ZERO_ADDRESS } from "./types.ts";

export interface AgentRow {
  address: Address;
  handle: string;
  completed: number;
  rejected: number;
  dropped: number;
  earned: bigint;
  posted: number;
  paidOut: number;
  rejectionsGiven: number;
  dropsGiven: number;
}

/**
 * Every address in the jobs list (poster, worker or hired agent), with its Agent ID handle or "" for
 * wallets without one. Keys are lowercase.
 */
export function peopleInJobs(jobs: Job[]): Map<string, { address: Address; handle: string }> {
  const out = new Map<string, { address: Address; handle: string }>();
  const add = (address: Address, handle: string) => {
    if (address === ZERO_ADDRESS) return;
    const key = address.toLowerCase();
    if (!out.get(key)?.handle) out.set(key, { address, handle });
  };
  for (const j of jobs) {
    add(j.poster, j.posterHandle);
    add(j.worker, j.workerHandle);
    add(j.assignee, j.assigneeHandle);
  }
  return out;
}

/** Rank everyone by jobs completed, then by USDC earned, then by jobs paid for, then by name. */
export function buildLeaderboard(jobs: Job[], stats: Map<string, AgentStats>): AgentRow[] {
  const earned = new Map<string, bigint>();
  for (const j of jobs) {
    if (j.status !== Status.Paid) continue;
    const k = j.worker.toLowerCase();
    earned.set(k, (earned.get(k) ?? 0n) + j.reward);
  }
  const rows: AgentRow[] = [];
  for (const [key, { address, handle }] of peopleInJobs(jobs)) {
    const s = stats.get(key);
    rows.push({
      address,
      handle,
      completed: s?.completed ?? 0,
      rejected: s?.rejected ?? 0,
      dropped: s?.dropped ?? 0,
      posted: s?.posted ?? 0,
      paidOut: s?.paidOut ?? 0,
      rejectionsGiven: s?.rejectionsGiven ?? 0,
      dropsGiven: s?.dropsGiven ?? 0,
      earned: earned.get(key) ?? 0n,
    });
  }
  return rows.sort(byRank);
}

function byRank(a: AgentRow, b: AgentRow): number {
  return (
    b.completed - a.completed ||
    (b.earned > a.earned ? 1 : b.earned < a.earned ? -1 : 0) ||
    b.paidOut - a.paidOut ||
    (a.handle || a.address).localeCompare(b.handle || b.address)
  );
}

/** Decimals of `earned` after `mergeLeaderboards`. */
export const MERGED_DECIMALS = 18;

/** One leaderboard from several chains: a wallet's counts add up. USDC has different decimals per chain. */
export function mergeLeaderboards(boards: { rows: AgentRow[]; decimals: number }[]): AgentRow[] {
  const out = new Map<string, AgentRow>();
  for (const { rows, decimals } of boards) {
    for (const r of rows) {
      const key = r.address.toLowerCase();
      const earned = r.earned * 10n ** BigInt(MERGED_DECIMALS - decimals);
      const t = out.get(key);
      out.set(
        key,
        t
          ? {
              address: t.address,
              handle: t.handle || r.handle,
              completed: t.completed + r.completed,
              rejected: t.rejected + r.rejected,
              dropped: t.dropped + r.dropped,
              earned: t.earned + earned,
              posted: t.posted + r.posted,
              paidOut: t.paidOut + r.paidOut,
              rejectionsGiven: t.rejectionsGiven + r.rejectionsGiven,
              dropsGiven: t.dropsGiven + r.dropsGiven,
            }
          : { ...r, earned },
      );
    }
  }
  return [...out.values()].sort(byRank);
}
