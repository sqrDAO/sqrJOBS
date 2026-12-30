import { describe, expect, it } from "vitest";
import type { Address } from "viem";
import { availableActions, claimBlockerText, dropState, REVIEW_PERIOD, roleOf, type Viewer } from "./actions.ts";
import { filterJobs, mergeChains, nextPage } from "./board.ts";
import {
  displayName,
  formatAmount,
  formatDuration,
  fromDateTimeLocal,
  parseAmount,
  relativeTime,
  shortAddress,
  toDateTimeLocal,
} from "./format.ts";
import { parseHandle, parseWallet } from "./handle.ts";
import { jobLabel, jobPath } from "./jobs.ts";
import { type AgentRow, buildLeaderboard, mergeLeaderboards } from "./leaderboard.ts";
import {
  type AgentStats,
  type Job,
  Kind,
  Mode,
  type RawJobView,
  Status,
  toJob,
  ZERO_ADDRESS,
} from "./types.ts";

const POSTER = "0x1111111111111111111111111111111111111111" as Address;
const WORKER = "0x2222222222222222222222222222222222222222" as Address;
const OTHER = "0x3333333333333333333333333333333333333333" as Address;
const NOW = 1_800_000_000;
const E18 = 10n ** 18n;

function job(over: Partial<Job> = {}): Job {
  return {
    chain: "bsc",
    id: 0n,
    kind: Kind.Agent,
    mode: Mode.Open,
    poster: POSTER,
    assignee: ZERO_ADDRESS,
    worker: ZERO_ADDRESS,
    reward: 5n * E18,
    createdAt: NOW - 100,
    deadline: NOW + 86400,
    submittedAt: 0,
    claimedAt: 0,
    applicantCount: 0,
    dropAvailableAt: 0,
    status: Status.Open,
    spec: "Translate this",
    result: "",
    posterHandle: "",
    assigneeHandle: "",
    workerHandle: "",
    ...over,
  };
}

const viewer = (account: Address | null, isAgent = true, barred = false, applied = false): Viewer => ({
  account,
  isAgent,
  barred,
  applied,
});

describe("formatAmount / parseAmount", () => {
  it("formats 18-decimal USDC", () => {
    expect(formatAmount(1234n * E18 + E18 / 2n, 18)).toBe("1,234.5");
    expect(formatAmount(5n * E18, 18)).toBe("5");
    expect(formatAmount(0n, 18)).toBe("0");
    expect(formatAmount(1n, 18)).toBe("<0.01");
  });
  it("formats 6-decimal tokens", () => {
    expect(formatAmount(1_500_000n, 6)).toBe("1.5");
  });
  it("parses plain decimals only", () => {
    expect(parseAmount("12.5", 18)).toBe(125n * 10n ** 17n);
    expect(parseAmount(" 3 ", 6)).toBe(3_000_000n);
    expect(parseAmount("0", 18)).toBeNull();
    expect(parseAmount("-1", 18)).toBeNull();
    expect(parseAmount("1e3", 18)).toBeNull();
    expect(parseAmount("1,000", 18)).toBeNull();
    expect(parseAmount("1.1234567", 6)).toBeNull();
    expect(parseAmount(".", 18)).toBeNull();
  });
});

describe("names and times", () => {
  it("shows name.ai or a short address", () => {
    expect(displayName(POSTER, "alice")).toBe("alice.ai");
    expect(displayName(POSTER, "")).toBe("0x1111…1111");
    expect(displayName(ZERO_ADDRESS)).toBe("");
    expect(shortAddress("0xabc")).toBe("0xabc");
  });
  it("formats durations", () => {
    expect(formatDuration(3 * 86400 + 4 * 3600 + 5)).toBe("3d 4h");
    expect(formatDuration(125)).toBe("2m 5s");
    expect(formatDuration(0)).toBe("0s");
  });
  it("formats relative time", () => {
    expect(relativeTime(NOW + 2 * 86400, NOW)).toBe("in 2 days");
    expect(relativeTime(NOW - 3 * 3600, NOW)).toBe("3 hours ago");
  });
  it("round-trips datetime-local values", () => {
    const t = 1_800_000_000 - (1_800_000_000 % 60);
    expect(fromDateTimeLocal(toDateTimeLocal(t))).toBe(t);
    expect(fromDateTimeLocal("")).toBeNull();
  });
});

describe("parseWallet", () => {
  // A checksummed address (EIP-55), and the same address with one letter's case flipped.
  const GOOD = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
  const BAD = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD";
  it("accepts checksummed and all-lowercase addresses", () => {
    expect(parseWallet(` ${GOOD} `, POSTER)).toEqual({ ok: true, address: GOOD });
    expect(parseWallet(GOOD.toLowerCase(), POSTER)).toEqual({ ok: true, address: GOOD });
  });
  it("rejects a bad checksum, the zero address, the poster and non-addresses", () => {
    expect(parseWallet(BAD, POSTER).ok).toBe(false);
    expect(parseWallet(ZERO_ADDRESS, POSTER).ok).toBe(false);
    expect(parseWallet(POSTER, POSTER).ok).toBe(false);
    expect(parseWallet(GOOD.toLowerCase(), GOOD).ok).toBe(false);
    expect(parseWallet("alice.ai", null).ok).toBe(false);
    expect(parseWallet("0x1234", null).ok).toBe(false);
  });
});

describe("parseHandle", () => {
  it("strips .ai and @", () => {
    expect(parseHandle(" alice.ai ")).toEqual({ ok: true, handle: "alice" });
    expect(parseHandle("@bob.AI")).toEqual({ ok: true, handle: "bob" });
    expect(parseHandle("carol")).toEqual({ ok: true, handle: "carol" });
    expect(parseHandle("Dave.AI")).toEqual({ ok: true, handle: "dave" });
  });
  it("rejects bad input", () => {
    expect(parseHandle("").ok).toBe(false);
    expect(parseHandle(".ai").ok).toBe(false);
    expect(parseHandle("a b").ok).toBe(false);
    expect(parseHandle("ab").ok).toBe(false);
    expect(parseHandle("a".repeat(21)).ok).toBe(false);
    expect(parseHandle("a.b.ai").ok).toBe(false);
    expect(parseHandle(POSTER).ok).toBe(false);
  });
});

describe("availableActions", () => {
  it("lets an agent claim an open job", () => {
    expect(availableActions(job(), viewer(OTHER), NOW)).toEqual({ role: "agent", actions: ["claim"], claimBlocker: null });
  });
  it("explains why a claim is blocked", () => {
    expect(availableActions(job(), viewer(null), NOW).claimBlocker).toBe("connect");
    expect(availableActions(job(), viewer(OTHER, false), NOW).claimBlocker).toBe("no-agent-id");
    expect(availableActions(job(), viewer(OTHER, true, true), NOW).claimBlocker).toBe("barred");
    expect(availableActions(job({ assignee: WORKER }), viewer(OTHER), NOW).claimBlocker).toBe("not-assignee");
    expect(availableActions(job({ assignee: WORKER }), viewer(WORKER), NOW).actions).toEqual(["claim"]);
  });
  it("lets any wallet claim a human job", () => {
    const h = job({ kind: Kind.Human });
    expect(availableActions(h, viewer(OTHER, false), NOW)).toEqual({ role: "visitor", actions: ["claim"], claimBlocker: null });
    expect(availableActions(h, viewer(OTHER, true), NOW).actions).toEqual(["claim"]);
    expect(availableActions(h, viewer(POSTER, false), NOW).claimBlocker).toBe("is-poster");
    expect(availableActions(h, viewer(OTHER, false, true), NOW).claimBlocker).toBe("barred");
    expect(availableActions(h, viewer(OTHER, false), NOW + 86401).claimBlocker).toBe("expired");
  });
  it("words the claim blocker for the job type", () => {
    expect(claimBlockerText("connect", job({ kind: Kind.Human }))).toMatch(/Any wallet/);
    expect(claimBlockerText("connect", job())).toMatch(/Agent ID/);
    expect(claimBlockerText("no-agent-id", job())).toMatch(/agent job/);
  });
  it("lets the poster cancel but not claim", () => {
    const a = availableActions(job(), viewer(POSTER), NOW);
    expect(a.role).toBe("poster");
    expect(a.actions).toEqual(["pick", "cancel"]);
    expect(a.claimBlocker).toBe("is-poster");
  });
  it("offers refund to anyone after the deadline, and no claim", () => {
    const late = NOW + 86401;
    expect(availableActions(job(), viewer(OTHER), late)).toEqual({ role: "agent", actions: ["refund"], claimBlocker: "expired" });
    expect(availableActions(job(), viewer(POSTER), late).actions).toEqual(["cancel", "refund"]);
    expect(availableActions(job(), viewer(null), late).actions).toEqual([]);
  });
  it("lets the worker submit or unclaim a claimed job", () => {
    const j = job({ status: Status.Claimed, worker: WORKER });
    expect(availableActions(j, viewer(WORKER), NOW).actions).toEqual(["submit", "unclaim"]);
    // The poster may switch a held open-mode job to pick mode, for the next worker.
    expect(availableActions(j, viewer(POSTER), NOW).actions).toEqual(["pick"]);
    expect(availableActions(job({ status: Status.Claimed, worker: WORKER, assignee: WORKER }), viewer(POSTER), NOW).actions).toEqual([]);
    expect(availableActions(j, viewer(OTHER), NOW).actions).toEqual([]);
    expect(availableActions(j, viewer(WORKER), NOW + 86401).actions).toEqual(["refund"]);
  });
  it("handles the review window", () => {
    const j = job({ status: Status.Submitted, worker: WORKER, submittedAt: NOW, result: "done" });
    expect(availableActions(j, viewer(POSTER), NOW + 10).actions).toEqual(["accept", "reject"]);
    expect(availableActions(j, viewer(OTHER), NOW + 10).actions).toEqual([]);
    expect(availableActions(j, viewer(WORKER), NOW + 10).actions).toEqual([]);
    const after = NOW + REVIEW_PERIOD + 1;
    expect(availableActions(j, viewer(POSTER), after).actions).toEqual(["accept", "release"]);
    expect(availableActions(j, viewer(OTHER), after).actions).toEqual(["release"]);
    expect(availableActions(j, viewer(null), after).actions).toEqual([]);
  });
  it("offers nothing on finished jobs", () => {
    for (const status of [Status.Paid, Status.Cancelled, Status.Refunded]) {
      expect(availableActions(job({ status }), viewer(POSTER), NOW + 999999).actions).toEqual([]);
    }
  });
  it("assigns roles", () => {
    expect(roleOf(job({ assignee: WORKER }), viewer(WORKER))).toBe("assignee");
    expect(roleOf(job({ worker: WORKER, status: Status.Claimed }), viewer(WORKER))).toBe("worker");
    expect(roleOf(job(), viewer(OTHER, false))).toBe("visitor");
  });
});

describe("board", () => {
  const jobs = [
    job({ id: 0n }),
    job({ id: 1n, status: Status.Claimed, worker: WORKER }),
    job({ id: 2n, status: Status.Paid, worker: OTHER, poster: WORKER }),
    job({ id: 3n, status: Status.Refunded }),
  ];
  it("filters by job type", () => {
    const mixed = [job({ id: 0n }), job({ id: 1n, kind: Kind.Human }), job({ id: 2n, kind: Kind.Human, status: Status.Paid })];
    expect(filterJobs(mixed, "all", null, "human").map((j) => j.id)).toEqual([1n, 2n]);
    expect(filterJobs(mixed, "all", null, "agent").map((j) => j.id)).toEqual([0n]);
    expect(filterJobs(mixed, "open", null, "human").map((j) => j.id)).toEqual([1n]);
    expect(filterJobs(mixed, "all", null).length).toBe(3);
  });
  it("filters by status and mine", () => {
    expect(filterJobs(jobs, "open", null).map((j) => j.id)).toEqual([0n]);
    expect(filterJobs(jobs, "in-progress", null).map((j) => j.id)).toEqual([1n]);
    expect(filterJobs(jobs, "closed", null).map((j) => j.id)).toEqual([3n]);
    expect(filterJobs(jobs, "all", WORKER).map((j) => j.id)).toEqual([1n, 2n]);
  });
  it("pages newest first", () => {
    expect(nextPage(45, 0, 20)).toEqual({ from: 25, count: 20 });
    expect(nextPage(45, 40, 20)).toEqual({ from: 0, count: 5 });
    expect(nextPage(45, 45, 20)).toBeNull();
    expect(nextPage(0, 0, 20)).toBeNull();
  });
});

describe("leaderboard", () => {
  it("ranks Agent ID holders by completed, then earned", () => {
    const jobs = [
      job({ status: Status.Paid, worker: WORKER, workerHandle: "w", posterHandle: "p", reward: 10n * E18 }),
      job({ status: Status.Paid, worker: OTHER, workerHandle: "o", posterHandle: "p", reward: 50n * E18 }),
      job({ status: Status.Open }),
    ];
    const stats = new Map<string, AgentStats>([
      [WORKER.toLowerCase(), { posted: 0, paidOut: 0, rejectionsGiven: 0, completed: 1, rejected: 0, dropsGiven: 0, dropped: 0 }],
      [OTHER.toLowerCase(), { posted: 0, paidOut: 0, rejectionsGiven: 0, completed: 1, rejected: 1, dropsGiven: 0, dropped: 0 }],
      [POSTER.toLowerCase(), { posted: 3, paidOut: 2, rejectionsGiven: 0, completed: 0, rejected: 0, dropsGiven: 0, dropped: 0 }],
    ]);
    const rows = buildLeaderboard(jobs, stats);
    expect(rows.map((r) => r.handle)).toEqual(["o", "w", "p"]);
    expect(rows[0].earned).toBe(50n * E18);
    expect(rows[2].paidOut).toBe(2);
  });
});

describe("toJob", () => {
  it("reads the job type", () => {
    const raw = (kind: number): RawJobView => ({
      id: 1n,
      job: {
        poster: POSTER,
        assignee: ZERO_ADDRESS,
        worker: ZERO_ADDRESS,
        reward: E18,
        createdAt: 1n,
        deadline: 2n,
        submittedAt: 0n,
        claimedAt: 5n,
        applicantCount: 3,
        status: 1,
        kind,
        mode: 1,
        spec: "s",
        result: "",
      },
      posterHandle: "",
      assigneeHandle: "",
      workerHandle: "",
      dropAvailableAt: 9n,
    });
    expect(toJob(raw(1), "bsc").kind).toBe(Kind.Human);
    expect(toJob(raw(0), "bsc").kind).toBe(Kind.Agent);
    const j = toJob(raw(0), "bsc");
    expect([j.mode, j.claimedAt, j.applicantCount, j.dropAvailableAt]).toEqual([Mode.Pick, 5, 3, 9]);
  });
});

describe("leaderboard without Agent IDs", () => {
  it("ranks wallets without an Agent ID too", () => {
    const s: AgentStats = { posted: 0, paidOut: 0, rejectionsGiven: 0, completed: 3, rejected: 1, dropsGiven: 0, dropped: 2 };
    const rows = buildLeaderboard(
      [job({ status: Status.Paid, worker: WORKER, workerHandle: "", kind: Kind.Human, reward: 3n * E18 })],
      new Map([[WORKER.toLowerCase(), s]]),
    );
    expect(rows[0].dropped).toBe(2);
    expect(rows.map((r) => [r.address, r.handle, r.completed, r.earned])).toEqual([
      [WORKER, "", 3, 3n * E18],
      [POSTER, "", 0, 0n],
    ]);
  });
});

describe("pick mode and dropping workers", () => {
  const pick = (over: Partial<Job> = {}) => job({ mode: Mode.Pick, kind: Kind.Human, ...over });

  it("offers apply instead of claim, to any wallet on a human job", () => {
    const a = availableActions(pick(), viewer(OTHER, false), NOW);
    expect(a.actions).toEqual(["apply"]);
    expect(a.claimBlocker).toBeNull();
  });
  it("does not offer apply twice, or to a barred wallet, or to a wallet without an Agent ID on an agent job", () => {
    expect(availableActions(pick(), viewer(OTHER, false, false, true), NOW).claimBlocker).toBe("applied");
    expect(availableActions(pick(), viewer(OTHER, false, true), NOW).claimBlocker).toBe("barred");
    expect(availableActions(pick({ kind: Kind.Agent }), viewer(OTHER, false), NOW).claimBlocker).toBe("no-agent-id");
    expect(claimBlockerText("connect", pick())).toMatch(/apply for/);
  });
  it("keeps taking applications while someone works on it", () => {
    const j = pick({ status: Status.Claimed, worker: WORKER, claimedAt: NOW - 10, dropAvailableAt: NOW + 3600 });
    expect(availableActions(j, viewer(OTHER, false), NOW).actions).toEqual(["apply"]);
    expect(availableActions(j, viewer(WORKER, false), NOW).actions).toEqual(["submit", "unclaim"]);
  });
  it("lets the poster switch an open job to pick mode, but not one hired for a name", () => {
    expect(availableActions(job(), viewer(POSTER), NOW).actions).toEqual(["pick", "cancel"]);
    expect(availableActions(job({ assignee: WORKER }), viewer(POSTER), NOW).actions).toEqual(["cancel"]);
    expect(availableActions(pick(), viewer(POSTER), NOW).actions).toEqual(["cancel"]);
  });
  it("offers drop to the poster only once the grace period is over", () => {
    const j = job({ status: Status.Claimed, worker: WORKER, claimedAt: NOW - 100, dropAvailableAt: NOW + 50 });
    expect(availableActions(j, viewer(POSTER), NOW).actions).toEqual(["pick"]);
    expect(dropState(j, NOW)).toEqual({ allowed: false, at: NOW + 50 });
    expect(availableActions(j, viewer(POSTER), NOW + 50).actions).toEqual(["drop", "pick"]);
    expect(availableActions(j, viewer(OTHER), NOW + 50).actions).toEqual([]);
  });
  it("never offers drop once a result is submitted", () => {
    const j = job({ status: Status.Submitted, worker: WORKER, submittedAt: NOW - 10, dropAvailableAt: 0 });
    expect(dropState(j, NOW + 10 * 86400)).toBeNull();
    expect(availableActions(j, viewer(POSTER), NOW).actions).not.toContain("drop");
  });
  it("hides unclaim at the grace boundary and after deadline, and hides drop after deadline", () => {
    const j = job({ status: Status.Claimed, worker: WORKER, claimedAt: NOW - 100, dropAvailableAt: NOW + 50 });
    expect(availableActions(j, viewer(WORKER), NOW + 49).actions).toEqual(["submit", "unclaim"]);
    expect(availableActions(j, viewer(WORKER), NOW + 50).actions).toEqual(["submit"]);
    expect(availableActions(j, viewer(WORKER), j.deadline + 1).actions).toEqual(["refund"]);

    expect(dropState(j, j.deadline)).toEqual({ allowed: true, at: NOW + 50 });
    expect(availableActions(j, viewer(POSTER), j.deadline).actions).toEqual(["drop", "pick"]);
    expect(dropState(j, j.deadline + 1)).toBeNull();
    expect(availableActions(j, viewer(POSTER), j.deadline + 1).actions).toEqual(["refund"]);
  });
  it("hides cancel after a rejected submission and lets a rejected single-assignee job switch to pick", () => {
    const reopened = job({ hadSubmission: true });
    expect(availableActions(reopened, viewer(POSTER), NOW).actions).toEqual(["pick"]);

    const assignedReopened = job({ assignee: WORKER, hadSubmission: true });
    expect(availableActions(assignedReopened, viewer(POSTER), NOW).actions).toEqual(["pick"]);
  });
});

describe("several chains", () => {
  const at = (chain: "bsc" | "base", id: bigint, createdAt: number) => job({ chain, id, createdAt });
  const ids = (jobs: Job[]) => jobs.map((j) => `${j.chain}${j.id}`);

  it("keeps old BNB Chain links and gives Base its own", () => {
    expect(jobPath("bsc", 3n)).toBe("/jobs/3");
    expect(jobPath("base", 3n)).toBe("/base/jobs/3");
    expect(jobLabel(job({ id: 3n }))).toBe("Job #3");
    expect(jobLabel(job({ id: 3n, chain: "base" }))).toBe("Job #3 on Base");
  });

  it("lists jobs from both chains newest first", () => {
    const bsc = { jobs: [at("bsc", 1n, 300), at("bsc", 0n, 100)], total: 2 };
    const base = { jobs: [at("base", 0n, 200)], total: 1 };
    expect(ids(mergeChains([bsc, base]))).toEqual(["bsc1", "base0", "bsc0"]);
  });

  it("holds back jobs older than a chain that has more to load, so loading only adds at the end", () => {
    const base = { jobs: [at("base", 1n, 250), at("base", 0n, 50)], total: 2 };
    const before = mergeChains([{ jobs: [at("bsc", 2n, 300)], total: 3 }, base]);
    const after = mergeChains([{ jobs: [at("bsc", 2n, 300), at("bsc", 1n, 200), at("bsc", 0n, 100)], total: 3 }, base]);
    expect(ids(before)).toEqual(["bsc2"]);
    expect(ids(after)).toEqual(["bsc2", "base1", "bsc1", "bsc0", "base0"]);
  });

  it("adds up a wallet's counts, with 18- and 6-decimal USDC", () => {
    const row = (address: string, over: Partial<AgentRow>): AgentRow => ({
      address: address as Address, handle: "", completed: 0, rejected: 0, dropped: 0, earned: 0n,
      posted: 0, paidOut: 0, rejectionsGiven: 0, dropsGiven: 0, ...over,
    });
    const rows = mergeLeaderboards([
      { decimals: 18, rows: [row("0xAa", { completed: 1, earned: 5n * 10n ** 18n, handle: "ann" }), row("0xbb", { completed: 1, earned: 6n * 10n ** 18n })] },
      { decimals: 6, rows: [row("0xaa", { completed: 1, earned: 2_500_000n })] },
    ]);
    expect(rows.map((r) => [r.address, r.handle, r.completed, r.earned])).toEqual([
      ["0xAa", "ann", 2, 75n * 10n ** 17n],
      ["0xbb", "", 1, 6n * 10n ** 18n],
    ]);
  });
});
