import module from "node:module";
import { load, resolve } from "./loader.js";

// registerHooks (sync, in-thread) is the replacement for the deprecated module.register().
if (module.registerHooks) module.registerHooks({ resolve, load });
else module.register("./loader.js", import.meta.url);
