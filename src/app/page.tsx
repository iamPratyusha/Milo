import chipsData from "@/data/chips.json";
import gpusData from "@/data/gpus.json";
import modelsData from "@/data/models.json";
import { BEST_FLOW_STEPS, SETUP_RUNNERS, site } from "@/data/site";
import type { ChipRecord, GpuRecord, ModelRecord } from "@/lib/schema";
import { CheckerApp } from "@/ui/CheckerApp";

const POPULAR_HARDWARE_LINKS: { id: string; label: string }[] = [
  { id: "nvidia-rtx-4060", label: "RTX 4060 (8 GB)" },
  { id: "nvidia-rtx-3060-12gb", label: "RTX 3060 (12 GB)" },
  { id: "nvidia-rtx-4090", label: "RTX 4090 (24 GB)" },
  { id: "amd-rx-7900-xtx", label: "RX 7900 XTX (24 GB)" },
  { id: "apple-m3-pro", label: "Apple M3 Pro" },
  { id: "apple-m4-max", label: "Apple M4 Max" },
];

export default function HomePage() {
  const models = modelsData as ModelRecord[];
  const gpus = gpusData as GpuRecord[];
  const chips = chipsData as ChipRecord[];
  const topRunners = SETUP_RUNNERS.slice(0, 6);

  return (
    <div className="bench-container py-5 sm:py-8 space-y-6">
      <CheckerApp models={models} gpus={gpus} chips={chips} />

      <section
        aria-labelledby="setup-summary-heading"
        className="home-support grid grid-cols-1 lg:grid-cols-12 gap-4"
      >
        <div className="lg:col-span-7 bench-panel p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="setup-summary-heading" className="t-h3">
              How to run these locally
            </h2>
            <a href="/how-it-works" className="inline-link text-sm font-medium">
              Full setup guide and memory math
            </a>
          </div>

          <ol className="home-support__steps grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {BEST_FLOW_STEPS.map((step) => (
              <li key={step.title} className="bench-recessed p-3 space-y-1">
                <p className="font-semibold text-[var(--ink)]">{step.title}</p>
                <p className="text-[var(--ink-muted)]">{step.detail}</p>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-[var(--ink-muted)]">
            <span className="font-medium text-[var(--ink)]">Runners:</span>
            {topRunners.map((runner) => (
              <a
                key={runner.name}
                href={runner.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-link"
              >
                {runner.name}
              </a>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bench-panel p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <h2 className="t-h3">Share links and verified hardware</h2>
            <p className="text-xs sm:text-sm text-[var(--ink-muted)]">
              {site.sharePrivacyNote}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-[var(--ink-subtle)] mb-2">
              Reference GPU and Apple Silicon pages
            </p>
            <div className="flex flex-wrap gap-2">
              {POPULAR_HARDWARE_LINKS.map((item) => (
                <a
                  key={item.id}
                  href={`/gpu/${item.id}`}
                  className="inline-link text-xs"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
