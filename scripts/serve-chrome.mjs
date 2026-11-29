import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
const root = path.resolve("dist-chrome");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};
http
  .createServer(async (req, res) => {
    try {
      const relative = decodeURIComponent(
        new URL(req.url, "http://localhost").pathname,
      ).replace(/^\/+/, "");
      let file = path.resolve(root, relative || "index.html");
      // Exercise the same HTML canonical redirects used by the public host.
      if (process.env.PLAYFRAME_TEST_HTML_REDIRECTS && relative.endsWith(".html")) {
        res.writeHead(307, {Location: "/" + relative.slice(0, -5)});res.end();return;
      }
      if (!file.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end();
        return;
      }
      try { if ((await stat(file)).isDirectory()) file = path.join(file, "index.html"); }
      catch { if (!path.extname(file)) file += ".html"; else throw new Error("Missing asset"); }
      res.writeHead(200, {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(await readFile(file));
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  })
  .listen(1431, "127.0.0.1", () =>
    console.log("Playframe Chrome QA: http://127.0.0.1:1431"),
  );
