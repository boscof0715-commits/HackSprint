// Local server for development and demos: serves the page and runs the same backend as production.
// Start with `npm start`, then open http://localhost:3000
import http from "node:http";
import os from "node:os";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import handler from "./api/state.js";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
const PUBLIC = new Set(["/index.html", "/app.js"]);

http.createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path === "/api/state") {
    let raw = "";
    for await (const chunk of req) { raw += chunk; if (raw.length > 500000) break; }
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (obj) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); };
    return handler(req, res);
  }
  const file = path === "/" ? "/index.html" : normalize(path);
  if (!PUBLIC.has(file)) { res.statusCode = 404; return res.end("Not found"); }
  try {
    const data = await readFile(join(ROOT, file));
    res.setHeader("Content-Type", MIME[extname(file)] || "application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.end(data);
  } catch { res.statusCode = 404; res.end("Not found"); }
}).listen(PORT, "0.0.0.0", () => {
  console.log(`Sameway is running: http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const n of list || []) if (n.family === "IPv4" && !n.internal) console.log(`On the same Wi-Fi:  http://${n.address}:${PORT}`);
});
