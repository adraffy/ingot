// Each call is a deliberate mistake; tsc fails if any of them stops being a type error.
import { encodeFunctionData } from "viem";
import { Vault } from "./contracts/Vault.sol";

// @ts-expect-error misspelled function name
encodeFunctionData({ abi: Vault.abi, functionName: "witdraw", args: [1n] });
// @ts-expect-error string where uint256 (bigint) is required
encodeFunctionData({ abi: Vault.abi, functionName: "deposit", args: ["1"] });
encodeFunctionData({
  abi: Vault.abi,
  functionName: "withdraw",
  // @ts-expect-error second withdraw overload takes an address
  args: [1n, 2n],
});
