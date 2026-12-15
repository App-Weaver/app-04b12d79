"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Play, X } from "lucide-react";

interface VisualTutorialModalProps {
  isFirstTime: boolean;
  onClose: () => void;
}

// Mini 3x3 example puzzle: "ACE IT" (A-C-E-I-T)
// Row 0: A(0,0) C(0,1) E(0,2)  -> count 3
// Row 1: M(1,0) R(1,1) I(1,2)  -> count 1
// Row 2: P(2,0) O(2,1) T(2,2)  -> count 1
// Cols:  1      1      3
const MINI_GRID = [
  ["A", "C", "E"],
  ["M", "R", "I"],
  ["P", "O", "T"],
];
const ROW_COUNTS = [3, 1, 1];
const COL_COUNTS = [1, 1, 3];

const STEPS = [
  {
    title: "Trace one unbroken line",
    caption:
      "Drag one unbroken line from START to END to spell a phrase.",
  },
  {
    title: "Use row & column numbers",
    caption:
      "The numbers show how many tiles are used in each row and column.",
  },
  {
    title: "Tap decoys to cross out (×)",
    caption:
      "Tap any unused tile to cross it out, or tap a green rim number to auto-cross the rest.",
  },
] as const;

export function VisualTutorialModal({
  isFirstTime,
  onClose,
}: VisualTutorialModalProps) {
  const [step, setStep] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Single unbroken path A -> C -> E -> I -> T across all steps
  const edges: Array<[[number, number], [number, number]]> = [
    [[0, 0], [0, 1]],
    [[0, 1], [0, 2]],
    [[0, 2], [1, 2]],
    [[1, 2], [2, 2]],
  ];

  const crossed =
    step === 2
      ? new Set(["1,0", "1,1", "2,0", "2,1"])
      : new Set<string>();

  const highlightRims = step === 1;
  const satisfiedRims = step >= 1;

  const blankSlots = ["A", "C", "E", "I", "T"];

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    // Horizontal swipe gesture (min 40px horizontal, more horizontal than vertical)
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) {
        setStep((s) => Math.min(STEPS.length - 1, s + 1));
      } else {
        setStep((s) => Math.max(0, s - 1));
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Visual Tutorial"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up w-full max-w-sm touch-pan-y rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold tracking-wider text-[var(--primary)] uppercase">
              {isFirstTime ? "Quick Visual Guide" : "How to Play"} · {step + 1}/
              {STEPS.length}
            </span>
            <h2 className="text-base font-extrabold text-[var(--foreground)]">
              {STEPS[step].title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface-muted)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Visual Mini Underscore Blanks */}
        <div className="mb-3 flex items-center justify-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2">
          <div className="flex items-center gap-1.5">
            {blankSlots.slice(0, 3).map((char, i) => (
              <span
                key={i}
                className="inline-flex h-7 w-5 items-end justify-center border-b-2 border-[var(--primary)] pb-0.5 font-mono text-sm font-extrabold text-[var(--primary)] transition-all"
              >
                {char}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {blankSlots.slice(3).map((char, i) => (
              <span
                key={i}
                className="inline-flex h-7 w-5 items-end justify-center border-b-2 border-[var(--primary)] pb-0.5 font-mono text-sm font-extrabold text-[var(--primary)] transition-all"
              >
                {char}
              </span>
            ))}
          </div>
        </div>

        {/* Visual Mini 3x3 Board */}
        <div key={step} className="animate-notice-in mx-auto mb-3 w-52 select-none">
          {/* Col Rims */}
          <div
            className="mb-1 grid items-center gap-1"
            style={{ gridTemplateColumns: "1.6rem repeat(3, minmax(0, 1fr))" }}
          >
            <div />
            {COL_COUNTS.map((cnt, c) => (
              <div
                key={`tc-${c}`}
                className={`mx-auto flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-extrabold transition-all ${
                  satisfiedRims
                    ? "bg-[var(--start-soft)] text-[var(--start-bg)]"
                    : "text-[var(--muted)]"
                } ${highlightRims ? "animate-hint-pulse" : ""}`}
              >
                {cnt}
              </div>
            ))}
          </div>

          <div
            className="grid items-stretch gap-1"
            style={{ gridTemplateColumns: "1.6rem minmax(0, 1fr)" }}
          >
            {/* Row Rims */}
            <div className="grid grid-rows-3 items-center gap-1">
              {ROW_COUNTS.map((cnt, r) => (
                <div
                  key={`tr-${r}`}
                  className={`mx-auto flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-extrabold transition-all ${
                    satisfiedRims
                      ? "bg-[var(--start-soft)] text-[var(--start-bg)]"
                      : "text-[var(--muted)]"
                  } ${highlightRims ? "animate-hint-pulse" : ""}`}
                >
                  {cnt}
                </div>
              ))}
            </div>

            {/* Mini Grid matching selector background */}
            <div className="relative aspect-square rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/80 p-1.5 shadow-sm">
              <div className="grid h-full w-full grid-cols-3 grid-rows-3 gap-1.5">
                {MINI_GRID.map((row, r) =>
                  row.map((_, c) => {
                    const isStart = r === 0 && c === 0;
                    const isEnd = r === 2 && c === 2;
                    const isCrossed = crossed.has(`${r},${c}`);
                    return (
                      <div
                        key={`mb-${r}-${c}`}
                        className={`rounded-lg border transition-colors ${
                          isStart
                            ? "border-[var(--start-bg)] bg-[var(--start-soft)]"
                            : isEnd
                              ? "border-[var(--end-bg)] bg-[var(--end-soft)]"
                              : isCrossed
                                ? "border-[var(--border)]/40 bg-[var(--tile-crossed)]"
                                : "border-[var(--border)]/70 bg-[var(--tile-bg)]"
                        }`}
                      />
                    );
                  }),
                )}
              </div>

              {/* Single Unbroken SVG Path strictly behind letters */}
              <svg
                aria-hidden="true"
                viewBox="0 0 300 300"
                className="pointer-events-none absolute inset-1.5 z-10 h-[calc(100%-0.75rem)] w-[calc(100%-0.75rem)]"
              >
                {edges.map(([[r1, c1], [r2, c2]], idx) => (
                  <line
                    key={idx}
                    x1={c1 * 100 + 50}
                    y1={r1 * 100 + 50}
                    x2={c2 * 100 + 50}
                    y2={r2 * 100 + 50}
                    stroke="var(--path-start)"
                    strokeOpacity={0.34}
                    strokeWidth={34}
                    strokeLinecap="round"
                  />
                ))}
              </svg>

              {/* Letters above SVG */}
              <div className="pointer-events-none absolute inset-1.5 z-20 grid grid-cols-3 grid-rows-3 gap-1.5">
                {MINI_GRID.map((row, r) =>
                  row.map((letter, c) => {
                    const isStart = r === 0 && c === 0;
                    const isEnd = r === 2 && c === 2;
                    const isCrossed = crossed.has(`${r},${c}`);
                    return (
                      <div
                        key={`ml-${r}-${c}`}
                        className="relative flex flex-col items-center justify-center"
                      >
                        {isStart && (
                          <span className="absolute top-0 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--start-bg)] px-1 py-[1.5px] text-[7px] leading-none font-extrabold text-[var(--start-ink)] shadow-xs">
                            START
                          </span>
                        )}
                        {isEnd && (
                          <span className="absolute top-0 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--end-bg)] px-1 py-[1.5px] text-[7px] leading-none font-extrabold text-[var(--end-ink)] shadow-xs">
                            END
                          </span>
                        )}
                        <span
                          className={`text-base leading-none font-extrabold ${
                            isCrossed
                              ? "text-[var(--tile-crossed-ink)]"
                              : "text-[var(--foreground)]"
                          }`}
                        >
                          {letter}
                        </span>
                        {isCrossed && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 flex items-center justify-center text-lg font-light text-[var(--tile-crossed-ink)]/75"
                          >
                            ×
                          </span>
                        )}
                      </div>
                    );
                  }),
                )}
              </div>
            </div>
          </div>
        </div>

        <p className="mb-3 text-center text-xs leading-relaxed text-[var(--muted)]">
          {STEPS[step].caption}
        </p>

        {/* Step Dots + Swipe cue */}
        <div className="mb-4 flex flex-col items-center gap-1">
          <div className="flex items-center justify-center gap-1.5">
            {STEPS.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setStep(i)}
                aria-label={`Tutorial step ${i + 1}`}
                className={`h-2 rounded-full transition-all ${
                  i === step
                    ? "w-6 bg-[var(--primary)]"
                    : "w-2 bg-[var(--border-strong)]"
                }`}
              />
            ))}
          </div>
          <span className="text-[10px] text-[var(--muted)]/80">
            Swipe left or right to switch steps
          </span>
        </div>

        {/* Navigation + 1-Tap Play */}
        <div className="flex items-center gap-2">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-2xl border border-[var(--border-strong)] px-3.5 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] items-center justify-center rounded-2xl border border-[var(--border)] px-3.5 text-xs font-semibold text-[var(--muted)] transition hover:bg-[var(--surface-muted)] active:scale-95"
            >
              Skip
            </button>
          )}

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] px-4 text-sm font-bold text-[var(--primary-ink)] transition hover:opacity-95 active:scale-[0.98]"
            >
              Next
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] px-4 text-sm font-bold text-[var(--primary-ink)] transition hover:opacity-95 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              Start Playing
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
