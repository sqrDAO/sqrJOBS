import { decodeFunctionData, erc20Abi, getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { sqrJobsAbi } from "../../abi/sqrJobsAbi.ts";
import { bawPreviewCommand, encodeApprove, encodeJobAction, encodePost, FUNCTION_OF, JOB_ACTIONS, txOutput } from "../src/encode.ts";

const contract = getAddress("0x00000000000000000000000000000000000000c0");
const from = getAddress("0x00000000000000000000000000000000000000f0");

describe("calldata encoding", () => {
  it("approve encodes the exact amount for the spender", () => {
    const d = decodeFunctionData({ abi: erc20Abi, data: encodeApprove(contract, 5n * 10n ** 18n) });
    expect(d.functionName).toBe("approve");
    expect(d.args).toEqual([contract, 5n * 10n ** 18n]);
  });
  it("postJob, postJobFor and postJobForWallet round-trip", () => {
    const open = decodeFunctionData({ abi: sqrJobsAbi, data: encodePost("Summarise this", 10n, 1_800_000_000n) });
    expect(open.functionName).toBe("postJob");
    expect(open.args).toEqual(["Summarise this", 10n, 1_800_000_000n, 0, 0]);
    const forAlice = decodeFunctionData({ abi: sqrJobsAbi, data: encodePost("Spec ✓", 10n, 1_800_000_000n, { handle: "alice" }) });
    expect(forAlice.functionName).toBe("postJobFor");
    expect(forAlice.args).toEqual(["Spec ✓", 10n, 1_800_000_000n, "alice"]);
    const human = decodeFunctionData({ abi: sqrJobsAbi, data: encodePost("Photograph the venue", 10n, 1_800_000_000n, { type: "human" }) });
    expect(human.args).toEqual(["Photograph the venue", 10n, 1_800_000_000n, 1, 0]);
    const pick = decodeFunctionData({ abi: sqrJobsAbi, data: encodePost("x", 1n, 2n, { type: "human", mode: "pick" }) });
    expect(pick.args).toEqual(["x", 1n, 2n, 1, 1]);
    const agentPick = decodeFunctionData({ abi: sqrJobsAbi, data: encodePost("x", 1n, 2n, { type: "agent", mode: "pick" }) });
    expect(agentPick.args).toEqual(["x", 1n, 2n, 0, 1]);
    const forWallet = decodeFunctionData({ abi: sqrJobsAbi, data: encodePost("x", 1n, 2n, { wallet: from }) });
    expect(forWallet.functionName).toBe("postJobForWallet");
    expect(forWallet.args).toEqual(["x", 1n, 2n, from]);
    expect(() => encodePost("x", 1n, 2n, { type: "human", handle: "alice" })).toThrow();
    expect(() => encodePost("x", 1n, 2n, { type: "agent", wallet: from })).toThrow();
    expect(() => encodePost("x", 1n, 2n, { handle: "alice", mode: "pick" })).toThrow();
  });
  it("every job action round-trips", () => {
    for (const action of JOB_ACTIONS) {
      const extra = action === "submit" ? "ipfs://result" : action === "apply" ? "hire me" : action === "assign" ? from : undefined;
      const d = decodeFunctionData({ abi: sqrJobsAbi, data: encodeJobAction(action, 7n, extra) });
      expect(d.functionName).toBe(FUNCTION_OF[action]);
      expect(d.args).toEqual(action === "drop" ? [7n, false] : extra === undefined ? [7n] : [7n, extra]);
    }
    expect(decodeFunctionData({ abi: sqrJobsAbi, data: encodeJobAction("apply", 1n) }).args).toEqual([1n, ""]);
    expect(decodeFunctionData({ abi: sqrJobsAbi, data: encodeJobAction("drop", 1n, undefined, true) }).args).toEqual([1n, true]);
    expect(() => encodeJobAction("submit", 1n)).toThrow();
    expect(() => encodeJobAction("assign", 1n, "alice.ai")).toThrow();
  });
  it("prints the exact baw preview command", () => {
    const data = encodeJobAction("claim", 1n);
    expect(bawPreviewCommand(from, contract, data)).toBe(
      `baw contract-call preview --binanceChainId 56 --from ${from} --to ${contract} --inputData ${data} --json`,
    );
    expect(txOutput(from, contract, data, "Claim")).toEqual({
      to: contract,
      inputData: data,
      value: "0",
      description: "Claim",
      bawPreview: bawPreviewCommand(from, contract, data),
    });
  });
});
