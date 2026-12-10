import { describe, expect, it } from "vitest";
import { evaluateFit } from "../src/lib/fit";
import type { DeviceSpec, ModelRecord } from "../src/lib/schema";
import {
  calculateGbRead,
  estimateSpeed,
  formatSpeedRange,
} from "../src/lib/speed";

function makeModel(overrides: Partial<ModelRecord> = {}): ModelRecord {
  return {
    tag: "test:8b",
    family: "test",
    paramsB: 8,
    activeParamsB: 8,
    quant: "Q4_K_M",
    fileGB: 5,
    layers: 32,
    kvHeads: 8,
    headDim: 128,
    maxContext: 131072,
    useCases: ["chat"],
    license: "Apache-2.0",
    sourceUrl: "https://ollama.com/library/test",
    checkedOn: "2026-12-10",
    qualityTier: null,
    qualityNote: null,
    ...overrides,
  };
}

describe("gbRead calculation (dense vs MoE)", () => {
  it("uses fileGB for dense models with isRoughEstimate = false", () => {
    const dense = makeModel({ paramsB: 8, activeParamsB: 8, fileGB: 4.9 });
    const res = calculateGbRead(dense);
    expect(res.gbRead).toBe(4.9);
    expect(res.isRoughEstimate).toBe(false);
  });

  it("uses activeParamsB / paramsB for MoE when ratio >= 0.3", () => {
    const moe = makeModel({ paramsB: 20, activeParamsB: 10, fileGB: 12 });
    const res = calculateGbRead(moe);
    expect(res.gbRead).toBeCloseTo(6, 9);
    expect(res.isRoughEstimate).toBe(true);
  });

  it("clamps MoE ratio to >= 0.3 when activeParamsB / paramsB < 0.3", () => {
    const sparseMoe = makeModel({ paramsB: 35, activeParamsB: 3, fileGB: 20 });
    const res = calculateGbRead(sparseMoe);
    // 3 / 35 ~= 0.0857 < 0.3, so clamped to 0.3 => 20 * 0.3 = 6
    expect(res.gbRead).toBeCloseTo(6, 9);
    expect(res.isRoughEstimate).toBe(true);
  });
});

describe("Speed estimation across backends & edge cases", () => {
  it("estimates pure discrete GPU speed with 0.5 and 0.8 efficiency", () => {
    const model = makeModel({ fileGB: 5 });
    const device: DeviceSpec = {
      kind: "discrete_gpu",
      gpus: [
        {
          id: "nvidia-rtx-4090",
          name: "NVIDIA GeForce RTX 4090",
          memoryGB: 24,
          bandwidthGBs: 1008,
        },
      ],
      ramGB: 64,
    };

    const fit = evaluateFit(model, device);
    const { speed, assumptions } = estimateSpeed(model, device, fit);

    expect(assumptions).toHaveLength(0);
    expect(speed).not.toBeNull();
    expect(speed!.lowToks).toBeCloseTo((1008 / 5) * 0.5, 6);
    expect(speed!.highToks).toBeCloseTo((1008 / 5) * 0.8, 6);
    expect(speed!.formatted).toBe("101-161 tok/s");
    expect(speed!.isRoughEstimate).toBe(false);
  });

  it("estimates Apple Silicon unified memory speed", () => {
    const model = makeModel({ fileGB: 14 });
    const device: DeviceSpec = {
      kind: "apple_silicon",
      chipId: "apple-m4-max",
      chipName: "Apple M4 Max",
      unifiedMemoryGB: 64,
      unifiedBandwidthGBs: 546,
    };

    const fit = evaluateFit(model, device);
    const { speed } = estimateSpeed(model, device, fit);

    expect(speed).not.toBeNull();
    expect(speed!.lowToks).toBeCloseTo((546 / 14) * 0.5, 6);
    expect(speed!.highToks).toBeCloseTo((546 / 14) * 0.8, 6);
    expect(speed!.formatted).toBe("20-31 tok/s");
  });

  it("estimates CPU-only speed using explicit RAM bandwidth or assumed 50 GB/s", () => {
    const model = makeModel({ fileGB: 5 });
    const cpuUnknownBw: DeviceSpec = {
      kind: "cpu_only",
      ramGB: 32,
      ramBandwidthGBs: null,
    };
    const fit1 = evaluateFit(model, cpuUnknownBw);
    const res1 = estimateSpeed(model, cpuUnknownBw, fit1);
    expect(res1.assumedBandwidth).toBe(true);
    expect(res1.assumptions.some((a) => a.includes("50 GB/s"))).toBe(true);
    expect(res1.speed!.lowToks).toBeCloseTo((50 / 5) * 0.5, 6);
    expect(res1.speed!.highToks).toBeCloseTo((50 / 5) * 0.8, 6);

    const cpuKnownBw: DeviceSpec = {
      kind: "cpu_only",
      ramGB: 32,
      ramBandwidthGBs: 80,
    };
    const fit2 = evaluateFit(model, cpuKnownBw);
    const res2 = estimateSpeed(model, cpuKnownBw, fit2);
    expect(res2.assumedBandwidth).toBe(false);
    expect(res2.speed!.lowToks).toBeCloseTo((80 / 5) * 0.5, 6);
    expect(res2.speed!.highToks).toBeCloseTo((80 / 5) * 0.8, 6);
  });

  it("estimates partly_cpu split model speed using exact harmonic formula and assumed 50 GB/s fallback", () => {
    // RTX 4060 8 GB (usable = 7 GB, bw = 272), 16 GB RAM (spare = 12 GB, bw unknown -> 50 GB/s)
    const model = makeModel({
      fileGB: 10,
      layers: 1,
      kvHeads: 1,
      headDim: 128,
    });
    const device: DeviceSpec = {
      kind: "discrete_gpu",
      gpus: [
        {
          id: "nvidia-rtx-4060",
          name: "NVIDIA GeForce RTX 4060",
          memoryGB: 8,
          bandwidthGBs: 272,
        },
      ],
      ramGB: 16,
      ramBandwidthGBs: null,
    };

    const fit = evaluateFit(model, device);
    expect(fit.verdict).toBe("partly_cpu");

    const res = estimateSpeed(model, device, fit);
    expect(res.assumedBandwidth).toBe(true);
    expect(res.assumptions.some((a) => a.includes("50 GB/s"))).toBe(true);

    const g = Math.max(0, Math.min(1, 7 / fit.memoryNeededGB));
    const expectedLow =
      1 / ((g * 10) / (272 * 0.5) + ((1 - g) * 10) / (50 * 0.5));
    const expectedHigh =
      1 / ((g * 10) / (272 * 0.8) + ((1 - g) * 10) / (50 * 0.8));

    expect(res.speed!.lowToks).toBeCloseTo(expectedLow, 6);
    expect(res.speed!.highToks).toBeCloseTo(expectedHigh, 6);
  });

  it("uses largest GPU when multiple GPUs are present (two RTX 3090s)", () => {
    const model = makeModel({ fileGB: 14 });
    const device: DeviceSpec = {
      kind: "discrete_gpu",
      gpus: [
        { name: "NVIDIA GeForce RTX 3090", memoryGB: 24, bandwidthGBs: 936 },
        { name: "NVIDIA GeForce RTX 3090", memoryGB: 24, bandwidthGBs: 936 },
      ],
      ramGB: 64,
    };

    const fit = evaluateFit(model, device);
    const { speed } = estimateSpeed(model, device, fit);
    expect(speed!.lowToks).toBeCloseTo((936 / 14) * 0.5, 6);
    expect(speed!.highToks).toBeCloseTo((936 / 14) * 0.8, 6);
  });

  it("returns speed: null for unknown GPU bandwidth while preserving fit verdict", () => {
    const model = makeModel({ fileGB: 5 });
    const device: DeviceSpec = {
      kind: "discrete_gpu",
      gpus: [{ name: "Unknown GPU", memoryGB: 12, bandwidthGBs: null }],
      ramGB: 32,
    };

    const fit = evaluateFit(model, device);
    expect(fit.verdict).toBe("runs_well");

    const res = estimateSpeed(model, device, fit);
    expect(res.speed).toBeNull();
    expect(res.assumptions.some((a) => a.toLowerCase().includes("bandwidth"))).toBe(
      true,
    );
  });

  it("returns speed: null when verdict is wont_run", () => {
    const huge = makeModel({ fileGB: 80 });
    const device: DeviceSpec = {
      kind: "apple_silicon",
      unifiedMemoryGB: 8,
      unifiedBandwidthGBs: 68.25,
    };
    const fit = evaluateFit(huge, device);
    expect(fit.verdict).toBe("wont_run");
    expect(estimateSpeed(huge, device, fit).speed).toBeNull();
  });

  it("labels MoE speed estimates as rough and never formats a single number", () => {
    const moe = makeModel({ paramsB: 35, activeParamsB: 3, fileGB: 20 });
    const device: DeviceSpec = {
      kind: "discrete_gpu",
      gpus: [{ name: "RTX 4090", memoryGB: 24, bandwidthGBs: 1008 }],
      ramGB: 64,
    };
    const fit = evaluateFit(moe, device);
    const { speed } = estimateSpeed(moe, device, fit);
    expect(speed!.isRoughEstimate).toBe(true);
    expect(speed!.formatted).toContain("(rough)");
    expect(speed!.formatted).toMatch(/^\d+(\.\d+)?-\d+(\.\d+)? tok\/s \(rough\)$/);

    expect(formatSpeedRange(18.2, 26.4)).toBe("18-26 tok/s");
    expect(formatSpeedRange(2.1, 3.4)).toBe("2.1-3.4 tok/s");
    expect(formatSpeedRange(0.42, 0.67)).toBe("0.42-0.67 tok/s");
  });
});
