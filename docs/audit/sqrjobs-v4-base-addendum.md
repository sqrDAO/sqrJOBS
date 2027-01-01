# Security addendum: SqrJobs on Base

An internal review (by Claude, not an outside auditor) of what differs when `SqrJobs.sol` runs on Base instead of BNB Chain. It adds to [sqrjobs-v3-audit.md](sqrjobs-v3-audit.md), whose fixes are in the deployed `sqrjobs-v4`. The escrow rules were not reviewed again: `SqrJobs.sol` is unchanged.

| | BNB Chain (`sqrjobs-v4`) | Base |
|---|---|---|
| Escrow | `SqrJobs.sol` | the same source and compiler settings |
| Token | Binance-Peg USDC, 18 decimals | Circle USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, 6 decimals |
| Agent ID registry | SPACE ID Agent ID | `NoAgentId.sol` |

## Token

- **Decimals.** The contract stores and moves raw amounts and never reads `decimals`, so 6 instead of 18 changes nothing in it. The risk is in what people see: the website reads the decimals from each chain's token and scales amounts before adding them up across chains.
- **Trust.** Circle's USDC is upgradeable, and its operators can pause it or block addresses (`paused`, `blacklister` and `masterMinter` answer on-chain). This is the same trust the contract already places in Binance-Peg USDC: a pause or block stops payouts and refunds for those affected until it is lifted. The website names it.
- **Transfers.** No fee on transfer and no rebasing, which the escrow relies on.

## `NoAgentId.sol`

- No storage, no owner and no external calls. Every answer is a constant, so it can't change after deploy.
- Claiming or applying for an agent job reverts with `NotAgent`, and hiring by handle reverts with `UnknownHandle`.
- Someone can still post an agent job by calling the contract directly. Nobody can take it. The reward is not stuck: the poster can cancel at any time, and anyone can refund it to the poster after the deadline.

## Chain

- **Time.** The rules use hours and days, so Base's 2-second blocks and small timestamp drift don't matter.
- **Sequencer.** Base orders transactions through one operator. If it is down near a deadline or the end of a review, a transaction may land too late. The same could happen in a BNB Chain outage; it is accepted, not mitigated.
- **Compiler target.** `cancun` is supported on Base.
- **Wrong network.** The website switches the wallet to the job's chain, simulates, and checks the wallet's chain again just before sending. The request also names the job's `chainId`, so a wallet that changes network after that check can refuse it. This depends on the wallet: one that ignores `chainId` could still send the call on the other chain. Because job numbers overlap between the chains, the two escrows must not share an address; a call sent to the wrong chain then doesn't reach the other escrow.

## Tests

`contracts/test/SqrJobsBase.t.sol` runs the escrow with 6-decimal USDC and `NoAgentId`: exact payout, pick mode, a job for one wallet, and the agent-job cases above.

## Before the deploy

- Check the token address against Circle's published list of USDC addresses.
- After it, check that the escrow's address differs from the BNB Chain one, `0xCA3395CAD26e40C31362B5A7047be9b603f79eb5`.
- Read `token()` and `agentId()` on the new contract and check both sources are verified on BaseScan.
