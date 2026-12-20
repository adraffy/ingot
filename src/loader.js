// Node runtime: `node --import @adraffy/ingot/register app.ts` makes `import { Vault } from "./Vault.sol"` work.
import { fileURLToPath } from "node:url";
import { compileToJs } from "./compile.js";

export async function load(url, context, nextLoad) {
  if (!url.startsWith("file:") || !url.endsWith(".sol")) return nextLoad(url, context);
  return { format: "module", source: compileToJs(fileURLToPath(url)), shortCircuit: true };
}
