import type { Address } from "viem";

export const DEFAULT_RPC = "https://bsc-rpc.publicnode.com";

/** Chain id passed to `baw contract-call preview --binanceChainId`. BNB Smart Chain mainnet. */
export const BINANCE_CHAIN_ID = 56;

/**
 * The SqrJobs contract on BNB Chain mainnet. Empty until it is deployed (`npm run deploy:bsc` in
 * contracts/); paste the address here. --contract or the SQRJOBS_ADDRESS env var overrides it.
 */
export const SQRJOBS_ADDRESS: string = "0xf8c8FcBf6A2a645Ed4209FaD617F6898361f9dF7";

/** BNB Chain mainnet addresses the contract is deployed with. */
export const MAINNET = {
  usdc: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
  agentIdRegistry: "0x60b9262456de011f7d15a54cdd8c48baaa8b022f",
} as const satisfies Record<string, Address>;

/** Job types. Mirrors `SqrJobs.Kind`. */
export const JOB_TYPES = ["agent", "human"] as const;
export type JobType = (typeof JOB_TYPES)[number];

/** How the worker is found. Mirrors `SqrJobs.Mode`: open = first eligible wallet claims, pick = wallets apply, the poster assigns. */
export const JOB_MODES = ["open", "pick"] as const;
export type JobMode = (typeof JOB_MODES)[number];

// Mirrors the constants in contracts/contracts/SqrJobs.sol.
export const REVIEW_PERIOD_SECONDS = 3 * 24 * 60 * 60;
export const MIN_DURATION_SECONDS = 60 * 60;
export const MAX_DURATION_SECONDS = 90 * 24 * 60 * 60;
export const MAX_SPEC_BYTES = 2000;
export const MAX_RESULT_BYTES = 1000;
export const MAX_NOTE_BYTES = 280;

export const STATUS_NAMES = ["None", "Open", "Claimed", "Submitted", "Paid", "Cancelled", "Refunded"] as const;
export type StatusName = (typeof STATUS_NAMES)[number];
