// Type-level checks against a contract that imports OpenZeppelin from lib/ via remappings.
import { type Address, encodeFunctionData } from "viem";
import { Token } from "./src/Token.sol";

export function calls(to: Address) {
  return [
    encodeFunctionData({
      abi: Token.abi,
      functionName: "mint",
      args: [to, 1n],
    }), // Token
    encodeFunctionData({
      abi: Token.abi,
      functionName: "transfer",
      args: [to, 1n],
    }), // inherited from ERC20
    encodeFunctionData({
      abi: Token.abi,
      functionName: "transferOwnership",
      args: [to],
    }), // inherited from Ownable
  ];
}

// @ts-expect-error mint takes (address, uint256)
encodeFunctionData({ abi: Token.abi, functionName: "mint", args: [1n] });
encodeFunctionData({
  abi: Token.abi,
  functionName: "renounceOwnership",
  // @ts-expect-error renounceOwnership takes no args
  args: [to()],
});
declare function to(): Address;

// Bare import through a remapping: tsconfig "paths" mirrors @openzeppelin/contracts/ for tsc.
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
export const transfer = (to: Address) =>
  encodeFunctionData({
    abi: ERC20.abi,
    functionName: "transfer",
    args: [to, 1n],
  });

// sourceName is the path relative to the project root, so `${sourceName}:${contractName}` is forge's contract id.
export const ids: [
  "src/Token.sol:Token",
  "lib/openzeppelin-contracts/contracts/token/ERC20/ERC20.sol:ERC20",
] = [
  `${Token.sourceName}:${Token.contractName}`,
  `${ERC20.sourceName}:${ERC20.contractName}`,
];
