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
  Link2,
  LogOut,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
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

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);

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
    }
  };

  const handleQuickCopy = async (e: React.MouseEvent, item: CaptureItem) => {
    e.stopPropagation();
    const text = item.sourceUrl || item.rawText || item.userNote;
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedId(item.id);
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
        <div className="rounded-3xl border border-[#D9D4CA] bg-white p-6 sm:p-9">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <MindSpaceMark size={30} />
              <span className="text-base font-bold tracking-tight text-[#141416]">
                MindSpace
              </span>
            </div>
            {config.storageMode === "demo" ? (
              <span className="rounded-lg border border-[#D9D4CA] bg-[#F4F2ED] px-2.5 py-1 font-mono-tech text-[11px] font-medium text-[#52525A]">
                Demo storage · Saved on this computer
              </span>
            ) : (
              <span className="rounded-lg border border-[#D9D4CA] bg-[#F4F2ED] px-2.5 py-1 font-mono-tech text-[11px] font-medium text-[#52525A]">
                Google Drive + Sheet
              </span>
            )}
          </div>

          <div className="mt-7 space-y-2.5">
            <h1 className="text-balance text-3xl font-semibold tracking-tight text-[#141416] sm:text-4xl">
              Save it now. Find it later.
            </h1>
            <p className="text-pretty text-sm leading-relaxed text-[#52525A] sm:text-base">
              Share a screenshot, link, or note from your Samsung phone and find
              it here seconds later.
            </p>
          </div>

          {config.storageMode === "demo" ? (
            <div className="mt-7 space-y-3">
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#52525A]">
                Choose a demo account
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {demoAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => handleDemoLogin(acc.id)}
                    disabled={authBusy}
                    className="group flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-[#D9D4CA] bg-[#F4F2ED]/60 px-4 py-3 text-left transition-colors duration-200 hover:border-[#C84B31] hover:bg-white active:translate-y-px disabled:opacity-60"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#141416]">
                        {acc.name}
                      </p>
                      <p className="truncate font-mono-tech text-[11px] text-[#52525A]">
                        {acc.email}
                      </p>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#52525A] transition-colors group-hover:text-[#C84B31]"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
              <p className="pt-1 text-xs leading-relaxed text-[#52525A]">
                Each demo account keeps its own isolated local inbox.
              </p>
            </div>
          ) : (
            <div className="mt-7 space-y-3">
              <a
                href="/api/auth/google/login"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#141416] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#27272A] active:translate-y-px"
              >
                <HardDrive className="h-4 w-4" aria-hidden="true" />
                Sign in with Google
              </a>
              <p className="text-center text-xs text-[#52525A]">
                Saves originals to your own MindSpace Google Drive folder and
                index sheet.
              </p>
            </div>
          )}

          {authError && (
            <p role="alert" className="mt-4 text-xs font-medium text-[#B23F27]">
              {authError}
            </p>
          )}
        </div>
      </main>
    );
  }

  const hasFilters = Boolean(query.trim()) || typeFilter !== "all";

  return (
    <div className="min-h-dvh">
      {/* Compact Header: Desktop shows Quick Stash + Connect Android + secondary controls; Mobile keeps Connect Android + Menu */}
      <header className="sticky top-0 z-30 border-b border-[#D9D4CA] bg-[#F4F2ED]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <MindSpaceMark size={28} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="text-base font-bold tracking-tight text-[#141416]">
                  MindSpace
                </h1>
                {config.storageMode === "demo" ? (
                  <span className="rounded-md border border-[#D9D4CA] bg-white px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[#52525A]">
                    <span className="sm:hidden">Demo storage</span>
                    <span className="hidden sm:inline">
                      Demo storage · Saved on this computer
                    </span>
                  </span>
                ) : (
                  <span className="rounded-md border border-[#D1E7D8] bg-[#EDF7F1] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[#166534]">
                    Google Drive
                  </span>
                )}
              </div>
              <p className="truncate font-mono-tech text-[11px] text-[#52525A]">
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
              className="hidden min-h-10 items-center gap-1.5 rounded-xl bg-[#C84B31] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#B23F27] active:translate-y-px md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Quick Stash
            </button>

            {/* Connect Android (always easy to find on desktop and phone) */}
            <button
              type="button"
              onClick={() => setPairModalOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#D9D4CA] bg-white px-3 py-2 text-xs font-semibold text-[#141416] transition-colors hover:bg-[#EAE6DE]"
            >
              <Smartphone
                className="h-3.5 w-3.5 text-[#C84B31]"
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
                    ? "border-[#C84B31] bg-[#FAF0ED] text-[#141416]"
                    : "border-[#D9D4CA] bg-white text-[#52525A] hover:bg-[#EAE6DE] hover:text-[#141416]"
                }`}
              >
                <Sparkles
                  className={`h-3.5 w-3.5 ${
                    user.aiOptIn ? "text-[#C84B31]" : "text-[#52525A]"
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
                  className="min-h-10 rounded-xl border border-[#D9D4CA] bg-white px-2.5 py-2 text-xs font-semibold text-[#141416]"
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
                onClick={handleSignOut}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[#D9D4CA] bg-white px-2.5 py-2 text-xs font-medium text-[#52525A] hover:bg-[#EAE6DE] hover:text-[#141416]"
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
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#D9D4CA] bg-white text-[#141416] hover:bg-[#EAE6DE]"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>

              {mobileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-2xl border border-[#D9D4CA] bg-white p-2 shadow-xl"
                >
                  <div className="border-b border-[#EAE6DE] px-2.5 py-2">
                    <p className="font-mono-tech text-[10px] uppercase tracking-wider text-[#52525A]">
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
                    className="mt-1 flex min-h-11 w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[#141416] hover:bg-[#F4F2ED]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sparkles
                        className="h-4 w-4 text-[#C84B31]"
                        aria-hidden="true"
                      />
                      Gemini AI
                    </span>
                    <span className="font-mono-tech text-[11px] text-[#52525A]">
                      {user.aiOptIn ? "On" : "Off"}
                    </span>
                  </button>

                  {config.storageMode === "demo" && demoAccounts.length > 1 && (
                    <div className="mt-1 border-t border-[#EAE6DE] pt-1.5">
                      <p className="px-2.5 py-1 font-mono-tech text-[10px] uppercase tracking-wider text-[#52525A]">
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
                              ? "bg-[#F4F2ED] font-semibold text-[#141416]"
                              : "text-[#52525A] hover:bg-[#F4F2ED]"
                          }`}
                        >
                          <span className="truncate">{acc.name}</span>
                          {acc.id === user.id && (
                            <Check
                              className="h-3.5 w-3.5 text-[#C84B31]"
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
                    className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-xl border-t border-[#EAE6DE] px-2.5 py-2 text-left text-xs font-semibold text-[#B23F27] hover:bg-[#FAF0ED]"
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
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525A]"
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
              className="min-h-12 w-full rounded-2xl border border-[#D9D4CA] bg-white py-3 pl-11 pr-12 text-sm text-[#141416] placeholder:text-[#52525A] focus:border-[#C84B31]"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-[#52525A] hover:bg-[#EAE6DE] hover:text-[#141416]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 rounded-md border border-[#D9D4CA] bg-[#F4F2ED] px-1.5 py-0.5 font-mono-tech text-[11px] text-[#52525A] sm:inline-block">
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
                      ? "bg-[#141416] text-white"
                      : "border border-[#D9D4CA] bg-white text-[#52525A] hover:bg-[#EAE6DE] hover:text-[#141416]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <p className="font-mono-tech text-xs text-[#52525A]">
              {items.length} {items.length === 1 ? "item" : "items"}
            </p>
          </div>
        </section>

        {/* Error state */}
        {loadError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAD7A4] bg-[#FEF7E6] px-4 py-3 text-xs text-[#141416]"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[#854D0E]"
                aria-hidden="true"
              />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchItems()}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[#141416] px-3.5 py-1.5 font-semibold text-white hover:bg-[#27272A]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {/* Loading skeleton / Empty / No results / Raindrop-style Compact List */}
        {loadingItems && items.length === 0 ? (
          <div
            aria-label="Loading captures"
            className="divide-y divide-[#EAE6DE] overflow-hidden rounded-2xl border border-[#D9D4CA] bg-white"
          >
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="flex items-center gap-3.5 p-4">
                <div className="h-14 w-14 shrink-0 rounded-xl bg-[#EAE6DE]" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-[#EAE6DE]" />
                  <div className="h-3 w-1/2 rounded bg-[#EAE6DE]" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 && hasFilters ? (
          <div className="rounded-2xl border border-[#D9D4CA] bg-white p-8 text-center sm:p-12">
            <p className="text-sm font-semibold text-[#141416]">
              No captures match
              {query.trim() ? ` "${query.trim()}"` : " this filter"}.
            </p>
            <p className="mt-1.5 text-xs text-[#52525A]">
              Try another keyword or show all capture types.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setTypeFilter("all");
              }}
              className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-[#D9D4CA] bg-[#F4F2ED] px-4 py-2 text-xs font-semibold text-[#141416] hover:bg-[#EAE6DE]"
            >
              Clear search &amp; filters
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D9D4CA] bg-white/80 p-8 text-center sm:p-12">
            <div className="mx-auto flex justify-center">
              <MindSpaceMark size={36} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#141416]">
              Your MindSpace inbox is ready
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#52525A]">
              Share a screenshot, link, or text note from your Samsung phone,
              paste with <kbd className="font-mono-tech">Ctrl+V</kbd>, or use
              Quick Stash.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={openQuickStash}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#C84B31] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B23F27]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Save a capture
              </button>
              <button
                type="button"
                onClick={() => setPairModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#D9D4CA] bg-white px-4 py-2 text-xs font-semibold text-[#141416] hover:bg-[#EAE6DE]"
              >
                <Smartphone
                  className="h-3.5 w-3.5 text-[#C84B31]"
                  aria-hidden="true"
                />
                Connect Android
              </button>
            </div>
          </div>
        ) : (
          <ul
            aria-label="Captured items"
            className="divide-y divide-[#EAE6DE] overflow-hidden rounded-2xl border border-[#D9D4CA] bg-white"
          >
            {items.map((item) => {
              const originalHref =
                item.type === "image"
                  ? item.storageMode === "google" && item.driveWebViewLink
                    ? item.driveWebViewLink
                    : `/api/items/${item.id}/file`
                  : item.sourceUrl || null;

              const hasCopyable = Boolean(
                item.sourceUrl || item.rawText || item.userNote
              );

              const domain = item.sourceUrl ? extractDomain(item.sourceUrl) : "";
              const excerpt =
                item.type === "link"
                  ? item.userNote || item.sourceUrl
                  : item.type === "text"
                    ? item.rawText || item.userNote
                    : item.userNote ||
                      (item.extractedText ? `OCR: ${item.extractedText}` : "");

              return (
                <li key={item.id}>
                  <article className="flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-[#F4F2ED]/55 sm:items-center sm:gap-4 sm:px-4 sm:py-3.5">
                    {/* Clickable row body (opens spacious detail panel) */}
                    <button
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left sm:items-center sm:gap-4"
                    >
                      {/* Left compact thumbnail / type visual */}
                      {item.type === "image" ? (
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#D9D4CA] bg-[#EAE6DE] sm:h-16 sm:w-16">
                          <img
                            src={`/api/items/${item.id}/file`}
                            alt={item.title || "Screenshot capture"}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : item.type === "link" ? (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D9D4CA] bg-[#F4F2ED] sm:h-14 sm:w-14">
                          <Link2
                            className="h-5 w-5 text-[#C84B31]"
                            aria-hidden="true"
                          />
                        </div>
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D9D4CA] bg-[#F4F2ED] sm:h-14 sm:w-14">
                          <FileText
                            className="h-5 w-5 text-[#141416]"
                            aria-hidden="true"
                          />
                        </div>
                      )}

                      {/* Center title + domain/excerpt + date/status/tags */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <h2 className="wrap-anywhere line-clamp-1 text-sm font-semibold text-[#141416]">
                            {item.title || "Untitled capture"}
                          </h2>
                          <time
                            dateTime={item.captureTime}
                            className="shrink-0 font-mono-tech text-[11px] text-[#52525A]"
                          >
                            {formatShortTimestamp(item.captureTime)}
                          </time>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#52525A]">
                          {domain && (
                            <span className="wrap-anywhere font-mono-tech text-[11px] font-medium text-[#C84B31]">
                              {domain}
                            </span>
                          )}
                          {excerpt && excerpt !== domain && (
                            <span className="wrap-anywhere line-clamp-1 text-xs text-[#52525A]">
                              {domain ? `· ${excerpt}` : excerpt}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {item.status !== "saved" ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#EAD7A4] bg-[#FEF7E6] px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-[#854D0E]">
                              Failed · Tap to retry
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono-tech text-[11px] font-medium text-[#166534]">
                              <span
                                className="h-1.5 w-1.5 rounded-full bg-[#166534]"
                                aria-hidden="true"
                              />
                              Saved
                            </span>
                          )}

                          {item.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="max-w-full truncate rounded-md bg-[#EAE6DE] px-2 py-0.5 font-mono-tech text-[10px] font-medium text-[#141416]"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>

                    {/* Right quick row actions */}
                    <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                      {item.status !== "saved" && (
                        <button
                          type="button"
                          onClick={(e) => handleQuickRetry(e, item.id)}
                          aria-label="Retry sync"
                          title="Retry sync"
                          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#854D0E] hover:bg-[#FEF7E6]"
                        >
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                      {hasCopyable && (
                        <button
                          type="button"
                          onClick={(e) => handleQuickCopy(e, item)}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#52525A] hover:bg-[#EAE6DE] hover:text-[#141416]"
                          aria-label="Copy link or text"
                          title="Copy link or text"
                        >
                          {copiedId === item.id ? (
                            <Check
                              className="h-4 w-4 text-[#166534]"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      )}
                      {originalHref && (
                        <a
                          href={originalHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#52525A] hover:bg-[#EAE6DE] hover:text-[#141416]"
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
        )}
      </main>

      {/* Phone Web: thumb-reachable primary Save action */}
      <button
        type="button"
        onClick={openQuickStash}
        aria-label="Save to MindSpace"
        className="fixed bottom-5 right-4 z-30 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#C84B31] px-5 py-3 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#B23F27] active:translate-y-px md:hidden"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Save
      </button>

      {/* On-demand Quick Stash Composer (preserves global Ctrl+V & drag-drop) */}
      <QuickStashBar
        open={stashOpen}
        onOpen={openQuickStash}
        onClose={closeQuickStash}
        onCaptured={fetchItems}
        aiActive={user.aiOptIn && config.geminiConfigured}
      />

      {/* AI Opt-In Modal */}
      {aiConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141416]/40 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-optin-title"
          onClick={() => setAiConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D9D4CA] bg-white p-6 shadow-xl"
          >
            <div className="flex items-center gap-2">
              <Sparkles
                className="h-5 w-5 text-[#C84B31]"
                aria-hidden="true"
              />
              <h2
                id="ai-optin-title"
                className="text-sm font-bold text-[#141416]"
              >
                Enable Gemini AI organization?
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-[#52525A]">
              When enabled, MindSpace sends newly saved screenshots, notes, and
              links to your server&rsquo;s Gemini provider after saving the
              original. Gemini extracts visible text from screenshots and
              suggests titles, summaries, and tags so you can search inside
              images (for example, finding &ldquo;Kullu&rdquo; in a trek
              screenshot).
            </p>
            {!config.geminiConfigured && (
              <div className="rounded-xl border border-[#EAD7A4] bg-[#FEF7E6] p-3 text-xs text-[#141416]">
                Note: <code className="font-mono-tech">GEMINI_API_KEY</code> is
                currently not set on this server. You can opt in now, and
                originals will still save normally.
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAiConfirmOpen(false)}
                className="min-h-10 rounded-xl border border-[#D9D4CA] px-4 py-2 text-xs font-semibold text-[#52525A] hover:bg-[#EAE6DE] hover:text-[#141416]"
              >
                Keep off
              </button>
              <button
                type="button"
                onClick={() => void handleToggleAi(true)}
                className="min-h-10 rounded-xl bg-[#C84B31] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B23F27]"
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
      />

      <PairAndroidModal
        open={pairModalOpen}
        onClose={() => setPairModalOpen(false)}
      />
    </div>
  );
}
