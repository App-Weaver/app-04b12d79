"use client";

import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import Link from "next/link";
import { hasHubApiBackend, isEmbeddedInHub } from "@/lib/hub-bridge";
import { buildDailyProgressReports } from "@/lib/hub-progress";
import { HubTransferCard } from "./hub-transfer-card";
import {
  ArrowRight,
  BookMarked,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  Download,
  Gift,
  Lock,
  Play,
  Repeat,
  Settings,
  Share2,
  Smartphone,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  PHRASE_CATEGORIES,
  TIER_CONFIG,
  TIER_ORDER,
  type Puzzle,
  type Tier,
} from "@/engine/types";
import { getAllPhrases } from "@/engine/generator";
import { getHolidayPuzzleId, HOLIDAY_PHRASES } from "@/engine/holiday";
import type {
  DailyLeaderboardEntry,
  LeaderboardEntry,
  SolveRecord,
} from "@/lib/letterline-db";
import {
  buildShareCard,
  formatDuration,
  getUnlockedPhrases,
  type MetaStats,
  type Milestone,
  type PhraseCollectionProgress,
} from "@/lib/meta";
import type { ThemeMode } from "@/lib/storage";
import { SignOutButton } from "@/components/sign-out-button";

export interface SessionUserInfo {
  id: string;
  email: string;
  name: string;
}

const STAMP_SPARKLES = [
  { sx: "-34px", sy: "-26px", color: "var(--primary)", delay: "170ms" },
  { sx: "36px", sy: "-24px", color: "var(--end-bg)", delay: "190ms" },
  { sx: "-40px", sy: "8px", color: "var(--start-bg)", delay: "210ms" },
  { sx: "42px", sy: "10px", color: "var(--primary)", delay: "180ms" },
  { sx: "-22px", sy: "32px", color: "var(--end-bg)", delay: "230ms" },
  { sx: "24px", sy: "30px", color: "var(--start-bg)", delay: "200ms" },
  { sx: "0px", sy: "-36px", color: "var(--end-bg)", delay: "160ms" },
  { sx: "0px", sy: "36px", color: "var(--primary)", delay: "220ms" },
] as const;

interface VictorySheetProps {
  puzzle: Puzzle;
  solveSeconds: number;
  hintsUsed: number;
  meta: MetaStats;
  newlyUnlockedStamps: Milestone[];
  isNewPhraseDiscovery: boolean;
  phraseProgress: PhraseCollectionProgress;
  holidayProgress?: {
    solvedCount: number;
    totalCount: number;
    daysRemaining: number;
    nextUnsolvedIndex: number | null;
  };
  nextTier: Tier | null;
  onClose: () => void;
  onPlayNextTier: (tier: Tier) => void;
  onPlayUnlimited: () => void;
  onPlayHolidayIndex?: (index: number) => void;
  onOpenHolidayDrawer?: () => void;
}

export function VictorySheet({
  puzzle,
  solveSeconds,
  hintsUsed,
  meta,
  newlyUnlockedStamps,
  isNewPhraseDiscovery,
  phraseProgress,
  holidayProgress,
  nextTier,
  onClose,
  onPlayNextTier,
  onPlayUnlimited,
  onPlayHolidayIndex,
  onOpenHolidayDrawer,
}: VictorySheetProps) {
  const [copied, setCopied] = useState(false);

  const shareText = buildShareCard(puzzle, solveSeconds, hintsUsed);

  async function handleShare() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Letterline", text: shareText });
        return;
      } catch {
        // Fallback to clipboard if user cancels or share fails
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const milestone = meta.nextMilestone;
  const pct = milestone
    ? Math.min(100, Math.round((milestone.current / milestone.target) * 100))
    : 100;
  const tierPct =
    phraseProgress.tierTotal > 0
      ? Math.min(
          100,
          Math.round(
            (phraseProgress.tierUnlocked / phraseProgress.tierTotal) * 100,
          ),
        )
      : 0;
  const categoryPct =
    phraseProgress.categoryTotal > 0
      ? Math.min(
          100,
          Math.round(
            (phraseProgress.categoryUnlocked / phraseProgress.categoryTotal) *
              100,
          ),
        )
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Puzzle solved"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl 2xl:max-w-lg 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--start-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--start-bg)]">
              <Check className="h-3.5 w-3.5" />
              Path Complete
            </span>
            <h2 className="mt-1.5 font-sans text-xl font-extrabold tracking-tight text-[var(--foreground)]">
              “{puzzle.phrase}”
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close summary"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Crisp Run Stats */}
        <div className="mb-4 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-center">
            <div className="font-mono text-lg font-extrabold text-[var(--foreground)]">
              {formatDuration(solveSeconds)}
            </div>
            <div className="text-[11px] text-[var(--muted)]">Time</div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-center">
            <div className="font-mono text-lg font-extrabold text-[var(--foreground)]">
              {meta.totalSolved}
            </div>
            <div className="text-[11px] text-[var(--muted)]">Solved</div>
          </div>
        </div>

        {/* Phrase Discovery & Collection Progress (or Holiday Event Progress) */}
        {puzzle.mode === "holiday" && holidayProgress ? (
          <div className="animate-notice-in mb-4 rounded-2xl border border-[var(--primary)]/40 bg-gradient-to-br from-[var(--start-soft)]/70 via-[var(--surface)] to-[var(--primary-soft)]/70 p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--foreground)]">
                <Gift className="h-4 w-4 text-[var(--primary)]" />
                {holidayProgress.solvedCount >= holidayProgress.totalCount
                  ? "Holiday Event Complete!"
                  : "Holiday Event Progress"}
              </span>
              <span className="font-mono text-xs font-extrabold text-[var(--start-bg)]">
                {holidayProgress.solvedCount}/{holidayProgress.totalCount}
              </span>
            </div>
            <p className="text-[11px] leading-snug text-[var(--muted)]">
              {holidayProgress.solvedCount >= holidayProgress.totalCount
                ? "You completed every holiday phrase before Dec 31!"
                : `${holidayProgress.totalCount - holidayProgress.solvedCount} phrase${holidayProgress.totalCount - holidayProgress.solvedCount === 1 ? "" : "s"} left · ${holidayProgress.daysRemaining} day${holidayProgress.daysRemaining === 1 ? "" : "s"} remaining`}
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[var(--start-bg)] to-[var(--primary)] transition-all duration-300 motion-reduce:transition-none"
                style={{
                  width: `${Math.min(100, Math.round((holidayProgress.solvedCount / Math.max(1, holidayProgress.totalCount)) * 100))}%`,
                }}
              />
            </div>
          </div>
        ) : (
        <div
          className={`mb-4 rounded-2xl border p-3 transition-colors ${
            isNewPhraseDiscovery
              ? "animate-notice-in border-[var(--start-bg)]/45 bg-[var(--start-soft)]/55"
              : "border-[var(--border)] bg-[var(--background)]"
          }`}
        >
          {isNewPhraseDiscovery ? (
            <div className="mb-2.5 flex items-start gap-2">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--start-bg)] text-[var(--start-ink)]">
                <BookMarked className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[var(--foreground)]">
                  New Phrase Discovered!
                </div>
                <p className="text-[11px] leading-snug text-[var(--muted)]">
                  First time completing this phrase — added to your Phrasebook.
                </p>
              </div>
            </div>
          ) : (
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[var(--muted)] uppercase">
              <BookMarked className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>Phrasebook Progress</span>
            </div>
          )}

          <div className="space-y-2">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--foreground)]">
                  {TIER_CONFIG[puzzle.tier].label} ({TIER_CONFIG[puzzle.tier].shortLabel})
                </span>
                <span className="font-mono text-[11px] font-bold text-[var(--primary)]">
                  {phraseProgress.tierUnlocked}/{phraseProgress.tierTotal} phrases
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300 motion-reduce:transition-none"
                  style={{ width: `${tierPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--foreground)]">
                  {puzzle.category}
                </span>
                <span className="font-mono text-[11px] font-bold text-[var(--start-bg)]">
                  {phraseProgress.categoryUnlocked}/{phraseProgress.categoryTotal} phrases
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full bg-[var(--start-bg)] transition-all duration-300 motion-reduce:transition-none"
                  style={{ width: `${categoryPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Newly Earned Stationery Stamp Celebration */}
        {newlyUnlockedStamps.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="relative mb-4 overflow-hidden rounded-2xl border-2 border-[var(--primary)] bg-gradient-to-br from-[var(--primary-soft)]/80 via-[var(--surface)] to-[var(--end-soft)]/60 p-3 shadow-sm"
          >
            {/* Shimmer sweep */}
            <div
              aria-hidden="true"
              className="animate-stamp-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent motion-reduce:hidden"
            />
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-extrabold tracking-widest text-[var(--primary)] uppercase">
                {newlyUnlockedStamps.length > 1
                  ? `${newlyUnlockedStamps.length} New Stamps Earned!`
                  : "New Stamp Earned!"}
              </span>
              <span className="font-mono text-[10px] font-bold text-[var(--end-bg)]">
                ✦ INKED
              </span>
            </div>
            <div className="space-y-2.5">
              {newlyUnlockedStamps.map((stamp, idx) => {
                const delayMs = 140 + idx * 140;
                return (
                  <div
                    key={stamp.id}
                    className="flex items-center gap-3"
                  >
                    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                      {/* Expanding ink ring */}
                      <span
                        aria-hidden="true"
                        style={{ animationDelay: `${delayMs + 120}ms` }}
                        className="animate-stamp-ring pointer-events-none absolute inset-0 rounded-full border-2 border-[var(--primary)] motion-reduce:hidden"
                      />
                      {/* Radial ink sparkles */}
                      {STAMP_SPARKLES.map((sp, spIdx) => (
                        <span
                          key={spIdx}
                          aria-hidden="true"
                          style={
                            {
                              "--sx": sp.sx,
                              "--sy": sp.sy,
                              backgroundColor: sp.color,
                              animationDelay: `${delayMs + 80 + spIdx * 18}ms`,
                            } as CSSProperties
                          }
                          className="animate-stamp-sparkle pointer-events-none absolute top-1/2 left-1/2 h-1.5 w-1.5 rounded-full motion-reduce:hidden"
                        />
                      ))}
                      {/* Rubber-stamp impression seal */}
                      <div
                        style={{ animationDelay: `${delayMs}ms` }}
                        className="animate-stamp-press relative z-10 flex h-11 w-11 items-center justify-center rounded-full border-2 border-dashed border-[var(--primary)] bg-[var(--surface)] text-xl font-bold text-[var(--primary)] shadow-sm"
                      >
                        {stamp.stampIcon}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-[var(--foreground)]">
                        {stamp.title}
                      </div>
                      <p className="text-xs text-[var(--muted)]">
                        {stamp.subtitle}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Unfinished Momentum: Single Closest Upcoming Milestone */}
        {milestone && newlyUnlockedStamps.length === 0 && (
          <div className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--foreground)]">
                Next Stamp: {milestone.stampIcon} {milestone.title}
              </span>
              <span className="font-mono font-bold text-[var(--primary)]">
                {milestone.current}/{milestone.target}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--muted)]">
              {milestone.subtitle}
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Primary 1-Tap Actions */}
        <div className="flex flex-col gap-2">
          {puzzle.mode === "holiday" && holidayProgress ? (
            <>
              {holidayProgress.nextUnsolvedIndex !== null && onPlayHolidayIndex ? (
                <button
                  type="button"
                  onClick={() =>
                    onPlayHolidayIndex(holidayProgress.nextUnsolvedIndex!)
                  }
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
                >
                  <Gift className="h-4 w-4" />
                  Next Holiday Phrase (#{holidayProgress.nextUnsolvedIndex + 1})
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : null}
              {onOpenHolidayDrawer && (
                <button
                  type="button"
                  onClick={onOpenHolidayDrawer}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--start-bg)]/50 bg-[var(--start-soft)] px-4 py-2.5 text-sm font-bold text-[var(--start-bg)] transition hover:opacity-90 active:scale-[0.98]"
                >
                  <Gift className="h-4 w-4" />
                  View All {holidayProgress.totalCount} Holiday Phrases
                </button>
              )}
            </>
          ) : nextTier && puzzle.mode !== "unlimited" ? (
            <>
              <button
                type="button"
                onClick={() => onPlayNextTier(nextTier)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
              >
                Try Harder Daily: {TIER_CONFIG[nextTier].label} ({TIER_CONFIG[nextTier].shortLabel})
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onPlayUnlimited}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--primary)]/50 bg-[var(--primary-soft)] px-4 py-2.5 text-sm font-bold text-[var(--primary)] transition hover:bg-[var(--primary-soft)]/80 active:scale-[0.98]"
              >
                <Repeat className="h-4 w-4" />
                Practice More {TIER_CONFIG[puzzle.tier].label} ({TIER_CONFIG[puzzle.tier].shortLabel})
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onPlayUnlimited}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] px-4 py-3 text-sm font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
            >
              <Repeat className="h-4 w-4" />
              Practice More {TIER_CONFIG[puzzle.tier].label} ({TIER_CONFIG[puzzle.tier].shortLabel})
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleShare()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-[0.98]"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-[var(--start-bg)]" />
                Copied Spoiler-Free Card
              </>
            ) : (
              <>
                {typeof navigator !== "undefined" && "share" in navigator ? (
                  <Share2 className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                Share Result Card
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ArchiveDrawerProps {
  todayDateStr: string;
  selectedDateStr: string;
  solves: SolveRecord[];
  onSelectDateTier: (dateStr: string, tier: Tier) => void;
  onPlayUnlimited: (tier: Tier) => void;
  onClose: () => void;
}

export function ArchiveDrawer({
  todayDateStr,
  selectedDateStr,
  solves,
  onSelectDateTier,
  onPlayUnlimited,
  onClose,
}: ArchiveDrawerProps) {
  const solvedMap = new Set(solves.map((s) => `${s.dateStr}:${s.tier}`));

  // Last 21 days ending today
  const dates: string[] = [];
  const [y, m, d] = todayDateStr.split("-").map(Number);
  const base = new Date(y, (m || 1) - 1, d || 1);
  for (let i = 0; i < 21; i++) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
      dt.getDate(),
    ).padStart(2, "0")}`;
    dates.push(ds);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Archive and Unlimited Practice"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl 2xl:max-w-xl 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-[var(--primary)]" />
            <h2 className="text-lg font-extrabold text-[var(--foreground)]">
              Archive & Practice
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close archive"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Unlimited Practice Quick Launch */}
        <div className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
          <div className="mb-2 text-xs font-bold tracking-wide text-[var(--muted)] uppercase">
            Unlimited Practice (Fresh Seed)
          </div>
          <div className="grid grid-cols-3 gap-2">
            {TIER_ORDER.map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => {
                  onPlayUnlimited(tier);
                  onClose();
                }}
                className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-2 text-xs font-bold text-[var(--foreground)] transition hover:border-[var(--primary)] hover:bg-[var(--primary-soft)] active:scale-95"
              >
                {TIER_CONFIG[tier].label}
                <span className="block font-mono text-[10px] text-[var(--muted)]">
                  {TIER_CONFIG[tier].shortLabel}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Past 21 Daily Editions */}
        <div className="text-xs font-bold tracking-wide text-[var(--muted)] uppercase">
          Daily Editions
        </div>
        <div className="mt-2 space-y-2">
          {dates.map((ds) => {
            const isToday = ds === todayDateStr;
            const isSelected = ds === selectedDateStr;
            return (
              <div
                key={ds}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                  isSelected
                    ? "border-[var(--primary)] bg-[var(--primary-soft)]/50"
                    : "border-[var(--border)] bg-[var(--background)]"
                }`}
              >
                <div className="text-xs font-semibold text-[var(--foreground)]">
                  <span className="font-mono">{ds}</span>
                  {isToday && (
                    <span className="ml-1.5 rounded-full bg-[var(--primary)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--primary-ink)]">
                      Today
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {TIER_ORDER.map((tier) => {
                    const done = solvedMap.has(`${ds}:${tier}`);
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => {
                          onSelectDateTier(ds, tier);
                          onClose();
                        }}
                        className={`flex h-9 min-w-[44px] items-center justify-center rounded-lg border px-2 font-mono text-xs font-bold transition active:scale-95 ${
                          done
                            ? "border-[var(--start-bg)] bg-[var(--start-soft)] text-[var(--start-bg)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[var(--primary)]"
                        }`}
                      >
                        {done ? "✓" : TIER_CONFIG[tier].shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface StatsDrawerProps {
  meta: MetaStats;
  solves: SolveRecord[];
  displayName: string;
  playerId: string;
  sessionUser: SessionUserInfo | null;
  todayDateStr: string;
  activeDateStr: string;
  currentTier: Tier;
  onChangeDisplayName: (name: string) => void;
  onStartPracticeCategory: (tier: Tier, category: string) => void;
  onClose: () => void;
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const nd = String(dt.getUTCDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

function maskPhrase(phrase: string): string {
  return phrase
    .split(" ")
    .map((word) => word.replace(/[A-Z]/g, "•"))
    .join("  ");
}

export function StatsDrawer({
  meta,
  solves,
  displayName,
  playerId,
  sessionUser,
  todayDateStr,
  activeDateStr,
  currentTier,
  onChangeDisplayName,
  onStartPracticeCategory,
  onClose,
}: StatsDrawerProps) {
  const [tab, setTab] = useState<"stats" | "phrasebook" | "leaderboard">("stats");
  const [pbCategory, setPbCategory] = useState<string>("All");
  const [pbTier, setPbTier] = useState<Tier | "all">("all");
  const [nameInput, setNameInput] = useState(
    displayName || sessionUser?.name || "",
  );
  const [lbScope, setLbScope] = useState<"daily" | "all-time">("daily");
  const [lbDateStr, setLbDateStr] = useState(activeDateStr || todayDateStr);
  const [lbTier, setLbTier] = useState<Tier>(currentTier);
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [dailyEntries, setDailyEntries] = useState<DailyLeaderboardEntry[]>([]);
  const [lbConfigured, setLbConfigured] = useState(true);
  const [lbLoading, setLbLoading] = useState(false);
  const [lbSaving, setLbSaving] = useState(false);
  const [lbStatus, setLbStatus] = useState<string | null>(null);

  const allPhrases = useMemo(() => getAllPhrases(), []);
  const unlockedSet = useMemo(() => getUnlockedPhrases(solves), [solves]);
  const filteredPhrases = useMemo(() => {
    return allPhrases
      .filter((entry) => {
        if (pbCategory !== "All" && entry.category !== pbCategory) return false;
        if (pbTier !== "all" && entry.tier !== pbTier) return false;
        return true;
      })
      .sort((a, b) => {
        const aUnlocked = unlockedSet.has(a.phrase) ? 1 : 0;
        const bUnlocked = unlockedSet.has(b.phrase) ? 1 : 0;
        if (aUnlocked !== bUnlocked) return bUnlocked - aUnlocked;
        return a.phrase.localeCompare(b.phrase);
      });
  }, [allPhrases, pbCategory, pbTier, unlockedSet]);

  const myEntryId = sessionUser
    ? `user:${sessionUser.id}`
    : playerId
      ? `guest:${playerId}`
      : "";

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    if (tab !== "leaderboard") return;
    let cancelled = false;
    async function load() {
      if (!hasHubApiBackend()) {
        setLbConfigured(false);
        setLbLoading(false);
        return;
      }
      setLbLoading(true);
      try {
        if (lbScope === "daily") {
          const params = new URLSearchParams({
            scope: "daily",
            date: lbDateStr,
            tier: lbTier,
          });
          const r = await fetch(`/api/leaderboard?${params.toString()}`, {
            cache: "no-store",
          });
          const data = (await r.json()) as {
            configured?: boolean;
            entries?: DailyLeaderboardEntry[];
          };
          if (cancelled) return;
          setLbConfigured(data.configured !== false);
          setDailyEntries(Array.isArray(data.entries) ? data.entries : []);
        } else {
          const r = await fetch("/api/leaderboard", { cache: "no-store" });
          const data = (await r.json()) as {
            configured?: boolean;
            entries?: LeaderboardEntry[];
          };
          if (cancelled) return;
          setLbConfigured(data.configured !== false);
          if (Array.isArray(data.entries)) {
            setEntries(data.entries);
          }
        }
      } catch {
        if (!cancelled) setLbConfigured(false);
      } finally {
        if (!cancelled) setLbLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [tab, lbScope, lbDateStr, lbTier]);

  async function handleSaveLeaderboardName(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = nameInput.trim().slice(0, 24);
    if (!trimmed) {
      setLbStatus("Enter a name to appear on the leaderboard.");
      return;
    }
    onChangeDisplayName(trimmed);
    if (!hasHubApiBackend()) {
      setLbStatus("Name saved locally. Online leaderboards are only available on the web version.");
      return;
    }
    setLbSaving(true);
    setLbStatus(null);

    // Include up to 40 recent daily/archive solves so the player's fastest daily times post immediately
    const dailySolvesPayload = solves
      .filter((s) => (s.mode === "daily" || s.mode === "archive") && Boolean(s.dateStr))
      .slice(0, 40)
      .map((s) => ({
        dateStr: s.dateStr as string,
        tier: s.tier,
        solveSeconds: s.solveSeconds,
        hintsUsed: s.hintsUsed,
        solvedAt: s.solvedAt,
      }));

    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          displayName: trimmed,
          totalSolved: meta.totalSolved,
          flawlessSolved: meta.flawlessSolved,
          activeDays: meta.activeDays,
          bestWarmupSec: meta.byTier.warmup.bestSeconds,
          bestStandardSec: meta.byTier.standard.bestSeconds,
          bestChallengeSec: meta.byTier.challenge.bestSeconds,
          bestGeniusSec: meta.byTier.genius.bestSeconds,
          dailySolves: dailySolvesPayload,
          dailyDateStr: lbDateStr,
          dailyTier: lbTier,
        }),
      });
      const data = (await res.json()) as {
        configured?: boolean;
        entries?: LeaderboardEntry[];
        dailyEntries?: DailyLeaderboardEntry[];
        error?: string;
      };
      if (data.configured === false) {
        setLbConfigured(false);
        setLbStatus("Name saved locally.");
      } else if (res.ok && Array.isArray(data.entries)) {
        setEntries(data.entries);
        if (Array.isArray(data.dailyEntries)) {
          setDailyEntries(data.dailyEntries);
        }
        setLbStatus(
          meta.totalSolved > 0
            ? "Score updated on leaderboard!"
            : "Name saved! Solve a puzzle to appear on the board.",
        );
      } else {
        setLbStatus(data.error || "Could not update leaderboard right now.");
      }
    } catch {
      setLbStatus("Name saved locally (offline).");
    } finally {
      setLbSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex h-[100dvh] w-full items-stretch justify-center bg-black/45 p-0 sm:p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Stats, Stamps, and Leaderboard"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up flex h-full max-h-[100dvh] w-full max-w-md flex-col overflow-hidden bg-[var(--surface)] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:border sm:border-[var(--border)] sm:p-5 2xl:max-w-xl 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[var(--primary)]" />
            <div>
              <h2 className="text-lg font-extrabold text-[var(--foreground)]">
                {tab === "stats"
                  ? meta.rankTitle
                  : tab === "phrasebook"
                    ? "Phrasebook"
                    : "Leaderboard"}
              </h2>
              <p className="text-xs text-[var(--muted)]">
                {tab === "stats"
                  ? "Cumulative mastery — missed days never reset progress"
                  : tab === "phrasebook"
                    ? `${unlockedSet.size} of ${allPhrases.length} idioms unlocked`
                    : lbScope === "daily"
                      ? `Fastest times for ${lbDateStr} · Sign-in optional`
                      : "Ranked by puzzles solved · Sign-in optional"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trophy menu"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Trophy Menu Tabs: My Stats | Phrasebook | Leaderboard */}
        <div
          role="tablist"
          aria-label="Trophy views"
          className="mb-4 grid shrink-0 grid-cols-3 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/80 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "stats"}
            onClick={() => setTab("stats")}
            className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
              tab === "stats"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            My Stats
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "phrasebook"}
            onClick={() => setTab("phrasebook")}
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl text-xs font-bold transition ${
              tab === "phrasebook"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <BookMarked className="h-3.5 w-3.5 text-[var(--primary)]" />
            Phrases
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "leaderboard"}
            onClick={() => setTab("leaderboard")}
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl text-xs font-bold transition ${
              tab === "leaderboard"
                ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Crown className="h-3.5 w-3.5 text-[var(--end-bg)]" />
            Leaders
          </button>
        </div>

        {tab === "stats" ? (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
            {/* Summary Metrics */}
            <div className="mb-4 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 text-center">
                <div className="font-mono text-xl font-extrabold">
                  {meta.totalSolved}
                </div>
                <div className="text-[11px] text-[var(--muted)]">Solved</div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-2.5 text-center">
                <div className="font-mono text-xl font-extrabold">
                  {meta.activeDays}
                </div>
                <div className="text-[11px] text-[var(--muted)]">
                  Days Played
                </div>
              </div>
            </div>

            {/* Best & Average Times by Tier */}
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIER_ORDER.map((t) => (
                <div
                  key={t}
                  className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-2 py-2 text-center"
                >
                  <div className="text-[10px] font-bold uppercase text-[var(--muted)]">
                    {TIER_CONFIG[t].label}
                  </div>
                  <div className="mt-1 flex items-baseline justify-center gap-1 font-mono text-xs">
                    <span className="text-[9px] font-sans font-semibold text-[var(--muted)] uppercase">
                      Avg
                    </span>
                    <span className="text-sm font-extrabold text-[var(--foreground)]">
                      {meta.byTier[t].avgSeconds !== null
                        ? formatDuration(meta.byTier[t].avgSeconds)
                        : "—"}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-center gap-1 font-mono text-[11px] text-[var(--muted)]">
                    <span className="text-[9px] font-sans font-semibold uppercase">
                      Best
                    </span>
                    <span className="font-bold">
                      {meta.byTier[t].bestSeconds !== null
                        ? formatDuration(meta.byTier[t].bestSeconds)
                        : "—"}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[var(--muted)]">
                    {meta.byTier[t].solved} solved
                  </div>
                </div>
              ))}
            </div>

            {/* Stationery Stamps Collection */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold tracking-wide text-[var(--muted)] uppercase">
                  Stationery Stamps
                </span>
                <span className="font-mono text-[11px] font-bold text-[var(--primary)]">
                  {meta.milestones.filter((m) => m.unlocked).length} /{" "}
                  {meta.milestones.length}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {meta.milestones.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-2.5 transition ${
                      m.unlocked
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]/50"
                        : "border-[var(--border)] bg-[var(--background)] opacity-75"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>
                        {m.stampIcon} {m.title}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--muted)]">
                        {m.current}/{m.target}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                      {m.subtitle}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <HubTransferCard
              reports={buildDailyProgressReports(solves, { days: 60 })}
            />
          </div>
        ) : tab === "phrasebook" ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {/* Progress Bar */}
            <div className="shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
                <span>Collection Progress</span>
                <span className="font-mono text-[var(--primary)]">
                  {unlockedSet.size} / {allPhrases.length}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                <div
                  className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((unlockedSet.size / Math.max(1, allPhrases.length)) * 100),
                    )}%`,
                  }}
                />
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex shrink-0 gap-1.5 overflow-x-auto pb-1">
              {(["All", ...PHRASE_CATEGORIES] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPbCategory(cat)}
                  className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition active:scale-95 ${
                    pbCategory === cat
                      ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-ink)]"
                      : "border-[var(--border)] bg-[var(--background)] text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Tier Filter Pills + Quick Practice Action */}
            <div className="flex shrink-0 items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPbTier("all")}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                    pbTier === "all"
                      ? "bg-[var(--surface-muted)] text-[var(--foreground)]"
                      : "text-[var(--muted)] hover:text-[var(--foreground)]"
                  }`}
                >
                  All
                </button>
                {TIER_ORDER.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPbTier(t)}
                    className={`rounded-lg px-2 py-1 font-mono text-[11px] font-bold transition ${
                      pbTier === t
                        ? "bg-[var(--surface-muted)] text-[var(--foreground)]"
                        : "text-[var(--muted)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    {TIER_CONFIG[t].shortLabel}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onStartPracticeCategory(
                    pbTier === "all" ? "standard" : pbTier,
                    pbCategory,
                  );
                  onClose();
                }}
                className="flex items-center gap-1 rounded-xl bg-[var(--primary-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--primary)] transition hover:opacity-90 active:scale-95"
              >
                <Play className="h-3 w-3 fill-current" />
                Practice
              </button>
            </div>

            {/* Phrasebook Cards */}
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {filteredPhrases.map((entry) => {
                const isUnlocked = unlockedSet.has(entry.phrase);
                return (
                  <div
                    key={entry.phrase}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                      isUnlocked
                        ? "border-[var(--primary)]/50 bg-[var(--primary-soft)]/35"
                        : "border-[var(--border)] bg-[var(--background)] opacity-75"
                    }`}
                  >
                    <div className="min-w-0">
                      <div
                        className={`truncate font-bold ${
                          isUnlocked
                            ? "text-[var(--foreground)]"
                            : "font-mono text-[11px] tracking-wider text-[var(--muted)]"
                        }`}
                      >
                        {isUnlocked ? entry.phrase : maskPhrase(entry.phrase)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
                        <span>{entry.category}</span>
                        <span>·</span>
                        <span className="font-mono">
                          {TIER_CONFIG[entry.tier].label} ({TIER_CONFIG[entry.tier].shortLabel})
                        </span>
                      </div>
                    </div>
                    {isUnlocked ? (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--start-soft)] text-[var(--start-bg)]">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    ) : (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]/60" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-0.5">
            {/* Display Name Form — No Sign-in Required */}
            <form
              onSubmit={(e) => void handleSaveLeaderboardName(e)}
              className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3"
            >
              <label
                htmlFor="leaderboard-name-input"
                className="mb-1.5 block text-xs font-bold text-[var(--foreground)]"
              >
                Your Display Name
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="leaderboard-name-input"
                  type="text"
                  maxLength={24}
                  placeholder="Enter your name…"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="min-h-[42px] flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/20 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={lbSaving}
                  className="min-h-[42px] shrink-0 rounded-xl bg-[var(--primary)] px-4 text-xs font-bold text-[var(--primary-ink)] transition hover:opacity-95 active:scale-95 disabled:opacity-60"
                >
                  {lbSaving ? "Saving…" : "Save"}
                </button>
              </div>
              {lbStatus && (
                <p role="status" className="mt-1.5 text-[11px] text-[var(--primary)]">
                  {lbStatus}
                </p>
              )}
            </form>

            {/* Leaderboard Scope Switcher: Daily Fastest | All-Time */}
            <div
              role="tablist"
              aria-label="Leaderboard type"
              className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/70 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={lbScope === "daily"}
                onClick={() => setLbScope("daily")}
                className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
                  lbScope === "daily"
                    ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                <Timer className="h-3.5 w-3.5" />
                <span>Daily Fastest</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={lbScope === "all-time"}
                onClick={() => setLbScope("all-time")}
                className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition ${
                  lbScope === "all-time"
                    ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--foreground)]"
                }`}
              >
                <Crown className="h-3.5 w-3.5" />
                <span>All-Time</span>
              </button>
            </div>

            {/* Daily Puzzle Date + Tier Picker */}
            {lbScope === "daily" && (
              <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setLbDateStr((d) => shiftDateStr(d, -1))}
                    aria-label="Previous day leaderboard"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <div className="text-center">
                    <div className="font-mono text-xs font-bold text-[var(--foreground)]">
                      {lbDateStr === todayDateStr
                        ? `Today · ${lbDateStr}`
                        : lbDateStr}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLbDateStr((d) => shiftDateStr(d, 1))}
                    disabled={lbDateStr >= todayDateStr}
                    aria-label="Next day leaderboard"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {TIER_ORDER.map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setLbTier(tier)}
                      className={`min-h-[34px] rounded-xl border px-1.5 text-[11px] font-bold transition active:scale-95 ${
                        lbTier === tier
                          ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)]"
                      }`}
                    >
                      {TIER_CONFIG[tier].shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Leaderboard List */}
            {lbLoading ? (
              <p className="py-6 text-center text-xs text-[var(--muted)]">
                Loading leaderboard…
              </p>
            ) : !lbConfigured ? (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4 text-center text-xs text-[var(--muted)]">
                Global leaderboard sync activates once the database is connected.
                {displayName && (
                  <div className="mt-2 font-semibold text-[var(--foreground)]">
                    {displayName} · {meta.totalSolved} solved ·{" "}
                    {meta.flawlessSolved} no-hint
                  </div>
                )}
              </div>
            ) : lbScope === "daily" ? (
              dailyEntries.length === 0 ? (
                <p className="rounded-2xl border border-[var(--border)] bg-[var(--background)] py-6 text-center text-xs text-[var(--muted)]">
                  No times posted for {TIER_CONFIG[lbTier].label} ({TIER_CONFIG[lbTier].shortLabel}) on {lbDateStr} yet. Solve it and save your name to claim #1!
                </p>
              ) : (
                <div className="space-y-1.5">
                  {dailyEntries.map((entry, idx) => {
                    const isMe = entry.id === myEntryId;
                    const rank = idx + 1;
                    return (
                      <div
                        key={`${entry.id}-${entry.dateStr}-${entry.tier}`}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                          isMe
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 font-bold"
                            : "border-[var(--border)] bg-[var(--background)]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-extrabold ${
                              rank === 1
                                ? "bg-[var(--end-bg)] text-[var(--end-ink)]"
                                : rank === 2
                                  ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                                  : rank === 3
                                    ? "bg-[var(--start-bg)] text-[var(--start-ink)]"
                                    : "bg-[var(--surface-muted)] text-[var(--muted)]"
                            }`}
                          >
                            {rank}
                          </span>
                          <span className="truncate font-semibold text-[var(--foreground)]">
                            {entry.displayName}
                            {isMe && (
                              <span className="ml-1 text-[10px] font-bold text-[var(--primary)]">
                                (You)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5 font-mono text-[11px]">
                          <span className="font-extrabold text-[var(--foreground)]">
                            {formatDuration(entry.solveSeconds)}
                          </span>
                          <span className="text-[10px] text-[var(--muted)]">
                            {entry.hintsUsed === 0
                              ? "✦ 0 hints"
                              : `${entry.hintsUsed}h`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : entries.length === 0 ? (
              <p className="rounded-2xl border border-[var(--border)] bg-[var(--background)] py-6 text-center text-xs text-[var(--muted)]">
                No scores posted yet. Solve a puzzle and save your name to claim #1!
              </p>
            ) : (
              <div className="space-y-1.5">
                {entries.map((entry, idx) => {
                  const isMe = entry.id === myEntryId;
                  const rank = idx + 1;
                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                        isMe
                          ? "border-[var(--primary)] bg-[var(--primary-soft)]/50 font-bold"
                          : "border-[var(--border)] bg-[var(--background)]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-extrabold ${
                            rank === 1
                              ? "bg-[var(--end-bg)] text-[var(--end-ink)]"
                              : rank === 2
                                ? "bg-[var(--primary)] text-[var(--primary-ink)]"
                                : rank === 3
                                  ? "bg-[var(--start-bg)] text-[var(--start-ink)]"
                                  : "bg-[var(--surface-muted)] text-[var(--muted)]"
                          }`}
                        >
                          {rank}
                        </span>
                        <span className="truncate font-semibold text-[var(--foreground)]">
                          {entry.displayName}
                          {isMe && (
                            <span className="ml-1 text-[10px] font-bold text-[var(--primary)]">
                              (You)
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 font-mono text-[11px]">
                        <span className="font-bold text-[var(--foreground)]">
                          {entry.totalSolved} solved
                        </span>
                        <span className="text-[var(--muted)]">
                          ✦ {entry.flawlessSolved}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface SettingsDrawerProps {
  theme: ThemeMode;
  muted: boolean;
  onChangeTheme: (theme: ThemeMode) => void;
  onToggleMuted: () => void;
  sessionUser: SessionUserInfo | null;
  syncStatus: "idle" | "syncing" | "synced" | "offline";
  isAppInstalled: boolean;
  canPromptInstall: boolean;
  isIos: boolean;
  onInstallApp: () => Promise<"accepted" | "dismissed" | "manual">;
  onClose: () => void;
}

export function SettingsDrawer({
  theme,
  muted,
  onChangeTheme,
  onToggleMuted,
  sessionUser,
  syncStatus,
  isAppInstalled,
  canPromptInstall,
  isIos,
  onInstallApp,
  onClose,
}: SettingsDrawerProps) {
  const [showManualInstall, setShowManualInstall] = useState(false);

  const handleInstallClick = async () => {
    const result = await onInstallApp();
    if (result === "manual") {
      setShowManualInstall((v) => !v);
    }
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl 2xl:max-w-lg 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-[var(--primary)]" />
            <h2 className="text-lg font-extrabold text-[var(--foreground)]">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Theme Selector */}
        <div className="mb-4">
          <div className="mb-2 text-xs font-bold tracking-wide text-[var(--muted)] uppercase">
            Paper Theme
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "light", label: "Warm Paper" },
                { id: "dark", label: "Ink Dark" },
                { id: "contrast", label: "High Contrast" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTheme(opt.id)}
                className={`min-h-[44px] rounded-xl border px-2 text-xs font-bold transition active:scale-95 ${
                  theme === opt.id
                    ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-ink)]"
                    : "border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sound Effects */}
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
          <div className="flex items-center gap-2.5">
            {muted ? (
              <VolumeX className="h-4 w-4 text-[var(--muted)]" />
            ) : (
              <Volume2 className="h-4 w-4 text-[var(--primary)]" />
            )}
            <div>
              <div className="text-xs font-bold text-[var(--foreground)]">
                Sound Effects
              </div>
              <div className="text-[11px] text-[var(--muted)]">
                {muted ? "Muted" : "Tactile trace & completion chimes on"}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleMuted}
            className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold transition active:scale-95 ${
              muted
                ? "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--muted)]"
                : "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
            }`}
          >
            {muted ? "Off" : "On"}
          </button>
        </div>

        {/* Install App (PWA) */}
        {!isEmbeddedInHub() && (
          <div className="mb-4 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Smartphone className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                <div>
                  <div className="text-xs font-bold text-[var(--foreground)]">
                    Install App
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    {isAppInstalled
                      ? "Installed on this device"
                      : "Full-screen play & instant launch from your home screen"}
                  </div>
                </div>
              </div>
              {isAppInstalled ? (
                <span className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--start-bg)]/40 bg-[var(--start-soft)] px-3 text-xs font-bold text-[var(--start-bg)]">
                  <Check className="h-3.5 w-3.5" />
                  Installed
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--primary-ink)] shadow-xs transition hover:opacity-90 active:scale-95"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Install</span>
                </button>
              )}
            </div>
            {!isAppInstalled && showManualInstall && !canPromptInstall && (
              <p className="animate-notice-in mt-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-[11px] leading-snug text-[var(--muted)]">
                {isIos
                  ? 'In Safari, tap the Share button at the bottom of the screen, then select "Add to Home Screen".'
                  : 'Open your browser menu (⋮ or address bar icon) and select "Install Letterline" or "Add to Home Screen".'}
              </p>
            )}
          </div>
        )}

        {/* Optional Cloud Sync via Neon Auth */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[var(--foreground)]">
                Cloud Sync
              </div>
              <div className="text-[11px] text-[var(--muted)]">
                {sessionUser
                  ? `${sessionUser.email} · ${
                      syncStatus === "synced"
                        ? "Synced"
                        : syncStatus === "syncing"
                          ? "Syncing…"
                          : "Local backup ready"
                    }`
                  : syncStatus === "synced"
                    ? "Solves saved online · Sign in to sync across devices."
                    : syncStatus === "syncing"
                      ? "Saving solves online…"
                      : "Solves save automatically when online · Sign in to sync across devices."}
              </div>
            </div>
            {sessionUser ? (
              <SignOutButton className="min-h-[40px] rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)]" />
            ) : (
              <Link
                href="/auth"
                className="flex min-h-[40px] items-center rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--primary-ink)] transition hover:opacity-90"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function InstallPromptModal({
  totalSolved,
  canPromptInstall,
  isIos,
  onInstall,
  onDismiss,
}: {
  totalSolved: number;
  canPromptInstall: boolean;
  isIos: boolean;
  onInstall: () => Promise<"accepted" | "dismissed" | "manual">;
  onDismiss: () => void;
}) {
  const [showManualSteps, setShowManualSteps] = useState(false);

  const handleInstall = async () => {
    if (showManualSteps && !canPromptInstall) {
      onDismiss();
      return;
    }
    const result = await onInstall();
    if (result === "accepted") {
      onDismiss();
    } else if (result === "manual") {
      setShowManualSteps(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Install Letterline app"
      onClick={onDismiss}
    >
      <div
        className="animate-sheet-up w-full max-w-sm rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl 2xl:max-w-md 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-block rounded-full bg-[var(--primary-soft)] px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[var(--primary)] uppercase">
                {totalSolved} Puzzles Solved
              </span>
              <h2 className="mt-0.5 text-base font-extrabold text-[var(--foreground)]">
                Install Letterline?
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss install prompt"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-[var(--muted)]">
          Add Letterline to your home screen or desktop for a cleaner,
          full-screen board and instant one-tap launch — no browser bars in the
          way.
        </p>

        {showManualSteps && !canPromptInstall && (
          <div className="animate-notice-in mb-4 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs leading-snug text-[var(--foreground)]">
            {isIos
              ? 'Tap the Share button in Safari, then choose "Add to Home Screen" and tap Add.'
              : 'Open your browser menu (⋮ or install icon in the address bar) and choose "Install Letterline" or "Add to Home Screen".'}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] px-4 text-sm font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
          >
            <Download className="h-4 w-4" />
            <span>
              {showManualSteps && !canPromptInstall
                ? "Got It"
                : "Install Letterline"}
            </span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="flex min-h-[42px] w-full items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--background)] px-4 text-xs font-bold text-[var(--muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)] active:scale-[0.98]"
          >
            Not Now
          </button>
        </div>
      </div>
    </div>
  );
}

export function HelpDrawer({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="How to play Letterline"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl 2xl:max-w-xl 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-[var(--foreground)]">
            How to Play Letterline
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 text-sm leading-relaxed text-[var(--foreground)]">
          <p className="text-xs text-[var(--muted)]">
            Every puzzle has <strong>one unique pure-logic solution</strong>—no guessing required.
          </p>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
            <div className="font-bold text-[var(--foreground)]">
              1. Trace START to END
            </div>
            <p className="mt-1 text-[var(--muted)]">
              Drag orthogonally (up, down, left, right) from{" "}
              <span className="rounded bg-[var(--start-bg)] px-1 font-bold text-[var(--start-ink)]">
                START
              </span>{" "}
              or backward from{" "}
              <span className="rounded bg-[var(--end-bg)] px-1 font-bold text-[var(--end-ink)]">
                END
              </span>
              . Drag back over a link to erase it.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
            <div className="font-bold text-[var(--foreground)]">
              2. Match Every Rim Count
            </div>
            <p className="mt-1 text-[var(--muted)]">
              Each row and column number shows the <strong>exact count</strong> of path
              tiles in that line. Tap any <code className="font-mono font-bold">0</code>{" "}
              or green satisfied number to auto-cross remaining decoys.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
            <div className="font-bold text-[var(--foreground)]">
              3. Cross Out Decoys (×) & Read Both Ends
            </div>
            <p className="mt-1 text-[var(--muted)]">
              Tap any unused tile (or right-click on desktop) to cross it out. Watch the
              dual-end phrase tray fill left-to-right from START and right-to-left from
              END until they meet.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-3 text-xs">
            <div className="font-bold text-[var(--foreground)]">
              4. 2-Step Smart Hints
            </div>
            <p className="mt-1 text-[var(--muted)]">
              Tap <strong>Hint</strong> once to see <em>why</em> a move is forced (or spot
              a contradiction). Tap <strong>Apply</strong> to make that single guaranteed
              move.
            </p>
          </div>

          <p className="text-[11px] text-[var(--muted)]">
            Desktop keyboard: Arrow keys move focus, <kbd className="font-mono">Shift + Arrow</kbd>{" "}
            traces or erases, <kbd className="font-mono">Space</kbd> or{" "}
            <kbd className="font-mono">X</kbd> toggles ×.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 min-h-[46px] w-full rounded-2xl bg-[var(--primary)] px-4 py-2.5 text-sm font-bold text-[var(--primary-ink)] transition hover:opacity-95 active:scale-[0.98]"
        >
          Back to Board
        </button>
      </div>
    </div>
  );
}

interface HolidayEventDrawerProps {
  year: number;
  daysRemaining: number;
  solves: SolveRecord[];
  activeHolidayIndex: number | null;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
}

export function HolidayEventDrawer({
  year,
  daysRemaining,
  solves,
  activeHolidayIndex,
  onSelectIndex,
  onClose,
}: HolidayEventDrawerProps) {
  const solvedIds = useMemo(() => {
    const s = new Set<string>();
    for (const rec of solves) {
      if (rec.mode === "holiday") s.add(rec.puzzleId);
    }
    return s;
  }, [solves]);

  const totalCount = HOLIDAY_PHRASES.length;
  const solvedCount = HOLIDAY_PHRASES.filter((entry) =>
    solvedIds.has(getHolidayPuzzleId(year, entry.index)),
  ).length;
  const pct = Math.min(100, Math.round((solvedCount / totalCount) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Holiday Event"
      onClick={onClose}
    >
      <div
        data-holiday="true"
        className="animate-sheet-up flex max-h-[88dvh] w-full max-w-md flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl 2xl:max-w-lg 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-[var(--primary)] uppercase">
              <Gift className="h-3 w-3" />
              Limited Event · Dec 1 – Dec 31
            </span>
            <h2 className="mt-1 text-lg font-extrabold tracking-tight text-[var(--foreground)]">
              Holiday Collection {year}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Holiday Event"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Event Progress Card */}
        <div className="mb-4 rounded-2xl border border-[var(--border)] bg-gradient-to-br from-[var(--start-soft)]/70 via-[var(--background)] to-[var(--primary-soft)]/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-extrabold text-[var(--foreground)]">
              {solvedCount >= totalCount
                ? "All Holiday Phrases Complete!"
                : "Complete all phrases before Dec 31"}
            </span>
            <span className="font-mono font-extrabold text-[var(--start-bg)]">
              {solvedCount}/{totalCount}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
            {daysRemaining} day{daysRemaining === 1 ? "" : "s"} left in this year’s event
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[var(--start-bg)] to-[var(--primary)] transition-all duration-300 motion-reduce:transition-none"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Grouped Holiday Puzzles by Tier */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-0.5">
          {TIER_ORDER.map((tier) => {
            const entries = HOLIDAY_PHRASES.filter((p) => p.tier === tier);
            const tierSolved = entries.filter((p) =>
              solvedIds.has(getHolidayPuzzleId(year, p.index)),
            ).length;
            return (
              <div key={tier}>
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold tracking-wider text-[var(--muted)] uppercase">
                  <span>
                    {TIER_CONFIG[tier].label} ({TIER_CONFIG[tier].shortLabel})
                  </span>
                  <span className="font-mono text-[var(--foreground)]">
                    {tierSolved}/{entries.length}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {entries.map((entry) => {
                    const isSolved = solvedIds.has(
                      getHolidayPuzzleId(year, entry.index),
                    );
                    const isActive = activeHolidayIndex === entry.index;
                    return (
                      <button
                        key={entry.index}
                        type="button"
                        onClick={() => {
                          onSelectIndex(entry.index);
                          onClose();
                        }}
                        className={`flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                          isActive
                            ? "border-[var(--primary)] bg-[var(--primary-soft)]/70"
                            : isSolved
                              ? "border-[var(--start-bg)]/45 bg-[var(--start-soft)]/50 hover:bg-[var(--start-soft)]/80"
                              : "border-[var(--border)] bg-[var(--background)] hover:bg-[var(--surface-muted)]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] font-bold text-[var(--muted)]">
                            #{entry.index + 1}
                          </div>
                          <div className="truncate text-xs font-bold text-[var(--foreground)]">
                            {isSolved ? entry.phrase : "Holiday Phrase"}
                          </div>
                        </div>
                        {isSolved ? (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--start-bg)] text-[var(--start-ink)]">
                            <Check className="h-3 w-3" />
                          </span>
                        ) : (
                          <Play className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
