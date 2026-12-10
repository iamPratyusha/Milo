import type { ConfidenceLevel, FitVerdict, UseCase } from "@/lib/schema";

export type OsKey = "windows" | "macos" | "linux";

export interface OsCommandSpec {
  id: OsKey;
  label: string;
  shell: string;
  command: string;
  instructions: string;
  sampleOutput: string;
}

export interface RunnerGuide {
  name: string;
  category: "desktop" | "coding" | "phone";
  url: string;
  summary: string;
  commandHint?: string;
}

export interface EnvTweakRow {
  variable: string;
  recommended: string;
  effect: string;
}

export interface FormulaDoc {
  title: string;
  equation: string;
  notes: string;
}

/**
 * Production URL placeholder: update to the final live domain before deploying.
 */
export const site = {
  name: "Milo",
  shortName: "Milo",
  tagline: "Find the AI that fits your computer.",
  description:
    "Check which local LLMs fit your GPU, Apple Silicon, or CPU memory and estimate real token speed in your browser. Specs never leave your device.",
  url: "https://localmodelchecker.dev",
  repoUrl: "https://github.com/local-model-checker/local-model-checker",
  issueUrlBase:
    "https://github.com/local-model-checker/local-model-checker/issues/new",
  privacyStatement:
    "Your hardware specs never leave your browser. All detection, parsing, memory math, and speed estimates run locally on your device.",
  sharePrivacyNote:
    "Share links store your hardware preset and filters in the URL hash (#) only, which browsers do not send to servers.",
  refreshCadence:
    "Model catalog refreshes weekly from the Ollama registry.",
  dataCheckedDate: "2026-12-10",
  nav: [
    { label: "Checker", href: "/" },
    { label: "How it works", href: "/how-it-works/" },
  ],
  hero: {
    title: "Find the AI that fits your computer.",
    subtitle:
      "See what fits your hardware and how fast it might run. Your specs stay on this device.",
  },
} as const;

/**
 * Pre-paint theme script to avoid flash of wrong theme in static export.
 * Reads localStorage("lmc-theme") and falls back to prefers-color-scheme.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('lmc-theme');var t=(s==='light'||s==='dark')?s:(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

/**
 * Converts a model tag (e.g. "gemma3:1b") into a URL-safe, Windows-safe static route slug ("gemma3-1b").
 */
export function modelTagToSlug(tag: string): string {
  return tag.replace(/:/g, "-");
}

/**
 * Formats a prefilled GitHub issue URL for reporting a wrong estimate.
 */
export function buildWrongEstimateUrl(params?: {
  modelTag?: string;
  deviceSummary?: string;
  contextLength?: number;
  verdict?: string;
  speed?: string | null;
}): string {
  const title = params?.modelTag
    ? `Estimate report: ${params.modelTag}`
    : "Estimate report: wrong fit or speed";

  const lines = [
    "### Hardware",
    params?.deviceSummary ? `- Device: ${params.deviceSummary}` : "- Device: (paste GPU/Chip and RAM)",
    "",
    "### Model & Settings",
    params?.modelTag ? `- Model tag: ${params.modelTag}` : "- Model tag: ",
    params?.contextLength ? `- Context length: ${params.contextLength} tokens` : "- Context length: ",
    params?.verdict ? `- Shown verdict: ${params.verdict}` : "",
    params?.speed ? `- Shown speed: ${params.speed}` : "",
    "",
    "### What actually happened",
    "- Runner used (Ollama / LM Studio / llama.cpp):",
    "- Observed tok/s or out-of-memory error:",
  ].filter(Boolean);

  const query = new URLSearchParams({
    title,
    body: lines.join("\n"),
  });

  return `${site.issueUrlBase}?${query.toString()}`;
}

export const USE_CASE_OPTIONS: {
  id: UseCase;
  label: string;
  defaultContext: number;
  hint: string;
}[] = [
  {
    id: "chat",
    label: "Chat",
    defaultContext: 4096,
    hint: "4K default context for general Q&A and writing.",
  },
  {
    id: "coding",
    label: "Coding agent",
    defaultContext: 64000,
    hint: "64K default context for repositories, tool calls, and diffs.",
  },
  {
    id: "vision",
    label: "Vision",
    defaultContext: 4096,
    hint: "4K default context for screenshots and image understanding.",
  },
];

export const CONTEXT_OPTIONS: { value: number; label: string }[] = [
  { value: 4096, label: "4K" },
  { value: 8192, label: "8K" },
  { value: 16384, label: "16K" },
  { value: 32768, label: "32K" },
  { value: 64000, label: "64K" },
  { value: 131072, label: "128K" },
];

export type SortOption = "verdict" | "speed" | "params";

export const SORT_OPTIONS: { id: SortOption; label: string }[] = [
  { id: "verdict", label: "Best fit first" },
  { id: "speed", label: "Fastest first" },
  { id: "params", label: "Largest model first" },
];

export const VERDICT_LABELS: Record<
  FitVerdict,
  { label: string; shortLabel: string; description: string }
> = {
  runs_well: {
    label: "Runs well",
    shortLabel: "Runs well",
    description: "Fits inside 80% of usable memory with headroom for spikes.",
  },
  tight: {
    label: "Tight fit",
    shortLabel: "Tight fit",
    description: "Fits inside usable memory, but close to the ceiling.",
  },
  partly_cpu: {
    label: "Partly on CPU",
    shortLabel: "Partly on CPU",
    description: "Exceeds GPU VRAM and spills layers into system RAM (slower).",
  },
  wont_run: {
    label: "Won't run",
    shortLabel: "Won't run",
    description: "Needs more memory than your device has available.",
  },
};

export const CONFIDENCE_LABELS: Record<
  ConfidenceLevel,
  { label: string; help: string }
> = {
  detected: {
    label: "Detected",
    help: "Read directly from browser hardware signals or your pasted spec output.",
  },
  assumed: {
    label: "Assumed",
    help: "Contains an estimated default because the browser hides exact RAM, VRAM, or bandwidth.",
  },
  user: {
    label: "Entered",
    help: "Set manually by you or loaded from a pasted command output.",
  },
};

export const OS_COMMANDS: OsCommandSpec[] = [
  {
    id: "windows",
    label: "Windows",
    shell: "PowerShell",
    command:
      `$r=[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB,1);"RAM_GB: $r";if(Get-Command nvidia-smi -ErrorAction SilentlyContinue){nvidia-smi --query-gpu=name,memory.total --format=csv,noheader|ForEach-Object{"NVIDIA: $_"}}else{Get-ItemProperty "HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*" -ErrorAction SilentlyContinue|Where-Object{$_.DriverDesc}|ForEach-Object{$v=if($_.'HardwareInformation.qwMemorySize'){[math]::Round($_.'HardwareInformation.qwMemorySize'/1GB,1)}else{'unknown'};"GPU: $($_.DriverDesc) | VRAM_GB: $v"}}`,
    instructions:
      "Open PowerShell, run this read-only command, and paste the printed lines below.",
    sampleOutput: `RAM_GB: 32\nNVIDIA: NVIDIA GeForce RTX 4060, 8192 MiB`,
  },
  {
    id: "macos",
    label: "macOS",
    shell: "Terminal",
    command:
      `echo "RAM_GB: $(($(sysctl -n hw.memsize) / 1073741824))"; system_profiler SPDisplaysDataType | grep -E "Chipset Model|VRAM"`,
    instructions:
      "Open Terminal, run this read-only command, and paste the printed lines below.",
    sampleOutput: `RAM_GB: 36\n      Chipset Model: Apple M3 Pro`,
  },
  {
    id: "linux",
    label: "Linux",
    shell: "Terminal",
    command:
      `awk '/MemTotal/{printf "RAM_GB: %.1f\\n",$2/1048576}' /proc/meminfo; command -v nvidia-smi >/dev/null && nvidia-smi --query-gpu=name,memory.total --format=csv,noheader | sed 's/^/NVIDIA: /'; for f in /sys/class/drm/card*/device/mem_info_vram_total; do [ -r "$f" ] && echo "VRAM_BYTES: $(cat "$f")"; done; lspci | grep -iE 'vga|3d|display'`,
    instructions:
      "Open a terminal, run this read-only command, and paste the printed lines below.",
    sampleOutput: `RAM_GB: 64.0\nNVIDIA: NVIDIA GeForce RTX 3090, 24576 MiB`,
  },
];

export const BEST_FLOW_STEPS: { title: string; detail: string }[] = [
  {
    title: "1. Pick your task and verify your specs",
    detail:
      "Choose Chat (4K context), Coding agent (64K context), or Vision (4K context). If browser detection hides your RAM or chip, paste the 1-line check or pick your hardware manually.",
  },
  {
    title: "2. Install a local runner",
    detail:
      "Install Ollama for a one-command setup, or LM Studio / Jan if you want a visual desktop app.",
  },
  {
    title: "3. Pull and run a compatible model",
    detail:
      "Copy the model command (for example: ollama run gemma4:12b) and run it in your terminal. Wait for the weights to download once.",
  },
  {
    title: "4. Match context length for coding agents",
    detail:
      "Ollama defaults to smaller context sizes on some setups. Set OLLAMA_CONTEXT_LENGTH or configure context in OpenCode, Cline, or Aider to match the 64K window checked here.",
  },
];

export const SETUP_RUNNERS: RunnerGuide[] = [
  {
    name: "Ollama",
    category: "desktop",
    url: "https://ollama.com",
    summary:
      "Fastest CLI and local API server on Windows, macOS, and Linux. Matches the exact model tags shown in this checker.",
    commandHint: "ollama run qwen3.5:9b",
  },
  {
    name: "LM Studio",
    category: "desktop",
    url: "https://lmstudio.ai",
    summary:
      "Desktop GUI for browsing GGUF quantizations, watching live VRAM offload sliders, and serving an OpenAI-compatible port.",
  },
  {
    name: "Jan",
    category: "desktop",
    url: "https://jan.ai",
    summary:
      "Open-source offline chat app with local model downloads and an integrated API server.",
  },
  {
    name: "llama.cpp",
    category: "desktop",
    url: "https://github.com/ggml-org/llama.cpp",
    summary:
      "Upstream C++ inference engine powering most local runners. Best when you want exact layer split, KV quantization, and server flags.",
    commandHint: "llama-server -hf <repo> -ngl 99 -c 65536",
  },
  {
    name: "OpenCode",
    category: "coding",
    url: "https://opencode.ai",
    summary:
      "Terminal coding agent that connects directly to a local Ollama or llama.cpp endpoint for multi-file edits.",
  },
  {
    name: "Cline",
    category: "coding",
    url: "https://cline.bot",
    summary:
      "VS Code coding agent extension supporting Ollama local models with configurable context window limits.",
  },
  {
    name: "Aider",
    category: "coding",
    url: "https://aider.chat",
    summary:
      "Git-aware CLI pair programmer. Pair with Ollama using --model ollama_chat/<tag>.",
    commandHint: "aider --model ollama_chat/qwen3-coder:30b",
  },
  {
    name: "PocketPal AI",
    category: "phone",
    url: "https://github.com/a-ghorbani/pocketpal-ai",
    summary:
      "Open-source iOS and Android app for running small GGUF models (1B to 4B) offline on phone memory.",
  },
  {
    name: "Google AI Edge Gallery",
    category: "phone",
    url: "https://github.com/google-ai-edge/gallery",
    summary:
      "On-device mobile showcase for Gemma models running directly on Android and iOS hardware.",
  },
];

export const OLLAMA_TWEAKS: EnvTweakRow[] = [
  {
    variable: "OLLAMA_FLASH_ATTENTION=1",
    recommended: "On (1)",
    effect: "Reduces KV cache memory growth and improves prompt speed at long contexts.",
  },
  {
    variable: "OLLAMA_KV_CACHE_TYPE=q8_0",
    recommended: "q8_0",
    effect:
      "Cuts KV cache memory roughly in half compared to default FP16 with minimal quality loss.",
  },
  {
    variable: "OLLAMA_CONTEXT_LENGTH=65536",
    recommended: "65536 (coding)",
    effect:
      "Sets default context window to 64K tokens so coding agents do not silently truncate files.",
  },
  {
    variable: "OLLAMA_NUM_PARALLEL=1",
    recommended: "1",
    effect:
      "Keeps one active context buffer in memory instead of reserving parallel KV slots.",
  },
  {
    variable: "OLLAMA_MAX_LOADED_MODELS=1",
    recommended: "1",
    effect:
      "Unloads idle models immediately so they do not compete for limited VRAM.",
  },
];

export const SLOW_TROUBLESHOOTING: string[] = [
  "Check whether layers spilled to CPU: in Ollama, run 'ollama ps' while generating. If PROCESSOR shows a CPU split (for example 70%/30% GPU/CPU), reduce context length or pick a smaller model.",
  "Lower context from 64K to 16K or 32K if KV cache pushes a tight model over your VRAM ceiling.",
  "Enable OLLAMA_FLASH_ATTENTION=1 and OLLAMA_KV_CACHE_TYPE=q8_0 to shrink KV cache footprint at long context.",
  "Close GPU-heavy browser tabs, games, or video editors that consume 1 to 2 GB of desktop VRAM before loading a model.",
  "On Windows laptops, ensure the runner uses your discrete NVIDIA or AMD GPU rather than integrated graphics.",
];

export const FORMULA_DOCS: FormulaDoc[] = [
  {
    title: "1. KV cache memory (FP16 default)",
    equation: "kvCacheGB = (2 * layers * context * kvHeads * headDim * 2) / 1e9",
    notes:
      "Uses 2 bytes per FP16 value as the conservative default. Hybrid linear-attention models (like Qwen 3.5) and quantized KV caches (q8_0) can use less in practice.",
  },
  {
    title: "2. Total memory required",
    equation: "memoryNeededGB = fileGB + kvCacheGB + 0.8",
    notes:
      "Adds 0.8 GB for CUDA/Metal/ROCm runtime buffers and activations on top of model weights and KV cache.",
  },
  {
    title: "3. Usable device memory",
    equation:
      "Discrete GPU: max(0, vramGB - 1)  |  Apple Silicon: 65% (<=36 GB) or 75% (>36 GB)  |  CPU: max(0, ramGB - 4)",
    notes:
      "Reserves 1 GB VRAM for display/desktop composition, 4 GB system RAM for the OS, and Apple macOS unified memory allocation limits.",
  },
  {
    title: "4. Verdict thresholds",
    equation:
      "Runs well <= 80% usable  |  Tight <= 100% usable  |  Partly CPU <= usableVRAM + spareRAM  |  Else Won't run",
    notes:
      "Multi-GPU setups evaluate against the largest single GPU in V1 without assuming multi-card tensor pooling.",
  },
  {
    title: "5. Token generation speed",
    equation:
      "tok/s = (bandwidthGBs / gbRead) * [0.50 .. 0.80]",
    notes:
      "Local generation is memory-bandwidth bound. Dense models read fileGB per token; MoE models read fileGB * max(0.30, activeParamsB / paramsB) and are labeled as rough estimates. Split CPU models combine GPU and RAM bandwidth harmonically.",
  },
];
