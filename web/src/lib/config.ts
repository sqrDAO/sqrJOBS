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
 * The SqrJobs contract on BNB Chain. Empty until it is deployed (`npm run deploy:bsc` in contracts/);
 * paste the address here. VITE_SQRJOBS_ADDRESS overrides it.
 */
export const SQRJOBS_ADDRESS: string = "0xf8c8FcBf6A2a645Ed4209FaD617F6898361f9dF7";

const rawAddress = (env.VITE_SQRJOBS_ADDRESS || (chainKey === "bsc" ? SQRJOBS_ADDRESS : "")).trim();

/** Null when no valid address is configured: the site then shows a "launching soon" page. */
export const sqrJobsAddress: Address | null = isAddress(rawAddress) ? rawAddress : null;

export const repoUrl = (env.VITE_REPO_URL || "https://github.com/sqrDAO/sqrJOBS").replace(/\/$/, "");

export const explorerUrl = chainKey === "bsc" ? "https://bscscan.com" : null;
