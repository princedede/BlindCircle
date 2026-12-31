// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console2} from "forge-std/Script.sol";
import {BlindCircleSealedBidding} from "../src/BlindCircleSealedBidding.sol";

/// @notice Deploy one BlindCircleSealedBidding cycle to BNB Chain (Testnet 97, Mainnet 56, or local 31337).
/// @dev Required env vars:
///      - ORGANIZER_ADDRESS: organizer address allowed to close early once 2+ bids are submitted
///      - MEMBER_ADDRESSES: comma-separated list of at least 2 unique non-zero member addresses
///      Optional env vars:
///      - CYCLE_ID: numeric cycle identifier (default: 1)
///      Pass your signer via Foundry flags (--account, --private-key, or --ledger).
contract DeployBlindCircle is Script {
    error UnsupportedChain(uint256 chainId);

    function run() external returns (BlindCircleSealedBidding deployed) {
        if (block.chainid != 97 && block.chainid != 56 && block.chainid != 31337) {
            revert UnsupportedChain(block.chainid);
        }

        address organizer = vm.envAddress("ORGANIZER_ADDRESS");
        uint64 cycleId = uint64(vm.envOr("CYCLE_ID", uint256(1)));
        address[] memory members = vm.envAddress("MEMBER_ADDRESSES", ",");

        vm.startBroadcast();
        deployed = new BlindCircleSealedBidding(organizer, cycleId, members);
        vm.stopBroadcast();

        console2.log("BlindCircleSealedBidding deployed");
        console2.log("  chainId:         ", block.chainid);
        console2.log("  address:         ", address(deployed));
        console2.log("  organizer:       ", deployed.organizer());
        console2.log("  cycleId:         ", deployed.cycleId());
        console2.log("  memberCount:     ", deployed.memberCount());
        console2.log("  biddingDeadline: ", deployed.biddingDeadline());
    }
}
