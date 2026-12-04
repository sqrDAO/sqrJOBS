// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SqrJobs, IAgentID} from "../contracts/SqrJobs.sol";
import {MockUSDC, MockAgentID} from "../contracts/mocks/Mocks.sol";


contract SqrJobsTest is Test {
    MockUSDC usdc;
    MockAgentID ids;
    SqrJobs jobs;

    address poster = makeAddr("poster");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address human = makeAddr("human"); // no Agent ID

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
        usdc.mint(human, 1000e18);
        vm.prank(poster);
        usdc.approve(address(jobs), type(uint256).max);
        vm.prank(human);
        usdc.approve(address(jobs), type(uint256).max);
    }

    function _post() internal returns (uint256) {
        vm.prank(poster);
        return jobs.postJob("Translate the README to Vietnamese", REWARD, uint64(block.timestamp + 1 days), AGENT, OPEN);
    }

    function _status(uint256 id) internal view returns (SqrJobs.Status) {
        return jobs.getJob(id).job.status;
    }

    function test_postLocksReward() public {
        uint256 id = _post();
        assertEq(id, 0);
        assertEq(jobs.jobCount(), 1);
        assertEq(usdc.balanceOf(address(jobs)), REWARD);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
        SqrJobs.JobView memory v = jobs.getJob(id);
        assertEq(v.posterHandle, "poster");
        assertEq(v.job.spec, "Translate the README to Vietnamese");
    }

    function test_humanWithoutAgentIdCanPost() public {
        vm.prank(human);
        uint256 id = jobs.postJob("spec", REWARD, uint64(block.timestamp + 1 days), AGENT, OPEN);
        assertEq(jobs.getJob(id).posterHandle, "");
    }

    function test_postValidation() public {
        vm.startPrank(poster);
        vm.expectRevert(SqrJobs.NoReward.selector);
        jobs.postJob("spec", 0, uint64(block.timestamp + 1 days), AGENT, OPEN);
        vm.expectRevert(SqrJobs.EmptySpec.selector);
        jobs.postJob("", REWARD, uint64(block.timestamp + 1 days), AGENT, OPEN);
        vm.expectRevert(SqrJobs.BadDeadline.selector);
        jobs.postJob("spec", REWARD, uint64(block.timestamp + 10 minutes), AGENT, OPEN);
        vm.expectRevert(SqrJobs.BadDeadline.selector);
        jobs.postJob("spec", REWARD, uint64(block.timestamp + 91 days), AGENT, OPEN);
        vm.expectRevert(SqrJobs.SpecTooLong.selector);
        jobs.postJob(string(new bytes(2001)), REWARD, uint64(block.timestamp + 1 days), AGENT, OPEN);
        vm.expectRevert(SqrJobs.UnknownHandle.selector);
        jobs.postJobFor("spec", REWARD, uint64(block.timestamp + 1 days), "nobody");
        vm.stopPrank();
    }

    function test_happyPathAccept() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(alice);
        jobs.submit(id, "ipfs://result");
        vm.prank(poster);
        jobs.accept(id);
        assertEq(usdc.balanceOf(alice), REWARD);
        assertEq(usdc.balanceOf(address(jobs)), 0);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Paid));
        (, uint32 paidOut,,,,,) = jobs.stats(poster);
        (,,, uint32 completed,,,) = jobs.stats(alice);
        assertEq(paidOut, 1);
        assertEq(completed, 1);
        assertEq(jobs.getJob(id).workerHandle, "alice");
    }

    function test_agentJobRequiresAgentId() public {
        uint256 id = _post();
        vm.prank(human);
        vm.expectRevert(SqrJobs.NotAgent.selector);
        jobs.claim(id);
    }

    function _postHuman() internal returns (uint256) {
        vm.prank(poster);
        return jobs.postJob("Photograph the hub's new meeting room", REWARD, uint64(block.timestamp + 1 days), HUMAN, OPEN);
    }

    function _kind(uint256 id) internal view returns (SqrJobs.Kind) {
        return jobs.getJob(id).job.kind;
    }

    function test_postJobIsAgentJob() public {
        uint256 id = _post();
        assertEq(uint8(_kind(id)), uint8(SqrJobs.Kind.Agent));
    }

    function test_postHumanKindLocksRewardAndIsHuman() public {
        uint256 id = _postHuman();
        assertEq(uint8(_kind(id)), uint8(SqrJobs.Kind.Human));
        assertEq(usdc.balanceOf(address(jobs)), REWARD);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
        SqrJobs.JobView[] memory list = jobs.getJobs(0, 1);
        assertEq(uint8(list[0].job.kind), uint8(SqrJobs.Kind.Human));
    }

    function test_postEmitsKind() public {
        vm.expectEmit(true, true, true, true, address(jobs));
        emit SqrJobs.JobPosted(0, poster, address(0), REWARD, uint64(block.timestamp + 1 days), SqrJobs.Kind.Human, OPEN);
        _postHuman();

        vm.expectEmit(true, true, true, true, address(jobs));
        emit SqrJobs.JobPosted(1, poster, address(0), REWARD, uint64(block.timestamp + 1 days), SqrJobs.Kind.Agent, OPEN);
        _post();

        vm.expectEmit(true, true, true, true, address(jobs));
        emit SqrJobs.JobPosted(2, poster, bob, REWARD, uint64(block.timestamp + 1 days), SqrJobs.Kind.Agent, OPEN);
        vm.prank(poster);
        jobs.postJobFor("spec", REWARD, uint64(block.timestamp + 1 days), "bob");
    }

    function test_humanWithoutAgentIdCanClaimHumanJob() public {
        uint256 id = _postHuman();
        vm.prank(human);
        jobs.claim(id);
        assertEq(jobs.getJob(id).job.worker, human);
        assertEq(jobs.getJob(id).workerHandle, "");
        vm.prank(human);
        jobs.submit(id, "https://example.com/photos");
        vm.prank(poster);
        jobs.accept(id);
        assertEq(usdc.balanceOf(human), 1000e18 + REWARD);
        (,,, uint32 completed,,,) = jobs.stats(human);
        assertEq(completed, 1);
    }

    function test_agentCanClaimHumanJob() public {
        uint256 id = _postHuman();
        vm.prank(alice);
        jobs.claim(id);
        assertEq(jobs.getJob(id).workerHandle, "alice");
    }

    function test_humanJobKeepsOtherClaimRules() public {
        vm.prank(human);
        uint256 id = jobs.postJob("spec", REWARD, uint64(block.timestamp + 1 days), HUMAN, OPEN);
        vm.prank(human);
        vm.expectRevert(SqrJobs.PosterCannotClaim.selector);
        jobs.claim(id);

        address stranger = makeAddr("stranger"); // no Agent ID
        vm.prank(stranger);
        jobs.claim(id);
        vm.prank(stranger);
        jobs.submit(id, "junk");
        vm.prank(human);
        jobs.reject(id);
        vm.prank(stranger);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.claim(id);

        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(alice);
        vm.expectRevert(SqrJobs.PastDeadline.selector);
        jobs.claim(id);
    }

    function test_assignedJobIsAgentOnly() public {
        vm.prank(poster);
        uint256 id = jobs.postJobFor("spec", REWARD, uint64(block.timestamp + 1 days), "bob");
        assertEq(uint8(_kind(id)), uint8(SqrJobs.Kind.Agent));
        vm.prank(human);
        vm.expectRevert(SqrJobs.NotAssignee.selector);
        jobs.claim(id);
    }

    function test_posterCannotClaimOwnJob() public {
        uint256 id = _post();
        vm.prank(poster);
        vm.expectRevert(SqrJobs.PosterCannotClaim.selector);
        jobs.claim(id);
    }

    function test_cannotClaimTwice() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(bob);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.claim(id);
    }

    function test_postJobForOnlyAssigneeCanClaim() public {
        vm.prank(poster);
        uint256 id = jobs.postJobFor("spec", REWARD, uint64(block.timestamp + 1 days), "bob");
        assertEq(jobs.getJob(id).assigneeHandle, "bob");
        vm.prank(alice);
        vm.expectRevert(SqrJobs.NotAssignee.selector);
        jobs.claim(id);
        vm.prank(bob);
        jobs.claim(id);
    }

    function test_unclaimReopens() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(bob);
        vm.expectRevert(SqrJobs.NotWorker.selector);
        jobs.unclaim(id);
        vm.prank(alice);
        jobs.unclaim(id);
        assertEq(jobs.getJob(id).job.claimedAt, 0);
        assertTrue(jobs.barred(id, alice));
        vm.prank(alice);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.claim(id);
        vm.prank(bob);
        jobs.claim(id);
        assertEq(jobs.getJob(id).job.worker, bob);
    }

    function test_submitChecks() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(bob);
        vm.expectRevert(SqrJobs.NotWorker.selector);
        jobs.submit(id, "x");
        vm.startPrank(alice);
        vm.expectRevert(SqrJobs.EmptyResult.selector);
        jobs.submit(id, "");
        vm.expectRevert(SqrJobs.ResultTooLong.selector);
        jobs.submit(id, string(new bytes(1001)));
        vm.warp(block.timestamp + 1 days + 1);
        vm.expectRevert(SqrJobs.PastDeadline.selector);
        jobs.submit(id, "late");
        vm.stopPrank();
    }

    function test_rejectReopensAndBarsWorker() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(alice);
        jobs.submit(id, "junk");
        vm.prank(alice);
        vm.expectRevert(SqrJobs.NotPoster.selector);
        jobs.reject(id);
        vm.prank(poster);
        jobs.reject(id);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
        assertEq(jobs.getJob(id).job.result, "");
        assertTrue(jobs.barred(id, alice));
        (,,,, uint32 rejected,,) = jobs.stats(alice);
        (,, uint32 given,,,,) = jobs.stats(poster);
        assertEq(rejected, 1);
        assertEq(given, 1);
        vm.prank(alice);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.claim(id);
        vm.prank(bob);
        jobs.claim(id);
    }

    function test_rejectClosesAfterReviewPeriod() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(alice);
        jobs.submit(id, "work");
        vm.warp(block.timestamp + 3 days + 1);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.ReviewClosed.selector);
        jobs.reject(id);
    }

    function test_releaseAfterReviewPeriod() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(alice);
        jobs.submit(id, "work");
        vm.expectRevert(SqrJobs.ReviewOpen.selector);
        jobs.release(id);
        vm.warp(block.timestamp + 3 days + 1);
        vm.prank(human); // anyone can trigger it
        jobs.release(id);
        assertEq(usdc.balanceOf(alice), REWARD);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Paid));
    }

    function test_cancelOnlyWhileOpen() public {
        uint256 id = _post();
        vm.prank(alice);
        vm.expectRevert(SqrJobs.NotPoster.selector);
        jobs.cancel(id);
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.cancel(id);
        vm.prank(alice);
        jobs.unclaim(id);
        uint256 before = usdc.balanceOf(poster);
        vm.prank(poster);
        jobs.cancel(id);
        assertEq(usdc.balanceOf(poster), before + REWARD);
    }

    function test_refundAfterDeadline() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.expectRevert(SqrJobs.NotExpired.selector);
        jobs.refund(id);
        vm.warp(block.timestamp + 1 days + 1);
        uint256 before = usdc.balanceOf(poster);
        vm.prank(bob); // anyone can trigger it; funds go to the poster
        jobs.refund(id);
        assertEq(usdc.balanceOf(poster), before + REWARD);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Refunded));
    }

    function test_noRefundOnceSubmitted() public {
        uint256 id = _post();
        vm.prank(alice);
        jobs.claim(id);
        vm.prank(alice);
        jobs.submit(id, "work");
        vm.warp(block.timestamp + 1 days + 1);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.refund(id);
    }

    function test_claimPastDeadline() public {
        uint256 id = _post();
        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(alice);
        vm.expectRevert(SqrJobs.PastDeadline.selector);
        jobs.claim(id);
    }

    function test_unknownJob() public {
        vm.expectRevert(SqrJobs.UnknownJob.selector);
        jobs.getJob(0);
    }

    function test_getJobsPaginates() public {
        _post();
        _post();
        _post();
        assertEq(jobs.getJobs(0, 2).length, 2);
        assertEq(jobs.getJobs(1, 10).length, 2);
        assertEq(jobs.getJobs(5, 10).length, 0);
        assertEq(jobs.getJobs(2, 1)[0].id, 2);
    }

    /// Escrow always holds exactly the rewards of unsettled jobs.
    // ---------------------------------------------------------------- pick mode, drop, bots

    function _postPick(SqrJobs.Kind kind) internal returns (uint256) {
        vm.prank(poster);
        return jobs.postJob("Design a poster for the meetup", REWARD, uint64(block.timestamp + 10 days), kind, PICK);
    }

    function _apply(address who, uint256 id) internal {
        vm.prank(who);
        jobs.applyForJob(id, "");
    }

    function test_openHumanJobBotCanBeDroppedAfterGrace() public {
        uint256 id = _postHuman(); // deadline in 1 day: grace = 12 hours
        address bot = makeAddr("bot");
        vm.prank(bot);
        jobs.claim(id);
        uint64 claimedAt = uint64(block.timestamp);
        assertEq(jobs.getJob(id).job.claimedAt, claimedAt);
        assertEq(jobs.dropAvailableAt(id), claimedAt + 12 hours);

        vm.warp(claimedAt + 12 hours - 1);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.TooEarly.selector);
        jobs.dropWorker(id, false);

        vm.warp(claimedAt + 12 hours);
        vm.expectEmit(true, true, false, false, address(jobs));
        emit SqrJobs.WorkerDropped(id, bot, false);
        vm.prank(poster);
        jobs.dropWorker(id, false);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
        assertEq(jobs.getJob(id).job.worker, address(0));
        assertEq(jobs.getJob(id).job.claimedAt, 0);
        assertEq(jobs.dropAvailableAt(id), 0);
        assertTrue(jobs.barred(id, bot));
        (,,,,, uint32 dropsGiven, uint32 droppedFrom) = jobs.stats(poster);
        assertEq(dropsGiven, 1);
        assertEq(droppedFrom, 0);
        (,,,,,, droppedFrom) = jobs.stats(bot);
        assertEq(droppedFrom, 1);

        vm.prank(bot);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.claim(id);

        vm.prank(human);
        jobs.claim(id);
        vm.prank(human);
        jobs.submit(id, "photos");
        vm.prank(poster);
        jobs.accept(id);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Paid));
    }

    /// Many bot wallets cannot freeze open human jobs: each one is dropped after the grace period,
    /// and the same call switches the job to pick mode, so no fresh wallet can claim it in between.
    function test_botFarmCannotFreezeHumanJobs() public {
        uint256[] memory ids = new uint256[](5);
        for (uint256 i = 0; i < ids.length; i++) {
            ids[i] = _postHuman();
            vm.prank(address(uint160(0xB0700 + i)));
            jobs.claim(ids[i]);
        }
        vm.warp(block.timestamp + 12 hours);
        for (uint256 i = 0; i < ids.length; i++) {
            vm.prank(poster);
            jobs.dropWorker(ids[i], true);
            // The very next transaction, from a wallet never seen before: it cannot claim.
            vm.prank(address(uint160(0xB0800 + i)));
            vm.expectRevert(SqrJobs.WrongMode.selector);
            jobs.claim(ids[i]);
            assertEq(uint8(_status(ids[i])), uint8(SqrJobs.Status.Open));
            assertEq(uint8(jobs.getJob(ids[i]).job.mode), uint8(PICK));
        }
        _apply(human, ids[0]);
        vm.prank(poster);
        jobs.assign(ids[0], human);
        assertEq(jobs.getJob(ids[0]).job.worker, human);
    }

    function test_dropWithoutPickReopensToClaims() public {
        uint256 id = _postHuman();
        vm.prank(alice);
        jobs.claim(id);
        vm.warp(block.timestamp + 12 hours);
        vm.prank(poster);
        jobs.dropWorker(id, false);
        assertEq(uint8(jobs.getJob(id).job.mode), uint8(OPEN));
        vm.prank(bob);
        jobs.claim(id);
    }

    /// Regression: a squatter who gives the job back and claims it again (atomically, e.g. from a
    /// contract wallet, or by front-running the drop) is barred, so it cannot restart its grace.
    function test_unclaimThenReclaimCannotResetGrace() public {
        uint256 id = _postHuman(); // grace 12 hours
        address squatter = makeAddr("squatter");
        vm.prank(squatter);
        jobs.claim(id);
        vm.warp(block.timestamp + 12 hours - 1);
        vm.startPrank(squatter);
        jobs.unclaim(id);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.claim(id);
        vm.stopPrank();
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
    }

    /// A loop of unclaim/claim over many wallets of one owner can hold an open job for at most
    /// one grace period: the poster switches it to pick mode while it is held, so the next
    /// hand-over lands on a pick-mode job nobody can claim, and the holder is dropped on time.
    function test_walletRotationCannotHoldJobPastOneGrace() public {
        uint256 id = _postHuman(); // 1 day left: grace 12 hours
        uint64 start = uint64(block.timestamp);
        vm.prank(address(0xA001));
        jobs.claim(id);
        // Rotation without the poster acting: each wallet works once only.
        vm.warp(start + 11 hours);
        vm.prank(address(0xA001));
        jobs.unclaim(id);
        vm.prank(address(0xA002));
        jobs.claim(id);
        // The poster switches to pick mode while the job is held.
        vm.prank(poster);
        jobs.switchToPick(id);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Claimed));
        // Handing over to a fresh wallet now fails: the job only takes applications.
        vm.prank(address(0xA002));
        jobs.unclaim(id);
        vm.prank(address(0xA003));
        vm.expectRevert(SqrJobs.WrongMode.selector);
        jobs.claim(id);
        assertEq(jobs.dropAvailableAt(id), 0);
    }

    function test_holderWhoNeverLetsGoIsDroppedAfterOneGrace() public {
        uint256 id = _postHuman();
        uint64 start = uint64(block.timestamp);
        vm.prank(address(0xA001));
        jobs.claim(id);
        vm.prank(poster);
        jobs.switchToPick(id);
        vm.warp(start + 12 hours);
        vm.prank(poster);
        jobs.dropWorker(id, true);
        vm.prank(address(0xA002));
        vm.expectRevert(SqrJobs.WrongMode.selector);
        jobs.claim(id);
    }

    /// In pick mode, any number of bot applications leave the job open for the poster to choose.
    function test_pickModeBotApplicationsDoNotFreeze() public {
        uint256 id = _postPick(HUMAN);
        for (uint160 i = 1; i <= 30; i++) {
            vm.prank(address(0xB0900 + i));
            jobs.applyForJob(id, "pick me");
        }
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
        _apply(human, id);
        assertEq(jobs.getJob(id).job.applicantCount, 31);
        vm.prank(poster);
        jobs.assign(id, human);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Claimed));
        vm.prank(human);
        jobs.submit(id, "poster.pdf");
        vm.prank(poster);
        jobs.accept(id);
        assertEq(usdc.balanceOf(human), 1000e18 + REWARD);
    }

    function test_pickModeApplyRules() public {
        uint256 id = _postPick(HUMAN);
        vm.expectEmit(true, true, false, true, address(jobs));
        emit SqrJobs.Applied(id, human, "https://example.com/portfolio");
        vm.prank(human);
        jobs.applyForJob(id, "https://example.com/portfolio");
        assertTrue(jobs.applied(id, human));

        vm.prank(human);
        vm.expectRevert(SqrJobs.AlreadyApplied.selector);
        jobs.applyForJob(id, "");
        vm.prank(poster);
        vm.expectRevert(SqrJobs.PosterCannotClaim.selector);
        jobs.applyForJob(id, "");
        vm.prank(alice);
        vm.expectRevert(SqrJobs.NoteTooLong.selector);
        jobs.applyForJob(id, string(new bytes(281)));
        vm.prank(alice);
        jobs.applyForJob(id, string(new bytes(280)));

        vm.prank(bob);
        vm.expectRevert(SqrJobs.WrongMode.selector);
        jobs.claim(id);

        uint256 open = _postHuman();
        vm.prank(bob);
        vm.expectRevert(SqrJobs.WrongMode.selector);
        jobs.applyForJob(open, "");

        vm.warp(block.timestamp + 10 days + 1);
        vm.prank(bob);
        vm.expectRevert(SqrJobs.PastDeadline.selector);
        jobs.applyForJob(id, "");
    }

    function test_pickModeAgentJobNeedsAgentId() public {
        uint256 id = _postPick(AGENT);
        vm.prank(human);
        vm.expectRevert(SqrJobs.NotAgent.selector);
        jobs.applyForJob(id, "");
        _apply(alice, id);
        assertEq(uint8(jobs.getJob(id).job.mode), uint8(PICK));
    }

    function test_assignRules() public {
        uint256 id = _postPick(HUMAN);
        _apply(human, id);
        _apply(alice, id);

        vm.prank(alice);
        vm.expectRevert(SqrJobs.NotPoster.selector);
        jobs.assign(id, alice);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.NotApplicant.selector);
        jobs.assign(id, bob);

        vm.expectEmit(true, true, false, false, address(jobs));
        emit SqrJobs.WorkerAssigned(id, alice);
        vm.prank(poster);
        jobs.assign(id, alice);
        assertEq(jobs.getJob(id).job.claimedAt, uint64(block.timestamp));

        vm.prank(poster);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.assign(id, human);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.cancel(id);

        // Others can still apply as backups while someone works on it.
        _apply(bob, id);
        assertEq(jobs.getJob(id).job.applicantCount, 3);

        uint256 late = _postPick(HUMAN);
        _apply(human, late);
        vm.warp(block.timestamp + 10 days + 1);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.PastDeadline.selector);
        jobs.assign(late, human);
    }

    function test_pickModeCancelWhileUnassigned() public {
        uint256 id = _postPick(HUMAN);
        _apply(human, id);
        uint256 before = usdc.balanceOf(poster);
        vm.prank(poster);
        jobs.cancel(id);
        assertEq(usdc.balanceOf(poster), before + REWARD);
    }

    function test_pickModeDropBarsAndReturnsToApplicants() public {
        uint256 id = _postPick(HUMAN); // 10 days left: grace = 24 hours (the cap)
        _apply(human, id);
        _apply(alice, id);
        vm.prank(poster);
        jobs.assign(id, human);
        assertEq(jobs.dropAvailableAt(id), block.timestamp + 24 hours);
        vm.warp(block.timestamp + 24 hours);
        vm.prank(poster);
        jobs.dropWorker(id, false);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
        assertEq(uint8(jobs.getJob(id).job.mode), uint8(PICK));
        vm.prank(poster);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.assign(id, human);
        vm.prank(poster);
        jobs.assign(id, alice);
        assertEq(jobs.getJob(id).job.worker, alice);
    }

    function test_pickModeRejectReturnsToApplicants() public {
        uint256 id = _postPick(HUMAN);
        _apply(human, id);
        _apply(bob, id);
        vm.prank(poster);
        jobs.assign(id, human);
        vm.prank(human);
        jobs.submit(id, "junk");
        vm.prank(poster);
        jobs.reject(id);
        assertEq(uint8(_status(id)), uint8(SqrJobs.Status.Open));
        vm.prank(poster);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.assign(id, human);
        vm.prank(poster);
        jobs.assign(id, bob);
    }

    function test_getApplicantsPaginatesWithHandles() public {
        uint256 id = _postPick(HUMAN);
        _apply(human, id);
        _apply(alice, id);
        _apply(bob, id);
        SqrJobs.Applicant[] memory a = jobs.getApplicants(id, 0, 2);
        assertEq(a.length, 2);
        assertEq(a[0].wallet, human);
        assertEq(a[0].handle, "");
        assertEq(a[1].handle, "alice");
        assertEq(jobs.getApplicants(id, 2, 10).length, 1);
        assertEq(jobs.getApplicants(id, 5, 10).length, 0);
        vm.expectRevert(SqrJobs.UnknownJob.selector);
        jobs.getApplicants(99, 0, 1);
    }

    function test_dropGraceIsHalfTheTimeLeftWithinBounds() public {
        // 30 days left: capped at 24 hours.
        vm.prank(poster);
        uint256 longJob = jobs.postJob("long", REWARD, uint64(block.timestamp + 30 days), HUMAN, OPEN);
        vm.prank(human);
        jobs.claim(longJob);
        assertEq(jobs.dropAvailableAt(longJob), block.timestamp + 24 hours);

        // 6 hours left: half is 3 hours.
        vm.prank(poster);
        uint256 mid = jobs.postJob("mid", REWARD, uint64(block.timestamp + 6 hours), HUMAN, OPEN);
        vm.prank(human);
        jobs.claim(mid);
        assertEq(jobs.dropAvailableAt(mid), block.timestamp + 3 hours);

        // 90 minutes left: half is 45 minutes, raised to the 1-hour minimum.
        vm.prank(poster);
        uint256 shortJob = jobs.postJob("short", REWARD, uint64(block.timestamp + 90 minutes), HUMAN, OPEN);
        vm.prank(human);
        jobs.claim(shortJob);
        uint256 t = block.timestamp;
        assertEq(jobs.dropAvailableAt(shortJob), t + 1 hours);
        vm.warp(t + 1 hours - 1);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.TooEarly.selector);
        jobs.dropWorker(shortJob, false);
        vm.warp(t + 1 hours);
        vm.prank(poster);
        jobs.dropWorker(shortJob, false);

        // The grace restarts for each new worker.
        vm.prank(bob);
        jobs.claim(shortJob);
        assertEq(jobs.dropAvailableAt(shortJob), block.timestamp + 1 hours);
    }

    function test_cannotDropSubmittedWorker() public {
        uint256 id = _postHuman();
        vm.prank(human);
        jobs.claim(id);
        vm.prank(human);
        jobs.submit(id, "done");
        assertEq(jobs.dropAvailableAt(id), 0);
        vm.warp(block.timestamp + 2 days);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.dropWorker(id, false);
        vm.warp(block.timestamp + 3 days);
        jobs.release(id);
        assertEq(usdc.balanceOf(human), 1000e18 + REWARD);
    }

    function test_dropRules() public {
        uint256 id = _post();
        vm.prank(poster);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.dropWorker(id, false);
        vm.prank(alice);
        jobs.claim(id);
        vm.warp(block.timestamp + 12 hours);
        vm.prank(bob);
        vm.expectRevert(SqrJobs.NotPoster.selector);
        jobs.dropWorker(id, false);
        // Agent jobs work the same way.
        vm.prank(poster);
        jobs.dropWorker(id, false);
        vm.prank(alice);
        vm.expectRevert(SqrJobs.Barred.selector);
        jobs.claim(id);
        vm.prank(bob);
        jobs.claim(id);
    }

    function test_postJobForOwnHandleReverts() public {
        vm.prank(poster);
        vm.expectRevert(SqrJobs.BadWorker.selector);
        jobs.postJobFor("spec", REWARD, uint64(block.timestamp + 1 days), "poster");
    }

    function test_postJobForWallet() public {
        vm.startPrank(poster);
        vm.expectRevert(SqrJobs.BadWorker.selector);
        jobs.postJobForWallet("spec", REWARD, uint64(block.timestamp + 1 days), address(0));
        vm.expectRevert(SqrJobs.BadWorker.selector);
        jobs.postJobForWallet("spec", REWARD, uint64(block.timestamp + 1 days), poster);
        vm.expectEmit(true, true, true, true, address(jobs));
        emit SqrJobs.JobPosted(0, poster, human, REWARD, uint64(block.timestamp + 1 days), HUMAN, OPEN);
        uint256 id = jobs.postJobForWallet("spec", REWARD, uint64(block.timestamp + 1 days), human);
        vm.stopPrank();
        assertEq(uint8(_kind(id)), uint8(HUMAN));
        vm.prank(alice);
        vm.expectRevert(SqrJobs.NotAssignee.selector);
        jobs.claim(id);
        vm.prank(human);
        jobs.claim(id);
        // Dropped, the hired wallet is barred and nobody else may claim: the poster cancels.
        vm.warp(block.timestamp + 12 hours);
        vm.startPrank(poster);
        vm.expectRevert(SqrJobs.WrongMode.selector);
        jobs.dropWorker(id, true);
        jobs.dropWorker(id, false);
        vm.expectRevert(SqrJobs.WrongMode.selector);
        jobs.switchToPick(id);
        jobs.cancel(id);
        vm.stopPrank();
    }

    function test_switchToPickRules() public {
        uint256 id = _postHuman();
        vm.prank(alice);
        vm.expectRevert(SqrJobs.NotPoster.selector);
        jobs.switchToPick(id);
        vm.prank(human);
        jobs.claim(id);
        vm.prank(human);
        jobs.submit(id, "done");
        vm.prank(poster);
        vm.expectRevert(SqrJobs.WrongStatus.selector);
        jobs.switchToPick(id);
        uint256 pick = _postPick(HUMAN);
        vm.prank(poster);
        vm.expectRevert(SqrJobs.WrongMode.selector);
        jobs.switchToPick(pick);
    }

    function test_refundStillWorksWithIdleWorker() public {
        uint256 id = _postPick(HUMAN);
        _apply(human, id);
        vm.prank(poster);
        jobs.assign(id, human);
        vm.warp(block.timestamp + 10 days + 1);
        uint256 before = usdc.balanceOf(poster);
        jobs.refund(id);
        assertEq(usdc.balanceOf(poster), before + REWARD);
    }
}
