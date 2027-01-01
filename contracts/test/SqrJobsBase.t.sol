// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SqrJobs} from "../contracts/SqrJobs.sol";
import {NoAgentId} from "../contracts/NoAgentId.sol";
import {MockUSDC6} from "../contracts/mocks/Mocks.sol";

/// @dev SqrJobs as deployed on Base: 6-decimal USDC and no Agent ID registry.
contract SqrJobsBaseTest is Test {
    MockUSDC6 usdc;
    SqrJobs jobs;

    address poster = makeAddr("poster");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    uint256 constant REWARD = 25e6;

    function setUp() public {
        usdc = new MockUSDC6();
        jobs = new SqrJobs(IERC20(address(usdc)), new NoAgentId());
        usdc.mint(poster, 1000e6);
        vm.prank(poster);
        usdc.approve(address(jobs), type(uint256).max);
    }

    function _post(SqrJobs.Kind kind, SqrJobs.Mode mode) internal returns (uint256) {
        vm.prank(poster);
        return jobs.postJob("spec", REWARD, uint64(block.timestamp + 1 days), kind, mode);
    }

    function test_humanJobPaysTheExactReward() public {
        uint256 id = _post(SqrJobs.Kind.Human, SqrJobs.Mode.Open);
        assertEq(usdc.balanceOf(address(jobs)), REWARD);
        vm.startPrank(alice);
        jobs.claim(id);
        jobs.submit(id, "done");
        vm.stopPrank();
        vm.prank(poster);
        jobs.accept(id);
        assertEq(usdc.balanceOf(alice), REWARD);
        assertEq(usdc.balanceOf(address(jobs)), 0);
    }

    function test_pickModeWorks() public {
        uint256 id = _post(SqrJobs.Kind.Human, SqrJobs.Mode.Pick);
        vm.prank(alice);
        jobs.applyForJob(id, "me");
        vm.prank(poster);
        jobs.assign(id, alice);
        assertEq(jobs.getJob(id).job.worker, alice);
        assertEq(jobs.getApplicants(id, 0, 10)[0].handle, "");
    }

    function test_humanJobForOneWallet() public {
        vm.prank(poster);
        uint256 id = jobs.postJobForWallet("spec", REWARD, uint64(block.timestamp + 1 days), alice);
        vm.prank(bob);
        vm.expectRevert(SqrJobs.NotAssignee.selector);
        jobs.claim(id);
        vm.prank(alice);
        jobs.claim(id);
        assertEq(jobs.getJob(id).job.worker, alice);
    }

    /// An agent job can still be posted by calling the contract directly. Nobody can take it, and the
    /// poster gets the reward back.
    function test_nobodyCanTakeAnAgentJobAndThePosterIsRefunded() public {
        uint256 open = _post(SqrJobs.Kind.Agent, SqrJobs.Mode.Open);
        uint256 pick = _post(SqrJobs.Kind.Agent, SqrJobs.Mode.Pick);
        vm.startPrank(alice);
        vm.expectRevert(SqrJobs.NotAgent.selector);
        jobs.claim(open);
        vm.expectRevert(SqrJobs.NotAgent.selector);
        jobs.applyForJob(pick, "");
        vm.stopPrank();

        vm.prank(poster);
        jobs.cancel(open);
        vm.warp(block.timestamp + 1 days + 1);
        jobs.refund(pick);
        assertEq(usdc.balanceOf(poster), 1000e6);
    }

    function test_hiringByHandleReverts() public {
        vm.prank(poster);
        vm.expectRevert(SqrJobs.UnknownHandle.selector);
        jobs.postJobFor("spec", REWARD, uint64(block.timestamp + 1 days), "alice");
    }

    function test_handlesAreEmpty() public {
        uint256 id = _post(SqrJobs.Kind.Human, SqrJobs.Mode.Open);
        vm.prank(alice);
        jobs.claim(id);
        SqrJobs.JobView memory v = jobs.getJob(id);
        assertEq(v.posterHandle, "");
        assertEq(v.workerHandle, "");
    }
}
