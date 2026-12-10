import type { Metadata } from "next";
import { notFound } from "next/navigation";
import chipsData from "@/data/chips.json";
import gpusData from "@/data/gpus.json";
import modelsData from "@/data/models.json";
import { VERDICT_LABELS, modelTagToSlug } from "@/data/site";
import { calculateMemoryNeededGB } from "@/lib/fit";
import { evaluateModel } from "@/lib/rank";
import type {
  ChipRecord,
  DeviceSpec,
  GpuRecord,
  ModelRecord,
} from "@/lib/schema";
import { encodeShareHash } from "@/lib/share";
import { CopyCommandButton } from "@/ui/CopyCommandButton";
import { MemoryBar } from "@/ui/MemoryBar";
import { MemoryLegend } from "@/ui/MemoryLegend";

const allModels = modelsData as ModelRecord[];
const allGpus = gpusData as GpuRecord[];
const allChips = chipsData as ChipRecord[];

const REFERENCE_GPU_IDS = [
  "nvidia-gtx-1650",
  "nvidia-rtx-4050-laptop",
  "nvidia-rtx-4060",
  "nvidia-rtx-4070",
  "nvidia-rtx-4080",
  "nvidia-rtx-4090",
  "amd-rx-7900-xtx",
];

const REFERENCE_CHIP_IDS = [
  "apple-m4",
  "apple-m4-max",
  "apple-m1-ultra",
];

function findModelBySlug(slug: string): ModelRecord | undefined {
  return allModels.find((m) => modelTagToSlug(m.tag) === slug);
}

function buildReferenceProfiles(): Array<{
  id: string;
  label: string;
  device: DeviceSpec;
}> {
  const profiles: Array<{ id: string; label: string; device: DeviceSpec }> = [];

  for (const gpuId of REFERENCE_GPU_IDS) {
    const gpu = allGpus.find((g) => g.id === gpuId);
    if (!gpu) continue;
    profiles.push({
      id: gpu.id,
      label: `${gpu.name} (${gpu.memoryGB} GB VRAM)`,
      device: {
        kind: "discrete_gpu",
        gpus: [
          {
            id: gpu.id,
            name: gpu.name,
            memoryGB: gpu.memoryGB,
            bandwidthGBs: gpu.bandwidthGBs,
            backend: gpu.backend,
            vendor: gpu.vendor,
            formFactor: gpu.formFactor,
          },
        ],
        ramGB: 32,
        ramBandwidthGBs: null,
        confidence: { gpu: "user", ram: "assumed", bandwidth: "detected" },
      },
    });
  }

  for (const chipId of REFERENCE_CHIP_IDS) {
    const chip = allChips.find((c) => c.id === chipId);
    if (!chip) continue;
    profiles.push({
      id: chip.id,
      label: `${chip.name} (${chip.defaultMemoryGB} GB unified)`,
      device: {
        kind: "apple_silicon",
        chipId: chip.id,
        chipName: chip.name,
        unifiedMemoryGB: chip.defaultMemoryGB,
        unifiedBandwidthGBs: chip.bandwidthGBs,
        confidence: { gpu: "user", ram: "assumed", bandwidth: "detected" },
      },
    });
  }

  return profiles;
}

export function generateStaticParams(): Array<{ slug: string }> {
  return allModels.map((model) => ({
    slug: modelTagToSlug(model.tag),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const model = findModelBySlug(slug);
  if (!model) {
    return { title: "Model not found" };
  }

  return {
    title: `${model.tag} Memory & Hardware Requirements`,
    description: `${model.tag} (${model.paramsB}B, ${model.quant}, ${model.fileGB} GB): KV cache sizing at 4K/32K/64K context, Ollama command, and GPU compatibility.`,
  };
}

export default async function ModelSpecPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const model = findModelBySlug(slug);
  if (!model) {
    notFound();
  }

  const isMoe = model.activeParamsB < model.paramsB;
  const command = `ollama run ${model.tag}`;

  const ctx4k = calculateMemoryNeededGB(
    model,
    Math.min(4096, model.maxContext),
  );
  const ctx32k = calculateMemoryNeededGB(
    model,
    Math.min(32768, model.maxContext),
  );
  const ctx64k = calculateMemoryNeededGB(
    model,
    Math.min(64000, model.maxContext),
  );

  const profiles = buildReferenceProfiles();
  const primaryUseCase = model.useCases[0] ?? "chat";

  return (
    <div className="bench-container py-6 sm:py-10 space-y-6">
      <nav aria-label="Breadcrumb" className="text-xs text-[var(--ink-muted)]">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="inline-link">
              Checker
            </a>
          </li>
          <li aria-hidden="true">/</li>
          <li>Model</li>
          <li aria-hidden="true">/</li>
          <li className="t-mono text-[var(--ink)] font-medium">{model.tag}</li>
        </ol>
      </nav>

      {/* Model Header & Spec Sheet */}
      <section className="bench-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="t-mono text-xs uppercase tracking-wider text-[var(--ink-subtle)]">
              {model.family} / {model.quant} / {model.useCases.join(", ")}
            </p>
            <h1 className="t-h1 t-mono">{model.tag}</h1>
            {model.architectureNote && (
              <p className="text-sm text-[var(--ink-muted)] max-w-[65ch]">
                {model.architectureNote}
              </p>
            )}
          </div>

          <div className="bench-recessed min-w-0 max-w-full px-4 py-3 space-y-1">
            <span className="block text-xs text-[var(--ink-subtle)]">
              Run with Ollama
            </span>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="t-mono text-sm font-semibold text-[var(--ink)] break-all">
                {command}
              </code>
              <CopyCommandButton command={command} className="shrink-0 text-xs" />
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 t-mono text-xs">
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">Parameters</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {isMoe
                ? `${model.paramsB}B (${model.activeParamsB}B act.)`
                : `${model.paramsB}B`}
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">Download size</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {model.fileGB} GB
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">Max context</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {model.maxContext.toLocaleString()}
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">Layers</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {model.layers}
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">KV heads / dim</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {model.kvHeads} x {model.headDim}
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">License</dt>
            <dd className="text-sm font-semibold text-[var(--ink)] truncate">
              {model.license}
            </dd>
          </div>
        </dl>

        {/* Context Memory Footprint */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs t-mono">
          <div className="bench-recessed p-3 space-y-1">
            <p className="font-semibold text-[var(--ink)]">4K context</p>
            <p className="text-[var(--ink-muted)]">
              KV: {ctx4k.kvCacheGB.toFixed(2)} GB | Total: {ctx4k.memoryNeededGB.toFixed(2)} GB
            </p>
          </div>
          <div className="bench-recessed p-3 space-y-1">
            <p className="font-semibold text-[var(--ink)]">
              {Math.min(32768, model.maxContext) === 32768 ? "32K" : `${Math.round(model.maxContext / 1024)}K (capped)`} context
            </p>
            <p className="text-[var(--ink-muted)]">
              KV: {ctx32k.kvCacheGB.toFixed(2)} GB | Total: {ctx32k.memoryNeededGB.toFixed(2)} GB
            </p>
          </div>
          <div className="bench-recessed p-3 space-y-1">
            <p className="font-semibold text-[var(--ink)]">
              {Math.min(64000, model.maxContext) === 64000 ? "64K" : `${Math.round(model.maxContext / 1024)}K (capped)`} context
            </p>
            <p className="text-[var(--ink-muted)]">
              KV: {ctx64k.kvCacheGB.toFixed(2)} GB | Total: {ctx64k.memoryNeededGB.toFixed(2)} GB
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-xs text-[var(--ink-subtle)]">
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={model.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-link"
            >
              Ollama model page
            </a>
            <a href="/how-it-works" className="inline-link">
              See memory formulas
            </a>
          </div>
          <span className="t-mono">Checked on {model.checkedOn}</span>
        </div>
      </section>

      {/* Reference Hardware Compatibility Table */}
      <section aria-labelledby="model-compat-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="model-compat-heading" className="t-h2">
              Reference hardware compatibility (
              {primaryUseCase === "coding" ? "64K coding" : "4K chat"} default)
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-1">
              Evaluated with 32 GB system RAM for discrete GPUs and default
              unified memory for Apple Silicon chips.
            </p>
          </div>
          <MemoryLegend />
        </div>

        <div className="bench-panel overflow-hidden">
          {profiles.map((profile) => {
            const evaluation = evaluateModel(model, profile.device, {
              useCase: primaryUseCase,
            });
            const verdictInfo = VERDICT_LABELS[evaluation.verdict];
            const hash = encodeShareHash({
              device: profile.device,
              useCase: primaryUseCase,
              contextLength: evaluation.contextLength,
              sortBy: "verdict",
            });

            return (
              <div
                key={profile.id}
                className="row-surface px-4 py-4 sm:px-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
              >
                <div className="lg:col-span-4 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <a
                      href={`/gpu/${profile.id}`}
                      className="inline-link font-semibold text-sm text-[var(--ink)]"
                    >
                      {profile.label}
                    </a>
                    <span
                      className={`verdict-badge verdict-badge--${evaluation.verdict}`}
                    >
                      {verdictInfo.label}
                    </span>
                  </div>
                  <p className="t-mono text-xs text-[var(--ink-subtle)]">
                    {evaluation.speed
                      ? evaluation.speed.formatted
                      : "Won't fit in available memory"}
                  </p>
                </div>

                <div className="lg:col-span-6">
                  <MemoryBar
                    weightsGB={model.fileGB}
                    kvCacheGB={evaluation.kvCacheGB}
                    overheadGB={evaluation.overheadGB}
                    usableMemoryGB={evaluation.usableMemoryGB}
                    spareRamGB={evaluation.spareRamGB}
                    verdict={evaluation.verdict}
                    compact
                  />
                </div>

                <div className="lg:col-span-2 flex lg:justify-end">
                  <a href={`/${hash}`} className="btn-secondary text-xs">
                    Test in checker
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
