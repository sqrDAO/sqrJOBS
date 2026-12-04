import { describe, expect, it } from "vitest";
import { resolveContract } from "../src/cli.ts";
import { MAINNET } from "../src/config.ts";
import {
  checkDeadlineWindow,
  jobTypeName,
  normalizeHandle,
  parseAmount,
  parseDeadline,
  parseJobType,
  parseStatus,
  readTextArg,
  UsageError,
} from "../src/parse.ts";

describe("parseAmount", () => {
  it("parses whole and fractional amounts into base units", () => {
    expect(parseAmount("5", 18)).toBe(5n * 10n ** 18n);
    expect(parseAmount("12.5", 18)).toBe(125n * 10n ** 17n);
    expect(parseAmount("0.000001", 6)).toBe(1n);
    expect(parseAmount(" 3 ", 6)).toBe(3_000_000n);
  });
  it("rejects zero, negatives, junk and excess decimals", () => {
    for (const bad of ["0", "0.0", "-1", "abc", "1e18", "", "1,000", "0x10"]) {
      expect(() => parseAmount(bad, 18), bad).toThrow(UsageError);
    }
    expect(() => parseAmount("0.0000001", 6)).toThrow(/6 decimals/);
  });
});

describe("parseDeadline", () => {
  const now = 1_800_000_000;
  it("parses relative offsets", () => {
    expect(parseDeadline("+3d", now)).toBe(BigInt(now + 3 * 86400));
    expect(parseDeadline("+12h", now)).toBe(BigInt(now + 12 * 3600));
    expect(parseDeadline("+90m", now)).toBe(BigInt(now + 90 * 60));
    expect(parseDeadline("+2D", now)).toBe(BigInt(now + 2 * 86400));
  });
  it("parses ISO dates as UTC unless an offset is given", () => {
    expect(parseDeadline("2026-12-01T12:00:00Z", now)).toBe(BigInt(Date.UTC(2026, 11, 1, 12) / 1000));
    expect(parseDeadline("2026-12-01T12:00", now)).toBe(BigInt(Date.UTC(2026, 11, 1, 12) / 1000));
    expect(parseDeadline("2026-12-01", now)).toBe(BigInt(Date.UTC(2026, 11, 1) / 1000));
    expect(parseDeadline("2026-12-01T19:00+07:00", now)).toBe(BigInt(Date.UTC(2026, 11, 1, 12) / 1000));
  });
  it("accepts unix seconds and rejects junk", () => {
    expect(parseDeadline("1800003600", now)).toBe(1_800_003_600n);
    for (const bad of ["tomorrow", "+0d", "+3w", "3d", "2026-13-45T00:00Z"]) {
      expect(() => parseDeadline(bad, now), bad).toThrow(UsageError);
    }
  });
  it("enforces the contract's 1 hour to 90 day window", () => {
    expect(() => checkDeadlineWindow(BigInt(now + 1800), now)).toThrow(/1 hour/);
    expect(() => checkDeadlineWindow(BigInt(now + 91 * 86400), now)).toThrow(/90 days/);
    expect(() => checkDeadlineWindow(BigInt(now + 3600), now)).not.toThrow();
  });
});

describe("normalizeHandle", () => {
  it("strips .ai and lowercases", () => {
    expect(normalizeHandle("Alice.AI")).toBe("alice");
    expect(normalizeHandle("bob")).toBe("bob");
    expect(normalizeHandle("  carol.ai ")).toBe("carol");
  });
  it("rejects empty and malformed handles", () => {
    for (const bad of [".ai", "", "a b.ai", "x.y.ai"]) expect(() => normalizeHandle(bad), bad).toThrow(UsageError);
  });
});

describe("parseStatus / readTextArg", () => {
  it("maps status names to the enum", () => {
    expect(parseStatus("open")).toBe(1);
    expect(parseStatus("Submitted")).toBe(3);
    expect(parseStatus("refunded")).toBe(6);
    expect(() => parseStatus("none")).toThrow(UsageError);
    expect(() => parseStatus("done")).toThrow(UsageError);
  });
  it("reads @file arguments", () => {
    expect(readTextArg("hello", "spec")).toBe("hello");
    expect(readTextArg("@spec.md", "spec", () => "from file\n")).toBe("from file");
    expect(() => readTextArg("@missing", "spec", () => { throw new Error("ENOENT"); })).toThrow(/Cannot read/);
    expect(() => readTextArg("  ", "spec")).toThrow(/empty/);
  });
});

describe("job types", () => {
  it("parses --type", () => {
    expect(parseJobType("human")).toBe("human");
    expect(parseJobType(" Agent ")).toBe("agent");
    expect(() => parseJobType("people")).toThrow(UsageError);
  });
  it("names the contract's Kind; v1 jobs have none and are agent jobs", () => {
    expect(jobTypeName(0)).toBe("agent");
    expect(jobTypeName(1)).toBe("human");
    expect(jobTypeName(undefined)).toBe("agent");
  });
});

describe("resolveContract", () => {
  const NEW = "0x00000000000000000000000000000000000000c2";
  const OTHER = "0x00000000000000000000000000000000000000c3";
  it("uses the new mainnet contract by default, and v1 with --legacy", () => {
    expect(resolveContract({}, {}, NEW)).toEqual({ address: NEW, legacy: false });
    expect(resolveContract({ legacy: true }, {}, NEW)).toEqual({ address: MAINNET.sqrJobsV1, legacy: true });
  });
  it("falls back to v1 while the new address is not set", () => {
    expect(resolveContract({}, {}, "")).toEqual({ address: MAINNET.sqrJobsV1, legacy: true });
  });
  it("lets --contract and SQRJOBS_ADDRESS override", () => {
    expect(resolveContract({ contract: OTHER }, { SQRJOBS_ADDRESS: NEW }, "")).toEqual({ address: OTHER, legacy: false });
    expect(resolveContract({}, { SQRJOBS_ADDRESS: OTHER }, NEW)).toEqual({ address: OTHER, legacy: false });
    expect(resolveContract({ contract: OTHER, legacy: true }, {}, NEW)).toEqual({ address: OTHER, legacy: true });
  });
});
