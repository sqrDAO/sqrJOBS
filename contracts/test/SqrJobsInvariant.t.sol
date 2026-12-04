// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SqrJobs, IAgentID} from "../contracts/SqrJobs.sol";
import {MockUSDC, MockAgentID} from "../contracts/mocks/Mocks.sol";

/// Drives random sequences of every state change. Each call picks its actor and job from the
/// fuzzed inputs and returns early instead of reverting when the call isn't allowed, so the
/// fuzzer spends its runs on real transitions.
contract JobsHandler is Test {
    SqrJobs public jobs;
    MockUSDC public usdc;
    address[4] public actors; // 0 and 1 have Agent IDs, 2 and 3 don't
    uint256 public calls;

    constructor(SqrJobs jobs_, MockUSDC usdc_, address[4] memory actors_) {
        jobs = jobs_;
        usdc = usdc_;
        actors = actors_;
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _id(uint256 seed) internal view returns (bool ok, uint256 id) {
        uint256 n = jobs.jobCount();
        if (n == 0) return (false, 0);
        return (true, seed % n);
    }

    function _try(address who, bytes memory data) internal {
        vm.prank(who);
        (bool ok,) = address(jobs).call(data);
        if (ok) calls++;
    }

    function post(uint256 actorSeed, uint96 reward, uint32 duration, bool human, bool pick) public {
        address who = _actor(actorSeed);
        reward = uint96(bound(reward, 1, 100e18));
        uint64 deadline = uint64(block.timestamp + bound(duration, 1 hours, 30 days));
        _try(
            who,
            abi.encodeCall(
                SqrJobs.postJob,
                ("spec", reward, deadline, human ? SqrJobs.Kind.Human : SqrJobs.Kind.Agent, pick ? SqrJobs.Mode.Pick : SqrJobs.Mode.Open)
            )
        );
    }

    function claim(uint256 actorSeed, uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(_actor(actorSeed), abi.encodeCall(SqrJobs.claim, (id)));
    }

    function unclaim(uint256 actorSeed, uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(_actor(actorSeed), abi.encodeCall(SqrJobs.unclaim, (id)));
    }

    function applyForJob(uint256 actorSeed, uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(_actor(actorSeed), abi.encodeCall(SqrJobs.applyForJob, (id, "hi")));
    }

    function assign(uint256 idSeed, uint256 workerSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(jobs.getJob(id).job.poster, abi.encodeCall(SqrJobs.assign, (id, _actor(workerSeed))));
    }

    function drop(uint256 idSeed, bool toPick) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(jobs.getJob(id).job.poster, abi.encodeCall(SqrJobs.dropWorker, (id, toPick)));
    }

    function switchToPick(uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(jobs.getJob(id).job.poster, abi.encodeCall(SqrJobs.switchToPick, (id)));
    }

    function submit(uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (!ok) return;
        address worker = jobs.getJob(id).job.worker;
        if (worker != address(0)) _try(worker, abi.encodeCall(SqrJobs.submit, (id, "result")));
    }

    function reject(uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(jobs.getJob(id).job.poster, abi.encodeCall(SqrJobs.reject, (id)));
    }

    function accept(uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(jobs.getJob(id).job.poster, abi.encodeCall(SqrJobs.accept, (id)));
    }

    function release(uint256 actorSeed, uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(_actor(actorSeed), abi.encodeCall(SqrJobs.release, (id)));
    }

    function cancel(uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(jobs.getJob(id).job.poster, abi.encodeCall(SqrJobs.cancel, (id)));
    }

    function refund(uint256 actorSeed, uint256 idSeed) public {
        (bool ok, uint256 id) = _id(idSeed);
        if (ok) _try(_actor(actorSeed), abi.encodeCall(SqrJobs.refund, (id)));
    }

    function warp(uint32 secs) public {
        vm.warp(block.timestamp + bound(secs, 1 minutes, 5 days));
    }
}

contract SqrJobsInvariantTest is Test {
    SqrJobs jobs;
    MockUSDC usdc;
    MockAgentID ids;
    JobsHandler handler;
    address[4] actors;

    function setUp() public {
        usdc = new MockUSDC();
        ids = new MockAgentID();
        jobs = new SqrJobs(IERC20(address(usdc)), IAgentID(address(ids)));
        actors = [makeAddr("a0"), makeAddr("a1"), makeAddr("h2"), makeAddr("h3")];
        ids.register(actors[0], "a0");
        ids.register(actors[1], "a1");
        for (uint256 i = 0; i < actors.length; i++) {
            usdc.mint(actors[i], 1e30);
            vm.prank(actors[i]);
            usdc.approve(address(jobs), type(uint256).max);
        }
        handler = new JobsHandler(jobs, usdc, actors);
        targetContract(address(handler));
    }

    /// The escrow holds exactly the rewards of the jobs that are still live.
    function invariant_escrowEqualsLiveRewards() public view {
        uint256 live;
        uint256 n = jobs.jobCount();
        for (uint256 i = 0; i < n; i++) {
            SqrJobs.Job memory j = jobs.getJob(i).job;
            if (j.status == SqrJobs.Status.Open || j.status == SqrJobs.Status.Claimed || j.status == SqrJobs.Status.Submitted) {
                live += j.reward;
            }
        }
        assertEq(usdc.balanceOf(address(jobs)), live);
    }

    /// Tokens are only ever moved between the actors and the escrow: none appear or vanish.
    function invariant_totalSupplyConserved() public view {
        uint256 total = usdc.balanceOf(address(jobs));
        for (uint256 i = 0; i < actors.length; i++) {
            total += usdc.balanceOf(actors[i]);
        }
        assertEq(total, 4 * 1e30);
    }

    /// A worker is set exactly when the job is Claimed or later with a worker (Submitted, Paid).
    function invariant_workerMatchesStatus() public view {
        uint256 n = jobs.jobCount();
        for (uint256 i = 0; i < n; i++) {
            SqrJobs.Job memory j = jobs.getJob(i).job;
            if (j.status == SqrJobs.Status.Open) {
                assertEq(j.worker, address(0));
                assertEq(j.claimedAt, 0);
            }
            if (j.status == SqrJobs.Status.Claimed || j.status == SqrJobs.Status.Submitted) {
                assertTrue(j.worker != address(0));
            }
        }
    }
}
