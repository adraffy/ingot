import type { BunPlugin } from "bun";

/** Bun plugin that compiles imported .sol files with solc. Importing this module also registers it for the Bun runtime. */
export declare const ingot: BunPlugin;
export default ingot;
