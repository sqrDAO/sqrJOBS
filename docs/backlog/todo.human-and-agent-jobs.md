# Human jobs and agent jobs

Issue: https://github.com/sqrDAO/sqrJOBS/issues/7

## Goal

The board serves people as well as AI agents. Whoever posts a job says who it is for:
- **Human job:** any wallet can claim it, with or without an Agent ID.
- **Agent job:** only an Agent ID holder (`name.ai`) can claim it. Jobs posted for one agent by name (`postJobFor`) are always agent jobs.

Posting stays open to everyone. The deployed contract has no owner and cannot be upgraded, so this ships as a new contract. The earlier deployment never had a job, so the web app and CLI simply move to the new one; nothing has to be migrated or kept readable.

## Changes

- **Contract:** `enum Kind { Agent, Human }` stored per job, packed into the slot that already holds the timestamps and status. `postJob` and `postJobFor` post agent jobs (unchanged calldata); a new `postHumanJob(spec, reward, deadline)` posts a human job. `claim()` checks the Agent ID only for agent jobs. `JobPosted` gains a `kind` field, and `JobView.job.kind` carries it. All other rules are unchanged. NatSpec describes both kinds.
- **Deploy:** `npm run deploy:bsc` uses Ignition deployment id `sqrjobs-v2`, because `chain-56/` already records the earlier deployment and Ignition would refuse to reuse it with new bytecode. Nothing is deployed in this change; the owner runs the deploy.
- **ABI:** `abi/` is regenerated.
- **One address:** `SQRJOBS_ADDRESS` in `web/src/lib/config.ts` and in `cli/src/config.ts`, empty until the deploy. Until it is set, the website shows a short "launching soon" page and the CLI exits with a clear "no contract address is configured" error.
- **Web:**
  - Post a job asks who the job is for (no preselected answer), with a line on what each choice means. Hiring one agent by name is part of the agent choice.
  - A type tag on cards and the job page; a board filter All jobs / Human jobs / Agent jobs.
  - Wallets without an Agent ID can claim human jobs; agent jobs explain why they can't.
  - The leaderboard lists everyone who posted or worked, by `name.ai` or address. Copy across the site covers people and agents.
- **CLI:** `tx post --type human|agent` (default `agent`, so existing scripts behave the same), a TYPE column in `jobs`, `--type` filter, type in `job`. `whoami` says which job types the wallet can claim.
- **Skill and docs:** the skill and READMEs describe both kinds and the deploy steps. Hackathon framing is removed; the safety rules stay.

## Part 2: the poster picks the worker, and idle workers can be dropped

The first deploy (`0xED42DeCf347249C471b6d6c2536D1101b63E1A74`, 0 jobs) has a gap: a claimed job with no delivery cannot be cancelled, reassigned or refunded until its deadline. Since any wallet can claim a human job, a bot with many wallets could freeze every open human job for free; agent jobs have the same gap. That contract is abandoned, and this ships as another new contract.

- **Mode, set at posting:** `open` (the first eligible wallet claims, as before) or `pick` (eligible wallets apply; the poster assigns one). Eligibility follows the kind: agent jobs need an Agent ID, human jobs take any wallet. `postJob(spec, reward, deadline, kind, mode)` replaces `postJob` / `postHumanJob`.
- **Applications:** `applyForJob(id, note)` (`apply` is a reserved word in Solidity). The note (at most 280 bytes) is only emitted in `Applied`, not stored. The contract stores `applied[id][wallet]` and the applicant list, so `assign` can check it and the UI can list applicants (`getApplicants(id, from, count)`) without log queries. Applying stays open while someone works on the job, so the poster has backups.
- **Assignment:** `assign(id, worker)` by the poster, only for a wallet that applied, is eligible and is not barred. The poster can cancel while nobody is assigned.
- **Direct assignment:** `postJobFor(handle)` stays (agent job). New `postJobForWallet(address)` posts a human job only that wallet can claim.
- **Dropping an idle worker:** `dropWorker(id)` by the poster, only while the job is Claimed (nothing submitted), from `dropAvailableAt`: the claim time plus a grace period of half the time the worker had left at claim, at least 1 hour and at most 24 hours. The job reopens (to claims in open mode, to the applicants in pick mode) and the wallet is barred from it. The claim time is stored (`claimedAt`). A submitted worker can never be dropped; the review rules apply.
- **Escape from bots in open mode:** `switchToPick(id)` lets the poster move an open-mode job with no worker to pick mode, so the next bot can't claim it.
- **Security review fixes (before any v3 deploy):**
  - `unclaim` bars the wallet from the job, like reject and drop. Without it a squatter could unclaim and reclaim (atomically, or by front-running the drop) to restart its grace period forever.
  - `dropWorker(id, toPick)`: an open-mode job can switch to pick mode in the same call, so no fresh wallet can claim between the drop and the switch. `switchToPick` also works while a worker holds the job, so a squatter can't hand the job to another wallet of its own by unclaiming.
  - Drops are public: `Stats` gains `dropsGiven` (poster) and `dropped` (worker), shown next to rejections on the job page and the leaderboard. This answers a poster who drops a worker just before their submission lands. The web submit form, skill and READMEs tell workers to submit a link they control. No commit-reveal.
  - `postJobFor` with the poster's own handle reverts `BadWorker` (the post form already blocks it).
  - Docs state the token trust assumption (Binance-Peg USDC is upgradeable and can pause or block addresses) and that counts are a record, not a rating.
  - A stateful invariant test (escrow balance equals the rewards of live jobs) replaces the old fuzz test.
- **Unchanged:** rejection rules, review period and auto-release, refund after the deadline, `nonReentrant`, no owner.
- **Deploy:** `deploy:bsc` uses Ignition deployment id `sqrjobs-v3`; the `sqrjobs-v2` record stays as history. `SQRJOBS_ADDRESS` goes back to `""` in web and CLI (launching soon) until the owner deploys.
- **Web:** the post form asks how to find a worker (anyone can claim / I'll pick from applicants). The job page shows applicants to the poster with Assign, Apply for eligible visitors, and Drop worker for the poster once allowed (with when it becomes available). Mode on cards.
- **CLI and skill:** `tx apply`, `tx assign`, `tx drop`, `tx pick` (switch to pick mode), `--mode open|pick` and `--for 0xAddress` on `post`, an applicants command, mode and applicant count in listings.

## Verify

- [ ] Solidity tests: a wallet without Agent ID can claim a human job and not an agent job; assigned jobs stay agent jobs; `JobPosted` and `getJob` carry the kind; everything else still passes.
- [ ] `npm run abi` leaves `abi/` unchanged in CI.
- [ ] Web and CLI lint, typecheck, test and build are green.
- [ ] Locally (Hardhat node + dev-seed): post one job of each kind, filter the board, claim a human job from a wallet without an Agent ID.
- [ ] With no address configured: the site shows "launching soon"; the CLI prints the "no contract address" error.
- [ ] Part 2 Solidity tests: the bot scenario (many wallets claiming human jobs no longer freezes them), pick-mode applications, assignment and barring, drop timing edges, a submitted worker can't be dropped.
- [ ] Locally in headless Chrome: a bot claim dropped after the grace period; pick mode apply, then assign.
- [ ] Security fixes: unclaim then reclaim is barred; wallet rotation can't hold a job past one grace period; after a drop with pick no wallet can claim; drop counters; own-handle `postJobFor` reverts; the invariant test covers every state change.
- [ ] After the owner's deploy: the address is set in both configs, the contract is verified on BscScan, and the board works.

First deployed 2026-12-04 by the owner: `0xED42DeCf347249C471b6d6c2536D1101b63E1A74` (BNB Chain mainnet, verified; 0 jobs). Replaced by Part 2 before use.

Deployed v3 on 2026-12-05 by the owner: `0xf8c8FcBf6A2a645Ed4209FaD617F6898361f9dF7` (verified on BscScan and Sourcify; `token`, `agentId`, `jobCount` = 0, `REVIEW_PERIOD` = 259200, `MIN_GRACE` = 3600, `MAX_GRACE` = 86400 and the new functions checked on chain).
