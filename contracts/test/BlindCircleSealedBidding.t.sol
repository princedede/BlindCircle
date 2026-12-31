// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";
import {BlindCircleSealedBidding} from "../src/BlindCircleSealedBidding.sol";
import {euint64, eaddress, externalEuint64} from "encrypted-types/EncryptedTypes.sol";

contract BlindCircleSealedBiddingTest is TestFhevm {
    BlindCircleSealedBidding internal auction;

    address internal constant ORGANIZER = address(0x0A11CE);
    address internal constant ALICE = address(0x0B0B);
    address internal constant BOB = address(0x0C0C);
    address internal constant CHARLIE = address(0x0D0D);

    function setUp() public override {
        super.setUp();

        address[] memory members = new address[](3);
        members[0] = ALICE;
        members[1] = BOB;
        members[2] = CHARLIE;

        auction = new BlindCircleSealedBidding(ORGANIZER, 7, members);
    }

    function testHighestValidDiscountWinsAndCanBeVerified() public {
        _submit(ALICE, 320);
        _submit(BOB, 275);

        vm.prank(ORGANIZER);
        auction.closeBidding();

        _reveal();

        assertEq(auction.winner(), ALICE);
        assertEq(auction.winningDiscountBps(), 320);
        assertEq(uint8(auction.phase()), uint8(BlindCircleSealedBidding.Phase.Revealed));
    }

    function testFirstSubmittedBidWinsTie() public {
        _submit(BOB, 500);
        _submit(ALICE, 500);

        vm.prank(ORGANIZER);
        auction.closeBidding();

        _reveal();

        assertEq(auction.winner(), BOB);
        assertEq(auction.winningDiscountBps(), 500);
    }

    function testOutOfRangeBidIsIgnoredWithoutRevealingIt() public {
        _submit(ALICE, 2_001);
        _submit(CHARLIE, 450);

        vm.prank(ORGANIZER);
        auction.closeBidding();

        _reveal();

        assertEq(auction.winner(), CHARLIE);
        assertEq(auction.winningDiscountBps(), 450);
    }

    function testNoValidBidsProducesNoWinner() public {
        _submit(ALICE, 0);
        _submit(BOB, 2_001);

        vm.prank(ORGANIZER);
        auction.closeBidding();

        _reveal();

        assertEq(auction.winner(), address(0));
        assertEq(auction.winningDiscountBps(), 0);
    }

    function testMemberCannotSubmitTwice() public {
        _submit(ALICE, 100);

        (externalEuint64 encryptedBid, bytes memory proof) =
            encryptUint64(200, address(auction), ALICE);

        vm.expectRevert(BlindCircleSealedBidding.AlreadySubmitted.selector);
        vm.prank(ALICE);
        auction.submitBid(encryptedBid, proof);
    }

    function testNonMemberCannotSubmit() public {
        address outsider = address(0xBAD);
        (externalEuint64 encryptedBid, bytes memory proof) =
            encryptUint64(200, address(auction), outsider);

        vm.expectRevert(
            abi.encodeWithSelector(BlindCircleSealedBidding.NotMember.selector, outsider)
        );
        vm.prank(outsider);
        auction.submitBid(encryptedBid, proof);
    }

    function testOnlyOrganizerCanCloseBidding() public {
        _submit(ALICE, 100);
        _submit(BOB, 200);

        vm.expectRevert(BlindCircleSealedBidding.NotOrganizer.selector);
        vm.prank(ALICE);
        auction.closeBidding();
    }

    function testAnyoneCanCloseAfterDeadline() public {
        _submit(ALICE, 100);
        vm.warp(auction.biddingDeadline());

        vm.prank(BOB);
        auction.closeBidding();
        _reveal();

        assertEq(auction.winner(), ALICE);
    }

    function testCannotReadResultHandlesBeforeClose() public {
        vm.expectRevert(BlindCircleSealedBidding.ResultNotReady.selector);
        auction.encryptedResultHandles();
    }

    function testCannotSubmitAfterDeadline() public {
        vm.warp(auction.biddingDeadline());

        (externalEuint64 encryptedBid, bytes memory proof) =
            encryptUint64(150, address(auction), ALICE);

        vm.expectRevert(BlindCircleSealedBidding.BiddingNotOpen.selector);
        vm.prank(ALICE);
        auction.submitBid(encryptedBid, proof);
    }

    function testOrganizerCannotCloseWithFewerThanTwoBidsBeforeDeadline() public {
        _submit(ALICE, 150);

        vm.expectRevert(BlindCircleSealedBidding.NotEnoughBids.selector);
        vm.prank(ORGANIZER);
        auction.closeBidding();
    }

    function testAnyoneCanCloseAfterDeadlineWithZeroBids() public {
        vm.warp(auction.biddingDeadline());

        vm.prank(BOB);
        auction.closeBidding();
        _reveal();

        assertEq(auction.winner(), address(0));
        assertEq(auction.winningDiscountBps(), 0);
        assertEq(uint8(auction.phase()), uint8(BlindCircleSealedBidding.Phase.Revealed));
    }

    function testCannotCloseBiddingTwice() public {
        _submit(ALICE, 100);
        _submit(BOB, 200);

        vm.prank(ORGANIZER);
        auction.closeBidding();

        vm.expectRevert(BlindCircleSealedBidding.BiddingNotOpen.selector);
        vm.prank(ORGANIZER);
        auction.closeBidding();
    }

    function testCannotRevealBeforeClose() public {
        vm.expectRevert(BlindCircleSealedBidding.ResultNotReady.selector);
        auction.revealResult(new bytes(64), new bytes(0));
    }

    function testCannotRevealTwice() public {
        _submit(ALICE, 300);
        _submit(BOB, 200);

        vm.prank(ORGANIZER);
        auction.closeBidding();
        _reveal();

        vm.expectRevert(BlindCircleSealedBidding.ResultAlreadyRevealed.selector);
        auction.revealResult(new bytes(64), new bytes(0));
    }

    function testRevealRejectsWrongPayloadLength() public {
        _submit(ALICE, 300);
        _submit(BOB, 200);

        vm.prank(ORGANIZER);
        auction.closeBidding();

        vm.expectRevert(BlindCircleSealedBidding.InvalidDecryptionPayload.selector);
        auction.revealResult(new bytes(32), new bytes(0));
    }

    function testRevealRejectsTamperedProof() public {
        _submit(ALICE, 300);
        _submit(BOB, 200);

        vm.prank(ORGANIZER);
        auction.closeBidding();

        (bytes32 discountHandle, bytes32 winnerHandle) = auction.encryptedResultHandles();
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = discountHandle;
        handles[1] = winnerHandle;

        (Plaintexts memory cleartexts, bytes memory proof) = decryptPublicWithSignatures(handles);
        assertGt(proof.length, 0);
        proof[0] ^= 0x01;

        vm.expectRevert();
        auction.revealResult(cleartexts.abiEncoded(), proof);
    }

    function testConstructorRejectsInvalidInputs() public {
        address[] memory valid = new address[](2);
        valid[0] = ALICE;
        valid[1] = BOB;

        vm.expectRevert(BlindCircleSealedBidding.ZeroOrganizer.selector);
        new BlindCircleSealedBidding(address(0), 1, valid);

        address[] memory tooFew = new address[](1);
        tooFew[0] = ALICE;
        vm.expectRevert(BlindCircleSealedBidding.InvalidMemberCount.selector);
        new BlindCircleSealedBidding(ORGANIZER, 1, tooFew);

        address[] memory withZero = new address[](2);
        withZero[0] = ALICE;
        withZero[1] = address(0);
        vm.expectRevert(BlindCircleSealedBidding.InvalidMemberAddress.selector);
        new BlindCircleSealedBidding(ORGANIZER, 1, withZero);

        address[] memory dup = new address[](2);
        dup[0] = ALICE;
        dup[1] = ALICE;
        vm.expectRevert(
            abi.encodeWithSelector(BlindCircleSealedBidding.DuplicateMember.selector, ALICE)
        );
        new BlindCircleSealedBidding(ORGANIZER, 1, dup);
    }

    function _submit(address member, uint64 discountBps) internal {
        (externalEuint64 encryptedBid, bytes memory proof) =
            encryptUint64(discountBps, address(auction), member);

        vm.prank(member);
        auction.submitBid(encryptedBid, proof);
    }

    function _reveal() internal {
        (bytes32 discountHandle, bytes32 winnerHandle) = auction.encryptedResultHandles();

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = discountHandle;
        handles[1] = winnerHandle;

        (Plaintexts memory cleartexts, bytes memory proof) = decryptPublicWithSignatures(handles);
        auction.revealResult(cleartexts.abiEncoded(), proof);
    }
}
