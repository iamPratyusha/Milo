import { describe, expect, it } from "vitest";
import chipsData from "../src/data/chips.json";
import gpusData from "../src/data/gpus.json";
import modelsData from "../src/data/models.json";
import { rankModels } from "../src/lib/rank";
import {
  ChipsFileSchema,
  GpusFileSchema,
  ModelsFileSchema,
  type ChipRecord,
  type DeviceSpec,
  type GpuDeviceEntry,
  type GpuRecord,
  type ModelRecord,
} from "../src/lib/schema";

const REQUIRED_MODEL_TAGS = [
  "gemma3:1b",
  "gemma3:4b",
  "gemma3:12b",
  "gemma4:e2b",
  "gemma4:12b",
  "gemma4:31b",
  "qwen3.5:2b",
  "qwen3.5:9b",
  "qwen3.6:27b",
  "qwen3-coder:30b",
  "qwen3-coder-next",
  "qwen4:35b-a3b",
  "gpt-oss:20b",
  "gpt-oss:120b",
  "llama3.2:3b",
  "llama3.1:8b",
  "llama3.3:70b",
  "devstral-small-2:24b",
  "phi4-mini",
  "mistral:7b",
];

function toGpuEntry(gpu: GpuRecord): GpuDeviceEntry {
  return {
    id: gpu.id,
    name: gpu.name,
    memoryGB: gpu.memoryGB,
    bandwidthGBs: gpu.bandwidthGBs,
    backend: gpu.backend,
    vendor: gpu.vendor,
    formFactor: gpu.formFactor,
  };
}

function findGpu(gpus: GpuRecord[], id: string): GpuRecord {
  const found = gpus.find((g) => g.id === id);
  if (!found) {
    throw new Error(`Missing GPU record: ${id}`);
  }
  return found;
}

function findChip(chips: ChipRecord[], id: string): ChipRecord {
  const found = chips.find((c) => c.id === id);
  if (!found) {
    throw new Error(`Missing Chip record: ${id}`);
  }
  return found;
}

describe("Data files schema and coverage", () => {
  it("validates models.json with all 20 V1 models and null quality tiers", () => {
    const models = ModelsFileSchema.parse(modelsData);
    expect(models).toHaveLength(20);

    const tags = models.map((m) => m.tag);
    expect(new Set(tags).size).toBe(20);
    for (const requiredTag of REQUIRED_MODEL_TAGS) {
      expect(tags).toContain(requiredTag);
    }

    for (const model of models) {
      expect(model.qualityTier).toBeNull();
      expect(model.qualityNote).toBeNull();
      expect(model.sourceUrl.startsWith("https://")).toBe(true);
    }
  });

  it("validates gpus.json + chips.json (>= 40 records, unique IDs, all required families)", () => {
    const gpus = GpusFileSchema.parse(gpusData);
    const chips = ChipsFileSchema.parse(chipsData);

    expect(gpus.length + chips.length).toBeGreaterThanOrEqual(40);
    expect(new Set(gpus.map((g) => g.id)).size).toBe(gpus.length);
    expect(new Set(chips.map((c) => c.id)).size).toBe(chips.length);

    // Required GPU & chip families
    expect(gpus.some((g) => g.id.includes("gtx-1650"))).toBe(true);
    expect(gpus.some((g) => g.id.includes("rtx-30") && g.formFactor === "desktop")).toBe(true);
    expect(gpus.some((g) => g.id.includes("rtx-30") && g.formFactor === "laptop")).toBe(true);
    expect(gpus.some((g) => g.id.includes("rtx-40") && g.formFactor === "desktop")).toBe(true);
    expect(gpus.some((g) => g.id.includes("rtx-40") && g.formFactor === "laptop")).toBe(true);
    expect(gpus.some((g) => g.id.includes("rtx-50") && g.formFactor === "desktop")).toBe(true);
    expect(gpus.some((g) => g.id.includes("rtx-50") && g.formFactor === "laptop")).toBe(true);
    expect(gpus.some((g) => g.id.startsWith("amd-rx-6"))).toBe(true);
    expect(gpus.some((g) => g.id.startsWith("amd-rx-7"))).toBe(true);

    for (const gen of ["m1", "m2", "m3", "m4", "m5"]) {
      expect(chips.some((c) => c.id.startsWith(`apple-${gen}`))).toBe(true);
    }
  });
});

describe("End-to-end ranking over real models & hardware for all 15 profiles", () => {
  const models: ModelRecord[] = ModelsFileSchema.parse(modelsData);
  const gpus: GpuRecord[] = GpusFileSchema.parse(gpusData);
  const chips: ChipRecord[] = ChipsFileSchema.parse(chipsData);

  const m1 = findChip(chips, "apple-m1");
  const m3Pro = findChip(chips, "apple-m3-pro");
  const m4Max = findChip(chips, "apple-m4-max");
  const rtx3090 = findGpu(gpus, "nvidia-rtx-3090");
  const rtx4060 = findGpu(gpus, "nvidia-rtx-4060");

  const profileCases: Array<{ name: string; device: DeviceSpec }> = [
    {
      name: "1. GTX 1650 4 GB",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(findGpu(gpus, "nvidia-gtx-1650"))],
        ramGB: 16,
      },
    },
    {
      name: "2. RTX 3060 12 GB",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(findGpu(gpus, "nvidia-rtx-3060-12gb"))],
        ramGB: 32,
      },
    },
    {
      name: "3. RTX 4050 laptop 6 GB",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(findGpu(gpus, "nvidia-rtx-4050-laptop"))],
        ramGB: 16,
      },
    },
    {
      name: "4. RTX 4060 8 GB with 16 GB RAM",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(rtx4060)],
        ramGB: 16,
      },
    },
    {
      name: "5. RTX 4060 8 GB with unknown RAM",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(rtx4060)],
        ramGB: null,
      },
    },
    {
      name: "6. RTX 4090 24 GB",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(findGpu(gpus, "nvidia-rtx-4090"))],
        ramGB: 64,
      },
    },
    {
      name: "7. RTX 5090 32 GB",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(findGpu(gpus, "nvidia-rtx-5090"))],
        ramGB: 64,
      },
    },
    {
      name: "8. two RTX 3090s",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(rtx3090), toGpuEntry(rtx3090)],
        ramGB: 64,
      },
    },
    {
      name: "9. Apple M1 8 GB",
      device: {
        kind: "apple_silicon",
        chipId: m1.id,
        chipName: m1.name,
        unifiedMemoryGB: 8,
        unifiedBandwidthGBs: m1.bandwidthGBs,
      },
    },
    {
      name: "10. M3 Pro 36 GB",
      device: {
        kind: "apple_silicon",
        chipId: m3Pro.id,
        chipName: m3Pro.name,
        unifiedMemoryGB: 36,
        unifiedBandwidthGBs: m3Pro.bandwidthGBs,
      },
    },
    {
      name: "11. M4 Max 64 GB",
      device: {
        kind: "apple_silicon",
        chipId: m4Max.id,
        chipName: m4Max.name,
        unifiedMemoryGB: 64,
        unifiedBandwidthGBs: m4Max.bandwidthGBs,
      },
    },
    {
      name: "12. CPU only 8 GB",
      device: {
        kind: "cpu_only",
        ramGB: 8,
        ramBandwidthGBs: null,
      },
    },
    {
      name: "13. CPU only 32 GB",
      device: {
        kind: "cpu_only",
        ramGB: 32,
        ramBandwidthGBs: 50,
      },
    },
    {
      name: "14. unknown GPU without bandwidth",
      device: {
        kind: "discrete_gpu",
        gpus: [{ name: "Unknown GPU", memoryGB: 12, bandwidthGBs: null }],
        ramGB: 32,
      },
    },
    {
      name: "15. RX 7900 XTX 24 GB",
      device: {
        kind: "discrete_gpu",
        gpus: [toGpuEntry(findGpu(gpus, "amd-rx-7900-xtx"))],
        ramGB: 64,
      },
    },
  ];

  it.each(profileCases)(
    "ranks real models cleanly for profile $name",
    ({ name, device }) => {
      const chatRes = rankModels(models, device, { useCase: "chat" });
      const codingRes = rankModels(models, device, { useCase: "coding" });
      const visionRes = rankModels(models, device, { useCase: "vision" });

      expect(chatRes.ranked.length).toBeGreaterThan(0);
      expect(chatRes.ranked.every((e) => e.verdict !== "wont_run")).toBe(true);
      expect(codingRes.ranked.every((e) => e.verdict !== "wont_run")).toBe(true);
      expect(visionRes.ranked.every((e) => e.verdict !== "wont_run")).toBe(true);

      // Because qualityTier is null in V1 Week 1 data, all best* labels must be null
      expect(chatRes.bestQuality).toBeNull();
      expect(chatRes.fastest).toBeNull();
      expect(chatRes.bestBalance).toBeNull();

      if (name.includes("unknown GPU")) {
        expect(chatRes.ranked.every((e) => e.speed === null)).toBe(true);
      } else {
        expect(chatRes.ranked.every((e) => e.speed !== null)).toBe(true);
        expect(
          chatRes.ranked.every((e) => e.speed!.formatted.includes("tok/s")),
        ).toBe(true);
      }

      if (name.includes("two RTX 3090s")) {
        expect(
          chatRes.ranked.every((e) =>
            e.assumptions.some((a) => a.includes("Multiple GPUs")),
          ),
        ).toBe(true);
      }

      if (name.includes("unknown RAM")) {
        expect(
          chatRes.ranked.every((e) => e.verdict !== "partly_cpu"),
        ).toBe(true);
        expect(
          chatRes.ranked.every((e) => e.confidence === "assumed"),
        ).toBe(true);
      }
    },
  );
});
