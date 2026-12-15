import { readFileSync } from "node:fs";

// Same hand-off as worker.ts: the compiled Rust comp engine on globalThis.
(globalThis as { __HRP_COMP_WASM?: WebAssembly.Module }).__HRP_COMP_WASM = new WebAssembly.Module(
  readFileSync(new URL("./src/lib/comp/comp.wasm", import.meta.url)),
);
