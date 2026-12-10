"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  VERDICT_LABELS,
  buildWrongEstimateUrl,
  modelTagToSlug,
} from "@/data/site";
import type { ModelEvaluation } from "@/lib/schema";
import { CopyCommandButton } from "./CopyCommandButton";
import { MemoryBar } from "./MemoryBar";
import { ChevronDownIcon } from "./icons";

export interface ModelRowProps {
  evaluation: ModelEvaluation;
  isBestQuality?: boolean;
  isFastest?: boolean;
  isBestBalance?: boolean;
  deviceSummary: string;
}

function fmtGB(value: number): string {
  return value >= 10 ? value.toFixed(1) : value.toFixed(2);
}

function fmtContext(tokens: number): string {
  if (tokens >= 1024 && tokens % 1024 === 0) {
    return `${tokens / 1024}K`;
  }
  if (tokens === 64000) {
    return "64K";
  }
  return `${tokens.toLocaleString()}`;
}

export function ModelRow({
  evaluation,
  isBestQuality = false,
  isFastest = false,
  isBestBalance = false,
  deviceSummary,
}: ModelRowProps) {
  const [expanded, setExpanded] = useState(false);
  const drawerId = useId();
  const detailsRef = useRef<HTMLDivElement>(null);

  const { model, verdict } = evaluation;
  const verdictInfo = VERDICT_LABELS[verdict];
  const command = `ollama run ${model.tag}`;
  const modelSlug = modelTagToSlug(model.tag);
  const isMoe = model.activeParamsB < model.paramsB;

  // Never show "best" badges when qualityTier is null
  const showQualityBadges = model.qualityTier !== null;

  useEffect(() => {
    const detailsElement = detailsRef.current;
    if (!expanded || !detailsElement) {
      return;
    }

    let active = true;
    let revertMotion: (() => void) | undefined;

    void import("gsap")
      .then(({ gsap }) => {
        if (!active) {
          return;
        }

        const motion = gsap.matchMedia();
        motion.add("(prefers-reduced-motion: no-preference)", () => {
          gsap.fromTo(
            detailsElement,
            { y: 6, autoAlpha: 0.65 },
            {
              y: 0,
              autoAlpha: 1,
              duration: 0.2,
              ease: "power2.out",
              clearProps: "transform,opacity,visibility",
            },
          );
        });
        revertMotion = () => motion.revert();
      })
      .catch((error: unknown) => {
        console.error("Could not load the model details animation.", error);
      });

    return () => {
      active = false;
      revertMotion?.();
    };
  }, [expanded]);

  return (
    <article
      className="row-surface px-4 py-4 sm:px-5"
      data-expanded={expanded ? "true" : "false"}
      data-verdict={verdict}
    >
      {/* Desktop & Mobile unified responsive layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {/* Col 1: Model identity + verdict + metadata */}
        <div className="lg:col-span-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <a
              href={`/model/${modelSlug}`}
              className="t-mono font-semibold text-base text-[var(--ink)] inline-link break-words"
            >
              {model.tag}
            </a>

            <span className={`verdict-badge verdict-badge--${verdict}`}>
              {verdictInfo.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--ink-muted)]">
            <span className="t-mono">
              {isMoe
                ? `${model.paramsB}B (${model.activeParamsB}B active)`
                : `${model.paramsB}B`}
            </span>
            <span aria-hidden="true">/</span>
            <span className="t-mono">{model.quant}</span>
            <span aria-hidden="true">/</span>
            <span className="t-mono">
              {fmtContext(evaluation.contextLength)} ctx
            </span>
            <span aria-hidden="true">/</span>
            <span>{model.license}</span>
          </div>

          {showQualityBadges && (isBestQuality || isBestBalance || isFastest) && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {isBestQuality && (
                <span className="conf-badge conf-badge--detected">
                  Best quality
                </span>
              )}
              {isBestBalance && (
                <span className="conf-badge conf-badge--detected">
                  Best balance
                </span>
              )}
              {isFastest && (
                <span className="conf-badge conf-badge--user">
                  Fastest
                </span>
              )}
            </div>
          )}
        </div>

        {/* Col 2: Signature Calibrated Memory Bar */}
        <div className="lg:col-span-5 min-w-0">
          <MemoryBar
            weightsGB={model.fileGB}
            kvCacheGB={evaluation.kvCacheGB}
            overheadGB={evaluation.overheadGB}
            usableMemoryGB={evaluation.usableMemoryGB}
            spareRamGB={evaluation.spareRamGB}
            verdict={verdict}
            compact
          />
        </div>

        {/* Col 3: Speed readout + Copy & Details actions */}
        <div className="lg:col-span-3 flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-2.5">
          <div className="flex items-baseline justify-between sm:justify-start lg:justify-end gap-2">
            <span className="text-xs text-[var(--ink-subtle)] lg:hidden">
              Speed:
            </span>
            {evaluation.speed ? (
              <span className="t-mono text-sm font-semibold text-[var(--ink)]">
                {evaluation.speed.formatted}
              </span>
            ) : (
              <span className="t-mono text-xs text-[var(--ink-subtle)]">
                {verdict === "wont_run" ? "Won't run" : "Speed unknown"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <CopyCommandButton
              command={command}
              className="flex-1 sm:flex-initial text-xs"
            />

            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="btn-ghost shrink-0"
              aria-expanded={expanded}
              aria-controls={drawerId}
            >
              <span>{expanded ? "Hide math" : "Details"}</span>
              <ChevronDownIcon
                size={14}
                style={{
                  transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
                  transition: "transform var(--dur-fast) var(--ease-calibrate)",
                }}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Detail Drawer */}
      {expanded && (
        <div
          ref={detailsRef}
          id={drawerId}
          className="mt-4 pt-4 border-t border-[var(--line)] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs"
        >
          <div className="space-y-2">
            <h3 className="font-semibold text-[var(--ink)] text-xs uppercase tracking-wider">
              Memory & speed breakdown
            </h3>
            <dl className="bench-recessed p-3 space-y-1.5 t-mono">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Model weights ({model.quant})</dt>
                <dd className="text-[var(--ink)]">{fmtGB(model.fileGB)} GB</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">
                  KV cache ({evaluation.contextLength.toLocaleString()} ctx, FP16)
                </dt>
                <dd className="text-[var(--ink)]">{fmtGB(evaluation.kvCacheGB)} GB</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Runtime overhead</dt>
                <dd className="text-[var(--ink)]">{fmtGB(evaluation.overheadGB)} GB</dd>
              </div>
              <div className="flex justify-between gap-2 pt-1.5 border-t border-[var(--line)] font-semibold">
                <dt className="text-[var(--ink)]">Total needed</dt>
                <dd className="text-[var(--ink)]">{fmtGB(evaluation.memoryNeededGB)} GB</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Usable device memory</dt>
                <dd className="text-[var(--ink)]">{fmtGB(evaluation.usableMemoryGB)} GB</dd>
              </div>
              {evaluation.spareRamGB != null && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-muted)]">Spare system RAM</dt>
                  <dd className="text-[var(--ink)]">{fmtGB(evaluation.spareRamGB)} GB</dd>
                </div>
              )}
              {evaluation.speed && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--ink-muted)]">Weights read per token</dt>
                  <dd className="text-[var(--ink)]">
                    {fmtGB(evaluation.speed.gbRead)} GB/tok
                    {evaluation.speed.isRoughEstimate ? " (MoE rough)" : ""}
                  </dd>
                </div>
              )}
            </dl>

            <div className="bench-recessed p-2.5 flex items-center justify-between gap-2">
              <code className="t-mono text-xs text-[var(--ink)] truncate">
                {command}
              </code>
              <span className="text-[var(--ink-subtle)] shrink-0">
                Max ctx: {fmtContext(model.maxContext)}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="font-semibold text-[var(--ink)] text-xs uppercase tracking-wider">
              Notes & verified source
            </h3>

            <p className="text-[var(--ink-muted)]">{verdictInfo.description}</p>

            {model.architectureNote && (
              <p className="text-[var(--ink-muted)]">
                Architecture: {model.architectureNote}
              </p>
            )}

            {evaluation.assumptions.length > 0 && (
              <ul className="list-disc pl-4 text-[var(--ink-muted)] space-y-1">
                {evaluation.assumptions.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}

            <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
              <a href={`/model/${modelSlug}`} className="inline-link font-medium">
                Model page
              </a>
              <a
                href={model.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-link"
              >
                Ollama source
              </a>
              <a
                href={buildWrongEstimateUrl({
                  modelTag: model.tag,
                  deviceSummary,
                  contextLength: evaluation.contextLength,
                  verdict: verdictInfo.label,
                  speed: evaluation.speed?.formatted ?? null,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-link text-xs"
              >
                Wrong estimate?
              </a>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
