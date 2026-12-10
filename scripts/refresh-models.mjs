import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseGgufSummary, GgufTruncatedError } from "../src/lib/gguf.ts";
import { ModelsFileSchema } from "../src/lib/schema.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const modelsPath = path.join(rootDir, "src", "data", "models.json");
const sitePath = path.join(rootDir, "src", "data", "site.ts");

const DEFAULT_RANGE_MB = 16;
const RETRY_RANGE_MB = 32;
const DEFAULT_TIMEOUT_MS = 45_000;
const MAX_ATTEMPTS = 3;

function parseArgs(argv) {
  const options = {
    dryRun: false,
    strict: false,
    ifStaleDays: null,
    only: null,
    concurrency: 3,
    rangeMb: DEFAULT_RANGE_MB,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    allowPartial: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [flag, inlineValue] = arg.includes("=")
      ? arg.split("=", 2)
      : [arg, undefined];
    const value =
      inlineValue ??
      (index + 1 < argv.length && !argv[index + 1].startsWith("--")
        ? argv[++index]
        : undefined);

    switch (flag) {
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--strict":
        options.strict = true;
        break;
      case "--allow-partial":
        options.allowPartial = true;
        break;
      case "--if-stale":
        options.ifStaleDays = Number(value);
        break;
      case "--only":
        options.only = value ? value.split(",").map((tag) => tag.trim()) : null;
        break;
      case "--concurrency":
        options.concurrency = Math.max(1, Number(value) || 3);
        break;
      case "--range-mb":
        options.rangeMb = Math.max(1, Number(value) || DEFAULT_RANGE_MB);
        break;
      case "--timeout-ms":
        options.timeoutMs = Math.max(1_000, Number(value) || DEFAULT_TIMEOUT_MS);
        break;
      case "--help":
        printHelp();
        process.exit(0);
        break;
      default:
        throw new Error(`Unknown option: ${flag}`);
    }
  }

  if (
    options.ifStaleDays !== null &&
    (!Number.isFinite(options.ifStaleDays) || options.ifStaleDays < 0)
  ) {
    throw new Error("--if-stale expects a non-negative number of days.");
  }

  return options;
}

function printHelp() {
  console.log(`Refresh the model catalog from Ollama and GGUF metadata.

Usage: node scripts/refresh-models.mjs [options]

Options:
  --dry-run            Show the changes without writing files
  --strict             Exit non-zero if any model fails to refresh
  --allow-partial      Exit zero even when some models fail
  --if-stale <days>    Skip network work when every record is newer than <days>
  --only <tags>        Refresh a comma-separated list of tags
  --concurrency <n>    Parallel model fetches (default 3)
  --range-mb <n>       GGUF header range request size (default 16)
  --timeout-ms <n>     Per-request timeout (default 45000)
  --help               Show this message`);
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function ageDays(date, reference = todayUtc()) {
  return Math.floor(
    (Date.parse(`${reference}T00:00:00Z`) -
      Date.parse(`${date}T00:00:00Z`)) /
      86_400_000,
  );
}

async function fetchWithRetry(url, init, attempts = MAX_ATTEMPTS) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, init);
      if (response.ok) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status} for ${url}`);
      if (response.status < 500 && response.status !== 429) {
        break;
      }
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) {
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw lastError ?? new Error(`Request failed: ${url}`);
}

async function fetchJson(url, timeoutMs) {
  const response = await fetchWithRetry(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  return response.json();
}

function rangeHeaders(rangeMb) {
  return { Range: `bytes=0-${rangeMb * 1024 * 1024 - 1}` };
}

async function fetchGgufHeader(url, rangeMb, timeoutMs) {
  const response = await fetchWithRetry(url, {
    headers: rangeHeaders(rangeMb),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (response.status !== 206) {
    await response.body?.cancel();
    throw new Error(
      `Ollama blob did not honor the range request (HTTP ${response.status}).`,
    );
  }

  const buffer = new Uint8Array(await response.arrayBuffer());
  return buffer;
}

function manifestUrls(tag) {
  const [name, tagName = "latest"] = tag.split(":");
  const base = `https://registry.ollama.ai/v2/library/${encodeURIComponent(name)}`;
  return {
    manifest: `${base}/manifests/${encodeURIComponent(tagName)}`,
    blob: (digest) => `${base}/blobs/${digest}`,
    sourceUrl: `https://ollama.com/library/${name}${tag.includes(":") ? `:${tagName}` : ""}`,
  };
}

function deriveFields(model, summary, totalBytes) {
  return {
    ...model,
    fileGB: Number((totalBytes / 1e9).toFixed(3)),
    layers: summary.blockCount,
    kvHeads: summary.headCountKv,
    headDim: summary.headDim,
    maxContext: summary.contextLength,
    checkedOn: todayUtc(),
  };
}

function changedFields(before, after) {
  const fields = [
    "fileGB",
    "layers",
    "kvHeads",
    "headDim",
    "maxContext",
    "checkedOn",
  ];
  return fields.filter((field) => before[field] !== after[field]);
}

async function refreshModel(model, options) {
  const urls = manifestUrls(model.tag);
  const manifest = await fetchJson(urls.manifest, options.timeoutMs);
  const modelLayer = manifest.layers?.find(
    (layer) => layer.mediaType === "application/vnd.ollama.image.model",
  );
  if (!modelLayer) {
    throw new Error("Ollama manifest has no model layer.");
  }
  const totalBytes = manifest.layers
    .filter(
      (layer) =>
        layer.mediaType === "application/vnd.ollama.image.model" ||
        layer.mediaType === "application/vnd.ollama.image.projector",
    )
    .reduce((sum, layer) => sum + layer.size, 0);

  let header;
  let summary;
  try {
    header = await fetchGgufHeader(
      urls.blob(modelLayer.digest),
      options.rangeMb,
      options.timeoutMs,
    );
    summary = parseGgufSummary(header);
  } catch (error) {
    if (!(error instanceof GgufTruncatedError)) {
      throw error;
    }
    header = await fetchGgufHeader(
      urls.blob(modelLayer.digest),
      Math.max(options.rangeMb, RETRY_RANGE_MB),
      options.timeoutMs,
    );
    summary = parseGgufSummary(header);
  }

  return {
    model: deriveFields(model, summary, totalBytes),
    summary,
    sourceUrl: urls.sourceUrl,
  };
}

function readCatalog() {
  const raw = readFileSync(modelsPath, "utf8");
  const parsed = JSON.parse(raw);
  const result = ModelsFileSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error(
      `Existing models.json does not match the schema:\n${result.error.issues
        .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join("\n")}`,
    );
  }
  return { raw, models: result.data };
}

function writeCatalog(models) {
  ModelsFileSchema.parse(models);
  const tmpPath = `${modelsPath}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(models, null, 2)}\n`, "utf8");
  renameSync(tmpPath, modelsPath);

  const site = readFileSync(sitePath, "utf8");
  const nextSite = site.replace(
    /(dataCheckedDate:\s*")[^"]+(")/,
    `$1${todayUtc()}$2`,
  );
  if (nextSite !== site) {
    const siteTmp = `${sitePath}.tmp`;
    writeFileSync(siteTmp, nextSite, "utf8");
    renameSync(siteTmp, sitePath);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { raw, models } = readCatalog();
  const selected = options.only
    ? models.filter((model) => options.only.includes(model.tag))
    : models;

  if (selected.length === 0) {
    throw new Error("No catalog records matched --only.");
  }

  if (options.ifStaleDays !== null) {
    const oldest = selected.reduce(
      (min, model) => (model.checkedOn < min ? model.checkedOn : min),
      selected[0].checkedOn,
    );
    const age = ageDays(oldest);
    if (age < options.ifStaleDays) {
      console.log(
        `Catalog is fresh: oldest checkedOn is ${oldest} (${age} days). Skipping network refresh.`,
      );
      return;
    }
  }

  console.log(
    `Refreshing ${selected.length} model record(s) from Ollama and GGUF metadata...`,
  );

  const queue = [...selected];
  const refreshed = new Map();
  const failures = [];
  let processed = 0;

  async function worker() {
    while (queue.length > 0) {
      const model = queue.shift();
      try {
        const result = await refreshModel(model, options);
        const next = {
          ...result.model,
          sourceUrl: model.sourceUrl || result.sourceUrl,
        };
        const changed = changedFields(model, next);
        refreshed.set(model.tag, next);
        processed += 1;
        console.log(
          `[OK] ${model.tag} -> ${next.fileGB} GB, ${next.layers} layers, ${next.kvHeads} KV heads, ${next.headDim} head dim, ${next.maxContext} ctx${
            changed.filter((field) => field !== "checkedOn").length
              ? ` (${changed
                  .filter((field) => field !== "checkedOn")
                  .join(", ")})`
              : ""
          }`,
        );
      } catch (error) {
        processed += 1;
        failures.push({ tag: model.tag, error: error.message });
        console.error(`[FAIL] ${model.tag}: ${error.message}`);
      }
    }
  }

  await Promise.all(
    Array.from(
      { length: Math.min(options.concurrency, selected.length) },
      () => worker(),
    ),
  );

  const nextModels = models.map((model) => refreshed.get(model.tag) ?? model);

  if (failures.length > 0) {
    console.error(
      `\n${failures.length} of ${selected.length} model record(s) failed.`,
    );
  }
  console.log(
    `\n${refreshed.size}/${selected.length} refreshed, ${failures.length} failed.`,
  );

  if (options.dryRun) {
    const wouldChange = nextModels.some(
      (model, index) => JSON.stringify(model) !== JSON.stringify(models[index]),
    );
    console.log(wouldChange ? "Dry run: catalog would change." : "Dry run: no changes.");
    return;
  }

  if (refreshed.size === 0) {
    console.error("No records refreshed; leaving the catalog untouched.");
    process.exitCode = 1;
    return;
  }

  const nextRaw = `${JSON.stringify(nextModels, null, 2)}\n`;
  if (nextRaw === raw) {
    console.log("Catalog already up to date.");
    return;
  }

  writeCatalog(nextModels);
  console.log(
    `Wrote ${path.relative(rootDir, modelsPath)} and refreshed dataCheckedDate.`,
  );

  if (failures.length > 0 && options.strict && !options.allowPartial) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exitCode = 1;
});
