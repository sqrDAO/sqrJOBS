import { type Address, type Chain, isAddress } from "viem";
import { base, bsc, hardhat } from "viem/chains";

const env = import.meta.env;

/** Local development: Hardhat nodes stand in for the real chains. */
export const isLocal = env.VITE_CHAIN === "localhost";

export type ChainKey = "bsc" | "base";

export interface ChainConfig {
  key: ChainKey;
  /** Short name for badges and filters. */
  name: string;
  /** The network's name in wallets and exchanges. */
  network: string;
  /** The coin that pays network fees. */
  feeCoin: string;
  /** Which USDC the escrow holds, for the risk notes. */
  usdcName: string;
  /** Whether the Agent ID registry exists here. Without it the chain takes human jobs only. */
  hasAgentIds: boolean;
  explorer: { name: string; url: string } | null;
  rpc: string;
  /** The chain object handed to viem and to the wallet when adding or switching networks. */
  chain: Chain;
  /** The SqrJobs contract. */
  address: Address;
}

/** The SqrJobs contract on BNB Chain. VITE_SQRJOBS_ADDRESS overrides it. */
export const SQRJOBS_ADDRESS: string = "0xCA3395CAD26e40C31362B5A7047be9b603f79eb5";

/**
 * The SqrJobs contract on Base. Empty until it is deployed (`npm run deploy:base` in contracts/);
 * paste the address here and Base appears on the site. VITE_BASE_SQRJOBS_ADDRESS overrides it.
 */
export const BASE_SQRJOBS_ADDRESS: string = "";

function withRpc(chain: Chain, rpc: string): Chain {
  return { ...chain, rpcUrls: { default: { http: [rpc] } } };
}

const bscRpc = isLocal
  ? env.VITE_LOCAL_RPC_URL || "http://127.0.0.1:8545"
  : env.VITE_BSC_RPC_URL || "https://bsc-rpc.publicnode.com";
const baseRpc = env.VITE_BASE_RPC_URL || (isLocal ? "http://127.0.0.1:8546" : "https://base-rpc.publicnode.com");

const ALL: (Omit<ChainConfig, "address"> & { address: string })[] = [
  {
    key: "bsc",
    name: "BNB Chain",
    network: "BNB Smart Chain",
    feeCoin: "BNB",
    usdcName: "Binance-Peg USDC",
    hasAgentIds: true,
    explorer: isLocal ? null : { name: "BscScan", url: "https://bscscan.com" },
    rpc: bscRpc,
    chain: withRpc(isLocal ? hardhat : bsc, bscRpc),
    address: env.VITE_SQRJOBS_ADDRESS || (isLocal ? "" : SQRJOBS_ADDRESS),
  },
  {
    key: "base",
    name: "Base",
    network: "Base",
    feeCoin: "ETH",
    usdcName: "USDC issued by Circle",
    hasAgentIds: false,
    explorer: isLocal ? null : { name: "BaseScan", url: "https://basescan.org" },
    rpc: baseRpc,
    chain: withRpc(isLocal ? { ...hardhat, id: 31338, name: "Local Base" } : base, baseRpc),
    address: env.VITE_BASE_SQRJOBS_ADDRESS || (isLocal ? "" : BASE_SQRJOBS_ADDRESS),
  },
];

/** The chains the site uses: those with a valid contract address. Empty before the first deploy. */
export const CHAINS: ChainConfig[] = ALL.flatMap((c) => {
  const address = c.address.trim();
  return isAddress(address) ? [{ ...c, address }] : [];
});

/** With one chain, the site does not mention chains on jobs or offer a choice. */
export const multiChain = CHAINS.length > 1;

export function chainByKey(key: ChainKey): ChainConfig | undefined {
  return CHAINS.find((c) => c.key === key);
}

export function chainById(id: number | null): ChainConfig | undefined {
  return CHAINS.find((c) => c.chain.id === id);
}

export const repoUrl = (env.VITE_REPO_URL || "https://github.com/sqrDAO/sqrJOBS").replace(/\/$/, "");
