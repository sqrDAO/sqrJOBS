# Name the chain in every wallet transaction

Issue: https://github.com/sqrDAO/sqrJOBS/issues/37

## Goal

The website checks the wallet's network, then sends the transaction without naming a chain. If the wallet changes network in between, a Base call can go out on BNB Chain, or the reverse, and job numbers overlap between the two. Put the job's `chainId` in the request so the wallet can refuse it. Do this before `BASE_SQRJOBS_ADDRESS` is filled in.

## Cause

viem 2.58.10 reads the wallet's chain, compares it with ours and passes `chainId` to `formatTransactionRequest`, which drops it. The wallet receives only `from`, `to` and `data`.

## Changes

- `web/src/wallet/send.ts` (new): `sendContractCall`. It still uses viem's `writeContract`, through a transport that adds `chainId` (hex) to `eth_sendTransaction` and to `wallet_sendTransaction`, which viem tries when a wallet answers "invalid parameters". If the send fails and the wallet is now on another network, the error says so.
- `web/src/wallet/WalletProvider.tsx` (edited): `write` sends through it. `write` is the only place in `web/` that sends a transaction.
- `web/src/wallet/send.test.ts` (new): a fake wallet that changes network after the check.
- `web/src/lib/config.test.ts` (new): the two built-in escrow addresses differ.
- `README.md`, `docs/audit/sqrjobs-v4-base-addendum.md` (edited): the address check in the Base deploy steps, and a true description of the wrong-network protection.

## Acceptance

- [ ] The request the wallet receives carries the job's `chainId`, also when the wallet changes network after the check.
- [ ] A wallet's refusal reads as a clear sentence through `friendlyError`. A rejection by the user still reads as one.
- [ ] The Base deploy steps say to check that the escrow address differs from the BNB Chain one, and a test fails if both are the same.
- [ ] The addendum no longer says the wallet client refuses to send.
- [ ] NOT: no new confirmation-skipping path, no change to approvals, and `BASE_SQRJOBS_ADDRESS` stays empty.

## Limit

The wallet enforces this, not the website. A wallet that ignores `chainId` is not protected by it. Different escrow addresses on the two chains are the second safeguard.

## Verify

- `cd web && npm run lint && npm test && npm run build` are green.
- Before Base goes live: with a real wallet, change network while a transaction is being prepared and check that the wallet refuses it.
