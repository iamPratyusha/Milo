"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  USE_CASE_OPTIONS,
  buildWrongEstimateUrl,
  site,
  type OsKey,
  type SortOption,
} from "@/data/site";
import { detectDevice, type DetectionResult } from "@/lib/detect";
import { DEFAULT_CONTEXT_BY_USE_CASE } from "@/lib/fit";
import { evaluateModel, rankModels } from "@/lib/rank";
import type {
  ChipRecord,
  DeviceSpec,
  GpuRecord,
  ModelRecord,
  UseCase,
} from "@/lib/schema";
import { decodeShareHash, encodeShareHash } from "@/lib/share";
import { BestPicks } from "./BestPicks";
import { Filters } from "./Filters";
import { MemoryLegend } from "./MemoryLegend";
import { ModelRow } from "./ModelRow";
import { PasteBox } from "./PasteBox";
import { SpecPanel } from "./SpecPanel";
import { RefreshIcon, ShareIcon, ShieldCheckIcon } from "./icons";

export interface CheckerAppProps {
  models: ModelRecord[];
  gpus: GpuRecord[];
  chips: ChipRecord[];
}

const DEFAULT_DEVICE: DeviceSpec = {
  kind: "cpu_only",
  ramGB: 16,
  ramBandwidthGBs: null,
  confidence: {
    gpu: "assumed",
    ram: "assumed",
    bandwidth: "assumed",
  },
};

function summarizeDevice(device: DeviceSpec): string {
  if (device.kind === "discrete_gpu" && device.gpus?.[0]) {
    const primary = device.gpus[0];
    return `${primary.name} (${primary.memoryGB} GB VRAM), ${device.ramGB ?? "unknown"} GB RAM`;
  }
  if (device.kind === "apple_silicon") {
    return `${device.chipName ?? "Apple Silicon"} (${device.unifiedMemoryGB ?? "unknown"} GB unified)`;
  }
  return `CPU only (${device.ramGB ?? "unknown"} GB RAM)`;
}

function osToCommandKey(os: DetectionResult["os"]): OsKey {
  if (os === "macos") return "macos";
  if (os === "linux") return "linux";
  return "windows";
}

export function CheckerApp({ models, gpus, chips }: CheckerAppProps) {
  const [device, setDevice] = useState<DeviceSpec>(DEFAULT_DEVICE);
  const [detection, setDetection] = useState<DetectionResult | null>(null);
  const [isDetecting, setIsDetecting] = useState<boolean>(true);
  const [selectedOs, setSelectedOs] = useState<OsKey>("windows");
  const [pasteMobileOpen, setPasteMobileOpen] = useState<boolean>(false);

  const [useCase, setUseCase] = useState<UseCase>("chat");
  const [contextLength, setContextLength] = useState<number>(4096);
  const [sortBy, setSortBy] = useState<SortOption>("verdict");

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState<boolean>(false);

  const runBrowserDetection = useCallback(() => {
    setIsDetecting(true);
    const detected = detectDevice(gpus, chips);
    setDetection(detected);
    setDevice(detected.device);
    setSelectedOs(osToCommandKey(detected.os));
    setStatusMessage(null);
    setIsDetecting(false);
  }, [gpus, chips]);

  useEffect(() => {
    const applyFromHashOrDetect = () => {
      const hash = window.location.hash;
      const shared = hash ? decodeShareHash(hash) : null;
      if (shared) {
        setDevice(shared.device);
        setUseCase(shared.useCase);
        setContextLength(
          shared.contextLength ?? DEFAULT_CONTEXT_BY_USE_CASE[shared.useCase],
        );
        setSortBy(shared.sortBy ?? "verdict");
        setDetection(null);
        setStatusMessage("Loaded hardware profile and filters from share link.");
        setIsDetecting(false);
        return;
      }
      runBrowserDetection();
    };

    applyFromHashOrDetect();
    window.addEventListener("hashchange", applyFromHashOrDetect);
    return () => window.removeEventListener("hashchange", applyFromHashOrDetect);
  }, [runBrowserDetection]);

  const handleUseCaseChange = (nextUseCase: UseCase) => {
    setUseCase(nextUseCase);
    setContextLength(DEFAULT_CONTEXT_BY_USE_CASE[nextUseCase]);
  };

  const handleDeviceChange = (nextDevice: DeviceSpec, note?: string) => {
    setDevice(nextDevice);
    setStatusMessage(note ?? "Updated hardware profile.");
  };

  const handleShare = async () => {
    const hash = encodeShareHash({
      device,
      useCase,
      contextLength,
      sortBy,
    });
    const fullUrl = `${window.location.origin}${window.location.pathname}${hash}`;
    window.history.replaceState(null, "", hash);
    try {
      await navigator.clipboard.writeText(fullUrl);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2500);
    } catch {
      setStatusMessage("Share link updated in the browser address bar.");
    }
  };

  const rankedResult = useMemo(
    () =>
      rankModels(models, device, {
        useCase,
        contextLength,
        sortBy,
      }),
    [models, device, useCase, contextLength, sortBy],
  );

  // Smallest option fallback when nothing fits
  const smallestOption = useMemo(() => {
    if (rankedResult.ranked.length > 0) {
      return null;
    }
    const matching = models.filter((m) => m.useCases.includes(useCase));
    const evaluated = matching.map((m) =>
      evaluateModel(m, device, { useCase, contextLength }),
    );
    evaluated.sort((a, b) => a.memoryNeededGB - b.memoryNeededGB);
    return evaluated[0] ?? null;
  }, [rankedResult.ranked.length, models, device, useCase, contextLength]);

  const deviceSummary = useMemo(() => summarizeDevice(device), [device]);

  const activeUseCaseLabel =
    USE_CASE_OPTIONS.find((opt) => opt.id === useCase)?.label ?? "Chat";

  const liveAnnouncement = isDetecting
    ? "Checking your hardware locally."
    : rankedResult.ranked.length > 0
      ? `Showing ${rankedResult.ranked.length} runnable models for ${activeUseCaseLabel} at ${Math.round(contextLength / 1024)}K context on ${deviceSummary}.`
      : `0 models fit for ${activeUseCaseLabel} at ${Math.round(contextLength / 1024)}K context on ${deviceSummary}.`;

  return (
    <div className="checker-app space-y-6">
      <div className="space-y-5">
        <header className="checker-intro">
          <div className="checker-intro__copy">
            <h1 className="t-h1 text-[var(--ink)]">{site.hero.title}</h1>
            <p className="checker-intro__lead">{site.hero.subtitle}</p>
          </div>

          <button
            type="button"
            onClick={handleShare}
            className="btn-secondary checker-share"
          >
            <ShareIcon size={16} />
            <span>{shareCopied ? "Share link copied" : "Share results"}</span>
          </button>
        </header>

        <div className="checker-calibration grid grid-cols-1 lg:grid-cols-12">
          <div className="checker-calibration__zone lg:col-span-7">
            <SpecPanel
              device={device}
              detection={detection}
              isDetecting={isDetecting}
              gpus={gpus}
              chips={chips}
              statusMessage={statusMessage}
              onDeviceChange={(next) => handleDeviceChange(next)}
              onRedetect={runBrowserDetection}
            />
          </div>
          <div className="checker-calibration__zone lg:col-span-5">
            <PasteBox
              selectedOs={selectedOs}
              onSelectOs={setSelectedOs}
              gpus={gpus}
              chips={chips}
              mobileOpen={pasteMobileOpen}
              onToggleMobile={() => setPasteMobileOpen((prev) => !prev)}
              onApplyDevice={handleDeviceChange}
            />
          </div>
        </div>
      </div>

      {/* Filters & Sort */}
      <Filters
        useCase={useCase}
        contextLength={contextLength}
        sortBy={sortBy}
        resultCount={rankedResult.ranked.length}
        droppedCount={rankedResult.droppedCount}
        onUseCaseChange={handleUseCaseChange}
        onContextChange={setContextLength}
        onSortChange={setSortBy}
      />

      {rankedResult.ranked.length > 0 && (
        <BestPicks
          result={rankedResult}
          deviceSummary={deviceSummary}
          useCaseLabel={activeUseCaseLabel}
          contextLength={contextLength}
        />
      )}

      {/* ARIA Live Region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Model Ledger */}
      <section
        className="checker-results"
        aria-labelledby="model-ledger-heading"
        aria-busy={isDetecting}
      >
        <div className="ledger-head">
          <h2
            id="model-ledger-heading"
            className="ledger-head__title t-h2 text-[var(--ink)]"
          >
            Compatible models
            <span className="ledger-head__count">
              {rankedResult.ranked.length} fit
            </span>
          </h2>
          <MemoryLegend />
        </div>

        {rankedResult.ranked.length > 0 ? (
          <div className="bench-panel overflow-hidden">
            {/* Desktop Column Header */}
            <div className="ledger-columns">
              <div className="lg:col-span-4">Model</div>
              <div className="lg:col-span-5">Memory envelope</div>
              <div className="lg:col-span-3 text-right">Speed &amp; actions</div>
            </div>

            <div>
              {rankedResult.ranked.map((evaluation) => {
                const tag = evaluation.model.tag;
                const isBestQuality =
                  evaluation.model.qualityTier !== null &&
                  rankedResult.bestQuality?.model.tag === tag;
                const isFastest =
                  evaluation.model.qualityTier !== null &&
                  rankedResult.fastest?.model.tag === tag;
                const isBestBalance =
                  evaluation.model.qualityTier !== null &&
                  rankedResult.bestBalance?.model.tag === tag;

                return (
                  <ModelRow
                    key={tag}
                    evaluation={evaluation}
                    isBestQuality={isBestQuality}
                    isFastest={isFastest}
                    isBestBalance={isBestBalance}
                    deviceSummary={deviceSummary}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <div className="bench-panel p-5 sm:p-6 space-y-4">
            <div>
              <p className="text-xs font-semibold text-[var(--bad-text)] mb-1">
                No runnable models at current settings
              </p>
              <h3 className="t-h3">
                Every {activeUseCaseLabel.toLowerCase()} model exceeds your usable memory at{" "}
                {Math.round(contextLength / 1024)}K context.
              </h3>
              <p className="text-sm text-[var(--ink-muted)] mt-1">
                Try lowering context length to 4K, switching to Chat, or confirming your GPU VRAM and system RAM above.
              </p>
            </div>

            {smallestOption && (
              <div className="bench-recessed p-4 space-y-3">
                <p className="text-xs font-semibold text-[var(--ink)] uppercase tracking-wider">
                  Smallest model for {activeUseCaseLabel}
                </p>
                <ModelRow
                  evaluation={smallestOption}
                  deviceSummary={deviceSummary}
                />
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {contextLength > 4096 && (
                <button
                  type="button"
                  onClick={() => setContextLength(4096)}
                  className="btn-primary text-xs sm:text-sm"
                >
                  Drop context to 4K
                </button>
              )}
              {useCase !== "chat" && (
                <button
                  type="button"
                  onClick={() => handleUseCaseChange("chat")}
                  className="btn-secondary text-xs sm:text-sm"
                >
                  Switch to Chat (4K)
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Dynamic Feedback & Privacy Strip */}
      <div className="bench-panel px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
        <span className="flex items-start gap-2 text-[var(--ink-muted)]">
          <ShieldCheckIcon
            size={15}
            className="mt-0.5 shrink-0 text-[var(--ink-subtle)]"
          />
          <span>{site.privacyStatement}</span>
        </span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-center gap-1.5 text-[var(--ink-subtle)]">
            <RefreshIcon size={14} className="shrink-0" />
            <span>{site.refreshCadence}</span>
          </span>
          <span className="t-mono text-[var(--ink-subtle)]">
            Checked {site.dataCheckedDate}
          </span>
          <a
            href={buildWrongEstimateUrl({
              deviceSummary,
              contextLength,
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-link text-xs"
          >
            Wrong estimate? Report an issue
          </a>
        </div>
      </div>
    </div>
  );
}
