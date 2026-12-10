import { describe, expect, it } from "vitest";
import { evaluateModel, rankModels } from "../src/lib/rank";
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
    useCases: ["chat"],
    license: "Apache-2.0",
    sourceUrl: "https://ollama.com/library/test",
    checkedOn: "2026-12-10",
    qualityTier: null,
    qualityNote: null,
    ...overrides,
  };
}

const RTX_3060_12GB: DeviceSpec = {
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
};

describe("rankModels filtering & sorting", () => {
  it("filters by useCase and drops wont_run models", () => {
    const models: ModelRecord[] = [
      makeModel({ tag: "chat-small", paramsB: 4, activeParamsB: 4, fileGB: 2.5, useCases: ["chat"] }),
      makeModel({ tag: "vision-only", paramsB: 4, activeParamsB: 4, fileGB: 2.5, useCases: ["vision"] }),
      makeModel({ tag: "chat-huge-wont-run", paramsB: 120, activeParamsB: 120, fileGB: 70, useCases: ["chat"] }),
      makeModel({ tag: "coding-and-chat", paramsB: 8, activeParamsB: 8, fileGB: 4.9, useCases: ["chat", "coding"] }),
    ];

    const chatResult = rankModels(models, RTX_3060_12GB, { useCase: "chat" });
    expect(chatResult.droppedCount).toBe(1);
    expect(chatResult.ranked.map((r) => r.model.tag)).toEqual([
      "coding-and-chat",
      "chat-small",
    ]);

    const visionResult = rankModels(models, RTX_3060_12GB, { useCase: "vision" });
    expect(visionResult.droppedCount).toBe(0);
    expect(visionResult.ranked.map((r) => r.model.tag)).toEqual(["vision-only"]);
  });

  it("sorts by verdict > paramsB > speed and hides best labels when qualityTier is null", () => {
    const models: ModelRecord[] = [
      makeModel({ tag: "m-partly-30b", paramsB: 30, activeParamsB: 30, fileGB: 18, layers: 1, kvHeads: 1, headDim: 128 }),
      makeModel({ tag: "m-tight-14b", paramsB: 14, activeParamsB: 14, fileGB: 9.2, layers: 1, kvHeads: 1, headDim: 128 }),
      makeModel({ tag: "m-well-3b", paramsB: 3, activeParamsB: 3, fileGB: 2.0, layers: 1, kvHeads: 1, headDim: 128 }),
      makeModel({ tag: "m-well-8b", paramsB: 8, activeParamsB: 8, fileGB: 4.9, layers: 1, kvHeads: 1, headDim: 128 }),
    ];

    const res = rankModels(models, RTX_3060_12GB, { useCase: "chat" });
    expect(res.ranked.map((r) => [r.model.tag, r.verdict])).toEqual([
      ["m-well-8b", "runs_well"],
      ["m-well-3b", "runs_well"],
      ["m-tight-14b", "tight"],
      ["m-partly-30b", "partly_cpu"],
    ]);

    expect(res.bestQuality).toBeNull();
    expect(res.fastest).toBeNull();
    expect(res.bestBalance).toBeNull();
  });

  it("computes bestQuality, fastest, and bestBalance when qualityTier is populated", () => {
    const models: ModelRecord[] = [
      makeModel({
        tag: "fast-small-tier2",
        paramsB: 3,
        activeParamsB: 3,
        fileGB: 2.0,
        layers: 1,
        kvHeads: 1,
        headDim: 128,
        qualityTier: 2,
      }),
      makeModel({
        tag: "balanced-mid-tier4",
        paramsB: 8,
        activeParamsB: 8,
        fileGB: 5.0,
        layers: 1,
        kvHeads: 1,
        headDim: 128,
        qualityTier: 4,
      }),
      makeModel({
        tag: "tight-high-tier5",
        paramsB: 14,
        activeParamsB: 14,
        fileGB: 9.2,
        layers: 1,
        kvHeads: 1,
        headDim: 128,
        qualityTier: 5,
      }),
      makeModel({
        tag: "partly-tier5",
        paramsB: 30,
        activeParamsB: 30,
        fileGB: 18,
        layers: 1,
        kvHeads: 1,
        headDim: 128,
        qualityTier: 5,
      }),
    ];

    const res = rankModels(models, RTX_3060_12GB, { useCase: "chat" });

    expect(res.ranked.map((r) => r.model.tag)).toEqual([
      "balanced-mid-tier4",
      "fast-small-tier2",
      "tight-high-tier5",
      "partly-tier5",
    ]);

    // bestQuality = highest tier that runs_well or tight (tier 5 tight beats tier 4 runs_well)
    expect(res.bestQuality?.model.tag).toBe("tight-high-tier5");

    // fastest = highest speed that runs_well or tight
    expect(res.fastest?.model.tag).toBe("fast-small-tier2");

    // bestBalance = highest tier that runs_well at lowToks >= 10 (360 / 5 * 0.5 = 36 tok/s >= 10)
    expect(res.bestBalance?.model.tag).toBe("balanced-mid-tier4");
  });

  it("returns bestBalance: null when no runs_well model meets lowToks >= 10", () => {
    const slowCpu: DeviceSpec = {
      kind: "cpu_only",
      ramGB: 32,
      ramBandwidthGBs: 30,
    };
    const models: ModelRecord[] = [
      makeModel({
        tag: "slow-8b",
        paramsB: 8,
        activeParamsB: 8,
        fileGB: 5.0,
        layers: 1,
        kvHeads: 1,
        headDim: 128,
        qualityTier: 4,
      }),
    ];

    // (30 / 5) * 0.5 = 3 tok/s < 10
    const res = rankModels(models, slowCpu, { useCase: "chat" });
    expect(res.bestQuality?.model.tag).toBe("slow-8b");
    expect(res.fastest?.model.tag).toBe("slow-8b");
    expect(res.bestBalance).toBeNull();
  });

  it("handles unknown GPU bandwidth gracefully in evaluateModel and rankModels", () => {
    const unknownGpu: DeviceSpec = {
      kind: "discrete_gpu",
      gpus: [{ name: "Mystery GPU", memoryGB: 12, bandwidthGBs: null }],
      ramGB: 32,
    };
    const models: ModelRecord[] = [
      makeModel({ tag: "m8b", paramsB: 8, activeParamsB: 8, fileGB: 4.9, qualityTier: 4 }),
      makeModel({ tag: "m3b", paramsB: 3, activeParamsB: 3, fileGB: 2.0, qualityTier: 2 }),
    ];

    const single = evaluateModel(models[0], unknownGpu);
    expect(single.verdict).toBe("runs_well");
    expect(single.speed).toBeNull();
    expect(single.confidence).toBe("assumed");

    const res = rankModels(models, unknownGpu, { useCase: "chat" });
    expect(res.ranked.map((r) => r.model.tag)).toEqual(["m8b", "m3b"]);
    expect(res.bestQuality?.model.tag).toBe("m8b");
    expect(res.fastest).toBeNull();
    expect(res.bestBalance).toBeNull();
  });

  it("supports sortBy: 'speed' and sortBy: 'params'", () => {
    const models: ModelRecord[] = [
      makeModel({ tag: "m-small-fast", paramsB: 3, activeParamsB: 3, fileGB: 2.0, layers: 1, kvHeads: 1, headDim: 128 }),
      makeModel({ tag: "m-mid-well", paramsB: 8, activeParamsB: 8, fileGB: 5.0, layers: 1, kvHeads: 1, headDim: 128 }),
      makeModel({ tag: "m-big-tight", paramsB: 14, activeParamsB: 14, fileGB: 9.2, layers: 1, kvHeads: 1, headDim: 128 }),
    ];

    const bySpeed = rankModels(models, RTX_3060_12GB, {
      useCase: "chat",
      sortBy: "speed",
    });
    expect(bySpeed.ranked.map((r) => r.model.tag)).toEqual([
      "m-small-fast",
      "m-mid-well",
      "m-big-tight",
    ]);

    const byParams = rankModels(models, RTX_3060_12GB, {
      useCase: "chat",
      sortBy: "params",
    });
    expect(byParams.ranked.map((r) => r.model.tag)).toEqual([
      "m-big-tight",
      "m-mid-well",
      "m-small-fast",
    ]);
  });
});
