// Minimal LSP client: opens test/<file> (default app.ts) in tsc --lsp and checks definition/hover into .sol files.
// Usage: node test/lsp.mjs [file.ts]
import { spawn } from "node:child_process";
import fs, { readFileSync } from "node:fs";
import module, { createRequire } from "node:module";
import path, { dirname } from "node:path";
import url, { fileURLToPath, pathToFileURL } from "node:url";

// getExePath.js is not in typescript's "exports", so load it by file path.
const { default: getExePath } = await import(
  pathToFileURL(
    createRequire(import.meta.url)
      .resolve("typescript/package.json")
      .replace(/package\.json$/, "lib/getExePath.js"),
  ).href
);
const root = dirname(fileURLToPath(import.meta.url));
const p = spawn(getExePath({ fs, module, path, url }), ["--lsp", "--stdio"], {
  cwd: root,
  env: process.env,
});
let buf = Buffer.alloc(0),
  id = 0;
const pending = new Map();
p.stderr.on("data", (d) => process.stderr.write(`[stderr] ${d}`));
p.stdout.on("data", (c) => {
  buf = Buffer.concat([buf, c]);
  for (;;) {
    const s = buf.indexOf("\r\n\r\n");
    if (s < 0) return;
    const n = +/Content-Length: (\d+)/.exec(buf.toString("utf8", 0, s))[1];
    if (buf.length < s + 4 + n) return;
    const m = JSON.parse(buf.toString("utf8", s + 4, s + 4 + n));
    buf = buf.subarray(s + 4 + n);
    if (m.id !== undefined && m.method) {
      // server->client request
      const result =
        m.method === "workspace/configuration"
          ? m.params.items.map(() => ({ runExternalCode: true }))
          : null;
      send({ jsonrpc: "2.0", id: m.id, result });
    } else if (m.id !== undefined) pending.get(m.id)?.(m);
    else if (
      m.method === "textDocument/publishDiagnostics" &&
      m.params.diagnostics.length
    )
      console.log(
        "diag",
        m.params.uri.split("/").pop(),
        m.params.diagnostics.map((d) => d.message).join(" | "),
      );
  }
});
const send = (m) => {
  const j = JSON.stringify(m);
  p.stdin.write(`Content-Length: ${Buffer.byteLength(j)}\r\n\r\n${j}`);
};
const req = (method, params) =>
  new Promise((r) => {
    const i = ++id;
    pending.set(i, r);
    send({ jsonrpc: "2.0", id: i, method, params });
  });
// Workspace = repo root: the language server refuses mapper packages outside the open workspace.
const rootUri = pathToFileURL(path.dirname(root)).href;
await req("initialize", {
  processId: process.pid,
  rootUri,
  capabilities: {},
  workspaceFolders: [{ uri: rootUri, name: "x" }],
  initializationOptions: { runExternalCode: true },
});
send({ jsonrpc: "2.0", method: "initialized", params: {} });
const file = `${root}/${process.argv[2] ?? "app.ts"}`,
  uri = pathToFileURL(file).href,
  text = readFileSync(file, "utf8");
send({
  jsonrpc: "2.0",
  method: "textDocument/didOpen",
  params: { textDocument: { uri, languageId: "typescript", version: 1, text } },
});
const at = (needle, nth = 0, off = 1) => {
  let i = -1;
  for (let k = 0; k <= nth; k++) i = text.indexOf(needle, i + 1);
  const pre = text.slice(0, i + off);
  const line = pre.split("\n").length - 1;
  return { line, character: pre.length - pre.lastIndexOf("\n") - 1 };
};
const show = (r) =>
  JSON.stringify(
    (Array.isArray(r) ? r : [r]).map(
      (l) =>
        l &&
        `${(l.uri ?? l.targetUri).split("/").pop()}:${(l.range ?? l.targetSelectionRange).start.line + 1}:${(l.range ?? l.targetSelectionRange).start.character + 1}`,
    ),
  );
for (const [label, needle, nth] of [
  ["Vault import", " Vault }", 0],
  ["read.balanceOf", "balanceOf(", 0],
  ['functionName "withdraw"', '"withdraw"', 0],
]) {
  const pos = at(needle, nth);
  const d = await req("textDocument/definition", {
    textDocument: { uri },
    position: pos,
  });
  console.log(
    `definition of ${label} ->`,
    d.error ? d.error.message : show(d.result),
  );
}
const h = await req("textDocument/hover", {
  textDocument: { uri },
  position: at("Vault.abi", 0),
});
console.log(
  "hover Vault ->",
  JSON.stringify(h.result?.contents ?? null).slice(0, 300),
);
p.kill();
process.exit(0);
