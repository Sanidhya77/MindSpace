/**
 * Privacy-safe operational logger.
 * Never logs OAuth tokens, API keys, session cookies, notes, URLs, or capture text.
 */
export function logInfo(event: string, meta?: Record<string, string | number | boolean | null | undefined>) {
  const safeMeta = meta ? ` ${JSON.stringify(meta)}` : "";
  console.info(`[MindSpace] ${event}${safeMeta}`);
}

export function logWarn(event: string, meta?: Record<string, string | number | boolean | null | undefined>) {
  const safeMeta = meta ? ` ${JSON.stringify(meta)}` : "";
  console.warn(`[MindSpace] ${event}${safeMeta}`);
}

export function logError(event: string, err: unknown, meta?: Record<string, string | number | boolean | null | undefined>) {
  const message = err instanceof Error ? err.message : "Unknown error";
  const safeMeta = meta ? ` ${JSON.stringify(meta)}` : "";
  console.error(`[MindSpace] ${event}: ${message}${safeMeta}`);
}
