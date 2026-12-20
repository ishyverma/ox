// A preview server for the landing page that behaves like the real host:
// compressed responses and long caching for files that don't change.
// node site/serve.mjs [port]
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createBrotliCompress, createGzip } from "node:zlib";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.argv[2]) || 4400;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname);
  let file = normalize(join(root, path));
  if (!file.startsWith(root)) return void response.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file) || file.endsWith("serve.mjs")) return void response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  const ext = extname(file);
  const headers = {
    "content-type": TYPES[ext] ?? "application/octet-stream",
    // Revalidate everything: these files change under the same names while you work on them,
    // and a year-long cache would keep showing the old ones. The font never changes.
    "cache-control": ext === ".woff2" ? "public, max-age=31536000, immutable" : "no-cache",
    "last-modified": statSync(file).mtime.toUTCString(),
    "x-content-type-options": "nosniff",
    vary: "accept-encoding",
  };
  if (request.headers["if-modified-since"] === headers["last-modified"]) return void response.writeHead(304, headers).end();
  const accepts = String(request.headers["accept-encoding"] ?? "");
  const squeeze = ext !== ".woff2" && (accepts.includes("br") ? "br" : accepts.includes("gzip") ? "gzip" : "");
  if (squeeze) headers["content-encoding"] = squeeze;
  response.writeHead(200, headers);
  const stream = createReadStream(file);
  if (squeeze === "br") stream.pipe(createBrotliCompress()).pipe(response);
  else if (squeeze === "gzip") stream.pipe(createGzip()).pipe(response);
  else stream.pipe(response);
}).listen(port, "127.0.0.1", () => console.log(`ox landing page on http://localhost:${port}`));
