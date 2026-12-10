import { describe, expect, it } from "vitest";
import {
  calculateKvCacheGB,
  calculateMemoryNeededGB,
  calculateUsableMemory,
  evaluateFit,
  resolveContextLength,
  selectPrimaryGpu,
} from "../src/lib/fit";
import type { DeviceSpec, ModelRecord } from "../src/lib/schema";

function makeModel(overrides: Partial<ModelRecord> = {}): ModelRecord {
  return {
    tag: "test:8b",
    family: "test",
    paramsB: 8,
    activeParamsB: 8,
    quant: "Q4_K_M",
    fileGB: 4.9,
    layers: 32,
    kvHeads: 8,
    headDim: 128,
    maxContext: 131072,
    useCases: ["chat", "coding"],
    license: "Apache-2.0",
    sourceUrl: "https://ollama.com/library/test",
    checkedOn: "2026-12-10",
    qualityTier: null,
    qualityNote: null,
    ...overrides,
  };
}

// All 15 required hardware profiles
const PROFILES: Record<string, DeviceSpec> = {
  gtx1650_4gb: {
    kind: "discrete_gpu",
    gpus: [
      {
        id: "nvidia-gtx-1650",
        name: "NVIDIA GeForce GTX 1650",
        memoryGB: 4,
        bandwidthGBs: 128,
        backend: "cuda",
        vendor: "nvidia",
        formFactor: "desktop",
      },
    ],
    ramGB: 16,
  },
  rtx3060_12gb: {
    kind: "discrete_gpu",
    gpus: [
      {
        id: "nvidia-rtx-3060",
        name: "NVIDIA GeForce RTX 3060 12GB",
        memoryGB: 12,
        bandwidthGBs: 360,
        backend: "cuda",
        vendor: "nvidia",
        formFactor: "desktop",
      },
    ],
    ramGB: 32,
  },
  rtx4050_laptop_6gb: {
    kind: "discrete_gpu",
    gpus: [
      {
        id: "nvidia-rtx-4050-laptop",
        name: "NVIDIA GeForce RTX 4050 Laptop",
        memoryGB: 6,
        bandwidthGBs: 192,
        backend: "cuda",
        vendor: "nvidia",
        formFactor: "laptop",
      },
    ],
    ramGB: 16,
  },
  rtx4060_8gb_16gb_ram: {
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
  },
  rtx4060_8gb_unknown_ram: {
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
    ramGB: null,
  },
  rtx4090_24gb: {
    kind: "discrete_gpu",
    gpus: [
      {
        id: "nvidia-rtx-4090",
        name: "NVIDIA GeForce RTX 4090",
        memoryGB: 24,
        bandwidthGBs: 1008,
        backend: "cuda",
        vendor: "nvidia",
        formFactor: "desktop",
      },
    ],
    ramGB: 64,
  },
  rtx5090_32gb: {
    kind: "discrete_gpu",
    gpus: [
      {
        id: "nvidia-rtx-5090",
        name: "NVIDIA GeForce RTX 5090",
        memoryGB: 32,
        bandwidthGBs: 1792,
        backend: "cuda",
        vendor: "nvidia",
        formFactor: "desktop",
      },
    ],
    ramGB: 64,
  },
  two_rtx3090s: {
    kind: "discrete_gpu",
    gpus: [
      {
        id: "nvidia-rtx-3090",
        name: "NVIDIA GeForce RTX 3090",
        memoryGB: 24,
        bandwidthGBs: 936,
        backend: "cuda",
        vendor: "nvidia",
        formFactor: "desktop",
      },
      {
        id: "nvidia-rtx-3090",
        name: "NVIDIA GeForce RTX 3090",
        memoryGB: 24,
        bandwidthGBs: 936,
        backend: "cuda",
        vendor: "nvidia",
        formFactor: "desktop",
      },
    ],
    ramGB: 64,
  },
  apple_m1_8gb: {
    kind: "apple_silicon",
    chipId: "apple-m1",
    chipName: "Apple M1",
    unifiedMemoryGB: 8,
    unifiedBandwidthGBs: 68.25,
  },
  apple_m3_pro_36gb: {
    kind: "apple_silicon",
    chipId: "apple-m3-pro",
    chipName: "Apple M3 Pro",
    unifiedMemoryGB: 36,
    unifiedBandwidthGBs: 150,
  },
  apple_m4_max_64gb: {
    kind: "apple_silicon",
    chipId: "apple-m4-max",
    chipName: "Apple M4 Max",
    unifiedMemoryGB: 64,
    unifiedBandwidthGBs: 546,
  },
  cpu_only_8gb: {
    kind: "cpu_only",
    ramGB: 8,
    ramBandwidthGBs: null,
  },
  cpu_only_32gb: {
    kind: "cpu_only",
    ramGB: 32,
    ramBandwidthGBs: 50,
  },
  unknown_gpu_no_bandwidth: {
    kind: "discrete_gpu",
    gpus: [
      {
        name: "Unknown GPU",
        memoryGB: 12,
        bandwidthGBs: null,
        backend: "unknown",
        vendor: "unknown",
      },
    ],
    ramGB: 32,
    confidence: { gpu: "user", bandwidth: "assumed" },
  },
  rx7900xtx_24gb: {
    kind: "discrete_gpu",
    gpus: [
      {
        id: "amd-rx-7900-xtx",
        name: "AMD Radeon RX 7900 XTX",
        memoryGB: 24,
        bandwidthGBs: 960,
        backend: "rocm",
        vendor: "amd",
        formFactor: "desktop",
      },
    ],
    ramGB: 64,
  },
};

describe("KV cache & memory formulas", () => {
  it("computes kvCacheGB with default bytesPerValue = 2 and overhead = 0.8", () => {
    const model = makeModel({ layers: 32, kvHeads: 8, headDim: 128, fileGB: 4.9 });
    // (2 * 32 * 4096 * 8 * 128 * 2) / 1e9 = 0.536870912 GB
    const kv = calculateKvCacheGB(model, 4096);
    expect(kv).toBeCloseTo(0.536870912, 9);

    const needed = calculateMemoryNeededGB(model, 4096);
    expect(needed.overheadGB).toBe(0.8);
    expect(needed.memoryNeededGB).toBeCloseTo(4.9 + 0.536870912 + 0.8, 9);
  });

  it("supports custom bytesPerValue", () => {
    const model = makeModel({ layers: 32, kvHeads: 8, headDim: 128 });
    const kvFp8 = calculateKvCacheGB(model, 4096, 1);
    expect(kvFp8).toBeCloseTo(0.268435456, 9);
  });

  it("resolves context defaults (4096 chat/vision, 64000 coding) and clamps to maxContext with note", () => {
    const shortModel = makeModel({ maxContext: 8192 });

    const chat = resolveContextLength(shortModel, "chat");
    expect(chat.contextLength).toBe(4096);
    expect(chat.wasCapped).toBe(false);
    expect(chat.note).toBeNull();

    const vision = resolveContextLength(shortModel, "vision");
    expect(vision.contextLength).toBe(4096);
    expect(vision.wasCapped).toBe(false);

    const coding = resolveContextLength(shortModel, "coding");
    expect(coding.contextLength).toBe(8192);
    expect(coding.wasCapped).toBe(true);
    expect(coding.note).toContain("8192");

    const customCapped = resolveContextLength(shortModel, "chat", 32768);
    expect(customCapped.contextLength).toBe(8192);
    expect(customCapped.wasCapped).toBe(true);
    expect(customCapped.note).toContain("32768");
  });
});

describe("Usable memory & multi-GPU rules", () => {
  it("clamps discrete GPU usable VRAM >= 0 when vramGB <= 1", () => {
    const tinyGpu: DeviceSpec = {
      kind: "discrete_gpu",
      gpus: [{ name: "Tiny GPU", memoryGB: 0.5, bandwidthGBs: 32 }],
      ramGB: 16,
    };
    const res = calculateUsableMemory(tinyGpu);
    expect(res.usableVramGB).toBe(0);
    expect(res.usableMemoryGB).toBe(0);
    expect(res.spareRamGB).toBe(12);
  });

  it("clamps CPU usable RAM >= 0 when ramGB <= 4", () => {
    const tinyCpu: DeviceSpec = { kind: "cpu_only", ramGB: 4 };
    const res = calculateUsableMemory(tinyCpu);
    expect(res.usableMemoryGB).toBe(0);
  });

  it("applies 0.65 for Apple Silicon <= 36 GB and 0.75 for > 36 GB", () => {
    expect(calculateUsableMemory(PROFILES.apple_m1_8gb).usableMemoryGB).toBeCloseTo(5.2, 6);
    expect(calculateUsableMemory(PROFILES.apple_m3_pro_36gb).usableMemoryGB).toBeCloseTo(23.4, 6);
    expect(calculateUsableMemory(PROFILES.apple_m4_max_64gb).usableMemoryGB).toBeCloseTo(48, 6);
  });

  it("selects largest GPU by VRAM and tie-breaks on bandwidth", () => {
    const selection = selectPrimaryGpu([
      { name: "Small", memoryGB: 8, bandwidthGBs: 500 },
      { name: "Large Slow", memoryGB: 24, bandwidthGBs: 700 },
      { name: "Large Fast", memoryGB: 24, bandwidthGBs: 1008 },
    ]);
    expect(selection.primaryGpu?.name).toBe("Large Fast");
    expect(selection.note).toContain("Multiple GPUs provided (3)");
  });
});

describe("Verdict decision order & edge cases", () => {
  it("evaluates exact boundaries for runs_well, tight, partly_cpu, wont_run", () => {
    // RTX 3060 12GB => usableVramGB = 11, 0.8 * 11 = 8.8 GB; ramGB = 32 => spareRamGB = 28, total = 39 GB
    const modelRunsWell = makeModel({ fileGB: 7.4, layers: 1, kvHeads: 1, headDim: 128 });
    // kv = 2 * 1 * 4096 * 1 * 128 * 2 / 1e9 = 0.002097152, needed ~= 8.202 <= 8.8
    expect(evaluateFit(modelRunsWell, PROFILES.rtx3060_12gb).verdict).toBe("runs_well");

    const modelTight = makeModel({ fileGB: 9.5, layers: 1, kvHeads: 1, headDim: 128 });
    // needed ~= 10.302 -> > 8.8 and <= 11
    expect(evaluateFit(modelTight, PROFILES.rtx3060_12gb).verdict).toBe("tight");

    const modelPartlyCpu = makeModel({ fileGB: 14, layers: 1, kvHeads: 1, headDim: 128 });
    // needed ~= 14.802 -> > 11 and <= 39
    expect(evaluateFit(modelPartlyCpu, PROFILES.rtx3060_12gb).verdict).toBe("partly_cpu");

    const modelWontRun = makeModel({ fileGB: 45, layers: 1, kvHeads: 1, headDim: 128 });
    expect(evaluateFit(modelWontRun, PROFILES.rtx3060_12gb).verdict).toBe("wont_run");
  });

  it("never returns partly_cpu for Apple Silicon or CPU-only", () => {
    const bigModel = makeModel({ fileGB: 10 });
    expect(evaluateFit(bigModel, PROFILES.apple_m1_8gb).verdict).toBe("wont_run");
    expect(evaluateFit(bigModel, PROFILES.cpu_only_8gb).verdict).toBe("wont_run");
  });

  it("assumes spareRamGB = 0 and records note when discrete GPU RAM is unknown", () => {
    const model = makeModel({ fileGB: 8.5 });
    const res = evaluateFit(model, PROFILES.rtx4060_8gb_unknown_ram);
    expect(res.usableVramGB).toBe(7);
    expect(res.spareRamGB).toBe(0);
    expect(res.verdict).toBe("wont_run");
    expect(res.confidence).toBe("assumed");
    expect(res.assumptions.some((a) => a.toLowerCase().includes("ram"))).toBe(true);

    // Same model on RTX 4060 8 GB with 16 GB RAM gets partly_cpu
    const resWithRam = evaluateFit(model, PROFILES.rtx4060_8gb_16gb_ram);
    expect(resWithRam.spareRamGB).toBe(12);
    expect(resWithRam.verdict).toBe("partly_cpu");
  });
});

describe("All 15 required hardware profiles fit verification", () => {
  const small1b = makeModel({ tag: "small:1b", paramsB: 1, activeParamsB: 1, fileGB: 0.815, layers: 26, kvHeads: 1, headDim: 256 });
  const med8b = makeModel({ tag: "med:8b", paramsB: 8, activeParamsB: 8, fileGB: 4.9, layers: 32, kvHeads: 8, headDim: 128 });
  const large24b = makeModel({ tag: "large:24b", paramsB: 24, activeParamsB: 24, fileGB: 14.3, layers: 40, kvHeads: 8, headDim: 128 });
  const xl70b = makeModel({ tag: "xl:70b", paramsB: 70, activeParamsB: 70, fileGB: 42.5, layers: 80, kvHeads: 8, headDim: 128 });

  it("1. GTX 1650 4 GB (3 GB usable VRAM, 12 GB spare RAM)", () => {
    expect(evaluateFit(small1b, PROFILES.gtx1650_4gb).verdict).toBe("runs_well");
    expect(evaluateFit(med8b, PROFILES.gtx1650_4gb).verdict).toBe("partly_cpu");
    expect(evaluateFit(large24b, PROFILES.gtx1650_4gb).verdict).toBe("wont_run");
  });

  it("2. RTX 3060 12 GB (11 GB usable VRAM)", () => {
    expect(evaluateFit(med8b, PROFILES.rtx3060_12gb).verdict).toBe("runs_well");
    expect(evaluateFit(large24b, PROFILES.rtx3060_12gb).verdict).toBe("partly_cpu");
  });

  it("3. RTX 4050 laptop 6 GB (5 GB usable VRAM)", () => {
    expect(evaluateFit(small1b, PROFILES.rtx4050_laptop_6gb).verdict).toBe("runs_well");
    expect(evaluateFit(med8b, PROFILES.rtx4050_laptop_6gb).verdict).toBe("partly_cpu");
  });

  it("4. RTX 4060 8 GB with 16 GB RAM (7 GB usable VRAM, 12 GB spare RAM)", () => {
    expect(evaluateFit(med8b, PROFILES.rtx4060_8gb_16gb_ram).verdict).toBe("tight");
    expect(evaluateFit(large24b, PROFILES.rtx4060_8gb_16gb_ram).verdict).toBe("partly_cpu");
  });

  it("5. RTX 4060 8 GB with unknown RAM (7 GB usable VRAM, 0 GB spare RAM)", () => {
    expect(evaluateFit(med8b, PROFILES.rtx4060_8gb_unknown_ram).verdict).toBe("tight");
    expect(evaluateFit(large24b, PROFILES.rtx4060_8gb_unknown_ram).verdict).toBe("wont_run");
  });

  it("6. RTX 4090 24 GB (23 GB usable VRAM)", () => {
    expect(evaluateFit(large24b, PROFILES.rtx4090_24gb).verdict).toBe("runs_well");
    expect(evaluateFit(xl70b, PROFILES.rtx4090_24gb).verdict).toBe("partly_cpu");
  });

  it("7. RTX 5090 32 GB (31 GB usable VRAM)", () => {
    expect(evaluateFit(large24b, PROFILES.rtx5090_32gb).verdict).toBe("runs_well");
    expect(evaluateFit(xl70b, PROFILES.rtx5090_32gb).verdict).toBe("partly_cpu");
  });

  it("8. two RTX 3090s (uses single 24 GB GPU -> 23 GB usable VRAM + assumption note)", () => {
    const res = evaluateFit(large24b, PROFILES.two_rtx3090s);
    expect(res.usableVramGB).toBe(23);
    expect(res.verdict).toBe("runs_well");
    expect(res.assumptions.some((a) => a.includes("Multiple GPUs"))).toBe(true);
    expect(evaluateFit(xl70b, PROFILES.two_rtx3090s).verdict).toBe("partly_cpu");
  });

  it("9. Apple M1 8 GB (5.2 GB usable)", () => {
    expect(evaluateFit(small1b, PROFILES.apple_m1_8gb).verdict).toBe("runs_well");
    expect(evaluateFit(med8b, PROFILES.apple_m1_8gb).verdict).toBe("wont_run");
  });

  it("10. M3 Pro 36 GB (23.4 GB usable)", () => {
    expect(evaluateFit(large24b, PROFILES.apple_m3_pro_36gb).verdict).toBe("runs_well");
    expect(evaluateFit(xl70b, PROFILES.apple_m3_pro_36gb).verdict).toBe("wont_run");
  });

  it("11. M4 Max 64 GB (48 GB usable)", () => {
    expect(evaluateFit(large24b, PROFILES.apple_m4_max_64gb).verdict).toBe("runs_well");
    expect(evaluateFit(xl70b, PROFILES.apple_m4_max_64gb).verdict).toBe("tight");
    expect(
      evaluateFit(xl70b, PROFILES.apple_m4_max_64gb, { useCase: "coding" }).verdict,
    ).toBe("wont_run");
  });

  it("12. CPU only 8 GB (4 GB usable)", () => {
    expect(evaluateFit(small1b, PROFILES.cpu_only_8gb).verdict).toBe("runs_well");
    expect(evaluateFit(med8b, PROFILES.cpu_only_8gb).verdict).toBe("wont_run");
  });

  it("13. CPU only 32 GB (28 GB usable)", () => {
    expect(evaluateFit(med8b, PROFILES.cpu_only_32gb).verdict).toBe("runs_well");
    expect(evaluateFit(large24b, PROFILES.cpu_only_32gb).verdict).toBe("runs_well");
  });

  it("14. unknown GPU without bandwidth (still computes fit verdict)", () => {
    const res = evaluateFit(med8b, PROFILES.unknown_gpu_no_bandwidth);
    expect(res.usableVramGB).toBe(11);
    expect(res.verdict).toBe("runs_well");
  });

  it("15. RX 7900 XTX 24 GB (23 GB usable VRAM)", () => {
    expect(evaluateFit(large24b, PROFILES.rx7900xtx_24gb).verdict).toBe("runs_well");
  });
});
