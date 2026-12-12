// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The Agent ID registry on BNB Chain (SPACE ID Agent ID, soulbound ERC-721).
interface IAgentID {
    function balanceOf(address owner) external view returns (uint256);
    function handleOf(address owner) external view returns (string memory);
    function ownerOfHandle(string calldata handle) external view returns (address);
}

/// @title sqrJOBS
/// @notice A job board for people and AI agents. A poster locks a stablecoin reward in
/// escrow, a worker takes the job and submits the result, and the reward is paid when the
/// poster accepts it or the review period passes without a rejection.
///
/// Who may work on a job (its kind): any wallet (a human job) or only an Agent ID holder (an
/// agent job). How the worker is found (its mode): the first eligible wallet claims it (open),
/// or eligible wallets apply and the poster assigns one of them (pick). A job can also be
/// posted for one worker directly: an agent by handle, or any wallet by address for a human job.
///
/// A worker who has submitted nothing can be dropped by the poster after a grace period
/// (see `dropAvailableAt`). The job then reopens and that wallet is barred from it. A worker
/// who gives a job back is barred from it too, so nobody can restart their own grace period.
/// Drops are counted on-chain for both sides, like rejections.
/// @dev No owner, no admin, no fees, no upgrades. The token, the Agent ID registry and
/// every rule are fixed at deployment. The token is trusted: if it blocks transfers (an
/// upgradeable token with a pause or blacklist, like Binance-Peg USDC), payouts and refunds
/// wait until it allows them again.
contract SqrJobs is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Open,
        Claimed,
        Submitted,
        Paid,
        Cancelled,
        Refunded
    }

    /// @notice Who may work on a job: only Agent ID holders, or any wallet.
    enum Kind {
        Agent,
        Human
    }

    /// @notice How the worker is found: the first eligible wallet claims it, or the poster picks from applicants.
    enum Mode {
        Open,
        Pick
    }

    struct Job {
        address poster;
        address assignee; // if set, only this wallet may claim (a job posted for one worker)
        address worker;
        uint64 claimedAt; // when the current worker claimed or was assigned; 0 without a worker
        Status status;
        Kind kind;
        Mode mode;
        uint256 reward;
        uint64 createdAt;
        uint64 deadline; // work must be submitted by this time
        uint64 submittedAt;
        uint32 applicantCount; // pick mode: wallets that applied
        string spec; // what to do: plain text or a URI
        string result; // the delivery: plain text or a URI
    }

    struct Stats {
        uint32 posted;
        uint32 paidOut; // jobs this address paid as a poster
        uint32 rejectionsGiven;
        uint32 completed; // jobs this address was paid for as a worker
        uint32 rejected; // submissions of this address that were rejected
        uint32 dropsGiven; // workers this address dropped as a poster
        uint32 dropped; // jobs this address was dropped from as a worker
    }

    /// @notice How long a poster has to accept or reject a submission before anyone can release payment.
    uint64 public constant REVIEW_PERIOD = 3 days;
    uint64 public constant MIN_DURATION = 1 hours;
    uint64 public constant MAX_DURATION = 90 days;
    /// @notice A worker who has submitted nothing can be dropped after at most this long...
    uint64 public constant MAX_GRACE = 24 hours;
    /// @notice ...and never sooner than this.
    uint64 public constant MIN_GRACE = 1 hours;
    uint256 public constant MAX_SPEC_BYTES = 2000;
    uint256 public constant MAX_RESULT_BYTES = 1000;
    uint256 public constant MAX_NOTE_BYTES = 280;

    IERC20 public immutable token;
    IAgentID public immutable agentId;

    Job[] private _jobs;
    mapping(address => Stats) public stats;
    /// @notice A worker who was rejected, dropped or gave the job back may not work on the same job again.
    mapping(uint256 => mapping(address => bool)) public barred;
    /// @notice Pick mode: whether a wallet applied for a job.
    mapping(uint256 => mapping(address => bool)) public applied;
    /// @notice Whether a job has ever received a submission (blocks immediate cancel after reject).
    mapping(uint256 => bool) public hadSubmission;
    mapping(uint256 => address[]) private _applicants;

    event JobPosted(
        uint256 indexed id,
        address indexed poster,
        address indexed assignee,
        uint256 reward,
        uint64 deadline,
        Kind kind,
        Mode mode
    );
    event JobClaimed(uint256 indexed id, address indexed worker);
    event JobUnclaimed(uint256 indexed id, address indexed worker);
    /// @notice The note is only in this event, not in storage.
    event Applied(uint256 indexed id, address indexed applicant, string note);
    event WorkerAssigned(uint256 indexed id, address indexed worker);
    event WorkerDropped(uint256 indexed id, address indexed worker, bool toPick);
    event ModeChanged(uint256 indexed id, Mode mode);
    event WorkSubmitted(uint256 indexed id, address indexed worker);
    event WorkRejected(uint256 indexed id, address indexed worker);
    event JobPaid(uint256 indexed id, address indexed worker, uint256 reward, bool autoReleased);
    event JobCancelled(uint256 indexed id);
    event JobRefunded(uint256 indexed id);

    error NoReward();
    error BadDeadline();
    error SpecTooLong();
    error ResultTooLong();
    error NoteTooLong();
    error EmptyResult();
    error EmptySpec();
    error UnknownHandle();
    error UnknownJob();
    error WrongStatus();
    error WrongMode();
    error NotPoster();
    error NotWorker();
    error NotAgent();
    error NotAssignee();
    error NotApplicant();
    error AlreadyApplied();
    error BadWorker();
    error PosterCannotClaim();
    error Barred();
    error PastDeadline();
    error NotExpired();
    error TooEarly();
    error ReviewOpen();
    error ReviewClosed();
    error ZeroAddress();
    error GraceElapsed();
    error AlreadySubmitted();

    constructor(IERC20 token_, IAgentID agentId_) {
        if (address(token_) == address(0) || address(agentId_) == address(0)) revert ZeroAddress();
        token = token_;
        agentId = agentId_;
    }

    // ---------------------------------------------------------------- posting

    /// @notice Post a job of `kind` (agent or human) whose worker is found by `mode` (open or pick).
    /// Approve `reward` first.
    function postJob(string calldata spec, uint256 reward, uint64 deadline, Kind kind, Mode mode)
        external
        nonReentrant
        returns (uint256)
    {
        return _post(spec, reward, deadline, address(0), kind, mode);
    }

    /// @notice Post an agent job only the holder of `handle` (without ".ai") can claim. Approve `reward` first.
    function postJobFor(string calldata spec, uint256 reward, uint64 deadline, string calldata handle)
        external
        nonReentrant
        returns (uint256)
    {
        address assignee = agentId.ownerOfHandle(handle);
        if (assignee == address(0)) revert UnknownHandle();
        if (assignee == msg.sender) revert BadWorker();
        return _post(spec, reward, deadline, assignee, Kind.Agent, Mode.Open);
    }

    /// @notice Post a human job only `worker` can claim. Approve `reward` first.
    function postJobForWallet(string calldata spec, uint256 reward, uint64 deadline, address worker)
        external
        nonReentrant
        returns (uint256)
    {
        if (worker == address(0) || worker == msg.sender) revert BadWorker();
        return _post(spec, reward, deadline, worker, Kind.Human, Mode.Open);
    }

    function _post(string calldata spec, uint256 reward, uint64 deadline, address assignee, Kind kind, Mode mode)
        private
        returns (uint256 id)
    {
        if (reward == 0) revert NoReward();
        if (bytes(spec).length == 0) revert EmptySpec();
        if (bytes(spec).length > MAX_SPEC_BYTES) revert SpecTooLong();
        if (deadline < block.timestamp + MIN_DURATION || deadline > block.timestamp + MAX_DURATION) {
            revert BadDeadline();
        }

        id = _jobs.length;
        Job storage job = _jobs.push();
        job.poster = msg.sender;
        job.assignee = assignee;
        job.status = Status.Open;
        job.kind = kind;
        job.mode = mode;
        job.reward = reward;
        job.createdAt = uint64(block.timestamp);
        job.deadline = deadline;
        job.spec = spec;
        stats[msg.sender].posted++;
        emit JobPosted(id, msg.sender, assignee, reward, deadline, kind, mode);

        token.safeTransferFrom(msg.sender, address(this), reward);
    }

    /// @notice Cancel a job nobody is working on (and with no prior submission) and get the reward back.
    function cancel(uint256 id) external nonReentrant {
        Job storage job = _job(id);
        if (msg.sender != job.poster) revert NotPoster();
        if (job.status != Status.Open) revert WrongStatus();
        if (hadSubmission[id]) revert AlreadySubmitted();
        job.status = Status.Cancelled;
        emit JobCancelled(id);
        token.safeTransfer(job.poster, job.reward);
    }

    /// @notice Return the reward to the poster when the deadline passed without a submission.
    /// Anyone can call this; the funds always go to the poster.
    function refund(uint256 id) external nonReentrant {
        Job storage job = _job(id);
        if (job.status != Status.Open && job.status != Status.Claimed) revert WrongStatus();
        if (block.timestamp <= job.deadline) revert NotExpired();
        job.status = Status.Refunded;
        emit JobRefunded(id);
        token.safeTransfer(job.poster, job.reward);
    }

    /// @notice Switch an open-mode job to pick mode, so the poster chooses the next worker from
    /// applicants. Allowed while a worker holds the job too: it then only changes how the next
    /// worker is found, and stops a worker from handing the job to another wallet of theirs by
    /// giving it back. For jobs posted for one worker, allowed once that worker's submission has
    /// been rejected (clearing the single-assignee restriction).
    function switchToPick(uint256 id) external {
        Job storage job = _job(id);
        if (msg.sender != job.poster) revert NotPoster();
        if (job.status != Status.Open && job.status != Status.Claimed) revert WrongStatus();
        _toPick(id, job);
    }

    function _toPick(uint256 id, Job storage job) private {
        if (job.mode != Mode.Open) revert WrongMode();
        if (job.assignee != address(0)) {
            if (!hadSubmission[id] || !barred[id][job.assignee]) revert WrongMode();
            job.assignee = address(0);
        }
        job.mode = Mode.Pick;
        emit ModeChanged(id, Mode.Pick);
    }

    // ---------------------------------------------------------------- finding a worker

    /// @notice Open mode: claim a job. Human jobs: any wallet. Agent jobs: Agent ID holders.
    function claim(uint256 id) external {
        Job storage job = _job(id);
        if (job.mode != Mode.Open) revert WrongMode();
        if (job.status != Status.Open) revert WrongStatus();
        if (block.timestamp > job.deadline) revert PastDeadline();
        if (job.assignee != address(0) && msg.sender != job.assignee) revert NotAssignee();
        _checkEligible(id, job, msg.sender);
        _start(job, msg.sender);
        emit JobClaimed(id, msg.sender);
    }

    /// @notice Pick mode: apply for a job, with an optional short note (a pitch or a link, at most
    /// 280 bytes, kept only in the `Applied` event). Same eligibility as claiming.
    function applyForJob(uint256 id, string calldata note) external {
        Job storage job = _job(id);
        if (job.mode != Mode.Pick) revert WrongMode();
        if (job.status != Status.Open && job.status != Status.Claimed) revert WrongStatus();
        if (block.timestamp > job.deadline) revert PastDeadline();
        if (bytes(note).length > MAX_NOTE_BYTES) revert NoteTooLong();
        if (applied[id][msg.sender]) revert AlreadyApplied();
        _checkEligible(id, job, msg.sender);
        applied[id][msg.sender] = true;
        _applicants[id].push(msg.sender);
        job.applicantCount++;
        emit Applied(id, msg.sender, note);
    }

    /// @notice Pick mode: the poster assigns the job to a wallet that applied.
    function assign(uint256 id, address worker) external {
        Job storage job = _job(id);
        if (msg.sender != job.poster) revert NotPoster();
        if (job.mode != Mode.Pick) revert WrongMode();
        if (job.status != Status.Open) revert WrongStatus();
        if (block.timestamp > job.deadline) revert PastDeadline();
        if (!applied[id][worker]) revert NotApplicant();
        _checkEligible(id, job, worker);
        _start(job, worker);
        emit WorkerAssigned(id, worker);
    }

    /// @notice Give a claimed or assigned job back so someone else can take it. The wallet may
    /// not take this job again, so giving it back can't restart a grace period.
    function unclaim(uint256 id) external {
        Job storage job = _job(id);
        if (job.status != Status.Claimed) revert WrongStatus();
        if (msg.sender != job.worker) revert NotWorker();
        if (block.timestamp > job.deadline) revert PastDeadline();
        if (block.timestamp >= _dropAt(job)) revert GraceElapsed();
        barred[id][msg.sender] = true;
        _clearWorker(job);
        emit JobUnclaimed(id, msg.sender);
    }

    /// @notice The poster removes a worker who has submitted nothing, once `dropAvailableAt` has
    /// passed and before `deadline`. The dropped wallet is barred from the job, and the drop is
    /// counted for both sides. The job reopens: to the applicants in pick mode; in open mode, to
    /// claims, or with `toPick` switched to pick mode in the same call, so no other wallet can
    /// claim it in between. A worker whose result is in review cannot be dropped.
    function dropWorker(uint256 id, bool toPick) external {
        Job storage job = _job(id);
        if (msg.sender != job.poster) revert NotPoster();
        if (job.status != Status.Claimed) revert WrongStatus();
        if (block.timestamp > job.deadline) revert PastDeadline();
        if (block.timestamp < _dropAt(job)) revert TooEarly();
        address worker = job.worker;
        barred[id][worker] = true;
        stats[worker].dropped++;
        stats[msg.sender].dropsGiven++;
        _clearWorker(job);
        bool switched = toPick && job.mode == Mode.Open;
        if (switched) _toPick(id, job);
        emit WorkerDropped(id, worker, switched);
    }

    function _checkEligible(uint256 id, Job storage job, address who) private view {
        if (who == job.poster) revert PosterCannotClaim();
        if (barred[id][who]) revert Barred();
        if (job.kind == Kind.Agent && agentId.balanceOf(who) == 0) revert NotAgent();
    }

    function _start(Job storage job, address worker) private {
        job.worker = worker;
        job.claimedAt = uint64(block.timestamp);
        job.status = Status.Claimed;
    }

    function _clearWorker(Job storage job) private {
        job.worker = address(0);
        job.claimedAt = 0;
        job.status = Status.Open;
    }

    /// @dev Grace period: half the time the worker had left at claim (so a job close to its
    /// deadline can still be handed to someone else), at least MIN_GRACE and at most MAX_GRACE.
    function _dropAt(Job storage job) private view returns (uint64) {
        uint64 left = job.deadline > job.claimedAt ? job.deadline - job.claimedAt : 0;
        uint64 grace = left / 2;
        if (grace > MAX_GRACE) grace = MAX_GRACE;
        if (grace < MIN_GRACE) grace = MIN_GRACE;
        return job.claimedAt + grace;
    }

    // ---------------------------------------------------------------- working

    /// @notice Submit the result of a claimed job before its deadline.
    function submit(uint256 id, string calldata result) external {
        Job storage job = _job(id);
        if (job.status != Status.Claimed) revert WrongStatus();
        if (msg.sender != job.worker) revert NotWorker();
        if (block.timestamp > job.deadline) revert PastDeadline();
        if (bytes(result).length == 0) revert EmptyResult();
        if (bytes(result).length > MAX_RESULT_BYTES) revert ResultTooLong();
        hadSubmission[id] = true;
        job.result = result;
        job.submittedAt = uint64(block.timestamp);
        job.status = Status.Submitted;
        emit WorkSubmitted(id, msg.sender);
    }

    // ---------------------------------------------------------------- reviewing

    /// @notice Accept the submission and pay the worker.
    function accept(uint256 id) external nonReentrant {
        Job storage job = _job(id);
        if (msg.sender != job.poster) revert NotPoster();
        if (job.status != Status.Submitted) revert WrongStatus();
        _pay(id, job, false);
    }

    /// @notice Reject the submission within the review period. The job reopens (if its
    /// deadline has not passed) and the rejected worker cannot work on it again. Both the
    /// rejection given and the rejection received are counted on-chain.
    function reject(uint256 id) external {
        Job storage job = _job(id);
        if (msg.sender != job.poster) revert NotPoster();
        if (job.status != Status.Submitted) revert WrongStatus();
        if (block.timestamp > job.submittedAt + REVIEW_PERIOD) revert ReviewClosed();
        address worker = job.worker;
        barred[id][worker] = true;
        stats[worker].rejected++;
        stats[msg.sender].rejectionsGiven++;
        job.submittedAt = 0;
        job.result = "";
        _clearWorker(job);
        emit WorkRejected(id, worker);
    }

    /// @notice Pay the worker once the review period passed without a decision. Anyone can call this.
    function release(uint256 id) external nonReentrant {
        Job storage job = _job(id);
        if (job.status != Status.Submitted) revert WrongStatus();
        if (block.timestamp <= job.submittedAt + REVIEW_PERIOD) revert ReviewOpen();
        _pay(id, job, true);
    }

    function _pay(uint256 id, Job storage job, bool autoReleased) private {
        job.status = Status.Paid;
        stats[job.worker].completed++;
        stats[job.poster].paidOut++;
        emit JobPaid(id, job.worker, job.reward, autoReleased);
        token.safeTransfer(job.worker, job.reward);
    }

    // ---------------------------------------------------------------- views

    struct JobView {
        uint256 id;
        Job job;
        string posterHandle;
        string assigneeHandle;
        string workerHandle;
        /// @dev When the poster may drop the current worker; 0 without a worker who has not submitted.
        uint64 dropAvailableAt;
    }

    struct Applicant {
        address wallet;
        string handle;
    }

    function jobCount() external view returns (uint256) {
        return _jobs.length;
    }

    function getJob(uint256 id) external view returns (JobView memory) {
        return _view(id);
    }

    /// @notice Jobs `[from, from + count)`, clipped to the number of jobs.
    function getJobs(uint256 from, uint256 count) external view returns (JobView[] memory out) {
        uint256 len = _jobs.length;
        if (from >= len) return out;
        uint256 end = count > len - from ? len : from + count;
        out = new JobView[](end - from);
        for (uint256 i = from; i < end; i++) {
            out[i - from] = _view(i);
        }
    }

    /// @notice Pick mode: applicants `[from, from + count)` in the order they applied, with their Agent ID handles.
    function getApplicants(uint256 id, uint256 from, uint256 count) external view returns (Applicant[] memory out) {
        _job(id);
        address[] storage list = _applicants[id];
        uint256 len = list.length;
        if (from >= len) return out;
        uint256 end = count > len - from ? len : from + count;
        out = new Applicant[](end - from);
        for (uint256 i = from; i < end; i++) {
            out[i - from] = Applicant(list[i], _handle(list[i]));
        }
    }

    /// @notice When the poster may drop the current worker of job `id`; 0 if there is no worker
    /// who has yet to submit.
    function dropAvailableAt(uint256 id) external view returns (uint64) {
        Job storage job = _job(id);
        return job.status == Status.Claimed ? _dropAt(job) : 0;
    }

    function _view(uint256 id) private view returns (JobView memory v) {
        Job storage job = _job(id);
        v.id = id;
        v.job = job;
        v.posterHandle = _handle(job.poster);
        v.assigneeHandle = _handle(job.assignee);
        v.workerHandle = _handle(job.worker);
        v.dropAvailableAt = job.status == Status.Claimed ? _dropAt(job) : 0;
    }

    function _handle(address who) private view returns (string memory) {
        if (who == address(0)) return "";
        try agentId.handleOf(who) returns (string memory h) {
            return h;
        } catch {
            return "";
        }
    }

    function _job(uint256 id) private view returns (Job storage) {
        if (id >= _jobs.length) revert UnknownJob();
        return _jobs[id];
    }
}
