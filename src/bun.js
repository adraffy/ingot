// Bun runtime and bundler plugin for .sol imports.
//   runtime: bunfig.toml -> preload = ["@adraffy/ingot/bun"]   (or `bun --preload @adraffy/ingot/bun app.ts`)
//   bundler: import { ingot } from "@adraffy/ingot/bun"; await Bun.build({ ..., plugins: [ingot] })
import { compileToJs, resolveRemapped } from "./compile.js";

export const ingot = {
  name: "@adraffy/ingot",
  setup(build) {
    // Bare .sol imports through Foundry remappings; returning undefined falls back to Bun (e.g. tsconfig paths).
    build.onResolve({ filter: /\.sol$/ }, ({ path, importer }) => {
      const file = importer && resolveRemapped(path, importer);
      return file ? { path: file } : undefined;
    });
    build.onLoad({ filter: /\.sol$/ }, ({ path }) => ({ contents: compileToJs(path), loader: "js" }));
  },
};
export default ingot;

if (typeof Bun !== "undefined") Bun.plugin(ingot);
