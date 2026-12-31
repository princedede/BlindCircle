// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FhevmTest} from "forge-fhevm/FhevmTest.sol";
import {BlindCircleSealedBidding} from "../src/BlindCircleSealedBidding.sol";
import {FHE, euint64, eaddress, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

contract BlindCircleSealedBiddingTest is FhevmTest {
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
            encryptUint64(200, ALICE, address(auction));

        vm.expectRevert(BlindCircleSealedBidding.AlreadySubmitted.selector);
        vm.prank(ALICE);
        auction.submitBid(encryptedBid, proof);
    }

    function testNonMemberCannotSubmit() public {
        address outsider = address(0xBAD);
        (externalEuint64 encryptedBid, bytes memory proof) =
            encryptUint64(200, outsider, address(auction));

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

    function testCannotReadResultHandlesBeforeClose() public {
        vm.expectRevert(BlindCircleSealedBidding.ResultNotReady.selector);
        auction.encryptedResultHandles();
    }

    function _submit(address member, uint64 discountBps) internal {
        (externalEuint64 encryptedBid, bytes memory proof) =
            encryptUint64(discountBps, member, address(auction));

        vm.prank(member);
        auction.submitBid(encryptedBid, proof);
    }

    function _reveal() internal {
        (bytes32 discountHandle, bytes32 winnerHandle) = auction.encryptedResultHandles();

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = discountHandle;
        handles[1] = winnerHandle;

        assertTrue(FHE.isPubliclyDecryptable(euint64.wrap(discountHandle)));
        assertTrue(FHE.isPubliclyDecryptable(eaddress.wrap(winnerHandle)));

        uint256[] memory cleartexts = new uint256[](2);
        cleartexts[0] = decrypt(euint64.wrap(discountHandle));
        cleartexts[1] = uint256(uint160(decrypt(eaddress.wrap(winnerHandle))));

        bytes memory encodedCleartexts = abi.encode(cleartexts);
        bytes memory proof = buildDecryptionProof(handles, encodedCleartexts);
        auction.revealResult(encodedCleartexts, proof);
    }
}
