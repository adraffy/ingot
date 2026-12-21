import { encodeFunctionData, toFunctionSelector } from "viem";
import { Vault } from "./contracts/Vault.sol";

const fns = Vault.abi.filter((x) => x.type === "function");
console.log(fns.map((f) => `${f.name} ${toFunctionSelector(f)}`).join("\n"));
console.log(
  encodeFunctionData({ abi: Vault.abi, functionName: "deposit", args: [42n] }),
);
if (Vault.sourceName !== "contracts/Vault.sol")
  throw new Error(`sourceName: ${Vault.sourceName}`);
