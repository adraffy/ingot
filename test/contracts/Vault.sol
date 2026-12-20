// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IVault} from "./IVault.sol";

contract Vault is IVault {
    error InsufficientBalance(uint256 have, uint256 want);

    mapping(address => uint256) public balanceOf;
    uint256 public totalDeposits;

    constructor(uint256 seed) {
        totalDeposits = seed;
    }

    function deposit(uint256 amount) external {
        balanceOf[msg.sender] += amount;
        totalDeposits += amount;
        emit Deposited(msg.sender, amount);
    }

    function withdraw(uint256 amount) external {
        withdraw(amount, msg.sender);
    }

    function withdraw(uint256 amount, address to) public returns (bool ok) {
        uint256 have = balanceOf[msg.sender];
        if (have < amount) revert InsufficientBalance(have, amount);
        balanceOf[msg.sender] = have - amount;
        totalDeposits -= amount;
        to; // unused
        return true;
    }
}

library Fees {
    function bps(uint256 x) internal pure returns (uint256) { return x / 100; }
}
