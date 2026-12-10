import { z } from "zod";

export const UseCaseSchema = z.enum(["chat", "coding", "vision"]);
export type UseCase = z.infer<typeof UseCaseSchema>;

export const FitVerdictSchema = z.enum([
  "runs_well",
  "tight",
  "partly_cpu",
  "wont_run",
]);
export type FitVerdict = z.infer<typeof FitVerdictSchema>;

export const ConfidenceLevelSchema = z.enum(["detected", "assumed", "user"]);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

const httpsUrlSchema = z
  .string()
  .url("sourceUrl must be a valid URL")
  .refine((value) => value.startsWith("https://"), {
    message: "sourceUrl must use https://",
  });

const checkedOnSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "checkedOn must be in YYYY-MM-DD format")
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "checkedOn must be a valid calendar date");

const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "id must be a lowercase kebab-case slug");

export const ModelRecordSchema = z
  .object({
    tag: z.string().min(1),
    family: z.string().min(1),
    paramsB: z.number().positive(),
    activeParamsB: z.number().positive(),
    quant: z.string().min(1),
    fileGB: z.number().positive(),
    layers: z.number().int().positive(),
    kvHeads: z.number().int().positive(),
    headDim: z.number().int().positive(),
    maxContext: z.number().int().positive(),
    useCases: z.array(UseCaseSchema).min(1),
    license: z.string().min(1),
    sourceUrl: httpsUrlSchema,
    checkedOn: checkedOnSchema,
    qualityTier: z.number().int().min(1).max(5).nullable(),
    qualityNote: z.string().nullable(),
    architectureNote: z.string().optional(),
  })
  .strict()
  .refine((record) => record.activeParamsB <= record.paramsB, {
    message: "activeParamsB cannot exceed paramsB",
    path: ["activeParamsB"],
  });

export type ModelRecord = z.infer<typeof ModelRecordSchema>;

export const GpuRecordSchema = z
  .object({
    id: slugSchema,
    name: z.string().min(1),
    aliases: z.array(z.string().min(1)),
    memoryGB: z.number().positive(),
    bandwidthGBs: z.number().positive(),
    backend: z.enum(["cuda", "rocm"]),
    formFactor: z.enum(["desktop", "laptop"]),
    vendor: z.enum(["nvidia", "amd"]),
    sourceUrl: httpsUrlSchema,
    checkedOn: checkedOnSchema,
  })
  .strict();

export type GpuRecord = z.infer<typeof GpuRecordSchema>;

export const ChipRecordSchema = z
  .object({
    id: slugSchema,
    name: z.string().min(1),
    aliases: z.array(z.string().min(1)),
    memoryOptionsGB: z.array(z.number().positive()).min(1),
    defaultMemoryGB: z.number().positive(),
    bandwidthGBs: z.number().positive(),
    backend: z.literal("metal"),
    vendor: z.literal("apple"),
    sourceUrl: httpsUrlSchema,
    checkedOn: checkedOnSchema,
  })
  .strict()
  .refine((chip) => chip.memoryOptionsGB.includes(chip.defaultMemoryGB), {
    message: "defaultMemoryGB must be listed in memoryOptionsGB",
    path: ["defaultMemoryGB"],
  });

export type ChipRecord = z.infer<typeof ChipRecordSchema>;

export const ModelsFileSchema = z.array(ModelRecordSchema);
export const GpusFileSchema = z.array(GpuRecordSchema);
export const ChipsFileSchema = z.array(ChipRecordSchema);

export type DeviceKind = "discrete_gpu" | "apple_silicon" | "cpu_only";

export interface GpuDeviceEntry {
  id?: string;
  name: string;
  memoryGB: number;
  bandwidthGBs: number | null;
  backend?: "cuda" | "rocm" | "unknown";
  vendor?: "nvidia" | "amd" | "unknown";
  formFactor?: "desktop" | "laptop";
}

export interface DeviceSpec {
  kind: DeviceKind;
  gpus?: GpuDeviceEntry[];
  chipId?: string;
  chipName?: string;
  unifiedMemoryGB?: number;
  unifiedBandwidthGBs?: number | null;
  ramGB?: number | null;
  ramBandwidthGBs?: number | null;
  confidence?: {
    gpu?: ConfidenceLevel;
    ram?: ConfidenceLevel;
    bandwidth?: ConfidenceLevel;
  };
}

export interface SpeedEstimate {
  lowToks: number;
  highToks: number;
  formatted: string;
  gbRead: number;
  isRoughEstimate: boolean;
}

export interface ModelEvaluation {
  model: ModelRecord;
  verdict: FitVerdict;
  contextLength: number;
  kvCacheGB: number;
  overheadGB: number;
  memoryNeededGB: number;
  usableMemoryGB: number;
  usableVramGB: number | null;
  spareRamGB: number | null;
  speed: SpeedEstimate | null;
  assumptions: string[];
  confidence: ConfidenceLevel;
}
