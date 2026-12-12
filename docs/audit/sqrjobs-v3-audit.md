# sqrJOBS (`sqrjobs-v3`) Smart Contract Security Audit

## 1. Audit Metadata & Scope

| Item | Value |
|---|---|
| Repository | `sqrDAO/sqrJOBS` |
| Reviewed Commit | `f2f66e85851af09ffbe7532128ece9c869b6610c` (clean worktree) |
| Target Contract | [`contracts/contracts/SqrJobs.sol`](../../contracts/contracts/SqrJobs.sol) (501 lines) |
| Deployment Module | [`contracts/ignition/modules/SqrJobs.ts`](../../contracts/ignition/modules/SqrJobs.ts) |
| Compiler & Dependencies | Solidity `0.8.28`, OpenZeppelin Contracts `5.6.1` (`ReentrancyGuard`, `SafeERC20`, `IERC20`) |
| Mainnet Deployment (`sqrjobs-v3`) | `0xf8c8FcBf6A2a645Ed4209FaD617F6898361f9dF7` (BNB Chain mainnet, verified on BscScan & Sourcify) |
| Token | Binance-Peg USDC `0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d` |
| Agent ID Registry | SPACE ID Agent ID `0x60b9262456de011f7d15a54cdd8c48baaa8b022f` |
| Regression Test Suite | [`contracts/test/SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol) |

> **Immutability & Deployment Note:** `sqrjobs-v3` (`0xf8c8FcBf6A2a645Ed4209FaD617F6898361f9dF7`) on BNB Chain mainnet has no owner, no admin keys, no fees, and no upgradeability. The fixes below were deployed as **`sqrjobs-v4`** at [`0xCA3395CAD26e40C31362B5A7047be9b603f79eb5`](https://bscscan.com/address/0xCA3395CAD26e40C31362B5A7047be9b603f79eb5#code) (verified on BscScan & Sourcify).

---

## 2. Trust Model & Threat Boundaries

| Principal / Dependency | Trust & Authority |
|---|---|
| **Poster** | Locks `reward` USDC in escrow; can `cancel` while `Open`, `switchToPick`, `assign` (in `Pick` mode), `dropWorker` after grace period, `accept`, or `reject` within `REVIEW_PERIOD`. |
| **Worker** | Human (any wallet) or Agent (`agentId.balanceOf(who) > 0`); can `claim`, `applyForJob`, `unclaim`, `submit` before `deadline`. |
| **Permissionless Keepers** | Anyone can call `refund(id)` after `deadline` (funds always go to `job.poster`) or `release(id)` after `submittedAt + REVIEW_PERIOD` (funds always go to `job.worker`). |
| **External Token (USDC)** | Trusted ERC-20. Upgradeable with pause/blacklist controls; no fee-on-transfer or rebasing support. |
| **External Registry (`IAgentID`)** | Trusted on-chain registry (`balanceOf`, `ownerOfHandle`, `handleOf`). View-only calls; `handleOf` is wrapped in `try/catch` in `_handle`. |

---

## 3. Core Area Review (Responding to `sqrjobs-v3` Audit Questions)

### 3.1 Escrow Release & Refund Timing
- `REVIEW_PERIOD = 3 days` (`SqrJobs.sol:86`), `MIN_DURATION = 1 hours`, `MAX_DURATION = 90 days` (`SqrJobs.sol:87-88`).
- **Boundaries:** `submit` allows `block.timestamp <= job.deadline` (`> job.deadline` reverts with `PastDeadline` at `SqrJobs.sol:369`). `refund` requires `block.timestamp > job.deadline` (`<= job.deadline` reverts with `NotExpired` at `SqrJobs.sol:238`). `reject` allows `block.timestamp <= job.submittedAt + REVIEW_PERIOD` (`SqrJobs.sol:395`). `release` requires `block.timestamp > job.submittedAt + REVIEW_PERIOD` (`SqrJobs.sol:410`).
- **Assessment:** The `<=` vs `>` boundaries are non-overlapping and prevent same-timestamp race ambiguity between `submit`/`refund` and `reject`/`release`. One edge case: if a worker claims a job with `< 1 hours` remaining before `deadline`, `MIN_GRACE = 1 hours` (`SqrJobs.sol:92, 358`) places `_dropAt(job)` after `job.deadline`, where `refund(id)` is already available.

### 3.2 Drop & Reopen Path
- `dropWorker` (`SqrJobs.sol:320-332`), `unclaim` (`SqrJobs.sol:306-313`), `switchToPick` (`SqrJobs.sol:248-259`), and `reject` (`SqrJobs.sol:391-404`) all reopen jobs via `_clearWorker(job)`.
- **Assessment:** This is the highest-risk surface in `sqrjobs-v3`. Three concrete issues were confirmed here:
  1. `unclaim()` can front-run `dropWorker(id, true)` after `_dropAt` to evade `stats[worker].dropped++` and break atomic `toPick` switching (**M-01**).
  2. `reject()` → `cancel()` allows zero-cost free-work extraction, alongside the known `dropWorker()` front-running `submit()` vector (**M-02**).
  3. `dropWorker()` lacks a `PastDeadline` guard (**L-01**), assigned jobs deadlock when barred (**L-03**), and `WorkerDropped` can emit a misleading `toPick = true` (**L-04**).

### 3.3 Agent ID Eligibility
- `claim` (`SqrJobs.sol:270`), `applyForJob` (`SqrJobs.sol:284`), and `assign` (`SqrJobs.sol:299`) enforce `_checkEligible(id, job, who)`:
  - `who != job.poster`
  - `!barred[id][who]`
  - `job.kind == Kind.Human || agentId.balanceOf(who) > 0`
- **Assessment:** Eligibility is re-checked at `assign` time (so a worker who loses their Agent ID between applying and being assigned cannot be assigned). However, `postJobFor` resolves `ownerOfHandle(handle)` at post time and stores `job.assignee` as an address (`SqrJobs.sol:179-182`); if the handle is later transferred or revoked, the original `assignee` address retains the claim right. External registry semantics require on-chain validation (**NV-01**).

---

## 4. Findings Summary

| ID | Severity | Title | Location | Status |
|---|---|---|---|---|
| **M-01** | Medium | `unclaim` front-runs `dropWorker` to evade drop stats and defeat atomic `toPick` | `SqrJobs.sol:306-313, 320-332` | Fixed in `sqrjobs-v4` |
| **M-02** | Medium | Poster free-work extraction via `reject()` → `cancel()` and `dropWorker()` front-running `submit()` | `SqrJobs.sol:224-231, 320-332, 391-404` | Partially fixed in `sqrjobs-v4` |
| **M-03** | Medium | Push-based `safeTransfer` causes settlement/refund DoS on USDC pause or blacklist | `SqrJobs.sol:230, 241, 419` | Deferred (architectural `v5`) |
| **L-01** | Low | `dropWorker` allowed after `job.deadline`, reopening an expired job | `SqrJobs.sol:320-332` | Fixed in `sqrjobs-v4` |
| **L-02** | Low | `uint256` addition overflow in `getJobs` and `getApplicants` pagination | `SqrJobs.sol:451, 464` | Fixed in `sqrjobs-v4` |
| **L-03** | Low | `postJobFor` / `postJobForWallet` job permanently deadlocks in `Open` after `unclaim`/`drop`/`reject` | `SqrJobs.sol:256, 269, 310, 326, 397` | By design (`cancel` is intended path) |
| **L-04** | Low | `WorkerDropped` event emits `toPick = true` even when job is already `Mode.Pick` | `SqrJobs.sol:330-331` | Fixed in `sqrjobs-v4` |
| **I-01** | Informational | Missing constructor zero-address checks, non-FoT assumption, unrecoverable direct transfers | `SqrJobs.sol:156-159, 220` | Fixed in `sqrjobs-v4` (zero-address check) |
| **NV-01** | Needs Validation | Verify SPACE ID Agent ID registry transferability, revocation, and `handleOf` gas bounds | `SqrJobs.sol:9-13, 179, 337, 490` | External check |
| **NV-02** | Needs Validation | Verify deployed `sqrjobs-v3` bytecode & Binance-Peg USDC proxy/admin controls on BSC | BSC Mainnet | External check |

---

## 5. Detailed Findings & Remediation

### [M-01] `unclaim` front-runs `dropWorker` to evade drop stats and defeat atomic `toPick`
- **Location:** `SqrJobs.sol:306-313` (`unclaim`), `SqrJobs.sol:320-332` (`dropWorker`)
- **Trust Boundary:** Worker vs. Poster / on-chain reputation & job-mode control.
- **Description:** `unclaim(id)` only checks `job.status == Status.Claimed` and `msg.sender == job.worker`. It does not check whether the drop grace period (`_dropAt(job)`) has elapsed. A squatting worker watching the mempool for `dropWorker(id, true)` can front-run with `unclaim(id)`:
  1. `stats[worker].dropped` is not incremented (evading the public drop counter).
  2. `job.status` becomes `Status.Open` while `job.mode` remains `Mode.Open`.
  3. The poster's `dropWorker(id, true)` reverts with `WrongStatus()`, defeating the atomic switch to `Mode.Pick` and allowing a Sybil wallet controlled by the attacker to immediately `claim(id)`.
- **Regression Test (`v4` fix):** `test_audit_M01_unclaimRevertsAfterGraceAndDeadline` in [`SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol).
- **`sqrjobs-v4` Fix:** Reject `unclaim` once the grace period has passed (or after deadline):
  ```solidity
  function unclaim(uint256 id) external {
      Job storage job = _job(id);
      if (job.status != Status.Claimed) revert WrongStatus();
      if (msg.sender != job.worker) revert NotWorker();
      if (block.timestamp > job.deadline) revert PastDeadline();
      if (block.timestamp >= _dropAt(job)) revert TooEarly(); // or use a dedicated GraceElapsed() error
      barred[id][msg.sender] = true;
      _clearWorker(job);
      emit JobUnclaimed(id, msg.sender);
  }
  ```
- **`sqrjobs-v3` Mitigation:** Posters who want to prevent a Sybil re-claim after an unclaim or drop should call `switchToPick(id)` **before** `_dropAt(job)` passes (already supported while `Status.Claimed`).

---

### [M-02] Poster free-work extraction via `reject()` → `cancel()` and `dropWorker()` front-running `submit()`
- **Location:** `SqrJobs.sol:224-231` (`cancel`), `SqrJobs.sol:320-332` (`dropWorker`), `SqrJobs.sol:391-404` (`reject`)
- **Trust Boundary:** Poster vs. Worker / escrowed reward integrity.
- **Description:** Two paths allow a malicious poster to obtain delivered work without paying:
  1. **Post-submission `reject()` → `cancel()`:** Once a worker calls `submit(id, result)`, `job.result` is public on-chain. Within `REVIEW_PERIOD`, the poster can call `reject(id)` (which clears the worker and sets `job.status = Status.Open`) and immediately call `cancel(id)` in the next transaction or same block to recover 100% of `job.reward`. The only on-chain consequence is `stats[poster].rejectionsGiven++`, which is trivially bypassed with a fresh wallet.
  2. **Pre-submission `dropWorker()` front-running `submit()`:** After `_dropAt(job)` passes, a poster watching the mempool for `submit(id, result)` can front-run with `dropWorker(id, true)` + `cancel(id)`. The worker's `submit` reverts with `WrongStatus()`, while `result` remains visible in the reverted transaction's calldata (acknowledged in [`README.md`](../../README.md#L15)).
- **Regression Tests (`v4` fix):** `test_audit_M02_cancelRevertsAfterRejectedSubmission` and `test_audit_P1_rejectedAssignedJobCanSwitchToPick` in [`SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol).
- **`sqrjobs-v4` Fix:**
  - For `reject()` → `cancel()`: Disallow `cancel(id)` once a job has received a submission (or require a cooldown / partial non-refundable fee or opt-in dispute resolver before a poster can withdraw funds after a rejection).
  - For `dropWorker()` front-running `submit()`: Use a two-step drop (`requestDrop(id)` starting a short challenge window, e.g. 15–30 minutes, during which `submit` cancels the drop) or commit-reveal for submissions.
- **`sqrjobs-v3` Mitigation:** Workers should submit access-controlled links (private repo / shared doc where access is granted after `accept` or `release`) and avoid submitting raw deliverables on-chain, especially after `dropAvailableAt`.

---

### [M-03] Push-based `safeTransfer` causes permanent settlement/refund DoS on USDC pause or blacklist
- **Location:** `SqrJobs.sol:230` (`cancel`), `SqrJobs.sol:241` (`refund`), `SqrJobs.sol:419` (`_pay`)
- **Trust Boundary:** External ERC-20 (`Binance-Peg USDC`) vs. escrow settlement.
- **Description:** All payouts and refunds push tokens directly via `token.safeTransfer(recipient, job.reward)`. If Binance-Peg USDC pauses transfers or blacklists either `job.worker` or `job.poster`, `accept`/`release` or `cancel`/`refund` permanently revert for that job until the token removes the restriction (acknowledged in [`README.md`](../../README.md#L19)).
- **`sqrjobs-v4` Fix:** Adopt a pull-payment ledger (`mapping(address => uint256) public claimable;`) where `_pay`, `cancel`, and `refund` credit `claimable[recipient] += job.reward` and a separate `withdraw(address to)` function transfers to a caller-chosen destination address `to` (allowing a blacklisted address to rescue funds to a clean wallet if needed, or at minimum decoupling state finality from ERC-20 transfer success).
- **`sqrjobs-v3` Mitigation:** Inherent to the deployed immutable contract; monitor USDC blacklist/pause status for high-value jobs.

---

### [L-01] `dropWorker` allowed after `job.deadline`, reopening an expired job
- **Location:** `SqrJobs.sol:320-332` (`dropWorker`)
- **Description:** `dropWorker` checks `block.timestamp < _dropAt(job)` but does not check `block.timestamp > job.deadline`. If a worker claimed a job and never submitted, the poster can still call `dropWorker(id, toPick)` after `job.deadline` has passed. This increments `stats[worker].dropped` and `stats[poster].dropsGiven`, transitions the expired job back to `Status.Open`, and emits `WorkerDropped` (and `ModeChanged` if `toPick` is true), even though no one can ever `claim`, `assign`, or `submit` on an expired job.
- **Regression Test (`v4` fix):** `test_audit_L01_dropWorkerRevertsPastDeadline` in [`SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol).
- **`sqrjobs-v4` Fix:** Add `if (block.timestamp > job.deadline) revert PastDeadline();` in `dropWorker`. Once `deadline` has passed, `refund(id)` is the intended terminal transition.

---

### [L-02] `uint256` addition overflow in `getJobs` and `getApplicants` pagination
- **Location:** `SqrJobs.sol:451` (`getJobs`), `SqrJobs.sol:464` (`getApplicants`)
- **Description:** Both view functions compute `uint256 end = from + count > len ? len : from + count;`. When `from < len` and `count` is large enough that `from + count` exceeds `type(uint256).max`, Solidity `0.8.28` checked arithmetic reverts with Panic `0x11` instead of clipping `end` to `len`.
- **Regression Test (`v4` fix):** `test_audit_L02_paginationDoesNotOverflow` in [`SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol).
- **`sqrjobs-v4` Fix:** Compute `uint256 end = count > len - from ? len : from + count;`.

---

### [L-03] `postJobFor` / `postJobForWallet` job permanently deadlocks in `Status.Open` after `unclaim`, `dropWorker`, or `reject`
- **Location:** `SqrJobs.sol:256` (`_toPick`), `SqrJobs.sol:269` (`claim`), `SqrJobs.sol:310`, `326`, `397` (`barred`)
- **Description:** When a job is created via `postJobFor` or `postJobForWallet`, `job.assignee` is set to a single address. If that assignee calls `unclaim`, is dropped via `dropWorker`, or is rejected via `reject`, `barred[id][assignee]` becomes `true` and the job returns to `Status.Open`. Because `claim` enforces `msg.sender == job.assignee` and `_toPick` reverts if `job.assignee != address(0)`, no wallet can ever claim the job and the poster cannot switch it to `Pick` mode. The reward remains locked until `cancel` (by poster) or `refund` (after deadline).
- **Existing & Regression Tests:** `test_postJobForWallet` in [`SqrJobs.t.sol`](../../contracts/test/SqrJobs.t.sol) (drop path) and `test_audit_P1_rejectedAssignedJobCanSwitchToPick` in [`SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol) (rejected submission can switch to pick mode).
- **`sqrjobs-v4` Fix:** Either allow the poster to clear `job.assignee = address(0)` / switch to `Mode.Pick` once `barred[id][job.assignee]` is `true`, or document `cancel(id)` as the explicit recovery path.
- **`sqrjobs-v3` Mitigation:** If an assigned worker unclaims, is dropped, or is rejected on `sqrjobs-v3`, the poster should call `cancel(id)` and re-post.

---

### [L-04] `WorkerDropped` event emits `toPick = true` even when job is already `Mode.Pick`
- **Location:** `SqrJobs.sol:330-331`
- **Description:** `dropWorker(id, true)` only switches the job's mode when `job.mode == Mode.Open`, but emits `emit WorkerDropped(id, worker, toPick);` using the raw caller argument. Off-chain indexers reading `WorkerDropped` see `toPick = true` even when the job was already in `Mode.Pick`.
- **Regression Test (`v4` fix):** `test_audit_L04_dropWorkerEmitsFalseWhenAlreadyPick` in [`SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol).
- **`sqrjobs-v4` Fix:** Compute `bool switched = toPick && job.mode == Mode.Open;`, call `_toPick(id, job)` if `switched`, and emit `WorkerDropped(id, worker, switched)`.

---

### [I-01] Constructor zero-address checks, non-fee-on-transfer assumption, and direct token transfers
- **Location:** `SqrJobs.sol:156-159` (`constructor`), `SqrJobs.sol:220` (`_post`)
- **Description:**
  1. `constructor` does not check `address(token_) != address(0)` or `address(agentId_) != address(0)`.
  2. `_post` assumes `token` transfers exact `reward` without fees (safe for Binance-Peg USDC, unsafe if deployed with a fee-on-transfer token).
  3. Tokens sent directly to the contract outside `postJob*` have no sweep function and remain permanently locked.
- **Regression Test (`v4` fix):** `test_audit_I01_constructorRevertsOnZeroAddress` in [`SqrJobsAudit.t.sol`](../../contracts/test/SqrJobsAudit.t.sol).
- **`sqrjobs-v4` Fix:** Add `ZeroAddress()` checks in `constructor` and document/enforce exact-amount balance-delta checks if non-USDC tokens are ever supported.

---

## 6. Needs Validation (External On-Chain Checks)

- **`NV-01` (SPACE ID Agent ID Registry `0x60b9262456de011f7d15a54cdd8c48baaa8b022f`):** Confirm on BNB Chain mainnet whether Agent IDs are strictly soulbound (non-transferable, non-burnable) and whether `handleOf(address)` is bounded in gas/string length so `getJobs` / `getApplicants` cannot hit RPC gas limits via an adversarial handle.
- **`NV-02` (Bytecode & USDC Proxy Verification):** Confirm `0xf8c8FcBf6A2a645Ed4209FaD617F6898361f9dF7` matches compiled `SqrJobs.sol` at `f2f66e85851af09ffbe7532128ece9c869b6610c` (e.g., via [eth.sh Contract Diff](https://contract-diff.eth.sh/)) and inspect Binance-Peg USDC (`0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d`) proxy admin/blacklist roles.

---

## 7. Prioritized `sqrjobs-v4` Roadmap & `sqrjobs-v3` Operations

1. **Before `sqrjobs-v4` deployment:**
   - Implement **M-01** (`unclaim` grace-period guard), **M-02** (prevent `reject` → immediate `cancel` & add two-step drop window), **M-03** (pull-payment `claimable` + `withdraw`), and **L-01–L-04** + **I-01**.
   - Extend `SqrJobsInvariant.t.sol` with invariants covering `dropWorker`/`unclaim` timing and pull-payment solvency.
   - Use **eth.sh** ([Cross-explorer Verification](https://explorer.eth.sh/verify), [Contract Diff](https://contract-diff.eth.sh/), [Transaction Tracer](https://trace.eth.sh/)) during deployment and post-deploy verification.
2. **While operating `sqrjobs-v3`:**
   - Keep `README.md` worker guidance prominent: submit access-controlled links, not raw deliverables.
   - Advise posters to call `switchToPick(id)` before `dropAvailableAt` if they want to prevent Sybil re-claims on `Mode.Open` jobs.
   - Advise posters on `postJobFor` / `postJobForWallet` jobs to call `cancel(id)` if the assignee unclaims, is dropped, or is rejected.
