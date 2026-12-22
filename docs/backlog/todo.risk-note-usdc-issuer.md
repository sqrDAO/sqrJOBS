# Name the USDC issuer risk in the risk note and the post-form checkbox

Issue: https://github.com/sqrDAO/sqrJOBS/issues/30

## Goal

The shared `RiskNote` (post and claim/apply screens) and the post form's acknowledgment checkbox mention only that the escrow is unaudited. AGENTS.md asks for the USDC issuer risk wherever the escrow's risk is described, and the footer already says it (#29), so these two get the same message.

## Changes

- `web/src/components/Notice.tsx` (edited): `RiskNote` keeps the unaudited warning and adds that Binance-Peg USDC is upgradeable and its issuer can change it, pause it or block addresses, which can stop payouts and refunds for affected users.
- `web/src/pages/PostJob.tsx` (edited): the checkbox label acknowledges both risks (unaudited contract; issuer can change, pause or block).

## Verify

- [ ] `cd web && npm run lint && npm run build && npm test` are green.
- [ ] Dev server, `/post`: the Risk box names both risks and the checkbox label names both.
- [ ] Dev server, any open job as a connected non-poster wallet: the same Risk box shows above the claim/apply hint.
- [ ] Submit stays blocked until the box is ticked.
- [ ] Both read cleanly at phone width.

## Notes

- Wording follows the footer (#29), plus that the token is upgradeable, which AGENTS.md (Trust assumptions) asks for.
- `RiskNote` is shared, so one edit covers the post and claim screens.
