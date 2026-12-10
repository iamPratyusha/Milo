import {
  evaluateFit,
  resolveDeviceConfidence,
  type FitOptions,
} from "./fit";
import type {
  DeviceSpec,
  FitVerdict,
  ModelEvaluation,
  ModelRecord,
  UseCase,
} from "./schema";
import { estimateSpeed } from "./speed";

export const BEST_BALANCE_MIN_LOW_TOKS = 10;

export type SortBy = "verdict" | "speed" | "params";

const VERDICT_RANK: Record<FitVerdict, number> = {
  runs_well: 3,
  tight: 2,
  partly_cpu: 1,
  wont_run: 0,
};

export interface RankOptions {
  useCase: UseCase;
  contextLength?: number;
  bytesPerValue?: number;
  sortBy?: SortBy;
}

export interface RankedModelsResult {
  useCase: UseCase;
  ranked: ModelEvaluation[];
  droppedCount: number;
  bestQuality: ModelEvaluation | null;
  fastest: ModelEvaluation | null;
  bestBalance: ModelEvaluation | null;
}

/**
 * Evaluates both fit and speed for a single model on a target device.
 */
export function evaluateModel(
  model: ModelRecord,
  device: DeviceSpec,
  options: FitOptions = {},
): ModelEvaluation {
  const fit = evaluateFit(model, device, options);
  const speedResult = estimateSpeed(model, device, {
    verdict: fit.verdict,
    memoryNeededGB: fit.memoryNeededGB,
    usableVramGB: fit.usableVramGB,
  });

  const assumptions = [...fit.assumptions, ...speedResult.assumptions];
  const confidence = resolveDeviceConfidence(
    device,
    fit.hasAssumedValues || speedResult.assumedBandwidth,
  );

  return {
    model: fit.model,
    verdict: fit.verdict,
    contextLength: fit.contextLength,
    kvCacheGB: fit.kvCacheGB,
    overheadGB: fit.overheadGB,
    memoryNeededGB: fit.memoryNeededGB,
    usableMemoryGB: fit.usableMemoryGB,
    usableVramGB: fit.usableVramGB,
    spareRamGB: fit.spareRamGB,
    speed: speedResult.speed,
    assumptions,
    confidence,
  };
}

function getSpeedSortValue(evaluation: ModelEvaluation): number {
  return evaluation.speed ? evaluation.speed.highToks : -1;
}

function compareByVerdict(a: ModelEvaluation, b: ModelEvaluation): number {
  const verdictDiff = VERDICT_RANK[b.verdict] - VERDICT_RANK[a.verdict];
  if (verdictDiff !== 0) {
    return verdictDiff;
  }

  const aTier = a.model.qualityTier;
  const bTier = b.model.qualityTier;

  if (aTier !== null && bTier !== null) {
    const tierDiff = bTier - aTier;
    if (tierDiff !== 0) {
      return tierDiff;
    }
  } else if (aTier !== null || bTier !== null) {
    return aTier !== null ? -1 : 1;
  } else {
    const paramsDiff = b.model.paramsB - a.model.paramsB;
    if (paramsDiff !== 0) {
      return paramsDiff;
    }
  }

  const speedDiff = getSpeedSortValue(b) - getSpeedSortValue(a);
  if (speedDiff !== 0) {
    return speedDiff;
  }

  const paramsTieBreak = b.model.paramsB - a.model.paramsB;
  if (paramsTieBreak !== 0) {
    return paramsTieBreak;
  }

  return a.model.tag.localeCompare(b.model.tag);
}

function compareEvaluations(
  a: ModelEvaluation,
  b: ModelEvaluation,
  sortBy: SortBy = "verdict",
): number {
  if (sortBy === "speed") {
    const aHasSpeed = a.speed !== null;
    const bHasSpeed = b.speed !== null;
    if (aHasSpeed !== bHasSpeed) {
      return bHasSpeed ? 1 : -1;
    }
    const speedDiff = getSpeedSortValue(b) - getSpeedSortValue(a);
    if (speedDiff !== 0) {
      return speedDiff;
    }
    return compareByVerdict(a, b);
  }

  if (sortBy === "params") {
    const paramsDiff = b.model.paramsB - a.model.paramsB;
    if (paramsDiff !== 0) {
      return paramsDiff;
    }
    return compareByVerdict(a, b);
  }

  return compareByVerdict(a, b);
}

function pickBestBy(
  candidates: ModelEvaluation[],
  comparator: (a: ModelEvaluation, b: ModelEvaluation) => number,
): ModelEvaluation | null {
  if (candidates.length === 0) {
    return null;
  }
  return [...candidates].sort(comparator)[0];
}

/**
 * Filters models for the requested useCase, drops `wont_run`, sorts by
 * sortBy (default `verdict` -> qualityTier/paramsB -> speed), and computes
 * bestQuality / fastest / bestBalance labels when quality tiers exist.
 */
export function rankModels(
  models: ModelRecord[],
  device: DeviceSpec,
  options: RankOptions,
): RankedModelsResult {
  const sortBy = options.sortBy ?? "verdict";
  const matchingUseCase = models.filter((model) =>
    model.useCases.includes(options.useCase),
  );

  const evaluations = matchingUseCase.map((model) =>
    evaluateModel(model, device, {
      useCase: options.useCase,
      contextLength: options.contextLength,
      bytesPerValue: options.bytesPerValue,
    }),
  );

  const runnable = evaluations.filter(
    (evaluation) => evaluation.verdict !== "wont_run",
  );
  const droppedCount = evaluations.length - runnable.length;

  const ranked = [...runnable].sort((a, b) => compareEvaluations(a, b, sortBy));

  const hasAnyTiers = ranked.some(
    (evaluation) => evaluation.model.qualityTier !== null,
  );

  if (!hasAnyTiers) {
    return {
      useCase: options.useCase,
      ranked,
      droppedCount,
      bestQuality: null,
      fastest: null,
      bestBalance: null,
    };
  }

  const runsWellOrTight = ranked.filter(
    (evaluation) =>
      evaluation.verdict === "runs_well" || evaluation.verdict === "tight",
  );

  const bestQuality = pickBestBy(
    runsWellOrTight.filter(
      (evaluation) => evaluation.model.qualityTier !== null,
    ),
    (a, b) => {
      const tierDiff =
        (b.model.qualityTier ?? 0) - (a.model.qualityTier ?? 0);
      if (tierDiff !== 0) {
        return tierDiff;
      }
      return compareEvaluations(a, b);
    },
  );

  const fastest = pickBestBy(
    runsWellOrTight.filter((evaluation) => evaluation.speed !== null),
    (a, b) => {
      const speedDiff = getSpeedSortValue(b) - getSpeedSortValue(a);
      if (speedDiff !== 0) {
        return speedDiff;
      }
      return compareEvaluations(a, b);
    },
  );

  const bestBalance = pickBestBy(
    ranked.filter(
      (evaluation) =>
        evaluation.verdict === "runs_well" &&
        evaluation.model.qualityTier !== null &&
        evaluation.speed !== null &&
        evaluation.speed.lowToks >= BEST_BALANCE_MIN_LOW_TOKS,
    ),
    (a, b) => {
      const tierDiff =
        (b.model.qualityTier ?? 0) - (a.model.qualityTier ?? 0);
      if (tierDiff !== 0) {
        return tierDiff;
      }
      const speedDiff = getSpeedSortValue(b) - getSpeedSortValue(a);
      if (speedDiff !== 0) {
        return speedDiff;
      }
      return compareEvaluations(a, b);
    },
  );

  return {
    useCase: options.useCase,
    ranked,
    droppedCount,
    bestQuality,
    fastest,
    bestBalance,
  };
}
