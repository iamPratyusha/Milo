import { describe, expect, it } from "vitest";
import {
  decodeShareHash,
  encodeShareHash,
  type ShareState,
} from "../src/lib/share";

describe("URL hash share encode/decode", () => {
  it("roundtrips discrete GPU state with useCase, contextLength, and sortBy", () => {
    const state: ShareState = {
      device: {
        kind: "discrete_gpu",
        gpus: [
          {
            id: "nvidia-rtx-4060",
            name: "NVIDIA GeForce RTX 4060",
            memoryGB: 8,
            bandwidthGBs: 272,
            backend: "cuda",
            vendor: "nvidia",
            formFactor: "desktop",
          },
        ],
        ramGB: 16,
        ramBandwidthGBs: null,
        confidence: {
          gpu: "user",
          ram: "user",
          bandwidth: "detected",
        },
      },
      useCase: "coding",
      contextLength: 32768,
      sortBy: "speed",
    };

    const hash = encodeShareHash(state);
    expect(hash.startsWith("#v1=")).toBe(true);
    expect(hash).not.toContain(" ");
    expect(hash).not.toContain("+");
    expect(hash).not.toContain("/");

    const decoded = decodeShareHash(hash);
    expect(decoded).toEqual(state);

    const decodedFromFullUrl = decodeShareHash(
      `https://example.com/${hash}`,
    );
    expect(decodedFromFullUrl).toEqual(state);
  });

  it("roundtrips Apple Silicon and CPU-only states", () => {
    const appleState: ShareState = {
      device: {
        kind: "apple_silicon",
        chipId: "apple-m3-pro",
        chipName: "Apple M3 Pro",
        unifiedMemoryGB: 36,
        unifiedBandwidthGBs: 150,
      },
      useCase: "vision",
    };

    expect(decodeShareHash(encodeShareHash(appleState))).toEqual(appleState);

    const cpuState: ShareState = {
      device: {
        kind: "cpu_only",
        ramGB: 32,
        ramBandwidthGBs: null,
      },
      useCase: "chat",
      sortBy: "params",
    };

    expect(decodeShareHash(encodeShareHash(cpuState))).toEqual(cpuState);
  });

  it("returns null safely for empty, malformed, unsupported, or invalid hashes", () => {
    expect(decodeShareHash("")).toBeNull();
    expect(decodeShareHash("#")).toBeNull();
    expect(decodeShareHash("#v2=abc")).toBeNull();
    expect(decodeShareHash("#v1=")).toBeNull();
    expect(decodeShareHash("#v1=!!!invalid-base64!!!")).toBeNull();

    const badJsonToken = Buffer.from("{not-json}", "utf-8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
    expect(decodeShareHash(`#v1=${badJsonToken}`)).toBeNull();

    const badSchemaToken = Buffer.from(
      JSON.stringify({ device: { kind: "quantum_gpu" }, useCase: "chat" }),
      "utf-8",
    )
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
    expect(decodeShareHash(`#v1=${badSchemaToken}`)).toBeNull();

    for (const invalidPayload of [
      { device: { kind: "cpu_only", extraKey: 1 }, useCase: "chat" },
      { device: { kind: "cpu_only", ramGB: -4 }, useCase: "chat" },
      { device: { kind: "cpu_only" }, useCase: "chat", contextLength: 4096.5 },
      { device: { kind: "cpu_only" }, useCase: "chat", sortBy: "invalid" },
      {
        device: {
          kind: "discrete_gpu",
          gpus: [{ name: "GPU", memoryGB: 8, bandwidthGBs: 0 }],
        },
        useCase: "chat",
      },
    ]) {
      const tok = Buffer.from(JSON.stringify(invalidPayload), "utf-8")
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
      expect(decodeShareHash(`#v1=${tok}`)).toBeNull();
    }
  });
});
