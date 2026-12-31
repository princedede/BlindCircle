// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, eaddress, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title BlindCircleSealedBidding
/// @notice Sealed discount bidding for one fixed-membership savings cycle.
/// @dev This contract handles private bid comparison and result revelation only.
///      It does not custody contributions or transfer/payout funds.
contract BlindCircleSealedBidding is ZamaBscConfig {
    uint64 public constant MAX_DISCOUNT_BPS = 2_000;
    uint256 public constant MINIMUM_BIDS_TO_CLOSE = 2;

    enum Phase {
        Open,
        AwaitingReveal,
        Revealed
    }

    error ZeroOrganizer();
    error InvalidMemberCount();
    error InvalidMemberAddress();
    error DuplicateMember(address member);
    error NotOrganizer();
    error NotMember(address account);
    error BiddingClosed();
    error AlreadySubmitted();
    error NotEnoughBids();
    error ResultNotReady();
    error ResultAlreadyRevealed();
    error InvalidDecryptionPayload();
    error InvalidDecryptedResult();

    event BidSubmitted(address indexed member);
    event BiddingClosed(bytes32 indexed encryptedDiscountHandle, bytes32 indexed encryptedWinnerHandle);
    event ResultRevealed(address indexed winner, uint64 winningDiscountBps);

    address public immutable organizer;
    uint64 public immutable cycleId;
    uint16 public immutable memberCount;

    Phase public phase;
    uint16 public submittedCount;
    mapping(address => bool) public isMember;
    mapping(address => bool) public hasSubmitted;

    euint64 private _highestDiscountBps;
    eaddress private _encryptedWinner;

    address public winner;
    uint64 public winningDiscountBps;

    modifier onlyOrganizer() {
        if (msg.sender != organizer) revert NotOrganizer();
        _;
    }

    modifier onlyMember() {
        if (!isMember[msg.sender]) revert NotMember(msg.sender);
        _;
    }

    constructor(address organizer_, uint64 cycleId_, address[] memory members_) {
        if (organizer_ == address(0)) revert ZeroOrganizer();
        if (members_.length < 2 || members_.length > type(uint16).max) revert InvalidMemberCount();

        organizer = organizer_;
        cycleId = cycleId_;
        memberCount = uint16(members_.length);

        for (uint256 i; i < members_.length; ++i) {
            address member = members_[i];
            if (member == address(0)) revert InvalidMemberAddress();
            if (isMember[member]) revert DuplicateMember(member);
            isMember[member] = true;
        }

        _highestDiscountBps = FHE.asEuint64(0);
        _encryptedWinner = FHE.asEaddress(address(0));
        FHE.allowThis(_highestDiscountBps);
        FHE.allowThis(_encryptedWinner);
    }

    /// @notice Submit a privately encrypted discount offer, in basis points.
    /// @dev Offers outside 1..MAX_DISCOUNT_BPS are silently mapped to encrypted zero.
    ///      This avoids revealing whether an individual encrypted offer was out of range.
    ///      A zero offer never replaces the current winner.
    function submitBid(externalEuint64 encryptedDiscountBps, bytes calldata inputProof)
        external
        onlyMember
    {
        if (phase != Phase.Open) revert BiddingClosed();
        if (hasSubmitted[msg.sender]) revert AlreadySubmitted();

        euint64 submitted = FHE.fromExternal(encryptedDiscountBps, inputProof);
        euint64 zero = FHE.asEuint64(0);
        euint64 maximum = FHE.asEuint64(MAX_DISCOUNT_BPS);

        euint64 validDiscount = FHE.select(
            FHE.and(FHE.gt(submitted, zero), FHE.le(submitted, maximum)),
            submitted,
            zero
        );

        // Strictly greater preserves first-submitted-wins tie breaking.
        ebool shouldReplace = FHE.gt(validDiscount, _highestDiscountBps);
        _highestDiscountBps = FHE.select(shouldReplace, validDiscount, _highestDiscountBps);
        _encryptedWinner = FHE.select(
            shouldReplace,
            FHE.asEaddress(msg.sender),
            _encryptedWinner
        );

        FHE.allowThis(_highestDiscountBps);
        FHE.allowThis(_encryptedWinner);

        hasSubmitted[msg.sender] = true;
        unchecked {
            ++submittedCount;
        }

        emit BidSubmitted(msg.sender);
    }

    /// @notice End bidding and authorize public decryption of only the winning result.
    function closeBidding() external onlyOrganizer {
        if (phase != Phase.Open) revert BiddingClosed();
        if (submittedCount < MINIMUM_BIDS_TO_CLOSE) revert NotEnoughBids();

        phase = Phase.AwaitingReveal;
        FHE.makePubliclyDecryptable(_highestDiscountBps);
        FHE.makePubliclyDecryptable(_encryptedWinner);

        emit BiddingClosed(
            euint64.unwrap(_highestDiscountBps),
            eaddress.unwrap(_encryptedWinner)
        );
    }

    /// @notice Handles that an authorized relayer must publicly decrypt after closeBidding.
    /// @dev Handles are not exposed before bidding closes.
    function encryptedResultHandles()
        external
        view
        returns (bytes32 discountHandle, bytes32 winnerHandle)
    {
        if (phase == Phase.Open) revert ResultNotReady();
        return (
            euint64.unwrap(_highestDiscountBps),
            eaddress.unwrap(_encryptedWinner)
        );
    }

    /// @notice Verify the KMS proof and publish the winning discount and winner.
    /// @dev The clear payload is abi.encode(uint256[2]) in this order: discount, winner address.
    ///      The proof is checked against the exact encrypted handles stored by this contract.
    function revealResult(bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        if (phase != Phase.AwaitingReveal) {
            if (phase == Phase.Revealed) revert ResultAlreadyRevealed();
            revert ResultNotReady();
        }
        if (abiEncodedCleartexts.length != 128) revert InvalidDecryptionPayload();

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = euint64.unwrap(_highestDiscountBps);
        handles[1] = eaddress.unwrap(_encryptedWinner);

        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        uint256[] memory clearValues = abi.decode(abiEncodedCleartexts, (uint256[]));
        if (clearValues.length != 2 || clearValues[0] > MAX_DISCOUNT_BPS || clearValues[1] > type(uint160).max) {
            revert InvalidDecryptedResult();
        }

        uint64 clearDiscountBps = uint64(clearValues[0]);
        address clearWinner = address(uint160(clearValues[1]));

        if (clearDiscountBps > MAX_DISCOUNT_BPS) revert InvalidDecryptedResult();
        if (clearDiscountBps == 0) {
            if (clearWinner != address(0)) revert InvalidDecryptedResult();
        } else if (clearWinner == address(0) || !isMember[clearWinner]) {
            revert InvalidDecryptedResult();
        }

        winningDiscountBps = clearDiscountBps;
        winner = clearWinner;
        phase = Phase.Revealed;

        emit ResultRevealed(clearWinner, clearDiscountBps);
    }
}
