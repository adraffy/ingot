// Node runtime: `node --import @adraffy/ingot/register app.ts` makes `import { Vault } from "./Vault.sol"` work,
// including bare imports through Foundry remappings ("@openzeppelin/contracts/.../ERC20.sol").
import { fileURLToPath, pathToFileURL } from "node:url";
import { compileToJs, noteImport, resolveRemapped } from "./compile.js";

export function resolve(specifier, context, nextResolve) {
  const importer = context.parentURL?.startsWith("file:")
    ? fileURLToPath(context.parentURL)
    : null;
  const note = (result) => {
    if (
      importer &&
      result.url?.startsWith("file:") &&
      result.url.endsWith(".sol")
    )
      noteImport(fileURLToPath(result.url), importer);
    return result;
  };
  const file = importer && resolveRemapped(specifier, importer);
  if (file) return note({ url: pathToFileURL(file).href, shortCircuit: true });
  const result = nextResolve(specifier, context); // sync with registerHooks, a promise with register()
  return result instanceof Promise ? result.then(note) : note(result);
}

export function load(url, context, nextLoad) {
  if (!url.startsWith("file:") || !url.endsWith(".sol"))
    return nextLoad(url, context);
  return {
    format: "module",
    source: compileToJs(fileURLToPath(url)),
    shortCircuit: true,
  };
}
