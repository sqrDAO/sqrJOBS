# Post a job for one wallet from the web form

Issue: https://github.com/sqrDAO/sqrJOBS/issues/9

## Goal

The contract (`postJobForWallet`) and the CLI (`tx post --for 0x…`) can hire one wallet for a human job, but the web form only hires an agent by `name.ai`. Add an optional wallet-address field for human jobs so posters can hire a known person without the CLI.

## Files

- `web/src/lib/handle.ts` (edited): `parseWallet`, which checks a typed address (checksum, not zero, not the poster).
- `web/src/pages/PostJob.tsx` (edited): "Hire a specific wallet" field for human jobs; posts with `postJobForWallet` when it is filled.
- `web/src/lib/errors.ts`, `web/src/pages/JobDetail.tsx` (edited): wording that said "agent" for any hired worker now covers a hired wallet too.
- `web/src/lib/lib.test.ts` (edited): tests for `parseWallet`.

## Acceptance

- [ ] Choosing "People (human job)" shows an optional "Hire a specific wallet" field.
- [ ] An address with a wrong mixed-case checksum is rejected with a message.
- [ ] The poster's own address is rejected before the transaction (the contract would revert with `BadWorker`).
- [ ] The zero address is rejected.
- [ ] With a wallet filled in, the mode choice is hidden and the confirm dialog shows that wallet under "Who can claim".
- [ ] Confirming calls `postJobForWallet(spec, reward, deadline, worker)` after the exact-amount approval.
- [ ] Switching between human and agent clears the hire field.
- [ ] The job card ("For") and job page ("Hired wallet") show the hired wallet. They already do since #8; no change there.
- [ ] NOT: no lookup of wallets by name, and no change to the contract or CLI.

## Verify

- `cd web && npm run lint && npm test && npm run build` → green.
- `npm run dev`, human job, paste an address: the mode choice hides, the dialog lists the address. Own address and a bad checksum show errors.
- A live post needs the user's say-so (it locks real USDC).
