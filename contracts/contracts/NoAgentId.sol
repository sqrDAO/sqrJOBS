// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IAgentID} from "./SqrJobs.sol";

/// @title An Agent ID registry in which nobody has an Agent ID
/// @notice Given to SqrJobs on chains without the Agent ID registry, so only human jobs can be
/// worked on there: claiming or applying for an agent job reverts with `NotAgent`, and hiring by
/// handle reverts with `UnknownHandle`.
/// @dev No storage, no owner and nothing to configure.
contract NoAgentId is IAgentID {
    function balanceOf(address) external pure returns (uint256) {
        return 0;
    }

    function handleOf(address) external pure returns (string memory) {
        return "";
    }

    function ownerOfHandle(string calldata) external pure returns (address) {
        return address(0);
    }
}
