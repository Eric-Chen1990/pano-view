import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";

const root = resolve("build/client");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".data": "text/x-script; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};
const isFile = async (path) => (await stat(path).catch(() => null))?.isFile();
const port = Number(process.env.PANO_DOCS_PORT ?? 4175);

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    const pathname = decodeURIComponent(url.pathname);
    const absolute = resolve(root, "." + pathname);
    if (!(absolute === root || absolute.startsWith(root + sep))) {
      response.writeHead(404).end();
      return;
    }
    const direct = await isFile(absolute) ? absolute : resolve(absolute, "index.html");
    const found = await isFile(direct);
    const path = found ? direct : resolve(root, "404.html");
    if (!await isFile(path)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(found && pathname !== "/404" && pathname !== "/404.html" ? 200 : 404, {
      "Content-Type": types[extname(path)] ?? "application/octet-stream",
    });
    if (request.method === "HEAD") response.end();
    else createReadStream(path).pipe(response);
  } catch {
    response.writeHead(400).end();
  }
}).listen(port, "127.0.0.1", () => console.log("Docs preview at http://127.0.0.1:" + port));
