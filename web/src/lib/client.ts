import { createPublicClient, http, type PublicClient } from "viem";
import { CHAINS, type ChainConfig, type ChainKey } from "./config.ts";

const clients = new Map<ChainKey, PublicClient>(
  CHAINS.map((c) => [
    c.key,
    createPublicClient({ chain: c.chain, transport: http(c.rpc, { batch: { batchSize: 50, wait: 16 } }) }),
  ]),
);

/** Reads go through each chain's public RPC so the board works without a wallet. */
export function clientFor(c: ChainConfig): PublicClient {
  return clients.get(c.key)!;
}
