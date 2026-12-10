/**
 * Minimal GGUF metadata reader.
 *
 * GGUF files start with a header followed by key/value metadata, then tensor
 * descriptors and tensor data. We only need the model geometry, which lives in
 * the metadata block, so this reads from a ranged request instead of the full
 * multi-gigabyte file.
 *
 * Only the keys needed for fit and speed estimates are decoded. Large tokenizer
 * arrays are skipped without allocating their contents.
 */

export interface GgufSummary {
  version: number;
  architecture: string;
  /** Transformer layers used for KV-cache math (MTP/nextn predictor excluded). */
  blockCount: number;
  headCount: number;
  headCountKv: number;
  /** KV head dimension used for cache math (sliding-window dimension when declared). */
  headDim: number;
  contextLength: number;
  parameterCount: number | null;
  license: string | null;
}

export class GgufError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GgufError";
  }
}

export class GgufTruncatedError extends GgufError {
  constructor(message: string) {
    super(message);
    this.name = "GgufTruncatedError";
  }
}

const VALUE_TYPE_SIZES: Record<number, number> = {
  0: 1, // UINT8
  1: 1, // INT8
  2: 2, // UINT16
  3: 2, // INT16
  4: 4, // UINT32
  5: 4, // INT32
  6: 4, // FLOAT32
  7: 1, // BOOL
  10: 8, // UINT64
  11: 8, // INT64
  12: 8, // FLOAT64
};

const WANTED_SUFFIXES = [
  "block_count",
  "attention.head_count",
  "attention.head_count_kv",
  "attention.key_length",
  "attention.key_length_swa",
  "embedding_length",
  "context_length",
  "nextn_predict_layers",
] as const;

const MAX_STRING_BYTES = 64 * 1024 * 1024;
const MAX_ARRAY_ITEMS = 10_000_000;
const MAX_KV_COUNT = 10_000;

const decoder = new TextDecoder();

class Reader {
  bytes: Uint8Array;
  view: DataView;
  offset = 0;

  constructor(bytes: Uint8Array, view: DataView) {
    this.bytes = bytes;
    this.view = view;
  }

  get position(): number {
    return this.offset;
  }

  private need(length: number): void {
    if (length < 0 || this.offset + length > this.bytes.byteLength) {
      throw new GgufTruncatedError(
        `GGUF metadata ended at byte ${this.offset}; increase the range request.`,
      );
    }
  }

  u8(): number {
    this.need(1);
    const value = this.view.getUint8(this.offset);
    this.offset += 1;
    return value;
  }

  u32(): number {
    this.need(4);
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }

  u64(): number {
    this.need(8);
    const value = Number(this.view.getBigUint64(this.offset, true));
    this.offset += 8;
    return value;
  }

  string(): string {
    const length = this.u64();
    if (length > MAX_STRING_BYTES) {
      throw new GgufError(`Unreasonable GGUF string length: ${length}`);
    }
    this.need(length);
    const value = decoder.decode(
      this.bytes.subarray(this.offset, this.offset + length),
    );
    this.offset += length;
    return value;
  }

  skipString(): void {
    const length = this.u64();
    if (length > MAX_STRING_BYTES) {
      throw new GgufError(`Unreasonable GGUF string length: ${length}`);
    }
    this.need(length);
    this.offset += length;
  }

  skip(type: number): void {
    const size = VALUE_TYPE_SIZES[type];
    if (size !== undefined) {
      this.need(size);
      this.offset += size;
      return;
    }
    if (type === 8) {
      this.skipString();
      return;
    }
    if (type === 9) {
      const elementType = this.u32();
      const count = this.u64();
      if (count > MAX_ARRAY_ITEMS) {
        throw new GgufError(`Unreasonable GGUF array length: ${count}`);
      }
      const elementSize = VALUE_TYPE_SIZES[elementType];
      if (elementSize !== undefined) {
        this.need(count * elementSize);
        this.offset += count * elementSize;
        return;
      }
      if (elementType === 8) {
        for (let index = 0; index < count; index += 1) {
          this.skipString();
        }
        return;
      }
      if (elementType !== 9) {
        throw new GgufError(`Unknown GGUF array element type: ${elementType}`);
      }
      for (let index = 0; index < count; index += 1) {
        this.skip(9);
      }
      return;
    }
    throw new GgufError(`Unknown GGUF value type: ${type}`);
  }

  value(type: number): unknown {
    const size = VALUE_TYPE_SIZES[type];
    if (size !== undefined) {
      this.need(size);
      let value: number | boolean;
      switch (type) {
        case 0:
          value = this.view.getUint8(this.offset);
          break;
        case 1:
          value = this.view.getInt8(this.offset);
          break;
        case 2:
          value = this.view.getUint16(this.offset, true);
          break;
        case 3:
          value = this.view.getInt16(this.offset, true);
          break;
        case 4:
          value = this.view.getUint32(this.offset, true);
          break;
        case 5:
          value = this.view.getInt32(this.offset, true);
          break;
        case 6:
          value = this.view.getFloat32(this.offset, true);
          break;
        case 7:
          value = this.view.getUint8(this.offset) !== 0;
          break;
        case 10:
          value = Number(this.view.getBigUint64(this.offset, true));
          break;
        case 11:
          value = Number(this.view.getBigInt64(this.offset, true));
          break;
        case 12:
          value = this.view.getFloat64(this.offset, true);
          break;
        default:
          throw new GgufError(`Unknown GGUF value type: ${type}`);
      }
      this.offset += size;
      return value;
    }
    if (type === 8) {
      return this.string();
    }
    if (type === 9) {
      const elementType = this.u32();
      const count = this.u64();
      if (count > MAX_ARRAY_ITEMS) {
        throw new GgufError(`Unreasonable GGUF array length: ${count}`);
      }
      const values: unknown[] = [];
      for (let index = 0; index < count; index += 1) {
        values.push(this.value(elementType));
      }
      return values;
    }
    throw new GgufError(`Unknown GGUF value type: ${type}`);
  }
}

function isWantedKey(key: string): boolean {
  if (
    key === "general.architecture" ||
    key === "general.parameter_count" ||
    key === "general.license" ||
    key === "general.license.name"
  ) {
    return true;
  }
  return WANTED_SUFFIXES.some(
    (suffix) => key === suffix || key.endsWith(`.${suffix}`),
  );
}

function positiveInteger(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new GgufError(`GGUF metadata is missing a valid ${label}.`);
  }
  return Math.round(value);
}

function integerArrayMax(value: unknown): number | null {
  if (!Array.isArray(value)) {
    return null;
  }
  let max: number | null = null;
  for (const item of value) {
    if (typeof item === "number" && Number.isFinite(item)) {
      max = max === null ? item : Math.max(max, item);
    }
  }
  return max;
}

function nonNegativeInteger(value: unknown, label: string): number {
  if (value === undefined) {
    return 0;
  }
  const numeric = integerArrayMax(value) ?? value;
  if (typeof numeric !== "number" || !Number.isFinite(numeric) || numeric < 0) {
    throw new GgufError(`GGUF metadata has an invalid ${label}.`);
  }
  return Math.round(numeric);
}

function stringValue(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (Array.isArray(value)) {
    const first = value.find(
      (item): item is string => typeof item === "string" && item.length > 0,
    );
    return first ?? null;
  }
  return null;
}

export function parseGgufSummary(input: Uint8Array): GgufSummary {
  if (input.byteLength < 24) {
    throw new GgufTruncatedError("GGUF header is incomplete.");
  }
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const reader = new Reader(input, view);

  const magic = decoder.decode(input.subarray(0, 4));
  if (magic !== "GGUF") {
    throw new GgufError("Not a GGUF file.");
  }
  reader.u32(); // skip magic
  const version = reader.u32();
  reader.u64(); // tensor count
  const kvCount = reader.u64();
  if (kvCount > MAX_KV_COUNT) {
    throw new GgufError(`Unreasonable GGUF metadata count: ${kvCount}`);
  }

  const found = new Map<string, unknown>();
  for (let index = 0; index < kvCount; index += 1) {
    const key = reader.string();
    const type = reader.u32();
    if (isWantedKey(key)) {
      found.set(key, reader.value(type));
    } else {
      reader.skip(type);
    }
  }

  const architecture = stringValue(found.get("general.architecture"));
  if (!architecture) {
    throw new GgufError("GGUF metadata is missing general.architecture.");
  }

  const blockCount = positiveInteger(
    found.get(`${architecture}.block_count`),
    `${architecture}.block_count`,
  );
  const headCount = positiveInteger(
    found.get(`${architecture}.attention.head_count`),
    `${architecture}.attention.head_count`,
  );
  const headCountKv =
    integerArrayMax(found.get(`${architecture}.attention.head_count_kv`)) ??
    positiveInteger(
      found.get(`${architecture}.attention.head_count_kv`),
      `${architecture}.attention.head_count_kv`,
    );
  const embeddingLength = positiveInteger(
    found.get(`${architecture}.embedding_length`),
    `${architecture}.embedding_length`,
  );
  const contextLength = positiveInteger(
    found.get(`${architecture}.context_length`),
    `${architecture}.context_length`,
  );

  const keyLength = found.get(`${architecture}.attention.key_length`);
  const headDim =
    typeof keyLength === "number" && keyLength > 0
      ? Math.round(keyLength)
      : Math.round(embeddingLength / headCount);

  const parameterCountRaw = found.get("general.parameter_count");
  const parameterCount =
    typeof parameterCountRaw === "number" &&
    Number.isFinite(parameterCountRaw) &&
    parameterCountRaw > 0
      ? Math.round(parameterCountRaw)
      : null;

  const license =
    stringValue(found.get("general.license.name")) ??
    stringValue(found.get("general.license"));

  return {
    version,
    architecture,
    blockCount,
    headCount,
    headCountKv,
    headDim,
    contextLength,
    parameterCount,
    license,
  };
}
