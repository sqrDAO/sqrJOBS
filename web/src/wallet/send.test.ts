import { describe, expect, it } from "vitest";
import { decodeFunctionData, erc20Abi, type Address, type EIP1193Provider, type WriteContractParameters } from "viem";
import { base, bsc } from "viem/chains";
import { friendlyError } from "../lib/errors.ts";
import { sendContractCall } from "./send.ts";

const ACCOUNT = "0x1111111111111111111111111111111111111111" as Address;
const ESCROW = "0x2222222222222222222222222222222222222222" as Address;
const TOKEN = "0x3333333333333333333333333333333333333333" as Address;
const HASH = `0x${"ab".repeat(32)}`;
const ON_BASE = { chain: base, network: "Base" };
const ON_BSC = { chain: bsc, network: "BNB Smart Chain" };

const approve = {
  address: TOKEN,
  abi: erc20Abi,
  functionName: "approve",
  args: [ESCROW, 5_000_000n],
} as unknown as WriteContractParameters;

type Tx = { from: string; to: string; data: `0x${string}`; chainId?: string };

/**
 * A wallet that starts on `start` and moves to `after` as soon as the site has checked its chain.
 * Like MetaMask, it refuses a transaction that names another chain, and sends one that names none.
 */
function fakeWallet(start: number, after = start, sendError?: { code: number; message: string }) {
  let current = start;
  const received: { method: string; tx: Tx }[] = [];
  const sentOn: number[] = [];
  const fail = (code: number, message: string) => Promise.reject(Object.assign(new Error(message), { code }));
  const provider = {
    async request({ method, params }: { method: string; params?: unknown[] }) {
      if (method === "eth_chainId") {
        const id = current;
        current = after;
        return `0x${id.toString(16)}`;
      }
      if (method !== "eth_sendTransaction" && method !== "wallet_sendTransaction") {
        throw new Error(`unexpected ${method}`);
      }
      const tx = params![0] as Tx;
      received.push({ method, tx });
      if (method === "wallet_sendTransaction") return fail(-32601, "The method does not exist");
      if (sendError) return fail(sendError.code, sendError.message);
      if (tx.chainId && Number(tx.chainId) !== current) return fail(-32602, "chainId must match the network client");
      sentOn.push(current);
      return HASH;
    },
  } as unknown as EIP1193Provider;
  return { provider, received, sentOn };
}

const failure = (p: Promise<unknown>) =>
  p.then(
    () => "sent",
    (err: unknown) => friendlyError(err),
  );

describe("sendContractCall", () => {
  it.each([
    [ON_BASE, "0x2105"],
    [ON_BSC, "0x38"],
  ])("names the job's chain in the request", async (target, chainId) => {
    const w = fakeWallet(target.chain.id);
    expect(await sendContractCall(w.provider, ACCOUNT, target, approve)).toBe(HASH);
    expect(w.received).toHaveLength(1);
    const { tx } = w.received[0]!;
    expect(tx).toMatchObject({ from: ACCOUNT, to: TOKEN, chainId });
    expect(decodeFunctionData({ abi: erc20Abi, data: tx.data }).args).toEqual([ESCROW, 5_000_000n]);
  });

  it.each([
    [ON_BASE, bsc.id, "0x2105"],
    [ON_BSC, base.id, "0x38"],
  ])("lets the wallet refuse after a network switch", async (target, after, chainId) => {
    const w = fakeWallet(target.chain.id, after);
    expect(await failure(sendContractCall(w.provider, ACCOUNT, target, approve))).toBe(
      `Your wallet is no longer on ${target.network}, so the transaction did not go through. Try again and stay on ${target.network}.`,
    );
    expect(w.sentOn).toEqual([]);
    // viem retries as wallet_sendTransaction; that request must name the chain too.
    expect(w.received.map((r) => [r.method, r.tx.chainId])).toEqual([
      ["eth_sendTransaction", chainId],
      ["wallet_sendTransaction", chainId],
    ]);
  });

  it("asks for nothing when the wallet is already on another chain", async () => {
    const w = fakeWallet(bsc.id);
    expect(await failure(sendContractCall(w.provider, ACCOUNT, ON_BASE, approve))).toContain("no longer on Base");
    expect(w.received).toEqual([]);
  });

  it("still reports the user's own rejection as one", async () => {
    const w = fakeWallet(base.id, bsc.id, { code: 4001, message: "User rejected the request." });
    expect(await failure(sendContractCall(w.provider, ACCOUNT, ON_BASE, approve))).toBe(
      "You rejected the request in your wallet.",
    );
  });

  it("does not blame the network for other failures", async () => {
    const w = fakeWallet(base.id, base.id, { code: -32000, message: "insufficient funds" });
    expect(await failure(sendContractCall(w.provider, ACCOUNT, ON_BASE, approve))).not.toContain("no longer on");
  });
});
