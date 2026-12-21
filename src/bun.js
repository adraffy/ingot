// Bun runtime and bundler plugin for .sol imports.
//   runtime: bunfig.toml -> preload = ["@adraffy/ingot/bun"]   (or `bun --preload @adraffy/ingot/bun app.ts`)
//   bundler: import { ingot } from "@adraffy/ingot/bun"; await Bun.build({ ..., plugins: [ingot] })
import { dirname, isAbsolute, resolve } from "node:path";
import { compileToJs, noteImport, resolveRemapped } from "./compile.js";

export const ingot = {
  name: "@adraffy/ingot",
  setup(build) {
    // Relative imports, and bare imports through Foundry remappings; anything else falls back to Bun (e.g. tsconfig paths).
    build.onResolve({ filter: /\.sol$/ }, ({ path, importer }) => {
      if (!importer) return undefined;
      const file =
        path.startsWith(".") || isAbsolute(path)
          ? resolve(dirname(importer), path)
          : resolveRemapped(path, importer);
      if (!file) return undefined;
      noteImport(file, importer);
      return { path: file };
    });
    build.onLoad({ filter: /\.sol$/ }, ({ path }) => ({
      contents: compileToJs(path),
      loader: "js",
    }));
  },
};
export default ingot;

if (typeof Bun !== "undefined") Bun.plugin(ingot);
