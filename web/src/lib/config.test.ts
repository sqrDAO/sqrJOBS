import { expect, it } from "vitest";
import { BASE_SQRJOBS_ADDRESS, SQRJOBS_ADDRESS } from "./config.ts";

it("never uses one escrow address on both chains", () => {
  // Job numbers overlap between the chains, so a call sent on the wrong network must not find an escrow there.
  expect(BASE_SQRJOBS_ADDRESS.trim().toLowerCase()).not.toBe(SQRJOBS_ADDRESS.trim().toLowerCase());
});
