"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ClipboardPaste,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

interface QuickStashBarProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onCaptured: () => void;
  aiActive: boolean;
}

export function QuickStashBar({
  open,
  onOpen,
  onClose,
  onCaptured,
  aiActive,
}: QuickStashBarProps) {
  const [textInput, setTextInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const textInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => textInputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!pendingFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  // Global Ctrl+V clipboard image paste & drag-and-drop support anywhere on the inbox
  useEffect(() => {
    const handleWindowPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            const ext = blob.type.split("/")[1] || "png";
            const file = new File([blob], `clipboard-${Date.now()}.${ext}`, {
              type: blob.type || "image/png",
            });
            setPendingFile(file);
            setErrorMsg(null);
            onOpen();
            return;
          }
        }
      }
    };

    const handleDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        setIsDraggingWindow(true);
      }
    };

    const handleDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) {
        setIsDraggingWindow(false);
      }
    };

    const handleDrop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file) {
        setIsDraggingWindow(false);
        return;
      }
      e.preventDefault();
      setIsDraggingWindow(false);
      if (!file.type.startsWith("image/")) {
        setErrorMsg("Choose an image or screenshot file (PNG, JPG, WebP).");
        onOpen();
        return;
      }
      setPendingFile(file);
      setErrorMsg(null);
      onOpen();
    };

    window.addEventListener("paste", handleWindowPaste);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("paste", handleWindowPaste);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("drop", handleDrop);
    };
  }, [onOpen]);

  const handleFileSelected = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Choose an image or screenshot file (PNG, JPG, WebP).");
      return;
    }
    setPendingFile(file);
    setErrorMsg(null);
  };

  const handlePasteClipboardButton = async () => {
    setErrorMsg(null);
    try {
      if (navigator.clipboard && "read" in navigator.clipboard) {
        const clipItems = await navigator.clipboard.read();
        for (const clip of clipItems) {
          const imgType = clip.types.find((t) => t.startsWith("image/"));
          if (imgType) {
            const blob = await clip.getType(imgType);
            const ext = imgType.split("/")[1] || "png";
            handleFileSelected(
              new File([blob], `clipboard-${Date.now()}.${ext}`, {
                type: imgType,
              })
            );
            return;
          }
          if (clip.types.includes("text/plain")) {
            const blob = await clip.getType("text/plain");
            const txt = await blob.text();
            setTextInput(txt);
            return;
          }
        }
      }
      const txt = await navigator.clipboard.readText();
      if (txt) {
        setTextInput(txt);
      }
    } catch {
      setErrorMsg(
        "Clipboard access was blocked by the browser. Press Ctrl+V directly instead."
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFile && !textInput.trim() && !noteInput.trim()) {
      setErrorMsg("Add a link, text snippet, or screenshot before saving.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      let res: Response;
      if (pendingFile) {
        const fd = new FormData();
        fd.append("file", pendingFile);
        if (textInput.trim()) {
          if (/^https?:\/\//i.test(textInput.trim())) {
            fd.append("sourceUrl", textInput.trim());
          } else {
            fd.append("rawText", textInput.trim());
          }
        }
        if (noteInput.trim()) fd.append("userNote", noteInput.trim());
        if (tagsInput.trim()) fd.append("tags", tagsInput.trim());
        fd.append("sourceApp", "web-inbox");

        res = await fetch("/api/items", {
          method: "POST",
          body: fd,
        });
      } else {
        const trimmed = textInput.trim();
        const isUrl = /^https?:\/\/\S+$/i.test(trimmed);
        res = await fetch("/api/items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceUrl: isUrl ? trimmed : undefined,
            rawText: textInput,
            userNote: noteInput.trim() || undefined,
            tags: tagsInput.trim(),
            sourceApp: "web-inbox",
          }),
        });
      }

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(
          data.error || "Save could not complete. Check your inbox row to retry."
        );
        onCaptured();
        return;
      }

      setTextInput("");
      setNoteInput("");
      setTagsInput("");
      setPendingFile(null);
      onCaptured();
      onClose();
    } catch {
      setErrorMsg("Network error while saving capture. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {isDraggingWindow && !open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-6 backdrop-blur-[1px]">
          <div className="flex flex-col items-center gap-2 rounded-3xl border-2 border-dashed border-[var(--accent-vermilion)] bg-[var(--bg-surface)] px-10 py-12 text-center shadow-2xl">
            <Upload className="h-7 w-7 text-[var(--accent-vermilion)]" aria-hidden="true" />
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              Drop screenshot to save to MindSpace
            </p>
          </div>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--backdrop-scrim)] backdrop-blur-[1px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-stash-title"
          onClick={onClose}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] shadow-2xl sm:max-w-lg sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3.5">
              <div>
                <h2
                  id="quick-stash-title"
                  className="text-sm font-bold text-[var(--ink-primary)]"
                >
                  Quick Stash
                </h2>
                <p className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                  Paste link, text, or Ctrl+V screenshot
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Quick Stash"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 p-4 sm:p-5">
              {previewUrl && pendingFile && (
                <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2.5">
                  <img
                    src={previewUrl}
                    alt="Staged screenshot preview"
                    className="h-20 w-28 shrink-0 rounded-xl border border-[var(--border-hairline)] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                      {pendingFile.name}
                    </p>
                    <p className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                      {(pendingFile.size / 1024).toFixed(1)} KB ·{" "}
                      {pendingFile.type || "image/png"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                    aria-label="Remove staged image"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              <div>
                <label
                  htmlFor="quick-stash-input"
                  className="mb-1 block font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]"
                >
                  {pendingFile ? "Source link or text (optional)" : "Link or text"}
                </label>
                <input
                  id="quick-stash-input"
                  ref={textInputRef}
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="https://... or paste note text"
                  className="min-h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:border-[var(--accent-vermilion)]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="quick-stash-note"
                    className="mb-1 block font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]"
                  >
                    Note (optional)
                  </label>
                  <input
                    id="quick-stash-note"
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Check boots for Kullu trip"
                    className="min-h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:border-[var(--accent-vermilion)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="quick-stash-tags"
                    className="mb-1 block font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]"
                  >
                    Tags (optional)
                  </label>
                  <input
                    id="quick-stash-tags"
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="travel, trek"
                    className="min-h-11 w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:border-[var(--accent-vermilion)]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handlePasteClipboardButton}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <ClipboardPaste className="h-4 w-4 text-[var(--ink-secondary)]" aria-hidden="true" />
                  Paste clipboard
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <ImagePlus className="h-4 w-4 text-[var(--ink-secondary)]" aria-hidden="true" />
                  Choose image
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Upload screenshot image"
                  className="hidden"
                  onChange={(e) =>
                    handleFileSelected(e.target.files?.[0] || null)
                  }
                />

                {aiActive && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-primary)]">
                    <Sparkles className="h-3 w-3 text-[var(--accent-vermilion)]" aria-hidden="true" />
                    AI indexing on
                  </span>
                )}
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-[var(--status-err-fg)]">
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center gap-2.5 border-t border-[var(--border-hairline)] pt-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-11 flex-[2] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  )}
                  Save to MindSpace
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
