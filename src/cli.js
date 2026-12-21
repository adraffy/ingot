#!/usr/bin/env node
// `ingot init`: wires a project up for .sol imports. (tsc runs mapper.js directly, not this file.)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadRemappings } from "./compile.js";

const PACKAGE = "@adraffy/ingot";
const HELP = `Usage: ingot init [options]

Sets up the current project to import .sol files:
  tsconfig.json   adds the content mapper, and "paths" for your Foundry remappings
  package.json    adds a "check" script: tsc --runExternalCode
  bunfig.toml     preloads the Bun plugin (Bun projects only)

Existing settings are kept. Run it again after adding remappings to refresh "paths".

Options:
  --root <dir>   project folder (default: current folder)
  --bun          set up bunfig.toml even without a bun lockfile
  --no-bun       skip bunfig.toml
  --dry-run      show what would change without writing
`;

const args = process.argv.slice(2);
if (args[0] !== "init" || args.includes("-h") || args.includes("--help")) {
  process.stdout.write(HELP);
  process.exit(
    args[0] === "init" ||
      args.length === 0 ||
      args.includes("-h") ||
      args.includes("--help")
      ? 0
      : 1,
  );
}
const flag = (name) => args.includes(name);
const rootArg = args.indexOf("--root");
const root = resolve(rootArg >= 0 ? (args[rootArg + 1] ?? ".") : ".");
const dryRun = flag("--dry-run");
const useBun = flag("--no-bun")
  ? false
  : flag("--bun") ||
    ["bun.lock", "bun.lockb"].some((f) => existsSync(join(root, f)));

const report = [];
const write = (file, text) => {
  if (!dryRun) writeFileSync(join(root, file), text);
};
const readJson = (file) => {
  const text = readFileSync(join(root, file), "utf8");
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  } // JSONC (comments, trailing commas): don't rewrite
};

// ---------- tsconfig.json ----------

const remappings = loadRemappings(root);
const paths = {};
for (const line of remappings) {
  const eq = line.indexOf("=");
  if (eq < 0 || line.slice(0, eq).includes(":")) continue; // context-specific remappings can't be expressed as paths
  const prefix = line.slice(0, eq),
    target = line.slice(eq + 1).replace(/^\.\//, "");
  paths[`${prefix}*`] = [`./${target}*`];
}

if (!existsSync(join(root, "tsconfig.json"))) {
  const tsconfig = {
    compilerOptions: {
      target: "esnext",
      module: "preserve",
      moduleResolution: "bundler",
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      allowImportingTsExtensions: true,
      ...(Object.keys(paths).length && { paths }),
    },
    exclude: ["node_modules", "lib", "out", "cache"],
    contentMappers: [{ package: PACKAGE }],
  };
  write("tsconfig.json", `${JSON.stringify(tsconfig, null, 2)}\n`);
  report.push(
    `tsconfig.json: created, with the content mapper and ${count(paths, "remapping path")}`,
  );
} else {
  const tsconfig = readJson("tsconfig.json");
  if (!tsconfig) {
    report.push(
      `tsconfig.json: has comments or trailing commas, so it was left alone. Add this yourself:\n${indent(JSON.stringify({ compilerOptions: { paths }, contentMappers: [{ package: PACKAGE }] }, null, 2))}`,
    );
  } else {
    const changes = [];
    tsconfig.contentMappers ??= [];
    const mappers = tsconfig.contentMappers;
    if (!mappers.some((m) => m?.package === PACKAGE)) {
      mappers.push({ package: PACKAGE });
      changes.push("added the content mapper");
    }
    tsconfig.compilerOptions ??= {};
    tsconfig.compilerOptions.paths ??= {};
    const existing = tsconfig.compilerOptions.paths;
    let added = 0,
      updated = 0;
    for (const [key, value] of Object.entries(paths)) {
      if (!(key in existing)) added++;
      else if (JSON.stringify(existing[key]) !== JSON.stringify(value))
        updated++;
      else continue;
      existing[key] = value;
    }
    if (!Object.keys(existing).length) delete tsconfig.compilerOptions.paths;
    if (added) changes.push(`added ${count(added, "remapping path")}`);
    if (updated) changes.push(`updated ${count(updated, "remapping path")}`);
    if (changes.length)
      write("tsconfig.json", `${JSON.stringify(tsconfig, null, 2)}\n`);
    report.push(
      `tsconfig.json: ${changes.length ? changes.join(", ") : "already set up"}`,
    );
  }
}

// ---------- package.json ----------

const CHECK = "tsc --runExternalCode";
if (!existsSync(join(root, "package.json"))) {
  report.push(
    `package.json: not found, so no "check" script. Type-check with: ${CHECK}`,
  );
} else {
  const pkg = readJson("package.json");
  pkg.scripts ??= {};
  const scripts = pkg.scripts;
  if (scripts.check === undefined) {
    scripts.check = CHECK;
    write("package.json", `${JSON.stringify(pkg, null, 2)}\n`);
    report.push(`package.json: added "check": "${CHECK}"`);
  } else if (!scripts.check.includes("--runExternalCode")) {
    report.push(
      `package.json: "check" script already exists; it needs --runExternalCode for .sol types`,
    );
  } else {
    report.push(`package.json: "check" script already set up`);
  }
}

// ---------- bunfig.toml ----------

const PRELOAD = `${PACKAGE}/bun`;
if (useBun) {
  const file = join(root, "bunfig.toml");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (text.includes(PRELOAD)) {
    report.push("bunfig.toml: already preloads the Bun plugin");
  } else if (/^\s*preload\s*=/m.test(text.split(/^\s*\[/m)[0])) {
    // top-level keys only, not [test] etc.
    report.push(
      `bunfig.toml: already has a preload list; add "${PRELOAD}" to it`,
    );
  } else {
    // Top-level keys must come before any [table], so prepend.
    write(
      "bunfig.toml",
      `preload = ["${PRELOAD}"]\n` +
        (text && !text.startsWith("\n") ? "\n" : "") +
        text,
    );
    report.push(
      `bunfig.toml: ${text ? "added" : "created with"} preload = ["${PRELOAD}"]`,
    );
  }
} else {
  report.push(
    `bunfig.toml: skipped (no bun lockfile). For Node use: node --import ${PACKAGE}/register app.ts`,
  );
}

// ---------- checks ----------

const tsVersion = (() => {
  try {
    return JSON.parse(
      readFileSync(join(root, "node_modules/typescript/package.json"), "utf8"),
    ).version;
  } catch {
    return null;
  }
})();
const [major, minor] = (tsVersion ?? "0.0").split(".").map(Number);
if (!tsVersion)
  report.push(
    "warning: typescript is not installed; content mappers need typescript@^7.1",
  );
else if (major < 7 || (major === 7 && minor < 1))
  report.push(
    `warning: typescript ${tsVersion} is installed; content mappers need typescript@^7.1`,
  );
if (
  !existsSync(join(root, "foundry.toml")) &&
  !existsSync(join(root, "remappings.txt"))
)
  report.push(
    "note: no foundry.toml or remappings.txt here, so no remapping paths were added",
  );

console.log(
  (dryRun ? "ingot init --dry-run (nothing written):\n" : "ingot init:\n") +
    report.map((r) => `  ${r}`).join("\n"),
);

function count(n, noun) {
  const k = typeof n === "number" ? n : Object.keys(n).length;
  return `${k} ${noun}${k === 1 ? "" : "s"}`;
}
function indent(text) {
  return text
    .split("\n")
    .map((l) => `    ${l}`)
    .join("\n");
}
