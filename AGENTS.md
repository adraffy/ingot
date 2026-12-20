# AGENTS.md

Notes for coding agents working on `@adraffy/ingot`, a TypeScript 7.1 content mapper that lets `.sol` files be imported as typed modules. See `README.md` for what users see.

## Layout

```
src/
  mapper.js     JSON-RPC process that tsc / the language server spawns (entry point)
  compile.js    solc invocation, ABI ↔ AST matching, virtual-module emit (shared by everything)
  loader.js     Node module hook  (registered by register.js)
  bun.js        Bun plugin, also self-registers when imported as a preload
  *.d.ts        hand-written declarations for the package exports
test/
  contracts/    Vault.sol, IVault.sol fixtures
  app.ts        viem usage that must type-check
  bad.ts        mistakes that must stay errors (@ts-expect-error)
  run.ts        runtime test (Node and Bun)
  lsp.mjs       minimal LSP client: definition/hover into .sol
  foundry/      real Foundry project; OpenZeppelin + forge-std are git submodules in lib/
```

Plain ESM JavaScript, no build step: what's in `src/` is what ships. When you change an export's shape, update the matching `.d.ts` by hand.

## Commands

```sh
git submodule update --init   # test/foundry/lib, if missing
npm install
npm test                      # tsc on test/, Node runtime, Bun runtime, test/foundry
npm run test:lsp              # go-to-definition + hover through `tsc --lsp`
INGOT_LOG=/tmp/ingot.log npm run test:types   # log protocol traffic and compile times
```

Run `npm test` and `npm run test:lsp` before committing. Needs Node, Bun, Foundry (forge) and an svm-installed solc (`forge build` once installs one).

## The content mapper protocol

There are no official docs yet. The source of truth is the schema shipped with TypeScript:
`node_modules/typescript/schemas/contentmapper.schema.json` (methods `initialize`, `openProject`, `closeProject`, `transform`). The tsconfig side is `contentMappers` in `node_modules/typescript/schemas/tsconfig.schema.json`. The package side is `typescript.contentMapper` in our `package.json` (`exec`, `extensions`, `dynamicConfig`).

Things learned the hard way:

- **Offsets are UTF-8 bytes.** ingot negotiates `positionEncoding: "utf-8"`, which matches solc's `src` offsets. The generated text is ASCII; if you add non-ASCII to it, the `Buffer.byteLength` bookkeeping in `emit()` must stay byte-based.
- **Span segments must be ordered and disjoint in both the virtual and the original text.** solc returns ABI entries in its own order, so `annotateAbi()` sorts entries by their Solidity source position before emitting. Entries with no location in this file (inherited, constructor) go last and get no mapping.
- **Mappings are verbatim (kind 0) with Rename disabled.** Renaming from TS would only edit the declaration in the `.sol` file, not Solidity callers.
- **`dynamicConfig: true`** lets `openProject` return `configIdentity` + `watchedFiles` (`foundry.toml`, `remappings.txt`). Without it, a non-empty identity is rejected.
- **Diagnostics** go in `TransformResult.diagnostics` in original-file coordinates. Only solc `severity: "error"` is reported; errors in imported files are reported at offset 0 with the file name in the message.
- **Transport:** `mapper.js` accepts both `Content-Length` framing and newline-delimited JSON, and answers in whichever the host used.
- **`--runExternalCode`** is required for `tsc` to run any mapper. The language server also refuses a mapper package that lives outside the open workspace, which is why `test/lsp.mjs` opens the repo root.

## Gotchas

- **Self-dependency:** `package.json` has `"@adraffy/ingot": "file:."`. `tsc` resolves `contentMappers[].package` through `node_modules`, so the repo installs itself; the tests then use the package exactly as a consumer would. Don't remove it.
- **ABI only, no bytecode:** solc is asked for `abi` + `ast` only, which skips codegen and makes foundry.toml optimizer settings irrelevant. This was a deliberate choice; don't add bytecode back without asking.
- **Project root** is the folder of `tsconfig.json` (or `options.root`, resolved relative to it). It is solc's `--base-path`, and remappings come from `remappings.txt` or `forge remappings` there. The runtime loaders don't see tsconfig options; they walk up to the nearest `foundry.toml` / `remappings.txt` / `package.json`.
- **solc selection** (`findSolc`): an explicit path, an svm version, or the newest under `~/Library/Application Support/svm` or `~/.svm`. The `pragma` and `solc_version` are ignored.
- **ABI ↔ AST matching** (`annotateAbi`) pairs entries by type, name and arity. Use `Object.hasOwn` for lookups keyed by ABI `type`: `"constructor"` collides with `Object.prototype.constructor`.
- **`typescript/lib/getExePath.js`** is not in typescript's `exports` and takes `{ fs, module, path, url }`; see `test/lsp.mjs`.
- **Go-to-definition from viem call sites** (`contract.read.x`, `functionName: "x"`) returns nothing. This is the same with a plain `.ts` ABI, so it's not a mapper bug.
