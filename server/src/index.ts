import express from "express";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";

const app = express();
const httpServer = createServer(app);
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
const currentDir = dirname(fileURLToPath(import.meta.url));
const clientDist = resolve(currentDir, "../../dist");
const indexHtml = readFileSync(resolve(clientDist, "index.html"), "utf8");
const clientBasePath =
  /(?:src|href)="(\/[^"]*?)assets\//.exec(indexHtml)?.[1] ?? "/";

const allowedDomains = (
  process.env.WISP_ALLOWED_HOSTS ??
  "geforcenow.com,nvidia.com,xbox.com,xboxlive.com,xcloud.com"
)
  .split(",")
  .map((domain) => domain.trim().toLowerCase())
  .filter(Boolean);

if (allowedDomains.length === 0) {
  throw new Error("WISP_ALLOWED_HOSTS must contain at least one hostname.");
}

wisp.options.hostname_whitelist = allowedDomains.map(
  (domain) => new RegExp(`(^|\\.)${domain.replaceAll(".", "\\.")}$`, "i"),
);
wisp.options.allow_private_ips = process.env.WISP_ALLOW_PRIVATE_IPS === "true";
wisp.options.allow_loopback_ips = false;
wisp.options.allow_direct_ip = process.env.WISP_ALLOW_DIRECT_IPS === "true";

app.disable("x-powered-by");
app.use((_request, response, next) => {
  response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  next();
});

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok", service: "kasumi-web" });
});

if (clientBasePath !== "/") {
  app.get("/", (_request, response) => {
    response.redirect(308, clientBasePath);
  });
  app.use(
    clientBasePath,
    express.static(clientDist, { index: false, fallthrough: true }),
  );
}
app.use(express.static(clientDist, { index: false, fallthrough: true }));
app.get("/{*path}", (_request, response) => {
  response.sendFile(resolve(clientDist, "index.html"), (error) => {
    if (error) response.status(404).send("Kasumi Web frontend is not built.");
  });
});

httpServer.on("upgrade", (request, socket, head) => {
  const pathname = new URL(request.url ?? "/", `http://${request.headers.host}`)
    .pathname;
  if (pathname !== "/wisp/" && pathname !== `${clientBasePath}wisp/`) {
    socket.destroy();
    return;
  }
  wisp.routeRequest(request, socket, head);
});

httpServer.listen(port, host, () => {
  console.log(`Kasumi Web listening on http://${host}:${port}`);
});

function shutdown() {
  httpServer.close((error) => {
    if (error) {
      console.error("Failed to close server cleanly:", error);
      process.exitCode = 1;
    }
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
