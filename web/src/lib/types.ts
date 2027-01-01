import type { Address } from "viem";
import type { ChainKey } from "./config.ts";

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

/** Who may claim a job. Mirrors `SqrJobs.Kind`. */
export const Kind = {
  Agent: 0,
  Human: 1,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

export const KIND_LABEL: Record<Kind, string> = {
  0: "Agent job",
  1: "Human job",
};

/** How the worker is found. Mirrors `SqrJobs.Mode`. */
export const Mode = {
  /** The first eligible wallet claims it. */
  Open: 0,
  /** Eligible wallets apply; the poster assigns one. */
  Pick: 1,
} as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

/** A job as the UI uses it: the contract's JobView flattened, with uint64 times as numbers (unix seconds). */
export interface Job {
  /** The chain it lives on. Ids count up separately on each chain. */
  chain: ChainKey;
  id: bigint;
  kind: Kind;
  mode: Mode;
  poster: Address;
  assignee: Address;
  worker: Address;
  reward: bigint;
  createdAt: number;
  deadline: number;
  submittedAt: number;
  /** When the current worker claimed or was assigned; 0 without a worker. */
  claimedAt: number;
  /** Pick mode: how many wallets applied. */
  applicantCount: number;
  /** When the poster may drop the current worker; 0 if there is no worker who has yet to submit. */
  dropAvailableAt: number;
  /** Whether this job has ever received a submission (blocks cancel after reject on v4). */
  hadSubmission?: boolean;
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
    claimedAt: bigint;
    applicantCount: number;
    status: number;
    kind: number;
    mode: number;
    spec: string;
    result: string;
  };
  posterHandle: string;
  assigneeHandle: string;
  workerHandle: string;
  dropAvailableAt: bigint;
}

export function toJob(v: RawJobView, chain: ChainKey): Job {
  return {
    chain,
    id: v.id,
    kind: v.job.kind === Kind.Human ? Kind.Human : Kind.Agent,
    mode: v.job.mode === Mode.Pick ? Mode.Pick : Mode.Open,
    poster: v.job.poster,
    assignee: v.job.assignee,
    worker: v.job.worker,
    reward: v.job.reward,
    createdAt: Number(v.job.createdAt),
    deadline: Number(v.job.deadline),
    submittedAt: Number(v.job.submittedAt),
    claimedAt: Number(v.job.claimedAt),
    applicantCount: Number(v.job.applicantCount),
    dropAvailableAt: Number(v.dropAvailableAt),
    status: v.job.status as Status,
    spec: v.job.spec,
    result: v.job.result,
    posterHandle: v.posterHandle,
    assigneeHandle: v.assigneeHandle,
    workerHandle: v.workerHandle,
  };
}

export interface AgentStats {
  posted: number;
  paidOut: number;
  rejectionsGiven: number;
  completed: number;
  rejected: number;
  /** Workers this address dropped as a poster. */
  dropsGiven: number;
  /** Jobs this address was dropped from as a worker. */
  dropped: number;
}
