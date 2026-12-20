"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Play, RotateCcw, X } from "lucide-react";
import {
  areOrthogonal,
  buildAdjacency,
  coordKey,
  edgeKey,
  parseEdgeKey,
  sameCoord,
  traceChainFrom,
} from "@/engine/graph";
import type { Coord, EdgeKey } from "@/engine/types";
import { soundEngine } from "@/lib/sound";

interface VisualTutorialModalProps {
  isFirstTime: boolean;
  onClose: () => void;
}

// Mini 3x3 example puzzle: "ACE IT" (A-C-E-I-T)
// Row 0: A(0,0) C(0,1) E(0,2)  -> count 3
// Row 1: M(1,0) R(1,1) I(1,2)  -> count 1
// Row 2: P(2,0) O(2,1) T(2,2)  -> count 1
// Cols:  1      1      3
const MINI_SIZE = 3;
const MINI_GRID = [
  ["A", "C", "E"],
  ["M", "R", "I"],
  ["P", "O", "T"],
];
const ROW_COUNTS = [3, 1, 1];
const COL_COUNTS = [1, 1, 3];
const START_CELL: Coord = { r: 0, c: 0 };
const END_CELL: Coord = { r: 2, c: 2 };
const DEMO_PATH: Coord[] = [
  { r: 0, c: 0 },
  { r: 0, c: 1 },
  { r: 0, c: 2 },
  { r: 1, c: 2 },
  { r: 2, c: 2 },
];
const DEMO_TOTAL_LENGTH = 400; // 4 orthogonal segments * 100 units each in 300x300 viewBox
const DEMO_POLYLINE_POINTS = DEMO_PATH.map(
  (p) => `${p.c * 100 + 50},${p.r * 100 + 50}`,
).join(" ");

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

function pointAlongDemoPath(progress: number): { x: number; y: number } {
  const clamped = Math.max(0, Math.min(DEMO_PATH.length - 1, progress));
  const segIdx = Math.min(DEMO_PATH.length - 2, Math.floor(clamped));
  const frac = clamped - segIdx;
  const a = DEMO_PATH[segIdx];
  const b = DEMO_PATH[segIdx + 1];
  const x = (a.c + (b.c - a.c) * frac) * 100 + 50;
  const y = (a.r + (b.r - a.r) * frac) * 100 + 50;
  return { x, y };
}

export function VisualTutorialModal({
  isFirstTime,
  onClose,
}: VisualTutorialModalProps) {
  const [step, setStep] = useState(0);
  const [interactive, setInteractive] = useState(false);
  const [userEdges, setUserEdges] = useState<EdgeKey[]>([]);
  const [userCrossed, setUserCrossed] = useState<string[]>([]);
  const [demoProgress, setDemoProgress] = useState(0);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    lastCell: Coord;
    prevCell: Coord | null;
    moved: boolean;
  } | null>(null);
  const edgesRef = useRef<EdgeKey[]>(userEdges);
  useEffect(() => {
    edgesRef.current = userEdges;
  }, [userEdges]);

  // Smooth looping animation from START to END while in demo mode
  useEffect(() => {
    if (interactive) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      const raf = window.requestAnimationFrame(() => setDemoProgress(4));
      return () => window.cancelAnimationFrame(raf);
    }

    let rafId = 0;
    const startTime = performance.now();
    const cycleMs = 3100;
    const pauseStartMs = 320;
    const drawDurationMs = 1550;

    const tick = (now: number) => {
      const elapsed = (now - startTime) % cycleMs;
      let progress = 0;
      if (elapsed < pauseStartMs) {
        progress = 0;
      } else if (elapsed < pauseStartMs + drawDurationMs) {
        const t = (elapsed - pauseStartMs) / drawDurationMs;
        // Gentle ease-in-out curve along the 4 segments
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        progress = eased * 4;
      } else {
        progress = 4;
      }
      setDemoProgress(progress);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [interactive]);

  // Compute active cells, chain, rim counts, and solved status for interactive mode
  const interactiveInfo = useMemo(() => {
    const adj = buildAdjacency(userEdges);
    const activeSet = new Set<string>([
      coordKey(START_CELL),
      coordKey(END_CELL),
    ]);
    for (const ek of userEdges) {
      const [a, b] = parseEdgeKey(ek);
      activeSet.add(coordKey(a));
      activeSet.add(coordKey(b));
    }

    const startChain = traceChainFrom(START_CELL, adj).cells;
    const endChain = traceChainFrom(END_CELL, adj).cells;
    const connected =
      startChain.length > 1 &&
      sameCoord(startChain[startChain.length - 1], END_CELL);

    const rowCounts = [0, 0, 0];
    const colCounts = [0, 0, 0];
    for (const k of activeSet) {
      const [r, c] = k.split(",").map(Number);
      rowCounts[r]++;
      colCounts[c]++;
    }

    const rimsMatch =
      rowCounts.every((cnt, i) => cnt === ROW_COUNTS[i]) &&
      colCounts.every((cnt, i) => cnt === COL_COUNTS[i]);
    const isSolved =
      connected &&
      rimsMatch &&
      startChain.length === DEMO_PATH.length &&
      userEdges.length === DEMO_PATH.length - 1;

    // Build the 5 phrase slots from START and END chains
    const slots: Array<{ letter: string | null; source: "start" | "end" | "both" | "empty" }> =
      Array.from({ length: 5 }, () => ({ letter: null, source: "empty" }));

    if (connected) {
      startChain.slice(0, 5).forEach((c, idx) => {
        slots[idx] = { letter: MINI_GRID[c.r][c.c], source: "both" };
      });
    } else {
      startChain.slice(0, 5).forEach((c, idx) => {
        slots[idx] = { letter: MINI_GRID[c.r][c.c], source: "start" };
      });
      endChain.forEach((c, idx) => {
        const slotIdx = 4 - idx;
        if (slotIdx >= 0 && slots[slotIdx].source === "empty") {
          slots[slotIdx] = { letter: MINI_GRID[c.r][c.c], source: "end" };
        }
      });
    }

    return {
      adj,
      activeSet,
      rowCounts,
      colCounts,
      isSolved,
      slots,
    };
  }, [userEdges]);

  // Compute demo active cells & phrase slots based on smooth demoProgress
  const demoInfo = useMemo(() => {
    const reachedCount = Math.min(DEMO_PATH.length, Math.floor(demoProgress) + 1);
    const activeSet = new Set<string>();
    for (let i = 0; i < reachedCount; i++) {
      activeSet.add(coordKey(DEMO_PATH[i]));
    }
    const rowCounts = [0, 0, 0];
    const colCounts = [0, 0, 0];
    for (const k of activeSet) {
      const [r, c] = k.split(",").map(Number);
      rowCounts[r]++;
      colCounts[c]++;
    }
    const slots: Array<{ letter: string | null; source: "start" | "both" | "empty" }> =
      DEMO_PATH.map((c, idx) =>
        idx < reachedCount
          ? {
              letter: MINI_GRID[c.r][c.c],
              source: demoProgress >= 3.98 ? "both" : "start",
            }
          : { letter: null, source: "empty" },
      );

    return {
      rowCounts,
      colCounts,
      slots,
      tip: pointAlongDemoPath(demoProgress),
      dashOffset: DEMO_TOTAL_LENGTH * (1 - demoProgress / 4),
    };
  }, [demoProgress]);

  const activeSlots = interactive ? interactiveInfo.slots : demoInfo.slots;
  const activeRowCounts = interactive
    ? interactiveInfo.rowCounts
    : demoInfo.rowCounts;
  const activeColCounts = interactive
    ? interactiveInfo.colCounts
    : demoInfo.colCounts;

  const crossedSet = useMemo(() => {
    if (interactive) return new Set(userCrossed);
    return step === 2 ? new Set(["1,0", "1,1", "2,0", "2,1"]) : new Set<string>();
  }, [interactive, userCrossed, step]);

  const highlightRims = !interactive && step === 1;

  const getCellFromPoint = useCallback(
    (clientX: number, clientY: number): Coord | null => {
      const el = gridRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const c = Math.floor(((clientX - rect.left) / rect.width) * MINI_SIZE);
      const r = Math.floor(((clientY - rect.top) / rect.height) * MINI_SIZE);
      if (r < 0 || r >= MINI_SIZE || c < 0 || c >= MINI_SIZE) return null;
      return { r, c };
    },
    [],
  );

  const canAddMiniEdge = useCallback(
    (currentEdges: EdgeKey[], a: Coord, b: Coord): boolean => {
      if (!areOrthogonal(a, b)) return false;
      const ek = edgeKey(a, b);
      if (currentEdges.includes(ek)) return false;

      const adj = buildAdjacency(currentEdges);
      const ak = coordKey(a);
      const bk = coordKey(b);
      const aDeg = (adj.get(ak) ?? []).length;
      const bDeg = (adj.get(bk) ?? []).length;
      const aMax = sameCoord(a, START_CELL) || sameCoord(a, END_CELL) ? 1 : 2;
      const bMax = sameCoord(b, START_CELL) || sameCoord(b, END_CELL) ? 1 : 2;
      if (aDeg >= aMax || bDeg >= bMax) return false;

      // Prevent forming a closed cycle
      const visited = new Set<string>([ak]);
      const queue = [ak];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (cur === bk) return false;
        for (const nxt of adj.get(cur) ?? []) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            queue.push(nxt);
          }
        }
      }
      return true;
    },
    [],
  );

  const checkSolvedAfterEdge = useCallback((nextEdges: EdgeKey[]) => {
    if (nextEdges.length !== DEMO_PATH.length - 1) return false;
    const adj = buildAdjacency(nextEdges);
    const chain = traceChainFrom(START_CELL, adj).cells;
    if (
      chain.length !== DEMO_PATH.length ||
      !sameCoord(chain[chain.length - 1], END_CELL)
    ) {
      return false;
    }
    const rCnt = [0, 0, 0];
    const cCnt = [0, 0, 0];
    for (const p of chain) {
      rCnt[p.r]++;
      cCnt[p.c]++;
    }
    return (
      rCnt.every((v, i) => v === ROW_COUNTS[i]) &&
      cCnt.every((v, i) => v === COL_COUNTS[i])
    );
  }, []);

  const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    const cell = getCellFromPoint(e.clientX, e.clientY);
    if (!cell) return;

    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    // First touch switches from demo animation to interactive drawing mode
    if (!interactive) {
      setInteractive(true);
      setUserEdges([]);
      setUserCrossed([]);
      edgesRef.current = [];
    }

    dragRef.current = {
      pointerId: e.pointerId,
      lastCell: cell,
      prevCell: null,
      moved: false,
    };
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const cell = getCellFromPoint(e.clientX, e.clientY);
    if (!cell || sameCoord(cell, drag.lastCell)) return;
    if (!areOrthogonal(drag.lastCell, cell)) return;

    const currentEdges = edgesRef.current;
    const ek = edgeKey(drag.lastCell, cell);

    // Dragging back along an existing edge removes it
    if (currentEdges.includes(ek)) {
      const nextEdges = currentEdges.filter((x) => x !== ek);
      edgesRef.current = nextEdges;
      setUserEdges(nextEdges);
      soundEngine.playBacktrack();
      drag.prevCell = drag.lastCell;
      drag.lastCell = cell;
      drag.moved = true;
      return;
    }

    if (canAddMiniEdge(currentEdges, drag.lastCell, cell)) {
      const nextEdges = [...currentEdges, ek];
      const ak = coordKey(drag.lastCell);
      const bk = coordKey(cell);
      edgesRef.current = nextEdges;
      setUserEdges(nextEdges);
      setUserCrossed((prev) => prev.filter((k) => k !== ak && k !== bk));

      if (checkSolvedAfterEdge(nextEdges)) {
        soundEngine.playVictory();
      } else {
        soundEngine.playTraceStep(nextEdges.length);
      }

      drag.prevCell = drag.lastCell;
      drag.lastCell = cell;
      drag.moved = true;
    }
  };

  const handleGridPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;

    if (!drag.moved) {
      // Tap on a non-active, non-START/END cell toggles cross-out (×)
      const cell = drag.lastCell;
      if (sameCoord(cell, START_CELL) || sameCoord(cell, END_CELL)) return;
      const k = coordKey(cell);
      const active = new Set<string>();
      for (const ek of edgesRef.current) {
        const [a, b] = parseEdgeKey(ek);
        active.add(coordKey(a));
        active.add(coordKey(b));
      }
      if (active.has(k)) return;

      setUserCrossed((prev) => {
        const exists = prev.includes(k);
        soundEngine.playCross(!exists);
        return exists ? prev.filter((c) => c !== k) : [...prev, k];
      });
    }
  };

  const handleAutoCrossRow = (r: number) => {
    if (!interactive) {
      setInteractive(true);
      setUserEdges([]);
      edgesRef.current = [];
      return;
    }
    if (interactiveInfo.rowCounts[r] !== ROW_COUNTS[r]) return;
    setUserCrossed((prev) => {
      const next = new Set(prev);
      let added = 0;
      for (let c = 0; c < MINI_SIZE; c++) {
        const k = `${r},${c}`;
        if (!interactiveInfo.activeSet.has(k) && !next.has(k)) {
          next.add(k);
          added++;
        }
      }
      if (added > 0) soundEngine.playRimSatisfied();
      return Array.from(next);
    });
  };

  const handleAutoCrossCol = (c: number) => {
    if (!interactive) {
      setInteractive(true);
      setUserEdges([]);
      edgesRef.current = [];
      return;
    }
    if (interactiveInfo.colCounts[c] !== COL_COUNTS[c]) return;
    setUserCrossed((prev) => {
      const next = new Set(prev);
      let added = 0;
      for (let r = 0; r < MINI_SIZE; r++) {
        const k = `${r},${c}`;
        if (!interactiveInfo.activeSet.has(k) && !next.has(k)) {
          next.add(k);
          added++;
        }
      }
      if (added > 0) soundEngine.playRimSatisfied();
      return Array.from(next);
    });
  };

  const resetToDemo = () => {
    setInteractive(false);
    setUserEdges([]);
    setUserCrossed([]);
    edgesRef.current = [];
  };

  const clearUserDrawing = () => {
    setUserEdges([]);
    setUserCrossed([]);
    edgesRef.current = [];
    soundEngine.playBacktrack();
  };

  const startSwipeIfOutsideGrid = (
    target: EventTarget | null,
    x: number,
    y: number,
  ) => {
    if (
      gridRef.current &&
      target instanceof Node &&
      gridRef.current.contains(target)
    ) {
      swipeStartRef.current = null;
      return;
    }
    swipeStartRef.current = { x, y };
  };

  const finishSwipe = (x: number, y: number) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;

    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.1) {
      if (dx < 0) {
        setStep((s) => Math.min(STEPS.length - 1, s + 1));
      } else {
        setStep((s) => Math.max(0, s - 1));
      }
    }
  };

  const handleModalPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return; // Handled reliably via touchstart/touchend
    startSwipeIfOutsideGrid(e.target, e.clientX, e.clientY);
  };

  const handleModalPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    finishSwipe(e.clientX, e.clientY);
  };

  const handleModalTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    startSwipeIfOutsideGrid(e.target, t.clientX, t.clientY);
  };

  const handleModalTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.changedTouches[0];
    if (!t) return;
    finishSwipe(t.clientX, t.clientY);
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
        className="animate-sheet-up w-full max-w-sm touch-pan-y rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl 2xl:max-w-md 2xl:p-6"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handleModalPointerDown}
        onPointerUp={handleModalPointerUp}
        onPointerCancel={() => {
          swipeStartRef.current = null;
        }}
        onTouchStart={handleModalTouchStart}
        onTouchEnd={handleModalTouchEnd}
        onTouchCancel={() => {
          swipeStartRef.current = null;
        }}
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
            {activeSlots.slice(0, 3).map((slot, i) => (
              <span
                key={i}
                className={`inline-flex h-7 w-5 items-end justify-center border-b-2 pb-0.5 font-mono text-sm font-extrabold transition-all ${
                  slot.source === "both"
                    ? "border-[var(--primary)] text-[var(--primary)]"
                    : slot.source === "start"
                      ? "border-[var(--path-start)] text-[var(--path-start)]"
                      : slot.source === "end"
                        ? "border-[var(--path-end)] text-[var(--path-end)]"
                        : "border-[var(--border-strong)] text-transparent"
                }`}
              >
                {slot.letter ?? "\u00A0"}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            {activeSlots.slice(3).map((slot, i) => (
              <span
                key={i}
                className={`inline-flex h-7 w-5 items-end justify-center border-b-2 pb-0.5 font-mono text-sm font-extrabold transition-all ${
                  slot.source === "both"
                    ? "border-[var(--primary)] text-[var(--primary)]"
                    : slot.source === "start"
                      ? "border-[var(--path-start)] text-[var(--path-start)]"
                      : slot.source === "end"
                        ? "border-[var(--path-end)] text-[var(--path-end)]"
                        : "border-[var(--border-strong)] text-transparent"
                }`}
              >
                {slot.letter ?? "\u00A0"}
              </span>
            ))}
          </div>
        </div>

        {/* Interactive Mini 3x3 Board */}
        <div className="mx-auto mb-2 w-52 select-none">
          {/* Col Rims */}
          <div
            className="mb-1 grid items-center gap-1"
            style={{ gridTemplateColumns: "1.6rem repeat(3, minmax(0, 1fr))" }}
          >
            <div />
            {COL_COUNTS.map((cnt, c) => {
              const cur = activeColCounts[c];
              const isSatisfied = cur === cnt;
              const isExceeded = cur > cnt;
              return (
                <button
                  key={`tc-${c}`}
                  type="button"
                  onClick={() => handleAutoCrossCol(c)}
                  aria-label={`Column ${c + 1} target ${cnt}`}
                  className={`mx-auto flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-extrabold transition-all ${
                    isExceeded
                      ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                      : isSatisfied
                        ? "bg-[var(--start-soft)] text-[var(--start-bg)]"
                        : "text-[var(--muted)]"
                  } ${highlightRims ? "animate-hint-pulse" : ""}`}
                >
                  {cnt}
                </button>
              );
            })}
          </div>

          <div
            className="grid items-stretch gap-1"
            style={{ gridTemplateColumns: "1.6rem minmax(0, 1fr)" }}
          >
            {/* Row Rims */}
            <div className="grid grid-rows-3 items-center gap-1">
              {ROW_COUNTS.map((cnt, r) => {
                const cur = activeRowCounts[r];
                const isSatisfied = cur === cnt;
                const isExceeded = cur > cnt;
                return (
                  <button
                    key={`tr-${r}`}
                    type="button"
                    onClick={() => handleAutoCrossRow(r)}
                    aria-label={`Row ${r + 1} target ${cnt}`}
                    className={`mx-auto flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-extrabold transition-all ${
                      isExceeded
                        ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                        : isSatisfied
                          ? "bg-[var(--start-soft)] text-[var(--start-bg)]"
                          : "text-[var(--muted)]"
                    } ${highlightRims ? "animate-hint-pulse" : ""}`}
                  >
                    {cnt}
                  </button>
                );
              })}
            </div>

            {/* Interactive Mini Grid */}
            <div
              ref={gridRef}
              onPointerDown={handleGridPointerDown}
              onPointerMove={handleGridPointerMove}
              onPointerUp={handleGridPointerUp}
              onPointerCancel={handleGridPointerUp}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Interactive tutorial example board"
              className="relative aspect-square cursor-pointer touch-none rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/80 p-1.5 shadow-sm"
            >
              <div className="grid h-full w-full grid-cols-3 grid-rows-3 gap-1.5">
                {MINI_GRID.map((row, r) =>
                  row.map((_, c) => {
                    const isStart = r === 0 && c === 0;
                    const isEnd = r === 2 && c === 2;
                    const isCrossed = crossedSet.has(`${r},${c}`);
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

              {/* SVG Path strictly behind letters */}
              <svg
                aria-hidden="true"
                viewBox="0 0 300 300"
                className="pointer-events-none absolute inset-1.5 z-10 h-[calc(100%-0.75rem)] w-[calc(100%-0.75rem)]"
              >
                {interactive ? (
                  userEdges.map((ek) => {
                    const [a, b] = parseEdgeKey(ek);
                    return (
                      <line
                        key={ek}
                        x1={a.c * 100 + 50}
                        y1={a.r * 100 + 50}
                        x2={b.c * 100 + 50}
                        y2={b.r * 100 + 50}
                        stroke={
                          interactiveInfo.isSolved
                            ? "var(--primary)"
                            : "var(--path-start)"
                        }
                        strokeOpacity={0.38}
                        strokeWidth={34}
                        strokeLinecap="round"
                      />
                    );
                  })
                ) : (
                  <>
                    <polyline
                      points={DEMO_POLYLINE_POINTS}
                      fill="none"
                      stroke="var(--path-start)"
                      strokeOpacity={0.36}
                      strokeWidth={34}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={DEMO_TOTAL_LENGTH}
                      strokeDashoffset={demoInfo.dashOffset}
                    />
                    {/* Animated fingertip guide indicator */}
                    <circle
                      cx={demoInfo.tip.x}
                      cy={demoInfo.tip.y}
                      r={13}
                      fill="var(--primary)"
                      fillOpacity={0.28}
                    />
                    <circle
                      cx={demoInfo.tip.x}
                      cy={demoInfo.tip.y}
                      r={6}
                      fill="var(--primary)"
                      fillOpacity={0.85}
                    />
                  </>
                )}
              </svg>

              {/* Letters above SVG */}
              <div className="pointer-events-none absolute inset-1.5 z-20 grid grid-cols-3 grid-rows-3 gap-1.5">
                {MINI_GRID.map((row, r) =>
                  row.map((letter, c) => {
                    const isStart = r === 0 && c === 0;
                    const isEnd = r === 2 && c === 2;
                    const isCrossed = crossedSet.has(`${r},${c}`);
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

        {/* Interactive Status / Try-It Cue */}
        <div className="mb-2.5 flex min-h-[24px] items-center justify-center gap-2 text-[11px]">
          {!interactive ? (
            <span className="font-medium text-[var(--primary)]">
              Touch the board to draw the line yourself
            </span>
          ) : interactiveInfo.isSolved ? (
            <>
              <span className="animate-notice-in inline-flex items-center gap-1 rounded-full bg-[var(--start-soft)] px-2.5 py-0.5 font-bold text-[var(--start-bg)]">
                <Check className="h-3 w-3" />
                Nice! You spelled ACE IT
              </span>
              <button
                type="button"
                onClick={resetToDemo}
                className="inline-flex items-center gap-1 font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)]"
              >
                <RotateCcw className="h-3 w-3" />
                Replay
              </button>
            </>
          ) : (
            <>
              <span className="text-[var(--muted)]">
                Drag from <strong>START</strong> to <strong>END</strong>
              </span>
              <button
                type="button"
                onClick={
                  userEdges.length > 0 || userCrossed.length > 0
                    ? clearUserDrawing
                    : resetToDemo
                }
                className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] transition hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                {userEdges.length > 0 || userCrossed.length > 0
                  ? "Clear"
                  : "Demo"}
              </button>
            </>
          )}
        </div>

        <p className="mb-3 text-center text-xs leading-relaxed text-[var(--muted)]">
          {STEPS[step].caption}
        </p>

        {/* Step Dots */}
        <div className="mb-4 flex items-center justify-center gap-1.5">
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
