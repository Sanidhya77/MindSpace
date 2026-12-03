"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Smartphone } from "lucide-react";
import { MindSpaceMark } from "@/components/MindSpaceMark";

interface SessionInfo {
  authenticated: boolean;
  user: { id: string; email: string; name: string } | null;
  config: { storageMode: "demo" | "google" };
  demoAccounts: Array<{ id: string; email: string; name: string }>;
}

export default function PairPage() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [redirectUri, setRedirectUri] = useState<string>("mindspace://pair");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState<string>("Android Phone");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = params.get("redirect");
    if (r && (r.startsWith("mindspace://") || r.startsWith("savelater://"))) {
      setRedirectUri(r);
    }
    setChallenge(params.get("challenge"));
    if (params.get("device")) {
      setDeviceName(params.get("device")!.slice(0, 60));
    }

    void fetch("/api/auth/session")
      .then((res) => {
        if (!res.ok) throw new Error("Failed to check session");
        return res.json();
      })
      .then((data: SessionInfo) => setSession(data))
      .catch(() => setLoadError("Could not reach the MindSpace server."));
  }, []);

  const handleDemoSignIn = async (accountId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId }),
      });
      if (res.ok) {
        const sRes = await fetch("/api/auth/session");
        setSession((await sRes.json()) as SessionInfo);
      } else {
        setError("Could not sign in to demo account.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/mobile/pair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceName,
          codeChallenge: challenge,
        }),
      });
      const data = (await res.json()) as {
        code?: string;
        serverUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.code) {
        setError(data.error || "Failed to generate pairing code.");
        return;
      }
      setCode(data.code);
      setServerUrl(data.serverUrl || window.location.origin);
      const target = `${redirectUri}?code=${encodeURIComponent(data.code)}&server=${encodeURIComponent(data.serverUrl || window.location.origin)}`;
      window.location.href = target;
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
        <div className="space-y-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
          <p className="text-sm font-semibold text-[var(--status-err-fg)]">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-11 items-center rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
        <div className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
          <div className="flex items-center gap-2.5">
            <MindSpaceMark size={28} />
            <div className="h-4 w-40 rounded bg-[var(--bg-subtle)]" />
          </div>
          <div className="h-10 w-full rounded-xl bg-[var(--bg-subtle)]" />
          <div className="h-11 w-full rounded-xl bg-[var(--bg-subtle)]" />
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="space-y-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <MindSpaceMark size={28} />
            <div>
              <h1 className="text-base font-bold text-[var(--ink-primary)]">
                Pair MindSpace Android
              </h1>
              <p className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                {session.config.storageMode === "demo"
                  ? "Demo storage · Saved on this computer"
                  : "Google Drive + Sheet"}
              </p>
            </div>
          </div>
          <Smartphone className="h-4 w-4 text-[var(--accent-vermilion)]" aria-hidden="true" />
        </div>

        {!session.authenticated ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              Choose the account your Android phone should send captures to.
              Google OAuth secrets remain strictly on this server.
            </p>
            {session.config.storageMode === "google" ? (
              <a
                href={`/api/auth/google/login?next=${encodeURIComponent(
                  typeof window !== "undefined"
                    ? window.location.pathname + window.location.search
                    : "/pair"
                )}`}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-4 py-3 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90"
              >
                Sign in with Google
              </a>
            ) : (
              <div className="flex flex-col gap-2.5">
                {session.demoAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => handleDemoSignIn(acc.id)}
                    disabled={busy}
                    className="flex min-h-12 w-full flex-col items-start justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-4 py-2.5 text-left transition-colors hover:border-[var(--accent-vermilion)] hover:bg-[var(--bg-surface)] disabled:opacity-60"
                  >
                    <span className="text-xs font-semibold text-[var(--ink-primary)]">
                      Continue as {acc.name}
                    </span>
                    <span className="font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                      {acc.email}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : code ? (
          <div className="space-y-3 rounded-2xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] p-4">
            <div className="flex items-center gap-2 text-[var(--status-ok-fg)]">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-semibold">
                Approved for {session.user?.email}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--ink-primary)]">
              Returning you to MindSpace on Android. If your browser stays here,
              enter this code in the app:
            </p>
            <p className="font-mono-tech text-lg font-bold tracking-widest text-[var(--ink-primary)]">
              {code}
            </p>
            <p className="wrap-anywhere font-mono-tech text-[11px] text-[var(--ink-secondary)]">
              Backend URL: {serverUrl}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/80 p-3.5">
              <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[var(--ink-secondary)]">
                Signed in account
              </p>
              <p className="wrap-anywhere text-sm font-semibold text-[var(--ink-primary)]">
                {session.user?.email}
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Device: <strong className="text-[var(--ink-primary)]">{deviceName}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={handleApprove}
              disabled={busy}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-vermilion)] px-4 py-3 text-xs font-semibold text-white hover:bg-[var(--accent-vermilion-hover)] disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Approve &amp; return to MindSpace
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-[var(--status-err-fg)]">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
