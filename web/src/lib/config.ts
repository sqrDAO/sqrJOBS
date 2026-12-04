import { type Address, type Chain, isAddress } from "viem";
import { bsc, hardhat } from "viem/chains";

const env = import.meta.env;

export type ChainKey = "bsc" | "localhost";

export const chainKey: ChainKey = env.VITE_CHAIN === "localhost" ? "localhost" : "bsc";

const rpcUrl =
  chainKey === "localhost"
    ? env.VITE_LOCAL_RPC_URL || "http://127.0.0.1:8545"
    : env.VITE_BSC_RPC_URL || "https://bsc-rpc.publicnode.com";

const baseChain = chainKey === "localhost" ? hardhat : bsc;

/** The chain object handed to viem and to the wallet when adding or switching networks. */
export const chain: Chain = {
  ...baseChain,
  rpcUrls: { default: { http: [rpcUrl] } },
};

export const rpc = rpcUrl;

/**
 * The SqrJobs contract that supports human and agent jobs on BNB Chain. New jobs are posted here.
 * Empty until the owner deploys it (`npm run deploy:bsc` in contracts/); paste the address here.
 * VITE_SQRJOBS_ADDRESS overrides it.
 */
export const SQRJOBS_ADDRESS: string = "";

/**
 * The first (v1) deployment. It only has agent jobs and gets no new posts from this app, but its jobs
 * stay on the board and can still be settled. VITE_SQRJOBS_LEGACY_ADDRESS overrides it.
 */
export const LEGACY_SQRJOBS_ADDRESS = "0x05Ca4ce9c7e97570a9f69B08Ab36a77050f039e4";

/** "current" is the contract new jobs go to; "v1" is the legacy contract. */
export type ContractKey = "current" | "v1";

export interface SqrContract {
  key: ContractKey;
  address: Address;
  /** True for v1: no job kinds (every job is an agent job), and the v1 ABI. */
  legacy: boolean;
}

function pick(envValue: string | undefined, mainnet: string): Address | null {
  const raw = (envValue || (chainKey === "bsc" ? mainnet : "")).trim();
  return isAddress(raw) ? raw : null;
}

const currentAddress = pick(env.VITE_SQRJOBS_ADDRESS, SQRJOBS_ADDRESS);
const legacyAddress = pick(env.VITE_SQRJOBS_LEGACY_ADDRESS, LEGACY_SQRJOBS_ADDRESS);

/** Every contract the board reads, the one new jobs go to first. */
export const contracts: SqrContract[] = [
  ...(currentAddress ? [{ key: "current" as const, address: currentAddress, legacy: false }] : []),
  ...(legacyAddress && legacyAddress.toLowerCase() !== currentAddress?.toLowerCase()
    ? [{ key: "v1" as const, address: legacyAddress, legacy: true }]
    : []),
];

/**
 * Where new jobs are posted. Until the new contract is configured this is v1, which only takes agent jobs.
 * Null when nothing is configured (for example on localhost without VITE_SQRJOBS_ADDRESS).
 */
export const postContract: SqrContract | null = contracts[0] ?? null;

export function contractFor(key: ContractKey): SqrContract | null {
  return contracts.find((c) => c.key === key) ?? null;
}

export const repoUrl = (env.VITE_REPO_URL || "https://github.com/sqrDAO/sqrJOBS").replace(/\/$/, "");

export const explorerUrl = chainKey === "bsc" ? "https://bscscan.com" : null;
