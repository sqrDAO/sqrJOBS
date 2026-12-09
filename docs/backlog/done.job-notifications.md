# Notify posters and workers when a job changes

Issue: https://github.com/sqrDAO/sqrJOBS/issues/11

## Problem

Nobody is told when their job is claimed, applied for, assigned, submitted, rejected, dropped or paid, so jobs stall until someone checks the site. Posters can miss the 3-day review window before auto-release, and workers can miss the time from which the poster may drop them.

## Decision

Build notifications in the browser only, from the deployed contract's own state. No server, no stored user data, no new third-party account.

- **Source:** the web app reads every job with `getJobs` (already used by the board) and keeps the jobs the connected wallet posted, works on or is the named worker for. It does not query `getLogs` over long block ranges: public BSC RPCs refuse those, so event history from "last visit" is unreliable without an indexer. State diffs cover every event in the issue (claimed, applied, assigned, submitted, rejected, dropped or given back, paid, cancelled, refunded). Intermediate steps between two visits collapse into the latest state.
- **Storage:** what the wallet last saw (status, worker, applicant count per job) lives in `localStorage`, keyed by chain, contract and wallet. Nothing leaves the browser. A wallet only ever sees jobs it is part of; there is no lookup of other wallets.
- **Updates page (`/updates`)** with a count in the nav:
  - *Changes since you last looked*, compared with the saved snapshot. "Mark all as read" saves the current state. Opening a job marks that job as read, so a user's own actions do not come back as updates.
  - *Needs your attention*, computed from the current state with the deadlines: poster has a result to review (and the time it auto-releases), applicants to pick from, a worker who can now be dropped; worker has a job to submit (deadline, and when the poster may drop them), a result in review (when it can be released).
- **Browser notifications (opt-in):** a toggle asks for the Notification permission. While a sqrJOBS tab is open, the app re-reads every 60 seconds and shows a system notification for each new change. Notifications carry the job number and what changed, never job text (it is untrusted user input). Closed tabs get nothing: that needs a push or email service.
- On the first visit with a wallet there is no snapshot: the current state becomes the baseline, and only *Needs your attention* shows.

## Alternatives for the owner (not built)

- **Web Push with tabs closed:** a push service plus a worker that watches the contract; stores push subscriptions per wallet on a server.
- **Telegram bot:** a bot token and a small indexer; users link a chat by signing a message. Stores wallet-to-chat links.
- **Email:** an email provider account and an indexer; stores wallet-to-email links. Opt-in by signed message.
- Each needs owner setup (accounts, secrets, a hosted service) and server-side user data, so they wait for an owner decision.

## Out of scope

- Telling applicants that someone else was assigned (the job struct does not list applicants; the applicant hears when they are assigned).
- Contract changes. The contract is deployed and can't be upgraded.

## Verify

- [ ] Poster sees a claim, new applicants, a submission (with review end time), and payment as updates.
- [ ] Worker sees being assigned, a rejection, being dropped, and payment.
- [ ] Opening a job clears its updates; "Mark all as read" clears all.
- [ ] Browser notification toggle asks for permission and works while the tab is in the background.
- [ ] Web lint, test and build are green.
