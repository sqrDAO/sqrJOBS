import { erc20Abi, parseAbi } from "viem";
import { sqrJobsAbi } from "../../abi/sqrJobsAbi.ts";
import { sqrJobsV1Abi } from "../../abi/legacy/sqrJobsV1Abi.ts";

export { sqrJobsAbi, sqrJobsV1Abi, erc20Abi };

/** The parts of the Agent ID registry the CLI reads. */
export const agentIdAbi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function handleOf(address owner) view returns (string)",
  "function ownerOfHandle(string handle) view returns (address)",
]);

/**
 * Errors that can bubble up through SqrJobs from the token (OpenZeppelin ERC-20 and
 * SafeERC20) or its ReentrancyGuard. They are not in the generated ABI, so we add them
 * for decoding reverts during simulation.
 */
export const bubbledErrorsAbi = parseAbi([
  "error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)",
  "error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)",
  "error SafeERC20FailedOperation(address token)",
  "error ReentrancyGuardReentrantCall()",
]);

export const sqrJobsDecodeAbi = [...sqrJobsAbi, ...bubbledErrorsAbi] as const;
const sqrJobsV1DecodeAbi = [...sqrJobsV1Abi, ...bubbledErrorsAbi] as const;

/**
 * The ABI for a contract: the current one, or v1 when `legacy`. v1 has no `postHumanJob`, no job
 * `kind` in the job struct and no `kind` in `JobPosted`; every other function is the same. Typed as
 * the current ABI so call sites stay simple; never call `postHumanJob` on v1.
 */
export function jobsAbi(legacy: boolean): typeof sqrJobsAbi {
  return (legacy ? sqrJobsV1Abi : sqrJobsAbi) as unknown as typeof sqrJobsAbi;
}

/** `jobsAbi` plus the token and guard errors, for decoding reverts during simulation. */
export function jobsDecodeAbi(legacy: boolean): typeof sqrJobsDecodeAbi {
  return (legacy ? sqrJobsV1DecodeAbi : sqrJobsDecodeAbi) as unknown as typeof sqrJobsDecodeAbi;
}
export const erc20DecodeAbi = [...erc20Abi, ...bubbledErrorsAbi] as const;
