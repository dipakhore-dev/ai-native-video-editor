import type { IntegrationStatusItem } from "../types/studio";

export interface IntegrationDisplayBadge {
  label: string;
  toneClass: string;
}

export function classifyIntegrationStatus(item: IntegrationStatusItem): IntegrationDisplayBadge {
  if (item.connected) {
    return { label: "Available", toneClass: "text-emerald-400" };
  }
  if (item.id === "objectStorage") {
    return { label: "Local IndexedDB Active", toneClass: "text-emerald-400" };
  }
  const providerLower = (item.provider || "").toLowerCase();
  const summaryLower = (item.summary || "").toLowerCase();

  if (
    item.id === "jobQueue" &&
    (providerLower.includes("sync") ||
      providerLower.includes("optional") ||
      summaryLower.includes("optional"))
  ) {
    return { label: "Optional (Sync Active)", toneClass: "text-zinc-300" };
  }
  if (
    providerLower.includes("disabled") ||
    providerLower.includes("free mode") ||
    item.id === "videoGeneration"
  ) {
    return { label: "Optional (Disabled)", toneClass: "text-zinc-400" };
  }
  if (
    providerLower.includes("unavailable") ||
    providerLower.includes("offline") ||
    summaryLower.includes("unavailable") ||
    summaryLower.includes("unreachable")
  ) {
    return { label: "Unavailable", toneClass: "text-rose-400" };
  }
  if (
    providerLower.includes("unconfigured") ||
    providerLower.includes("not configured") ||
    providerLower.includes("inactive") ||
    summaryLower.includes("not configured")
  ) {
    return { label: "Not Configured", toneClass: "text-amber-400" };
  }
  return { label: "Optional", toneClass: "text-zinc-300" };
}
