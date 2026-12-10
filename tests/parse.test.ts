import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import chipsData from "../src/data/chips.json";
import gpusData from "../src/data/gpus.json";
import { parseHardwareSpec } from "../src/lib/parse";
import { ChipsFileSchema, GpusFileSchema } from "../src/lib/schema";

const gpus = GpusFileSchema.parse(gpusData);
const chips = ChipsFileSchema.parse(chipsData);

function readFixture(name: string): string {
  return readFileSync(
    resolve(process.cwd(), "tests/fixtures", name),
    "utf-8",
  );
}

describe("parseHardwareSpec fixtures", () => {
  it("parses Windows dual GPU PowerShell output and ignores AdapterRAM 4 GB cap", () => {
    const res = parseHardwareSpec(
      readFixture("windows-dual-gpu.txt"),
      gpus,
      chips,
    );

    expect(res.ok).toBe(true);
    expect(res.osHint).toBe("windows");
    expect(res.device?.kind).toBe("discrete_gpu");
    expect(res.device?.gpus).toHaveLength(1);
    expect(res.device?.gpus?.[0].id).toBe("nvidia-rtx-4060-laptop");
    expect(res.device?.gpus?.[0].memoryGB).toBe(8);
    expect(res.device?.gpus?.[0].bandwidthGBs).toBe(256);
    expect(res.device?.ramGB).toBe(16);
    expect(res.needsVramInput).toBe(false);
    expect(res.warnings.some((w) => w.includes("AdapterRAM"))).toBe(true);
    expect(res.warnings.some((w) => w.includes("integrated"))).toBe(true);
  });

  it("parses macOS Apple Silicon M3 Pro with sysctl hw.memsize", () => {
    const res = parseHardwareSpec(
      readFixture("macos-apple-silicon.txt"),
      gpus,
      chips,
    );

    expect(res.ok).toBe(true);
    expect(res.osHint).toBe("macos");
    expect(res.matchedChip?.id).toBe("apple-m3-pro");
    expect(res.device?.kind).toBe("apple_silicon");
    expect(res.device?.unifiedMemoryGB).toBe(36);
    expect(res.device?.unifiedBandwidthGBs).toBe(150);
  });

  it("parses macOS Intel/discrete GPU with VRAM and Memory", () => {
    const res = parseHardwareSpec(
      readFixture("macos-intel-discrete.txt"),
      gpus,
      chips,
    );

    expect(res.ok).toBe(true);
    expect(res.osHint).toBe("macos");
    expect(res.device?.kind).toBe("discrete_gpu");
    expect(res.device?.gpus?.[0].id).toBe("amd-rx-6800-xt");
    expect(res.device?.gpus?.[0].memoryGB).toBe(16);
    expect(res.device?.gpus?.[0].bandwidthGBs).toBe(512);
    expect(res.device?.ramGB).toBe(32);
  });

  it("parses Linux nvidia-smi MiB + /proc/meminfo MemTotal", () => {
    const res = parseHardwareSpec(
      readFixture("linux-nvidia-smi.txt"),
      gpus,
      chips,
    );

    expect(res.ok).toBe(true);
    expect(res.osHint).toBe("linux");
    expect(res.device?.kind).toBe("discrete_gpu");
    expect(res.device?.gpus?.[0].id).toBe("nvidia-rtx-4060");
    expect(res.device?.gpus?.[0].memoryGB).toBe(8);
    expect(res.device?.gpus?.[0].bandwidthGBs).toBe(272);
    expect(res.device?.ramGB).toBeCloseTo(31.35, 1);
  });

  it("parses Linux AMD lspci + VRAM_BYTES", () => {
    const res = parseHardwareSpec(
      readFixture("linux-amd-vram-bytes.txt"),
      gpus,
      chips,
    );

    expect(res.ok).toBe(true);
    expect(res.osHint).toBe("linux");
    expect(res.device?.kind).toBe("discrete_gpu");
    expect(res.device?.gpus?.[0].id).toBe("amd-rx-7900-xtx");
    expect(res.device?.gpus?.[0].memoryGB).toBe(24);
    expect(res.device?.gpus?.[0].bandwidthGBs).toBe(960);
    expect(res.device?.ramGB).toBe(64);
  });

  it("parses multi-GPU 2x RTX 3090 nvidia-smi output", () => {
    const res = parseHardwareSpec(
      readFixture("linux-multi-3090.txt"),
      gpus,
      chips,
    );

    expect(res.ok).toBe(true);
    expect(res.device?.kind).toBe("discrete_gpu");
    expect(res.device?.gpus).toHaveLength(2);
    expect(res.device?.gpus?.[0].id).toBe("nvidia-rtx-3090");
    expect(res.device?.gpus?.[1].id).toBe("nvidia-rtx-3090");
    expect(res.device?.gpus?.[0].memoryGB).toBe(24);
    expect(res.device?.ramGB).toBe(64);
  });

  it("prompts for GPU/VRAM when unknown GPU hits 4 GB AdapterRAM cap", () => {
    const res = parseHardwareSpec(
      readFixture("missing-vram.txt"),
      gpus,
      chips,
    );

    expect(res.ok).toBe(true);
    expect(res.needsVramInput).toBe(true);
    expect(res.gpus[0].adapterRamCapped).toBe(true);
    expect(res.warnings.some((w) => w.toLowerCase().includes("vram"))).toBe(
      true,
    );
  });

  it("returns clear error + example on garbage or empty input", () => {
    const garbage = parseHardwareSpec(
      readFixture("garbage-input.txt"),
      gpus,
      chips,
    );
    expect(garbage.ok).toBe(false);
    expect(garbage.device).toBeNull();
    expect(garbage.error).toBeTruthy();
    expect(garbage.example).toContain("VRAM_GB");

    const empty = parseHardwareSpec("   \n  ", gpus, chips);
    expect(empty.ok).toBe(false);
    expect(empty.error).toBeTruthy();
    expect(empty.example).toBeTruthy();
  });
});

describe("parseHardwareSpec additional formats", () => {
  it("handles GiB, GB, MB units and explicit RAM_BYTES", () => {
    const input = `
GPU: NVIDIA GeForce RTX 4060 Ti
VRAM: 16 GiB
RAM_BYTES: 34359738368
`;
    const res = parseHardwareSpec(input, gpus, chips);
    expect(res.ok).toBe(true);
    expect(res.device?.gpus?.[0].id).toBe("nvidia-rtx-4060-ti-16gb");
    expect(res.device?.gpus?.[0].memoryGB).toBe(16);
    expect(res.device?.ramGB).toBe(32);
  });

  it("handles integrated-only GPU as cpu_only", () => {
    const input = `
00:02.0 VGA compatible controller: Intel Corporation Alder Lake-P GT2 [Iris Xe Graphics] (rev 0c)
RAM_GB: 16
`;
    const res = parseHardwareSpec(input, gpus, chips);
    expect(res.ok).toBe(true);
    expect(res.device?.kind).toBe("cpu_only");
    expect(res.device?.ramGB).toBe(16);
    expect(res.warnings.some((w) => w.toLowerCase().includes("integrated"))).toBe(
      true,
    );
  });

  it("fills VRAM from catalog when lspci has known GPU without VRAM line", () => {
    const input = `
01:00.0 VGA compatible controller: NVIDIA Corporation AD107 [GeForce RTX 4060] (rev a1)
RAM_GB: 32
`;
    const res = parseHardwareSpec(input, gpus, chips);
    expect(res.ok).toBe(true);
    expect(res.needsVramInput).toBe(false);
    expect(res.device?.gpus?.[0].id).toBe("nvidia-rtx-4060");
    expect(res.device?.gpus?.[0].memoryGB).toBe(8);
  });
});
