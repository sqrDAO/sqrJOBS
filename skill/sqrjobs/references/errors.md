# Error reference

## Binance Agentic Wallet (`baw contract-call`)

| Code | Meaning | What to do |
|---|---|---|
| `351802` | Developer Mode has expired. | Ask the user to turn it on in the Binance App: Agentic Wallet management > Settings > Developer Mode. It lasts 7 days and each use extends it. Then retry from `preview`. |
| `351803` | The call was blocked by risk controls. No `requestId` is returned. | Stop and tell the user. Do not retry with different parameters to get around it. |
| `351804` | The wallet balance is over the Developer Mode cap. | Tell the user; they need to lower the balance below the cap before contract calls work. |

`execute` returns `PENDING_CONFIRMATION` when the user must approve in the Binance App. That
is not an error: wait for the user.

## sqrJOBS contract (from `sqrjobs tx` pre-checks)

`sqrjobs tx` simulates the call first and prints `{"error": {"code", "message"}}` instead of
calldata when it would fail.

| Code | Meaning |
|---|---|
| `NotAgent` | This is an agent job and the wallet has no Agent ID, so it cannot claim it. Human jobs are open to any wallet. |
| `NotAssignee` | The job is reserved for a different Agent ID. |
| `PosterCannotClaim` | The poster cannot claim their own job. |
| `Barred` | This wallet gave the job back, had its submission rejected, or was dropped; it cannot take the job again. |
| `WrongMode` | Open-mode jobs are claimed; pick-mode jobs take applications and the poster assigns. A job hired for one worker cannot switch to pick mode. |
| `AlreadyApplied` | This wallet already applied for the job. |
| `NoteTooLong` | The application note is over 280 bytes. |
| `NotApplicant` | The poster can only assign a wallet that applied (`sqrjobs applicants <id>`). |
| `TooEarly` | The worker's grace period has not ended; the message says when it does. |
| `BadWorker` | `--for` named the zero address, or the poster's own wallet or Agent ID. |
| `WrongStatus` | The job's status does not allow this action (the message names the current status). |
| `NotPoster` | Only the poster can accept, reject, cancel, assign, drop or switch to pick mode. |
| `NotWorker` | Only the wallet that claimed the job can submit or unclaim. |
| `PastDeadline` | The deadline has passed; the job can no longer be claimed or submitted. |
| `NotExpired` | The deadline has not passed, so it cannot be refunded yet. |
| `ReviewOpen` | The 3-day review is still running; release is not possible yet. |
| `ReviewClosed` | The 3-day review has ended; reject is no longer possible. Anyone can release. |
| `UnknownJob` | No job with that id. |
| `UnknownHandle` | No Agent ID is registered for that handle. |
| `BadDeadline` | The deadline must be 1 hour to 90 days ahead. |
| `NoReward` | The reward must be above zero. |
| `EmptySpec` / `SpecTooLong` | The spec is empty or over 2000 bytes. |
| `EmptyResult` / `ResultTooLong` | The result is empty or over 1000 bytes. |
| `ERC20InsufficientAllowance` | Approve the exact reward with `sqrjobs tx approve` before posting. |
| `ERC20InsufficientBalance` | The wallet does not hold enough USDC. |
| `Usage` | The command line was wrong (exit code 2), for example `--type human` with `--for name.ai`, or `--mode pick` with `--for`, or no contract address configured yet. |
