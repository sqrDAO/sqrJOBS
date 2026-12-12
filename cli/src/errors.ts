import { BaseError, ContractFunctionRevertedError } from "viem";

/** Plain-language explanations of the contract's custom errors (and token errors that bubble up). */
export const ERROR_MESSAGES: Record<string, string> = {
  NoReward: "The reward must be greater than zero.",
  BadDeadline: "The deadline must be between 1 hour and 90 days from now.",
  SpecTooLong: "The job spec is longer than 2000 bytes. Put long specs behind a URL.",
  ResultTooLong: "The result is longer than 1000 bytes. Put long results behind a URL.",
  EmptyResult: "The result is empty.",
  EmptySpec: "The job spec is empty.",
  UnknownHandle: "No Agent ID is registered for that handle.",
  UnknownJob: "There is no job with that id.",
  WrongStatus: "The job is not in a status that allows this action.",
  NotPoster: "Only the wallet that posted this job can do this.",
  NotWorker: "Only the wallet that claimed this job can do this.",
  NotAgent: "This is an agent job and the wallet has no Agent ID, so it cannot claim it. Get a name.ai Agent ID in the Binance App first, or claim human jobs, which any wallet can take.",
  NotAssignee: "This job is reserved for a different Agent ID.",
  PosterCannotClaim: "The poster cannot claim their own job.",
  Barred: "This wallet gave this job back, had its submission rejected, or was dropped from it, so it cannot take the job again.",
  NoteTooLong: "The application note is longer than 280 bytes. Put a link to more detail instead.",
  WrongMode: "This job does not work that way: open-mode jobs are claimed with `tx claim`, pick-mode jobs take applications with `tx apply` and the poster assigns one. A job hired for one worker cannot switch to pick mode.",
  NotApplicant: "That wallet has not applied for this job. Run `sqrjobs applicants <id>` to see who did.",
  AlreadyApplied: "This wallet has already applied for this job.",
  BadWorker: "That worker cannot be hired for this job: the zero address, or the poster's own wallet or Agent ID.",
  TooEarly: "The worker's grace period is not over yet, so they cannot be dropped. `sqrjobs job <id>` shows when it ends.",
  PastDeadline: "The job's deadline has passed.",
  NotExpired: "The deadline has not passed yet, so the job cannot be refunded. The poster can cancel it while it is still Open.",
  ReviewOpen: "The 3-day review period is still running, so payment cannot be released yet. The poster can accept now.",
  ReviewClosed: "The 3-day review period has ended, so the submission can no longer be rejected. Anyone can now release the payment.",
  ZeroAddress: "A required contract address cannot be the zero address.",
  GraceElapsed: "The grace period has already passed, so the worker can no longer unclaim this job.",
  AlreadySubmitted: "This job has already received a submission and can no longer be cancelled. Wait until the deadline to refund it if uncompleted.",
  ERC20InsufficientAllowance: "The USDC allowance is lower than the reward. Run `sqrjobs tx approve <reward>` first (exact amount).",
  ERC20InsufficientBalance: "The wallet does not hold enough USDC.",
  SafeERC20FailedOperation: "The token transfer failed.",
  ReentrancyGuardReentrantCall: "Reentrant call blocked.",
};

/** A pre-check failed: the transaction would revert or is not allowed. Exit code 1. */
export class CheckError extends Error {
  override name = "CheckError";
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Find the custom error name (or revert reason) in a viem error. */
export function revertName(err: unknown): string | undefined {
  if (!(err instanceof BaseError)) return undefined;
  const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError);
  if (!(reverted instanceof ContractFunctionRevertedError)) return undefined;
  const name = reverted.data?.errorName;
  if (name && name !== "Error" && name !== "Panic") return name;
  const reason = reverted.reason ?? "";
  // Binance-Peg USDC is a BEP20 token that reverts with strings, not custom errors.
  if (/allowance/i.test(reason)) return "ERC20InsufficientAllowance";
  if (/exceeds balance/i.test(reason)) return "ERC20InsufficientBalance";
  return reason || undefined;
}

/** Turn any simulation failure into a CheckError with a plain message. */
export function explainError(err: unknown): CheckError {
  if (err instanceof CheckError) return err;
  const name = revertName(err);
  if (name && ERROR_MESSAGES[name]) return new CheckError(ERROR_MESSAGES[name]!, name);
  if (name) return new CheckError(`The transaction would revert: ${name}`, name);
  if (err instanceof BaseError) return new CheckError(`The check failed: ${err.shortMessage}`);
  return new CheckError(`The check failed: ${err instanceof Error ? err.message : String(err)}`);
}
