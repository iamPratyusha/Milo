import type {
  ConfidenceLevel,
  DeviceKind,
  DeviceSpec,
  FitVerdict,
  GpuDeviceEntry,
  ModelRecord,
  UseCase,
} from "./schema";

export const KV_BYTES_PER_VALUE_DEFAULT = 2;
export const OVERHEAD_GB = 0.8;
export const DISCRETE_GPU_VRAM_RESERVE_GB = 1;
export const SYSTEM_RAM_RESERVE_GB = 4;
export const APPLE_SILICON_LOW_MEM_THRESHOLD_GB = 36;
export const APPLE_SILICON_LOW_MEM_FRACTION = 0.65;
export const APPLE_SILICON_HIGH_MEM_FRACTION = 0.75;
export const RUNS_WELL_HEADROOM_FRACTION = 0.8;

export const DEFAULT_CONTEXT_BY_USE_CASE: Record<UseCase, number> = {
  chat: 4096,
  vision: 4096,
  coding: 64000,
};

export interface FitOptions {
  useCase?: UseCase;
  contextLength?: number;
  bytesPerValue?: number;
}

export interface ContextResolution {
  contextLength: number;
  wasCapped: boolean;
  note: string | null;
}

export interface PrimaryGpuSelection {
  primaryGpu: GpuDeviceEntry | null;
  gpuCount: number;
  note: string | null;
}

export interface UsableMemoryResult {
  usableMemoryGB: number;
  usableVramGB: number | null;
  spareRamGB: number | null;
  primaryGpu: GpuDeviceEntry | null;
  assumptions: string[];
  hasAssumedValues: boolean;
}

export interface FitEvaluation {
  model: ModelRecord;
  verdict: FitVerdict;
  contextLength: number;
  kvCacheGB: number;
  overheadGB: number;
  memoryNeededGB: number;
  usableMemoryGB: number;
  usableVramGB: number | null;
  spareRamGB: number | null;
  primaryGpu: GpuDeviceEntry | null;
  assumptions: string[];
  hasAssumedValues: boolean;
  confidence: ConfidenceLevel;
}

/**
 * Selects the primary GPU (largest VRAM, tie-breaking on bandwidth).
 * Multi-GPU configurations are not pooled in V1; a note is emitted when >1 GPU is present.
 */
export function selectPrimaryGpu(gpus?: GpuDeviceEntry[]): PrimaryGpuSelection {
  if (!gpus || gpus.length === 0) {
    return { primaryGpu: null, gpuCount: 0, note: null };
  }

  let best = gpus[0];
  for (let i = 1; i < gpus.length; i += 1) {
    const candidate = gpus[i];
    if (candidate.memoryGB > best.memoryGB) {
      best = candidate;
    } else if (candidate.memoryGB === best.memoryGB) {
      const candidateBw = candidate.bandwidthGBs ?? -1;
      const bestBw = best.bandwidthGBs ?? -1;
      if (candidateBw > bestBw) {
        best = candidate;
      }
    }
  }

  const note =
    gpus.length > 1
      ? `Multiple GPUs provided (${gpus.length}); evaluated using largest GPU (${best.name}, ${best.memoryGB} GB VRAM) without multi-GPU pooling.`
      : null;

  return { primaryGpu: best, gpuCount: gpus.length, note };
}

/**
 * Resolves the target context length from user override or use-case default,
 * clamping to [1, model.maxContext] and recording a note if capped.
 */
export function resolveContextLength(
  model: ModelRecord,
  useCase: UseCase = "chat",
  requestedContextLength?: number,
): ContextResolution {
  const hasOverride =
    typeof requestedContextLength === "number" &&
    Number.isFinite(requestedContextLength) &&
    requestedContextLength > 0;

  const target = hasOverride
    ? Math.floor(requestedContextLength)
    : DEFAULT_CONTEXT_BY_USE_CASE[useCase];

  const clamped = Math.max(1, Math.min(target, model.maxContext));
  const wasCapped = target > model.maxContext;

  let note: string | null = null;
  if (wasCapped) {
    note = hasOverride
      ? `Requested context length (${target}) exceeds model maxContext (${model.maxContext}); capped to ${model.maxContext} tokens.`
      : `Default ${useCase} context length (${target}) exceeds model maxContext (${model.maxContext}); capped to ${model.maxContext} tokens.`;
  }

  return {
    contextLength: clamped,
    wasCapped,
    note,
  };
}

/**
 * Computes KV-cache memory in decimal GB:
 * (2 * layers * context * kvHeads * headDim * bytesPerValue) / 1e9
 */
export function calculateKvCacheGB(
  model: ModelRecord,
  contextLength: number,
  bytesPerValue: number = KV_BYTES_PER_VALUE_DEFAULT,
): number {
  const safeContext = Math.max(1, contextLength);
  const safeBytes = bytesPerValue > 0 ? bytesPerValue : KV_BYTES_PER_VALUE_DEFAULT;
  return (
    (2 *
      model.layers *
      safeContext *
      model.kvHeads *
      model.headDim *
      safeBytes) /
    1e9
  );
}

/**
 * Computes total memory needed (model file + KV cache + 0.8 GB runtime overhead).
 */
export function calculateMemoryNeededGB(
  model: ModelRecord,
  contextLength: number,
  bytesPerValue: number = KV_BYTES_PER_VALUE_DEFAULT,
): { kvCacheGB: number; overheadGB: number; memoryNeededGB: number } {
  const kvCacheGB = calculateKvCacheGB(model, contextLength, bytesPerValue);
  const overheadGB = OVERHEAD_GB;
  const memoryNeededGB = model.fileGB + kvCacheGB + overheadGB;
  return { kvCacheGB, overheadGB, memoryNeededGB };
}

/**
 * Computes usable memory on the given device specification along with
 * any explicit assumptions (e.g., unknown system RAM, multi-GPU selection).
 */
export function calculateUsableMemory(device: DeviceSpec): UsableMemoryResult {
  const assumptions: string[] = [];
  let hasAssumedValues = false;

  if (device.kind === "discrete_gpu") {
    const { primaryGpu, note } = selectPrimaryGpu(device.gpus);
    if (note) {
      assumptions.push(note);
    }

    let vramGB = 0;
    if (primaryGpu) {
      vramGB = Math.max(0, primaryGpu.memoryGB);
    } else {
      assumptions.push(
        "No discrete GPU entry provided; assumed 0 GB VRAM.",
      );
      hasAssumedValues = true;
    }

    const usableVramGB = Math.max(0, vramGB - DISCRETE_GPU_VRAM_RESERVE_GB);

    let spareRamGB = 0;
    if (device.ramGB != null && Number.isFinite(device.ramGB)) {
      spareRamGB = Math.max(0, device.ramGB - SYSTEM_RAM_RESERVE_GB);
    } else {
      spareRamGB = 0;
      assumptions.push(
        "System RAM is unknown; assumed 0 GB spare RAM for CPU offloading.",
      );
      hasAssumedValues = true;
    }

    return {
      usableMemoryGB: usableVramGB,
      usableVramGB,
      spareRamGB,
      primaryGpu,
      assumptions,
      hasAssumedValues,
    };
  }

  if (device.kind === "apple_silicon") {
    let memoryGB = 0;
    if (device.unifiedMemoryGB != null && Number.isFinite(device.unifiedMemoryGB)) {
      memoryGB = Math.max(0, device.unifiedMemoryGB);
    } else if (device.ramGB != null && Number.isFinite(device.ramGB)) {
      memoryGB = Math.max(0, device.ramGB);
      assumptions.push(
        "Apple Silicon unifiedMemoryGB not explicitly set; fell back to ramGB.",
      );
      hasAssumedValues = true;
    } else {
      assumptions.push(
        "Apple Silicon unified memory is unknown; assumed 0 GB.",
      );
      hasAssumedValues = true;
    }

    const fraction =
      memoryGB <= APPLE_SILICON_LOW_MEM_THRESHOLD_GB
        ? APPLE_SILICON_LOW_MEM_FRACTION
        : APPLE_SILICON_HIGH_MEM_FRACTION;

    return {
      usableMemoryGB: fraction * memoryGB,
      usableVramGB: null,
      spareRamGB: null,
      primaryGpu: null,
      assumptions,
      hasAssumedValues,
    };
  }

  // CPU or integrated graphics only
  let ramGB = 0;
  if (device.ramGB != null && Number.isFinite(device.ramGB)) {
    ramGB = Math.max(0, device.ramGB);
  } else {
    assumptions.push("System RAM is unknown; assumed 0 GB.");
    hasAssumedValues = true;
  }

  const usableMemoryGB = Math.max(0, ramGB - SYSTEM_RAM_RESERVE_GB);
  return {
    usableMemoryGB,
    usableVramGB: null,
    spareRamGB: null,
    primaryGpu: null,
    assumptions,
    hasAssumedValues,
  };
}

/**
 * Determines fit verdict in strict priority order:
 * runs_well -> tight -> partly_cpu (discrete_gpu only) -> wont_run.
 */
export function determineVerdict(
  memoryNeededGB: number,
  usableMemoryGB: number,
  deviceKind: DeviceKind,
  usableVramGB: number | null,
  spareRamGB: number | null,
): FitVerdict {
  if (memoryNeededGB <= RUNS_WELL_HEADROOM_FRACTION * usableMemoryGB) {
    return "runs_well";
  }
  if (memoryNeededGB <= usableMemoryGB) {
    return "tight";
  }
  if (
    deviceKind === "discrete_gpu" &&
    memoryNeededGB <= (usableVramGB ?? 0) + (spareRamGB ?? 0)
  ) {
    return "partly_cpu";
  }
  return "wont_run";
}

export function resolveDeviceConfidence(
  device: DeviceSpec,
  hasAssumedValues: boolean,
): ConfidenceLevel {
  const levels = [
    device.confidence?.gpu,
    device.confidence?.ram,
    device.confidence?.bandwidth,
  ].filter((level): level is ConfidenceLevel => level !== undefined);

  if (hasAssumedValues || levels.includes("assumed")) {
    return "assumed";
  }
  if (levels.includes("user")) {
    return "user";
  }
  if (levels.length > 0 && levels.every((level) => level === "detected")) {
    return "detected";
  }
  return "user";
}

/**
 * Evaluates memory requirements and fit verdict for a model on a device.
 */
export function evaluateFit(
  model: ModelRecord,
  device: DeviceSpec,
  options: FitOptions = {},
): FitEvaluation {
  const useCase = options.useCase ?? model.useCases[0] ?? "chat";
  const bytesPerValue = options.bytesPerValue ?? KV_BYTES_PER_VALUE_DEFAULT;

  const { contextLength, note: contextNote } = resolveContextLength(
    model,
    useCase,
    options.contextLength,
  );

  const { kvCacheGB, overheadGB, memoryNeededGB } = calculateMemoryNeededGB(
    model,
    contextLength,
    bytesPerValue,
  );

  const memory = calculateUsableMemory(device);
  const assumptions = [...memory.assumptions];
  if (contextNote) {
    assumptions.push(contextNote);
  }

  const verdict = determineVerdict(
    memoryNeededGB,
    memory.usableMemoryGB,
    device.kind,
    memory.usableVramGB,
    memory.spareRamGB,
  );

  const confidence = resolveDeviceConfidence(device, memory.hasAssumedValues);

  return {
    model,
    verdict,
    contextLength,
    kvCacheGB,
    overheadGB,
    memoryNeededGB,
    usableMemoryGB: memory.usableMemoryGB,
    usableVramGB: memory.usableVramGB,
    spareRamGB: memory.spareRamGB,
    primaryGpu: memory.primaryGpu,
    assumptions,
    hasAssumedValues: memory.hasAssumedValues,
    confidence,
  };
}
