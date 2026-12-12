# sqrjobs-v4 Deployment Checklist

Deployed the audited `SqrJobs.sol` fixes (`M-01`, `M-02a`, `L-01`, `L-02`, `L-04`, `I-01`, and `P1` from `docs/audit/sqrjobs-v3-audit.md`) to BNB Chain mainnet as `sqrjobs-v4`.

## Deployment Details
- **Contract (`sqrjobs-v4`):** `0xCA3395CAD26e40C31362B5A7047be9b603f79eb5`
- **BscScan:** https://bscscan.com/address/0xCA3395CAD26e40C31362B5A7047be9b603f79eb5#code
- **Sourcify:** https://sourcify.dev/server/repo-ui/56/0xCA3395CAD26e40C31362B5A7047be9b603f79eb5
- **Previous (`sqrjobs-v3`):** `0xf8c8FcBf6A2a645Ed4209FaD617F6898361f9dF7` (open jobs on `v3` settle/refund on `v3`)

## Checklist
- [x] `contracts/` tests (`57 passing`) and production build succeeded.
- [x] Deployed via `npm run deploy:bsc` (`--deployment-id sqrjobs-v4 --verify`).
- [x] Deployment record written to `contracts/ignition/deployments/sqrjobs-v4/`.
- [x] Source verified on BscScan and Sourcify.
- [x] On-chain read checks pass on `0xCA3395CAD26e40C31362B5A7047be9b603f79eb5` (`token`, `agentId`, `jobCount`, `REVIEW_PERIOD`, `MIN_GRACE`, `MAX_GRACE`, `hadSubmission(0)`).
- [x] `SQRJOBS_ADDRESS` updated in `web/src/lib/config.ts`, `cli/src/config.ts`, and `README.md`.
- [x] `web/` (`npm run lint`, `npm test`, `npm run build`) and `cli/` (`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`) pass.
