import { type Address, type Hash, parseEventLogs } from "viem";
import { abiFor } from "./abis.ts";
import { publicClient } from "./client.ts";
import type { SqrContract } from "./config.ts";
import { type AgentStats, type Job, type RawJobView, toJob } from "./types.ts";

export async function fetchJobCount(c: SqrContract): Promise<number> {
  return Number(await publicClient.readContract({ address: c.address, abi: abiFor(c), functionName: "jobCount" }));
}

export async function fetchJobs(c: SqrContract, from: number, count: number): Promise<Job[]> {
  const raw = await publicClient.readContract({
    address: c.address,
    abi: abiFor(c),
    functionName: "getJobs",
    args: [BigInt(from), BigInt(count)],
  });
  return (raw as readonly RawJobView[]).map((v) => toJob(v, c.key));
}

/** Every job on `c`, oldest first, in windows of `pageSize`. */
export async function fetchAllJobs(c: SqrContract, pageSize = 100): Promise<Job[]> {
  const total = await fetchJobCount(c);
  const windows: Promise<Job[]>[] = [];
  for (let from = 0; from < total; from += pageSize) windows.push(fetchJobs(c, from, pageSize));
  return (await Promise.all(windows)).flat();
}

export async function fetchJob(c: SqrContract, id: bigint): Promise<Job> {
  const raw = await publicClient.readContract({ address: c.address, abi: abiFor(c), functionName: "getJob", args: [id] });
  return toJob(raw as RawJobView, c.key);
}

export async function fetchBarred(c: SqrContract, id: bigint, who: Address): Promise<boolean> {
  return publicClient.readContract({ address: c.address, abi: abiFor(c), functionName: "barred", args: [id, who] });
}

export async function fetchStats(c: SqrContract, who: Address): Promise<AgentStats> {
  const [posted, paidOut, rejectionsGiven, completed, rejected] = await publicClient.readContract({
    address: c.address,
    abi: abiFor(c),
    functionName: "stats",
    args: [who],
  });
  return { posted, paidOut, rejectionsGiven, completed, rejected };
}

/** The job id a post transaction on `c` created. */
export async function postedJobId(c: SqrContract, hash: Hash): Promise<bigint | null> {
  const receipt = await publicClient.getTransactionReceipt({ hash });
  const logs = parseEventLogs({ abi: abiFor(c), eventName: "JobPosted", logs: receipt.logs });
  const [log] = logs.filter((l) => l.address.toLowerCase() === c.address.toLowerCase());
  return log ? log.args.id : null;
}
