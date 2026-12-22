import { createApp } from "./app";
import { flushAll, handleUpgrade, type SocketData, websocket } from "./collab/server";
import { env } from "./env";
import { startJobs, stopJobs } from "./jobs";
import { openOrigins } from "./lib/origins";

const app = createApp();

const server = Bun.serve<SocketData>({
  port: env.PORT,
  async fetch(req, server) {
    const upgraded = await handleUpgrade(req, server);
    if (upgraded) return upgraded;
    return app.fetch(req, { server });
  },
  websocket,
});

await startJobs();
console.log(`Folio API listening on ${server.url}`);
if (openOrigins && env.NODE_ENV === "production") {
  console.warn(
    "WEB_URL is not set: any website can call this API with users' cookies, and password-reset and sign-in redirect links are not checked. Set WEB_URL to your frontend's address to lock this down.",
  );
}

async function shutdown() {
  console.log("Saving open documents…");
  await flushAll();
  await stopJobs();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
