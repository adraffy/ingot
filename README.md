# @adraffy/ingot

Import Solidity files as typed modules.

```ts
import { Token } from "./src/Token.sol";

encodeFunctionData({ abi: Token.abi, functionName: "mint", args: [to, 1n] }); // fully typed
```

ingot is a [content mapper](https://colinhacks.com/essays/typescript-content-mappers) for TypeScript 7.1. When `tsc` or your editor sees a `.sol` import, it hands the file to ingot. ingot compiles it with solc and returns a virtual module with each contract's ABI `as const`. No codegen step, and no generated files on disk: edit the contract and the types follow.

- ABI types for viem, abitype, wagmi, or anything else that reads a literal ABI
- solc errors are reported by `tsc` at the right line and column in the `.sol` file
- Go-to-definition on an imported contract jumps to it in the Solidity source
- Works with Foundry projects: `lib/` dependencies via remappings
- Runtime support for Node and Bun, including `Bun.build`

## Requirements

- **TypeScript 7.1+** (the Go-based compiler; content mappers are new in 7.1)
- **Node**: the mapper process runs under `node`, even in Bun projects
- **solc**, installed by Foundry: run `forge build` once and Foundry downloads it

## Setup

Install it next to TypeScript, then run `ingot init` in the folder with your `foundry.toml`:

```sh
bun add -d typescript@^7.1 @adraffy/ingot
bunx ingot init
```

`ingot init` does the setup below for you:

- **`tsconfig.json`**: creates it, or adds the content mapper to yours, plus a `paths` entry for each Foundry remapping (see [Importing through remappings](#importing-through-remappings))
- **`package.json`**: adds a `"check": "tsc --runExternalCode"` script
- **`bunfig.toml`**: preloads the Bun plugin, if the project has a bun lockfile (`--bun` / `--no-bun` to choose)

It keeps your existing settings and is safe to re-run: do so after `forge install` to refresh `paths`. `--dry-run` shows the changes without writing. A `tsconfig.json` with comments is left alone; `init` prints what to add instead.

### Manual setup

Register ingot in `tsconfig.json`. Put `tsconfig.json` in the same folder as `foundry.toml`: that folder is the root ingot uses for imports and remappings.

```json
{
  "compilerOptions": {
    "strict": true,
    "noEmit": true,
    "module": "preserve",
    "moduleResolution": "bundler",
    "skipLibCheck": true
  },
  "contentMappers": [{ "package": "@adraffy/ingot" }]
}
```

```
my-project/
├── foundry.toml
├── lib/            forge install …
├── src/Token.sol
├── tsconfig.json
├── bunfig.toml     only needed for runtime imports
└── app.ts
```

Type-check with `--runExternalCode`. TypeScript won't run a content mapper without it:

```json
"scripts": { "check": "tsc --runExternalCode" }
```

Bun and Node strip types without checking them, so this script (or your editor) is the only place type errors and Solidity errors show up.

## What you get

Each contract in the file becomes a named export:

```ts
export const Token = {
  contractName: "Token",
  sourceName: "src/Token.sol", // relative to the project root
  abi: [
    /* full ABI, as const, including inherited functions */
  ],
} as const;
```

`sourceName` and `contractName` together match Foundry's contract id: `` `${Token.sourceName}:${Token.contractName}` `` is `"src/Token.sol:Token"`, the same string `forge inspect` and `forge verify-contract` take. Both are literal types.

Interfaces, abstract contracts and libraries are exported too. There is no bytecode: ingot asks solc for the ABI only, so compiling is fast and your `foundry.toml` optimizer settings don't matter.

## Importing through remappings

You can import a dependency's contracts with the same path you'd use in Solidity:

```ts
import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
```

TypeScript resolves the import path itself and doesn't know about Foundry remappings, so add a matching `paths` entry to `tsconfig.json` for each remapping you import from in TypeScript:

```json
"compilerOptions": {
  "paths": { "@openzeppelin/contracts/*": ["./lib/openzeppelin-contracts/contracts/*"] }
}
```

At runtime, the Node loader and the Bun plugin resolve these imports through your remappings directly, so `paths` is only needed for type-checking. Imports _inside_ `.sol` files never need `paths`: solc gets the remappings from ingot.

## Runtime

TypeScript only type-checks content-mapped files; it never emits them. If your code uses a `.sol` import at runtime, as viem calls do, add the loader for your runtime:

**Bun**, in `bunfig.toml`:

```toml
preload = ["@adraffy/ingot/bun"]
```

**Node**:

```sh
node --import @adraffy/ingot/register app.ts
```

**Bundling with Bun**: the ABI is written into the bundle, so the output runs without solc or the plugin.

```ts
import { ingot } from "@adraffy/ingot/bun";

await Bun.build({
  entrypoints: ["./app.ts"],
  outdir: "./dist",
  plugins: [ingot],
});
```

Vite, webpack and other bundlers are not supported yet.

`import type` and `typeof Token.abi` need no loader.

## Editor

VS Code needs the TypeScript 7 extension, and the workspace must be trusted before it will run a content mapper. The mapper package also has to be inside the open workspace (normally it is, in `node_modules`).

## Options

Options go in the `tsconfig.json` entry:

```json
"contentMappers": [{
  "package": "@adraffy/ingot",
  "options": { "root": "../contracts", "solc": "0.8.24" }
}]
```

| Option       | Default                                   | Meaning                                                                          |
| ------------ | ----------------------------------------- | -------------------------------------------------------------------------------- |
| `root`       | folder of `tsconfig.json`                 | Project root for imports and remappings, relative to `tsconfig.json`             |
| `solc`       | newest solc Foundry has installed         | A version Foundry has installed (`"0.8.24"`) or a path to a solc binary          |
| `remappings` | `remappings.txt`, else `forge remappings` | Remappings to use instead, e.g. `["@oz/=lib/openzeppelin-contracts/contracts/"]` |

Remappings come from `remappings.txt` if it exists, otherwise from `forge remappings` when there is a `foundry.toml`. Changes to either file are picked up.

The Node and Bun loaders don't read these options. They use the nearest folder above the importing file that has a `tsconfig.json`, `foundry.toml`, `remappings.txt` or `package.json`, and the newest installed solc.

## Limitations

- **solc version**: ingot uses the newest solc Foundry has installed, not the file's `pragma` or `foundry.toml`'s `solc_version`. Set `options.solc` if a contract needs an older compiler.
- **Go-to-definition from call sites**: jumping from `contract.read.balanceOf` or `functionName: "withdraw"` to the Solidity function doesn't work. The same is true for a plain `.ts` ABI, so this comes from how viem builds its types.
- **Imported files**: if `A.sol` imports `B.sol` and only `B.sol` changes, `A.sol`'s types may not update until `A.sol` changes or the project reloads. Untested.
- **Rename**: renaming a contract or function from TypeScript is disabled, since it would only change the declaration, not Solidity callers.

## Development

```sh
git clone --recurse-submodules https://github.com/adraffy/ingot.git
npm install
npm test           # types, Node runtime, Bun runtime, Foundry fixture
npm run test:lsp   # go-to-definition and hover through the language server
npm run lint       # Biome; `npm run format` to fix
```

- `test/`: contracts, viem usage that must type-check, and deliberate mistakes marked `@ts-expect-error`
- `test/foundry/`: a Foundry project with OpenZeppelin and forge-std installed in `lib/` as git submodules (`git submodule update --init` if you cloned without them)

The repo installs itself (`"@adraffy/ingot": "file:."`) so the tests use the package exactly as another project would.

Set `INGOT_LOG=/path/to/file.log` to log the mapper's protocol traffic and compile times.

## License

MIT
