import type { SortBy } from "./rank";
import type {
  ConfidenceLevel,
  DeviceSpec,
  GpuDeviceEntry,
  UseCase,
} from "./schema";

export const SHARE_HASH_PREFIX = "#v1=";

export interface ShareState {
  device: DeviceSpec;
  useCase: UseCase;
  contextLength?: number;
  sortBy?: SortBy;
}

const VALID_USE_CASES = new Set<UseCase>(["chat", "coding", "vision"]);
const VALID_SORT_BY = new Set<SortBy>(["verdict", "speed", "params"]);
const VALID_CONFIDENCE = new Set<ConfidenceLevel>([
  "detected",
  "assumed",
  "user",
]);
const VALID_DEVICE_KINDS = new Set<DeviceSpec["kind"]>([
  "discrete_gpu",
  "apple_silicon",
  "cpu_only",
]);
const VALID_BACKENDS = new Set(["cuda", "rocm", "unknown"]);
const VALID_VENDORS = new Set(["nvidia", "amd", "unknown"]);
const VALID_FORM_FACTORS = new Set(["desktop", "laptop"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(obj: Record<string, unknown>, allowed: string[]): boolean {
  const allowedSet = new Set(allowed);
  return Object.keys(obj).every((key) => allowedSet.has(key));
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isPositiveInt(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0
  );
}

function isValidGpuEntry(value: unknown): value is GpuDeviceEntry {
  if (!isPlainObject(value)) {
    return false;
  }
  if (
    !hasOnlyKeys(value, [
      "id",
      "name",
      "memoryGB",
      "bandwidthGBs",
      "backend",
      "vendor",
      "formFactor",
    ])
  ) {
    return false;
  }

  if (value.id !== undefined && (typeof value.id !== "string" || !value.id)) {
    return false;
  }
  if (typeof value.name !== "string" || !value.name) {
    return false;
  }
  if (!isFiniteNonNegative(value.memoryGB)) {
    return false;
  }
  if (value.bandwidthGBs !== null && !isFinitePositive(value.bandwidthGBs)) {
    return false;
  }
  if (
    value.backend !== undefined &&
    (typeof value.backend !== "string" || !VALID_BACKENDS.has(value.backend))
  ) {
    return false;
  }
  if (
    value.vendor !== undefined &&
    (typeof value.vendor !== "string" || !VALID_VENDORS.has(value.vendor))
  ) {
    return false;
  }
  if (
    value.formFactor !== undefined &&
    (typeof value.formFactor !== "string" ||
      !VALID_FORM_FACTORS.has(value.formFactor))
  ) {
    return false;
  }

  return true;
}

function isValidConfidence(
  value: unknown,
): value is NonNullable<DeviceSpec["confidence"]> {
  if (!isPlainObject(value)) {
    return false;
  }
  if (!hasOnlyKeys(value, ["gpu", "ram", "bandwidth"])) {
    return false;
  }
  for (const key of ["gpu", "ram", "bandwidth"] as const) {
    const item = value[key];
    if (
      item !== undefined &&
      (typeof item !== "string" ||
        !VALID_CONFIDENCE.has(item as ConfidenceLevel))
    ) {
      return false;
    }
  }
  return true;
}

function isValidDeviceSpec(value: unknown): value is DeviceSpec {
  if (!isPlainObject(value)) {
    return false;
  }
  if (
    !hasOnlyKeys(value, [
      "kind",
      "gpus",
      "chipId",
      "chipName",
      "unifiedMemoryGB",
      "unifiedBandwidthGBs",
      "ramGB",
      "ramBandwidthGBs",
      "confidence",
    ])
  ) {
    return false;
  }

  if (
    typeof value.kind !== "string" ||
    !VALID_DEVICE_KINDS.has(value.kind as DeviceSpec["kind"])
  ) {
    return false;
  }
  if (
    value.gpus !== undefined &&
    (!Array.isArray(value.gpus) || !value.gpus.every(isValidGpuEntry))
  ) {
    return false;
  }
  if (
    value.chipId !== undefined &&
    (typeof value.chipId !== "string" || !value.chipId)
  ) {
    return false;
  }
  if (
    value.chipName !== undefined &&
    (typeof value.chipName !== "string" || !value.chipName)
  ) {
    return false;
  }
  if (
    value.unifiedMemoryGB !== undefined &&
    !isFiniteNonNegative(value.unifiedMemoryGB)
  ) {
    return false;
  }
  if (
    value.unifiedBandwidthGBs !== undefined &&
    value.unifiedBandwidthGBs !== null &&
    !isFinitePositive(value.unifiedBandwidthGBs)
  ) {
    return false;
  }
  if (
    value.ramGB !== undefined &&
    value.ramGB !== null &&
    !isFiniteNonNegative(value.ramGB)
  ) {
    return false;
  }
  if (
    value.ramBandwidthGBs !== undefined &&
    value.ramBandwidthGBs !== null &&
    !isFinitePositive(value.ramBandwidthGBs)
  ) {
    return false;
  }
  if (value.confidence !== undefined && !isValidConfidence(value.confidence)) {
    return false;
  }

  return true;
}

function validateSharePayload(value: unknown): ShareState | null {
  if (!isPlainObject(value)) {
    return null;
  }
  if (
    !hasOnlyKeys(value, ["device", "useCase", "contextLength", "sortBy"])
  ) {
    return null;
  }
  if (!isValidDeviceSpec(value.device)) {
    return null;
  }
  if (
    typeof value.useCase !== "string" ||
    !VALID_USE_CASES.has(value.useCase as UseCase)
  ) {
    return null;
  }
  if (
    value.contextLength !== undefined &&
    !isPositiveInt(value.contextLength)
  ) {
    return null;
  }
  if (
    value.sortBy !== undefined &&
    (typeof value.sortBy !== "string" ||
      !VALID_SORT_BY.has(value.sortBy as SortBy))
  ) {
    return null;
  }

  return {
    device: value.device,
    useCase: value.useCase as UseCase,
    ...(value.contextLength !== undefined
      ? { contextLength: value.contextLength }
      : {}),
    ...(value.sortBy !== undefined ? { sortBy: value.sortBy as SortBy } : {}),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(token: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) {
    return null;
  }
  const padded = token
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(token.length / 4) * 4, "=");

  try {
    if (typeof atob === "function") {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    return new Uint8Array(Buffer.from(padded, "base64"));
  } catch {
    return null;
  }
}

/**
 * Encodes device + filter state into a compact, client-only URL hash (`#v1=...`).
 */
export function encodeShareHash(state: ShareState): string {
  const payload: ShareState = {
    device: state.device,
    useCase: state.useCase,
    ...(state.contextLength != null ? { contextLength: state.contextLength } : {}),
    ...(state.sortBy != null ? { sortBy: state.sortBy } : {}),
  };

  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  return `${SHARE_HASH_PREFIX}${bytesToBase64Url(bytes)}`;
}

/**
 * Decodes a URL hash (or full URL containing `#v1=...`) back into `ShareState`.
 * Returns `null` for missing, unsupported, malformed, or invalid payloads.
 */
export function decodeShareHash(hashOrUrl: string): ShareState | null {
  if (!hashOrUrl || typeof hashOrUrl !== "string") {
    return null;
  }

  const hashIdx = hashOrUrl.indexOf("#");
  const fragment = hashIdx >= 0 ? hashOrUrl.slice(hashIdx) : `#${hashOrUrl}`;

  if (!fragment.startsWith(SHARE_HASH_PREFIX)) {
    return null;
  }

  const token = fragment.slice(SHARE_HASH_PREFIX.length).trim();
  if (!token) {
    return null;
  }

  const bytes = base64UrlToBytes(token);
  if (!bytes) {
    return null;
  }

  try {
    const json = new TextDecoder().decode(bytes);
    const parsedJson: unknown = JSON.parse(json);
    return validateSharePayload(parsedJson);
  } catch {
    return null;
  }
}
