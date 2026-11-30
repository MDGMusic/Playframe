import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

export async function writePwaAssets(directory, base = "/") {
  const files = [];
  async function walk(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (
        /\.(html|css|js|json|png|webp|jpe?g|svg|ttf|woff2?|txt)$/i.test(entry.name)
      )
        files.push(path.relative(directory, full).replaceAll("\\", "/"));
    }
  }
  await walk(directory);
  files.sort();
  const hash = createHash("sha256");
  hash.update("playframe-shell-v2-normalized-html");
  for (const file of files) {
    hash.update(file);
    hash.update(await readFile(path.join(directory, file)));
  }
  const revision = hash.digest("hex").slice(0, 16);
  const manifest = {
    id: base,
    name: "Playframe",
    short_name: "Playframe",
    description:
      "Your web games and local ROM library, with offline emulation and saves.",
    start_url: base + "?app",
    scope: base,
    display: "standalone",
    background_color: "#0a1020",
    theme_color: "#0a1020",
    orientation: "any",
    categories: ["games", "entertainment"],
    icons: [
      {
        src: base + "pwa/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: base + "pwa/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
  await writeFile(
    path.join(directory, "manifest.webmanifest"),
    JSON.stringify(manifest, null, 2),
  );
  const shellFiles = [...files, "manifest.webmanifest"].map(
    (file) => base + file,
  );
  const serviceWorker = [
    "const BASE=" +
      JSON.stringify(base) +
      ',PREFIX="playframe-shell-"+BASE+"-",SHELL=PREFIX+' +
      JSON.stringify(revision) +
      ',ENGINE="playframe-engine-4.2.3-"+BASE;',
    "const PRECACHE=" + JSON.stringify(shellFiles) + ";",
    'self.addEventListener("install",event=>event.waitUntil(caches.open(SHELL).then(async cache=>{await cache.addAll(PRECACHE);await Promise.all(PRECACHE.filter(url=>url.endsWith(".html")).map(async url=>{const response=await cache.match(url);if(!response)return;const canonical=response.url?new URL(response.url).pathname:url;const clean=new Response(await response.arrayBuffer(),{status:response.status,statusText:response.statusText,headers:response.headers});await cache.put(url,clean.clone());if(canonical.startsWith(BASE))await cache.put(canonical,clean);}));}).then(()=>self.skipWaiting())));',
    'self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==SHELL).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));',
    'self.addEventListener("fetch",event=>{',
    " const request=event.request,url=new URL(request.url);",
    ' if(request.method!=="GET"||url.origin!==self.location.origin||!url.pathname.startsWith(BASE))return;',
    ' if(request.mode==="navigate"){',
    '  const key=url.pathname===BASE?BASE+"index.html":url.pathname;',
    '  event.respondWith(fetch(request).then(response=>{if(response.ok){const copy=response.clone();event.waitUntil(caches.open(SHELL).then(cache=>cache.put(key,copy)).catch(()=>{}));}return response;}).catch(()=>caches.open(SHELL).then(cache=>cache.match(key)).then(response=>response||new Response("Open Playframe online once to prepare offline mode.",{status:503}))));',
    "  return;",
    " }",
    ' const target=url.pathname.endsWith(".wasm")?ENGINE:SHELL;',
    " event.respondWith(caches.open(target).then(async cache=>{",
    "  const cached=await cache.match(request);if(cached)return cached;",
    "  const response=await fetch(request);",
    '  if(response.ok&&response.type==="basic")event.waitUntil(cache.put(request,response.clone()).catch(()=>{}));',
    "  return response;",
    " }));",
    "});",
  ].join("\n");
  await writeFile(path.join(directory, "sw.js"), serviceWorker);
  console.log(
    "Prepared installable Chrome app with",
    files.length,
    "offline shell assets; console engines cache on first use.",
  );
}
