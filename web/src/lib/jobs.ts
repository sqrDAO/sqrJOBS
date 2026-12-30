import type { ChainKey } from "./config.ts";
import type { Job } from "./types.ts";

/** A job's page. BNB Chain jobs keep the address they had before there was a second chain. */
export function jobPath(chain: ChainKey, id: bigint | string): string {
  return chain === "bsc" ? `/jobs/${id}` : `/${chain}/jobs/${id}`;
}

/** "Job #3", or "Job #3 on Base": every chain has its own job #3. */
export function jobLabel(job: Pick<Job, "chain" | "id">): string {
  return job.chain === "base" ? `Job #${job.id} on Base` : `Job #${job.id}`;
}
