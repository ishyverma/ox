// node film/render.mjs [--frames 0,40,100-120] [--out dir] [--jobs 6]
// Draws the film with the Chrome on this machine: no packages. After retro-motion-film's renderer (MIT).
import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const arg = (name, or) => { const i = process.argv.indexOf("--" + name); return i < 0 ? or : process.argv[i + 1]; };
const out = resolve(arg("out", join(here, "out", "frames")));
mkdirSync(out, { recursive: true });
const chrome = [process.env.CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find((p) => p && existsSync(p));
if (!chrome) throw new Error("Chrome isn't installed where I looked. Set CHROME to its path.");
const list = arg("frames", "0-862").split(",").flatMap((part) => { const [a, b, step = 2] = part.split("-").map(Number); if (b === undefined) return [a]; const o = []; for (let f = a; f <= b; f += step) o.push(f); return o; });
const jobs = Math.min(Number(arg("jobs", 6)), list.length), kids = [], profiles = [];
let done = 0, got = 0;
const types = { ".html": "text/html", ".js": "text/javascript", ".woff2": "font/woff2" };
const server = http.createServer((request, response) => {
  const path = decodeURIComponent(request.url.split("?")[0]);
  if (request.method === "POST") {
    const parts = [];
    request.on("data", (d) => parts.push(d)).on("end", () => {
      const body = Buffer.concat(parts);
      if (path.startsWith("/frame/")) { writeFileSync(join(out, `f${path.slice(7).replace(/\D/g, "").padStart(4, "0")}.png`), body); got++; }
      else if (path === "/log") console.log(body.toString().slice(0, 700));
      else if (path === "/done" && ++done === jobs) finish();
      response.end("ok");
    });
    return;
  }
  const file = normalize(join(here, path === "/" ? "index.html" : path));
  if (!file.startsWith(here) || !existsSync(file)) return void response.writeHead(404).end();
  response.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(response);
});
function finish() {
  console.log(`${got} drawings in ${out}`);
  for (const kid of kids) kid.kill();
  server.close();
  setTimeout(() => { for (const dir of profiles) rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); process.exit(0); }, 800);
}
server.listen(0, "127.0.0.1", () => {
  for (let i = 0; i < jobs; i++) {
    const dir = mkdtempSync(join(tmpdir(), "ox-film-"));
    profiles.push(dir);
    const frames = list.filter((_, k) => k % jobs === i).join(",");
    kids.push(spawn(chrome, ["--headless=new", "--no-first-run", `--user-data-dir=${dir}`, `http://127.0.0.1:${server.address().port}/?render&frames=${frames}`], { stdio: "ignore" }));
  }
});
