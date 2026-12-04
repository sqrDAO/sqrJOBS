import type { Address } from "viem";
import type { ContractKey } from "./config.ts";

export const Status = {
  None: 0,
  Open: 1,
  Claimed: 2,
  Submitted: 3,
  Paid: 4,
  Cancelled: 5,
  Refunded: 6,
} as const;
export type Status = (typeof Status)[keyof typeof Status];

export const STATUS_LABEL: Record<Status, string> = {
  0: "Unknown",
  1: "Open",
  2: "Claimed",
  3: "In review",
  4: "Paid",
  5: "Cancelled",
  6: "Refunded",
};

/** Who may claim a job. Mirrors `SqrJobs.Kind`; every v1 job is an agent job. */
export const Kind = {
  Agent: 0,
  Human: 1,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

export const KIND_LABEL: Record<Kind, string> = {
  0: "Agent job",
  1: "Human job",
};

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

/** A job as the UI uses it: the contract's JobView flattened, with uint64 times as numbers (unix seconds). */
export interface Job {
  /** Which contract the job lives on. Ids are only unique within one contract. */
  source: ContractKey;
  id: bigint;
  kind: Kind;
  poster: Address;
  assignee: Address;
  worker: Address;
  reward: bigint;
  createdAt: number;
  deadline: number;
  submittedAt: number;
  status: Status;
  spec: string;
  result: string;
  posterHandle: string;
  assigneeHandle: string;
  workerHandle: string;
}

/** The shape viem decodes `JobView` into. */
export interface RawJobView {
  id: bigint;
  job: {
    poster: Address;
    assignee: Address;
    worker: Address;
    reward: bigint;
    createdAt: bigint;
    deadline: bigint;
    submittedAt: bigint;
    status: number;
    /** Missing on v1, where every job is an agent job. */
    kind?: number;
    spec: string;
    result: string;
  };
  posterHandle: string;
  assigneeHandle: string;
  workerHandle: string;
}

export function toJob(v: RawJobView, source: ContractKey = "current"): Job {
  return {
    source,
    id: v.id,
    kind: v.job.kind === Kind.Human ? Kind.Human : Kind.Agent,
    poster: v.job.poster,
    assignee: v.job.assignee,
    worker: v.job.worker,
    reward: v.job.reward,
    createdAt: Number(v.job.createdAt),
    deadline: Number(v.job.deadline),
    submittedAt: Number(v.job.submittedAt),
    status: v.job.status as Status,
    spec: v.job.spec,
    result: v.job.result,
    posterHandle: v.posterHandle,
    assigneeHandle: v.assigneeHandle,
    workerHandle: v.workerHandle,
  };
}

/** The app path of a job: `/jobs/<id>` on the current contract, `/jobs/v1-<id>` on v1. */
export function jobPath(job: Pick<Job, "source" | "id">): string {
  return job.source === "v1" ? `/jobs/v1-${job.id}` : `/jobs/${job.id}`;
}

/** Parses the `:id` segment of a job URL. Null when it is not a job reference. */
export function parseJobRef(param: string | undefined): { source: ContractKey; id: bigint } | null {
  const m = param ? /^(v1-)?(\d{1,20})$/.exec(param) : null;
  if (!m) return null;
  return { source: m[1] ? "v1" : "current", id: BigInt(m[2]) };
}

/** "#12", or "v1 #12" for a job on the legacy contract. */
export function jobLabel(job: Pick<Job, "source" | "id">): string {
  return `${job.source === "v1" ? "v1 " : ""}#${job.id}`;
}

export interface AgentStats {
  posted: number;
  paidOut: number;
  rejectionsGiven: number;
  completed: number;
  rejected: number;
}
