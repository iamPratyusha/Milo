# Design System: Milo (formerly Local Model Checker)

## Phase 0: Brief

- **Subject:** Milo, an instant, client-side hardware compatibility and speed estimator for running open-weight LLMs locally (Ollama, LM Studio, Jan, llama.cpp, PocketPal, and local coding harnesses).
- **Audience:** Developers, researchers, and everyday laptop/desktop owners who want a direct answer to "Which local AI models actually run well on my machine, and how fast?" without wading through VRAM spreadsheets.
- **Job of the site:** Show the working checker on the very first frame (orientation in under 3 seconds), explain why a model fits or overflows via calibrated memory math, and hand the user a one-click command to run it.
- **Language & tone:** Plain, honest, engineering-bench English. Sentence case. Zero marketing filler, zero em/en dashes in visible copy, zero fake metrics or invented benchmarks.
- **Hard constraints:**
  1. "The tool is the first screen." No blocking splash loader or intro curtain on `/`.
  2. No generic marketing gradient hero, glowing blobs, emoji icons, identical SaaS feature cards, chatbot bubble, or fake testimonials. The working checker sits on a flat, neutral canvas with hairline rules and no decorative gradients.
  3. Typography pairs `IBM Plex Sans` (UI and prose) and `IBM Plex Mono` (commands and readouts) with a restrained system-serif display face for page and section headings.
  4. Chromatic colors are limited to SolarSquare Solar Blue (`#2A66F2`) and Sun Yellow (`#FFC11F`) over warm paper (`#FBFAF7`), with green/amber/red reserved for fit verdicts. Neutral surfaces and readable foregrounds are white/black or tints derived from those anchors. Both themes share the same CSS custom-property token contract (`[data-theme="light"]` / `[data-theme="dark"]`).
  5. Keep the main-page JS bundle under 150 KB gzipped. GSAP is dynamically loaded only when a model's details are opened; there is no animation-library cost on initial load.
  6. Mobile-first responsive architecture (`360px -> 768px -> 1280px`), `>= 44px` primary touch targets, WCAG AA 4.5:1 contrast in both themes, visible `:focus-visible`, and full `prefers-reduced-motion` support.

---

## Phase 1: Concept Exploration (Three Territories)

### Concept A (Territory: Material of the Profession — Hardware Test Bench & Calibrated Memory Envelope)
- **Idea:** The checker is a precision hardware calibration bench where each model row plots exact weights, KV cache, and runtime overhead against your machine's memory ceiling as a graduated Memory Bar.
- **Anchor:** Local LLM viability is governed strictly by physical byte ceilings (VRAM or unified memory minus OS reserves) and memory bandwidth (GB/s divided by active weights read per token).
- **Layout rule:** Architectural bench header (device readout + one-command OS spec slot) anchored directly above a ruled calibration ledger of models; no decorative banner above the tool.
- **Motion verb:** Calibrate and lock (crisp `cubic-bezier(0.2, 0.7, 0.2, 1)` snap; segmented bar widths glide to new byte proportions on filter/hardware changes; buttons settle with a quiet surface shift and a crisp press).
- **Type voice:** `IBM Plex Sans` for UI and prose, `IBM Plex Mono` (`tabular-nums`) for commands and numerical readouts, and a system-serif display face for editorial headings.
- **Palette source:** Deep indigo (`#16115E`), indigo (`#3730AA`), and coral (`#FF653F`) over neutral light/dark surfaces with subtle palette-derived tints.
- **Comparison styling:** A ranked ledger with flat rows, one shared memory legend, and segmented memory bars; verdicts live in the badge and the bar's overflow state, never in a colored edge mark. Keep actions quiet and labels explicit.
- **Brand mark:** Rendered in grayscale so its supplied mint tint does not introduce a competing accent hue.
- **Signature moment:** The calibrated **Memory Bar** on every model row with segment tracks (weights, KV cache, 0.8 GB overhead, free space), tick marks, and a vertical capacity threshold line that changes among the three palette colors for fit states.
- **Screenshot frame:** The desktop ledger showing a detected RTX 4060 (8 GB) with Coding Agent (64K context) selected, where indigo and coral bars make comfortable, tight, and split-memory fits easy to distinguish.
- **Scores (O / F / Fe / P):** Originality 4 / Fit 5 / Feasibility 5 / Portability 1 (cannot be moved to another domain without losing its core visual object).

### Concept B (Territory: Process Metaphor — Preflight Weight & Balance Manifest)
- **Idea:** Like an aviation load sheet before takeoff, the page places your GPU's payload limit at the top and loads model weights, KV context fuel, and runtime reserve into each flight row.
- **Anchor:** Context length acts like fuel weight that expands until a model exceeds takeoff payload.
- **Layout rule:** Two-column manifest sheet with payload budget left and flight clearance list right.
- **Motion verb:** Weigh and clear.
- **Signature moment:** Context fuel slider tilting a balance beam per model.
- **Scores (O / F / Fe / P):** Originality 3 / Fit 4 / Feasibility 4 / Portability 2.

### Concept C (Territory: Formal System — Shared Gigabyte Ruler)
- **Idea:** The entire viewport shares one horizontal gigabyte scale from `0 GB` to `max(device, largest model)` pinned beneath the header so every model bar aligns vertically to the exact same physical gigabyte coordinate.
- **Anchor:** Comparing 4K chat vs 64K coding context vertically against one shared ruler makes KV cache explosion immediately legible.
- **Layout rule:** Fixed top ruler axis; every row projects down from that coordinate system.
- **Signature moment:** Scrubbing context length expands every KV segment in vertical lockstep across the viewport.
- **Scores (O / F / Fe / P):** Originality 4 / Fit 4 / Feasibility 3 / Portability 2 (breaks down when comparing 4 GB GPUs against 512 GB Mac Studios where small models shrink to 2px slivers).

### Selection
**Pick Concept A (Hardware Test Bench & Calibrated Memory Envelope).** It fits the physical memory mechanics with zero gimmickry, stays legible across 4 GB GPUs and 512 GB unified memory systems by normalizing each row's Memory Bar to the model/device envelope, scales cleanly to 360px phones, and carries through to `/how-it-works`, `/gpu/[slug]`, `/model/[slug]`, and `404`. From Concept C, we steal the clean graduated tick marks along each Memory Bar track.

### Concept Card
```text
Idea:        A precision hardware calibration bench that plots each model's weights, KV cache,
             and runtime overhead against your machine's real memory ceiling.
Metaphor:    Laboratory hardware spec sheet and oscilloscope capacity bench.
Signature:   The calibrated Memory Bar on every model row with graduated ticks, segmented fills
             (weights, KV cache, 0.8 GB overhead, free space), and a capacity limit marker.
Emotion:     Immediate clarity and engineering trust within 3 seconds, zero marketing noise.
Motion verb: Calibrate and lock (measured bar updates, clear button feedback, no idle motion).
Screenshot:  Desktop bench showing detected GPU hardware, active 64K coding filter, and a
             stacked ledger of Memory Bars using only the deep indigo, indigo, and coral palette.
```

---

## Phase 2: Art Direction System

### Palette (Light & Dark Tokens)
Both themes share the exact same CSS custom property names on `:root` / `[data-theme="light"]` and `[data-theme="dark"]`. Every foreground/background pair meets WCAG 2.1 AA (`>= 4.5:1` for text, `>= 3:1` for UI graphics).

| Role | Token | Light | Dark | Usage |
|---|---|---|---|---|
| Deep Indigo | `--palette-indigo-deep` | `#16115E` | `#16115E` | Primary ink, dark ground, logo tile |
| Indigo | `--palette-indigo` | `#3730AA` | `#3730AA` | Light-theme actions, links, focus, weights bar |
| Coral | `--palette-coral` | `#FF653F` | `#FF653F` | Warnings, KV cache, and overflow; never decoration |
| Ground | `--bg` | `#F6F6F9` | `#0F0D1E` | Flat page canvas, no gradient |
| Surface | `--surface` | `#FFFFFF` | `#17142A` | Rows, cards, and panels |
| Recessed Surface | `--surface-2` | `#F3F3F7` | `#1E1A33` | Inputs, command boxes, tracks |
| Primary Ink | `--ink` | `#16115E` | `#F4F2FB` | Headings and primary labels |
| Muted Ink | `--ink-muted` / `--ink-subtle` | `#514D6B` / `#6B6782` | `#BAB6CF` / `#9793AC` | Body copy and secondary labels |
| Accent | `--accent` / `--accent-text` | `#3730AA` | `#B3ADF7` | Primary actions and links |
| Verdicts | `--ok-*` / `--warn-*` / `--split-*` / `--bad-*` | Indigo / coral / deep indigo / coral tints | Muted indigo / coral / indigo / coral tints | Labeled fit states; color is not the sole signal |
| Bar Segments | `--bar-weights` / `--bar-kv` / `--bar-overhead` | `#2F2A86` / `#F4512B` / `#FFC4B2` | Light indigo / coral / light coral | Weights, KV cache, 0.8 GB overhead |
| Overflow | `--bar-overflow` | `#D13A14` | `#FF653F` | Hatched spill segment when the envelope is exceeded |

The two themes intentionally invert accent lightness: light mode uses saturated indigo fills with white ink, dark mode uses a light lavender fill with deep-indigo ink to preserve AA contrast without adding a fourth hue. Coral is reserved for warnings, KV/overflow data, and small confidence flags. `--page-gradient` is set to `none`; surfaces are flat.

### Typography (`src/app/fonts.ts`)
- **UI & Display:** `IBM Plex Sans` (`subsets: ['latin']`, weights `400`, `500`, `600`, CSS variable `--font-sans`).
- **Commands & Readouts:** `IBM Plex Mono` (`subsets: ['latin']`, weights `400`, `500`, CSS variable `--font-mono`). Applied strictly to CLI commands, model tags, GB/s, tok/s, and memory byte numbers with `font-variant-numeric: tabular-nums`.
- **Editorial Headings:** System serif stack (`Iowan Old Style`, `Palatino Linotype`, `Book Antiqua`, `Georgia`) for page and section titles.
- **Fluid Scale:**
  - `--t-h1`: `clamp(2.35rem, 1.7rem + 2.7vw, 3.45rem)` (leading `1.04`, tracking `-0.035em`)
  - `--t-h2`: `clamp(1.45rem, 1.2rem + 0.8vw, 1.85rem)` (leading `1.12`, tracking `-0.025em`)
  - `--t-h3`: `1.125rem` (leading `1.3`, tracking `-0.02em`)
  - `--t-body`: `1rem` (16px, leading `1.6`, measure `62ch`)
  - `--t-sm`: `0.875rem` (14px, leading `1.45`)
  - `--t-xs`: `0.75rem` (12px, leading `1.4`)

### Grid, Rhythm & Shape
- **Container:** `max-width: 1280px` centered with fluid outer gutter `--gutter: clamp(1rem, 3vw, 2rem)`.
- **Desktop Bench (`>= 1024px`):** 12-column architectural grid:
  - Top Utility Bar: Brand wordmark (left) + Navigation (`Checker`, `How it works`) + compact icon-only theme switch (44x44, accessible name `Switch to dark/light theme`).
  - Hardware Calibration Strip: one console with 7 cols detected/selected hardware spec (`SpecPanel`) + 5 cols optional terminal check (`PasteBox`), divided by a crisp 1px rule rather than nested cards.
  - Filter & Sort Control Bar: Inline horizontal controls on desktop; compact summary + `>= 44px` bottom-sheet trigger on `< 768px`.
  - Model Ledger: Full-width flat rows (desktop columns: Model + Verdict | Calibrated Memory Bar | Speed + Actions), one shared legend above the rows, and no filled header band.
  - Compact Setup Summary + Privacy/Issue Footer: Asymmetric 2-column composition (Setup flow + links to `/how-it-works` on left; privacy guarantee, data check date, and prefilled GitHub "Wrong estimate?" link on right).
- **Shape:** Crisp radii: `--radius-sm: 6px`, `--radius-md: 12px`, buttons and controls `8px`, icon button `10px`. Badges use 6px corners; panels stay flat, with no heavy shadows or gradient fills.

### Motion Language & Decision on Idle Motion
- **Easing:** `--ease-calibrate: cubic-bezier(0.2, 0.7, 0.2, 1)`
- **Durations:** `--dur-fast: 140ms` (hovers, focus), `--dur-med: 220ms` (Memory Bar segments, filter switches, drawers), `--dur-slow: 320ms` (modal/sheet entry).
- **Idle State Decision:** **Quiet bench at rest (`idleMotion: false` is intentional).** Because the first screen is a working technical specification tool ("no glowing blobs, no distracting motion, immediate orientation in <3s"), pixels do not drift or wobble when the user is reading numbers. Instead, life comes from tactile, high-craft interactive feedback:
  - `.btn-primary`: solid accent fill, no hover lift, and a crisp `:active` press (`scale(0.985)`).
  - `.btn-secondary` / `.btn-ghost` / `.btn-icon`: restrained surface and border change; the icon switch is a real 44x44 target.
  - `.nav-link`: accent text on hover/focus, persistent when `aria-current="page"`.
  - `.inline-link`: visible underline at rest that darkens to the accent on hover/focus.
  - `.row-surface`: flat ruled ledger row with a restrained surface change on hover or expansion, no colored edge mark.
  - `MemoryBar`: weights, KV cache, and overhead segments with one shared legend; compact rows read out free or spilled memory.
  - Model detail panels use dynamically loaded GSAP for a brief opacity/transform entrance; reduced-motion users see the panel at rest.
  - `.mem-bar__seg`: smooth width/transform transition when context length or hardware changes.
- **Reduced Motion:** Under `@media (prefers-reduced-motion: reduce)`, all transitions and keyframe animations drop to `0ms` / `none`, while color, fill, border, and underline state changes remain 100% visible.

---

## Composition Plan Across All Routes

### 1. `/` (Main Checker — First Screen IS the Tool)
```text
+-----------------------------------------------------------------------+
| Milo                            [Checker] [How it works] [icon]    |
+-----------------------------------------------------------------------+
| H1: Find the AI that fits your computer.                             |
| [Console: hardware spec zone | terminal exact-check zone]            |
+-----------------------------------------------------------------------+
| Use case: [Chat] [Coding agent] [Vision]   Context: [4K..128K]  Sort  |
+-----------------------------------------------------------------------+
| Compatible models N fit                  [shared memory legend]      |
| MODEL                MEMORY ENVELOPE               SPEED & ACTIONS   |
| gemma4:12b  Runs well| [====Weights====|==KV==|0.8|  Free  |] 42-67  |
|                     |                                              |
| qwen3.5:9b  Runs well| [===Weights===|===KV===|0.8| Free   |] 51-82  |
+-----------------------------------------------------------------------+
| Compact Setup Guide (Ollama / LM Studio / OpenCode -> /how-it-works)  |
| Privacy: Specs never leave your browser. [Share link] [Wrong estimate]|
+-----------------------------------------------------------------------+
```
**Mobile (`360px`):** Single-column bench stack. Header collapses to `Milo` + `How it works` + a 44px icon-only theme switch. `SpecPanel` sits first with one-tap `Edit specs` and an expandable terminal-check drawer (`PasteBox`). `Filters` render as a summary strip with a `>= 44px` `Filters` button opening a clean bottom sheet. Each `ModelRow` stacks: Title + Verdict Badge -> Full-width Memory Bar with a compact free/spill readout -> Speed + `Copy` (`44px` tall) + `Details` toggle.

### 2. `/how-it-works`
- Layout family: **Sticky narrative + structured specification tables.**
- Sections: (1) Memory & KV Cache math (`2 * layers * context * kvHeads * headDim * 2 / 1e9`), (2) Fit verdicts & reserves (1 GB VRAM, 4 GB RAM, 65%/75% Apple Silicon, 80% headroom), (3) Speed estimation & MoE active-parameter bandwidth formula, (4) Complete Local Setup Guide (Best flow, Desktop runners, Coding harnesses, Phone runners, `OLLAMA_*` environment tweaks table, Slow-speed troubleshooting), (5) Sources & privacy.

### 3. `/gpu/[slug]` (Static pre-rendered hardware profiles)
- Layout family: **Data / facts header + pre-filtered Model Ledger.**
- Static routes generated from `gpus.json` (45) + `chips.json` (19). Shows verified GPU/chip specs (memory, bandwidth, backend, source link), a pre-computed runnable model list with calibrated Memory Bars, and a direct CTA link (`/#...`) to open that exact hardware config in the interactive checker.

### 4. `/model/[slug]` (Static pre-rendered model spec sheets)
- Layout family: **Asymmetric spec pair + hardware compatibility matrix.**
- Static routes generated from all 20 models (`modelTagToSlug(tag)`). Shows file size, quantization, active/total params, layers, KV heads, head dim, max context, license, Ollama source link, `ollama run <tag>` copy button, and a compatibility matrix across reference hardware tiers (4 GB, 6 GB, 8 GB, 12 GB, 16 GB, 24 GB VRAM, 16 GB/36 GB/64 GB Apple Silicon).

### 5. `404` (`src/app/not-found.tsx`)
- Carries the calibration bench concept: `"404: Configuration out of range"` — formatted like an out-of-bounds memory readout with an explicit way back to `/` and `/how-it-works`.

---

## Genericness Test

"If I gave a similar prompt to a generic model, would it land here?"
1. *Generic landing:* Centered gradient hero saying "Discover the Power of Local AI" above 3 SaaS cards and a "Get Started" CTA pushing the tool below the fold. **Changed:** Zero marketing hero; the working checker bench and device spec bar sit immediately in the first viewport.
2. *Generic cards:* Rounded purple-blue cards with drop shadows and emoji icons. **Changed:** Flat neutral surfaces over a solid canvas, separated by hairlines with indigo and coral used only for action and warnings.
3. *Generic progress bars:* Plain single-color percentage bars. **Changed:** Segmented, physically calibrated Memory Bars displaying exact Weights, KV Cache, 0.8 GB Overhead, Free Space, and an explicit Capacity Threshold line.
4. *Generic hover:* Text color swap only or generic scale bounce. **Changed:** Quiet button feedback, drawn link underlines, and a clear current navigation state, all paired with `:focus-visible` and `prefers-reduced-motion` fallbacks.
