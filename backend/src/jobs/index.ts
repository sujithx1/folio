import { PgBoss } from "pg-boss";
import { env } from "../env";

export const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: "pgboss" });
boss.on("error", (e) => console.error("job queue error", e));

type Worker = { name: string; register: (b: PgBoss) => Promise<void> };
const workers: Worker[] = [];
let started = false;

/** Features register their background jobs here; they start with the server. */
export function defineWorker(name: string, register: (b: PgBoss) => Promise<void>) {
  workers.push({ name, register });
}

export async function startJobs() {
  if (env.NODE_ENV === "test") return;
  await import("./workers");
  await boss.start();
  for (const w of workers) {
    await boss.createQueue(w.name).catch(() => {});
    await w.register(boss);
  }
  started = true;
}

export async function stopJobs() {
  if (started) await boss.stop({ graceful: true, timeout: 5000 });
}

export async function enqueue(
  name: string,
  data: object,
  options: { singletonKey?: string; startAfter?: number } = {},
) {
  if (!started) return;
  await boss.send(name, data, options);
}
