/**
 * Dev tool: joins a page as a second user to check live collaboration.
 * Usage: bun scripts/collab-smoke.ts <pageId> <cookie-file> [seconds]
 */
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";
import { extractText, FRAGMENT } from "../src/services/indexing";

const [pageId, cookieFile, seconds = "20"] = process.argv.slice(2);
const jar = await Bun.file(cookieFile!).text();
const cookie = jar
  .split("\n")
  .filter((l) => l && (!l.startsWith("#") || l.startsWith("#HttpOnly_")))
  .map((l) => l.split("\t"))
  .filter((p) => p.length >= 7)
  .map((p) => `${p[5]}=${p[6]}`)
  .join("; ");

class AuthedWS extends WebSocket {
  constructor(url: string | URL, protocols?: string | string[]) {
    // Bun's WebSocket accepts headers, which browsers don't.
    super(url, { protocols, headers: { cookie, origin: "http://localhost:5180" } } as never);
  }
}

const doc = new Y.Doc();
const provider = new WebsocketProvider("ws://localhost:4100/collab", pageId!, doc, {
  WebSocketPolyfill: AuthedWS as never,
  disableBc: true,
});
provider.awareness.setLocalStateField("user", { id: "bob", name: "Bob Builder", color: "#0ea5e9" });
provider.on("status", (e: { status: string }) => console.log("status:", e.status));
provider.on("sync", (s: boolean) => s && console.log("synced. text:\n" + extractText(doc)));
doc.getXmlFragment(FRAGMENT).observeDeep(() => console.log("live update →", JSON.stringify(extractText(doc).split("\n").at(-1))));
setTimeout(() => {
  provider.destroy();
  process.exit(0);
}, Number(seconds) * 1000);
