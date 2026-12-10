"use client";

import { useState } from "react";
import { OS_COMMANDS, type OsKey } from "@/data/site";
import type { ParseHardwareResult } from "@/lib/parse";
import type { ChipRecord, DeviceSpec, GpuRecord } from "@/lib/schema";

export interface PasteBoxProps {
  selectedOs: OsKey;
  onSelectOs: (os: OsKey) => void;
  gpus: GpuRecord[];
  chips: ChipRecord[];
  mobileOpen: boolean;
  onToggleMobile: () => void;
  onApplyDevice: (device: DeviceSpec, summaryNote?: string) => void;
}

export function PasteBox({
  selectedOs,
  onSelectOs,
  gpus,
  chips,
  mobileOpen,
  onToggleMobile,
  onApplyDevice,
}: PasteBoxProps) {
  const [rawText, setRawText] = useState("");
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [parseResult, setParseResult] = useState<ParseHardwareResult | null>(
    null,
  );
  const [manualVramInput, setManualVramInput] = useState("");
  const [manualGpuId, setManualGpuId] = useState("");
  const [vramError, setVramError] = useState<string | null>(null);

  const osSpec =
    OS_COMMANDS.find((spec) => spec.id === selectedOs) ?? OS_COMMANDS[0];

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(osSpec.command);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // Fallback: ignore if clipboard API unavailable
    }
  };

  const runParse = async (input: string) => {
    const { parseHardwareSpec } = await import("@/lib/parse");
    const result = parseHardwareSpec(input, gpus, chips);
    setParseResult(result);
    setVramError(null);

    if (result.ok && result.device && !result.needsVramInput) {
      const label =
        result.device.kind === "apple_silicon"
          ? `${result.device.chipName ?? "Apple Silicon"} (${result.device.unifiedMemoryGB} GB)`
          : result.device.kind === "discrete_gpu" && result.device.gpus?.[0]
            ? `${result.device.gpus[0].name} (${result.device.gpus[0].memoryGB} GB VRAM)`
            : `CPU-only (${result.device.ramGB ?? "?"} GB RAM)`;
      onApplyDevice(result.device, `Loaded from pasted specs: ${label}`);
    } else if (result.ok && result.needsVramInput) {
      const firstAmbiguous = result.gpus.find((g) => g.needsVramInput)
        ?.ambiguousMatches[0];
      if (firstAmbiguous) {
        setManualGpuId(firstAmbiguous.id);
      } else {
        setManualGpuId("");
      }
    }
  };

  const handleParseSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void runParse(rawText);
  };

  const handleCompleteMissingVram = (event: React.FormEvent) => {
    event.preventDefault();
    if (!parseResult || !parseResult.device) {
      return;
    }

    const pickedGpu = manualGpuId
      ? gpus.find((g) => g.id === manualGpuId)
      : undefined;
    const typedVram =
      manualVramInput.trim() !== "" ? Number(manualVramInput.trim()) : null;

    if (!pickedGpu && (typedVram === null || !Number.isFinite(typedVram) || typedVram <= 0)) {
      setVramError("Pick a GPU from the list or type a positive VRAM value in GB.");
      return;
    }

    const firstRaw = parseResult.gpus.find((g) => !g.isIntegrated);
    const updatedDevice: DeviceSpec = {
      ...parseResult.device,
      kind: "discrete_gpu",
      gpus: [
        pickedGpu
          ? {
              id: pickedGpu.id,
              name: pickedGpu.name,
              memoryGB:
                typedVram != null && Number.isFinite(typedVram) && typedVram > 0
                  ? typedVram
                  : pickedGpu.memoryGB,
              bandwidthGBs: pickedGpu.bandwidthGBs,
              backend: pickedGpu.backend,
              vendor: pickedGpu.vendor,
              formFactor: pickedGpu.formFactor,
            }
          : {
              name: firstRaw?.rawName ?? "Discrete GPU",
              memoryGB: typedVram!,
              bandwidthGBs: null,
              backend: "unknown",
              vendor: "unknown",
            },
      ],
      confidence: {
        ...parseResult.device.confidence,
        gpu: "user",
        bandwidth: pickedGpu ? "detected" : "assumed",
      },
    };

    setVramError(null);
    setParseResult({
      ...parseResult,
      needsVramInput: false,
      device: updatedDevice,
    });
    const resolvedGpu = updatedDevice.gpus?.[0];
    onApplyDevice(
      updatedDevice,
      `Loaded GPU specs: ${resolvedGpu?.name ?? "GPU"} (${resolvedGpu?.memoryGB ?? 0} GB VRAM)`,
    );
  };

  const handleClear = () => {
    setRawText("");
    setParseResult(null);
    setManualVramInput("");
    setManualGpuId("");
    setVramError(null);
  };

  return (
    <section
      aria-labelledby="paste-box-heading"
      className="paste-panel p-4 sm:p-5 flex flex-col"
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <h2 id="paste-box-heading" className="t-h3">
              Exact check from your terminal
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Optional. One read-only command confirms your VRAM and RAM.
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleMobile}
            className="btn-secondary paste-toggle shrink-0 text-xs"
            aria-expanded={mobileOpen}
            aria-controls="paste-box-body"
          >
            {mobileOpen ? "Hide" : "Open"}
          </button>
        </div>

        <div
          id="paste-box-body"
          className={`${mobileOpen ? "block" : "hidden lg:block"} space-y-3`}
        >
          <div
            className="seg-group w-full sm:w-auto"
            role="group"
            aria-label="Operating system command"
          >
            {OS_COMMANDS.map((spec) => (
              <button
                key={spec.id}
                type="button"
                onClick={() => onSelectOs(spec.id)}
                className="seg-btn"
                aria-pressed={selectedOs === spec.id}
              >
                {spec.label}
              </button>
            ))}
          </div>

          <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
            {osSpec.instructions}
          </p>

          <div className="bench-recessed p-2.5 flex items-center justify-between gap-2">
            <code className="t-mono text-xs text-[var(--ink)] truncate flex-1">
              {osSpec.command}
            </code>
            <button
              type="button"
              onClick={handleCopyCommand}
              className="btn-secondary shrink-0 text-xs px-3"
              aria-label={
                copiedCmd
                  ? `Copied (${osSpec.label} ${osSpec.shell})`
                  : `Copy command (${osSpec.label} ${osSpec.shell})`
              }
            >
              {copiedCmd ? "Copied" : "Copy"}
            </button>
          </div>

          <form onSubmit={handleParseSubmit} className="space-y-2.5">
            <div>
              <label
                htmlFor="paste-spec-input"
                className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
              >
                Paste terminal output here
              </label>
              <textarea
                id="paste-spec-input"
                rows={3}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={osSpec.sampleOutput}
                className="bench-recessed w-full p-2.5 text-xs t-mono text-[var(--ink)] resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" className="btn-primary text-xs sm:text-sm">
                Parse and apply
              </button>
              {rawText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="btn-secondary text-xs sm:text-sm"
                >
                  Clear
                </button>
              )}
            </div>
          </form>

          {/* Error state with example */}
          {parseResult && !parseResult.ok && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-sm)] border border-[var(--bad-border)] bg-[var(--bad-bg)] text-xs space-y-2"
            >
              <p className="font-semibold text-[var(--bad-text)]">
                {parseResult.error}
              </p>
              {parseResult.example && (
                <div>
                  <p className="text-[var(--bad-text)] mb-1">
                    Example format:
                  </p>
                  <pre className="t-mono text-xs p-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--bad-border)] text-[var(--ink)] overflow-x-auto">
                    {parseResult.example}
                  </pre>
                  <button
                    type="button"
                    onClick={() => {
                      setRawText(osSpec.sampleOutput);
                      void runParse(osSpec.sampleOutput);
                    }}
                    className="btn-secondary mt-2 text-xs"
                  >
                    Try {osSpec.label} sample output
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Missing-VRAM prompt */}
          {parseResult && parseResult.ok && parseResult.needsVramInput && (
            <form
              onSubmit={handleCompleteMissingVram}
              className="p-3 rounded-[var(--radius-sm)] border border-[var(--warn-border)] bg-[var(--warn-bg)] text-xs space-y-2.5"
            >
              <p className="font-semibold text-[var(--warn-text)]">
                VRAM could not be determined from the pasted text. Pick your GPU or type exact VRAM:
              </p>

              <div>
                <label
                  htmlFor="paste-vram-gpu-select"
                  className="block text-[var(--warn-text)] font-medium mb-1"
                >
                  Select matching GPU
                </label>
                <select
                  id="paste-vram-gpu-select"
                  value={manualGpuId}
                  onChange={(e) => setManualGpuId(e.target.value)}
                  className="bench-recessed tap-target w-full px-2.5 py-2 text-xs text-[var(--ink)]"
                >
                  <option value="">Choose GPU or enter VRAM below</option>
                  {gpus.map((gpu) => (
                    <option key={gpu.id} value={gpu.id}>
                      {gpu.name} ({gpu.memoryGB} GB)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="paste-vram-gb-input"
                  className="block text-[var(--warn-text)] font-medium mb-1"
                >
                  Or type VRAM (GB)
                </label>
                <input
                  id="paste-vram-gb-input"
                  type="number"
                  step="0.5"
                  min="1"
                  placeholder="e.g. 8"
                  value={manualVramInput}
                  onChange={(e) => setManualVramInput(e.target.value)}
                  className="bench-recessed tap-target w-full px-2.5 py-2 text-xs t-mono text-[var(--ink)]"
                />
              </div>

              {vramError && (
                <p role="alert" className="text-[var(--bad-text)] font-medium">
                  {vramError}
                </p>
              )}

              <button type="submit" className="btn-primary text-xs">
                Confirm VRAM and apply
              </button>
            </form>
          )}

          {/* Parsed preview + warnings */}
          {parseResult && parseResult.ok && !parseResult.needsVramInput && (
            <div
              role="status"
              className="p-3 rounded-[var(--radius-sm)] border border-[var(--ok-border)] bg-[var(--ok-bg)] text-xs space-y-1.5"
            >
              <p className="font-semibold text-[var(--ok-text)]">
                Applied hardware specs
                {parseResult.ramGB != null ? ` (${parseResult.ramGB} GB RAM)` : ""}
              </p>
              {parseResult.matchedChip && (
                <p className="t-mono text-[var(--ok-text)]">
                  Chip: {parseResult.matchedChip.name}
                </p>
              )}
              {parseResult.gpus.length > 0 && (
                <p className="t-mono text-[var(--ok-text)]">
                  GPUs:{" "}
                  {parseResult.gpus
                    .map(
                      (g) =>
                        `${g.matchedGpu?.name ?? g.rawName}${g.memoryGB != null ? ` (${g.memoryGB} GB)` : ""}`,
                    )
                    .join(", ")}
                </p>
              )}
              {parseResult.warnings.length > 0 && (
                <ul className="list-disc pl-4 text-[var(--warn-text)] space-y-0.5">
                  {parseResult.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
