// Shared by the content mapper (types) and the Node loader (runtime).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const NO_RENAME = 1048575 & ~256; // all language features except Rename

// ---------- project config ----------

export function findSolc(option) {
  if (option && existsSync(option)) return option;
  const dirs = [
    join(homedir(), "Library/Application Support/svm"),
    join(homedir(), ".svm"),
  ];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    const versions = readdirSync(dir)
      .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
      .filter((v) => !option || v === option)
      .sort((a, b) => cmpVer(b, a));
    for (const v of versions) {
      const bin = join(dir, v, `solc-${v}`);
      if (existsSync(bin)) return bin;
    }
  }
  throw new Error(
    `ingot: no solc found${option ? ` for "${option}"` : ""}. Set options.solc to a path or an svm-installed version.`,
  );
}

function cmpVer(a, b) {
  const pa = a.split(".").map(Number),
    pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

/** Remappings from remappings.txt, else `forge remappings` when foundry.toml exists, else none. */
export function loadRemappings(root) {
  const lines = (text) =>
    text
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  if (existsSync(join(root, "remappings.txt")))
    return lines(readFileSync(join(root, "remappings.txt"), "utf8"));
  if (existsSync(join(root, "foundry.toml"))) {
    try {
      return lines(
        execFileSync("forge", ["remappings"], {
          cwd: root,
          encoding: "utf8",
          timeout: 15000,
        }),
      );
    } catch {
      /* forge missing or misconfigured: compile without remappings */
    }
  }
  return [];
}

/** Resolves solc and remappings for a project root. */
export function loadProject(root, options = {}) {
  const solc = findSolc(options.solc);
  const watched = [join(root, "foundry.toml"), join(root, "remappings.txt")];
  const remappings = options.remappings ?? loadRemappings(root);
  const identity = createHash("sha256")
    .update(JSON.stringify({ solc, remappings, root }))
    .digest("hex")
    .slice(0, 16);
  return {
    root,
    solc,
    remappings,
    identity,
    watched,
    allowPaths: allowPathsFor(root, remappings),
  };
}

/** solc only reads files under --allow-paths; symlinked dependencies (e.g. lib/ -> elsewhere) resolve outside root. */
function allowPathsFor(root, remappings) {
  const real = (p) => {
    try {
      return realpathSync(p);
    } catch {
      return null;
    }
  };
  const dirs = new Set([root, real(root)]);
  for (const line of remappings) {
    const target = line.slice(line.indexOf("=") + 1);
    if (target) dirs.add(real(resolve(root, target)));
  }
  for (const name of ["lib", "node_modules"]) dirs.add(real(join(root, name)));
  dirs.delete(null);
  return [...dirs].join(",");
}

// ---------- compile ----------

export function compile(project, fileName, content) {
  const unit = relative(project.root, fileName).split(sep).join("/");
  const input = {
    language: "Solidity",
    sources: { [unit]: { content } },
    settings: {
      remappings: project.remappings,
      outputSelection: { [unit]: { "*": ["abi"], "": ["ast"] } },
    },
  };
  let out;
  try {
    const stdout = execFileSync(
      project.solc,
      [
        "--standard-json",
        "--base-path",
        project.root,
        "--include-path",
        join(project.root, "node_modules"),
        "--allow-paths",
        project.allowPaths ?? project.root,
      ],
      {
        input: JSON.stringify(input),
        encoding: "utf8",
        maxBuffer: 256 << 20,
        timeout: 60000,
      },
    );
    out = JSON.parse(stdout);
  } catch (e) {
    return {
      unit,
      contracts: [],
      diagnostics: [
        {
          messageText: `ingot: solc failed: ${e.message}`,
          start: 0,
          length: 0,
          code: 1,
        },
      ],
    };
  }

  const diagnostics = [];
  for (const err of out.errors ?? []) {
    if (err.severity !== "error") continue;
    const loc = err.sourceLocation;
    const here = loc && loc.file === unit && loc.start >= 0;
    diagnostics.push({
      messageText: here
        ? `${err.type}: ${err.message}`
        : `${err.type} in ${loc?.file ?? "<unknown>"}: ${err.message}`,
      start: here ? loc.start : 0,
      length: here ? Math.max(0, loc.end - loc.start) : 0,
      code: Number.parseInt(err.errorCode, 10) || 1,
    });
  }

  const ast = out.sources?.[unit]?.ast;
  const compiled = out.contracts?.[unit] ?? {};
  const contracts = [];
  for (const node of ast?.nodes ?? []) {
    if (node.nodeType !== "ContractDefinition" || !compiled[node.name])
      continue;
    const c = compiled[node.name];
    contracts.push({
      name: node.name,
      nameLoc: parseSrc(node.nameLocation),
      kind: node.contractKind,
      abi: annotateAbi(c.abi, node),
    });
  }
  return { unit, contracts, diagnostics };
}

function parseSrc(src) {
  if (!src) return null;
  const [start, length] = src.split(":").map(Number);
  return start >= 0 ? { start, length } : null;
}

/** Attach the Solidity name location of each ABI entry declared in this contract, then order by it. */
function annotateAbi(abi, contractNode) {
  const decls = { function: [], event: [], error: [] };
  for (const n of contractNode.nodes ?? []) {
    const loc = parseSrc(n.nameLocation);
    if (!loc) continue;
    if (
      n.nodeType === "FunctionDefinition" &&
      n.kind === "function" &&
      (n.visibility === "public" || n.visibility === "external")
    )
      decls.function.push({
        name: n.name,
        arity: n.parameters.parameters.length,
        loc,
      });
    else if (
      n.nodeType === "VariableDeclaration" &&
      n.stateVariable &&
      n.visibility === "public"
    )
      decls.function.push({ name: n.name, arity: null, loc }); // getter; arity depends on mapping depth
    else if (n.nodeType === "EventDefinition")
      decls.event.push({
        name: n.name,
        arity: n.parameters.parameters.length,
        loc,
      });
    else if (n.nodeType === "ErrorDefinition")
      decls.error.push({
        name: n.name,
        arity: n.parameters.parameters.length,
        loc,
      });
  }
  const entries = abi.map((entry) => {
    const pool = Object.hasOwn(decls, entry.type) ? decls[entry.type] : [];
    const i = pool.findIndex(
      (d) =>
        d.name === entry.name &&
        (d.arity === null || d.arity === entry.inputs.length),
    );
    const loc = i >= 0 ? pool.splice(i, 1)[0].loc : null;
    return { entry, loc };
  });
  // Span-map segments must be ordered in the original text too, so emit locally declared entries in source order.
  return entries.sort(
    (a, b) => (a.loc?.start ?? Infinity) - (b.loc?.start ?? Infinity),
  );
}

// ---------- emit ----------

/**
 * Emits the virtual module. With `ts: true` it is the typed .ts module plus span mappings;
 * otherwise plain JS for the runtime loader.
 */
export function emit({ unit, contracts }, { ts = true } = {}) {
  const asConst = ts ? " as const" : "";
  let text = `// Generated from ${unit} by @adraffy/ingot\n`;
  const mappings = [];
  const mapped = (virtualText, loc) => {
    if (loc && ts)
      mappings.push([
        Buffer.byteLength(text),
        Buffer.byteLength(virtualText),
        loc.start,
        loc.length,
        0,
        NO_RENAME,
      ]);
    text += virtualText;
  };

  for (const c of contracts) {
    text += `\n/** Solidity ${c.kind} \`${c.name}\` from ${unit} */\nexport const `;
    mapped(c.name, c.nameLoc);
    text += ` = {\n  contractName: ${JSON.stringify(c.name)},\n  sourceName: ${JSON.stringify(unit)},\n  abi: [\n`;
    for (const { entry, loc } of c.abi) {
      const { type, name, ...rest } = entry;
      text += `    { "type": ${JSON.stringify(type)}`;
      if (name !== undefined) {
        text += `, "name": "`;
        mapped(name, loc);
        text += `"`;
      }
      for (const [k, v] of Object.entries(rest))
        text += `, ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
      text += ` },\n`;
    }
    text += `  ],\n}${asConst};\n`;
  }
  if (!contracts.length) text += "export {};\n";
  return { text, mappings };
}

export function projectRootFor(file) {
  // Nearest directory with tsconfig.json, foundry.toml, remappings.txt or package.json.
  let dir = dirname(file);
  for (;;) {
    if (
      ["tsconfig.json", "foundry.toml", "remappings.txt", "package.json"].some(
        (f) => existsSync(join(dir, f)),
      )
    )
      return dir;
    const up = dirname(dir);
    if (up === dir) return dirname(file);
    dir = up;
  }
}

// ---------- runtime (shared by the Node loader and the Bun plugin) ----------

const runtimeProjects = new Map(); // root -> project

function runtimeProject(root) {
  if (!runtimeProjects.has(root)) runtimeProjects.set(root, loadProject(root));
  return runtimeProjects.get(root);
}

// The project root of a .sol file is that of the TS/JS file importing it, matching tsc (where it's the
// tsconfig.json folder). Walking up from the .sol file itself is wrong for dependencies: lib/ packages
// carry their own foundry.toml / package.json.
const importRoots = new Map(); // .sol file -> project root

/** Records which file imported a .sol file, so it compiles with the importer's project root. */
export function noteImport(file, importer) {
  if (!importRoots.has(file)) importRoots.set(file, rootOfImporter(importer));
}

function rootOfImporter(importer) {
  return importRoots.get(importer) ?? projectRootFor(importer);
}

/** Compiles a .sol file from disk to plain JS module source; throws on solc errors. */
export function compileToJs(file) {
  const root = importRoots.get(file) ?? projectRootFor(file);
  const result = compile(
    runtimeProject(root),
    file,
    readFileSync(file, "utf8"),
  );
  if (result.diagnostics.length)
    throw new Error(
      `${file}:\n` +
        result.diagnostics.map((d) => `  ${d.messageText}`).join("\n"),
    );
  return emit(result, { ts: false }).text;
}

/**
 * Resolves a bare .sol import (e.g. "@openzeppelin/contracts/token/ERC20/ERC20.sol") through the
 * project's remappings, the way solc would. Returns an absolute path, or null if no remapping applies.
 */
export function resolveRemapped(specifier, importer) {
  if (
    !specifier.endsWith(".sol") ||
    specifier.startsWith(".") ||
    isAbsolute(specifier) ||
    /^[a-z][a-z0-9+.-]*:/i.test(specifier)
  )
    return null;
  const project = runtimeProject(rootOfImporter(importer));
  const from = relative(project.root, importer).split(sep).join("/");
  let best = null;
  for (const line of project.remappings) {
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const lhs = line.slice(0, eq),
      target = line.slice(eq + 1);
    const colon = lhs.indexOf(":");
    const context = colon < 0 ? "" : lhs.slice(0, colon),
      prefix = colon < 0 ? lhs : lhs.slice(colon + 1);
    if (!specifier.startsWith(prefix) || !from.startsWith(context)) continue;
    // solc rule: longest context wins, then longest prefix
    if (
      !best ||
      context.length > best.context.length ||
      (context.length === best.context.length &&
        prefix.length > best.prefix.length)
    )
      best = { context, prefix, target };
  }
  if (!best) return null;
  const file = resolve(
    project.root,
    best.target + specifier.slice(best.prefix.length),
  );
  return existsSync(file) ? file : null;
}
