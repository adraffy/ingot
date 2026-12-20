import { toFunctionSelector } from "viem";
import { Token } from "./src/Token.sol";

const fns = Token.abi.filter((x) => x.type === "function");
console.log(`${fns.length} functions:`, fns.map((f) => `${f.name}=${toFunctionSelector(f)}`).join(" "));
