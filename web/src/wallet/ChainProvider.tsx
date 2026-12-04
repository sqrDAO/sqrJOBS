import { useEffect, useState, type ReactNode } from "react";
import { abiFor, erc20Abi } from "../lib/abis.ts";
import { publicClient } from "../lib/client.ts";
import { postContract } from "../lib/config.ts";
import { ChainContext, type ChainState } from "./context.ts";

export function ChainProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ChainState>(() =>
    postContract ? { status: "loading" } : { status: "missing-address" },
  );

  useEffect(() => {
    // The token and the Agent ID registry are read from the contract new jobs go to. Every configured
    // contract was deployed with the same two.
    if (!postContract) return;
    const { address } = postContract;
    const abi = abiFor(postContract);
    let cancelled = false;
    (async () => {
      try {
        const [token, agentId, block] = await Promise.all([
          publicClient.readContract({ address, abi, functionName: "token" }),
          publicClient.readContract({ address, abi, functionName: "agentId" }),
          publicClient.getBlock({ blockTag: "latest" }),
        ]);
        const [decimals, symbol] = await Promise.all([
          publicClient.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
          publicClient.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }),
        ]);
        const diff = Number(block.timestamp) - Math.floor(Date.now() / 1000);
        const skew = Math.abs(diff) > 60 ? diff : 0;
        if (!cancelled) setState({ status: "ready", meta: { token, agentId, decimals, symbol, skew } });
      } catch (err) {
        if (!cancelled) setState({ status: "error", error: err instanceof Error ? err.message : String(err) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return <ChainContext.Provider value={state}>{children}</ChainContext.Provider>;
}
