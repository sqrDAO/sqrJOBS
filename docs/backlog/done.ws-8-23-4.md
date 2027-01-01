# Update ws to 8.23.4

Issue: https://github.com/sqrDAO/sqrJOBS/issues/38

## Goal

Clear four high-severity `ws` advisories from 2026-12-30 and 31, which fail CI's audit step on every PR.

## Files

- `contracts/`, `web/`, `cli/`: `package.json` (edited, `ws` override) and `package-lock.json` (regenerated).

## Acceptance

- [ ] All three lockfiles have `ws` 8.23.4 and the audit step passes.
- [ ] NOT: no other package changes version.

## Verify

- CI: `contracts`, `web` and `cli` → green.

## Notes

- viem pins `ws` to an exact version, so `web` and `cli` need an override. Drop it once viem ships 8.23.4 or later.
