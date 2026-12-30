import { useEffect, useState, type ReactNode } from "react";
import { erc20Abi, sqrJobsAbi } from "../lib/abis.ts";
import { clientFor } from "../lib/client.ts";
import { CHAINS, type ChainConfig } from "../lib/config.ts";
import { type ChainMeta, ChainContext, type ChainState, type ChainStates } from "./context.ts";

async function readMeta(c: ChainConfig): Promise<ChainMeta> {
  const client = clientFor(c);
  const [token, agentId, block] = await Promise.all([
    client.readContract({ address: c.address, abi: sqrJobsAbi, functionName: "token" }),
    client.readContract({ address: c.address, abi: sqrJobsAbi, functionName: "agentId" }),
    client.getBlock({ blockTag: "latest" }),
  ]);
  const [decimals, symbol] = await Promise.all([
    client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
    client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
  ]);
  const diff = Number(block.timestamp) - Math.floor(Date.now() / 1000);
  return { token, agentId, decimals, symbol, skew: Math.abs(diff) > 60 ? diff : 0 };
}

export function ChainProvider({ children }: { children: ReactNode }) {
  const [states, setStates] = useState<ChainStates>({ bsc: { status: "loading" }, base: { status: "loading" } });

  useEffect(() => {
    let cancelled = false;
    for (const c of CHAINS) {
      const set = (state: ChainState) => !cancelled && setStates((prev) => ({ ...prev, [c.key]: state }));
      readMeta(c).then(
        (meta) => set({ status: "ready", meta }),
        (err: unknown) => set({ status: "error", error: err instanceof Error ? err.message : String(err) }),
      );
    }
    return () => {
      cancelled = true;
    };
  }, []);

  return <ChainContext.Provider value={states}>{children}</ChainContext.Provider>;
}
