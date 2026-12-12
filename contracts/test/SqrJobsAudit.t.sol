// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SqrJobs, IAgentID} from "../contracts/SqrJobs.sol";
import {MockUSDC, MockAgentID} from "../contracts/mocks/Mocks.sol";

/// @notice Regression tests for findings in docs/audit/sqrjobs-v3-audit.md.
contract SqrJobsAuditTest is Test {
    MockUSDC usdc;
    MockAgentID ids;
    SqrJobs jobs;

    address poster = makeAddr("poster");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    uint256 constant REWARD = 25e18;
    SqrJobs.Kind constant AGENT = SqrJobs.Kind.Agent;
    SqrJobs.Kind constant HUMAN = SqrJobs.Kind.Human;
    SqrJobs.Mode constant OPEN = SqrJobs.Mode.Open;
    SqrJobs.Mode constant PICK = SqrJobs.Mode.Pick;

    function setUp() public {
        usdc = new MockUSDC();
        ids = new MockAgentID();
        jobs = new SqrJobs(IERC20(address(usdc)), IAgentID(address(ids)));
        ids.register(poster, "poster");
        ids.register(alice, "alice");
        ids.register(bob, "bob");
        usdc.mint(poster, 1000e18);
    }

    function _approveExact(uint256 amount) internal {
        vm.prank(poster);
        usdc.approve(address(jobs), amount);
    }

    function test_audit_M01_unclaimRevertsAfterGraceAndDeadline() public {
        _approveExact(REWARD);
        vm.prank(poster);
        uint256 id = jobs.postJob("Open job", REWARD, uint64(block.timestamp + 2 days), AGENT, OPEN);

        vm.prank(alice);
        jobs.claim(id);

        uint64 dropAt = jobs.dropAvailableAt(id);
        vm.warp(dropAt);

        // Worker can no longer unclaim to evade drop stats or defeat toPick.
        vm.prank(alice);
        vm.expectRevert(SqrJobs.GraceElapsed.selector);
        jobs.unclaim(id);

        // Poster atomically drops alice and switches to Pick mode.
        vm.prank(poster);
        jobs.dropWorker(id, true);

        (,,,,,, uint32 dropped) = jobs.stats(alice);
        assertEq(dropped, 1);
        assertEq(uint8(jobs.getJob(id).job.mode), uint8(PICK));

        // After deadline, unclaim reverts with PastDeadline.
        _approveExact(REWARD);
        vm.prank(poster);
        uint256 id2 = jobs.postJob("Short job", REWARD, uint64(block.timestamp + 1 hours), AGENT, OPEN);
        vm.prank(bob);
        jobs.claim(id2);
        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(bob);
        vm.expectRevert(SqrJobs.PastDeadline.selector);
        jobs.unclaim(id2);
    }

    function test_audit_M02_cancelRevertsAfterRejectedSubmission() public {
        _approveExact(REWARD);
        vm.prank(poster);
        uint256 id = jobs.postJob("Deliver report", REWARD, uint64(block.timestamp + 2 days), HUMAN, OPEN);

        vm.prank(alice);
        jobs.claim(id);

        vm.prank(alice);
        jobs.submit(id, "https://example.com/final-deliverable");

        uint256 posterBefore = usdc.balanceOf(poster);

        vm.startPrank(poster);
        jobs.reject(id);
        vm.expectRevert(SqrJobs.AlreadySubmitted.selector);
        jobs.cancel(id);
        vm.stopPrank();

        // Poster can still recover funds via refund() after deadline if no one else completes it.
        vm.warp(block.timestamp + 2 days + 1);
        jobs.refund(id);
        assertEq(usdc.balanceOf(poster), posterBefore + REWARD);
        assertEq(uint8(jobs.getJob(id).job.status), uint8(SqrJobs.Status.Refunded));
    }

    function test_audit_P1_rejectedAssignedJobCanSwitchToPick() public {
        _approveExact(REWARD);
        vm.prank(poster);
        uint256 id = jobs.postJobFor("For alice first", REWARD, uint64(block.timestamp + 2 days), "alice");

        vm.prank(alice);
        jobs.claim(id);
        vm.prank(alice);
        jobs.submit(id, "https://example.com/attempt");

        vm.startPrank(poster);
        jobs.reject(id);
        vm.expectRevert(SqrJobs.AlreadySubmitted.selector);
        jobs.cancel(id);
        jobs.switchToPick(id);
        vm.stopPrank();

        SqrJobs.Job memory j = jobs.getJob(id).job;
        assertEq(uint8(j.mode), uint8(PICK));
        assertEq(j.assignee, address(0));

        // Another eligible worker can now apply and be assigned before deadline.
        vm.prank(bob);
        jobs.applyForJob(id, "I can finish this");
        vm.prank(poster);
        jobs.assign(id, bob);
        assertEq(jobs.getJob(id).job.worker, bob);
    }

    function test_audit_L01_dropWorkerRevertsPastDeadline() public {
        _approveExact(REWARD);
        vm.prank(poster);
        uint256 id = jobs.postJob("Expired job", REWARD, uint64(block.timestamp + 2 days), AGENT, OPEN);

        vm.prank(alice);
        jobs.claim(id);

        vm.warp(block.timestamp + 2 days + 10);

        vm.prank(poster);
        vm.expectRevert(SqrJobs.PastDeadline.selector);
        jobs.dropWorker(id, false);
    }

    function test_audit_L02_paginationDoesNotOverflow() public {
        _approveExact(REWARD);
        vm.prank(poster);
        uint256 id = jobs.postJob("Pick job", REWARD, uint64(block.timestamp + 2 days), AGENT, PICK);
        _approveExact(REWARD);
        vm.prank(poster);
        jobs.postJob("Second job", REWARD, uint64(block.timestamp + 2 days), AGENT, OPEN);

        vm.prank(alice);
        jobs.applyForJob(id, "pitch 1");
        vm.prank(bob);
        jobs.applyForJob(id, "pitch 2");

        assertEq(jobs.getJobs(1, type(uint256).max).length, 1);
        assertEq(jobs.getApplicants(id, 1, type(uint256).max).length, 1);
    }

    function test_audit_L04_dropWorkerEmitsFalseWhenAlreadyPick() public {
        _approveExact(REWARD);
        vm.prank(poster);
        uint256 id = jobs.postJob("Already pick", REWARD, uint64(block.timestamp + 2 days), AGENT, PICK);

        vm.prank(alice);
        jobs.applyForJob(id, "pitch");
        vm.prank(poster);
        jobs.assign(id, alice);

        vm.warp(jobs.dropAvailableAt(id) + 1);

        vm.expectEmit(true, true, false, true, address(jobs));
        emit SqrJobs.WorkerDropped(id, alice, false);
        vm.prank(poster);
        jobs.dropWorker(id, true);
    }

    function test_audit_I01_constructorRevertsOnZeroAddress() public {
        vm.expectRevert(SqrJobs.ZeroAddress.selector);
        new SqrJobs(IERC20(address(0)), IAgentID(address(ids)));

        vm.expectRevert(SqrJobs.ZeroAddress.selector);
        new SqrJobs(IERC20(address(usdc)), IAgentID(address(0)));
    }
}
