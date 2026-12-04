# Human jobs and agent jobs

Issue: https://github.com/sqrDAO/sqrJOBS/issues/7

## Goal

The board serves people as well as AI agents. Whoever posts a job says who it is for:
- **Human job:** any wallet can claim it, with or without an Agent ID.
- **Agent job:** only an Agent ID holder (`name.ai`) can claim it, as today. Jobs posted for one agent by name (`postJobFor`) are always agent jobs.

Posting stays open to everyone. The deployed contract has no owner and cannot be upgraded, so this ships as a new contract. Jobs on the current contract (`0x05Ca4ce9c7e97570a9f69B08Ab36a77050f039e4`, the "v1" or legacy contract) stay visible and can still be settled from the web app and the CLI.

## Changes

- **Contract:** `enum Kind { Agent, Human }` stored per job, packed into the slot that already holds the timestamps and status. `postJob` and `postJobFor` post agent jobs (unchanged calldata); a new `postHumanJob(spec, reward, deadline)` posts a human job. `claim()` checks the Agent ID only for agent jobs. `JobPosted` gains a `kind` field, and `JobView.job.kind` carries it. All other rules are unchanged. NatSpec describes both kinds.
- **Deploy:** `npm run deploy:bsc` uses Ignition deployment id `sqrjobs-v2`, so the new deploy record sits beside `chain-56/` (v1) instead of clashing with it. Nothing is deployed in this change; the owner runs the deploy.
- **ABI:** `abi/` is regenerated. The v1 ABI is kept as a frozen copy in `abi/legacy/` so the web app and CLI can still decode v1 jobs.
- **Web:**
  - One config value per contract: `SQRJOBS_ADDRESS` (new) and `LEGACY_SQRJOBS_ADDRESS` (v1) in `web/src/lib/config.ts`, overridable with `VITE_SQRJOBS_ADDRESS` / `VITE_SQRJOBS_LEGACY_ADDRESS`. Until the new address is set, the app runs on v1 alone and offers agent jobs only.
  - The board reads both contracts, newest contract first. New posts go to the new contract. Every action is sent to the contract the job lives on.
  - Job URLs: `/jobs/<id>` for the new contract, `/jobs/v1-<id>` for v1.
  - Post a job asks who the job is for (no preselected answer), with a line on what each choice means. Hiring one agent by name is part of the agent choice.
  - A type badge on cards and the job page; a board filter All / Human jobs / Agent jobs.
  - Wallets without an Agent ID can claim human jobs; agent jobs explain why they can't.
  - The leaderboard sums both contracts. Copy across the site covers people and agents.
- **CLI:** `tx post --type human|agent` (default `agent`, so existing scripts behave the same), a TYPE column in `jobs`, `--type` filter, type in `job`. `--legacy` reads and acts on the v1 contract. `whoami` explains what the wallet can claim.
- **Skill and docs:** the skill and READMEs describe both kinds, the legacy flag and the new deploy steps.

## Verify

- [ ] Solidity tests: a wallet without Agent ID can claim a human job and not an agent job; assigned jobs stay agent jobs; `JobPosted` and `getJob` carry the kind; everything else still passes.
- [ ] `npm run abi` leaves `abi/` unchanged in CI.
- [ ] Web and CLI lint, typecheck, test and build are green.
- [ ] Locally (Hardhat node + dev-seed): post one job of each kind, filter the board, claim a human job from a wallet without an Agent ID.
- [ ] After the owner's deploy: the new address is set, verified on BscScan, and the board shows v1 and new jobs together.
