# Name the USDC issuer risk in the site footer

Issue: https://github.com/sqrDAO/sqrJOBS/issues/26

## Goal

The footer describes the escrow's risk ("unaudited") on every page but leaves out that USDC's issuer can pause the token or block addresses. AGENTS.md asks for that note wherever the escrow's risk is described, so the footer gets one short sentence saying it.

## Changes

- `web/src/components/Layout.tsx` (edited): add one sentence after "The escrow contract is unaudited." in the first `<p>` of `.site-footer__inner`. Wording follows the getting-started page (#25).

## Verify

- [ ] `cd web && npm run lint && npm run build && npm test` are green.
- [ ] Open the dev server, any page: the footer names both risks (unaudited, and the issuer can pause the token or block addresses).
- [ ] The footer still reads cleanly at phone width.

## Notes

- Option A from the issue (add a sentence), not B (link to `/start`): `/start` is not on main until #25 merges.
- `RiskNote` in `web/src/components/Notice.tsx` and the post-form checkbox in `PostJob.tsx` also mention only "unaudited". They are left alone here and need their own decision.
