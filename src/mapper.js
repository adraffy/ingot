#!/usr/bin/env node
// @adraffy/ingot: TypeScript 7.1 content mapper for .sol files: JSON-RPC 2.0 over stdio.
import { appendFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { compile, emit, loadProject, projectRootFor } from "./compile.js";

const LOG = process.env.INGOT_LOG;
const log = (...a) =>
  LOG &&
  appendFileSync(
    LOG,
    a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ") +
      "\n",
  );

const projects = new Map(); // projectHandle -> project
let encoding = "utf-8";

const handlers = {
  initialize(params) {
    encoding = params.positionEncodings?.includes("utf-8") ? "utf-8" : "utf-16";
    return { positionEncoding: encoding, diagnosticSource: "solc" };
  },

  openProject({ configFileName, projectHandle, options }) {
    const base = configFileName ? dirname(configFileName) : process.cwd();
    const root = options?.root ? resolve(base, options.root) : base; // options.root is relative to tsconfig.json
    try {
      const p = loadProject(root, options ?? {});
      projects.set(projectHandle, p);
      return { configIdentity: p.identity, watchedFiles: p.watched };
    } catch (e) {
      return {
        configIdentity: "error",
        optionDiagnostics: [
          { path: ["solc"], messageText: e.message, code: 1 },
        ],
      };
    }
  },

  closeProject({ projectHandle }) {
    projects.delete(projectHandle);
    return null;
  },

  transform({ fileName, content, projectHandle }) {
    const project =
      projects.get(projectHandle) ?? loadProject(projectRootFor(fileName));
    const t0 = performance.now();
    const result = compile(project, fileName, content);
    const { text, mappings } = emit(result, { ts: true });
    log(
      "transform",
      fileName,
      `${(performance.now() - t0).toFixed(0)}ms`,
      `${result.contracts.length} contracts`,
      `${result.diagnostics.length} errors`,
    );
    let diagnostics = result.diagnostics;
    if (encoding === "utf-16") {
      // solc reports UTF-8 byte offsets; the generated text is ASCII so only original offsets need converting.
      const buf = Buffer.from(content);
      const u16 = (b) => buf.subarray(0, b).toString().length;
      for (const m of mappings) {
        const s = u16(m[2]);
        m[3] = u16(m[2] + m[3]) - s;
        m[2] = s;
      }
      diagnostics = diagnostics.map((d) => {
        const s = u16(d.start);
        return { ...d, start: s, length: u16(d.start + d.length) - s };
      });
    }
    return { text, extension: ".ts", mappings, diagnostics };
  },
};

// ---------- transport: LSP-style Content-Length framing, or newline-delimited JSON ----------

let buf = Buffer.alloc(0);
let framing = null; // "headers" | "lines"

process.stdin.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  if (!framing)
    framing = buf
      .toString("utf8", 0, Math.min(buf.length, 15))
      .startsWith("Content-Length")
      ? "headers"
      : "lines";
  for (;;) {
    let body;
    if (framing === "headers") {
      const sep = buf.indexOf("\r\n\r\n");
      if (sep < 0) return;
      const len = Number(
        /Content-Length:\s*(\d+)/i.exec(buf.toString("utf8", 0, sep))?.[1],
      );
      if (buf.length < sep + 4 + len) return;
      body = buf.toString("utf8", sep + 4, sep + 4 + len);
      buf = buf.subarray(sep + 4 + len);
    } else {
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      body = buf.toString("utf8", 0, nl).trim();
      buf = buf.subarray(nl + 1);
      if (!body) continue;
    }
    handle(JSON.parse(body));
  }
});
process.stdin.on("end", () => process.exit(0));

function send(msg) {
  const json = JSON.stringify(msg);
  log("<-", json.length > 400 ? `${json.slice(0, 400)}…` : json);
  if (framing === "headers")
    process.stdout.write(
      `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`,
    );
  else process.stdout.write(`${json}\n`);
}

function handle(msg) {
  log(
    "->",
    msg.method ?? "(response)",
    msg.method === "transform" ? msg.params.fileName : (msg.params ?? ""),
  );
  if (msg.id === undefined) return; // notification
  const fn = handlers[msg.method];
  if (!fn)
    return send({
      jsonrpc: "2.0",
      id: msg.id,
      error: { code: -32601, message: `Method not found: ${msg.method}` },
    });
  try {
    send({ jsonrpc: "2.0", id: msg.id, result: fn(msg.params ?? {}) });
  } catch (e) {
    send({
      jsonrpc: "2.0",
      id: msg.id,
      error: { code: -32603, message: String(e?.stack ?? e) },
    });
  }
}
