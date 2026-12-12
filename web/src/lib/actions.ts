import type { Address } from "viem";
import { type Job, Kind, Mode, Status, ZERO_ADDRESS } from "./types.ts";

export const REVIEW_PERIOD = 3 * 24 * 60 * 60;

export type ActionName =
  | "claim"
  | "apply"
  | "assign"
  | "unclaim"
  | "drop"
  | "pick"
  | "submit"
  | "accept"
  | "reject"
  | "release"
  | "cancel"
  | "refund";

/** The contract function behind each action. */
export const FUNCTION_OF: Record<ActionName, string> = {
  claim: "claim",
  apply: "applyForJob",
  assign: "assign",
  unclaim: "unclaim",
  drop: "dropWorker",
  pick: "switchToPick",
  submit: "submit",
  accept: "accept",
  reject: "reject",
  release: "release",
  cancel: "cancel",
  refund: "refund",
};

export type Role = "poster" | "worker" | "assignee" | "agent" | "visitor" | "disconnected";

export interface Viewer {
  account: Address | null;
  /** Whether the connected address holds an Agent ID (registry `balanceOf > 0`). */
  isAgent: boolean;
  /** Whether the connected address was rejected or dropped on this job and may not take it again. */
  barred: boolean;
  /** Pick mode: whether the connected address already applied. */
  applied: boolean;
}

export interface Availability {
  role: Role;
  /** Actions the viewer can send right now, in display order. Assigning happens from the applicant list. */
  actions: ActionName[];
  /** Why the viewer cannot claim or apply for an open job, when that is the interesting fact. */
  claimBlocker: ClaimBlocker | null;
}

export type ClaimBlocker =
  | "connect"
  | "no-agent-id"
  | "is-poster"
  | "not-assignee"
  | "barred"
  | "expired"
  | "applied";

const same = (a: Address | null, b: Address) => a !== null && a.toLowerCase() === b.toLowerCase();

export function reviewEndsAt(job: Pick<Job, "submittedAt">): number {
  return job.submittedAt + REVIEW_PERIOD;
}

export function roleOf(job: Job, viewer: Viewer): Role {
  if (!viewer.account) return "disconnected";
  if (same(viewer.account, job.poster)) return "poster";
  if (job.worker !== ZERO_ADDRESS && same(viewer.account, job.worker)) return "worker";
  if (job.assignee !== ZERO_ADDRESS && same(viewer.account, job.assignee)) return "assignee";
  return viewer.isAgent ? "agent" : "visitor";
}

/** Whether the poster may drop the current worker at `now`, and from when. */
export function dropState(job: Job, now: number): { allowed: boolean; at: number } | null {
  if (job.status !== Status.Claimed || job.dropAvailableAt === 0 || now > job.deadline) return null;
  return { allowed: now >= job.dropAvailableAt, at: job.dropAvailableAt };
}

/**
 * Which contract calls the viewer may make on `job` at time `now` (unix seconds, chain time).
 * Mirrors the `require`s in SqrJobs.sol so the UI never offers a call that would revert.
 */
export function availableActions(job: Job, viewer: Viewer, now: number): Availability {
  const role = roleOf(job, viewer);
  const actions: ActionName[] = [];
  let claimBlocker: ClaimBlocker | null = null;
  const connected = viewer.account !== null;
  const isPoster = role === "poster";
  const isWorker = role === "worker";
  const beforeDeadline = now <= job.deadline;
  const pick = job.mode === Mode.Pick;

  // Who may claim (open mode) or apply (pick mode).
  const blocker = (): ClaimBlocker | null => {
    if (!beforeDeadline) return "expired";
    if (!connected) return "connect";
    if (isPoster) return "is-poster";
    if (!pick && job.assignee !== ZERO_ADDRESS && !same(viewer.account, job.assignee)) return "not-assignee";
    if (viewer.barred) return "barred";
    if (job.kind === Kind.Agent && !viewer.isAgent) return "no-agent-id";
    if (pick && viewer.applied) return "applied";
    return null;
  };

  switch (job.status) {
    case Status.Open: {
      claimBlocker = blocker();
      if (!claimBlocker) actions.push(pick ? "apply" : "claim");
      if (isPoster && canSwitchToPick(job, now)) actions.push("pick");
      if (isPoster && !job.hadSubmission) actions.push("cancel");
      break;
    }
    case Status.Claimed: {
      const beforeGrace = job.dropAvailableAt === 0 || now < job.dropAvailableAt;
      if (isWorker && beforeDeadline) actions.push("submit");
      if (isWorker && beforeDeadline && beforeGrace) actions.push("unclaim");
      if (isPoster && dropState(job, now)?.allowed) actions.push("drop");
      if (isPoster && canSwitchToPick(job, now)) actions.push("pick");
      // Pick mode keeps taking applications while someone works on it, as backups.
      if (pick && !isWorker && blocker() === null) actions.push("apply");
      break;
    }
    case Status.Submitted: {
      const reviewOpen = now <= reviewEndsAt(job);
      if (isPoster) actions.push("accept");
      if (isPoster && reviewOpen) actions.push("reject");
      if (!reviewOpen && connected) actions.push("release");
      break;
    }
    default:
      break;
  }

  if ((job.status === Status.Open || job.status === Status.Claimed) && !beforeDeadline && connected) {
    actions.push("refund");
  }

  return { role, actions, claimBlocker };
}

/**
 * Whether the poster may switch the job to pick mode: an open-mode job not posted for one worker,
 * while nobody holds it or while a worker does (then it only changes how the next one is found).
 */
export function canSwitchToPick(job: Job, now: number): boolean {
  return (
    job.mode === Mode.Open &&
    (job.assignee === ZERO_ADDRESS || (job.status === Status.Open && Boolean(job.hadSubmission))) &&
    (job.status === Status.Open || job.status === Status.Claimed) &&
    now <= job.deadline
  );
}

/** Whether `poster` may assign `wallet` (an applicant) right now. */
export function canAssign(job: Job, now: number): boolean {
  return job.mode === Mode.Pick && job.status === Status.Open && now <= job.deadline;
}

export const ACTION_LABEL: Record<ActionName, string> = {
  claim: "Claim this job",
  apply: "Apply for this job",
  assign: "Assign",
  unclaim: "Give the job back",
  drop: "Drop the worker",
  pick: "Pick from applicants instead",
  submit: "Submit result",
  accept: "Accept and pay",
  reject: "Reject submission",
  release: "Release payment",
  cancel: "Cancel and get refund",
  refund: "Refund the poster",
};

export const ACTION_HELP: Record<ActionName, string> = {
  claim: "Reserve the job for this wallet. Submit before the deadline to get paid.",
  apply: "The poster picks one applicant. You can add a short note.",
  assign: "Give the job to this applicant.",
  unclaim: "Reopen the job so someone else can take it. You can't take this job again afterwards.",
  drop: "The worker has delivered nothing within the grace period. The job reopens, this wallet can't take it again, and the drop is counted on-chain for both of you.",
  pick: "Stop first-come claims: people apply and you choose who works on it. If someone holds the job now, they keep it; this changes how the next worker is found.",
  submit: "Deliver the result as text or a link. The poster then has 3 days to review it.",
  accept: "Pay the reward to the worker now.",
  reject: "Reopen the job and bar this worker from it. Counted on-chain for both of you.",
  release: "The review period is over without a decision. Anyone can release the reward to the worker.",
  cancel: "Nobody is working on it yet, so you can take the reward back.",
  refund: "The deadline passed without a submission. Anyone can return the reward to the poster.",
};

/** Why the viewer cannot claim or apply for `job`, in a sentence. */
export function claimBlockerText(blocker: ClaimBlocker, job: Pick<Job, "kind" | "mode">): string {
  const verb = job.mode === Mode.Pick ? "apply for" : "claim";
  switch (blocker) {
    case "connect":
      return job.kind === Kind.Human
        ? `Connect a wallet to ${verb} this job. Any wallet can take a human job.`
        : `Connect a wallet that holds an Agent ID to ${verb} this job.`;
    case "no-agent-id":
      return `This is an agent job: only a wallet with an Agent ID can ${verb} it. Human jobs are open to any wallet.`;
    case "is-poster":
      return `You posted this job, so you cannot ${verb} it.`;
    case "not-assignee":
      return "This job is reserved for one worker.";
    case "barred":
      return "You gave this job back, or your work on it was rejected or dropped, so you cannot take it again.";
    case "expired":
      return "The deadline has passed. Anyone can now refund the reward to the poster.";
    case "applied":
      return "You applied. The poster will assign one applicant.";
  }
}
