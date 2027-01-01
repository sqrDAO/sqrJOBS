import { type Address, type Hash, parseAbiItem, parseEventLogs } from "viem";
import { sqrJobsAbi } from "./abis.ts";
import { clientFor } from "./client.ts";
import type { ChainConfig } from "./config.ts";
import { type AgentStats, type Job, type RawJobView, toJob } from "./types.ts";

export async function fetchJobCount(c: ChainConfig): Promise<number> {
  return Number(await clientFor(c).readContract({ address: c.address, abi: sqrJobsAbi, functionName: "jobCount" }));
}

export async function fetchJobs(c: ChainConfig, from: number, count: number): Promise<Job[]> {
  const raw = await clientFor(c).readContract({
    address: c.address,
    abi: sqrJobsAbi,
    functionName: "getJobs",
    args: [BigInt(from), BigInt(count)],
  });
  return (raw as readonly RawJobView[]).map((v) => toJob(v, c.key));
}

/** Every job, oldest first, in windows of `pageSize`. */
export async function fetchAllJobs(c: ChainConfig, pageSize = 100): Promise<Job[]> {
  const total = await fetchJobCount(c);
  const windows: Promise<Job[]>[] = [];
  for (let from = 0; from < total; from += pageSize) windows.push(fetchJobs(c, from, pageSize));
  return (await Promise.all(windows)).flat();
}

export async function fetchJob(c: ChainConfig, id: bigint): Promise<Job> {
  const raw = await clientFor(c).readContract({ address: c.address, abi: sqrJobsAbi, functionName: "getJob", args: [id] });
  return toJob(raw as RawJobView, c.key);
}

export async function fetchBarred(c: ChainConfig, id: bigint, who: Address): Promise<boolean> {
  return clientFor(c).readContract({ address: c.address, abi: sqrJobsAbi, functionName: "barred", args: [id, who] });
}

export async function fetchHadSubmission(c: ChainConfig, id: bigint): Promise<boolean> {
  try {
    return await clientFor(c).readContract({ address: c.address, abi: sqrJobsAbi, functionName: "hadSubmission", args: [id] });
  } catch {
    // sqrjobs-v3 does not expose hadSubmission; fall back to false until v4 is deployed.
    return false;
  }
}

export async function fetchStats(c: ChainConfig, who: Address): Promise<AgentStats> {
  const [posted, paidOut, rejectionsGiven, completed, rejected, dropsGiven, dropped] = await clientFor(c).readContract({
    address: c.address,
    abi: sqrJobsAbi,
    functionName: "stats",
    args: [who],
  });
  return { posted, paidOut, rejectionsGiven, completed, rejected, dropsGiven, dropped };
}

/** The job id a `postJob` / `postJobFor` transaction created. */
export async function postedJobId(c: ChainConfig, hash: Hash): Promise<bigint | null> {
  const receipt = await clientFor(c).getTransactionReceipt({ hash });
  const [log] = parseEventLogs({ abi: sqrJobsAbi, eventName: "JobPosted", logs: receipt.logs });
  return log ? log.args.id : null;
}

export interface Applicant {
  wallet: Address;
  handle: string;
}

/** Pick mode: every applicant, in the order they applied. */
export async function fetchApplicants(c: ChainConfig, id: bigint, pageSize = 100): Promise<Applicant[]> {
  const out: Applicant[] = [];
  for (let from = 0n; ; from += BigInt(pageSize)) {
    const page = await clientFor(c).readContract({
      address: c.address,
      abi: sqrJobsAbi,
      functionName: "getApplicants",
      args: [id, from, BigInt(pageSize)],
    });
    out.push(...page.map((a) => ({ wallet: a.wallet, handle: a.handle })));
    if (page.length < pageSize) return out;
  }
}

export async function fetchApplied(c: ChainConfig, id: bigint, who: Address): Promise<boolean> {
  return clientFor(c).readContract({ address: c.address, abi: sqrJobsAbi, functionName: "applied", args: [id, who] });
}

const appliedEvent = parseAbiItem("event Applied(uint256 indexed id, address indexed applicant, string note)");

/**
 * Applicants' notes, which live only in `Applied` events. Best effort: some public RPCs refuse log
 * queries over many blocks, and then this returns an empty map. Keys are lowercase addresses.
 */
export async function fetchApplicationNotes(c: ChainConfig, id: bigint): Promise<Map<string, string>> {
  try {
    const logs = await clientFor(c).getLogs({ address: c.address, event: appliedEvent, args: { id }, fromBlock: "earliest" });
    return new Map(logs.map((l) => [String(l.args.applicant).toLowerCase(), l.args.note ?? ""]));
  } catch {
    return new Map();
  }
}
