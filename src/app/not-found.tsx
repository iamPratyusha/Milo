import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "404: Configuration out of range",
  description: "The requested model or hardware page does not exist.",
};

export default function NotFound() {
  return (
    <section
      className="bench-container py-12 md:py-20"
      aria-labelledby="not-found-title"
    >
      <div className="bench-panel p-6 md:p-10 max-w-2xl">
        <p className="t-mono text-xs uppercase tracking-wider text-[var(--bad-text)] mb-3">
          STATUS 404 : OUT OF RANGE
        </p>
        <h1 id="not-found-title" className="t-h1 mb-3">
          This hardware or model route was not found.
        </h1>
        <p className="text-[var(--ink-muted)] mb-6 max-w-[56ch]">
          The requested page does not match any verified model tag or hardware
          slug in our catalog. Return to the checker to evaluate your own
          machine locally.
        </p>

        <div className="mb-8" aria-hidden="true">
          <div className="flex justify-between text-xs t-mono text-[var(--ink-subtle)] mb-1.5">
            <span>0 GB</span>
            <span>Requested route: 0.0 / 0.0 GB</span>
          </div>
          <div className="mem-bar">
            <div className="mem-bar__track">
              <div
                className="mem-bar__seg mem-bar__seg--overflow"
                style={{ width: "100%" }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Static export: plain <a> avoids Next 16 RSC prefetch 404s and router JS overhead */}
          <a href="/" className="btn-primary">
            Open model checker
          </a>
          <a href="/how-it-works/" className="btn-secondary">
            Read how it works
          </a>
        </div>
      </div>
    </section>
  );
}
