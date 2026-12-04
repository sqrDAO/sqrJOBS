import { parseAbi } from "viem";

import { sqrJobsAbi } from "../../../abi/sqrJobsAbi.ts";
import { sqrJobsV1Abi } from "../../../abi/legacy/sqrJobsV1Abi.ts";
import type { SqrContract } from "./config.ts";

export { sqrJobsAbi, sqrJobsV1Abi };

/**
 * The ABI to talk to `c` with. The v1 ABI differs only in the job struct (no `kind`) and the
 * `JobPosted` event; every function the app calls has the same name and arguments in both. Typed as
 * the current ABI so call sites stay simple.
 */
export function abiFor(c: SqrContract): typeof sqrJobsAbi {
  return (c.legacy ? sqrJobsV1Abi : sqrJobsAbi) as unknown as typeof sqrJobsAbi;
}

export const erc20Abi = parseAbi([
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

export const agentIdAbi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function handleOf(address owner) view returns (string)",
  "function ownerOfHandle(string handle) view returns (address)",
]);
