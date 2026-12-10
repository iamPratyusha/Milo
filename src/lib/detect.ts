import type {
  ChipRecord,
  ConfidenceLevel,
  DeviceSpec,
  GpuDeviceEntry,
  GpuRecord,
} from "./schema";

export type DetectedOS = "windows" | "macos" | "linux" | "mobile" | "unknown";
export type DetectedFormFactor = "desktop" | "mobile";

export interface GpuOrChipMatch {
  kind:
    | "gpu"
    | "chip"
    | "apple_hidden"
    | "integrated_or_software"
    | "unknown";
  gpu: GpuRecord | null;
  chip: ChipRecord | null;
  matchedAlias: string | null;
  ambiguousGpus: GpuRecord[];
  reason: string | null;
}

export interface BrowserDetectionEnv {
  userAgent?: string;
  platform?: string;
  userAgentDataPlatform?: string;
  userAgentDataMobile?: boolean;
  maxTouchPoints?: number;
  deviceMemory?: number;
  hardwareConcurrency?: number;
  webglRenderer?: string | null;
  webglVendor?: string | null;
}

export interface DetectionResult {
  os: DetectedOS;
  formFactor: DetectedFormFactor;
  device: DeviceSpec;
  renderer: string | null;
  vendor: string | null;
  browserDeviceMemoryGB: number | null;
  hardwareConcurrency: number | null;
  matchedKind: GpuOrChipMatch["kind"];
  matchedId: string | null;
  ambiguousMatches: Array<{ id: string; name: string; memoryGB: number }>;
  notes: string[];
  needsConfirmation: boolean;
}

export interface MatchOptions {
  memoryGB?: number | null;
}

interface AliasCandidate {
  normalizedAlias: string;
  rawAlias: string;
  type: "gpu" | "chip";
  gpu?: GpuRecord;
  chip?: ChipRecord;
}

function normalizeHardwareText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[®™]/g, "")
    .replace(/\((?:r|tm)\)/gi, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholePhrase(normalizedHaystack: string, normalizedNeedle: string): boolean {
  if (!normalizedNeedle) {
    return false;
  }
  const pattern = new RegExp(
    `(?:^|\\s)${escapeRegExp(normalizedNeedle)}(?:$|\\s)`,
  );
  return pattern.test(normalizedHaystack);
}

function isIntegratedOrSoftwareRenderer(normalized: string): boolean {
  if (!normalized) {
    return false;
  }

  const softwareMarkers = [
    "llvmpipe",
    "swiftshader",
    "microsoft basic render",
    "softpipe",
    "lavapipe",
    "vmware",
    "virtualbox",
    "parallels",
  ];
  if (softwareMarkers.some((marker) => normalized.includes(marker))) {
    return true;
  }

  if (
    normalized.includes("intel") &&
    (normalized.includes("uhd") ||
      normalized.includes("hd graphics") ||
      normalized.includes("iris") ||
      normalized.includes("arc") ||
      normalized.includes("graphics"))
  ) {
    return true;
  }

  if (
    normalized.includes("radeon") &&
    !normalized.includes("rx ") &&
    !normalized.includes("pro ") &&
    !normalized.includes("vega 56") &&
    !normalized.includes("vega 64") &&
    (normalized.includes("radeon graphics") ||
      normalized.includes("vega") ||
      normalized.includes("radeon tm graphics"))
  ) {
    return true;
  }

  if (
    normalized.includes("adreno") ||
    normalized.includes("mali") ||
    normalized.includes("powervr") ||
    normalized.includes("xclipse") ||
    normalized.includes("immortalis")
  ) {
    return true;
  }

  return false;
}

function isSafariHiddenAppleGpu(normalized: string): boolean {
  if (!normalized) {
    return false;
  }
  if (normalized === "apple gpu") {
    return true;
  }
  if (
    normalized.includes("apple gpu") &&
    !/\bm[1-9]\b/.test(normalized)
  ) {
    return true;
  }
  return false;
}

/**
 * Pure matching helper that maps a WebGL renderer or OS GPU/chip string
 * against `gpus.json` and `chips.json` without touching DOM globals.
 */
export function matchGpuOrChip(
  rendererString: string | null | undefined,
  gpus: GpuRecord[],
  chips: ChipRecord[],
  options: MatchOptions = {},
): GpuOrChipMatch {
  const raw = (rendererString ?? "").trim();
  const normalized = normalizeHardwareText(raw);

  if (!normalized) {
    return {
      kind: "unknown",
      gpu: null,
      chip: null,
      matchedAlias: null,
      ambiguousGpus: [],
      reason: "No GPU renderer string available.",
    };
  }

  if (isSafariHiddenAppleGpu(normalized)) {
    return {
      kind: "apple_hidden",
      gpu: null,
      chip: null,
      matchedAlias: "Apple GPU",
      ambiguousGpus: [],
      reason:
        'Safari hides the exact Apple Silicon model behind "Apple GPU".',
    };
  }

  const candidates: AliasCandidate[] = [];
  for (const gpu of gpus) {
    const terms = new Set([gpu.name, ...gpu.aliases]);
    for (const term of terms) {
      const normTerm = normalizeHardwareText(term);
      if (normTerm) {
        candidates.push({
          normalizedAlias: normTerm,
          rawAlias: term,
          type: "gpu",
          gpu,
        });
      }
    }
  }

  for (const chip of chips) {
    const terms = new Set([chip.name, ...chip.aliases]);
    for (const term of terms) {
      const normTerm = normalizeHardwareText(term);
      if (normTerm) {
        candidates.push({
          normalizedAlias: normTerm,
          rawAlias: term,
          type: "chip",
          chip,
        });
      }
    }
  }

  // Sort longest normalized alias first so "Apple M3 Pro" beats "Apple M3"
  // and "RTX 4060 Laptop GPU" beats "RTX 4060".
  candidates.sort(
    (a, b) => b.normalizedAlias.length - a.normalizedAlias.length,
  );

  const matched = candidates.filter((candidate) =>
    containsWholePhrase(normalized, candidate.normalizedAlias),
  );

  if (matched.length > 0) {
    const maxLen = matched[0].normalizedAlias.length;
    const topMatches = matched.filter(
      (item) => item.normalizedAlias.length === maxLen,
    );

    const topChip = topMatches.find((item) => item.type === "chip")?.chip;
    if (topChip) {
      return {
        kind: "chip",
        gpu: null,
        chip: topChip,
        matchedAlias: topMatches[0].rawAlias,
        ambiguousGpus: [],
        reason: null,
      };
    }

    const matchedGpuMap = new Map<string, GpuRecord>();
    for (const item of matched) {
      if (item.gpu) {
        matchedGpuMap.set(item.gpu.id, item.gpu);
      }
    }
    const allMatchedGpus = [...matchedGpuMap.values()];

    // If memoryGB is known (e.g. from nvidia-smi or pasted VRAM), prefer a
    // GPU variant whose catalog VRAM matches the observed memoryGB.
    if (
      options.memoryGB != null &&
      Number.isFinite(options.memoryGB) &&
      options.memoryGB > 0
    ) {
      const topPrefix = topMatches[0].normalizedAlias;
      const vramMatched = allMatchedGpus.filter(
        (gpu) =>
          Math.abs(gpu.memoryGB - options.memoryGB!) <= 0.5 &&
          normalizeHardwareText(gpu.name).includes(topPrefix),
      );
      if (vramMatched.length === 1) {
        return {
          kind: "gpu",
          gpu: vramMatched[0],
          chip: null,
          matchedAlias: topMatches[0].rawAlias,
          ambiguousGpus: [],
          reason: null,
        };
      }

      // Also check sibling VRAM variants sharing the exact top GPU base name
      // (e.g. "RTX 4060 Ti" 8 GB vs "RTX 4060 Ti 16GB").
      const siblingVariants = gpus.filter((gpu) => {
        const normName = normalizeHardwareText(gpu.name);
        return (
          normName.startsWith(topPrefix) &&
          Math.abs(gpu.memoryGB - options.memoryGB!) <= 0.5
        );
      });
      if (siblingVariants.length === 1) {
        return {
          kind: "gpu",
          gpu: siblingVariants[0],
          chip: null,
          matchedAlias: siblingVariants[0].name,
          ambiguousGpus: [],
          reason: null,
        };
      }
    }

    const topGpuMap = new Map<string, GpuRecord>();
    for (const item of topMatches) {
      if (item.gpu) {
        topGpuMap.set(item.gpu.id, item.gpu);
      }
    }
    const topGpus = [...topGpuMap.values()];

    if (topGpus.length === 1) {
      return {
        kind: "gpu",
        gpu: topGpus[0],
        chip: null,
        matchedAlias: topMatches[0].rawAlias,
        ambiguousGpus: [],
        reason: null,
      };
    }

    return {
      kind: "gpu",
      gpu: topGpus[0],
      chip: null,
      matchedAlias: topMatches[0].rawAlias,
      ambiguousGpus: topGpus,
      reason: `Multiple GPU memory variants matched "${topMatches[0].rawAlias}".`,
    };
  }

  if (isIntegratedOrSoftwareRenderer(normalized)) {
    return {
      kind: "integrated_or_software",
      gpu: null,
      chip: null,
      matchedAlias: null,
      ambiguousGpus: [],
      reason:
        "Detected integrated graphics or software renderer; using CPU/shared-RAM evaluation.",
    };
  }

  return {
    kind: "unknown",
    gpu: null,
    chip: null,
    matchedAlias: null,
    ambiguousGpus: [],
    reason: `Unrecognized GPU renderer "${raw}".`,
  };
}

export function detectOSFromEnv(env: BrowserDetectionEnv): {
  os: DetectedOS;
  formFactor: DetectedFormFactor;
} {
  const ua = (env.userAgent ?? "").toLowerCase();
  const platformHint = (
    env.userAgentDataPlatform ??
    env.platform ??
    ""
  ).toLowerCase();
  const maxTouchPoints = env.maxTouchPoints ?? 0;

  const isIpad =
    ua.includes("ipad") ||
    (platformHint.includes("mac") && maxTouchPoints > 1);
  const isMobileUa =
    env.userAgentDataMobile === true ||
    ua.includes("android") ||
    ua.includes("iphone") ||
    ua.includes("ipod") ||
    isIpad ||
    ua.includes("mobile");

  if (isMobileUa) {
    return { os: "mobile", formFactor: "mobile" };
  }

  if (platformHint.includes("win") || ua.includes("windows")) {
    return { os: "windows", formFactor: "desktop" };
  }

  if (platformHint.includes("mac") || ua.includes("macintosh") || ua.includes("mac os")) {
    return { os: "macos", formFactor: "desktop" };
  }

  if (
    platformHint.includes("linux") ||
    platformHint.includes("x11") ||
    ua.includes("linux") ||
    ua.includes("x11")
  ) {
    return { os: "linux", formFactor: "desktop" };
  }

  return { os: "unknown", formFactor: "desktop" };
}

function readLiveBrowserEnv(): BrowserDetectionEnv {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {};
  }

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    userAgentData?: { platform?: string; mobile?: boolean };
  };

  let webglRenderer: string | null = null;
  let webglVendor: string | null = null;

  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas");
      const gl =
        (canvas.getContext("webgl2", {
          powerPreference: "high-performance",
        }) as WebGL2RenderingContext | null) ??
        (canvas.getContext("webgl", {
          powerPreference: "high-performance",
        }) as WebGLRenderingContext | null);

      if (gl) {
        const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
        if (debugInfo) {
          const rawRenderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
          const rawVendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
          webglRenderer =
            typeof rawRenderer === "string" ? rawRenderer : null;
          webglVendor = typeof rawVendor === "string" ? rawVendor : null;
        } else {
          const fallbackRenderer = gl.getParameter(gl.RENDERER);
          const fallbackVendor = gl.getParameter(gl.VENDOR);
          webglRenderer =
            typeof fallbackRenderer === "string" ? fallbackRenderer : null;
          webglVendor =
            typeof fallbackVendor === "string" ? fallbackVendor : null;
        }
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    } catch {
      // WebGL blocked or unavailable in sandboxed browser contexts
    }
  }

  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    userAgentDataPlatform: nav.userAgentData?.platform,
    userAgentDataMobile: nav.userAgentData?.mobile,
    maxTouchPoints: nav.maxTouchPoints,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    webglRenderer,
    webglVendor,
  };
}

function gpuRecordToDeviceEntry(gpu: GpuRecord): GpuDeviceEntry {
  return {
    id: gpu.id,
    name: gpu.name,
    memoryGB: gpu.memoryGB,
    bandwidthGBs: gpu.bandwidthGBs,
    backend: gpu.backend,
    vendor: gpu.vendor,
    formFactor: gpu.formFactor,
  };
}

/**
 * Detects OS, form factor, GPU/chip, and approximate RAM from browser APIs
 * (or a provided `BrowserDetectionEnv` in tests), matching against `gpus` and `chips`.
 */
export function detectDevice(
  gpus: GpuRecord[],
  chips: ChipRecord[],
  envOverride?: BrowserDetectionEnv,
): DetectionResult {
  const env = envOverride ?? readLiveBrowserEnv();
  const { os, formFactor } = detectOSFromEnv(env);
  const notes: string[] = [];

  const browserDeviceMemoryGB =
    typeof env.deviceMemory === "number" &&
    Number.isFinite(env.deviceMemory) &&
    env.deviceMemory > 0
      ? env.deviceMemory
      : null;

  const hardwareConcurrency =
    typeof env.hardwareConcurrency === "number" &&
    Number.isFinite(env.hardwareConcurrency) &&
    env.hardwareConcurrency > 0
      ? env.hardwareConcurrency
      : null;

  if (browserDeviceMemoryGB != null) {
    notes.push(
      `Browser reported ~${browserDeviceMemoryGB} GB RAM via navigator.deviceMemory (browsers cap this at 32 GB on desktop and 8 GB on Android; paste the spec command for exact RAM).`,
    );
  } else {
    notes.push(
      "Browser did not report RAM (Safari/Firefox hide navigator.deviceMemory); select RAM manually or run the spec command.",
    );
  }

  const renderer = env.webglRenderer ?? null;
  const vendor = env.webglVendor ?? null;
  const match = matchGpuOrChip(renderer, gpus, chips);

  if (match.kind === "chip" && match.chip) {
    const chip = match.chip;
    const validBrowserMem =
      browserDeviceMemoryGB != null &&
      chip.memoryOptionsGB.includes(browserDeviceMemoryGB);

    const unifiedMemoryGB = validBrowserMem
      ? browserDeviceMemoryGB!
      : chip.defaultMemoryGB;

    const ramConfidence: ConfidenceLevel = validBrowserMem
      ? "detected"
      : "assumed";

    if (!validBrowserMem) {
      notes.push(
        `Unified memory defaulted to ${chip.defaultMemoryGB} GB for ${chip.name} (available options: ${chip.memoryOptionsGB.join(", ")} GB); confirm your Mac memory size.`,
      );
    }

    return {
      os,
      formFactor,
      device: {
        kind: "apple_silicon",
        chipId: chip.id,
        chipName: chip.name,
        unifiedMemoryGB,
        unifiedBandwidthGBs: chip.bandwidthGBs,
        confidence: {
          gpu: "detected",
          ram: ramConfidence,
          bandwidth: "detected",
        },
      },
      renderer,
      vendor,
      browserDeviceMemoryGB,
      hardwareConcurrency,
      matchedKind: "chip",
      matchedId: chip.id,
      ambiguousMatches: [],
      notes,
      needsConfirmation: !validBrowserMem,
    };
  }

  if (match.kind === "apple_hidden") {
    notes.push(
      'Safari hides your exact Apple Silicon chip behind "Apple GPU" and hides RAM. Pick your Mac model or run the Terminal command.',
    );
    return {
      os,
      formFactor,
      device: {
        kind: "apple_silicon",
        chipName: "Apple Silicon (chip hidden by Safari)",
        unifiedMemoryGB: browserDeviceMemoryGB ?? 16,
        unifiedBandwidthGBs: null,
        confidence: {
          gpu: "assumed",
          ram: browserDeviceMemoryGB != null ? "detected" : "assumed",
          bandwidth: "assumed",
        },
      },
      renderer,
      vendor,
      browserDeviceMemoryGB,
      hardwareConcurrency,
      matchedKind: "apple_hidden",
      matchedId: null,
      ambiguousMatches: [],
      notes,
      needsConfirmation: true,
    };
  }

  if (match.kind === "gpu" && match.gpu) {
    if (match.ambiguousGpus.length > 1) {
      notes.push(
        `Matched "${match.matchedAlias}", which has multiple memory variants; defaulted to ${match.gpu.name}.`,
      );
    }

    return {
      os,
      formFactor,
      device: {
        kind: "discrete_gpu",
        gpus: [gpuRecordToDeviceEntry(match.gpu)],
        ramGB: browserDeviceMemoryGB,
        ramBandwidthGBs: null,
        confidence: {
          gpu: "detected",
          ram: browserDeviceMemoryGB != null ? "detected" : "assumed",
          bandwidth: "detected",
        },
      },
      renderer,
      vendor,
      browserDeviceMemoryGB,
      hardwareConcurrency,
      matchedKind: "gpu",
      matchedId: match.gpu.id,
      ambiguousMatches: match.ambiguousGpus.map((g) => ({
        id: g.id,
        name: g.name,
        memoryGB: g.memoryGB,
      })),
      notes,
      needsConfirmation: match.ambiguousGpus.length > 1,
    };
  }

  if (match.kind === "integrated_or_software") {
    notes.push(
      `Browser exposed "${renderer}" (integrated graphics or software renderer). If this machine also has a discrete NVIDIA/AMD GPU, run the OS spec command to include it.`,
    );
    return {
      os,
      formFactor,
      device: {
        kind: "cpu_only",
        ramGB: browserDeviceMemoryGB,
        ramBandwidthGBs: null,
        confidence: {
          gpu: "detected",
          ram: browserDeviceMemoryGB != null ? "detected" : "assumed",
          bandwidth: "assumed",
        },
      },
      renderer,
      vendor,
      browserDeviceMemoryGB,
      hardwareConcurrency,
      matchedKind: "integrated_or_software",
      matchedId: null,
      ambiguousMatches: [],
      notes,
      needsConfirmation: false,
    };
  }

  // Unknown GPU / WebGL blocked
  notes.push(
    renderer
      ? `Could not match WebGL renderer "${renderer}" to a known GPU or Apple chip.`
      : "WebGL renderer info was unavailable or blocked by the browser.",
  );

  return {
    os,
    formFactor,
    device: {
      kind: "cpu_only",
      ramGB: browserDeviceMemoryGB,
      ramBandwidthGBs: null,
      confidence: {
        gpu: "assumed",
        ram: browserDeviceMemoryGB != null ? "detected" : "assumed",
        bandwidth: "assumed",
      },
    },
    renderer,
    vendor,
    browserDeviceMemoryGB,
    hardwareConcurrency,
    matchedKind: "unknown",
    matchedId: null,
    ambiguousMatches: [],
    notes,
    needsConfirmation: true,
  };
}
