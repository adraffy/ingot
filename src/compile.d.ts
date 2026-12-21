export type Project = {
  root: string;
  solc: string;
  remappings: string[];
  identity: string;
  watched: string[];
  allowPaths: string;
};
export type Diagnostic = {
  messageText: string;
  start: number;
  length: number;
  code: number;
};

/** Finds a solc binary: an explicit path, an svm-installed version, or the newest svm install. */
export declare function findSolc(option?: string): string;
/** Resolves solc and remappings (remappings.txt, else `forge remappings` when foundry.toml exists) for a project root. */
export declare function loadProject(
  root: string,
  options?: { solc?: string; remappings?: string[] },
): Project;
/** Nearest directory above `file` containing foundry.toml, remappings.txt or package.json. */
export declare function projectRootFor(file: string): string;
/** Compiles a .sol file from disk to plain JS module source; throws on solc errors. */
export declare function compileToJs(file: string): string;
/** Resolves a bare .sol import through the project's Foundry remappings (as solc would); null if none applies. */
export declare function resolveRemapped(
  specifier: string,
  importer: string,
): string | null;
/** Remappings from remappings.txt, else `forge remappings` when foundry.toml exists, else none. */
export declare function loadRemappings(root: string): string[];
/** Records which file imported a .sol file, so the runtime compiles it with the importer's project root. */
export declare function noteImport(file: string, importer: string): void;
