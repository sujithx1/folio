import { beforeAll, describe, expect, test } from "bun:test";
import { type Client, resetDb, signUp } from "./helpers";

type Id = { id: string };
type Db = { properties: { id: string; name: string; type: string; config: { options?: { id: string; group?: string }[] } }[] };
type Rows = { total: number; rows: { title: string; properties: Record<string, unknown> }[] };

let me: Client;
let tasks: string;
let status: string;
let points: string;
let due: string;
let done: string;
let todo: string;

beforeAll(async () => {
  await resetDb();
  me = await signUp("Dee Database", "db@test.local");
  const ws = (await me.call<Id>("POST", "/api/workspaces", { name: "DB Co" })).data.id;
  tasks = (await me.call<Id>("POST", "/api/pages", { workspaceId: ws, title: "Tasks", type: "database" })).data.id;
  status = (await me.call<Id>("POST", `/api/databases/${tasks}/properties`, { name: "Status", type: "status" })).data.id;
  points = (await me.call<Id>("POST", `/api/databases/${tasks}/properties`, { name: "Points", type: "number" })).data.id;
  due = (await me.call<Id>("POST", `/api/databases/${tasks}/properties`, { name: "Due", type: "date" })).data.id;
  const d = await me.call<Db>("GET", `/api/databases/${tasks}`);
  const opts = d.data.properties.find((p) => p.id === status)!.config.options!;
  done = opts.find((o) => o.group === "done")!.id;
  todo = opts.find((o) => o.group === "todo")!.id;
  const add = (title: string, props: Record<string, unknown>) => me.call("POST", `/api/databases/${tasks}/rows`, { title, properties: props });
  await add("Alpha", { [status]: done, [points]: 3, [due]: { start: "2026-01-10" } });
  await add("Bravo", { [status]: todo, [points]: 8, [due]: { start: "2026-02-01" } });
  await add("Charlie", { [points]: 1 });
});

const query = (body: unknown) => me.call<Rows>("POST", `/api/databases/${tasks}/query`, body);

describe("database queries", () => {
  test("sorts by number", async () => {
    const r = await query({ sorts: [{ propertyId: points, direction: "desc" }] });
    expect(r.data.rows.map((x) => x.title)).toEqual(["Bravo", "Alpha", "Charlie"]);
  });

  test("OR filters", async () => {
    const r = await query({
      filters: { op: "or", conditions: [{ propertyId: status, operator: "is", value: done }, { propertyId: points, operator: "gt", value: 5 }] },
    });
    expect(r.data.rows.map((x) => x.title).sort()).toEqual(["Alpha", "Bravo"]);
  });

  test("date and empty filters", async () => {
    const before = await query({ filters: { op: "and", conditions: [{ propertyId: due, operator: "before", value: "2026-01-20" }] } });
    expect(before.data.rows.map((x) => x.title)).toEqual(["Alpha"]);
    const empty = await query({ filters: { op: "and", conditions: [{ propertyId: status, operator: "is_empty" }] } });
    expect(empty.data.rows.map((x) => x.title)).toEqual(["Charlie"]);
  });

  test("filter values can't inject SQL", async () => {
    const r = await query({ filters: { op: "and", conditions: [{ propertyId: points, operator: "gt", value: "1); drop table pages; --" }] } });
    expect(r.status).toBe(200);
    expect((await query({})).data.total).toBe(3);
  });

  test("unknown option ids are dropped from select values", async () => {
    const created = await me.call<Id>("POST", `/api/databases/${tasks}/rows`, { title: "Delta", properties: { [status]: "not-an-option" } });
    const r = await query({ q: "Delta" });
    expect(r.data.rows[0]!.properties[status]).toBeNull();
    expect(created.status).toBe(201);
  });

  test("changing a column type converts values", async () => {
    await me.call("PATCH", `/api/databases/${tasks}/properties/${points}`, { type: "text" });
    const r = await query({ q: "Alpha" });
    expect(r.data.rows[0]!.properties[points]).toBe("3");
  });
});
