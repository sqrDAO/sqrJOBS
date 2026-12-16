# Skip Vercel builds when the web app did not change

No issue: requested directly by the maintainer, alongside the same change in other sqrDAO repos.

## Change

- Add `"ignoreCommand": "git diff --quiet HEAD^ HEAD -- . ../abi"` to `web/vercel.json`. The Vercel project's Root Directory is `web`, so `.` is `web/`.
- `../abi` is included because `web/src/lib/abis.ts` imports `abi/sqrJobsAbi.ts` and `web/tsconfig.app.json` includes it. Nothing else outside `web/` is imported; `web/` has its own lockfile.
- Pushes that only touch `contracts/`, `cli/`, `skill/`, `docs/`, `.github/` or root Markdown are skipped.

## Verify

- [ ] From `web/`: a docs-only commit (49ad540) exits 0 (skip), a web or ABI commit (bed5de8, 143b754) exits 1 (build).
- [ ] The PR preview still builds (this change touches `web/vercel.json`).
