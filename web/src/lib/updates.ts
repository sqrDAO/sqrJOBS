import type { Address } from "viem";
import { dropState, reviewEndsAt } from "./actions.ts";
import { involves } from "./board.ts";
import type { ChainKey } from "./config.ts";
import { displayName, formatAmount } from "./format.ts";
import { jobLabel } from "./jobs.ts";
import { type Job, Mode, Status, ZERO_ADDRESS } from "./types.ts";

/**
 * Job updates for the connected wallet, worked out in the browser from the contract's current state.
 * What the wallet last saw is a small snapshot per job, kept in localStorage; nothing is sent anywhere.
 * Job text (spec, result) is untrusted and never goes into an update.
 */

/** What a wallet last saw of one job. */
export interface SeenJob {
  status: number;
  /** Worker, lowercase; the zero address when nobody holds the job. */
  worker: string;
  applicants: number;
  submittedAt: number;
}

/** Job id (decimal string) to what the wallet last saw, for one chain. Only jobs the wallet is part of. */
export type Snapshot = Record<string, SeenJob>;

export interface Due {
  label: string;
  at: number;
}

export interface Update {
  /** Stable for one change of one job: used to show each browser notification once. */
  key: string;
  chain: ChainKey;
  jobId: bigint;
  text: string;
  dues: Due[];
}

export interface Attention {
  chain: ChainKey;
  jobId: bigint;
  text: string;
  dues: Due[];
  /** The wallet can act on it right now, or loses something if it doesn't. */
  urgent: boolean;
}

export interface Money {
  decimals: number;
  symbol: string;
}

const lower = (a: string) => a.toLowerCase();
const ZERO = lower(ZERO_ADDRESS);

export function seenOf(job: Job): SeenJob {
  return { status: job.status, worker: lower(job.worker), applicants: job.applicantCount, submittedAt: job.submittedAt };
}

function sameSeen(a: SeenJob, b: SeenJob): boolean {
  return a.status === b.status && a.worker === b.worker && a.applicants === b.applicants && a.submittedAt === b.submittedAt;
}

/** The snapshot of every job `me` is part of right now. */
export function snapshotOf(jobs: Job[], me: Address): Snapshot {
  const out: Snapshot = {};
  for (const j of jobs) if (involves(j, me)) out[j.id.toString()] = seenOf(j);
  return out;
}

/** `snapshot` with `job` marked as seen by `me` (removed when `me` is no longer part of it). */
export function markSeen(snapshot: Snapshot, job: Job, me: Address): Snapshot {
  const next = { ...snapshot };
  if (involves(job, me)) next[job.id.toString()] = seenOf(job);
  else delete next[job.id.toString()];
  return next;
}

function workerName(job: Job): string {
  return displayName(job.worker, job.workerHandle) || "a worker";
}

/** What changed on each of `me`'s jobs on one chain since `prev`, newest job first. */
export function diffJobs(prev: Snapshot, jobs: Job[], me: Address, money: Money): Update[] {
  const m = lower(me);
  const out: Update[] = [];
  const reward = (j: Job) => `${formatAmount(j.reward, money.decimals)} ${money.symbol}`;

  for (const j of [...jobs].sort((a, b) => (a.id < b.id ? 1 : -1))) {
    const id = j.id.toString();
    const before = prev[id];
    const now = seenOf(j);
    if (!before && !involves(j, me)) continue;
    if (before && sameSeen(before, now)) continue;

    const label = jobLabel(j);
    const key = `${j.chain}:${id}:${now.status}:${now.worker}:${now.applicants}:${now.submittedAt}`;
    const add = (kind: string, text: string, dues: Due[] = []) =>
      out.push({ key: `${key}:${kind}`, chain: j.chain, jobId: j.id, text, dues });
    const isPoster = lower(j.poster) === m;
    const wasWorker = before?.worker === m;
    const isWorker = now.worker === m;

    if (isPoster) {
      if (!before) continue; // A job this wallet just posted, or the first look: nothing to report.
      if (now.applicants > before.applicants) {
        const n = now.applicants - before.applicants;
        add("applied", `${label}: ${n} new applicant${n === 1 ? "" : "s"}. Pick one to work on it.`);
      }
      if (now.worker !== before.worker && now.worker !== ZERO) {
        add(
          "worker",
          `${label}: ${workerName(j)} ${j.mode === Mode.Pick ? "was assigned and" : "claimed it and"} is working on it.`,
          j.status === Status.Claimed ? [{ label: "Deadline", at: j.deadline }, { label: "You can drop them from", at: j.dropAvailableAt }] : [],
        );
      }
      if (before.worker !== ZERO && now.worker === ZERO && before.status === Status.Claimed && now.status === Status.Open) {
        add("left", `${label}: the worker gave it back or was dropped. It is open again.`);
      }
      if (now.status !== before.status || now.submittedAt !== before.submittedAt) {
        switch (now.status) {
          case Status.Submitted:
            add("submitted", `${label}: ${workerName(j)} submitted a result. Review it before payment is released automatically.`, [
              { label: "Paid automatically from", at: reviewEndsAt(j) },
            ]);
            break;
          case Status.Paid:
            add("paid", `${label}: ${reward(j)} was paid to ${workerName(j)}.`);
            break;
          case Status.Refunded:
            add("refunded", `${label}: the deadline passed without a result, and ${reward(j)} was refunded to you.`);
            break;
          case Status.Cancelled:
            add("cancelled", `${label} was cancelled and ${reward(j)} returned to you.`);
            break;
        }
      }
      continue;
    }

    if (isWorker && !wasWorker) {
      add(
        "start",
        j.mode === Mode.Pick ? `${label}: you were assigned this job.` : `${label}: you are working on this job.`,
        j.status === Status.Claimed ? [{ label: "Submit by", at: j.deadline }, { label: "The poster can drop you from", at: j.dropAvailableAt }] : [],
      );
    } else if (wasWorker && !isWorker) {
      if (before!.status === Status.Submitted && now.status !== Status.Submitted) {
        add("rejected", `${label}: the poster rejected your result. You can't take this job again.`);
      } else if (now.status === Status.Refunded) {
        add("refunded", `${label}: the deadline passed and the reward was refunded to the poster.`);
      } else {
        add("removed", `${label}: you are no longer the worker (dropped by the poster, or given back).`);
      }
      continue;
    }

    if (isWorker && before && now.status !== before.status) {
      if (now.status === Status.Paid) add("paid", `${label}: you were paid ${reward(j)}.`);
      else if (now.status === Status.Refunded) add("refunded", `${label}: the deadline passed and the reward was refunded to the poster.`);
    }

    // Posted for this wallet, which has not taken it yet.
    if (!isWorker && lower(j.assignee) === m) {
      if (!before) {
        add("for-you", `${label} was posted for you. Claim it to start.`, [{ label: "Deadline", at: j.deadline }]);
      } else if (now.status !== before.status && (now.status === Status.Cancelled || now.status === Status.Refunded)) {
        add("closed", `${label}, posted for you, was ${now.status === Status.Cancelled ? "cancelled" : "refunded"}.`);
      }
    }
  }
  return out;
}

/** What `me` should act on now, with the deadlines that matter, most urgent first. */
export function needsAttention(jobs: Job[], me: Address, now: number): Attention[] {
  const m = lower(me);
  const out: Attention[] = [];
  for (const j of jobs) {
    const label = jobLabel(j);
    const isPoster = lower(j.poster) === m;
    const isWorker = lower(j.worker) === m;
    const live = j.status === Status.Open || j.status === Status.Claimed;
    const pastDeadline = now > j.deadline;

    if (isPoster) {
      if (j.status === Status.Submitted) {
        const end = reviewEndsAt(j);
        out.push(
          now <= end
            ? { chain: j.chain, jobId: j.id, text: `${label}: review the result. Accept or reject it before payment is released automatically.`, dues: [{ label: "Paid automatically from", at: end }], urgent: true }
            : { chain: j.chain, jobId: j.id, text: `${label}: the review period is over. Anyone can now release the payment.`, dues: [], urgent: false },
        );
      } else if (live && pastDeadline) {
        out.push({ chain: j.chain, jobId: j.id, text: `${label}: the deadline passed without a result. Refund the reward.`, dues: [], urgent: true });
      } else if (j.status === Status.Open && j.mode === Mode.Pick && j.applicantCount > 0) {
        out.push({
          chain: j.chain, jobId: j.id,
          text: `${label}: ${j.applicantCount} applicant${j.applicantCount === 1 ? "" : "s"} waiting. Assign one.`,
          dues: [{ label: "Deadline", at: j.deadline }],
          urgent: true,
        });
      } else if (dropState(j, now)?.allowed) {
        out.push({ chain: j.chain, jobId: j.id, text: `${label}: the worker has not delivered yet. You can drop them and reopen the job.`, dues: [{ label: "Deadline", at: j.deadline }], urgent: false });
      }
      continue;
    }

    if (isWorker) {
      if (j.status === Status.Claimed && !pastDeadline) {
        const dues = [{ label: "Submit by", at: j.deadline }];
        if (j.dropAvailableAt > 0) dues.push({ label: now >= j.dropAvailableAt ? "The poster can drop you since" : "The poster can drop you from", at: j.dropAvailableAt });
        out.push({ chain: j.chain, jobId: j.id, text: `${label}: submit your result.`, dues, urgent: true });
      } else if (j.status === Status.Submitted) {
        const end = reviewEndsAt(j);
        out.push(
          now <= end
            ? { chain: j.chain, jobId: j.id, text: `${label}: your result is in review.`, dues: [{ label: "Paid automatically from", at: end }], urgent: false }
            : { chain: j.chain, jobId: j.id, text: `${label}: the review period is over. Release your payment.`, dues: [], urgent: true },
        );
      }
      continue;
    }

    if (lower(j.assignee) === m && j.status === Status.Open && j.mode === Mode.Open && !pastDeadline) {
      out.push({ chain: j.chain, jobId: j.id, text: `${label} was posted for you. Claim it to start.`, dues: [{ label: "Deadline", at: j.deadline }], urgent: true });
    }
  }
  return sortAttention(out);
}

/** Urgent first, then by the nearest deadline. */
export function sortAttention(list: Attention[]): Attention[] {
  const firstDue = (a: Attention) => Math.min(...a.dues.map((d) => d.at), Number.MAX_SAFE_INTEGER);
  return [...list].sort((a, b) => Number(b.urgent) - Number(a.urgent) || firstDue(a) - firstDue(b));
}

/** localStorage key for one wallet's snapshot on one contract. */
export function snapshotKey(chainId: number, contract: Address, me: Address): string {
  return `sqrjobs:seen:${chainId}:${lower(contract)}:${lower(me)}`;
}

export function readSnapshot(key: string): Snapshot | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Snapshot) : null;
  } catch {
    return null;
  }
}

export function writeSnapshot(key: string, snapshot: Snapshot): void {
  try {
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    // Storage full or blocked: updates then reset on the next visit, which is harmless.
  }
}
