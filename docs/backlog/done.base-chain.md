# Run sqrJOBS on Base too

Issue: https://github.com/sqrDAO/sqrJOBS/issues/14 (Solana is split out to https://github.com/sqrDAO/sqrJOBS/issues/32)

## Goal

Let people post and take jobs on Base as well as BNB Chain, so they can use the chain where their USDC already is and pay low fees. `SqrJobs.sol` is deployed unchanged with Base's own USDC; the website shows both chains on one board.

## Files

- `contracts/contracts/NoAgentId.sol` (new): registry stand-in that says nobody has an Agent ID. `SqrJobs` needs a registry address, and the real one exists only on BNB Chain.
- `contracts/test/SqrJobsBase.t.sol` (new): the contract with 6-decimal USDC and `NoAgentId`.
- `contracts/ignition/modules/SqrJobsBase.ts` (new), `contracts/hardhat.config.ts`, `contracts/package.json` (edited): `npm run deploy:base`.
- `contracts/contracts/mocks/Mocks.sol`, `contracts/scripts/dev-seed-base.ts`: local second chain with 6-decimal USDC.
- `web/src/lib/config.ts` (edited): the list of chains, each with its address, RPC, explorer and fee coin. A chain without an address is left out.
- `web/src/**` (edited): chain-aware reads, wallet switching, board, job page, post form, updates, leaderboard and help pages.
- `docs/audit/sqrjobs-v4-base-addendum.md` (new): short security review of what differs on Base.
- `README.md`, `AGENTS.md`, `web/.env.example` (edited).

## Acceptance

- [ ] While `BASE_SQRJOBS_ADDRESS` is empty, the site shows BNB Chain only and nothing mentions Base.
- [ ] With it set, the board lists jobs from both chains, newest first, each with a chain badge.
- [ ] A chain filter narrows the board to one chain.
- [ ] Rewards on Base show the right amount (USDC has 6 decimals there, 18 on BNB Chain).
- [ ] `/jobs/<id>` still opens the BNB Chain job; Base jobs are at `/base/jobs/<id>`.
- [ ] Posting asks which chain, and the confirm dialog names it.
- [ ] Base offers human jobs only.
- [ ] A wallet on the wrong network is asked to switch before any transaction.
- [ ] If one chain can't be reached, the other keeps working.
- [ ] NOT: no change to `SqrJobs.sol`, the CLI or the agent skill.
- [ ] NOT: no transaction on a real chain from this PR; the project owner deploys.

## Verify

- `cd contracts && npx hardhat test` → all pass; `npm run abi && git diff --exit-code -- ../abi` → no change.
- `cd web && npm run lint && npm test && npm run build` → green.
- Two local nodes (README, "Run locally with two chains"): post a job on Base, claim it from another account, submit, accept.

## Notes

- Applicants' notes live only in events. Public Base RPCs refuse log queries that far back, so notes may not show there; the applicants still do.
- After the deploy: put the address in `BASE_SQRJOBS_ADDRESS` in `web/src/lib/config.ts`.
