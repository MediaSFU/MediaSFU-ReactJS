/**
 * Video quality tiers, spelled the way the MediaSFU server expects them.
 *
 * The server checks `targetResolution` and `targetResolutionHost` case by case and
 * accepts only "QnHD", "sd", "hd", "fhd" and "qhd". Any other spelling, "qnhd"
 * included, makes room creation fail. Match tiers in any case on the client, but
 * always send these exact strings.
 */
export type VideoQuality = "QnHD" | "sd" | "hd" | "fhd" | "qhd";

/** Lowest to highest. */
export const VIDEO_QUALITY_ORDER: readonly VideoQuality[] = ["QnHD", "sd", "hd", "fhd", "qhd"];

const BY_LOWER: Record<string, VideoQuality> = {
  qnhd: "QnHD",
  sd: "sd",
  hd: "hd",
  fhd: "fhd",
  qhd: "qhd",
};

/**
 * Returns the server spelling of a quality tier given in any case, or undefined
 * when the value is not a known tier.
 *
 * @example
 * normalizeVideoQuality("qnhd"); // "QnHD"
 * normalizeVideoQuality("HD");   // "hd"
 * normalizeVideoQuality("4k");   // undefined
 */
export const normalizeVideoQuality = (value: unknown): VideoQuality | undefined => {
  if (typeof value !== "string") return undefined;
  return BY_LOWER[value.trim().toLowerCase()];
};

/** Position of a tier in VIDEO_QUALITY_ORDER (any case), or -1 when unknown. */
export const videoQualityRank = (value: unknown): number => {
  const tier = normalizeVideoQuality(value);
  return tier ? VIDEO_QUALITY_ORDER.indexOf(tier) : -1;
};

/**
 * Copy of room params with targetResolution and targetResolutionHost in the
 * server's spelling. Unknown values are left as they are.
 */
export const withServerVideoQualities = <T extends object>(params: T): T => {
  if (!params || typeof params !== "object") return params;
  const next: Record<string, any> = { ...(params as Record<string, any>) };
  for (const key of ["targetResolution", "targetResolutionHost"]) {
    const tier = normalizeVideoQuality(next[key]);
    if (tier) next[key] = tier;
  }
  return next as T;
};
