import { describe, expect, it } from "vitest";
import chipsData from "../src/data/chips.json";
import gpusData from "../src/data/gpus.json";
import { detectDevice, matchGpuOrChip } from "../src/lib/detect";
import { ChipsFileSchema, GpusFileSchema } from "../src/lib/schema";

const gpus = GpusFileSchema.parse(gpusData);
const chips = ChipsFileSchema.parse(chipsData);

describe("matchGpuOrChip pure matcher", () => {
  it("handles Safari hidden Apple GPU", () => {
    const res = matchGpuOrChip("Apple GPU", gpus, chips);
    expect(res.kind).toBe("apple_hidden");
    expect(res.gpu).toBeNull();
    expect(res.chip).toBeNull();
  });

  it("distinguishes RTX desktop vs laptop and Ti/VRAM variants", () => {
    const desktop4060 = matchGpuOrChip(
      "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      gpus,
      chips,
    );
    expect(desktop4060.kind).toBe("gpu");
    expect(desktop4060.gpu?.id).toBe("nvidia-rtx-4060");

    const laptop4060 = matchGpuOrChip(
      "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU (0x000028E0) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      gpus,
      chips,
    );
    expect(laptop4060.kind).toBe("gpu");
    expect(laptop4060.gpu?.id).toBe("nvidia-rtx-4060-laptop");

    const ti16 = matchGpuOrChip("NVIDIA GeForce RTX 4060 Ti", gpus, chips, {
      memoryGB: 16,
    });
    expect(ti16.gpu?.id).toBe("nvidia-rtx-4060-ti-16gb");

    const ti8 = matchGpuOrChip("NVIDIA GeForce RTX 4060 Ti", gpus, chips, {
      memoryGB: 8,
    });
    expect(ti8.gpu?.id).toBe("nvidia-rtx-4060-ti-8gb");
  });

  it("matches AMD RX cards and distinguishes XTX vs XT", () => {
    const xtx = matchGpuOrChip(
      "ANGLE (AMD, AMD Radeon RX 7900 XTX Direct3D11 vs_5_0 ps_5_0, D3D11)",
      gpus,
      chips,
    );
    expect(xtx.kind).toBe("gpu");
    expect(xtx.gpu?.id).toBe("amd-rx-7900-xtx");

    const rx6800xt = matchGpuOrChip("AMD Radeon(TM) RX 6800 XT", gpus, chips);
    expect(rx6800xt.kind).toBe("gpu");
    expect(rx6800xt.gpu?.id).toBe("amd-rx-6800-xt");
  });

  it("matches Apple M1-M5 variants without prefix collisions", () => {
    expect(matchGpuOrChip("Apple M1", gpus, chips).chip?.id).toBe("apple-m1");
    expect(matchGpuOrChip("Apple M2 Max", gpus, chips).chip?.id).toBe("apple-m2-max");
    expect(
      matchGpuOrChip(
        "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)",
        gpus,
        chips,
      ).chip?.id,
    ).toBe("apple-m3-pro");
    expect(matchGpuOrChip("Apple M4 Max", gpus, chips).chip?.id).toBe("apple-m4-max");
    expect(matchGpuOrChip("Apple M5 Ultra", gpus, chips).chip?.id).toBe("apple-m5-ultra");
  });

  it("detects integrated and software renderers separately from unknown GPUs", () => {
    const intel = matchGpuOrChip(
      "ANGLE (Intel, Intel(R) UHD Graphics 770 Direct3D11 vs_5_0 ps_5_0, D3D11)",
      gpus,
      chips,
    );
    expect(intel.kind).toBe("integrated_or_software");

    const mesaIntel = matchGpuOrChip(
      "Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2)",
      gpus,
      chips,
    );
    expect(mesaIntel.kind).toBe("integrated_or_software");

    const swift = matchGpuOrChip("Google SwiftShader", gpus, chips);
    expect(swift.kind).toBe("integrated_or_software");

    const unknown = matchGpuOrChip("Custom Exotic GPU 9000", gpus, chips);
    expect(unknown.kind).toBe("unknown");
  });
});

describe("detectDevice browser simulation", () => {
  it("detects Windows desktop discrete GPU with Chromium deviceMemory", () => {
    const res = detectDevice(gpus, chips, {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      platform: "Win32",
      deviceMemory: 16,
      hardwareConcurrency: 16,
      webglRenderer:
        "ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    });

    expect(res.os).toBe("windows");
    expect(res.formFactor).toBe("desktop");
    expect(res.matchedKind).toBe("gpu");
    expect(res.matchedId).toBe("nvidia-rtx-4060");
    expect(res.device.kind).toBe("discrete_gpu");
    expect(res.device.ramGB).toBe(16);
    expect(res.device.confidence).toEqual({
      gpu: "detected",
      ram: "detected",
      bandwidth: "detected",
    });
    expect(res.notes.some((n) => n.includes("deviceMemory"))).toBe(true);
    expect(res.needsConfirmation).toBe(false);
  });

  it("handles Safari on macOS hiding Apple chip and RAM", () => {
    const res = detectDevice(gpus, chips, {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
      platform: "MacIntel",
      webglRenderer: "Apple GPU",
    });

    expect(res.os).toBe("macos");
    expect(res.formFactor).toBe("desktop");
    expect(res.matchedKind).toBe("apple_hidden");
    expect(res.device.kind).toBe("apple_silicon");
    expect(res.device.confidence?.gpu).toBe("assumed");
    expect(res.device.confidence?.ram).toBe("assumed");
    expect(res.needsConfirmation).toBe(true);
  });

  it("handles Apple M3 Pro when browser deviceMemory is capped below valid options", () => {
    const res = detectDevice(gpus, chips, {
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
      platform: "MacIntel",
      deviceMemory: 8,
      webglRenderer:
        "ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)",
    });

    // M3 Pro only exists in 18 GB and 36 GB, so browser-capped 8 GB is ignored in favor of defaultMemoryGB
    expect(res.matchedKind).toBe("chip");
    expect(res.device.kind).toBe("apple_silicon");
    expect(res.device.unifiedMemoryGB).toBe(18);
    expect(res.device.confidence?.ram).toBe("assumed");
    expect(res.needsConfirmation).toBe(true);
  });

  it("detects Android mobile formFactor and Linux Firefox unknown RAM", () => {
    const android = detectDevice(gpus, chips, {
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
      userAgentDataPlatform: "Android",
      userAgentDataMobile: true,
      deviceMemory: 8,
      webglRenderer: "Adreno (TM) 740",
    });
    expect(android.os).toBe("mobile");
    expect(android.formFactor).toBe("mobile");
    expect(android.matchedKind).toBe("integrated_or_software");
    expect(android.device.kind).toBe("cpu_only");

    const linuxFf = detectDevice(gpus, chips, {
      userAgent:
        "Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
      platform: "Linux x86_64",
      webglRenderer: "NVIDIA GeForce RTX 3090/PCIe/SSE2",
    });
    expect(linuxFf.os).toBe("linux");
    expect(linuxFf.device.kind).toBe("discrete_gpu");
    expect(linuxFf.device.ramGB).toBeNull();
    expect(linuxFf.device.confidence?.ram).toBe("assumed");
  });

  it("handles missing WebGL gracefully without throwing", () => {
    const res = detectDevice(gpus, chips, {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      platform: "Win32",
      webglRenderer: null,
    });
    expect(res.matchedKind).toBe("unknown");
    expect(res.device.kind).toBe("cpu_only");
    expect(res.needsConfirmation).toBe(true);
  });
});
