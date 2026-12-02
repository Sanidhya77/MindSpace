import { getItemById, upsertItem } from "../db";
import { logError, logInfo } from "../logger";
import { loadOriginalFileBytes, syncMetadataToIndex } from "../storage";
import type { CaptureItem, UserAccount } from "../types";
import { GeminiAiProvider } from "./gemini";
import type { AiProvider } from "./types";

let activeProvider: AiProvider = new GeminiAiProvider();

export function getAiProvider(): AiProvider {
  return activeProvider;
}

/**
 * Allows swapping the AI provider (e.g. for custom models or automated tests).
 */
export function setAiProvider(provider: AiProvider) {
  activeProvider = provider;
}

export async function analyzeSavedItem(
  user: UserAccount,
  itemId: string
): Promise<CaptureItem | null> {
  const existing = getItemById(user.id, itemId);
  if (!existing) return null;

  if (!user.aiOptIn) {
    return upsertItem({
      ...existing,
      aiStatus: "disabled",
      aiError: null,
      updatedAt: new Date().toISOString(),
    });
  }

  const provider = getAiProvider();
  if (!provider.isConfigured()) {
    return upsertItem({
      ...existing,
      aiStatus: "failed",
      aiError: "AI key is not configured on the server (GEMINI_API_KEY missing).",
      updatedAt: new Date().toISOString(),
    });
  }

  // Only analyze after original is saved
  if (existing.status !== "saved") {
    return existing;
  }

  const pending = upsertItem({
    ...existing,
    aiStatus: "pending",
    aiError: null,
    updatedAt: new Date().toISOString(),
  });

  try {
    let imageData: { buffer: Buffer; mimeType: string } | null = null;
    if (pending.type === "image") {
      imageData = await loadOriginalFileBytes(user, pending);
    }

    const result = await provider.analyze(pending, imageData);

    // Merge tags without duplicates; keep user-entered title if non-generic, otherwise use AI title
    const mergedTags = Array.from(
      new Set([...pending.tags, ...result.suggestedTags])
    );

    const isDefaultTitle =
      !pending.title ||
      pending.title.startsWith("Screenshot ") ||
      pending.title.endsWith("· Link") ||
      pending.title === "Saved Note";

    let updated = upsertItem({
      ...pending,
      title: isDefaultTitle && result.suggestedTitle ? result.suggestedTitle : pending.title,
      tags: mergedTags,
      extractedText: result.extractedText,
      aiSummary: result.summary,
      aiStatus: "completed",
      aiError: null,
      updatedAt: new Date().toISOString(),
    });

    updated = await syncMetadataToIndex(user, updated);
    logInfo("ai.analysis.completed", {
      itemId: updated.id,
      userId: user.id,
      provider: provider.name,
    });
    return updated;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "AI analysis failed";
    logError("ai.analysis.failed", err, {
      itemId: pending.id,
      userId: user.id,
      provider: provider.name,
    });
    return upsertItem({
      ...pending,
      aiStatus: "failed",
      aiError: msg,
      updatedAt: new Date().toISOString(),
    });
  }
}
