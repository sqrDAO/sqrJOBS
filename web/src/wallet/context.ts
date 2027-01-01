import { createContext, useContext, useEffect, useState } from "react";
import type { Abi, Address, Hash } from "viem";
import type { ChainConfig, ChainKey } from "../lib/config.ts";

export interface ChainMeta {
  token: Address;
  agentId: Address;
  decimals: number;
  symbol: string;
  /** chain time minus local time, in seconds. Near zero on real chains; days on a local node after time travel. */
  skew: number;
}

export type ChainState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; meta: ChainMeta };

/** Each configured chain's state. One chain failing does not affect the others. */
export type ChainStates = Record<ChainKey, ChainState>;

export const ChainContext = createContext<ChainStates>({ bsc: { status: "loading" }, base: { status: "loading" } });

export function useChains(): ChainStates {
  return useContext(ChainContext);
}

/** Reads a chain's adjusted unix time in seconds. Re-renders every `intervalMs`. */
export function useClock(intervalMs = 1000): (key: ChainKey) => number {
  const states = useChains();
  const [local, setLocal] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setLocal(Math.floor(Date.now() / 1000)), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return (key) => {
    const state = states[key];
    return local + (state.status === "ready" ? state.meta.skew : 0);
  };
}

export interface WriteRequest {
  chain: ChainConfig;
  address: Address;
  abi: Abi;
  functionName: string;
  args: readonly unknown[];
}

export interface WalletState {
  /** False when the browser has no injected EIP-1193 wallet. */
  hasProvider: boolean;
  account: Address | null;
  chainId: number | null;
  /** Connected, but to a network sqrJOBS does not run on. */
  wrongChain: boolean;
  connecting: boolean;
  error: string | null;
  /** Agent ID of the connected account, read from the chain that has the registry: null while unknown. */
  agent: { isAgent: boolean; handle: string } | null;
  /** Ask for an account, and for `chain` (or any chain sqrJOBS runs on) if the wallet is elsewhere. */
  connect: (chain?: ChainConfig) => Promise<void>;
  disconnect: () => void;
  switchChain: (chain: ChainConfig) => Promise<void>;
  /** Switch to the request's chain if needed, simulate, send through the wallet and wait for the receipt. Throws on failure or revert. */
  write: (req: WriteRequest) => Promise<Hash>;
  /** Re-read the connected account's Agent ID. */
  refreshAgent: () => void;
}

export const WalletContext = createContext<WalletState | null>(null);

export function useWallet(): WalletState {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}
