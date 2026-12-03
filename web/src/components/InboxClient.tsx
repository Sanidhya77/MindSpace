"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileText,
  HardDrive,
  LayoutGrid,
  Link2,
  List,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import type {
  CaptureItem,
  ItemType,
  PublicConfigInfo,
  UserAccount,
} from "@/lib/types";
import { ItemDetailDrawer } from "./ItemDetailDrawer";
import { MindSpaceMark } from "./MindSpaceMark";
import { PairAndroidModal } from "./PairAndroidModal";
import { QuickStashBar } from "./QuickStashBar";

interface DemoAccountOption {
  id: string;
  email: string;
  name: string;
}

interface InboxClientProps {
  initialUser: UserAccount | null;
  initialConfig: PublicConfigInfo;
  demoAccounts: DemoAccountOption[];
}

function formatShortTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function extractDomain(urlStr: string): string {
  if (!urlStr) return "";
  try {
    return new URL(urlStr).hostname.replace(/^www\./, "");
  } catch {
    return urlStr;
  }
}

type ViewMode = "list" | "grid";
type ThemeMode = "system" | "light" | "dark";

function getDateGroupLabel(iso: string): "Today" | "Yesterday" | "Earlier" {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfToday.getDate() - 1);
  const itemDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (itemDay.getTime() >= startOfToday.getTime()) return "Today";
  if (itemDay.getTime() >= startOfYesterday.getTime()) return "Yesterday";
  return "Earlier";
}

function groupItemsByDate(
  items: CaptureItem[]
): Array<{ label: string; items: CaptureItem[] }> {
  const groups: Array<{ label: string; items: CaptureItem[] }> = [];
  for (const item of items) {
    const label = getDateGroupLabel(item.captureTime);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.items.push(item);
    } else {
      groups.push({ label, items: [item] });
    }
  }
  return groups;
}

function HighlightText({ text, query }: { text: string; query: string }) {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (!text || terms.length === 0) {
    return <>{text}</>;
  }
  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const lowerTerms = new Set(terms.map((t) => t.toLowerCase()));
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) =>
        lowerTerms.has(part.toLowerCase()) ? (
          <mark
            key={idx}
            className="rounded-sm bg-[var(--mark-bg)] px-0.5 font-medium text-[var(--mark-fg)]"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export function InboxClient({
  initialUser,
  initialConfig,
  demoAccounts,
}: InboxClientProps) {
  const [user, setUser] = useState<UserAccount | null>(initialUser);
  const [config, setConfig] = useState<PublicConfigInfo>(initialConfig);
  const [items, setItems] = useState<CaptureItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(Boolean(initialUser));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<ItemType | "all">("all");
  const [selectedItem, setSelectedItem] = useState<CaptureItem | null>(null);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [aiConfirmOpen, setAiConfirmOpen] = useState(false);
  const [stashOpen, setStashOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [themeMode, setThemeMode] = useState<ThemeMode>("system");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      const savedView = window.localStorage.getItem("mindspace_view_mode");
      if (savedView === "list" || savedView === "grid") {
        setViewMode(savedView);
      }
      const savedTheme = window.localStorage.getItem("mindspace_theme");
      if (
        savedTheme === "system" ||
        savedTheme === "light" ||
        savedTheme === "dark"
      ) {
        setThemeMode(savedTheme);
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === "system") {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = themeMode;
    }
    try {
      window.localStorage.setItem("mindspace_theme", themeMode);
    } catch {
      // Ignore storage failures
    }
  }, [themeMode]);

  const handleChangeViewMode = useCallback((next: ViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem("mindspace_view_mode", next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  const cycleThemeMode = useCallback(() => {
    setThemeMode((prev) =>
      prev === "system" ? "light" : prev === "light" ? "dark" : "system"
    );
  }, []);

  const fetchItems = useCallback(async () => {
    if (!user) return;
    setLoadingItems(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (typeFilter !== "all") params.set("type", typeFilter);
      const res = await fetch(`/api/items?${params.toString()}`);
      if (!res.ok) {
        throw new Error(`Could not load inbox (${res.status})`);
      }
      const data = (await res.json()) as { items: CaptureItem[] };
      setItems(data.items || []);
      setSelectedItem((prev) =>
        prev ? data.items.find((i) => i.id === prev.id) || null : null
      );
    } catch {
      setLoadError(
        "Could not load your captures. Check your connection and retry."
      );
    } finally {
      setLoadingItems(false);
    }
  }, [user, query, typeFilter]);

  useEffect(() => {
    if (user) {
      const timer = setTimeout(() => {
        void fetchItems();
      }, 100);
      return () => clearTimeout(timer);
    } else {
      setItems([]);
      setLoadingItems(false);
    }
  }, [user, fetchItems]);

  // Press "/" outside inputs to jump straight to Search
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user]);

  // Close mobile overflow menu on outside click or Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(e.target as Node)
      ) {
        setMobileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileMenuOpen]);

  const handleDemoLogin = async (accountId: string) => {
    setAuthBusy(true);
    setAuthError(null);
    setMobileMenuOpen(false);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      if (!res.ok) {
        setAuthError("Could not open the demo inbox. Try again.");
        return;
      }
      const data = (await res.json()) as { user: UserAccount };
      setUser(data.user);
    } catch {
      setAuthError("Network error while signing in.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setMobileMenuOpen(false);
    await fetch("/api/auth/session", { method: "DELETE" });
    setUser(null);
    setSelectedItem(null);
    setQuery("");
    setTypeFilter("all");
  };

  const handleToggleAi = async (nextValue: boolean) => {
    const res = await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aiOptIn: nextValue }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        user: UserAccount;
        config: PublicConfigInfo;
      };
      setUser(data.user);
      setConfig(data.config);
      setAiConfirmOpen(false);
    }
  };

  const handleQuickRetry = async (e: React.MouseEvent, itemId: string) => {
    e.stopPropagation();
    const res = await fetch(`/api/items/${itemId}/retry`, { method: "POST" });
    if (res.ok || res.status === 502) {
      void fetchItems();
      if (res.ok) showToast("Sync completed");
    }
  };

  const handleQuickCopy = async (e: React.MouseEvent, item: CaptureItem) => {
    e.stopPropagation();
    const text = item.sourceUrl || item.rawText || item.userNote;
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedId(item.id);
    showToast(item.sourceUrl ? "Link copied" : "Text copied");
    setTimeout(() => setCopiedId(null), 1500);
  };

  const openQuickStash = useCallback(() => {
    setStashOpen(true);
  }, []);

  const closeQuickStash = useCallback(() => {
    setStashOpen(false);
  }, []);

  // Sign-In Screen
  if (!user) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-4 py-10 sm:px-6">
        <div className="rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <MindSpaceMark size={30} />
              <span className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
                MindSpace
              </span>
            </div>
            <div className="flex items-center gap-2">
              {config.storageMode === "demo" ? (
                <span className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono-tech text-[11px] font-medium text-[var(--ink-secondary)]">
                  Demo storage · Saved on this computer
                </span>
              ) : (
                <span className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono-tech text-[11px] font-medium text-[var(--ink-secondary)]">
                  Google Drive + Sheet
                </span>
              )}
              <button
                type="button"
                onClick={cycleThemeMode}
                aria-label={`Theme: ${themeMode}`}
                title={`Theme: ${themeMode}`}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                {themeMode === "dark" ? (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                ) : themeMode === "light" ? (
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="mt-7 space-y-2.5">
            <h1 className="text-balance text-3xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-4xl">
              Save it now. Find it later.
            </h1>
            <p className="text-pretty text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
              Share a screenshot, link, or note from your Samsung phone and find
              it here seconds later.
            </p>
          </div>

          {config.storageMode === "demo" ? (
            <div className="mt-7 space-y-3">
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                Choose a demo account
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => handleDemoLogin(acc.id)}
                    disabled={authBusy}
                    className="group flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-4 py-3 text-left transition-colors duration-200 hover:border-[var(--accent-vermilion)] hover:bg-[var(--bg-surface)] active:translate-y-px disabled:opacity-60"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--ink-primary)]">
                        {acc.name}
                      </p>
                      <p className="truncate font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                        {acc.email}
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[var(--ink-secondary)] transition-colors group-hover:text-[var(--accent-vermilion)]"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
              <p className="pt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
                Each demo account keeps its own isolated local inbox.
              </p>
            </div>
          ) : (
            <div className="mt-7 space-y-3">
              <a
                href="/api/auth/google/login"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--ink-primary)] px-5 py-3 text-sm font-semibold text-[var(--bg-surface)] transition-opacity hover:opacity-90 active:translate-y-px"
              >
                <HardDrive className="h-4 w-4" aria-hidden="true" />
                Sign in with Google
              </a>
              <p className="text-center text-xs text-[var(--ink-secondary)]">
                Saves originals to your own MindSpace Google Drive folder and
                index sheet.
              </p>
            </div>
          )}

          {authError && (
            <p role="alert" className="mt-4 text-xs font-medium text-[var(--status-err-fg)]">
              {authError}
            </p>
          )}
        </div>
      </main>
    );
  }

  const hasFilters = Boolean(query.trim()) || typeFilter !== "all";
  const dateGroups = groupItemsByDate(items);

  return (
    <div className="min-h-dvh">
      {/* Compact Header: Desktop shows Quick Stash + Connect Android + secondary controls; Mobile keeps Connect Android + Menu */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <MindSpaceMark size={28} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="text-base font-bold tracking-tight text-[var(--ink-primary)]">
                  MindSpace
                </h1>
                {config.storageMode === "demo" ? (
                  <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[var(--ink-secondary)]">
                    <span className="sm:hidden">Demo storage</span>
                    <span className="hidden sm:inline">
                      Demo storage · Saved on this computer
                    </span>
                  </span>
                ) : (
                  <span className="rounded-md border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[var(--status-ok-fg)]">
                    Google Drive
                  </span>
                )}
              </div>
              <p className="truncate font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                {user.email}
              </p>
            </div>
          </div>

          <nav
            aria-label="Inbox actions"
            className="flex shrink-0 items-center gap-1.5 sm:gap-2"
          >
            {/* Desktop Quick Stash entry point */}
            <button
              type="button"
              onClick={openQuickStash}
              className="hidden min-h-10 items-center gap-1.5 rounded-xl bg-[var(--accent-vermilion)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-vermilion-hover)] active:translate-y-px md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Quick Stash
            </button>

            {/* Connect Android (always easy to find on desktop and phone) */}
            <button
              type="button"
              onClick={() => setPairModalOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
            >
              <Smartphone
                className="h-3.5 w-3.5 text-[var(--accent-vermilion)]"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Connect Android</span>
              <span className="sm:hidden">Connect</span>
            </button>

            {/* Desktop secondary controls */}
            <div className="hidden items-center gap-1.5 md:flex">
              <button
                type="button"
                onClick={() => {
                  if (user.aiOptIn) {
                    void handleToggleAi(false);
                  } else {
                    setAiConfirmOpen(true);
                  }
                }}
                aria-pressed={user.aiOptIn}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  user.aiOptIn
                    ? "border-[var(--accent-vermilion)] bg-[var(--accent-soft-bg)] text-[var(--ink-primary)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Sparkles
                  className={`h-3.5 w-3.5 ${
                    user.aiOptIn
                      ? "text-[var(--accent-vermilion)]"
                      : "text-[var(--ink-secondary)]"
                  }`}
                  aria-hidden="true"
                />
                {user.aiOptIn ? "Gemini: On" : "Gemini: Off"}
              </button>

              {config.storageMode === "demo" && demoAccounts.length > 1 && (
                <select
                  aria-label="Switch demo account"
                  value={user.id}
                  onChange={(e) => handleDemoLogin(e.target.value)}
                  className="min-h-10 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-semibold text-[var(--ink-primary)]"
                >
                  {demoAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={cycleThemeMode}
                aria-label={`Theme: ${themeMode}`}
                title={`Theme: ${themeMode} (click to cycle)`}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                {themeMode === "dark" ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : themeMode === "light" ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Mobile accessible secondary menu */}
            <div className="relative md:hidden" ref={mobileMenuRef}>
              <button
                type="button"
                aria-label="More account options"
                aria-expanded={mobileMenuOpen}
                aria-haspopup="menu"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>

              {mobileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 shadow-xl"
                >
                  <div className="border-b border-[var(--bg-subtle)] px-2.5 py-2">
                    <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--ink-secondary)]">
                      {config.storageMode === "demo"
                        ? "Demo storage · Saved on this computer"
                        : "Google Drive + Sheet"}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      if (user.aiOptIn) {
                        void handleToggleAi(false);
                      } else {
                        setAiConfirmOpen(true);
                      }
                    }}
                    className="mt-1 flex min-h-11 w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-canvas)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sparkles
                        className="h-4 w-4 text-[var(--accent-vermilion)]"
                        aria-hidden="true"
                      />
                      Gemini AI
                    </span>
                    <span className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                      {user.aiOptIn ? "On" : "Off"}
                    </span>
                  </button>

                  <div className="mt-1 border-t border-[var(--bg-subtle)] px-2.5 py-2">
                    <p className="mb-1.5 font-mono-tech text-[10px] uppercase tracking-wider text-[var(--ink-secondary)]">
                      Appearance
                    </p>
                    <div className="grid grid-cols-3 gap-1">
                      {(["system", "light", "dark"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setThemeMode(mode)}
                          aria-pressed={themeMode === mode}
                          className={`min-h-9 rounded-lg px-2 py-1 text-[11px] font-semibold capitalize ${
                            themeMode === mode
                              ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                              : "border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  {config.storageMode === "demo" && demoAccounts.length > 1 && (
                    <div className="mt-1 border-t border-[var(--bg-subtle)] pt-1.5">
                      <p className="px-2.5 py-1 font-mono-tech text-[10px] uppercase tracking-wider text-[var(--ink-secondary)]">
                        Switch account
                      </p>
                      {demoAccounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          role="menuitem"
                          onClick={() => void handleDemoLogin(acc.id)}
                          className={`flex min-h-11 w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs ${
                            acc.id === user.id
                              ? "bg-[var(--bg-canvas)] font-semibold text-[var(--ink-primary)]"
                              : "text-[var(--ink-secondary)] hover:bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <span className="truncate">{acc.name}</span>
                          {acc.id === user.id && (
                            <Check
                              className="h-3.5 w-3.5 text-[var(--accent-vermilion)]"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSignOut()}
                    className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-xl border-t border-[var(--bg-subtle)] px-2.5 py-2 text-left text-xs font-semibold text-[var(--accent-vermilion)] hover:bg-[var(--accent-soft-bg)]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 pb-24 pt-4 sm:px-6 sm:pt-6 md:pb-10">
        {/* Search & Filters directly above the list */}
        <section aria-label="Search and filter captures" className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-secondary)]"
              aria-hidden="true"
            />
            <label htmlFor="inbox-search-input" className="sr-only">
              Search captures
            </label>
            <input
              id="inbox-search-input"
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles, notes, links, tags, or screenshot text..."
              className="min-h-12 w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-3 pl-11 pr-12 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:border-[var(--accent-vermilion)]"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-tech text-[11px] text-[var(--ink-secondary)] sm:inline-block">
                /
              </kbd>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter by capture type"
            >
              {(
                [
                  { id: "all", label: "All" },
                  { id: "image", label: "Screenshots" },
                  { id: "link", label: "Links" },
                  { id: "text", label: "Notes" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={typeFilter === tab.id}
                  onClick={() => setTypeFilter(tab.id)}
                  className={`min-h-10 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    typeFilter === tab.id
                      ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              <div
                className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
                role="group"
                aria-label="View mode"
              >
                <button
                  type="button"
                  onClick={() => handleChangeViewMode("list")}
                  aria-pressed={viewMode === "list"}
                  aria-label="List view"
                  title="Compact list view"
                  className={`inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    viewMode === "list"
                      ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">List</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeViewMode("grid")}
                  aria-pressed={viewMode === "grid"}
                  aria-label="Visual grid view"
                  title="Visual card grid"
                  className={`inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                    viewMode === "grid"
                      ? "bg-[var(--ink-primary)] text-[var(--bg-surface)]"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Visual</span>
                </button>
              </div>

              <p className="font-mono-tech text-xs text-[var(--ink-secondary)]">
                {items.length} {items.length === 1 ? "item" : "items"}
              </p>
            </div>
          </div>
        </section>

        {/* Error state */}
        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs text-[var(--ink-primary)]"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[var(--status-warn-fg)]"
                aria-hidden="true"
              />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchItems()}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[var(--ink-primary)] px-3.5 py-1.5 font-semibold text-[var(--bg-surface)] hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {/* Loading skeleton / Empty / No results / Chronological List or Visual Grid */}
        {loadingItems && items.length === 0 ? (
          <div
            aria-label="Loading captures"
            className="divide-y divide-[var(--bg-subtle)] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
          >
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="flex items-center gap-3.5 p-4">
                <div className="h-14 w-14 shrink-0 rounded-xl bg-[var(--bg-subtle)]" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-[var(--bg-subtle)]" />
                  <div className="h-3 w-1/2 rounded bg-[var(--bg-subtle)]" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 && hasFilters ? (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center sm:p-12">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              No captures match
              {query.trim() ? ` "${query.trim()}"` : " this filter"}.
            </p>
            <p className="mt-1.5 text-xs text-[var(--ink-secondary)]">
              Try another keyword or show all capture types.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setTypeFilter("all");
              }}
              className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
            >
              Clear search &amp; filters
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)]/80 p-8 text-center sm:p-12">
            <div className="mx-auto flex justify-center">
              <MindSpaceMark size={36} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[var(--ink-primary)]">
              Your MindSpace inbox is ready
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--ink-secondary)]">
              Share a screenshot, link, or text note from your Samsung phone,
              paste with <kbd className="font-mono-tech">Ctrl+V</kbd>, or use
              Quick Stash.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={openQuickStash}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Save a capture
              </button>
              <button
                type="button"
                onClick={() => setPairModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
              >
                <Smartphone
                  className="h-3.5 w-3.5 text-[var(--accent-vermilion)]"
                  aria-hidden="true"
                />
                Connect Android
              </button>
            </div>
          </div>
        ) : (
          <div aria-label="Captured items" className="space-y-5">
            {dateGroups.map((group) => (
              <section key={group.label} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                    {group.label}
                  </h2>
                  <span className="font-mono-tech text-[10px] text-[var(--ink-secondary)]">
                    {group.items.length}
                  </span>
                </div>

                {viewMode === "list" ? (
                  <ul
                    aria-label={`${group.label} captures`}
                    className="divide-y divide-[var(--bg-subtle)] overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                  >
                    {group.items.map((item) => {
                      const originalHref =
                        item.type === "image"
                          ? item.storageMode === "google" &&
                            item.driveWebViewLink
                            ? item.driveWebViewLink
                            : `/api/items/${item.id}/file`
                          : item.sourceUrl || null;

                      const hasCopyable = Boolean(
                        item.sourceUrl || item.rawText || item.userNote
                      );

                      const domain = item.sourceUrl
                        ? extractDomain(item.sourceUrl)
                        : "";
                      const excerpt =
                        item.type === "link"
                          ? item.userNote || item.sourceUrl
                          : item.type === "text"
                            ? item.rawText || item.userNote
                            : item.userNote ||
                              (item.extractedText
                                ? `OCR: ${item.extractedText}`
                                : "");

                      return (
                        <li key={item.id}>
                          <article className="flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-[var(--bg-canvas)]/55 sm:items-center sm:gap-4 sm:px-4 sm:py-3.5">
                            <button
                              type="button"
                              onClick={() => setSelectedItem(item)}
                              className="flex min-w-0 flex-1 items-start gap-3 text-left sm:items-center sm:gap-4"
                            >
                              {item.type === "image" ? (
                                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] sm:h-16 sm:w-16">
                                  <img
                                    src={`/api/items/${item.id}/file`}
                                    alt={item.title || "Screenshot capture"}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              ) : item.type === "link" ? (
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] sm:h-14 sm:w-14">
                                  <Link2
                                    className="h-5 w-5 text-[var(--accent-vermilion)]"
                                    aria-hidden="true"
                                  />
                                </div>
                              ) : (
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] sm:h-14 sm:w-14">
                                  <FileText
                                    className="h-5 w-5 text-[var(--ink-primary)]"
                                    aria-hidden="true"
                                  />
                                </div>
                              )}

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                  <h3 className="wrap-anywhere line-clamp-1 text-sm font-semibold text-[var(--ink-primary)]">
                                    <HighlightText
                                      text={item.title || "Untitled capture"}
                                      query={query}
                                    />
                                  </h3>
                                  <time
                                    dateTime={item.captureTime}
                                    className="shrink-0 font-mono-tech text-[11px] text-[var(--ink-secondary)]"
                                  >
                                    {formatShortTimestamp(item.captureTime)}
                                  </time>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ink-secondary)]">
                                  {domain && (
                                    <span className="wrap-anywhere font-mono-tech text-[11px] font-medium text-[var(--accent-vermilion)]">
                                      <HighlightText
                                        text={domain}
                                        query={query}
                                      />
                                    </span>
                                  )}
                                  {excerpt && excerpt !== domain && (
                                    <span className="wrap-anywhere line-clamp-1 text-xs text-[var(--ink-secondary)]">
                                      {domain ? "· " : ""}
                                      <HighlightText
                                        text={excerpt}
                                        query={query}
                                      />
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                  {item.status !== "saved" ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-[var(--status-warn-fg)]">
                                      Failed · Tap to retry
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 font-mono-tech text-[11px] font-medium text-[var(--status-ok-fg)]">
                                      <span
                                        className="h-1.5 w-1.5 rounded-full bg-[var(--status-ok-fg)]"
                                        aria-hidden="true"
                                      />
                                      Saved
                                    </span>
                                  )}

                                  {item.tags.slice(0, 3).map((tag) => (
                                    <span
                                      key={tag}
                                      className="max-w-full truncate rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[var(--ink-primary)]"
                                    >
                                      #<HighlightText text={tag} query={query} />
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </button>

                            <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                              {item.status !== "saved" && (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickRetry(e, item.id)}
                                  aria-label="Retry sync"
                                  title="Retry sync"
                                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--status-warn-fg)] hover:bg-[var(--status-warn-bg)]"
                                >
                                  <RefreshCw
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </button>
                              )}
                              {hasCopyable && (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickCopy(e, item)}
                                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                                  aria-label="Copy link or text"
                                  title="Copy link or text"
                                >
                                  {copiedId === item.id ? (
                                    <Check
                                      className="h-4 w-4 text-[var(--status-ok-fg)]"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Copy
                                      className="h-4 w-4"
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              )}
                              {originalHref && (
                                <a
                                  href={originalHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                                  aria-label="Open original"
                                  title="Open original"
                                >
                                  <ExternalLink
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </a>
                              )}
                            </div>
                          </article>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <ul
                    aria-label={`${group.label} visual grid`}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
                  >
                    {group.items.map((item) => {
                      const originalHref =
                        item.type === "image"
                          ? item.storageMode === "google" &&
                            item.driveWebViewLink
                            ? item.driveWebViewLink
                            : `/api/items/${item.id}/file`
                          : item.sourceUrl || null;

                      const hasCopyable = Boolean(
                        item.sourceUrl || item.rawText || item.userNote
                      );
                      const domain = item.sourceUrl
                        ? extractDomain(item.sourceUrl)
                        : "";
                      const excerpt =
                        item.type === "link"
                          ? item.userNote || item.sourceUrl
                          : item.type === "text"
                            ? item.rawText || item.userNote
                            : item.userNote ||
                              (item.extractedText
                                ? `OCR: ${item.extractedText}`
                                : "");

                      return (
                        <li key={item.id}>
                          <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--accent-vermilion)]/60">
                            <button
                              type="button"
                              onClick={() => setSelectedItem(item)}
                              className="flex flex-1 flex-col text-left"
                            >
                              {item.type === "image" ? (
                                <div className="aspect-[16/10] w-full overflow-hidden border-b border-[var(--bg-subtle)] bg-[var(--bg-subtle)]">
                                  <img
                                    src={`/api/items/${item.id}/file`}
                                    alt={item.title || "Screenshot capture"}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              ) : (
                                <div className="flex items-center justify-between border-b border-[var(--bg-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-2.5">
                                  <span className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                                    {item.type === "link" ? (
                                      <Link2
                                        className="h-3.5 w-3.5 text-[var(--accent-vermilion)]"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <FileText
                                        className="h-3.5 w-3.5 text-[var(--ink-primary)]"
                                        aria-hidden="true"
                                      />
                                    )}
                                    {domain || item.type}
                                  </span>
                                  <time
                                    dateTime={item.captureTime}
                                    className="font-mono-tech text-[10px] text-[var(--ink-secondary)]"
                                  >
                                    {formatShortTimestamp(item.captureTime)}
                                  </time>
                                </div>
                              )}

                              <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
                                <div className="space-y-1">
                                  <h3 className="wrap-anywhere line-clamp-2 text-sm font-semibold text-[var(--ink-primary)]">
                                    <HighlightText
                                      text={item.title || "Untitled capture"}
                                      query={query}
                                    />
                                  </h3>
                                  {excerpt && excerpt !== domain && (
                                    <p className="wrap-anywhere line-clamp-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                                      <HighlightText
                                        text={excerpt}
                                        query={query}
                                      />
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  {item.type === "image" && (
                                    <time
                                      dateTime={item.captureTime}
                                      className="font-mono-tech text-[10px] text-[var(--ink-secondary)]"
                                    >
                                      {formatShortTimestamp(item.captureTime)}
                                    </time>
                                  )}
                                  {item.status !== "saved" ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-[var(--status-warn-fg)]">
                                      Failed
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 font-mono-tech text-[10px] font-medium text-[var(--status-ok-fg)]">
                                      <span
                                        className="h-1.5 w-1.5 rounded-full bg-[var(--status-ok-fg)]"
                                        aria-hidden="true"
                                      />
                                      Saved
                                    </span>
                                  )}
                                  {item.tags.slice(0, 2).map((tag) => (
                                    <span
                                      key={tag}
                                      className="max-w-full truncate rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[var(--ink-primary)]"
                                    >
                                      #<HighlightText text={tag} query={query} />
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </button>

                            <div className="flex items-center justify-end gap-1 border-t border-[var(--bg-subtle)] px-2 py-1">
                              {item.status !== "saved" && (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickRetry(e, item.id)}
                                  aria-label="Retry sync"
                                  title="Retry sync"
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--status-warn-fg)] hover:bg-[var(--status-warn-bg)]"
                                >
                                  <RefreshCw
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              )}
                              {hasCopyable && (
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickCopy(e, item)}
                                  aria-label="Copy link or text"
                                  title="Copy link or text"
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                                >
                                  {copiedId === item.id ? (
                                    <Check
                                      className="h-3.5 w-3.5 text-[var(--status-ok-fg)]"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Copy
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              )}
                              {originalHref && (
                                <a
                                  href={originalHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label="Open original"
                                  title="Open original"
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                                >
                                  <ExternalLink
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </a>
                              )}
                            </div>
                          </article>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </main>

      {/* Phone Web: thumb-reachable primary Save action */}
      <button
        type="button"
        onClick={openQuickStash}
        aria-label="Save to MindSpace"
        className="fixed bottom-5 right-4 z-30 inline-flex min-h-12 items-center gap-2 rounded-full bg-[var(--accent-vermilion)] px-5 py-3 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[var(--accent-vermilion-hover)] active:translate-y-px md:hidden"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Save
      </button>

      {/* Quiet status toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-20 left-1/2 z-40 -translate-x-1/2 rounded-full border border-[var(--border-hairline)] bg-[var(--ink-primary)] px-4 py-2 font-mono-tech text-xs font-medium text-[var(--bg-surface)] shadow-lg md:bottom-6"
        >
          {toastMessage}
        </div>
      )}

      {/* On-demand Quick Stash Composer (preserves global Ctrl+V & drag-drop) */}
      <QuickStashBar
        open={stashOpen}
        onOpen={openQuickStash}
        onClose={closeQuickStash}
        onCaptured={() => {
          void fetchItems();
          showToast("Saved to MindSpace");
        }}
        aiActive={user.aiOptIn && config.geminiConfigured}
      />

      {/* AI Opt-In Modal */}
      {aiConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-optin-title"
          onClick={() => setAiConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-xl"
          >
            <div className="flex items-center gap-2">
              <Sparkles
                className="h-5 w-5 text-[var(--accent-vermilion)]"
                aria-hidden="true"
              />
              <h2
                id="ai-optin-title"
                className="text-sm font-bold text-[var(--ink-primary)]"
              >
                Enable Gemini AI organization?
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              When enabled, MindSpace sends newly saved screenshots, notes, and
              links to your server&rsquo;s Gemini provider after saving the
              original. Gemini extracts visible text from screenshots and
              suggests titles, summaries, and tags so you can search inside
              images (for example, finding &ldquo;Kullu&rdquo; in a trek
              screenshot).
            </p>
            {!config.geminiConfigured && (
              <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--ink-primary)]">
                Note: <code className="font-mono-tech">GEMINI_API_KEY</code> is
                currently not set on this server. You can opt in now, and
                originals will still save normally.
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAiConfirmOpen(false)}
                className="min-h-10 rounded-xl border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              >
                Keep off
              </button>
              <button
                type="button"
                onClick={() => void handleToggleAi(true)}
                className="min-h-10 rounded-xl bg-[var(--accent-vermilion)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)]"
              >
                Opt in &amp; enable
              </button>
            </div>
          </div>
        </div>
      )}

      <ItemDetailDrawer
        item={selectedItem}
        aiOptIn={user.aiOptIn}
        geminiConfigured={config.geminiConfigured}
        onClose={() => setSelectedItem(null)}
        onUpdated={(updated) => {
          setItems((prev) =>
            prev.map((it) => (it.id === updated.id ? updated : it))
          );
          setSelectedItem(updated);
        }}
        onDeleted={(deletedId) => {
          setItems((prev) => prev.filter((it) => it.id !== deletedId));
        }}
        onNotify={showToast}
      />

      <PairAndroidModal
        open={pairModalOpen}
        onClose={() => setPairModalOpen(false)}
      />
    </div>
  );
}
