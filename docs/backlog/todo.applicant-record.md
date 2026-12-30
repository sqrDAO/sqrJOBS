# Show each applicant's on-chain record

Refs #10 (part of it only: no names, bio or contact, so the issue stays open).

## Change

- On pick-mode job pages, `web/src/pages/JobDetail.tsx` shows Completed, Rejected and Dropped counts under each applicant, read with `fetchStats`.
- The poster's hint under the list says the counts are a record, not a rating.
- Web only: no contract, ABI or CLI change.

## Verify

- [x] From `web/`: `npm run lint`, `npm test` and `npm run build` pass.
- [x] A pick-mode job with applicants shows each applicant's own counts.
- [x] A wallet with no history shows zeros.
