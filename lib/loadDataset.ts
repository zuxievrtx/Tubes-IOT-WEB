import { readFile } from "node:fs/promises";
import path from "node:path";
import { processDataset } from "./dataProcessor";
import type { ProcessedDataset, RawDataset } from "./types";

/** Server-side only: reads the raw survey export and runs the ingestion pipeline. */
export async function loadDataset(file = process.env.DATASET_PATH ?? "data_1.json"): Promise<ProcessedDataset> {
  // The page is prerendered at build time, so the dataset does not need to be traced into the server bundle.
  const abs = path.isAbsolute(file) ? file : path.join(/*turbopackIgnore: true*/ process.cwd(), file);
  const raw = JSON.parse(await readFile(abs, "utf-8")) as RawDataset;
  return processDataset(raw);
}
