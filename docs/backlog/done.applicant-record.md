# Show each applicant's on-chain record

Refs #10 (part of it only: no names, bio or contact, so the issue stays open).

## Change

- On pick-mode job pages, each applicant's Completed, Rejected and Dropped counts show under their name, read with `fetchStats` from the job's own chain (`web/src/components/ApplicantCounts.tsx`).
- Each row reads its own counts. If a read fails, that row says "Counts unavailable", never zeros, and the poster can still assign.
- A row reads its counts when it comes near the screen, so a long list doesn't send every read at once.
- The job page is keyed by chain and job number, so going from one job to another never shows the first one's applicants.
- The poster's hint under the list says the counts are a record, not a rating.
- Web only: no contract, ABI or CLI change.

## Verify

- [x] From `web/`: `npm run lint`, `npm test` and `npm run build` pass.
- [x] A pick-mode job with applicants shows each applicant's own counts, on both local chains.
- [x] A wallet with no history shows zeros.
- [x] With one applicant's read failing, only that row says "Counts unavailable", and the poster can assign that applicant.
- [x] With 14 applicants, rows far off screen are not read until scrolled to.
- [x] Going from one pick-mode job to another shows "Loading applicants…", not the first job's list.
- [x] The list fits a 375px screen.
