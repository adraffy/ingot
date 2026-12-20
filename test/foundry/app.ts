// Type-level checks against a contract that imports OpenZeppelin from lib/ via remappings.
import { encodeFunctionData, type Address } from "viem";
import { Token } from "./src/Token.sol";

export function calls(to: Address) {
  return [
    encodeFunctionData({ abi: Token.abi, functionName: "mint", args: [to, 1n] }), // Token
    encodeFunctionData({ abi: Token.abi, functionName: "transfer", args: [to, 1n] }), // inherited from ERC20
    encodeFunctionData({ abi: Token.abi, functionName: "transferOwnership", args: [to] }), // inherited from Ownable
  ];
}

// @ts-expect-error mint takes (address, uint256)
encodeFunctionData({ abi: Token.abi, functionName: "mint", args: [1n] });
// @ts-expect-error renounceOwnership takes no args
encodeFunctionData({ abi: Token.abi, functionName: "renounceOwnership", args: [to()] });
declare function to(): Address;
