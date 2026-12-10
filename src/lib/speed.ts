import { selectPrimaryGpu } from "./fit";
import type {
  DeviceSpec,
  FitVerdict,
  ModelRecord,
  SpeedEstimate,
} from "./schema";

export const EFFICIENCY_LOW = 0.5;
export const EFFICIENCY_HIGH = 0.8;
export const ASSUMED_RAM_BANDWIDTH_GBS = 50;
export const MOE_MIN_ACTIVE_RATIO = 0.3;

export interface SpeedFitInput {
  verdict: FitVerdict;
  memoryNeededGB: number;
  usableVramGB: number | null;
}

export interface SpeedResult {
  speed: SpeedEstimate | null;
  assumptions: string[];
  assumedBandwidth: boolean;
}

export interface GbReadResult {
  gbRead: number;
  isRoughEstimate: boolean;
}

/**
 * Computes effective GB read per generated token.
 * Dense models read `fileGB`; MoE models read `fileGB * max(0.3, activeParamsB / paramsB)`
 * and are marked as rough estimates.
 */
export function calculateGbRead(model: ModelRecord): GbReadResult {
  if (model.activeParamsB < model.paramsB) {
    const ratio = Math.max(
      MOE_MIN_ACTIVE_RATIO,
      model.activeParamsB / model.paramsB,
    );
    return {
      gbRead: model.fileGB * ratio,
      isRoughEstimate: true,
    };
  }

  return {
    gbRead: model.fileGB,
    isRoughEstimate: false,
  };
}

/**
 * Formats a speed range as `"low-high tok/s"` (never a single number),
 * appending `" (rough)"` for MoE rough estimates.
 */
export function formatSpeedRange(
  lowToks: number,
  highToks: number,
  isRoughEstimate: boolean = false,
): string {
  const safeLow = Math.max(0, lowToks);
  const safeHigh = Math.max(safeLow, highToks);

  let lowStr: string;
  let highStr: string;

  if (safeHigh >= 10) {
    let lowInt = Math.round(safeLow);
    let highInt = Math.round(safeHigh);
    if (lowInt === highInt && safeHigh > safeLow) {
      lowInt = Math.floor(safeLow);
      highInt = Math.ceil(safeHigh);
    }
    lowStr = String(lowInt);
    highStr = String(highInt);
  } else if (safeHigh >= 1) {
    lowStr = safeLow.toFixed(1);
    highStr = safeHigh.toFixed(1);
    if (lowStr === highStr && safeHigh > safeLow) {
      lowStr = safeLow.toFixed(2);
      highStr = safeHigh.toFixed(2);
    }
  } else {
    lowStr = safeLow.toFixed(2);
    highStr = safeHigh.toFixed(2);
    if (lowStr === highStr && safeHigh > safeLow) {
      lowStr = safeLow.toFixed(3);
      highStr = safeHigh.toFixed(3);
    }
  }

  const base = `${lowStr}-${highStr} tok/s`;
  return isRoughEstimate ? `${base} (rough)` : base;
}

function resolveRamBandwidth(
  device: DeviceSpec,
  contextLabel: string,
  assumptions: string[],
): { ramBandwidthGBs: number; assumed: boolean } {
  if (
    device.ramBandwidthGBs != null &&
    Number.isFinite(device.ramBandwidthGBs) &&
    device.ramBandwidthGBs > 0
  ) {
    return { ramBandwidthGBs: device.ramBandwidthGBs, assumed: false };
  }

  assumptions.push(
    `System RAM bandwidth is unknown; assumed ${ASSUMED_RAM_BANDWIDTH_GBS} GB/s${contextLabel}.`,
  );
  return { ramBandwidthGBs: ASSUMED_RAM_BANDWIDTH_GBS, assumed: true };
}

function buildSpeedEstimate(
  lowToks: number,
  highToks: number,
  gbRead: number,
  isRoughEstimate: boolean,
): SpeedEstimate {
  return {
    lowToks,
    highToks,
    formatted: formatSpeedRange(lowToks, highToks, isRoughEstimate),
    gbRead,
    isRoughEstimate,
  };
}

/**
 * Estimates token generation speed (tok/s range) for a model/device fit result.
 * Returns `speed: null` when the model won't run or when GPU/unified bandwidth is unknown.
 */
export function estimateSpeed(
  model: ModelRecord,
  device: DeviceSpec,
  fit: SpeedFitInput,
): SpeedResult {
  if (fit.verdict === "wont_run") {
    return { speed: null, assumptions: [], assumedBandwidth: false };
  }

  const assumptions: string[] = [];
  const { gbRead, isRoughEstimate } = calculateGbRead(model);

  if (device.kind === "discrete_gpu") {
    const { primaryGpu } = selectPrimaryGpu(device.gpus);
    const gpuBandwidthGBs = primaryGpu?.bandwidthGBs ?? null;

    if (
      gpuBandwidthGBs == null ||
      !Number.isFinite(gpuBandwidthGBs) ||
      gpuBandwidthGBs <= 0
    ) {
      assumptions.push(
        "GPU memory bandwidth is unknown; fit is shown without a speed estimate.",
      );
      return { speed: null, assumptions, assumedBandwidth: true };
    }

    if (fit.verdict === "partly_cpu") {
      const rawG =
        fit.memoryNeededGB > 0
          ? (fit.usableVramGB ?? 0) / fit.memoryNeededGB
          : 0;
      const g = Math.max(0, Math.min(1, rawG));

      const { ramBandwidthGBs, assumed } = resolveRamBandwidth(
        device,
        " for CPU-offloaded layers",
        assumptions,
      );

      const timeLow =
        (g * gbRead) / (gpuBandwidthGBs * EFFICIENCY_LOW) +
        ((1 - g) * gbRead) / (ramBandwidthGBs * EFFICIENCY_LOW);
      const timeHigh =
        (g * gbRead) / (gpuBandwidthGBs * EFFICIENCY_HIGH) +
        ((1 - g) * gbRead) / (ramBandwidthGBs * EFFICIENCY_HIGH);

      const lowToks = 1 / timeLow;
      const highToks = 1 / timeHigh;

      return {
        speed: buildSpeedEstimate(lowToks, highToks, gbRead, isRoughEstimate),
        assumptions,
        assumedBandwidth: assumed,
      };
    }

    const lowToks = (gpuBandwidthGBs / gbRead) * EFFICIENCY_LOW;
    const highToks = (gpuBandwidthGBs / gbRead) * EFFICIENCY_HIGH;
    return {
      speed: buildSpeedEstimate(lowToks, highToks, gbRead, isRoughEstimate),
      assumptions,
      assumedBandwidth: false,
    };
  }

  if (device.kind === "apple_silicon") {
    const bw = device.unifiedBandwidthGBs ?? null;
    if (bw == null || !Number.isFinite(bw) || bw <= 0) {
      assumptions.push(
        "Apple Silicon unified memory bandwidth is unknown; fit is shown without a speed estimate.",
      );
      return { speed: null, assumptions, assumedBandwidth: true };
    }

    const lowToks = (bw / gbRead) * EFFICIENCY_LOW;
    const highToks = (bw / gbRead) * EFFICIENCY_HIGH;
    return {
      speed: buildSpeedEstimate(lowToks, highToks, gbRead, isRoughEstimate),
      assumptions,
      assumedBandwidth: false,
    };
  }

  // CPU-only
  const { ramBandwidthGBs, assumed } = resolveRamBandwidth(
    device,
    "",
    assumptions,
  );
  const lowToks = (ramBandwidthGBs / gbRead) * EFFICIENCY_LOW;
  const highToks = (ramBandwidthGBs / gbRead) * EFFICIENCY_HIGH;

  return {
    speed: buildSpeedEstimate(lowToks, highToks, gbRead, isRoughEstimate),
    assumptions,
    assumedBandwidth: assumed,
  };
}
