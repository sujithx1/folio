/** Dev tool: checks the local embedding model loads and runs. */
import { pipeline } from "@huggingface/transformers";
const t = Date.now();
const embed = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" });
const out = await embed(["billing statement for March", "invoice", "a cat sat on the mat"], { pooling: "mean", normalize: true });
const v = out.tolist() as number[][];
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);
console.log("dims", v[0]!.length, "load+run ms", Date.now() - t);
console.log("invoice~billing", dot(v[0]!, v[1]!).toFixed(3), "invoice~cat", dot(v[1]!, v[2]!).toFixed(3));
