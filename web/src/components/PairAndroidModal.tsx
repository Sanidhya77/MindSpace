"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Loader2, Smartphone, Trash2, X } from "lucide-react";
import type { PairedDevice } from "@/lib/types";

interface PairAndroidModalProps {
  open: boolean;
  onClose: () => void;
}

export function PairAndroidModal({ open, onClose }: PairAndroidModalProps) {
  const [code, setCode] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState<string>("");
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadDevices = async () => {
    try {
      const res = await fetch("/api/mobile/devices");
      if (res.ok) {
        const data = (await res.json()) as { devices: PairedDevice[] };
        setDevices(data.devices || []);
      }
    } catch {
      // keep silent; retry on generate
    }
  };

  useEffect(() => {
    if (open) {
      void loadDevices();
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

  if (!open) return null;

  const handleGenerateCode = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/mobile/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceName: "Samsung / Android Phone" }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          code: string;
          serverUrl: string;
          expiresAt: number;
        };
        setCode(data.code);
        setServerUrl(data.serverUrl);
        setExpiresAt(data.expiresAt);
      } else {
        setErrorMsg("Could not generate pairing code. Try again.");
      }
    } catch {
      setErrorMsg("Network error while creating pairing code.");
    } finally {
      setLoading(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const res = await fetch(`/api/mobile/devices?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setDevices((prev) => prev.filter((d) => d.id !== id));
    }
  };

  const handleCopyCode = async () => {
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] shadow-xl"
      >
        <div className="flex items-center justify-between rounded-t-2xl border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-[var(--accent-vermilion)]" aria-hidden="true" />
            <h2 id="pair-modal-title" className="text-sm font-semibold text-[var(--ink-primary)]">
              Connect Android phone
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pairing dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
            Your phone receives only a revocable MindSpace device token tied to
            this account. Google OAuth secrets and refresh tokens stay strictly
            on this server.
          </p>

          <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                One-time pairing code
              </span>
              <button
                type="button"
                onClick={handleGenerateCode}
                disabled={loading}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-vermilion)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-60"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {code ? "Regenerate code" : "Generate pairing code"}
              </button>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[var(--status-err-fg)]">
                {errorMsg}
              </p>
            )}

            {code && (
              <div className="space-y-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/80 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-xl font-bold tracking-widest text-[var(--ink-primary)]">
                    {code}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[var(--status-ok-fg)]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-[var(--ink-secondary)]" aria-hidden="true" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="wrap-anywhere font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                  Backend URL: {serverUrl}
                </p>
                {expiresAt && (
                  <p className="text-[11px] text-[var(--ink-secondary)]">
                    Expires at {new Date(expiresAt).toLocaleTimeString()} · Or tap
                    &ldquo;Sign in via Browser&rdquo; in the Android app.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
              Paired devices ({devices.length})
            </h3>
            {devices.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)]/70 p-3.5 text-xs text-[var(--ink-secondary)]">
                No Android devices paired to this account yet.
              </p>
            ) : (
              <div className="max-h-44 space-y-2 overflow-y-auto">
                {devices.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                        {d.deviceName}
                      </p>
                      <p className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                        Paired {new Date(d.createdAt).toLocaleDateString()}
                        {d.lastUsedAt
                          ? ` · Last sync ${new Date(d.lastUsedAt).toLocaleTimeString()}`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevoke(d.id)}
                      className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-vermilion)] hover:bg-[var(--accent-soft-bg)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
