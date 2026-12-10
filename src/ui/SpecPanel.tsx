"use client";

import { useMemo, useRef, useState } from "react";
import { CONFIDENCE_LABELS } from "@/data/site";
import type { DetectionResult } from "@/lib/detect";
import { calculateUsableMemory } from "@/lib/fit";
import type {
  ChipRecord,
  ConfidenceLevel,
  DeviceKind,
  DeviceSpec,
  GpuRecord,
} from "@/lib/schema";
import { useDialogFocus } from "./useDialogFocus";

export interface SpecPanelProps {
  device: DeviceSpec;
  detection: DetectionResult | null;
  isDetecting: boolean;
  gpus: GpuRecord[];
  chips: ChipRecord[];
  statusMessage?: string | null;
  onDeviceChange: (device: DeviceSpec) => void;
  onRedetect: () => void;
}

function fmtGB(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) {
    return "Unknown";
  }
  return value >= 10 ? `${value.toFixed(1)} GB` : `${value.toFixed(2)} GB`;
}

function ConfidenceBadge({
  label,
  level,
}: {
  label: string;
  level: ConfidenceLevel;
}) {
  const info = CONFIDENCE_LABELS[level];
  return (
    <span
      className={`conf-badge conf-badge--${level}`}
      title={info.help}
    >
      {label}: {info.label}
    </span>
  );
}

export function SpecPanel({
  device,
  detection,
  isDetecting,
  gpus,
  chips,
  statusMessage,
  onDeviceChange,
  onRedetect,
}: SpecPanelProps) {
  const [editOpen, setEditOpen] = useState(false);

  // Local draft state for the edit modal/drawer
  const [draftKind, setDraftKind] = useState<DeviceKind>(device.kind);
  const [draftGpuId, setDraftGpuId] = useState<string>(
    device.gpus?.[0]?.id ?? "custom",
  );
  const [draftGpuName, setDraftGpuName] = useState<string>(
    device.gpus?.[0]?.name ?? "Custom GPU",
  );
  const [draftVram, setDraftVram] = useState<string>(
    device.gpus?.[0]?.memoryGB != null ? String(device.gpus[0].memoryGB) : "8",
  );
  const [draftGpuBw, setDraftGpuBw] = useState<string>(
    device.gpus?.[0]?.bandwidthGBs != null
      ? String(device.gpus[0].bandwidthGBs)
      : "",
  );
  const [draftChipId, setDraftChipId] = useState<string>(
    device.chipId ?? chips[0]?.id ?? "apple-m3-pro",
  );
  const [draftUnifiedMem, setDraftUnifiedMem] = useState<string>(
    device.unifiedMemoryGB != null ? String(device.unifiedMemoryGB) : "16",
  );
  const [draftRam, setDraftRam] = useState<string>(
    device.ramGB != null ? String(device.ramGB) : "",
  );
  const [draftRamBw, setDraftRamBw] = useState<string>(
    device.ramBandwidthGBs != null ? String(device.ramBandwidthGBs) : "",
  );
  const [draftError, setDraftError] = useState<string | null>(null);

  const openEditModal = () => {
    setDraftKind(device.kind);
    setDraftGpuId(device.gpus?.[0]?.id ?? "custom");
    setDraftGpuName(device.gpus?.[0]?.name ?? gpus[0]?.name ?? "Custom GPU");
    setDraftVram(
      device.gpus?.[0]?.memoryGB != null
        ? String(device.gpus[0].memoryGB)
        : String(gpus[0]?.memoryGB ?? 8),
    );
    setDraftGpuBw(
      device.gpus?.[0]?.bandwidthGBs != null
        ? String(device.gpus[0].bandwidthGBs)
        : "",
    );
    const initialChipId = device.chipId ?? chips[0]?.id ?? "";
    setDraftChipId(initialChipId);
    setDraftUnifiedMem(
      device.unifiedMemoryGB != null
        ? String(device.unifiedMemoryGB)
        : String(
            chips.find((c) => c.id === initialChipId)?.defaultMemoryGB ?? 16,
          ),
    );
    setDraftRam(device.ramGB != null ? String(device.ramGB) : "");
    setDraftRamBw(
      device.ramBandwidthGBs != null ? String(device.ramBandwidthGBs) : "",
    );
    setDraftError(null);
    setEditOpen(true);
  };

  const editPanelRef = useRef<HTMLDivElement>(null);
  const editTriggerRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(editOpen, editPanelRef, editTriggerRef, () =>
    setEditOpen(false),
  );

  const usable = useMemo(() => calculateUsableMemory(device), [device]);

  const selectedChipRecord = useMemo(
    () => chips.find((chip) => chip.id === draftChipId) ?? chips[0],
    [chips, draftChipId],
  );

  const handleSelectGpuPreset = (id: string) => {
    setDraftGpuId(id);
    setDraftError(null);
    if (id === "custom") {
      return;
    }
    const found = gpus.find((g) => g.id === id);
    if (found) {
      setDraftGpuName(found.name);
      setDraftVram(String(found.memoryGB));
      setDraftGpuBw(String(found.bandwidthGBs));
    }
  };

  const handleSelectChipPreset = (id: string) => {
    setDraftChipId(id);
    setDraftError(null);
    const found = chips.find((c) => c.id === id);
    if (found) {
      const currentMem = Number(draftUnifiedMem);
      if (!found.memoryOptionsGB.includes(currentMem)) {
        setDraftUnifiedMem(String(found.defaultMemoryGB));
      }
    }
  };

  const handleSaveEdit = (event: React.FormEvent) => {
    event.preventDefault();
    setDraftError(null);

    const parsedRam =
      draftRam.trim() === "" ? null : Number(draftRam.trim());
    if (
      parsedRam !== null &&
      (!Number.isFinite(parsedRam) || parsedRam <= 0)
    ) {
      setDraftError("System RAM must be a positive number or left blank.");
      return;
    }

    const parsedRamBw =
      draftRamBw.trim() === "" ? null : Number(draftRamBw.trim());
    if (
      parsedRamBw !== null &&
      (!Number.isFinite(parsedRamBw) || parsedRamBw <= 0)
    ) {
      setDraftError("RAM bandwidth must be a positive number or left blank.");
      return;
    }

    if (draftKind === "discrete_gpu") {
      const vramNum = Number(draftVram.trim());
      if (!Number.isFinite(vramNum) || vramNum <= 0) {
        setDraftError("GPU VRAM must be a positive number in GB.");
        return;
      }
      const bwNum =
        draftGpuBw.trim() === "" ? null : Number(draftGpuBw.trim());
      if (bwNum !== null && (!Number.isFinite(bwNum) || bwNum <= 0)) {
        setDraftError("GPU bandwidth must be a positive number or left blank.");
        return;
      }

      const matched =
        draftGpuId !== "custom"
          ? gpus.find((g) => g.id === draftGpuId)
          : undefined;

      const cleanName = draftGpuName.trim() || matched?.name || "Custom GPU";

      onDeviceChange({
        kind: "discrete_gpu",
        gpus: [
          {
            id: matched?.id,
            name: cleanName,
            memoryGB: vramNum,
            bandwidthGBs: bwNum,
            backend: matched?.backend ?? "unknown",
            vendor: matched?.vendor ?? "unknown",
            formFactor: matched?.formFactor,
          },
        ],
        ramGB: parsedRam,
        ramBandwidthGBs: parsedRamBw,
        confidence: {
          gpu: "user",
          ram: parsedRam != null ? "user" : "assumed",
          bandwidth: bwNum != null ? "user" : "assumed",
        },
      });
      setEditOpen(false);
      return;
    }

    if (draftKind === "apple_silicon") {
      const memNum = Number(draftUnifiedMem.trim());
      if (!Number.isFinite(memNum) || memNum <= 0) {
        setDraftError("Apple Silicon unified memory must be a positive number.");
        return;
      }
      const chip = selectedChipRecord;
      onDeviceChange({
        kind: "apple_silicon",
        chipId: chip?.id,
        chipName: chip?.name ?? "Apple Silicon",
        unifiedMemoryGB: memNum,
        unifiedBandwidthGBs: chip?.bandwidthGBs ?? null,
        confidence: {
          gpu: "user",
          ram: "user",
          bandwidth: chip ? "detected" : "assumed",
        },
      });
      setEditOpen(false);
      return;
    }

    // CPU-only
    if (parsedRam === null) {
      setDraftError("Enter system RAM in GB for CPU-only evaluation.");
      return;
    }
    onDeviceChange({
      kind: "cpu_only",
      ramGB: parsedRam,
      ramBandwidthGBs: parsedRamBw,
      confidence: {
        gpu: "user",
        ram: "user",
        bandwidth: parsedRamBw != null ? "user" : "assumed",
      },
    });
    setEditOpen(false);
  };

  // Primary summary display
  const primaryGpu = usable.primaryGpu;
  const gpuCount = device.gpus?.length ?? 0;

  let hardwareTitle = "CPU / Integrated graphics";
  let hardwareMetrics = `System RAM: ${fmtGB(device.ramGB)}`;

  if (device.kind === "discrete_gpu" && primaryGpu) {
    hardwareTitle =
      gpuCount > 1
        ? `${primaryGpu.name} (${gpuCount} GPUs detected)`
        : primaryGpu.name;
    const bwText =
      primaryGpu.bandwidthGBs != null
        ? `${primaryGpu.bandwidthGBs} GB/s`
        : "Bandwidth unknown";
    hardwareMetrics = `${fmtGB(primaryGpu.memoryGB)} VRAM (${bwText}) | System RAM: ${fmtGB(device.ramGB)}`;
  } else if (device.kind === "apple_silicon") {
    hardwareTitle = device.chipName ?? "Apple Silicon";
    const bwText =
      device.unifiedBandwidthGBs != null
        ? `${device.unifiedBandwidthGBs} GB/s`
        : "Bandwidth unknown";
    hardwareMetrics = `${fmtGB(device.unifiedMemoryGB)} unified memory (${bwText})`;
  }

  const gpuConf: ConfidenceLevel = device.confidence?.gpu ?? "assumed";
  const ramConf: ConfidenceLevel = device.confidence?.ram ?? "assumed";
  const bwConf: ConfidenceLevel = device.confidence?.bandwidth ?? "assumed";

  const showAmbiguousPills =
    detection != null &&
    detection.ambiguousMatches.length > 1 &&
    device.confidence?.gpu !== "user";

  return (
    <section
      aria-labelledby="hardware-panel-heading"
      className="spec-panel p-4 sm:p-5 h-full flex flex-col justify-between gap-4"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
          <div className="min-w-0">
            <h2 id="hardware-panel-heading" className="t-h2">
              {isDetecting ? "Checking hardware..." : hardwareTitle}
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <ConfidenceBadge label="GPU" level={gpuConf} />
            <ConfidenceBadge label="RAM" level={ramConf} />
            <ConfidenceBadge label="Bandwidth" level={bwConf} />
          </div>
        </div>

        <p className="t-mono text-sm text-[var(--ink-muted)] mb-3">
          {hardwareMetrics}
        </p>

        <div className="hardware-readout">
          <div>
            <span className="hardware-readout__label">Usable ceiling</span>
            <p className="hardware-readout__value">
              {fmtGB(usable.usableMemoryGB)}
              {device.kind === "discrete_gpu" && usable.spareRamGB != null ? (
                <span className="hardware-readout__extra">
                  {" "}
                  + {fmtGB(usable.spareRamGB)} GB spare RAM
                </span>
              ) : null}
            </p>
          </div>
          <p className="hardware-readout__note">
            {device.kind === "discrete_gpu"
              ? "1 GB VRAM + 4 GB OS RAM reserved"
              : device.kind === "apple_silicon"
                ? (device.unifiedMemoryGB ?? 0) <= 36
                  ? "65% unified cap"
                  : "75% unified cap"
                : "4 GB OS RAM reserved"}
          </p>
        </div>

        <p
          className="text-xs text-[var(--ink-muted)] leading-relaxed"
          title={
            statusMessage ??
            detection?.notes.join(" ") ??
            "Checking browser WebGL renderer and memory hints locally."
          }
        >
          {statusMessage ? (
            <span className="text-[var(--accent-text)] font-medium">
              {statusMessage}
            </span>
          ) : detection && detection.notes.length > 0 ? (
            detection.notes[0]
          ) : (
            "Checking browser WebGL renderer and memory hints locally."
          )}
        </p>

        {showAmbiguousPills && detection && (
          <div className="mt-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--warn-border)] bg-[var(--warn-bg)]">
            <p className="text-xs font-medium text-[var(--warn-text)] mb-2">
              Multiple VRAM sizes match this GPU. Pick yours:
            </p>
            <div className="flex flex-wrap gap-2">
              {detection.ambiguousMatches.map((variant) => {
                const isSelected = device.gpus?.[0]?.id === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => {
                      const fullGpu = gpus.find((g) => g.id === variant.id);
                      if (fullGpu) {
                        onDeviceChange({
                          ...device,
                          kind: "discrete_gpu",
                          gpus: [
                            {
                              id: fullGpu.id,
                              name: fullGpu.name,
                              memoryGB: fullGpu.memoryGB,
                              bandwidthGBs: fullGpu.bandwidthGBs,
                              backend: fullGpu.backend,
                              vendor: fullGpu.vendor,
                              formFactor: fullGpu.formFactor,
                            },
                          ],
                          confidence: {
                            ...device.confidence,
                            gpu: "user",
                            bandwidth: "detected",
                          },
                        });
                      }
                    }}
                    className="seg-btn text-xs"
                    aria-pressed={isSelected}
                  >
                    {variant.name} ({variant.memoryGB} GB)
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-[var(--line)] flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            ref={editTriggerRef}
            type="button"
            onClick={openEditModal}
            className="btn-primary"
          >
            Edit specs
          </button>
          <button
            type="button"
            onClick={onRedetect}
            className="btn-secondary"
          >
            Re-detect
          </button>
        </div>
      </div>

      {/* Edit Specs Modal / Drawer */}
      {editOpen && (
        <div
          className="sheet-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setEditOpen(false);
            }
          }}
        >
          <div
            ref={editPanelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-specs-title"
            className="sheet-panel"
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 id="edit-specs-title" className="t-h3">
                Edit hardware specs
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="btn-secondary"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <span className="block text-xs font-medium text-[var(--ink-subtle)] mb-1.5">
                  Hardware type
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraftKind("discrete_gpu");
                      setDraftError(null);
                    }}
                    className="seg-btn text-xs sm:text-sm"
                    aria-pressed={draftKind === "discrete_gpu"}
                  >
                    Discrete GPU
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftKind("apple_silicon");
                      setDraftError(null);
                    }}
                    className="seg-btn text-xs sm:text-sm"
                    aria-pressed={draftKind === "apple_silicon"}
                  >
                    Apple Silicon
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftKind("cpu_only");
                      setDraftError(null);
                    }}
                    className="seg-btn text-xs sm:text-sm"
                    aria-pressed={draftKind === "cpu_only"}
                  >
                    CPU only
                  </button>
                </div>
              </div>

              {draftKind === "discrete_gpu" && (
                <>
                  <div>
                    <label
                      htmlFor="edit-gpu-preset"
                      className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                    >
                      GPU model
                    </label>
                    <select
                      id="edit-gpu-preset"
                      value={draftGpuId}
                      onChange={(e) => handleSelectGpuPreset(e.target.value)}
                      className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)]"
                    >
                      <option value="custom">Custom GPU (enter below)</option>
                      {gpus.map((gpu) => (
                        <option key={gpu.id} value={gpu.id}>
                          {gpu.name} ({gpu.memoryGB} GB, {gpu.bandwidthGBs} GB/s)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="edit-gpu-name"
                        className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                      >
                        GPU label
                      </label>
                      <input
                        id="edit-gpu-name"
                        type="text"
                        value={draftGpuName}
                        onChange={(e) => {
                          setDraftGpuName(e.target.value);
                          setDraftGpuId("custom");
                        }}
                        className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-gpu-vram"
                        className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                      >
                        VRAM (GB)
                      </label>
                      <input
                        id="edit-gpu-vram"
                        type="number"
                        step="0.5"
                        min="1"
                        value={draftVram}
                        onChange={(e) => setDraftVram(e.target.value)}
                        className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)] t-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="edit-gpu-bw"
                        className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                      >
                        Memory bandwidth (GB/s, optional)
                      </label>
                      <input
                        id="edit-gpu-bw"
                        type="number"
                        step="1"
                        min="1"
                        placeholder="Leave blank if unknown"
                        value={draftGpuBw}
                        onChange={(e) => setDraftGpuBw(e.target.value)}
                        className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)] t-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="edit-sys-ram"
                        className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                      >
                        System RAM (GB, optional)
                      </label>
                      <input
                        id="edit-sys-ram"
                        type="number"
                        step="1"
                        min="1"
                        placeholder="Used for CPU offload"
                        value={draftRam}
                        onChange={(e) => setDraftRam(e.target.value)}
                        className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)] t-mono"
                      />
                    </div>
                  </div>
                </>
              )}

              {draftKind === "apple_silicon" && (
                <>
                  <div>
                    <label
                      htmlFor="edit-apple-chip"
                      className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                    >
                      Apple Silicon chip
                    </label>
                    <select
                      id="edit-apple-chip"
                      value={draftChipId}
                      onChange={(e) => handleSelectChipPreset(e.target.value)}
                      className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)]"
                    >
                      {chips.map((chip) => (
                        <option key={chip.id} value={chip.id}>
                          {chip.name} ({chip.bandwidthGBs} GB/s)
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedChipRecord && (
                    <div>
                      <span className="block text-xs font-medium text-[var(--ink-subtle)] mb-1.5">
                        Unified memory options for {selectedChipRecord.name}
                      </span>
                      <div className="flex flex-wrap gap-2 mb-2">
                        {selectedChipRecord.memoryOptionsGB.map((mem) => (
                          <button
                            key={mem}
                            type="button"
                            onClick={() => setDraftUnifiedMem(String(mem))}
                            className="seg-btn t-mono text-xs"
                            aria-pressed={Number(draftUnifiedMem) === mem}
                          >
                            {mem} GB
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="edit-unified-mem"
                      className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                    >
                      Unified memory (GB)
                    </label>
                    <input
                      id="edit-unified-mem"
                      type="number"
                      step="1"
                      min="4"
                      value={draftUnifiedMem}
                      onChange={(e) => setDraftUnifiedMem(e.target.value)}
                      className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)] t-mono"
                    />
                  </div>
                </>
              )}

              {draftKind === "cpu_only" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="edit-cpu-ram"
                      className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                    >
                      System RAM (GB)
                    </label>
                    <input
                      id="edit-cpu-ram"
                      type="number"
                      step="1"
                      min="2"
                      value={draftRam}
                      onChange={(e) => setDraftRam(e.target.value)}
                      className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)] t-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="edit-cpu-ram-bw"
                      className="block text-xs font-medium text-[var(--ink-subtle)] mb-1"
                    >
                      RAM bandwidth (GB/s, optional)
                    </label>
                    <input
                      id="edit-cpu-ram-bw"
                      type="number"
                      step="1"
                      min="1"
                      placeholder="Assumes 50 GB/s if blank"
                      value={draftRamBw}
                      onChange={(e) => setDraftRamBw(e.target.value)}
                      className="bench-recessed tap-target w-full px-3 py-2 text-sm text-[var(--ink)] t-mono"
                    />
                  </div>
                </div>
              )}

              {draftError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-[var(--bad-text)] bg-[var(--bad-bg)] border border-[var(--bad-border)] rounded-[var(--radius-sm)] px-3 py-2"
                >
                  {draftError}
                </p>
              )}

              <div className="pt-2 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Apply hardware
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
