import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "playwright/test";

function attachErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

async function assertNoHorizontalOverflow(page: Page) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(dims.scrollWidth).toBeLessThanOrEqual(dims.innerWidth);
}

test.describe("Milo E2E", () => {
  test("uses the supplied rounded brand mark in the header and favicon on desktop and mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    const mark = page.locator(".brand-link__mark");
    await expect(mark).toBeVisible();
    await expect(page.getByRole("link", { name: "Milo" })).toBeVisible();
    await expect(page).toHaveTitle("Milo | Find the AI that fits your computer.");
    await expect(mark).toHaveAttribute("src", "/brand-mark.png");
    await expect(mark).toHaveJSProperty("naturalWidth", 360);
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
      "href",
      "/brand-mark.png",
    );
    expect(
      await mark.evaluate((image) =>
        Number.parseFloat(getComputedStyle(image).borderRadius),
      ),
    ).toBeGreaterThan(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(mark).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("initial render on / has zero console errors and zero overflow at 1280px and 360px", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Find the AI that fits your computer/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Local model checker", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /Compatible models/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page);
    const shareButton = page.getByRole("button", { name: "Share results" });
    const shareButtonBox = await shareButton.boundingBox();
    expect(shareButtonBox?.width).toBeLessThan(220);
    expect(shareButtonBox?.height).toBeGreaterThanOrEqual(44);
    await expect(shareButton.locator("svg")).toHaveCount(1);

    expect(errors).toEqual([]);
  });

  test("editing device specs updates ranked models live (GPU, Apple Silicon, CPU-only)", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto("/");

    // 1. Switch to Discrete GPU: NVIDIA GeForce RTX 4090 (24 GB)
    await page.getByRole("button", { name: "Edit specs" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit hardware specs" });
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Discrete GPU" }).click();
    await dialog.locator("#edit-gpu-preset").selectOption("nvidia-rtx-4090");
    await dialog.locator("#edit-sys-ram").fill("64");
    await dialog.getByRole("button", { name: "Apply hardware" }).click();

    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("heading", { name: /NVIDIA GeForce RTX 4090/i }),
    ).toBeVisible();
    await expect(page.getByText(/24\.0 GB VRAM/)).toBeVisible();
    await expect(page.locator("article.row-surface").first()).toBeVisible();
    const gpuCountText = await page
      .locator("#model-ledger-heading")
      .innerText();

    // 2. Switch to Apple Silicon: Apple M3 Pro (36 GB)
    await page.getByRole("button", { name: "Edit specs" }).click();
    await dialog.getByRole("button", { name: "Apple Silicon" }).click();
    await dialog.locator("#edit-apple-chip").selectOption("apple-m3-pro");
    await dialog.getByRole("button", { name: "36 GB" }).click();
    await dialog.getByRole("button", { name: "Apply hardware" }).click();

    await expect(
      page.getByRole("heading", { name: /Apple M3 Pro/i }),
    ).toBeVisible();
    await expect(page.getByText(/36\.0 GB unified memory/i)).toBeVisible();
    await expect(page.getByText(/65% unified cap/i)).toBeVisible();

    // 3. Switch to CPU-only: 16 GB RAM (tighter ceiling, fewer models)
    await page.getByRole("button", { name: "Edit specs" }).click();
    await dialog.getByRole("button", { name: "CPU only" }).click();
    await dialog.locator("#edit-cpu-ram").fill("16");
    await dialog.getByRole("button", { name: "Apply hardware" }).click();

    await expect(
      page.getByRole("heading", { name: /CPU \/ Integrated graphics/i }),
    ).toBeVisible();
    await expect(page.getByText(/System RAM: 16\.0 GB/)).toBeVisible();
    const cpuCountText = await page
      .locator("#model-ledger-heading")
      .innerText();
    expect(cpuCountText).not.toEqual(gpuCountText);

    expect(errors).toEqual([]);
  });

  test("paste mode parses Windows, macOS, Linux, missing VRAM, and shows error + example on invalid input", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto("/");

    const fixturesDir = path.resolve("tests/fixtures");
    const winFixture = fs.readFileSync(
      path.join(fixturesDir, "windows-dual-gpu.txt"),
      "utf8",
    );
    const macFixture = fs.readFileSync(
      path.join(fixturesDir, "macos-apple-silicon.txt"),
      "utf8",
    );
    const linuxFixture = fs.readFileSync(
      path.join(fixturesDir, "linux-nvidia-smi.txt"),
      "utf8",
    );
    const missingVramFixture = fs.readFileSync(
      path.join(fixturesDir, "missing-vram.txt"),
      "utf8",
    );

    const textarea = page.locator("#paste-spec-input");
    const applyBtn = page.getByRole("button", { name: "Parse and apply" });

    // Windows dual GPU fixture
    await textarea.fill(winFixture);
    await applyBtn.click();
    await expect(
      page.getByRole("heading", { name: /RTX 4060 Laptop GPU/i }),
    ).toBeVisible();

    // macOS Apple Silicon fixture
    await page
      .getByRole("group", { name: "Operating system command" })
      .getByRole("button", { name: "macOS" })
      .click();
    await textarea.fill(macFixture);
    await applyBtn.click();
    await expect(
      page.getByRole("heading", { name: /Apple M3 Pro/i }),
    ).toBeVisible();

    // Linux nvidia-smi fixture
    await page
      .getByRole("group", { name: "Operating system command" })
      .getByRole("button", { name: "Linux" })
      .click();
    await textarea.fill(linuxFixture);
    await applyBtn.click();
    await expect(
      page.getByRole("heading", { name: /NVIDIA GeForce RTX 4060/i }),
    ).toBeVisible();

    // Missing VRAM prompt
    await textarea.fill(missingVramFixture);
    await applyBtn.click();
    await expect(
      page.getByText(/VRAM could not be determined from the pasted text/i),
    ).toBeVisible();
    await page.locator("#paste-vram-gb-input").fill("12");
    await page.getByRole("button", { name: "Confirm VRAM and apply" }).click();
    await expect(page.getByText(/12\.0 GB VRAM/)).toBeVisible();

    // Invalid input -> error + example
    await textarea.fill("totally unrecognized hardware blob 12345");
    await applyBtn.click();
    const alert = page.locator("#paste-box-body [role='alert']");
    await expect(alert).toBeVisible();
    await expect(alert.getByText(/Example format:/i)).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("filtering by use case, context length (64K coding), and sorting updates rows", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.goto("/");

    // Give plenty of VRAM so all categories have rows
    await page.getByRole("button", { name: "Edit specs" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit hardware specs" });
    await dialog.getByRole("button", { name: "Discrete GPU" }).click();
    await dialog.locator("#edit-gpu-preset").selectOption("nvidia-rtx-4090");
    await dialog.locator("#edit-sys-ram").fill("64");
    await dialog.getByRole("button", { name: "Apply hardware" }).click();

    // Switch to Coding agent -> auto sets 64K context
    await page
      .getByRole("group", { name: "Use case" })
      .getByRole("button", { name: "Coding agent" })
      .click();
    await expect(page.locator("#filter-context-desktop")).toHaveText(/64K/);
    const firstRow = page.locator("article.row-surface").first();
    await expect(firstRow.getByText("64K ctx")).toBeVisible();
    const firstRowMem64k = await firstRow.innerText();

    // Change context to 128K -> recalculates memory fit
    await page.locator("#filter-context-desktop").click();
    await page.getByRole("option", { name: /128K/ }).click();
    await expect(firstRow.getByText("128K ctx")).toBeVisible();
    const firstRowMem128k = await firstRow.innerText();
    expect(firstRowMem128k).not.toEqual(firstRowMem64k);

    // Switch to Vision -> checks vision models
    await page
      .getByRole("group", { name: "Use case" })
      .getByRole("button", { name: "Vision" })
      .click();
    await expect(page.locator("#filter-context-desktop")).toHaveText(/4K/);
    await expect(page.getByText("gemma3:4b")).toBeVisible();

    // Sort by Largest model first vs Fastest first
    await page.locator("#filter-sort-desktop").click();
    await page.getByRole("option", { name: "Largest model first" }).click();
    const firstByParams = await page
      .locator("article.row-surface a")
      .first()
      .innerText();
    await page.locator("#filter-sort-desktop").click();
    await page.getByRole("option", { name: "Fastest first" }).click();
    const firstBySpeed = await page
      .locator("article.row-surface a")
      .first()
      .innerText();
    expect(firstByParams).not.toEqual(firstBySpeed);

    expect(errors).toEqual([]);
  });

  test("expanding model row details, copying command, and sharing/loading URL hash", async ({
    page,
    context,
  }) => {
    const errors = attachErrorCollector(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");

    // Set a known deterministic GPU
    await page.getByRole("button", { name: "Edit specs" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit hardware specs" });
    await dialog.getByRole("button", { name: "Discrete GPU" }).click();
    await dialog.locator("#edit-gpu-preset").selectOption("nvidia-rtx-4090");
    await dialog.locator("#edit-sys-ram").fill("64");
    await dialog.getByRole("button", { name: "Apply hardware" }).click();

    await page
      .getByRole("group", { name: "Use case" })
      .getByRole("button", { name: "Coding agent" })
      .click();
    await page.locator("#filter-sort-desktop").click();
    await page.getByRole("option", { name: "Fastest first" }).click();

    // Expand first model row
    const firstRow = page.locator("article.row-surface").first();
    await firstRow.getByRole("button", { name: /Details/i }).click();
    await expect(firstRow).toHaveAttribute("data-expanded", "true");
    await expect(
      firstRow.getByText(/Memory & speed breakdown/i),
    ).toBeVisible();
    await expect(firstRow.getByText(/Runtime overhead/i)).toBeVisible();
    await expect(
      firstRow.getByRole("link", { name: "Ollama source" }),
    ).toBeVisible();

    // Copy ollama run command
    await firstRow.getByRole("button", { name: /Copy command/i }).click();
    await expect(
      firstRow.getByRole("button", { name: /Copied/i }),
    ).toBeVisible();
    const copiedCmd = await page.evaluate(() =>
      navigator.clipboard.readText(),
    );
    expect(copiedCmd).toMatch(/^ollama run \S+/);

    // Copy share URL hash
    await page.getByRole("button", { name: "Share results" }).click();
    await expect(
      page.getByRole("button", { name: "Share link copied" }),
    ).toBeVisible();
    const copiedUrl = await page.evaluate(() =>
      navigator.clipboard.readText(),
    );
    expect(copiedUrl).toContain("#v1=");
    const hash = new URL(copiedUrl).hash;

    // Load shared URL hash in a fresh page
    const sharedPage = await context.newPage();
    const sharedErrors = attachErrorCollector(sharedPage);
    await sharedPage.goto(`/${hash}`);
    await expect(
      sharedPage.getByRole("heading", { name: /NVIDIA GeForce RTX 4090/i }),
    ).toBeVisible();
    await expect(
      sharedPage.getByText(
        /Loaded hardware profile and filters from share link/i,
      ),
    ).toBeVisible();
    await expect(sharedPage.locator("#filter-context-desktop")).toHaveText(
      /64K/,
    );
    await expect(sharedPage.locator("#filter-sort-desktop")).toHaveText(
      /Fastest first/,
    );
    await sharedPage.close();

    expect(errors).toEqual([]);
    expect(sharedErrors).toEqual([]);
  });

  test("theme toggle persists and 360px mobile bottom-sheet drawer + >=44px touch targets work", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/");
    await assertNoHorizontalOverflow(page);

    // Toggle theme and check persistence
    const initialTheme = await page.evaluate(() =>
      document.documentElement.getAttribute("data-theme"),
    );
    await page
      .getByRole("button", { name: /Switch to (dark|light) theme/i })
      .click();
    const toggledTheme = await page.evaluate(() =>
      document.documentElement.getAttribute("data-theme"),
    );
    expect(toggledTheme).not.toEqual(initialTheme);
    const storedTheme = await page.evaluate(() =>
      localStorage.getItem("lmc-theme"),
    );
    expect(storedTheme).toEqual(toggledTheme);

    await page.reload();
    const persistedTheme = await page.evaluate(() =>
      document.documentElement.getAttribute("data-theme"),
    );
    expect(persistedTheme).toEqual(toggledTheme);

    // Verify >=44px touch targets on visible interactive controls at 360px
    const smallTargets = await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll<HTMLElement>(
          "header a, header button, main button, main a, main select",
        ),
      );
      return els
        .filter((el) => {
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") {
            return false;
          }
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return false;
          // Exclude inline prose links inside paragraphs/tables
          if (el.classList.contains("inline-link")) return false;
          return rect.height < 44 || rect.width < 44;
        })
        .map((el) => ({
          text: (el.innerText || el.getAttribute("aria-label") || "").trim(),
          width: Math.round(el.getBoundingClientRect().width),
          height: Math.round(el.getBoundingClientRect().height),
        }));
    });
    expect(smallTargets).toEqual([]);

    // Open mobile bottom-sheet filter drawer
    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.locator("#mobile-filter-sheet");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: /Coding agent/i }).click();
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toBeHidden();
    await expect(page.getByText(/Coding agent \/ 64K/)).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("navigates across /how-it-works, /gpu/[slug], /model/[slug], and /nonexistent-404", async ({
    page,
  }) => {
    const errors = attachErrorCollector(page);

    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Primary navigation" })
      .getByRole("link", { name: "How it works" })
      .click();
    await expect(page).toHaveURL(/\/how-it-works\/?$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("cell", { name: /OLLAMA_CONTEXT_LENGTH/ }),
    ).toBeVisible();

    const gpuResp = await page.goto("/gpu/nvidia-rtx-4060");
    expect(gpuResp?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: /NVIDIA GeForce RTX 4060/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Open in interactive checker/i }),
    ).toBeVisible();

    const modelResp = await page.goto("/model/gemma4-12b");
    expect(modelResp?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1, name: /gemma4:12b/i }),
    ).toBeVisible();
    await expect(page.getByText(/ollama run gemma4:12b/)).toBeVisible();

    // All valid routes produced zero console/page errors
    expect(errors).toEqual([]);

    // Nonexistent route returns HTTP 404 and renders custom 404 page
    const notFoundResp = await page.goto("/nonexistent-404");
    expect(notFoundResp?.status()).toBe(404);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /This hardware or model route was not found/i,
      }),
    ).toBeVisible();
  });

  test("guide explains the estimate with worked memory bars", async ({
    page,
  }) => {
    await page.goto("/how-it-works");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "How the checker works",
      }),
    ).toBeVisible();
    await expect(page.locator(".guide-process > li")).toHaveCount(3);
    await expect(
      page.getByRole("heading", {
        level: 3,
        name: /Worked example: gemma4:12b/i,
      }),
    ).toBeVisible();

    const bars = page.getByRole("img", { name: /Memory bar:/ });
    await expect(bars).toHaveCount(2);
    await expect(
      page.getByRole("img", {
        name: /total 10\.4 GB of 12\.0 GB usable memory/,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", {
        name: /total 34\.0 GB exceeds 12\.0 GB usable memory/,
      }),
    ).toBeVisible();
  });

  test("model detail page copies its Ollama command and shows planned reference tiers", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/model/gemma4-12b");

    const copyButton = page.getByRole("button", { name: /Copy command/i });
    await copyButton.click();
    await expect(
      page.getByRole("button", { name: /Copied/i }),
    ).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe("ollama run gemma4:12b");

    const referenceProfiles = [
      "NVIDIA GeForce GTX 1650 \\(4 GB VRAM\\)",
      "NVIDIA GeForce RTX 4050 Laptop GPU \\(6 GB VRAM\\)",
      "NVIDIA GeForce RTX 4060 \\(8 GB VRAM\\)",
      "NVIDIA GeForce RTX 4070 \\(12 GB VRAM\\)",
      "NVIDIA GeForce RTX 4080 \\(16 GB VRAM\\)",
      "NVIDIA GeForce RTX 4090 \\(24 GB VRAM\\)",
      "Apple M4 \\(16 GB unified\\)",
      "Apple M4 Max \\(36 GB unified\\)",
      "Apple M1 Ultra \\(64 GB unified\\)",
    ];
    for (const profile of referenceProfiles) {
      await expect(
        page.getByRole("link", { name: new RegExp(`^${profile}$`) }),
      ).toBeVisible();
    }

    await page.getByRole("link", { name: /Apple M4 \(16 GB unified\)/ }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: /Apple M4/ }),
    ).toBeVisible();
  });

  test("guide and static detail pages fit phone, tablet, and desktop viewports", async ({
    page,
  }) => {
    const routes = [
      "/",
      "/how-it-works",
      "/gpu/nvidia-rtx-4060",
      "/gpu/apple-m4",
      "/model/gemma4-12b",
    ];

    for (const route of routes) {
      for (const width of [320, 360, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        await assertNoHorizontalOverflow(page);
      }
    }
  });

  test("axe-core accessibility check passes with zero serious/critical violations on / (light & dark) and /how-it-works", async ({
    page,
  }) => {
    // Home in light mode
    await page.goto("/");
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "light");
    });
    await page.waitForTimeout(350);
    const lightHome = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const lightSerious = lightHome.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(lightSerious).toEqual([]);

    // Home in dark mode (wait for 160ms theme transition to settle)
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
    });
    await page.waitForTimeout(350);
    const darkHome = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const darkSerious = darkHome.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(darkSerious).toEqual([]);

    // How it works page
    await page.goto("/how-it-works");
    const howItWorks = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const howSerious = howItWorks.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(howSerious).toEqual([]);

    for (const route of ["/gpu/nvidia-rtx-4060", "/model/gemma4-12b"]) {
      await page.goto(route);
      const detailPage = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      const detailSerious = detailPage.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      expect(detailSerious).toEqual([]);
    }
  });
});
