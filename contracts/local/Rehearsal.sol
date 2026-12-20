// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.30;
import "../MirageRegistry.sol";

contract LocalRegistry is RegistryCore {
    constructor(address mock)
        RegistryCore(mock, keccak256("mirage.local.spot.v1"), 2, 0, 1)
    {
        if (block.chainid != 31337) revert WrongNetwork();
    }
}

// Only the local test harness accepts raw data. No setter lives in RegistryCore.
contract LocalFeed {
    bytes private payload;
    bool private unavailable;
    constructor() { require(block.chainid == 31337); }
    function load(bytes calldata raw, bool fail) external {
        payload = raw;
        unavailable = fail;
    }
    fallback(bytes calldata input) external returns (bytes memory) {
        require(!unavailable && bytes4(input) == ISpotBook.snapshot.selector);
        return payload;
    }
}
