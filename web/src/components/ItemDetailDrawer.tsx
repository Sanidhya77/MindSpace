"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from "lucide-react";
import type { CaptureItem } from "@/lib/types";

interface ItemDetailDrawerProps {
  item: CaptureItem | null;
  aiOptIn: boolean;
  geminiConfigured: boolean;
  onClose: () => void;
  onUpdated: (item: CaptureItem) => void;
  onDeleted: (id: string) => void;
  onNotify?: (message: string) => void;
}

export function ItemDetailDrawer({
  item,
  aiOptIn,
  geminiConfigured,
  onClose,
  onUpdated,
  onDeleted,
  onNotify,
}: ItemDetailDrawerProps) {
  const [title, setTitle] = useState("");
  const [userNote, setUserNote] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (item) {
      setTitle(item.title);
      setUserNote(item.userNote);
      setTagsText(item.tags.join(", "));
      setFeedback(null);
      setZoomed(false);
    }
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (zoomed) {
          setZoomed(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, zoomed, onClose]);

  if (!item) return null;

  const handleCopy = async (text: string, label: string) => {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedField(label);
    onNotify?.(label === "url" ? "Link copied" : "Text copied");
    setTimeout(() => setCopiedField(null), 1600);
  };

  const handleSaveEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          userNote,
          tags: tagsText,
        }),
      });
      const data = (await res.json()) as { item?: CaptureItem; error?: string };
      if (!res.ok || !data.item) {
        setFeedback(data.error || "Could not save changes.");
      } else {
        onUpdated(data.item);
        setFeedback("Saved changes.");
        onNotify?.("Saved changes");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRetrySync = async () => {
    setRetrying(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/items/${item.id}/retry`, {
        method: "POST",
      });
      const data = (await res.json()) as { item?: CaptureItem; error?: string };
      if (data.item) onUpdated(data.item);
      if (!res.ok) {
        setFeedback(data.error || "Retry failed.");
      } else {
        setFeedback("Sync completed.");
      }
    } finally {
      setRetrying(false);
    }
  };

  const handleAnalyze = async () => {
    setAnalyzing(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/items/${item.id}/analyze`, {
        method: "POST",
      });
      const data = (await res.json()) as { item?: CaptureItem; error?: string };
      if (data.item) onUpdated(data.item);
      if (!res.ok) {
        setFeedback(data.error || "Analysis failed.");
      } else {
        setFeedback("AI analysis updated.");
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
      if (res.ok) {
        onDeleted(item.id);
        onNotify?.("Capture deleted");
        onClose();
      } else {
        setFeedback("Could not delete capture.");
      }
    } finally {
      setDeleting(false);
    }
  };

  const originalHref =
    item.type === "image"
      ? item.storageMode === "google" && item.driveWebViewLink
        ? item.driveWebViewLink
        : `/api/items/${item.id}/file`
      : item.sourceUrl || null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-[var(--backdrop-scrim)] backdrop-blur-[1px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-item-title"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex h-full w-full flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] sm:max-w-2xl"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3.5 sm:px-5">
            <div className="min-w-0">
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                {item.type} · {item.id.slice(0, 8)}
              </p>
              <h2
                id="drawer-item-title"
                className="truncate text-base font-semibold text-[var(--ink-primary)]"
              >
                {item.title || "Untitled capture"}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              aria-label="Close item details"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {item.status !== "saved" && (
              <div className="flex flex-col gap-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3.5 text-xs text-[var(--ink-primary)] sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn-fg)]" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      {item.status === "partial_drive_only"
                        ? "Original uploaded — index write needs retry"
                        : "Save incomplete — recoverable without duplicates"}
                    </p>
                    {item.lastError && (
                      <p className="mt-0.5 text-[var(--ink-secondary)]">{item.lastError}</p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRetrySync}
                  disabled={retrying}
                  className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-vermilion)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-60"
                >
                  {retrying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Retry
                </button>
              </div>
            )}

            {item.type === "image" && (
              <div className="relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2">
                <button
                  type="button"
                  onClick={() => setZoomed(true)}
                  aria-label="Zoom screenshot"
                  className="group relative block w-full overflow-hidden rounded-xl bg-[var(--bg-subtle)]/40 text-left focus-visible:outline-2 focus-visible:outline-[var(--accent-vermilion)]"
                >
                  <img
                    src={`/api/items/${item.id}/file`}
                    alt={item.title || "Captured screenshot"}
                    className="max-h-[46dvh] w-full rounded-xl object-contain transition-transform duration-200 group-hover:scale-[1.01]"
                  />
                  <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)]/90 px-2.5 py-1 font-mono-tech text-[11px] font-medium text-[var(--ink-primary)] shadow-sm backdrop-blur-xs">
                    <ZoomIn className="h-3.5 w-3.5 text-[var(--accent-vermilion)]" aria-hidden="true" />
                    Zoom
                  </span>
                </button>
              </div>
            )}

            {/* Action bar */}
            <div className="flex flex-wrap gap-2">
              {originalHref && (
                <a
                  href={originalHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.type === "image"
                    ? item.storageMode === "google"
                      ? "Open original in Google Drive"
                      : "Open original image"
                    : "Open link"}
                </a>
              )}

              {item.sourceUrl && (
                <button
                  type="button"
                  onClick={() => handleCopy(item.sourceUrl, "url")}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  {copiedField === "url" ? (
                    <Check className="h-3.5 w-3.5 text-[var(--status-ok-fg)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                  )}
                  {copiedField === "url" ? "Link copied" : "Copy link"}
                </button>
              )}

              {(item.rawText || item.userNote) && (
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(item.rawText || item.userNote, "text")
                  }
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  {copiedField === "text" ? (
                    <Check className="h-3.5 w-3.5 text-[var(--status-ok-fg)]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                  )}
                  {copiedField === "text" ? "Text copied" : "Copy text"}
                </button>
              )}
            </div>

            {(item.sourceUrl || item.rawText) && (
              <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
                {item.sourceUrl && (
                  <div>
                    <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                      Source URL
                    </p>
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="wrap-anywhere mt-1 block text-xs font-medium text-[var(--accent-vermilion)] hover:underline"
                    >
                      {item.sourceUrl}
                    </a>
                  </div>
                )}
                {item.rawText && item.rawText !== item.sourceUrl && (
                  <div>
                    <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                      Captured text
                    </p>
                    <p className="wrap-anywhere mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[var(--ink-primary)]">
                      {item.rawText}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Editable metadata */}
            <form
              onSubmit={handleSaveEdits}
              className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4"
            >
              <div>
                <label
                  htmlFor="drawer-title-input"
                  className="block font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]"
                >
                  Title
                </label>
                <input
                  id="drawer-title-input"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-sm text-[var(--ink-primary)] focus:border-[var(--accent-vermilion)] focus:bg-[var(--bg-surface)]"
                />
              </div>

              <div>
                <label
                  htmlFor="drawer-note-input"
                  className="block font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]"
                >
                  Note
                </label>
                <textarea
                  id="drawer-note-input"
                  rows={3}
                  value={userNote}
                  onChange={(e) => setUserNote(e.target.value)}
                  placeholder="Add context so this is easy to find later..."
                  className="mt-1 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-sm text-[var(--ink-primary)] focus:border-[var(--accent-vermilion)] focus:bg-[var(--bg-surface)]"
                />
              </div>

              <div>
                <label
                  htmlFor="drawer-tags-input"
                  className="block font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]"
                >
                  Tags (comma separated)
                </label>
                <input
                  id="drawer-tags-input"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="travel, instagram, gear"
                  className="mt-1 min-h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-sm text-[var(--ink-primary)] focus:border-[var(--accent-vermilion)] focus:bg-[var(--bg-surface)]"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {feedback ? (
                  <span role="status" className="text-xs font-medium text-[var(--ink-secondary)]">
                    {feedback}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  Save changes
                </button>
              </div>
            </form>

            {/* AI Organization panel */}
            <div className="space-y-2.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[var(--accent-vermilion)]" aria-hidden="true" />
                  <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                    AI organization (Gemini)
                  </h3>
                </div>
                {aiOptIn && item.status === "saved" && (
                  <button
                    type="button"
                    onClick={handleAnalyze}
                    disabled={analyzing}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-60"
                  >
                    {analyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {item.aiStatus === "completed" ? "Re-analyze" : "Analyze now"}
                  </button>
                )}
              </div>

              {!aiOptIn ? (
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  AI organization is off. Opt in from the top bar if you want
                  Gemini to extract screenshot text and suggest tags.
                </p>
              ) : !geminiConfigured ? (
                <p className="text-xs leading-relaxed text-[var(--status-warn-fg)]">
                  Opted in, but GEMINI_API_KEY is not configured on this server.
                  Your original capture remains safely stored.
                </p>
              ) : (
                <>
                  {item.aiStatus === "failed" && item.aiError && (
                    <p className="text-xs text-[var(--status-warn-fg)]">
                      Analysis note: {item.aiError}
                    </p>
                  )}
                  {item.aiSummary && (
                    <div>
                      <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                        Summary
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-primary)]">
                        {item.aiSummary}
                      </p>
                    </div>
                  )}
                  {item.extractedText && (
                    <div>
                      <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                        Extracted visible text (searchable)
                      </p>
                      <p className="wrap-anywhere mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-[var(--bg-canvas)] p-3 font-mono-tech text-[11px] text-[var(--ink-primary)]">
                        {item.extractedText}
                      </p>
                    </div>
                  )}
                  {!item.aiSummary && !item.extractedText && (
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {item.aiStatus === "pending"
                        ? "Analysis running in background..."
                        : "Click Analyze now to extract visible text and suggest tags."}
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Storage metadata */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 px-4 py-3 text-[11px] text-[var(--ink-secondary)]">
              <div className="wrap-anywhere min-w-0 font-mono-tech">
                <div>
                  Captured: {new Date(item.captureTime).toLocaleString()}
                </div>
                {item.driveFileId && <div>Drive ID: {item.driveFileId}</div>}
                {item.sheetRowNumber && (
                  <div>Sheet row: #{item.sheetRowNumber}</div>
                )}
              </div>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-vermilion)] hover:bg-[var(--accent-soft-bg)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>

      {zoomed && item.type === "image" && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed screenshot"
          onClick={() => setZoomed(false)}
        >
          <button
            type="button"
            onClick={() => setZoomed(false)}
            aria-label="Close zoomed screenshot"
            className="fixed top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-black/60 text-white hover:bg-black/80"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={`/api/items/${item.id}/file`}
            alt={item.title || "Captured screenshot"}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92dvh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
