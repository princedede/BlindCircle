import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { buildPublicConfig } from "./api/config.js";

const root = resolve("public");
const types = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (pathname.startsWith("/api/")) {
    if (pathname === "/api/health") {
      return sendJson(response, 200, {
        status: "not_configured",
        message: "Configure DATABASE_URL and deploy to Vercel to enable Neon.",
      });
    }
    if (pathname === "/api/config") {
      return sendJson(response, 200, buildPublicConfig());
    }
    if (pathname === "/api/circles") {
      if (request.method === "GET") {
        return sendJson(response, 200, {
          status: "not_configured",
          circles: [],
          message: "Configure DATABASE_URL and deploy to Vercel to enable Neon.",
        });
      }
      if (request.method === "POST") {
        return sendJson(response, 503, {
          status: "not_configured",
          message: "Configure DATABASE_URL before saving circle metadata.",
        });
      }
      response.setHeader("Allow", "GET, POST");
      return sendJson(response, 405, { message: "Method not allowed." });
    }
    return sendJson(response, 404, { message: "API route not found." });
  }
  const requested = pathname === "/" ? "/index.html" : decodeURIComponent(pathname);
  const file = resolve(root, `.${requested}`);
  if (file !== root && !file.startsWith(`${root}${sep}`)) {
    response.writeHead(400).end("Bad request");
    return;
  }
  try {
    const content = await readFile(file);
    response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    response.end(content);
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}).listen(Number(process.env.PORT) || 3000, () => {
  console.log(`BlindCircle available at http://localhost:${Number(process.env.PORT) || 3000}`);
});
