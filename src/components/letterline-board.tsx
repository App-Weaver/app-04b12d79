"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  areOrthogonal,
  buildAdjacency,
  cellKey,
  coordKey,
  edgeKey,
  getActiveCellSet,
  parseEdgeKey,
  sameCoord,
  traceChainFrom,
} from "@/engine/graph";
import type {
  Coord,
  EdgeKey,
  HintResult,
  PlayerState,
  Puzzle,
  RimLineStatus,
} from "@/engine/types";

interface Particle {
  id: number;
  xPct: number;
  yPct: number;
  px: string;
  py: string;
  color: string;
}

interface LetterlineBoardProps {
  puzzle: Puzzle;
  state: PlayerState;
  rimStatuses: { rows: RimLineStatus[]; cols: RimLineStatus[] };
  activeHint: HintResult | null;
  solved: boolean;
  shakeKey: number;
  onAddEdge: (a: Coord, b: Coord) => void;
  onRemoveEdge: (a: Coord, b: Coord) => void;
  onToggleCross: (cell: Coord) => void;
  onAutoCrossRow: (row: number) => void;
  onAutoCrossCol: (col: number) => void;
}

export function LetterlineBoard({
  puzzle,
  state,
  rimStatuses,
  activeHint,
  solved,
  shakeKey,
  onAddEdge,
  onRemoveEdge,
  onToggleCross,
  onAutoCrossRow,
  onAutoCrossCol,
}: LetterlineBoardProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    originCell: Coord;
    lastCell: Coord;
    prevCell: Coord | null;
    moved: boolean;
  } | null>(null);

  const [focusedCell, setFocusedCell] = useState<Coord | null>(null);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [isShaking, setIsShaking] = useState(false);
  const particleIdRef = useRef(0);
  const prevSolvedRef = useRef(solved);
  const lastShakeKeyRef = useRef(shakeKey);

  useEffect(() => {
    if (shakeKey === lastShakeKeyRef.current) return;
    lastShakeKeyRef.current = shakeKey;
    if (shakeKey <= 0) return;

    const rafId = window.requestAnimationFrame(() => {
      setIsShaking(true);
    });
    const timer = window.setTimeout(() => {
      setIsShaking(false);
    }, 280);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
    };
  }, [shakeKey]);

  const spawnBurst = useCallback(
    (cells: Coord[], color: string, countPerCell = 5) => {
      const next: Particle[] = [];
      for (const cell of cells) {
        const xPct = ((cell.c + 0.5) / puzzle.size) * 100;
        const yPct = ((cell.r + 0.5) / puzzle.size) * 100;
        for (let i = 0; i < countPerCell; i++) {
          const angle = (Math.PI * 2 * i) / countPerCell + Math.random() * 0.5;
          const dist = 16 + Math.random() * 22;
          next.push({
            id: ++particleIdRef.current,
            xPct,
            yPct,
            px: `${Math.cos(angle) * dist}px`,
            py: `${Math.sin(angle) * dist}px`,
            color,
          });
        }
      }
      setParticles((prev) => [...prev.slice(-36), ...next]);
      setTimeout(() => {
        const ids = new Set(next.map((p) => p.id));
        setParticles((prev) => prev.filter((p) => !ids.has(p.id)));
      }, 520);
    },
    [puzzle.size],
  );

  useEffect(() => {
    if (solved && !prevSolvedRef.current) {
      spawnBurst(
        [puzzle.start, puzzle.end, puzzle.solutionPath[Math.floor(puzzle.solutionPath.length / 2)]],
        "var(--primary)",
        8,
      );
    }
    prevSolvedRef.current = solved;
  }, [solved, puzzle.start, puzzle.end, puzzle.solutionPath, spawnBurst]);

  const edgeSet = useMemo(() => new Set(state.edges), [state.edges]);
  const crossedSet = useMemo(() => new Set(state.crossed), [state.crossed]);
  const activeCellSet = useMemo(
    () => getActiveCellSet(puzzle, state.edges),
    [puzzle, state.edges],
  );

  // Determine which edges belong to START chain vs END chain for color coding
  const { startEdgeSet, endEdgeSet } = useMemo(() => {
    const adj = buildAdjacency(state.edges);
    const sChain = traceChainFrom(puzzle.start, adj, puzzle.end);
    const sEdges = new Set<EdgeKey>();
    for (let i = 0; i < sChain.cells.length - 1; i++) {
      sEdges.add(edgeKey(sChain.cells[i], sChain.cells[i + 1]));
    }
    const eEdges = new Set<EdgeKey>();
    if (!sChain.reachedOther) {
      const eChain = traceChainFrom(puzzle.end, adj, puzzle.start);
      for (let i = 0; i < eChain.cells.length - 1; i++) {
        eEdges.add(edgeKey(eChain.cells[i], eChain.cells[i + 1]));
      }
    }
    return { startEdgeSet: sEdges, endEdgeSet: eEdges };
  }, [puzzle.start, puzzle.end, state.edges]);

  const hintCellSet = useMemo(
    () => new Set((activeHint?.highlightCells ?? []).map(coordKey)),
    [activeHint],
  );
  const hintRowSet = useMemo(
    () => new Set(activeHint?.highlightRows ?? []),
    [activeHint],
  );
  const hintColSet = useMemo(
    () => new Set(activeHint?.highlightCols ?? []),
    [activeHint],
  );

  /**
   * Maps a client pointer coordinate to a grid cell using a generous ~75% inner hitbox
   * so fast thumb drags never trigger accidental diagonal slips.
   */
  const hitTestCell = useCallback(
    (clientX: number, clientY: number, strictInner: boolean): Coord | null => {
      const el = gridRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      if (relX < 0 || relY < 0 || relX > rect.width || relY > rect.height) {
        return null;
      }
      const cellW = rect.width / puzzle.size;
      const cellH = rect.height / puzzle.size;
      const c = Math.min(puzzle.size - 1, Math.max(0, Math.floor(relX / cellW)));
      const r = Math.min(puzzle.size - 1, Math.max(0, Math.floor(relY / cellH)));

      if (strictInner) {
        const centerX = (c + 0.5) * cellW;
        const centerY = (r + 0.5) * cellH;
        // 75% tile radius => 0.375 * cellSize from center
        if (
          Math.abs(relX - centerX) > cellW * 0.39 ||
          Math.abs(relY - centerY) > cellH * 0.39
        ) {
          return null;
        }
      }
      return { r, c };
    },
    [puzzle.size],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (solved) return;
    // Right-click on desktop toggles cross-out directly
    if (e.button === 2) return;
    const cell = hitTestCell(e.clientX, e.clientY, false);
    if (!cell) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    setFocusedCell(null);
    dragRef.current = {
      pointerId: e.pointerId,
      originCell: cell,
      lastCell: cell,
      prevCell: null,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || solved) return;

    const cell = hitTestCell(e.clientX, e.clientY, true);
    if (!cell || sameCoord(cell, drag.lastCell)) return;

    if (!areOrthogonal(drag.lastCell, cell)) return;

    const eKey = edgeKey(drag.lastCell, cell);
    const isBacktracking =
      (drag.prevCell && sameCoord(cell, drag.prevCell)) || edgeSet.has(eKey);

    if (isBacktracking && edgeSet.has(eKey)) {
      onRemoveEdge(drag.lastCell, cell);
      drag.prevCell = null;
      drag.lastCell = cell;
      drag.moved = true;
    } else if (!edgeSet.has(eKey)) {
      onAddEdge(drag.lastCell, cell);
      drag.prevCell = drag.lastCell;
      drag.lastCell = cell;
      drag.moved = true;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (!drag.moved && !solved) {
      const cell = drag.originCell;
      const isEndpoint =
        sameCoord(cell, puzzle.start) || sameCoord(cell, puzzle.end);
      if (!isEndpoint) {
        onToggleCross(cell);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (solved) return;
    const curr = focusedCell ?? puzzle.start;
    let delta: Coord | null = null;
    if (e.key === "ArrowUp") delta = { r: -1, c: 0 };
    else if (e.key === "ArrowDown") delta = { r: 1, c: 0 };
    else if (e.key === "ArrowLeft") delta = { r: 0, c: -1 };
    else if (e.key === "ArrowRight") delta = { r: 0, c: 1 };

    if (delta) {
      e.preventDefault();
      const next: Coord = {
        r: Math.max(0, Math.min(puzzle.size - 1, curr.r + delta.r)),
        c: Math.max(0, Math.min(puzzle.size - 1, curr.c + delta.c)),
      };
      if (!sameCoord(curr, next)) {
        if (e.shiftKey) {
          const k = edgeKey(curr, next);
          if (edgeSet.has(k)) onRemoveEdge(curr, next);
          else onAddEdge(curr, next);
        }
        setFocusedCell(next);
      }
      return;
    }

    if (e.key === " " || e.key.toLowerCase() === "x") {
      e.preventDefault();
      if (!sameCoord(curr, puzzle.start) && !sameCoord(curr, puzzle.end)) {
        onToggleCross(curr);
      }
    }
  };

  const getRimClasses = (rim: RimLineStatus, highlighted: boolean) => {
    const canAutoCross =
      !solved &&
      (rim.target === 0 || rim.status === "satisfied") &&
      rim.open > rim.active;

    let base =
      "text-[var(--muted)] bg-transparent hover:bg-[var(--surface-muted)]";
    if (rim.status === "exceeded" || rim.status === "impossible") {
      base =
        "bg-[var(--danger-soft)] text-[var(--danger)] font-extrabold ring-1 ring-[var(--danger)]/40";
    } else if (rim.status === "satisfied") {
      base =
        "bg-[var(--start-soft)] text-[var(--start-bg)] font-extrabold";
    } else if (rim.target === 0) {
      base =
        "bg-[var(--surface-muted)] text-[var(--muted)] font-bold";
    }

    const ring = highlighted ? "animate-hint-pulse" : "";
    const cursor = canAutoCross ? "cursor-pointer active:scale-90" : "cursor-default";

    return `${base} ${ring} ${cursor}`;
  };

  const viewBoxSize = puzzle.size * 100;
  const strokeWidth =
    puzzle.size === 4 ? 32 : puzzle.size === 5 ? 30 : puzzle.size === 6 ? 28 : 26;
  const letterSizeClass =
    puzzle.size === 4
      ? "text-2xl sm:text-3xl lg:text-4xl 2xl:text-5xl"
      : puzzle.size === 5
        ? "text-xl sm:text-2xl lg:text-3xl 2xl:text-4xl"
        : puzzle.size === 6
          ? "text-lg sm:text-xl lg:text-2xl 2xl:text-3xl"
          : "text-base sm:text-lg lg:text-xl 2xl:text-2xl";
  const gridGapClass =
    puzzle.size >= 7 ? "gap-1 lg:gap-1.5 2xl:gap-2" : "gap-1.5 lg:gap-2 2xl:gap-2.5";
  const tileRadiusClass =
    puzzle.size >= 7
      ? "rounded-lg lg:rounded-xl 2xl:rounded-2xl"
      : "rounded-xl lg:rounded-2xl";

  return (
    <div
      onAnimationEnd={() => setIsShaking(false)}
      className={`mx-auto w-full max-w-[400px] select-none [--rim-col:2.1rem] lg:max-w-[min(32rem,62dvh)] lg:[--rim-col:2.4rem] xl:max-w-[min(36rem,64dvh)] 2xl:max-w-[min(42rem,66dvh)] 2xl:[--rim-col:2.75rem] ${
        isShaking ? "animate-micro-shake" : ""
      }`}
    >
      {/* Column Rim Row */}
      <div
        className="mb-1.5 grid items-center gap-1.5 2xl:mb-2 2xl:gap-2"
        style={{
          gridTemplateColumns: `var(--rim-col) repeat(${puzzle.size}, minmax(0, 1fr))`,
        }}
      >
        <div aria-hidden="true" />
        {rimStatuses.cols.map((col, c) => {
          const canAutoCross =
            !solved &&
            (col.target === 0 || col.status === "satisfied") &&
            col.open > col.active;
          return (
            <button
              key={`col-${c}`}
              type="button"
              onClick={() => {
                if (canAutoCross) {
                  onAutoCrossCol(c);
                  spawnBurst([{ r: 0, c }], "var(--start-bg)", 4);
                }
              }}
              title={
                canAutoCross
                  ? `Tap to cross remaining empty tiles in Column ${c + 1}`
                  : `Column ${c + 1}: ${col.active}/${col.target} path tiles`
              }
              aria-label={`Column ${c + 1} target ${col.target}, active ${col.active}`}
              className={`mx-auto flex h-8 w-8 items-center justify-center rounded-lg font-mono text-sm transition-all sm:h-9 sm:w-9 sm:text-base 2xl:h-11 2xl:w-11 2xl:rounded-xl 2xl:text-lg ${getRimClasses(
                col,
                hintColSet.has(c),
              )}`}
            >
              {col.target}
            </button>
          );
        })}
      </div>

      {/* Main Board Area: Left Row Rims + Interactive Grid */}
      <div
        className="grid items-stretch gap-1.5 2xl:gap-2"
        style={{
          gridTemplateColumns: `var(--rim-col) minmax(0, 1fr)`,
        }}
      >
        {/* Row Rim Column */}
        <div
          className="grid items-center gap-1.5 2xl:gap-2"
          style={{ gridTemplateRows: `repeat(${puzzle.size}, minmax(0, 1fr))` }}
        >
          {rimStatuses.rows.map((row, r) => {
            const canAutoCross =
              !solved &&
              (row.target === 0 || row.status === "satisfied") &&
              row.open > row.active;
            return (
              <button
                key={`row-${r}`}
                type="button"
                onClick={() => {
                  if (canAutoCross) {
                    onAutoCrossRow(r);
                    spawnBurst([{ r, c: 0 }], "var(--start-bg)", 4);
                  }
                }}
                title={
                  canAutoCross
                    ? `Tap to cross remaining empty tiles in Row ${r + 1}`
                    : `Row ${r + 1}: ${row.active}/${row.target} path tiles`
                }
                aria-label={`Row ${r + 1} target ${row.target}, active ${row.active}`}
                className={`mx-auto flex h-8 w-8 items-center justify-center rounded-lg font-mono text-sm transition-all sm:h-9 sm:w-9 sm:text-base 2xl:h-11 2xl:w-11 2xl:rounded-xl 2xl:text-lg ${getRimClasses(
                  row,
                  hintRowSet.has(r),
                )}`}
              >
                {row.target}
              </button>
            );
          })}
        </div>

        {/* Interactive Letter Grid with SVG Path strictly BEHIND letters */}
        <div
          ref={gridRef}
          role="grid"
          tabIndex={0}
          aria-label={`Letterline ${puzzle.size} by ${puzzle.size} puzzle grid. Drag orthogonally to connect letters, tap to cross out decoys, or use arrow keys with Shift to trace.`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleKeyDown}
          onBlur={() => setFocusedCell(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            if (solved) return;
            const cell = hitTestCell(e.clientX, e.clientY, false);
            if (
              cell &&
              !sameCoord(cell, puzzle.start) &&
              !sameCoord(cell, puzzle.end)
            ) {
              onToggleCross(cell);
            }
          }}
          className="relative aspect-square w-full touch-none rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/80 p-2 shadow-[0_4px_14px_rgba(28,27,24,0.06)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          {/* Tile Backgrounds Layer (z-0) */}
          <div
            className={`grid h-full w-full ${gridGapClass}`}
            style={{
              gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${puzzle.size}, minmax(0, 1fr))`,
            }}
          >
            {puzzle.grid.map((rowArr, r) =>
              rowArr.map((_, c) => {
                const k = cellKey(r, c);
                const isStart = sameCoord({ r, c }, puzzle.start);
                const isEnd = sameCoord({ r, c }, puzzle.end);
                const isCrossed = crossedSet.has(k);
                const isHinted = hintCellSet.has(k);
                const isFocused = focusedCell && sameCoord(focusedCell, { r, c });

                let tileClass = "bg-[var(--tile-bg)] border-[var(--border)]/70 shadow-xs";
                if (isStart) {
                  tileClass =
                    "bg-[var(--start-soft)] border-[var(--start-bg)] border-2 shadow-xs";
                } else if (isEnd) {
                  tileClass =
                    "bg-[var(--end-soft)] border-[var(--end-bg)] border-2 shadow-xs";
                } else if (isCrossed) {
                  tileClass =
                    "bg-[var(--tile-crossed)] border-[var(--border)]/40 opacity-80";
                }

                return (
                  <div
                    key={`bg-${k}`}
                    className={`${tileRadiusClass} border transition-colors duration-150 ${tileClass} ${
                      isHinted ? "animate-hint-pulse" : ""
                    } ${isFocused ? "ring-2 ring-[var(--primary)]/50" : ""}`}
                  />
                );
              }),
            )}
          </div>

          {/* Continuous Rounded SVG Path Layer — strictly BEHIND letters (z-10) */}
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
            className="pointer-events-none absolute inset-2 z-10 h-[calc(100%-1rem)] w-[calc(100%-1rem)]"
          >
            {state.edges.map((eKey) => {
              const [a, b] = parseEdgeKey(eKey);
              const x1 = a.c * 100 + 50;
              const y1 = a.r * 100 + 50;
              const x2 = b.c * 100 + 50;
              const y2 = b.r * 100 + 50;

              let strokeColor = "var(--path-neutral)";
              if (solved || startEdgeSet.has(eKey)) {
                strokeColor = "var(--path-start)";
              } else if (endEdgeSet.has(eKey)) {
                strokeColor = "var(--path-end)";
              }

              return (
                <line
                  key={eKey}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={strokeColor}
                  strokeOpacity={solved ? 0.34 : 0.28}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  className="transition-all duration-150"
                />
              );
            })}

            {/* Subtle node discs on active path cells for continuous rounded feel */}
            {Array.from(activeCellSet).map((k) => {
              const [r, c] = k.split(",").map(Number);
              const isStart = sameCoord({ r, c }, puzzle.start);
              const isEnd = sameCoord({ r, c }, puzzle.end);
              // Only draw center disc if cell has at least one edge
              const hasEdge = state.edges.some((e) => {
                const [a, b] = parseEdgeKey(e);
                return (a.r === r && a.c === c) || (b.r === r && b.c === c);
              });
              if (!hasEdge) return null;

              const fillColor = isStart
                ? "var(--start-bg)"
                : isEnd
                  ? "var(--end-bg)"
                  : "var(--path-start)";

              return (
                <circle
                  key={`node-${k}`}
                  cx={c * 100 + 50}
                  cy={r * 100 + 50}
                  r={strokeWidth * 0.54}
                  fill={fillColor}
                  fillOpacity={0.22}
                />
              );
            })}
          </svg>

          {/* Uppercase Letter Glyphs & START/END Badges Layer — strictly ABOVE SVG (z-20) */}
          <div
            className={`pointer-events-none absolute inset-2 z-20 grid ${gridGapClass}`}
            style={{
              gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${puzzle.size}, minmax(0, 1fr))`,
            }}
          >
            {puzzle.grid.map((rowArr, r) =>
              rowArr.map((letter, c) => {
                const k = cellKey(r, c);
                const isStart = sameCoord({ r, c }, puzzle.start);
                const isEnd = sameCoord({ r, c }, puzzle.end);
                const isCrossed = crossedSet.has(k);
                const isActive = activeCellSet.has(k);

                return (
                  <div
                    key={`fg-${k}`}
                    role="gridcell"
                    aria-label={`Row ${r + 1} Column ${c + 1}, letter ${letter}${
                      isStart ? ", START" : isEnd ? ", END" : ""
                    }${isCrossed ? ", crossed out" : ""}`}
                    className="relative flex flex-col items-center justify-center rounded-xl"
                  >
                    {isStart && (
                      <span
                        className={`absolute top-0 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--start-bg)] leading-none font-extrabold tracking-wider text-[var(--start-ink)] uppercase shadow-xs ${
                          puzzle.size >= 7
                            ? "px-1 py-[2px] text-[6.5px] sm:text-[7.5px]"
                            : "px-1.5 py-[2px] text-[8px] sm:text-[9px]"
                        }`}
                      >
                        START
                      </span>
                    )}
                    {isEnd && (
                      <span
                        className={`absolute top-0 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--end-bg)] leading-none font-extrabold tracking-wider text-[var(--end-ink)] uppercase shadow-xs ${
                          puzzle.size >= 7
                            ? "px-1 py-[2px] text-[6.5px] sm:text-[7.5px]"
                            : "px-1.5 py-[2px] text-[8px] sm:text-[9px]"
                        }`}
                      >
                        END
                      </span>
                    )}

                    <span
                      className={`font-sans leading-none font-extrabold tracking-tight transition-transform duration-150 ${letterSizeClass} ${
                        isCrossed
                          ? "scale-90 text-[var(--tile-crossed-ink)]"
                          : isActive
                            ? "scale-105 text-[var(--foreground)]"
                            : "text-[var(--foreground)]"
                      }`}
                    >
                      {letter}
                    </span>

                    {isCrossed && !isStart && !isEnd && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 flex items-center justify-center text-2xl font-light text-[var(--tile-crossed-ink)]/70"
                      >
                        ×
                      </span>
                    )}
                  </div>
                );
              }),
            )}
          </div>

          {/* Particle Bursts Layer (z-30) */}
          <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-2xl">
            {particles.map((p) => (
              <span
                key={p.id}
                className="animate-particle absolute h-2 w-2 rounded-full"
                style={
                  {
                    left: `${p.xPct}%`,
                    top: `${p.yPct}%`,
                    backgroundColor: p.color,
                    "--px": p.px,
                    "--py": p.py,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
