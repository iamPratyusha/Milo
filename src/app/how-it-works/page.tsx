import type { Metadata } from "next";
import modelsData from "@/data/models.json";
import {
  BEST_FLOW_STEPS,
  FORMULA_DOCS,
  OLLAMA_TWEAKS,
  SETUP_RUNNERS,
  SLOW_TROUBLESHOOTING,
  site,
} from "@/data/site";
import { calculateMemoryNeededGB } from "@/lib/fit";
import type { ModelRecord } from "@/lib/schema";
import { MemoryBar } from "@/ui/MemoryBar";

export const metadata: Metadata = {
  title: "How It Works and Local Setup Guide",
  description:
    "Memory formulas, KV cache sizing, speed math, and a complete setup guide for Ollama, LM Studio, Jan, llama.cpp, OpenCode, Cline, and Aider.",
};

export default function HowItWorksPage() {
  const models = modelsData as ModelRecord[];
  const exampleModel =
    models.find((m) => m.tag === "gemma4:12b") ?? models[0];
  const example4k = calculateMemoryNeededGB(exampleModel, 4096);
  const example64k = calculateMemoryNeededGB(exampleModel, 64000);
  const exampleUsableMemoryGB = 12;
  const exampleSpareRamGB = 32;

  const desktopRunners = SETUP_RUNNERS.filter((r) => r.category === "desktop");
  const codingRunners = SETUP_RUNNERS.filter((r) => r.category === "coding");
  const phoneRunners = SETUP_RUNNERS.filter((r) => r.category === "phone");

  return (
    <div className="bench-container py-6 sm:py-10">
      <header className="guide-intro">
        <h1 className="t-h1">How the checker works</h1>
        <p className="text-base leading-relaxed text-[var(--ink-muted)] mt-3 max-w-[65ch]">
          Milo compares model memory needs with your usable hardware, then
          estimates generation speed from published memory bandwidth. The
          calculations run in your browser.
        </p>
      </header>

      <section
        className="guide-process-wrap"
        aria-labelledby="estimate-flow-heading"
      >
        <h2 id="estimate-flow-heading" className="t-h2 mb-4">
          From device specs to a fit verdict
        </h2>
        <ol className="guide-process">
          <li className="guide-process__step">
            <span className="guide-process__number" aria-hidden="true">
              01
            </span>
            <div>
              <h3>Read the hardware</h3>
              <p>
                Use detected or entered GPU memory, system RAM, and memory
                bandwidth. Reserve room for the operating system.
              </p>
            </div>
          </li>
          <li className="guide-process__step">
            <span className="guide-process__number" aria-hidden="true">
              02
            </span>
            <div>
              <h3>Estimate model memory</h3>
              <p>
                Add model weights, context-dependent KV cache, and runtime
                overhead for each candidate.
              </p>
            </div>
          </li>
          <li className="guide-process__step">
            <span className="guide-process__number" aria-hidden="true">
              03
            </span>
            <div>
              <h3>Rank fit and speed</h3>
              <p>
                Compare the estimate with usable memory, then use bandwidth to
                produce a labeled speed range.
              </p>
            </div>
          </li>
        </ol>
      </section>

      <div className="guide-layout grid grid-cols-1 lg:grid-cols-12 items-start">
        {/* Sticky Navigation Rail */}
        <aside className="guide-rail lg:col-span-4 lg:sticky lg:top-6 space-y-4">
          <div>
            <h2 className="t-h3 mb-2">On this page</h2>
            <nav aria-label="Page sections">
              <ul className="space-y-2.5 text-sm">
                <li>
                  <a href="#formulas" className="inline-link">
                    1. Memory and speed formulas
                  </a>
                </li>
                <li>
                  <a href="#setup-flow" className="inline-link">
                    2. Recommended setup flow
                  </a>
                </li>
                <li>
                  <a href="#runners" className="inline-link">
                    3. Runners, coding tools, and phone apps
                  </a>
                </li>
                <li>
                  <a href="#ollama-tweaks" className="inline-link">
                    4. Ollama context and memory tweaks
                  </a>
                </li>
                <li>
                  <a href="#troubleshooting" className="inline-link">
                    5. Slow-speed troubleshooting
                  </a>
                </li>
                <li>
                  <a href="#privacy" className="inline-link">
                    6. Privacy and data sources
                  </a>
                </li>
              </ul>
            </nav>
          </div>

          <hr className="bench-rule" />

          <div className="space-y-2">
            <p className="text-xs text-[var(--ink-muted)]">
              Ready to test your own hardware?
            </p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="btn-primary w-full">
              Open model checker
            </a>
          </div>
        </aside>

        {/* Main Content Column */}
        <div className="guide-sections lg:col-span-8 space-y-6">
          {/* 1. Formulas */}
          <section
            id="formulas"
            aria-labelledby="formulas-heading"
            className="guide-section space-y-4"
          >
            <h2 id="formulas-heading" className="t-h2">
              1. Memory and speed formulas
            </h2>

            <div className="space-y-3">
              {FORMULA_DOCS.map((doc) => (
                <div key={doc.title} className="bench-recessed p-4 space-y-1.5">
                  <h3 className="t-h3">{doc.title}</h3>
                  <p className="t-mono text-sm sm:text-base text-[var(--accent-text)] break-words">
                    {doc.equation}
                  </p>
                  <p className="text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
                    {doc.notes}
                  </p>
                </div>
              ))}
            </div>

            <div className="guide-example">
              <h3 className="t-h3 mb-2">
                Worked example: {exampleModel.tag} ({exampleModel.quant})
              </h3>
              <p className="text-sm sm:text-base leading-relaxed text-[var(--ink-muted)] mb-5">
                With {exampleModel.fileGB.toFixed(2)} GB weights,{" "}
                {exampleModel.layers} layers, {exampleModel.kvHeads} KV heads,
                and head dimension {exampleModel.headDim}, changing the context
                size changes the KV cache and can change the fit.
              </p>
              <div className="guide-memory-cases">
                <article
                  className="guide-memory-case"
                  aria-labelledby="example-4k-heading"
                >
                  <div className="guide-memory-case__heading">
                    <div>
                      <p className="guide-memory-case__label">Chat · 4K</p>
                      <h4 id="example-4k-heading">Fits, with little room</h4>
                    </div>
                    <span className="verdict-badge verdict-badge--tight">
                      Tight fit
                    </span>
                  </div>
                  <MemoryBar
                    weightsGB={exampleModel.fileGB}
                    kvCacheGB={example4k.kvCacheGB}
                    overheadGB={example4k.overheadGB}
                    usableMemoryGB={exampleUsableMemoryGB}
                    verdict="tight"
                  />
                </article>
                <article
                  className="guide-memory-case"
                  aria-labelledby="example-64k-heading"
                >
                  <div className="guide-memory-case__heading">
                    <div>
                      <p className="guide-memory-case__label">
                        Coding agent · 64K
                      </p>
                      <h4 id="example-64k-heading">KV cache spills to RAM</h4>
                    </div>
                    <span className="verdict-badge verdict-badge--partly_cpu">
                      Partly on CPU
                    </span>
                  </div>
                  <MemoryBar
                    weightsGB={exampleModel.fileGB}
                    kvCacheGB={example64k.kvCacheGB}
                    overheadGB={example64k.overheadGB}
                    usableMemoryGB={exampleUsableMemoryGB}
                    spareRamGB={exampleSpareRamGB}
                    verdict="partly_cpu"
                  />
                </article>
              </div>
              <p className="guide-memory-caption">
                Both bars use 12 GB usable GPU memory; the 64K example also
                assumes 32 GB spare system RAM. The vertical line marks the
                GPU memory ceiling.
              </p>
            </div>
          </section>

          {/* 2. Best Flow */}
          <section
            id="setup-flow"
            aria-labelledby="setup-flow-heading"
            className="guide-section space-y-4"
          >
            <h2 id="setup-flow-heading" className="t-h2">
              2. Recommended setup flow
            </h2>
            <ol className="space-y-3">
              {BEST_FLOW_STEPS.map((step) => (
                <li key={step.title} className="bench-recessed p-4 space-y-1">
                  <h3 className="t-h3">{step.title}</h3>
                  <p className="text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
                    {step.detail}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          {/* 3. Runners & Coding Tools */}
          <section
            id="runners"
            aria-labelledby="runners-heading"
            className="guide-section space-y-5"
          >
            <h2 id="runners-heading" className="t-h2">
              3. Runners, coding tools, and phone apps
            </h2>

            <div className="space-y-2.5">
              <h3 className="t-h3">Desktop runners</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {desktopRunners.map((runner) => (
                  <div key={runner.name} className="bench-recessed p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href={runner.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-link font-semibold text-sm"
                      >
                        {runner.name}
                      </a>
                    </div>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {runner.summary}
                    </p>
                    {runner.commandHint && (
                      <code className="block t-mono text-xs text-[var(--ink)] pt-1">
                        {runner.commandHint}
                      </code>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="t-h3">Local coding harnesses</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {codingRunners.map((runner) => (
                  <div key={runner.name} className="bench-recessed p-3.5 space-y-1.5">
                    <a
                      href={runner.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-link font-semibold text-sm"
                    >
                      {runner.name}
                    </a>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {runner.summary}
                    </p>
                    {runner.commandHint && (
                      <code className="block t-mono text-xs text-[var(--ink)] pt-1 break-all">
                        {runner.commandHint}
                      </code>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="t-h3">On-device phone apps</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {phoneRunners.map((runner) => (
                  <div key={runner.name} className="bench-recessed p-3.5 space-y-1.5">
                    <a
                      href={runner.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-link font-semibold text-sm"
                    >
                      {runner.name}
                    </a>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {runner.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 4. OLLAMA_* Tweaks Table */}
          <section
            id="ollama-tweaks"
            aria-labelledby="tweaks-heading"
            className="guide-section space-y-4"
          >
            <h2 id="tweaks-heading" className="t-h2">
              4. Ollama environment tweaks
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
              Set these environment variables before starting the Ollama server
              to reduce KV cache memory and keep long coding contexts intact.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] text-xs text-[var(--ink-subtle)] uppercase tracking-wider">
                    <th className="py-2.5 pr-3 font-medium">Variable</th>
                    <th className="py-2.5 px-3 font-medium">Recommended</th>
                    <th className="py-2.5 pl-3 font-medium">Effect</th>
                  </tr>
                </thead>
                <tbody>
                  {OLLAMA_TWEAKS.map((row) => (
                    <tr key={row.variable} className="border-b border-[var(--line)]">
                      <td className="py-3 pr-3 t-mono text-xs text-[var(--ink)] whitespace-nowrap">
                        {row.variable}
                      </td>
                      <td className="py-3 px-3 t-mono text-xs text-[var(--accent-text)] whitespace-nowrap">
                        {row.recommended}
                      </td>
                      <td className="py-3 pl-3 text-xs text-[var(--ink-muted)]">
                        {row.effect}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. Slow Troubleshooting */}
          <section
            id="troubleshooting"
            aria-labelledby="troubleshooting-heading"
            className="guide-section space-y-3"
          >
            <h2 id="troubleshooting-heading" className="t-h2">
              5. If a model runs slower than expected
            </h2>
            <ul className="list-disc pl-5 space-y-2 text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
              {SLOW_TROUBLESHOOTING.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>

          {/* 6. Privacy & Data */}
          <section
            id="privacy"
            aria-labelledby="privacy-heading"
            className="guide-section space-y-3"
          >
            <h2 id="privacy-heading" className="t-h2">
              6. Privacy and catalog sources
            </h2>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
              {site.privacyStatement}
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-[var(--ink-muted)]">
              {site.sharePrivacyNote}
            </p>
            <p className="t-mono text-xs text-[var(--ink-subtle)]">
              All {models.length} model tags, GPU entries, and Apple Silicon
              profiles were last checked on {site.dataCheckedDate}.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
