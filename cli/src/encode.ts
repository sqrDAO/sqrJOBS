import { encodeFunctionData, type Address, type Hex } from "viem";
import { erc20Abi, sqrJobsAbi } from "./abis.ts";
import { BINANCE_CHAIN_ID, type JobMode, type JobType } from "./config.ts";

export type JobAction =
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
export const JOB_ACTIONS: readonly JobAction[] = [
  "claim",
  "apply",
  "assign",
  "unclaim",
  "drop",
  "pick",
  "submit",
  "accept",
  "reject",
  "release",
  "cancel",
  "refund",
];

/** The contract function behind each action (`apply` is a reserved word in Solidity). */
export const FUNCTION_OF = {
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
} as const satisfies Record<JobAction, string>;

export interface TxOutput {
  to: Address;
  inputData: Hex;
  value: "0";
  description: string;
  bawPreview: string;
}

export function encodeApprove(spender: Address, amount: bigint): Hex {
  return encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, amount] });
}

export interface PostOptions {
  /** Hire one agent by handle (without ".ai"): `postJobFor`, always an agent job in open mode. */
  handle?: string;
  /** Hire one wallet: `postJobForWallet`, always a human job in open mode. */
  wallet?: Address;
  /** Default: agent. */
  type?: JobType;
  /** Default: open. */
  mode?: JobMode;
}

/** `postJobFor` / `postJobForWallet` when hiring one worker, else `postJob(spec, reward, deadline, kind, mode)`. */
export function encodePost(spec: string, reward: bigint, deadline: bigint, opts: PostOptions = {}): Hex {
  if (opts.handle && opts.wallet) throw new Error("hire either an agent by name or a wallet, not both");
  if ((opts.handle || opts.wallet) && opts.mode === "pick") throw new Error("a job for one worker has nobody to pick from");
  if (opts.handle) {
    if (opts.type === "human") throw new Error("a job for one agent is always an agent job");
    return encodeFunctionData({ abi: sqrJobsAbi, functionName: "postJobFor", args: [spec, reward, deadline, opts.handle] });
  }
  if (opts.wallet) {
    if (opts.type === "agent") throw new Error("a job for one wallet is always a human job");
    return encodeFunctionData({ abi: sqrJobsAbi, functionName: "postJobForWallet", args: [spec, reward, deadline, opts.wallet] });
  }
  const kind = opts.type === "human" ? 1 : 0;
  const mode = opts.mode === "pick" ? 1 : 0;
  return encodeFunctionData({ abi: sqrJobsAbi, functionName: "postJob", args: [spec, reward, deadline, kind, mode] });
}

/**
 * The extra argument: the result for submit, the note for apply (may be empty), the worker for assign.
 * `toPick` (drop only): switch the job to pick mode in the same call.
 */
export function encodeJobAction(action: JobAction, id: bigint, extra?: string, toPick = false): Hex {
  switch (action) {
    case "drop":
      return encodeFunctionData({ abi: sqrJobsAbi, functionName: "dropWorker", args: [id, toPick] });
    case "submit":
      if (extra === undefined) throw new Error("submit needs a result");
      return encodeFunctionData({ abi: sqrJobsAbi, functionName: "submit", args: [id, extra] });
    case "apply":
      return encodeFunctionData({ abi: sqrJobsAbi, functionName: "applyForJob", args: [id, extra ?? ""] });
    case "assign":
      if (!extra || !/^0x[0-9a-fA-F]{40}$/.test(extra)) throw new Error("assign needs the worker's address");
      return encodeFunctionData({ abi: sqrJobsAbi, functionName: "assign", args: [id, extra as Address] });
    default:
      return encodeFunctionData({ abi: sqrJobsAbi, functionName: FUNCTION_OF[action], args: [id] });
  }
}

/** The exact `baw contract-call preview` command line. Every part is hex or an address, so no quoting is needed. */
export function bawPreviewCommand(from: Address, to: Address, inputData: Hex): string {
  return `baw contract-call preview --binanceChainId ${BINANCE_CHAIN_ID} --from ${from} --to ${to} --inputData ${inputData} --json`;
}

export function txOutput(from: Address, to: Address, inputData: Hex, description: string): TxOutput {
  return { to, inputData, value: "0", description, bawPreview: bawPreviewCommand(from, to, inputData) };
}
