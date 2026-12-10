import type { FitVerdict } from "@/lib/schema";

export interface MemoryBarProps {
  weightsGB: number;
  kvCacheGB: number;
  overheadGB: number;
  usableMemoryGB: number;
  verdict: FitVerdict;
  spareRamGB?: number | null;
  compact?: boolean;
}

function fmtGB(value: number): string {
  if (value >= 10) {
    return value.toFixed(1);
  }
  return value.toFixed(2);
}

export function MemoryBar({
  weightsGB,
  kvCacheGB,
  overheadGB,
  usableMemoryGB,
  verdict,
  spareRamGB,
  compact = false,
}: MemoryBarProps) {
  const safeWeights = Math.max(0, weightsGB);
  const safeKv = Math.max(0, kvCacheGB);
  const safeOverhead = Math.max(0, overheadGB);
  const memoryNeededGB = safeWeights + safeKv + safeOverhead;
  const safeUsable = Math.max(0, usableMemoryGB);

  const scale = Math.max(safeUsable, memoryNeededGB, 0.1);
  const ceilingPct = Math.min(100, Math.max(0, (safeUsable / scale) * 100));

  const weightsInCeiling = Math.min(safeWeights, safeUsable);
  const remAfterWeights = Math.max(0, safeUsable - weightsInCeiling);
  const kvInCeiling = Math.min(safeKv, remAfterWeights);
  const remAfterKv = Math.max(0, remAfterWeights - kvInCeiling);
  const overheadInCeiling = Math.min(safeOverhead, remAfterKv);
  const overflowGB = Math.max(0, memoryNeededGB - safeUsable);
  const freeGB = Math.max(0, safeUsable - memoryNeededGB);

  const weightsPct = (weightsInCeiling / scale) * 100;
  const kvPct = (kvInCeiling / scale) * 100;
  const overheadPct = (overheadInCeiling / scale) * 100;
  const overflowPct = (overflowGB / scale) * 100;

  const isOverflow = overflowGB > 0.005;

  const ariaLabel = isOverflow
    ? `Memory bar: weights ${fmtGB(safeWeights)} GB, KV cache ${fmtGB(safeKv)} GB, overhead ${fmtGB(safeOverhead)} GB, total ${fmtGB(memoryNeededGB)} GB exceeds ${fmtGB(safeUsable)} GB usable memory by ${fmtGB(overflowGB)} GB.`
    : `Memory bar: weights ${fmtGB(safeWeights)} GB, KV cache ${fmtGB(safeKv)} GB, overhead ${fmtGB(safeOverhead)} GB, total ${fmtGB(memoryNeededGB)} GB of ${fmtGB(safeUsable)} GB usable memory, ${fmtGB(freeGB)} GB free.`;

  const ceilingColor =
    verdict === "tight"
      ? "var(--warn-text)"
      : verdict === "partly_cpu"
        ? "var(--split-text)"
        : verdict === "wont_run"
          ? "var(--bad-text)"
          : "var(--bar-ceiling)";

  return (
    <div className="mem-bar">
      <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
        <span className="t-mono text-[var(--ink)] font-medium">
          {fmtGB(memoryNeededGB)} GB needed
        </span>
        <span className="t-mono text-[var(--ink-subtle)]">
          {safeUsable > 0 ? `${fmtGB(safeUsable)} GB usable` : "0.00 GB usable"}
        </span>
      </div>

      <div
        className="mem-bar__track"
        role="img"
        aria-label={ariaLabel}
      >
        {weightsPct > 0 && (
          <div
            className="mem-bar__seg mem-bar__seg--weights"
            style={{ width: `${weightsPct.toFixed(2)}%` }}
          />
        )}
        {kvPct > 0 && (
          <div
            className="mem-bar__seg mem-bar__seg--kv"
            style={{ width: `${kvPct.toFixed(2)}%` }}
          />
        )}
        {overheadPct > 0 && (
          <div
            className="mem-bar__seg mem-bar__seg--overhead"
            style={{ width: `${overheadPct.toFixed(2)}%` }}
          />
        )}
        {overflowPct > 0 && (
          <div
            className="mem-bar__seg mem-bar__seg--overflow"
            style={{ width: `${overflowPct.toFixed(2)}%` }}
          />
        )}
        {safeUsable > 0 && (
          <div
            className="mem-bar__ceiling"
            style={{
              left: `calc(${ceilingPct.toFixed(2)}% - 1px)`,
              backgroundColor: ceilingColor,
            }}
            aria-hidden="true"
          />
        )}
      </div>

      {compact ? (
        <p
          className={`mem-bar__note${isOverflow ? " mem-bar__note--over" : ""}`}
        >
          {isOverflow
            ? verdict === "partly_cpu" && spareRamGB != null
              ? `Spills ${fmtGB(overflowGB)} GB to RAM`
              : `Over by ${fmtGB(overflowGB)} GB`
            : `${fmtGB(freeGB)} GB free`}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-subtle)] mt-1.5 t-mono">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-2 h-2 rounded-[2px]"
              style={{ backgroundColor: "var(--bar-weights)" }}
              aria-hidden="true"
            />
            Weights {fmtGB(safeWeights)} GB
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-2 h-2 rounded-[2px]"
              style={{ backgroundColor: "var(--bar-kv)" }}
              aria-hidden="true"
            />
            KV {fmtGB(safeKv)} GB
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-2 h-2 rounded-[2px]"
              style={{ backgroundColor: "var(--bar-overhead)" }}
              aria-hidden="true"
            />
            Overhead {fmtGB(safeOverhead)} GB
          </span>
          {isOverflow ? (
            <span className="inline-flex items-center gap-1.5 text-[var(--bad-text)] font-medium">
              <span
                className="inline-block w-2 h-2 rounded-[2px]"
                style={{ backgroundColor: "var(--bar-overflow)" }}
                aria-hidden="true"
              />
              {verdict === "partly_cpu" && spareRamGB != null
                ? `Spills ${fmtGB(overflowGB)} GB to RAM`
                : `Over by ${fmtGB(overflowGB)} GB`}
            </span>
          ) : (
            <span>Free {fmtGB(freeGB)} GB</span>
          )}
        </div>
      )}
    </div>
  );
}
