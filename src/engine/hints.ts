import {
  buildAdjacency,
  cellKey,
  computeRimStatuses,
  coordKey,
  edgeKey,
  findCycles,
  getActiveCellSet,
  getNeighbors,
  isPuzzleSolved,
  parseCellKey,
  parseEdgeKey,
  sameCoord,
  traceChainFrom,
} from "./graph";
import type { Coord, EdgeKey, HintAction, HintResult, PlayerState, Puzzle } from "./types";

export function applyHintAction(
  state: PlayerState,
  action: HintAction,
): PlayerState {
  const edges = new Set(state.edges);
  const crossed = new Set(state.crossed);

  switch (action.type) {
    case "remove_edge":
      edges.delete(action.edge);
      break;
    case "add_edge": {
      edges.add(action.edge);
      const [a, b] = parseEdgeKey(action.edge);
      crossed.delete(coordKey(a));
      crossed.delete(coordKey(b));
      break;
    }
    case "cross_cells":
      for (const c of action.cells) {
        crossed.add(coordKey(c));
      }
      break;
    case "uncross_cell":
      crossed.delete(coordKey(action.cell));
      break;
  }

  return {
    edges: Array.from(edges),
    crossed: Array.from(crossed),
  };
}

/**
 * 2-Step Smart Hint Engine:
 * 1. First detects any contradiction (branching, exceeded rim, cycle, over-crossed line, or wrong segment).
 * 2. Otherwise finds the easiest logically forced deduction:
 *    - A `0` rim row/column with uncrossed tiles
 *    - A satisfied rim row/column with uncrossed non-path tiles
 *    - A rim line whose open tiles equal its target count
 *    - A forced single neighbor from START or END tip
 *    - The next logical path step from the active tip
 */
export function analyzeHint(puzzle: Puzzle, state: PlayerState): HintResult {
  if (isPuzzleSolved(puzzle, state)) {
    return {
      kind: "solved",
      title: "Puzzle Complete",
      explanation: `You traced "${puzzle.phrase}" with every rim count matched.`,
      highlightCells: [],
      highlightRows: [],
      highlightCols: [],
    };
  }

  const solutionEdgeSet = new Set(puzzle.solutionEdges);
  const solutionCellSet = new Set(puzzle.solutionPath.map(coordKey));
  const playerEdgeSet = new Set(state.edges);
  const crossedSet = new Set(state.crossed);
  const activeSet = getActiveCellSet(puzzle, state.edges);
  const adj = buildAdjacency(state.edges);
  const { rows, cols } = computeRimStatuses(puzzle, state);

  // --- STEP 1: Catch contradictions ---

  // 1a. Branching (degree > 2, or degree > 1 at START/END)
  const startK = coordKey(puzzle.start);
  const endK = coordKey(puzzle.end);
  for (const [k, nbrs] of adj.entries()) {
    const maxDeg = k === startK || k === endK ? 1 : 2;
    if (nbrs.length > maxDeg) {
      const cell = parseCellKey(k);
      const badNeighbor = nbrs.find((nk) => !solutionEdgeSet.has(edgeKey(cell, parseCellKey(nk)))) ?? nbrs[nbrs.length - 1];
      const badEdge = edgeKey(cell, parseCellKey(badNeighbor));
      return {
        kind: "contradiction",
        title: "Path cannot branch",
        explanation:
          k === startK || k === endK
            ? `${k === startK ? "START" : "END"} can only connect to one tile.`
            : `Tile "${puzzle.grid[cell.r][cell.c]}" has ${nbrs.length} connections — a path never splits.`,
        highlightCells: [cell, parseCellKey(badNeighbor)],
        highlightRows: [],
        highlightCols: [],
        applyAction: { type: "remove_edge", edge: badEdge },
      };
    }
  }

  // 1b. Exceeded rim counts (rows then cols)
  for (let r = 0; r < puzzle.size; r++) {
    if (rows[r].status === "exceeded") {
      const wrongEdge = state.edges.find((e) => {
        if (solutionEdgeSet.has(e)) return false;
        const [a, b] = parseEdgeKey(e);
        return a.r === r || b.r === r;
      });
      const fallbackEdge = state.edges.find((e) => {
        const [a, b] = parseEdgeKey(e);
        return a.r === r || b.r === r;
      });
      const targetEdge = wrongEdge ?? fallbackEdge;
      return {
        kind: "contradiction",
        title: `Row ${r + 1} count exceeded`,
        explanation: `Row ${r + 1} needs exactly ${rows[r].target} path tiles, but currently has ${rows[r].active}.`,
        highlightCells: targetEdge ? parseEdgeKey(targetEdge) : [],
        highlightRows: [r],
        highlightCols: [],
        applyAction: targetEdge ? { type: "remove_edge", edge: targetEdge } : undefined,
      };
    }
  }

  for (let c = 0; c < puzzle.size; c++) {
    if (cols[c].status === "exceeded") {
      const wrongEdge = state.edges.find((e) => {
        if (solutionEdgeSet.has(e)) return false;
        const [a, b] = parseEdgeKey(e);
        return a.c === c || b.c === c;
      });
      const fallbackEdge = state.edges.find((e) => {
        const [a, b] = parseEdgeKey(e);
        return a.c === c || b.c === c;
      });
      const targetEdge = wrongEdge ?? fallbackEdge;
      return {
        kind: "contradiction",
        title: `Column ${c + 1} count exceeded`,
        explanation: `Column ${c + 1} needs exactly ${cols[c].target} path tiles, but currently has ${cols[c].active}.`,
        highlightCells: targetEdge ? parseEdgeKey(targetEdge) : [],
        highlightRows: [],
        highlightCols: [c],
        applyAction: targetEdge ? { type: "remove_edge", edge: targetEdge } : undefined,
      };
    }
  }

  // 1c. Isolated loop / cycle
  const cycles = findCycles(state.edges);
  if (cycles.length > 0) {
    const cycleCells = cycles[0];
    const cycleSet = new Set(cycleCells.map(coordKey));
    const badEdge =
      state.edges.find((e) => {
        const [a, b] = parseEdgeKey(e);
        return cycleSet.has(coordKey(a)) && cycleSet.has(coordKey(b)) && !solutionEdgeSet.has(e);
      }) ??
      state.edges.find((e) => {
        const [a, b] = parseEdgeKey(e);
        return cycleSet.has(coordKey(a)) && cycleSet.has(coordKey(b));
      });
    return {
      kind: "contradiction",
      title: "Closed loop detected",
      explanation: "The path must run cleanly from START to END without forming a loop.",
      highlightCells: cycleCells,
      highlightRows: [],
      highlightCols: [],
      applyAction: badEdge ? { type: "remove_edge", edge: badEdge } : undefined,
    };
  }

  // 1d. Over-crossed rim line (impossible to reach rim count)
  for (let r = 0; r < puzzle.size; r++) {
    if (rows[r].status === "impossible") {
      const wrongCross = puzzle.solutionPath.find(
        (cell) => cell.r === r && crossedSet.has(coordKey(cell)),
      );
      if (wrongCross) {
        return {
          kind: "contradiction",
          title: `Row ${r + 1} has too few open tiles`,
          explanation: `Row ${r + 1} needs ${rows[r].target} path tiles, so "${puzzle.grid[wrongCross.r][wrongCross.c]}" cannot be crossed out.`,
          highlightCells: [wrongCross],
          highlightRows: [r],
          highlightCols: [],
          applyAction: { type: "uncross_cell", cell: wrongCross },
        };
      }
    }
  }

  for (let c = 0; c < puzzle.size; c++) {
    if (cols[c].status === "impossible") {
      const wrongCross = puzzle.solutionPath.find(
        (cell) => cell.c === c && crossedSet.has(coordKey(cell)),
      );
      if (wrongCross) {
        return {
          kind: "contradiction",
          title: `Column ${c + 1} has too few open tiles`,
          explanation: `Column ${c + 1} needs ${cols[c].target} path tiles, so "${puzzle.grid[wrongCross.r][wrongCross.c]}" cannot be crossed out.`,
          highlightCells: [wrongCross],
          highlightRows: [],
          highlightCols: [c],
          applyAction: { type: "uncross_cell", cell: wrongCross },
        };
      }
    }
  }

  // 1e. Incorrectly crossed-out solution tile
  for (const cell of puzzle.solutionPath) {
    if (crossedSet.has(coordKey(cell))) {
      return {
        kind: "contradiction",
        title: "Needed tile crossed out",
        explanation: `The tile "${puzzle.grid[cell.r][cell.c]}" in Row ${cell.r + 1}, Col ${cell.c + 1} is required to complete the phrase and rim counts.`,
        highlightCells: [cell],
        highlightRows: [cell.r],
        highlightCols: [cell.c],
        applyAction: { type: "uncross_cell", cell },
      };
    }
  }

  // 1f. Off-path segment (breaks unique spelling or rim constraints)
  const wrongEdge = state.edges.find((e) => !solutionEdgeSet.has(e));
  if (wrongEdge) {
    const [a, b] = parseEdgeKey(wrongEdge);
    return {
      kind: "contradiction",
      title: "Segment breaks the phrase",
      explanation: `Connecting "${puzzle.grid[a.r][a.c]}" and "${puzzle.grid[b.r][b.c]}" forces a dead end or wrong spelling. Remove this link.`,
      highlightCells: [a, b],
      highlightRows: [],
      highlightCols: [],
      applyAction: { type: "remove_edge", edge: wrongEdge },
    };
  }

  // --- STEP 2: Logically forced moves (no contradictions present) ---

  // 2a. Zero-count row or column with uncrossed cells
  for (let r = 0; r < puzzle.size; r++) {
    if (puzzle.rowCounts[r] === 0) {
      const toCross: Coord[] = [];
      for (let c = 0; c < puzzle.size; c++) {
        if (!crossedSet.has(cellKey(r, c))) toCross.push({ r, c });
      }
      if (toCross.length > 0) {
        return {
          kind: "forced_cross",
          title: `Zero count in Row ${r + 1}`,
          explanation: `Row ${r + 1} has a rim count of 0 — tap the "0" rim number to cross out its ${toCross.length} remaining tiles.`,
          highlightCells: toCross,
          highlightRows: [r],
          highlightCols: [],
          applyAction: { type: "cross_cells", cells: toCross },
        };
      }
    }
  }

  for (let c = 0; c < puzzle.size; c++) {
    if (puzzle.colCounts[c] === 0) {
      const toCross: Coord[] = [];
      for (let r = 0; r < puzzle.size; r++) {
        if (!crossedSet.has(cellKey(r, c))) toCross.push({ r, c });
      }
      if (toCross.length > 0) {
        return {
          kind: "forced_cross",
          title: `Zero count in Column ${c + 1}`,
          explanation: `Column ${c + 1} has a rim count of 0 — tap the "0" rim number to cross out its ${toCross.length} remaining tiles.`,
          highlightCells: toCross,
          highlightRows: [],
          highlightCols: [c],
          applyAction: { type: "cross_cells", cells: toCross },
        };
      }
    }
  }

  // 2b. Satisfied rim row or column with remaining uncrossed non-path tiles
  for (let r = 0; r < puzzle.size; r++) {
    if (rows[r].status === "satisfied") {
      const toCross: Coord[] = [];
      for (let c = 0; c < puzzle.size; c++) {
        const k = cellKey(r, c);
        if (!activeSet.has(k) && !crossedSet.has(k)) {
          toCross.push({ r, c });
        }
      }
      if (toCross.length > 0) {
        return {
          kind: "forced_cross",
          title: `Row ${r + 1} is complete`,
          explanation: `Row ${r + 1} already has all ${rows[r].target} path tiles. Cross out the remaining ${toCross.length} decoy tile${toCross.length > 1 ? "s" : ""}.`,
          highlightCells: toCross,
          highlightRows: [r],
          highlightCols: [],
          applyAction: { type: "cross_cells", cells: toCross },
        };
      }
    }
  }

  for (let c = 0; c < puzzle.size; c++) {
    if (cols[c].status === "satisfied") {
      const toCross: Coord[] = [];
      for (let r = 0; r < puzzle.size; r++) {
        const k = cellKey(r, c);
        if (!activeSet.has(k) && !crossedSet.has(k)) {
          toCross.push({ r, c });
        }
      }
      if (toCross.length > 0) {
        return {
          kind: "forced_cross",
          title: `Column ${c + 1} is complete`,
          explanation: `Column ${c + 1} already has all ${cols[c].target} path tiles. Cross out the remaining ${toCross.length} decoy tile${toCross.length > 1 ? "s" : ""}.`,
          highlightCells: toCross,
          highlightRows: [],
          highlightCols: [c],
          applyAction: { type: "cross_cells", cells: toCross },
        };
      }
    }
  }

  // 2c. Forced single open neighbor from START tip or END tip
  const fromStart = traceChainFrom(puzzle.start, adj, puzzle.end);
  const fromEnd = traceChainFrom(puzzle.end, adj, puzzle.start);

  const checkTipForced = (
    tip: Coord,
    prevCell: Coord | undefined,
    directionLabel: string,
  ): HintResult | null => {
    const pathIdx = puzzle.solutionPath.findIndex((p) => sameCoord(p, tip));
    if (pathIdx === -1) return null;

    const openNeighbors = getNeighbors(tip, puzzle.size).filter((n) => {
      if (prevCell && sameCoord(n, prevCell)) return false;
      if (crossedSet.has(coordKey(n))) return false;
      // Exclude already-interior path cells
      const nk = coordKey(n);
      const deg = (adj.get(nk) ?? []).length;
      if (deg >= 2) return false;
      if (sameCoord(n, puzzle.start) && deg >= 1) return false;
      if (sameCoord(n, puzzle.end) && deg >= 1) return false;
      return true;
    });

    if (openNeighbors.length === 1) {
      const only = openNeighbors[0];
      const e = edgeKey(tip, only);
      if (solutionEdgeSet.has(e) && !playerEdgeSet.has(e)) {
        return {
          kind: "forced_edge",
          title: "Only one open move",
          explanation: `From "${puzzle.grid[tip.r][tip.c]}" (${directionLabel}), "${puzzle.grid[only.r][only.c]}" is the only uncrossed orthogonal neighbor left.`,
          highlightCells: [tip, only],
          highlightRows: [],
          highlightCols: [],
          applyAction: { type: "add_edge", edge: e },
        };
      }
    }
    return null;
  };

  const startTip = fromStart.cells[fromStart.cells.length - 1];
  const startPrev = fromStart.cells[fromStart.cells.length - 2];
  const forcedStart = checkTipForced(startTip, startPrev, "from START");
  if (forcedStart) return forcedStart;

  const endTip = fromEnd.cells[fromEnd.cells.length - 1];
  const endPrev = fromEnd.cells[fromEnd.cells.length - 2];
  const forcedEnd = checkTipForced(endTip, endPrev, "from END");
  if (forcedEnd) return forcedEnd;

  // 2d. Row or column where open === target (every uncrossed tile must be on path)
  for (let r = 0; r < puzzle.size; r++) {
    if (rows[r].open === rows[r].target && rows[r].active < rows[r].target) {
      const nextSolEdge = puzzle.solutionEdges.find((e) => {
        if (playerEdgeSet.has(e)) return false;
        const [a, b] = parseEdgeKey(e);
        return a.r === r || b.r === r;
      });
      if (nextSolEdge) {
        const [a, b] = parseEdgeKey(nextSolEdge);
        return {
          kind: "forced_edge",
          title: `Row ${r + 1} is locked in`,
          explanation: `Row ${r + 1} has ${rows[r].open} open tiles left for a count of ${rows[r].target}, so every open tile in it belongs to the path.`,
          highlightCells: [a, b],
          highlightRows: [r],
          highlightCols: [],
          applyAction: { type: "add_edge", edge: nextSolEdge },
        };
      }
    }
  }

  for (let c = 0; c < puzzle.size; c++) {
    if (cols[c].open === cols[c].target && cols[c].active < cols[c].target) {
      const nextSolEdge = puzzle.solutionEdges.find((e) => {
        if (playerEdgeSet.has(e)) return false;
        const [a, b] = parseEdgeKey(e);
        return a.c === c || b.c === c;
      });
      if (nextSolEdge) {
        const [a, b] = parseEdgeKey(nextSolEdge);
        return {
          kind: "forced_edge",
          title: `Column ${c + 1} is locked in`,
          explanation: `Column ${c + 1} has ${cols[c].open} open tiles left for a count of ${cols[c].target}, so every open tile in it belongs to the path.`,
          highlightCells: [a, b],
          highlightRows: [],
          highlightCols: [c],
          applyAction: { type: "add_edge", edge: nextSolEdge },
        };
      }
    }
  }

  // 2e. Next forced segment extending START tip (or first missing solution edge)
  const startTipIdx = puzzle.solutionPath.findIndex((p) => sameCoord(p, startTip));
  if (startTipIdx >= 0 && startTipIdx < puzzle.solutionPath.length - 1) {
    const nextCell = puzzle.solutionPath[startTipIdx + 1];
    const nextEdge = edgeKey(startTip, nextCell);
    if (!playerEdgeSet.has(nextEdge)) {
      return {
        kind: "forced_edge",
        title: "Continue from START",
        explanation: `Spelling and rim counts point from "${puzzle.grid[startTip.r][startTip.c]}" to "${puzzle.grid[nextCell.r][nextCell.c]}" (Row ${nextCell.r + 1}, Col ${nextCell.c + 1}).`,
        highlightCells: [startTip, nextCell],
        highlightRows: [nextCell.r],
        highlightCols: [nextCell.c],
        applyAction: { type: "add_edge", edge: nextEdge },
      };
    }
  }

  const missingEdge: EdgeKey | undefined = puzzle.solutionEdges.find(
    (e) => !playerEdgeSet.has(e),
  );
  if (missingEdge) {
    const [a, b] = parseEdgeKey(missingEdge);
    return {
      kind: "forced_edge",
      title: "Guaranteed connection",
      explanation: `Connect "${puzzle.grid[a.r][a.c]}" to "${puzzle.grid[b.r][b.c]}" to satisfy the remaining rim counts.`,
      highlightCells: [a, b],
      highlightRows: [],
      highlightCols: [],
      applyAction: { type: "add_edge", edge: missingEdge },
    };
  }

  // Fallback: clear any remaining uncrossed decoy
  const uncrossedDecoy = (() => {
    for (let r = 0; r < puzzle.size; r++) {
      for (let c = 0; c < puzzle.size; c++) {
        const k = cellKey(r, c);
        if (!solutionCellSet.has(k) && !crossedSet.has(k)) return { r, c };
      }
    }
    return null;
  })();

  return {
    kind: "forced_cross",
    title: "Eliminate decoy",
    explanation: "Cross out an unused decoy tile to narrow the remaining path.",
    highlightCells: uncrossedDecoy ? [uncrossedDecoy] : [],
    highlightRows: [],
    highlightCols: [],
    applyAction: uncrossedDecoy ? { type: "cross_cells", cells: [uncrossedDecoy] } : undefined,
  };
}
