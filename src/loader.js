// Node runtime: `node --import @adraffy/ingot/register app.ts` makes `import { Vault } from "./Vault.sol"` work,
// including bare imports through Foundry remappings ("@openzeppelin/contracts/.../ERC20.sol").
import { fileURLToPath, pathToFileURL } from "node:url";
import { compileToJs, resolveRemapped } from "./compile.js";

export function resolve(specifier, context, nextResolve) {
  if (context.parentURL?.startsWith("file:")) {
    const file = resolveRemapped(specifier, fileURLToPath(context.parentURL));
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export function load(url, context, nextLoad) {
  if (!url.startsWith("file:") || !url.endsWith(".sol")) return nextLoad(url, context);
  return { format: "module", source: compileToJs(fileURLToPath(url)), shortCircuit: true };
}
