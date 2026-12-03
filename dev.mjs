// Local dev server: serves the static app and routes /api/state to the Vercel function.
// Usage: node dev.mjs [port]   (no Vercel CLI needed; state is in memory unless BLOB_READ_WRITE_TOKEN is set)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import handler from "./api/state.js";

const PORT = +process.argv[2] || 5173;
const ROOT = new URL(".", import.meta.url).pathname;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".webp": "image/webp" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/state") {
    let raw = ""; for await (const c of req) raw += c;
    req.body = raw ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : undefined;
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
    return handler(req, res);
  }
  const p = normalize(join(ROOT, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname)));
  if (!p.startsWith(ROOT) || p.includes("/node_modules/") || p.includes("/.")) { res.statusCode = 404; return res.end("Not found"); }
  try { const b = await readFile(p); res.setHeader("content-type", TYPES[extname(p)] || "application/octet-stream"); res.end(b); }
  catch { res.statusCode = 404; res.end("Not found"); }
}).listen(PORT, () => console.log(`sameway dev on http://localhost:${PORT}`));
