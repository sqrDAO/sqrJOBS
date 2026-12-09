# Clear the high-severity npm advisories

Issue: https://github.com/sqrDAO/sqrJOBS/issues/13

## Goal

`npm audit` in `contracts/` reported 16 high-severity advisories, in the Hardhat toolchain that runs on the machine holding the deploy keystore. `web/` and `cli/` had a few more. Fix what can be fixed without breaking Hardhat 3 or changing the bytecode of the deployed SqrJobs, and make new advisories show up on PRs.

## Changes

- **contracts:** override `ws` to `^8.23.1` (GHSA-37g9-w4hg-h9qr, pulled in by Hardhat, ethers and viem). Compiler version and settings stay the same.
- **web, cli:** `npm audit fix` (lockfile only): `cross-spawn`, `minimatch`, `viem`, `ws`.
- **CI:** each job runs `.github/scripts/audit.mjs`, which fails on any high or critical advisory not explicitly allowed in `ci.yml` with a reason.

## Not fixed

- **zod < 4.6.6 (GHSA-mrhx-c7xc-m3w5), contracts:** the 12 remaining high findings all come from this one advisory. Hardhat 3 requires zod 3 and upstream closed the zod 4 move as not planned (NomicFoundation/hardhat#8817): Hardhat only validates its own config and our own signing requests with zod. Overriding to zod 4 makes Hardhat crash with a `TypeError` instead of printing config errors, so it stays allowed in CI until Hardhat ships zod 4.
- **esbuild < 0.28.1 (low), cli:** Windows dev-server only; `tsup` pins esbuild 0.27.

## Verify

- [ ] `npx hardhat build --force --no-tests --build-profile production`: SqrJobs `bytecode` and `deployedBytecode` match `ignition/deployments/sqrjobs-v3/artifacts/SqrJobs#SqrJobs.json`.
- [ ] Contract tests, ABI check, and `dev-seed` on a local node pass.
- [ ] Web and CLI lint, typecheck, test and build pass.
- [ ] The audit step passes in all three CI jobs.
