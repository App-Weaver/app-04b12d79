"use client";

import { useState } from "react";
import { isEmbeddedInHub, type GameProgressReport } from "@/lib/hub-bridge";

interface HubTransferCardProps {
  reports: GameProgressReport[];
}

interface TransferResult {
  code: string;
  deepLink: string;
  count: number;
}

export function HubTransferCard({ reports }: HubTransferCardProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TransferResult | null>(null);
  const [copied, setCopied] = useState(false);

  if (isEmbeddedInHub() || reports.length === 0) {
    return null;
  }
  const days = new Set(reports.map(({ date }) => date)).size;

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/hub-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reports }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        deepLink?: string;
        count?: number;
        reason?: string;
      };
      if (!res.ok || !data.ok || !data.code || !data.deepLink) {
        setError("Could not generate transfer code. Please try again.");
        return;
      }
      setResult({
        code: data.code,
        deepLink: data.deepLink,
        count: data.count ?? reports.length,
      });
    } catch {
      setError("Network error while creating transfer code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
      <div className="text-xs font-extrabold tracking-tight">Transfer to The Margin</div>
      <p className="mt-0.5 text-[11px] text-[var(--muted)]">
        Move your browser history ({days} {days === 1 ? "day" : "days"}) into
        The Margin app without creating an account.
      </p>

      {result ? (
        <div className="mt-2.5 flex flex-col gap-2">
          <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2">
            <span className="font-mono text-base font-extrabold tracking-[0.25em]">
              {result.code}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(result.code)}
              className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-[11px] font-bold"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={result.deepLink}
              className="inline-flex items-center justify-center rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-white"
            >
              Open in The Margin
            </a>
            <span className="text-[10px] text-[var(--muted)]">
              One-time code expires in 10 minutes.
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-2.5 flex flex-col gap-1.5">
          {error && <p className="text-[11px] font-medium text-red-600">{error}</p>}
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="inline-flex w-fit items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-bold transition hover:border-[var(--primary)] disabled:opacity-50"
          >
            {loading ? "Generating code…" : "Generate 10-Min Transfer Code"}
          </button>
        </div>
      )}
    </div>
  );
}
