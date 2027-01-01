import { type Applicant, fetchApplicants, fetchApplicationNotes, fetchBarred } from "./api.ts";
import type { ChainConfig } from "./config.ts";
import type { AgentStats } from "./types.ts";
import type { AsyncState } from "./useAsync.ts";

export interface ApplicantRow extends Applicant {
  barred: boolean;
  note: string;
}

/**
 * Applicants with their notes (best effort, from events) and whether each is barred from the job.
 * Their counts are read row by row, so a failed read never costs the poster the list.
 */
export async function loadApplicants(c: ChainConfig, id: bigint): Promise<ApplicantRow[]> {
  const [list, notes] = await Promise.all([fetchApplicants(c, id), fetchApplicationNotes(c, id)]);
  const barred = await Promise.all(list.map((a) => fetchBarred(c, id, a.wallet)));
  return list.map((a, i) => ({ ...a, barred: barred[i], note: notes.get(a.wallet.toLowerCase()) ?? "" }));
}

/** One applicant's counts as text. A failed read says so: zeros would read as an empty record. */
export function countsText(stats: AsyncState<AgentStats>): string {
  if (stats.status === "loading") return "Loading counts…";
  if (stats.status === "error") return "Counts unavailable";
  const { completed, rejected, dropped } = stats.data;
  return `Completed ${completed} · Rejected ${rejected} · Dropped ${dropped}`;
}
