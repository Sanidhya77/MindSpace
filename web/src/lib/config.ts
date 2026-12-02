import path from "node:path";
import type { PublicConfigInfo, StorageMode } from "./types";

export function getDataDir(): string {
  const configured = process.env.SAVELATER_DATA_DIR?.trim() || ".savelater-data";
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

export function isGoogleConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function getStorageMode(): StorageMode {
  if (process.env.SAVELATER_DEMO_MODE === "true") {
    return "demo";
  }
  if (isGoogleConfigured()) {
    return "google";
  }
  return "demo";
}

export function getAppUrl(fallbackOrigin?: string): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  if (fallbackOrigin) {
    return fallbackOrigin.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

export function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    "savelater-dev-only-secret-do-not-use-in-production"
  );
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

export function getPublicConfigInfo(): PublicConfigInfo {
  return {
    storageMode: getStorageMode(),
    googleConfigured: isGoogleConfigured(),
    geminiConfigured: isGeminiConfigured(),
    geminiModel: getGeminiModel(),
  };
}
