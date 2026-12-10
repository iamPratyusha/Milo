"use client";

import { modelTagToSlug } from "@/data/site";
import { BEST_BALANCE_MIN_LOW_TOKS, type RankedModelsResult } from "@/lib/rank";
import type { ModelEvaluation } from "@/lib/schema";
import { CopyCommandButton } from "./CopyCommandButton";
import { ScaleIcon, TrophyIcon, ZapIcon } from "./icons";

export interface BestPicksProps {
  result: RankedModelsResult;
  deviceSummary: string;
  useCaseLabel: string;
  contextLength: number;
}

type PickRole = "quality" | "balance" | "fastest";

const ROLE_META: Record<
  PickRole,
  { label: string; Icon: typeof TrophyIcon }
> = {
  quality: { label: "Most capable", Icon: TrophyIcon },
  balance: { label: "Best balance", Icon: ScaleIcon },
  fastest: { label: "Fastest", Icon: ZapIcon },
};

function fmtContext(tokens: number): string {
  return tokens % 1024 === 0
    ? `${tokens / 1024}K`
    : `${tokens.toLocaleString()}`;
}

function fmtGB(value: number): string {
  return value >= 10 ? value.toFixed(1) : value.toFixed(2);
}

/** Highest-scoring item, or null when `items` is empty. */
function bestBy<T>(items: T[], score: (item: T) => number): T | null {
  let winner: T | null = null;
  let bestScore = -Infinity;
  for (const item of items) {
    const value = score(item);
    if (value > bestScore) {
      bestScore = value;
      winner = item;
    }
  }
  return winner;
}

/**
 * Resolves the three headline picks for the current device. Prefers the
 * catalog's quality tiers when present, and otherwise falls back to signals
 * that always exist: model size for capability, and estimated tokens/sec for
 * speed. Balance is the largest model that fits with comfortable speed.
 */
function resolvePicks(result: RankedModelsResult): {
  quality: ModelEvaluation | null;
  balance: ModelEvaluation | null;
  fastest: ModelEvaluation | null;
} {
  const runsWell = result.ranked.filter((e) => e.verdict === "runs_well");
  const tight = result.ranked.filter((e) => e.verdict === "tight");
  const stronglyRunnable = runsWell.length
    ? runsWell
    : tight.length
      ? tight
      : result.ranked;

  const bySize = (a: ModelEvaluation, b: ModelEvaluation) =>
    b.model.paramsB - a.model.paramsB;
  const withSpeed = stronglyRunnable.filter((e) => e.speed !== null);

  const balancedPool = withSpeed.filter(
    (e) => (e.speed?.lowToks ?? 0) >= BEST_BALANCE_MIN_LOW_TOKS,
  );

  return {
    quality:
      result.bestQuality ?? [...stronglyRunnable].sort(bySize)[0] ?? null,
    balance:
      result.bestBalance ??
      [...(balancedPool.length ? balancedPool : stronglyRunnable)].sort(bySize)[0] ??
      null,
    fastest:
      result.fastest ??
      bestBy(withSpeed, (e) => e.speed?.highToks ?? -1),
  };
}

/**
 * Device-specific answer: the three headline picks for the current hardware,
 * use case, and context length. A model can win more than one role, so picks
 * are de-duplicated by tag and their roles stacked.
 */
export function BestPicks({
  result,
  deviceSummary,
  useCaseLabel,
  contextLength,
}: BestPicksProps) {
  const resolved = resolvePicks(result);
  const ordered: { role: PickRole; evaluation: ModelEvaluation | null }[] = [
    { role: "quality", evaluation: resolved.quality },
    { role: "balance", evaluation: resolved.balance },
    { role: "fastest", evaluation: resolved.fastest },
  ];

  const byTag = new Map<
    string,
    { evaluation: ModelEvaluation; roles: PickRole[] }
  >();

  for (const { role, evaluation } of ordered) {
    if (!evaluation) {
      continue;
    }
    const tag = evaluation.model.tag;
    const existing = byTag.get(tag);
    if (existing) {
      existing.roles.push(role);
    } else {
      byTag.set(tag, { evaluation, roles: [role] });
    }
  }

  const picks = [...byTag.values()];
  if (picks.length === 0) {
    return null;
  }

  return (
    <section className="best-picks" aria-labelledby="best-picks-heading">
      <div className="best-picks__head">
        <h2 id="best-picks-heading" className="t-h3 text-[var(--ink)]">
          Best for your device
        </h2>
        <p className="best-picks__context">
          {useCaseLabel} at {fmtContext(contextLength)} context — {deviceSummary}
        </p>
      </div>

      <ul className="best-picks__grid">
        {picks.map(({ evaluation, roles }) => {
          const primary = ROLE_META[roles[0]];
          const extras = roles.slice(1).map((role) => ROLE_META[role].label);

          return (
            <li key={evaluation.model.tag} className="best-pick">
              <div className="best-pick__role">
                <primary.Icon size={15} className="best-pick__icon" />
                <span>{primary.label}</span>
                {extras.length > 0 && (
                  <span className="best-pick__extra">
                    + {extras.join(" · ")}
                  </span>
                )}
              </div>

              <a
                href={`/model/${modelTagToSlug(evaluation.model.tag)}`}
                className="best-pick__model t-mono"
              >
                {evaluation.model.tag}
              </a>

              <div className="best-pick__meta">
                <span
                  className={`verdict-badge verdict-badge--${evaluation.verdict}`}
                >
                  {fmtGB(evaluation.memoryNeededGB)} GB needed
                </span>
                <span className="t-mono">
                  {evaluation.speed
                    ? evaluation.speed.formatted
                    : "Speed unknown"}
                </span>
              </div>

              <CopyCommandButton
                command={`ollama run ${evaluation.model.tag}`}
                className="best-pick__copy text-xs"
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
