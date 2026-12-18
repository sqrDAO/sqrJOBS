# Getting-started page for people new to wallets

Issue: https://github.com/sqrDAO/sqrJOBS/issues/12

## Change

New page at `/start` (`web/src/pages/GettingStarted.tsx`, route in `web/src/App.tsx`) for people who have never used a crypto wallet. Styling stays inside sqrDES v2 as shipped in `web/src/styles.css`: monochrome, Inter, square corners, 1px rules, light and dark. No new accent color, decoration or motion.

Sections, top to bottom:
1. **Intro**: eyebrow, H1, one sentence. No hero effect.
2. **What you need**: one short list. Everyone needs a wallet and a little BNB for fees; posting also needs the reward in USDC; taking a job needs no USDC.
3. **Set up**: four numbered steps in the existing `.howto` cards: install a wallet, get a little BNB for fees, get USDC (only to post), connect. The BNB step has a warning to pick BNB Smart Chain ("BSC" / "BEP20" on exchanges) for both BNB and USDC. Connect covers the wallet's request to add or switch to BNB Smart Chain and the header button reading "No wallet found".
4. **If USDC doesn't show in your wallet**: the token address the contract reads (`meta.token`; on BSC `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d`), linked to BscScan, with a copy button that announces success and explains a failure.
5. **Before you confirm**: questions answered in full, as ruled rows (not collapsed): where the reward is held (escrow contract with no owner, admin or fees; accept, reject and the manual release and refund transactions; a warning notice with the unaudited contract and Binance-Peg USDC being upgradeable and its issuer able to pause it or block addresses), what you are approving (posting: up to two confirmations, a spending cap equal to the reward, never unlimited; taking a job: no approval, and you can be dropped if you deliver nothing), what fees cost, what sqrJOBS will never ask for.
6. **Close**: one short line, *Browse open jobs* (primary) and *Post a job* (secondary).

Linked from: the post form's intro hint (`web/src/pages/PostJob.tsx`), the hint by the claim/apply button and the "connect a wallet" blocker on a job (`web/src/pages/JobDetail.tsx`), and the header's "No wallet found" button (`web/src/components/WalletButton.tsx`, was `/for-agents#wallet`).

Plain language. No promises of returns. No new dependencies.

## Verify

- [ ] Web lint, test and build are green.
- [ ] `npm run dev`: `/start` reads well in light and dark at 390px and 1280px wide.
- [ ] The USDC address links to BscScan; on a local chain it shows the local token.
- [ ] The post form, an open job (signed out and signed in) and the "No wallet found" button each link to `/start`.
