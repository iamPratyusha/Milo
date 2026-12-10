import { matchGpuOrChip } from "./detect";
import type {
  ChipRecord,
  DeviceSpec,
  GpuDeviceEntry,
  GpuRecord,
} from "./schema";

export interface ParsedGpuInfo {
  rawName: string;
  memoryGB: number | null;
  matchedGpu: GpuRecord | null;
  ambiguousMatches: GpuRecord[];
  adapterRamCapped: boolean;
  needsVramInput: boolean;
  isIntegrated: boolean;
}

export interface ParseHardwareResult {
  ok: boolean;
  device: DeviceSpec | null;
  osHint: "windows" | "macos" | "linux" | "unknown";
  gpus: ParsedGpuInfo[];
  matchedChip: ChipRecord | null;
  ramGB: number | null;
  warnings: string[];
  needsVramInput: boolean;
  error?: string;
  example?: string;
}

const EXAMPLE_INPUT = `GPU: NVIDIA GeForce RTX 4060
VRAM_GB: 8
RAM_GB: 16`;

interface RawGpuCandidate {
  rawName: string;
  memoryGB: number | null;
  adapterRamCapped: boolean;
}

function roundMemoryGB(value: number): number {
  const nearestInt = Math.round(value);
  // Snap values like 7.996 GB (8188 MiB) or 23.988 GB (24564 MiB) to clean integer GB
  if (nearestInt >= 1 && Math.abs(value - nearestInt) <= 0.08) {
    return nearestInt;
  }
  return Math.round(value * 100) / 100;
}

function parseSizeToGB(rawValue: string, rawUnit?: string): number | null {
  const num = Number(rawValue.replace(/,/g, "").trim());
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }

  const unit = (rawUnit ?? "").trim().toLowerCase();
  if (!unit || unit === "gb" || unit === "gib" || unit === "gi" || unit === "g") {
    return roundMemoryGB(num);
  }
  if (unit === "mib" || unit === "mi") {
    return roundMemoryGB(num / 1024);
  }
  if (unit === "mb" || unit === "m") {
    // OS hardware tools (system_profiler, dxdiag) commonly report binary MiB labeled "MB"
    if (num >= 512 && num % 512 === 0) {
      return roundMemoryGB(num / 1024);
    }
    return roundMemoryGB(num / 1000);
  }
  if (unit === "kb" || unit === "kib") {
    return roundMemoryGB(num / (1024 * 1024));
  }
  if (unit === "b" || unit === "bytes") {
    return roundMemoryGB(num / 1024 ** 3);
  }
  return null;
}

function isUint32AdapterRamCap(bytes: number): boolean {
  return bytes >= 4290000000 && bytes <= 4295000000;
}

function isPromptOrDividerLine(line: string): boolean {
  if (!line) {
    return true;
  }
  if (/^PS\s+[A-Za-z]:\\.*>\s*/.test(line)) {
    return true;
  }
  if (/^(?:\$|>|#)\s/.test(line) || /^[\w.-]+@[\w.-]+:[^$#]*[$#]\s/.test(line)) {
    return true;
  }
  if (/^[-\s_=]+$/.test(line)) {
    return true;
  }
  if (/^(?:Name|Caption|Description)\s+(?:AdapterRAM|Memory|VRAM)/i.test(line)) {
    return true;
  }
  return false;
}

function cleanGpuName(name: string): string {
  return name
    .replace(/^(?:NVIDIA|AMD|GPU)\s*:\s*/i, "")
    .replace(/\s*\(rev\s+[0-9a-f]+\)\s*$/i, "")
    .trim();
}

function extractLspciGpuName(line: string): string | null {
  const lspciMatch = line.match(
    /(?:VGA compatible controller|3D controller|Display controller)\s*:\s*(.+)$/i,
  );
  if (!lspciMatch) {
    return null;
  }

  let body = lspciMatch[1].replace(/\s*\(rev\s+[0-9a-f]+\)\s*$/i, "").trim();
  const bracketMatches = [...body.matchAll(/\[([^\]]+)\]/g)]
    .map((m) => m[1].trim())
    .filter((token) => !/^amd\/ati$/i.test(token));

  if (bracketMatches.length > 0) {
    const modelPart = bracketMatches[bracketMatches.length - 1];
    if (/\bnvidia\b/i.test(body) && !/\bnvidia\b/i.test(modelPart)) {
      return `NVIDIA ${modelPart}`;
    }
    if (/\b(?:amd|ati)\b/i.test(body) && !/\b(?:amd|ati)\b/i.test(modelPart)) {
      return `AMD ${modelPart}`;
    }
    if (/\bintel\b/i.test(body) && !/\bintel\b/i.test(modelPart)) {
      return `Intel ${modelPart}`;
    }
    return modelPart;
  }

  body = body.replace(/Corporation|Advanced Micro Devices,\s*Inc\./gi, "").trim();
  return body || null;
}

function detectOsHint(rawInput: string): ParseHardwareResult["osHint"] {
  if (
    /PS\s+[A-Za-z]:\\|AdapterRAM|Win32_VideoController|TotalPhysicalMemory/i.test(
      rawInput,
    )
  ) {
    return "windows";
  }
  if (
    /Chipset Model:|system_profiler|hw\.memsize|VRAM \(Dynamic|VRAM \(Total/i.test(
      rawInput,
    )
  ) {
    return "macos";
  }
  if (
    /VGA compatible controller|3D controller|MemTotal:|mem_info_vram_total|nvidia-smi/i.test(
      rawInput,
    )
  ) {
    return "linux";
  }
  return "unknown";
}

function toGpuDeviceEntry(info: ParsedGpuInfo): GpuDeviceEntry {
  if (info.matchedGpu) {
    return {
      id: info.matchedGpu.id,
      name: info.matchedGpu.name,
      memoryGB: info.memoryGB ?? info.matchedGpu.memoryGB,
      bandwidthGBs: info.matchedGpu.bandwidthGBs,
      backend: info.matchedGpu.backend,
      vendor: info.matchedGpu.vendor,
      formFactor: info.matchedGpu.formFactor,
    };
  }

  return {
    name: info.rawName,
    memoryGB: info.memoryGB ?? 0,
    bandwidthGBs: null,
    backend: "unknown",
    vendor: "unknown",
  };
}

/**
 * Parses pasted Windows PowerShell, macOS Terminal, and Linux CLI spec check output
 * into a structured `DeviceSpec` matched against `gpus.json` and `chips.json`.
 */
export function parseHardwareSpec(
  rawInput: string,
  gpus: GpuRecord[],
  chips: ChipRecord[],
): ParseHardwareResult {
  if (!rawInput || !rawInput.trim()) {
    return {
      ok: false,
      device: null,
      osHint: "unknown",
      gpus: [],
      matchedChip: null,
      ramGB: null,
      warnings: [],
      needsVramInput: false,
      error: "Input is empty. Paste the output of your OS hardware command.",
      example: EXAMPLE_INPUT,
    };
  }

  const osHint = detectOsHint(rawInput);
  const warnings: string[] = [];
  const rawGpus: RawGpuCandidate[] = [];
  let parsedRamGB: number | null = null;
  let pendingGpu: RawGpuCandidate | null = null;

  const flushPendingGpu = () => {
    if (pendingGpu) {
      rawGpus.push(pendingGpu);
      pendingGpu = null;
    }
  };

  const lines = rawInput.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (isPromptOrDividerLine(line)) {
      continue;
    }

    // 1. RAM lines
    const memTotalMatch = line.match(
      /^MemTotal\s*:\s*([0-9,.]+)\s*(kB|KiB|MB|MiB|GB|GiB)?/i,
    );
    if (memTotalMatch) {
      const gb = parseSizeToGB(memTotalMatch[1], memTotalMatch[2] ?? "kB");
      if (gb != null) {
        parsedRamGB = gb;
      }
      continue;
    }

    const ramBytesMatch = line.match(
      /^(?:RAM_BYTES|TotalPhysicalMemory|hw\.memsize|hw\.memsize\s*=)\s*[:=]?\s*([0-9,.]+)\s*(bytes|B)?$/i,
    );
    if (ramBytesMatch) {
      const bytes = Number(ramBytesMatch[1].replace(/,/g, ""));
      if (Number.isFinite(bytes) && bytes > 0) {
        parsedRamGB = roundMemoryGB(bytes / 1024 ** 3);
      }
      continue;
    }

    const ramSizeMatch = line.match(
      /^(?:RAM_GB|RAM|System Memory|Memory|Total Memory|Mem)\s*[:=]\s*([0-9,.]+)\s*(GB|GiB|Gi|MB|MiB|bytes|B)?/i,
    );
    if (ramSizeMatch) {
      const gb = parseSizeToGB(ramSizeMatch[1], ramSizeMatch[2] ?? "GB");
      if (gb != null) {
        parsedRamGB = gb;
      }
      continue;
    }

    // 2. lspci GPU lines
    const lspciName = extractLspciGpuName(line);
    if (lspciName) {
      flushPendingGpu();
      pendingGpu = {
        rawName: lspciName,
        memoryGB: null,
        adapterRamCapped: false,
      };
      continue;
    }

    // 3. nvidia-smi CSV lines:
    // e.g. "NVIDIA: GeForce RTX 4060, 8192 MiB" or "0, NVIDIA GeForce RTX 3090, 24576 MiB"
    const nvidiaSmiMatch = line.match(
      /^(?:\d+\s*,\s*)?((?:NVIDIA\s*:\s*)?[^,\n]+?)\s*,\s*([0-9,.]+)\s*(MiB|GiB|MB|GB)\s*$/i,
    );
    if (nvidiaSmiMatch && !/^Name\s*,/i.test(line)) {
      flushPendingGpu();
      const name = cleanGpuName(nvidiaSmiMatch[1]);
      const mem = parseSizeToGB(nvidiaSmiMatch[2], nvidiaSmiMatch[3]);
      rawGpus.push({
        rawName: name,
        memoryGB: mem,
        adapterRamCapped: false,
      });
      continue;
    }

    // 4. PowerShell Win32_VideoController table row: "NVIDIA GeForce RTX 4060   4293967295"
    const psTableMatch = !line.includes(":")
      ? line.match(/^(.+?)\s+([0-9]{7,})\s*$/)
      : null;
    if (psTableMatch && !/^(?:Name|RAM|Memory)/i.test(psTableMatch[1])) {
      flushPendingGpu();
      const bytes = Number(psTableMatch[2]);
      const capped = isUint32AdapterRamCap(bytes);
      rawGpus.push({
        rawName: cleanGpuName(psTableMatch[1]),
        memoryGB: capped ? null : roundMemoryGB(bytes / 1024 ** 3),
        adapterRamCapped: capped,
      });
      continue;
    }

    // 5. Key-value GPU name lines (PowerShell, macOS system_profiler, custom labels)
    const gpuNameKv = line.match(
      /^(?:Chipset Model|GPU|Name|Device Name|Model)\s*:\s*(.+)$/i,
    );
    if (gpuNameKv) {
      flushPendingGpu();
      pendingGpu = {
        rawName: cleanGpuName(gpuNameKv[1]),
        memoryGB: null,
        adapterRamCapped: false,
      };
      continue;
    }

    // 6. Key-value VRAM lines (AdapterRAM, VRAM_BYTES, VRAM_GB, system_profiler VRAM, mem_info_vram_total)
    const vramBytesKv = line.match(
      /^(?:AdapterRAM|VRAM_BYTES|.*mem_info_vram_total)\s*[:=]\s*([0-9,.]+)\s*(bytes|B)?$/i,
    );
    if (vramBytesKv) {
      const bytes = Number(vramBytesKv[1].replace(/,/g, ""));
      if (Number.isFinite(bytes) && bytes > 0) {
        const isAdapterRam = /^AdapterRAM/i.test(line);
        const capped = isUint32AdapterRamCap(bytes) && (isAdapterRam || osHint === "windows");
        const gb = capped ? null : roundMemoryGB(bytes / 1024 ** 3);
        if (pendingGpu) {
          pendingGpu.memoryGB = gb;
          pendingGpu.adapterRamCapped = capped;
        } else if (rawGpus.length > 0) {
          const last = rawGpus[rawGpus.length - 1];
          if (last.memoryGB === null) {
            last.memoryGB = gb;
            last.adapterRamCapped = capped;
          }
        }
      }
      continue;
    }

    const vramSizeKv = line.match(
      /^(?:VRAM(?:\s*\([^)]*\))?|VRAM_GB|Memory Total|Dedicated GPU Memory)\s*[:=]\s*([0-9,.]+)\s*(GB|GiB|MB|MiB|bytes|B)?/i,
    );
    if (vramSizeKv) {
      const gb = parseSizeToGB(vramSizeKv[1], vramSizeKv[2] ?? "GB");
      if (gb != null) {
        if (pendingGpu) {
          pendingGpu.memoryGB = gb;
        } else if (rawGpus.length > 0 && rawGpus[rawGpus.length - 1].memoryGB === null) {
          rawGpus[rawGpus.length - 1].memoryGB = gb;
        }
      }
      continue;
    }
  }

  flushPendingGpu();

  // Check if any parsed GPU is actually an Apple Silicon chip
  for (const candidate of rawGpus) {
    const match = matchGpuOrChip(candidate.rawName, gpus, chips);
    if (match.kind === "chip" && match.chip) {
      const chip = match.chip;
      let unifiedMemoryGB = parsedRamGB;
      if (unifiedMemoryGB == null) {
        unifiedMemoryGB = chip.defaultMemoryGB;
        warnings.push(
          `Unified memory size was not found in pasted output; defaulted to ${chip.defaultMemoryGB} GB for ${chip.name}.`,
        );
      }

      return {
        ok: true,
        device: {
          kind: "apple_silicon",
          chipId: chip.id,
          chipName: chip.name,
          unifiedMemoryGB,
          unifiedBandwidthGBs: chip.bandwidthGBs,
          confidence: {
            gpu: "user",
            ram: parsedRamGB != null ? "user" : "assumed",
            bandwidth: "detected",
          },
        },
        osHint: osHint === "unknown" ? "macos" : osHint,
        gpus: [],
        matchedChip: chip,
        ramGB: unifiedMemoryGB,
        warnings,
        needsVramInput: false,
      };
    }
  }

  if (rawGpus.length === 0 && parsedRamGB == null) {
    return {
      ok: false,
      device: null,
      osHint,
      gpus: [],
      matchedChip: null,
      ramGB: null,
      warnings: [],
      needsVramInput: false,
      error:
        "Could not recognize any GPU, Apple chip, or RAM lines in the pasted text.",
      example: EXAMPLE_INPUT,
    };
  }

  // Resolve discrete vs integrated GPUs
  const parsedGpus: ParsedGpuInfo[] = rawGpus.map((candidate) => {
    const match = matchGpuOrChip(candidate.rawName, gpus, chips, {
      memoryGB: candidate.memoryGB,
    });

    const isIntegrated = match.kind === "integrated_or_software";
    const matchedGpu = match.kind === "gpu" ? match.gpu : null;

    let resolvedMemoryGB = candidate.memoryGB;
    let needsVramInput = false;

    if (candidate.adapterRamCapped) {
      if (matchedGpu && matchedGpu.memoryGB > 4) {
        resolvedMemoryGB = matchedGpu.memoryGB;
        warnings.push(
          `Ignored Windows 32-bit AdapterRAM 4 GB cap; used ${matchedGpu.memoryGB} GB from ${matchedGpu.name} specs.`,
        );
      } else if (matchedGpu) {
        resolvedMemoryGB = matchedGpu.memoryGB;
      } else {
        resolvedMemoryGB = null;
        needsVramInput = true;
        warnings.push(
          `Windows 32-bit AdapterRAM capped VRAM at 4 GB for "${candidate.rawName}". Please pick your GPU or type exact VRAM.`,
        );
      }
    } else if (resolvedMemoryGB == null && !isIntegrated) {
      if (matchedGpu && match.ambiguousGpus.length <= 1) {
        resolvedMemoryGB = matchedGpu.memoryGB;
        warnings.push(
          `VRAM was missing for "${candidate.rawName}"; filled ${matchedGpu.memoryGB} GB from ${matchedGpu.name} specs.`,
        );
      } else {
        needsVramInput = true;
        warnings.push(
          `Could not determine VRAM for "${candidate.rawName}". Please pick your GPU or enter VRAM.`,
        );
      }
    }

    return {
      rawName: candidate.rawName,
      memoryGB: resolvedMemoryGB,
      matchedGpu,
      ambiguousMatches: match.ambiguousGpus,
      adapterRamCapped: candidate.adapterRamCapped,
      needsVramInput,
      isIntegrated,
    };
  });

  const discreteGpus = parsedGpus.filter((g) => !g.isIntegrated);
  const integratedOnly = parsedGpus.length > 0 && discreteGpus.length === 0;

  if (parsedGpus.some((g) => g.isIntegrated) && discreteGpus.length > 0) {
    const ignoredNames = parsedGpus
      .filter((g) => g.isIntegrated)
      .map((g) => g.rawName)
      .join(", ");
    warnings.push(
      `Ignored integrated/virtual adapter (${ignoredNames}) in favor of discrete GPU.`,
    );
  }

  if (integratedOnly || discreteGpus.length === 0) {
    if (integratedOnly) {
      warnings.push(
        `Only integrated graphics (${parsedGpus.map((g) => g.rawName).join(", ")}) found; using CPU/shared-RAM evaluation.`,
      );
    }
    return {
      ok: true,
      device: {
        kind: "cpu_only",
        ramGB: parsedRamGB,
        ramBandwidthGBs: null,
        confidence: {
          gpu: "user",
          ram: parsedRamGB != null ? "user" : "assumed",
          bandwidth: "assumed",
        },
      },
      osHint,
      gpus: parsedGpus,
      matchedChip: null,
      ramGB: parsedRamGB,
      warnings,
      needsVramInput: false,
    };
  }

  const anyNeedsVram = discreteGpus.some((g) => g.needsVramInput);
  const allHaveBandwidth = discreteGpus.every(
    (g) => g.matchedGpu?.bandwidthGBs != null,
  );

  return {
    ok: true,
    device: {
      kind: "discrete_gpu",
      gpus: discreteGpus.map(toGpuDeviceEntry),
      ramGB: parsedRamGB,
      ramBandwidthGBs: null,
      confidence: {
        gpu: anyNeedsVram ? "assumed" : "user",
        ram: parsedRamGB != null ? "user" : "assumed",
        bandwidth: allHaveBandwidth ? "detected" : "assumed",
      },
    },
    osHint,
    gpus: parsedGpus,
    matchedChip: null,
    ramGB: parsedRamGB,
    warnings,
    needsVramInput: anyNeedsVram,
  };
}
