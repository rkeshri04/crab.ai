// Serves .speech-model/ to the app while developing.
import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve, sep } from "node:path";
import { pipeline } from "node:stream";
import { fileURLToPath } from "node:url";

const HOST = "127.0.0.1";
const PORT = 4520;
const root = await realpath(fileURLToPath(new URL("../../.speech-model/", import.meta.url)));
const inside = (path) => path.startsWith(root + sep);

createServer(async (request, response) => {
  const reply = (status, headers = {}) => response.writeHead(status, { "Access-Control-Allow-Origin": "*", ...headers });
  if (request.method !== "GET" && request.method !== "HEAD") return reply(405, { Allow: "GET, HEAD" }).end();

  let file, info;
  try {
    // Not parsed with `new URL`, which would quietly resolve "..": such a request is refused instead.
    file = resolve(root, `.${decodeURIComponent(request.url.split("?")[0])}`);
    if (!inside(file)) return reply(403).end();
    // A link inside the folder may point out of it.
    file = await realpath(file);
    if (!inside(file)) return reply(403).end();
    info = await stat(file);
  } catch {
    return reply(404).end();
  }
  if (!info.isFile()) return reply(404).end();

  reply(200, {
    "Content-Length": info.size,
    "Content-Type": file.endsWith(".json") ? "application/json" : "application/octet-stream",
  });
  if (request.method === "HEAD") return response.end();
  // A cancelled download ends the stream with an error, which pipeline cleans up after.
  pipeline(createReadStream(file), response, () => {});
}).listen(PORT, HOST, () => console.log(`Serving ${root} on http://${HOST}:${PORT}`));
