import {
  BaseError,
  createWalletClient,
  custom,
  numberToHex,
  UserRejectedRequestError,
  type Address,
  type EIP1193Provider,
  type Hash,
  type WriteContractParameters,
} from "viem";
import type { ChainConfig } from "../lib/config.ts";

type Target = Pick<ChainConfig, "chain" | "network">;
type Rpc = { method: string; params?: unknown };

// viem falls back to wallet_sendTransaction when a wallet answers eth_sendTransaction with "invalid parameters".
const SEND_METHODS = ["eth_sendTransaction", "wallet_sendTransaction"];

/**
 * The wallet, with `chainId` added to every transaction request. viem checks the wallet's chain before sending but
 * leaves it out of the request, so a wallet that changes network after that check could not tell.
 */
function withChainId(provider: EIP1193Provider, chainId: number) {
  const request = provider.request as (args: Rpc) => Promise<unknown>;
  return {
    request({ method, params }: Rpc) {
      if (!SEND_METHODS.includes(method)) return request.call(provider, { method, params });
      const [tx, ...rest] = params as [object, ...unknown[]];
      return request.call(provider, { method, params: [{ ...tx, chainId: numberToHex(chainId) }, ...rest] });
    },
  };
}

/**
 * Ask the wallet to send a contract call on the target chain. The user still confirms it in the wallet.
 * A wallet on another network can refuse because the request names the chain; one that ignores `chainId` will not.
 */
export async function sendContractCall(
  provider: EIP1193Provider,
  account: Address,
  target: Target,
  request: WriteContractParameters,
): Promise<Hash> {
  const { chain, network } = target;
  const wallet = createWalletClient({ account, chain, transport: custom(withChainId(provider, chain.id)) });
  try {
    return await wallet.writeContract(request);
  } catch (err) {
    if (err instanceof BaseError && err.walk((e) => e instanceof UserRejectedRequestError)) throw err;
    // Wallets word this refusal differently, so ask where the wallet is now instead of reading the message.
    const current = await wallet.getChainId().catch(() => chain.id);
    if (current === chain.id) throw err;
    const text = `Your wallet is no longer on ${network}, so the transaction did not go through. Try again and stay on ${network}.`;
    throw new Error(text, { cause: err });
  }
}
