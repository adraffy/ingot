// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IVault {
    event Deposited(address indexed who, uint256 amount);
    function deposit(uint256 amount) external;
}
