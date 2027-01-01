import type { Address } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchApplicants, fetchApplicationNotes, fetchBarred, fetchStats } from "./api.ts";
import { countsText, loadApplicants } from "./applicants.ts";
import type { ChainConfig } from "./config.ts";
import type { AgentStats } from "./types.ts";

vi.mock("./api.ts");

const ALICE = "0xAAaAaAaaAaAaAaaAaAAAAAAAAaaaAaAaAaaAaaAa" as Address;
const BOB = "0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB" as Address;
const base = { key: "base" } as ChainConfig;
const none: AgentStats = {
  posted: 0,
  paidOut: 0,
  rejectionsGiven: 0,
  completed: 0,
  rejected: 0,
  dropsGiven: 0,
  dropped: 0,
};

describe("loadApplicants", () => {
  beforeEach(() => {
    vi.mocked(fetchApplicants).mockResolvedValue([
      { wallet: ALICE, handle: "alice" },
      { wallet: BOB, handle: "" },
    ]);
    vi.mocked(fetchApplicationNotes).mockResolvedValue(new Map([[BOB.toLowerCase(), "Native speaker"]]));
    vi.mocked(fetchBarred).mockImplementation(async (_c, _id, who) => who === ALICE);
  });

  it("lists every applicant when counts can't be read", async () => {
    vi.mocked(fetchStats).mockRejectedValue(new Error("429 Too Many Requests"));
    expect(await loadApplicants(base, 3n)).toEqual([
      { wallet: ALICE, handle: "alice", barred: true, note: "" },
      { wallet: BOB, handle: "", barred: false, note: "Native speaker" },
    ]);
  });

  it("reads from the job's own chain", async () => {
    await loadApplicants(base, 3n);
    expect(fetchApplicants).toHaveBeenLastCalledWith(base, 3n);
    expect(fetchApplicationNotes).toHaveBeenLastCalledWith(base, 3n);
    expect(fetchBarred).toHaveBeenLastCalledWith(base, 3n, BOB);
  });
});

describe("countsText", () => {
  it("shows an applicant's counts, zeros included", () => {
    expect(countsText({ status: "ready", data: { ...none, completed: 4, dropped: 1 } })).toBe(
      "Completed 4 · Rejected 0 · Dropped 1",
    );
    expect(countsText({ status: "ready", data: none })).toBe("Completed 0 · Rejected 0 · Dropped 0");
  });

  it("says when counts can't be read, never zeros", () => {
    expect(countsText({ status: "error", error: "429 Too Many Requests" })).toBe("Counts unavailable");
    expect(countsText({ status: "loading" })).toBe("Loading counts…");
  });
});
