// Runtime half: `node --import @adraffy/ingot/register app.ts` makes `import { Counter } from "./Counter.sol"` work.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compile, emit, loadProject, projectRootFor } from "./compile.js";

const projects = new Map();

export async function load(url, context, nextLoad) {
  if (!url.startsWith("file:") || !url.endsWith(".sol")) return nextLoad(url, context);
  const file = fileURLToPath(url);
  const root = projectRootFor(file);
  if (!projects.has(root)) projects.set(root, loadProject(root));
  const result = compile(projects.get(root), file, readFileSync(file, "utf8"));
  if (result.diagnostics.length) throw new Error(`${file}:\n` + result.diagnostics.map((d) => `  ${d.messageText}`).join("\n"));
  return { format: "module", source: emit(result, { ts: false }).text, shortCircuit: true };
}
