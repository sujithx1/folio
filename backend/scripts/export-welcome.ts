/**
 * Saves a page's content as a welcome template for new workspaces.
 *
 *   bun scripts/export-welcome.ts <pageId> <name>
 *
 * Writes src/services/welcome/<name>.ydoc. Only the blocks are kept, not the page's edit history.
 * IDs inside sub-page, database and mention blocks are replaced for each new workspace
 * (see src/services/welcome.ts), so build the template page with those blocks in place.
 */
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { db } from "../src/db/client";
import { pageContent } from "../src/db/schema";
import { FRAGMENT } from "../src/services/indexing";

const [pageId, name] = process.argv.slice(2);
if (!pageId || !name || !/^[a-z0-9-]+$/.test(name)) {
  console.error("Usage: bun scripts/export-welcome.ts <pageId> <name>");
  process.exit(1);
}

const [row] = await db.select().from(pageContent).where(eq(pageContent.pageId, pageId));
if (!row) {
  console.error("That page has no saved content.");
  process.exit(1);
}

const source = new Y.Doc();
Y.applyUpdate(source, row.ydoc);
const clean = new Y.Doc();
clean
  .getXmlFragment(FRAGMENT)
  .insert(
    0,
    source
      .getXmlFragment(FRAGMENT)
      .toArray()
      .map((n) => (n as Y.XmlElement | Y.XmlText).clone()),
  );

const out = `${import.meta.dir}/../src/services/welcome/${name}.ydoc`;
const bytes = Y.encodeStateAsUpdate(clean);
await Bun.write(out, bytes);
console.log(`Saved ${name}.ydoc (${bytes.length} bytes)`);
process.exit(0);
