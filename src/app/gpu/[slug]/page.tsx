import type { Metadata } from "next";
import { notFound } from "next/navigation";
import chipsData from "@/data/chips.json";
import gpusData from "@/data/gpus.json";
import modelsData from "@/data/models.json";
import { site } from "@/data/site";
import { calculateUsableMemory } from "@/lib/fit";
import { rankModels } from "@/lib/rank";
import type {
  ChipRecord,
  DeviceSpec,
  GpuRecord,
  ModelRecord,
} from "@/lib/schema";
import { encodeShareHash } from "@/lib/share";
import { ModelRow } from "@/ui/ModelRow";

const allGpus = gpusData as GpuRecord[];
const allChips = chipsData as ChipRecord[];
const allModels = modelsData as ModelRecord[];

interface HardwareTarget {
  kind: "gpu" | "chip";
  id: string;
  name: string;
  device: DeviceSpec;
  gpu?: GpuRecord;
  chip?: ChipRecord;
}

function resolveHardwareBySlug(slug: string): HardwareTarget | null {
  const gpu = allGpus.find((item) => item.id === slug);
  if (gpu) {
    return {
      kind: "gpu",
      id: gpu.id,
      name: gpu.name,
      gpu,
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
        confidence: {
          gpu: "user",
          ram: "assumed",
          bandwidth: "detected",
        },
      },
    };
  }

  const chip = allChips.find((item) => item.id === slug);
  if (chip) {
    return {
      kind: "chip",
      id: chip.id,
      name: chip.name,
      chip,
      device: {
        kind: "apple_silicon",
        chipId: chip.id,
        chipName: chip.name,
        unifiedMemoryGB: chip.defaultMemoryGB,
        unifiedBandwidthGBs: chip.bandwidthGBs,
        confidence: {
          gpu: "user",
          ram: "assumed",
          bandwidth: "detected",
        },
      },
    };
  }

  return null;
}

export function generateStaticParams(): Array<{ slug: string }> {
  const entries = [...allGpus.map((g) => g.id), ...allChips.map((c) => c.id)];
  return entries
    .filter((slug) => {
      const target = resolveHardwareBySlug(slug);
      if (!target) {
        return false;
      }
      const chatRank = rankModels(allModels, target.device, {
        useCase: "chat",
        contextLength: 4096,
      });
      return chatRank.ranked.length > 0;
    })
    .map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const target = resolveHardwareBySlug(slug);
  if (!target) {
    return { title: "Hardware not found" };
  }

  const memLabel = target.gpu
    ? `${target.gpu.memoryGB} GB VRAM, ${target.gpu.bandwidthGBs} GB/s`
    : `${target.chip!.defaultMemoryGB} GB unified memory, ${target.chip!.bandwidthGBs} GB/s`;

  return {
    title: `${target.name} Local AI Model Compatibility`,
    description: `Check which open-weight LLMs run on ${target.name} (${memLabel}) for chat and 64K coding agents, with calibrated memory bars and token speed estimates.`,
  };
}

export default async function GpuProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const target = resolveHardwareBySlug(slug);
  if (!target) {
    notFound();
  }

  const usable = calculateUsableMemory(target.device);
  const chatResult = rankModels(allModels, target.device, {
    useCase: "chat",
    contextLength: 4096,
  });
  const codingResult = rankModels(allModels, target.device, {
    useCase: "coding",
    contextLength: 64000,
  });

  const shareHash = encodeShareHash({
    device: target.device,
    useCase: "chat",
    contextLength: 4096,
    sortBy: "verdict",
  });

  const deviceSummary = target.gpu
    ? `${target.gpu.name} (${target.gpu.memoryGB} GB VRAM), 32 GB RAM`
    : `${target.chip!.name} (${target.chip!.defaultMemoryGB} GB unified)`;

  const sourceUrl = target.gpu?.sourceUrl ?? target.chip!.sourceUrl;
  const checkedOn = target.gpu?.checkedOn ?? target.chip!.checkedOn;

  const siblingHardware = (
    target.gpu
      ? allGpus.filter((g) => g.id !== target.id).slice(0, 6)
      : allChips.filter((c) => c.id !== target.id).slice(0, 6)
  );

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
          <li>Hardware</li>
          <li aria-hidden="true">/</li>
          <li className="text-[var(--ink)] font-medium">{target.name}</li>
        </ol>
      </nav>

      {/* Hardware Spec Header */}
      <section className="bench-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="t-mono text-xs uppercase tracking-wider text-[var(--ink-subtle)]">
              {target.gpu
                ? `${target.gpu.vendor.toUpperCase()} / ${target.gpu.formFactor} / ${target.gpu.backend.toUpperCase()}`
                : "Apple Silicon / Metal"}
            </p>
            <h1 className="t-h1">{target.name}</h1>
            <p className="text-sm text-[var(--ink-muted)]">
              Pre-computed local LLM fit and bandwidth speed estimates.
              {target.gpu
                ? " Assumes 32 GB system RAM for optional CPU offload."
                : ` Evaluated at ${target.chip!.defaultMemoryGB} GB default unified memory.`}
            </p>
          </div>

          <a href={`/${shareHash}`} className="btn-primary shrink-0">
            Open in interactive checker
          </a>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 t-mono text-xs">
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">
              {target.gpu ? "VRAM" : "Default unified RAM"}
            </dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {target.gpu ? `${target.gpu.memoryGB} GB` : `${target.chip!.defaultMemoryGB} GB`}
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">Memory bandwidth</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {target.gpu
                ? `${target.gpu.bandwidthGBs} GB/s`
                : `${target.chip!.bandwidthGBs} GB/s`}
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">Usable ceiling</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {usable.usableMemoryGB.toFixed(1)} GB
            </dd>
          </div>
          <div className="bench-recessed p-3">
            <dt className="text-[var(--ink-subtle)] mb-1">Chat runnable</dt>
            <dd className="text-sm font-semibold text-[var(--ink)]">
              {chatResult.ranked.length} models
            </dd>
          </div>
        </dl>

        {target.chip && (
          <p className="text-xs text-[var(--ink-muted)] t-mono">
            Available memory configurations: {target.chip.memoryOptionsGB.join(" GB, ")} GB.
            Open in the interactive checker to switch memory size.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--line)] text-xs text-[var(--ink-subtle)]">
          <span>
            Verified source:{" "}
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-link"
            >
              Vendor / reference spec
            </a>
          </span>
          <span className="t-mono">Checked on {checkedOn}</span>
        </div>
      </section>

      {/* Chat (4K) Compatible Models */}
      <section aria-labelledby="gpu-chat-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="gpu-chat-heading" className="t-h2">
            Chat models at 4K context ({chatResult.ranked.length})
          </h2>
          <span className="t-mono text-xs text-[var(--ink-subtle)]">
            {site.dataCheckedDate} catalog
          </span>
        </div>

        <div className="bench-panel overflow-hidden">
          {chatResult.ranked.map((evaluation) => (
            <ModelRow
              key={`chat-${evaluation.model.tag}`}
              evaluation={evaluation}
              deviceSummary={deviceSummary}
            />
          ))}
        </div>
      </section>

      {/* Coding Agent (64K) Compatible Models */}
      <section aria-labelledby="gpu-coding-heading" className="space-y-3">
        <h2 id="gpu-coding-heading" className="t-h2">
          Coding agent models at 64K context ({codingResult.ranked.length})
        </h2>

        {codingResult.ranked.length > 0 ? (
          <div className="bench-panel overflow-hidden">
            {codingResult.ranked.map((evaluation) => (
              <ModelRow
                key={`coding-${evaluation.model.tag}`}
                evaluation={evaluation}
                deviceSummary={deviceSummary}
              />
            ))}
          </div>
        ) : (
          <div className="bench-panel p-5 text-sm text-[var(--ink-muted)]">
            No coding models fit inside 64K context on this configuration.
            Open the interactive checker to try 16K or 32K context.
          </div>
        )}
      </section>

      {/* Related Hardware Links */}
      <section aria-labelledby="related-gpu-heading" className="bench-panel p-5 space-y-3">
        <h2 id="related-gpu-heading" className="t-h3">
          Compare other {target.gpu ? "GPUs" : "Apple Silicon chips"}
        </h2>
        <div className="flex flex-wrap gap-3 text-xs">
          {siblingHardware.map((item) => (
            <a
              key={item.id}
              href={`/gpu/${item.id}`}
              className="inline-link"
            >
              {item.name}
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
