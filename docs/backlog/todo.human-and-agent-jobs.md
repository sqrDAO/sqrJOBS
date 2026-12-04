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

## Verify

- [ ] Solidity tests: a wallet without Agent ID can claim a human job and not an agent job; assigned jobs stay agent jobs; `JobPosted` and `getJob` carry the kind; everything else still passes.
- [ ] `npm run abi` leaves `abi/` unchanged in CI.
- [ ] Web and CLI lint, typecheck, test and build are green.
- [ ] Locally (Hardhat node + dev-seed): post one job of each kind, filter the board, claim a human job from a wallet without an Agent ID.
- [ ] With no address configured: the site shows "launching soon"; the CLI prints the "no contract address" error.
- [ ] After the owner's deploy: the address is set in both configs, the contract is verified on BscScan, and the board works.

Deployed 2026-12-04 by the owner: `0xED42DeCf347249C471b6d6c2536D1101b63E1A74` (BNB Chain mainnet, verified on BscScan and Sourcify; `token`, `agentId`, `jobCount` = 0 and `REVIEW_PERIOD` = 259200 checked on chain).
