import { describe, expect, it } from "vitest";
import {
  GgufError,
  GgufTruncatedError,
  parseGgufSummary,
} from "@/lib/gguf";

type Entry =
  | { key: string; type: "string"; value: string }
  | { key: string; type: "u32"; value: number }
  | { key: string; type: "u64"; value: number }
  | { key: string; type: "u32array"; value: number[] }
  | { key: string; type: "stringarray"; value: string[] };

function str(value: string): Buffer {
  const bytes = Buffer.from(value, "utf8");
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(bytes.length));
  return Buffer.concat([length, bytes]);
}

function u32(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value);
  return buffer;
}

function u64(value: number): Buffer {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
}

function encode(entry: Entry): Buffer {
  const key = str(entry.key);
  switch (entry.type) {
    case "string":
      return Buffer.concat([key, u32(8), str(entry.value)]);
    case "u32":
      return Buffer.concat([key, u32(4), u32(entry.value)]);
    case "u64":
      return Buffer.concat([key, u32(10), u64(entry.value)]);
    case "u32array":
      return Buffer.concat([
        key,
        u32(9),
        u32(4),
        u64(entry.value.length),
        ...entry.value.map((value) => u32(value)),
      ]);
    case "stringarray":
      return Buffer.concat([
        key,
        u32(9),
        u32(8),
        u64(entry.value.length),
        ...entry.value.map((value) => str(value)),
      ]);
  }
}

function gguf(entries: Entry[]): Buffer {
  return Buffer.concat([
    Buffer.from("GGUF", "ascii"),
    u32(3),
    u64(0),
    u64(entries.length),
    ...entries.map((entry) => encode(entry)),
  ]);
}

const baseEntries: Entry[] = [
  { key: "general.architecture", type: "string", value: "llama" },
  {
    key: "tokenizer.ggml.tokens",
    type: "stringarray",
    value: ["one", "two", "three", "four"],
  },
  { key: "llama.block_count", type: "u32", value: 32 },
  { key: "llama.embedding_length", type: "u32", value: 4096 },
  { key: "llama.attention.head_count", type: "u32", value: 32 },
  {
    key: "llama.attention.head_count_kv",
    type: "u32array",
    value: [8, 8, 4],
  },
  { key: "llama.attention.key_length", type: "u32", value: 128 },
  { key: "llama.context_length", type: "u32", value: 131072 },
  { key: "general.parameter_count", type: "u64", value: 8_030_261_248 },
  { key: "general.license", type: "string", value: "llama3.1" },
];

describe("parseGgufSummary", () => {
  it("reads model geometry, arrays, and license from a GGUF header", () => {
    const summary = parseGgufSummary(
      new Uint8Array(gguf(baseEntries)),
    );

    expect(summary).toMatchObject({
      version: 3,
      architecture: "llama",
      blockCount: 32,
      headCount: 32,
      headCountKv: 8,
      headDim: 128,
      contextLength: 131072,
      parameterCount: 8_030_261_248,
      license: "llama3.1",
    });
  });

  it("prefers a human license name over the identifier", () => {
    const summary = parseGgufSummary(
      new Uint8Array(
        gguf([
          ...baseEntries,
          { key: "general.license.name", type: "string", value: "Llama 3.1" },
        ]),
      ),
    );

    expect(summary.license).toBe("Llama 3.1");
  });

  it("derives head dimension from embedding width when key_length is absent", () => {
    const summary = parseGgufSummary(
      new Uint8Array(
        gguf(
          baseEntries.filter(
            (entry) => entry.key !== "llama.attention.key_length",
          ),
        ),
      ),
    );

    expect(summary.headDim).toBe(128);
  });

  it("accepts a scalar KV-head count", () => {
    const summary = parseGgufSummary(
      new Uint8Array(
        gguf(
          baseEntries.map((entry) =>
            entry.key === "llama.attention.head_count_kv"
              ? { key: entry.key, type: "u32", value: 8 }
              : entry,
          ),
        ),
      ),
    );

    expect(summary.headCountKv).toBe(8);
  });

  it("reports a truncated metadata block distinctly", () => {
    const buffer = gguf(baseEntries);
    const truncated = new Uint8Array(buffer.subarray(0, 60));

    expect(() => parseGgufSummary(truncated)).toThrow(GgufTruncatedError);
  });

  it("rejects a file that is not GGUF", () => {
    const buffer = new Uint8Array(64);
    buffer.set(Buffer.from("NOPE", "ascii"));

    expect(() => parseGgufSummary(buffer)).toThrow(GgufError);
  });
});
