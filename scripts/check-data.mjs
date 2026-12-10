import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ChipsFileSchema,
  GpusFileSchema,
  ModelsFileSchema,
} from "../src/lib/schema.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "src", "data");

const MAX_AGE_DAYS = 60;
const failOnStale =
  process.argv.includes("--fail-on-stale") || process.argv.includes("--strict");

const DATASETS = [
  {
    filename: "models.json",
    schema: ModelsFileSchema,
    keyField: "tag",
  },
  {
    filename: "gpus.json",
    schema: GpusFileSchema,
    keyField: "id",
  },
  {
    filename: "chips.json",
    schema: ChipsFileSchema,
    keyField: "id",
  },
];

function getAgeDays(checkedOn, referenceNow) {
  const checkedDate = new Date(`${checkedOn}T00:00:00Z`);
  return Math.floor((referenceNow.getTime() - checkedDate.getTime()) / 86_400_000);
}

const now = new Date();
let hasErrors = false;
let staleCount = 0;

for (const dataset of DATASETS) {
  const filePath = path.join(dataDir, dataset.filename);
  let rawText;
  try {
    rawText = readFileSync(filePath, "utf8");
  } catch (err) {
    console.error(`[ERROR] Missing or unreadable ${dataset.filename}: ${err.message}`);
    hasErrors = true;
    continue;
  }

  let parsedJson;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (err) {
    console.error(`[ERROR] Invalid JSON in ${dataset.filename}: ${err.message}`);
    hasErrors = true;
    continue;
  }

  const result = dataset.schema.safeParse(parsedJson);
  if (!result.success) {
    console.error(`[ERROR] Schema validation failed for ${dataset.filename}:`);
    for (const issue of result.error.issues) {
      console.error(`  - ${issue.path.join(".") || "(root)"}: ${issue.message}`);
    }
    hasErrors = true;
    continue;
  }

  const seenKeys = new Set();
  for (const record of result.data) {
    const key = record[dataset.keyField];
    if (seenKeys.has(key)) {
      console.error(
        `[ERROR] Duplicate ${dataset.keyField} "${key}" in ${dataset.filename}`
      );
      hasErrors = true;
    }
    seenKeys.add(key);

    const ageDays = getAgeDays(record.checkedOn, now);
    if (ageDays > MAX_AGE_DAYS) {
      staleCount += 1;
      console.warn(
        `[STALE] ${dataset.filename} -> ${key} checkedOn ${record.checkedOn} (${ageDays} days old > ${MAX_AGE_DAYS})`
      );
    }
  }

  console.log(`[OK] ${dataset.filename}: ${result.data.length} valid records`);
}

if (staleCount > 0) {
  const msg = `${staleCount} record(s) have checkedOn older than ${MAX_AGE_DAYS} days.`;
  if (failOnStale) {
    console.error(`[ERROR] ${msg}`);
    hasErrors = true;
  } else {
    console.warn(`[WARN] ${msg}`);
  }
}

if (hasErrors) {
  process.exit(1);
}
