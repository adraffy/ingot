// Runs `ingot init` on a fresh copy of the Foundry fixture (no tsconfig, no bunfig), then checks that
// tsc and Bun work with what it wrote, and that a second run changes nothing.
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = join(repo, "test/foundry");
const dir = mkdtempSync(join(tmpdir(), "ingot-init-"));
const run = (cmd, args) =>
  execFileSync(cmd, args, {
    cwd: dir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
const fail = (msg) => {
  console.error(`FAIL: ${msg}\n(left ${dir} for inspection)`);
  process.exit(1);
};

try {
  cpSync(join(fixture, "foundry.toml"), join(dir, "foundry.toml"));
  cpSync(join(fixture, "src"), join(dir, "src"), { recursive: true });
  symlinkSync(join(fixture, "lib"), join(dir, "lib"));
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"));
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "fresh", private: true, type: "module" }),
  );
  writeFileSync(join(dir, "bun.lock"), "{}\n");
  writeFileSync(
    join(dir, "app.ts"),
    `
import { Token } from "./src/Token.sol";
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
console.log(Token.contractName, ERC20.contractName);
`,
  );

  const first = run("node", [join(repo, "src/cli.js"), "init"]);
  console.log(first.trimEnd());
  const tsconfig = JSON.parse(readFileSync(join(dir, "tsconfig.json"), "utf8"));
  if (!tsconfig.compilerOptions.paths?.["@openzeppelin/contracts/*"])
    fail("no @openzeppelin/contracts/* path");
  if (
    !readFileSync(join(dir, "bunfig.toml"), "utf8").includes(
      "@adraffy/ingot/bun",
    )
  )
    fail("bunfig.toml has no preload");
  if (
    JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts
      ?.check !== "tsc --runExternalCode"
  )
    fail("no check script");

  run(join(repo, "node_modules/.bin/tsc"), ["-p", ".", "--runExternalCode"]);
  console.log("tsc: ok");
  const out = run("bun", ["run", "app.ts"]).trim();
  if (out !== "Token ERC20") fail(`bun run printed ${JSON.stringify(out)}`);
  console.log("bun run (bunfig preload): ok");

  const second = run("node", [join(repo, "src/cli.js"), "init"]);
  if (/created|added|updated/.test(second))
    fail(`second run changed something:\n${second}`);
  console.log("second run: no changes");
  rmSync(dir, { recursive: true });
} catch (e) {
  fail(e.stderr || e.stdout || e.message);
}
