import { toFunctionSelector } from "viem";
import { Token } from "./src/Token.sol";

const fns = Token.abi.filter((x) => x.type === "function");
console.log(`${fns.length} functions:`, fns.map((f) => `${f.name}=${toFunctionSelector(f)}`).join(" "));

// Resolved at runtime through foundry remappings by the Node loader / Bun plugin.
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
console.log(`remapped ${ERC20.contractName}:`, ERC20.abi.filter((x) => x.type === "function").length, "functions");
