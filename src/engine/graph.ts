import type {
  CellKey,
  Coord,
  DualEndTray,
  EdgeKey,
  PlayerState,
  Puzzle,
  RimLineStatus,
} from "./types";

export const ORTHO_DIRS: readonly Coord[] = [
  { r: -1, c: 0 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
  { r: 0, c: 1 },
];

export function cellKey(r: number, c: number): CellKey {
  return `${r},${c}`;
}

export function coordKey(coord: Coord): CellKey {
  return `${coord.r},${coord.c}`;
}

export function parseCellKey(key: CellKey): Coord {
  const [r, c] = key.split(",").map(Number);
  return { r, c };
}

export function sameCoord(a: Coord, b: Coord): boolean {
  return a.r === b.r && a.c === b.c;
}

export function areOrthogonal(a: Coord, b: Coord): boolean {
  return Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;
}

export function edgeKey(a: Coord, b: Coord): EdgeKey {
  if (a.r < b.r || (a.r === b.r && a.c < b.c)) {
    return `${a.r},${a.c}-${b.r},${b.c}`;
  }
  return `${b.r},${b.c}-${a.r},${a.c}`;
}

export function parseEdgeKey(key: EdgeKey): [Coord, Coord] {
  const [left, right] = key.split("-");
  return [parseCellKey(left), parseCellKey(right)];
}

export function getNeighbors(coord: Coord, size: number): Coord[] {
  const result: Coord[] = [];
  for (const d of ORTHO_DIRS) {
    const nr = coord.r + d.r;
    const nc = coord.c + d.c;
    if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
      result.push({ r: nr, c: nc });
    }
  }
  return result;
}

export function buildAdjacency(edges: readonly EdgeKey[]): Map<CellKey, CellKey[]> {
  const adj = new Map<CellKey, CellKey[]>();
  for (const e of edges) {
    const [a, b] = parseEdgeKey(e);
    const ak = coordKey(a);
    const bk = coordKey(b);
    if (!adj.has(ak)) adj.set(ak, []);
    if (!adj.has(bk)) adj.set(bk, []);
    adj.get(ak)!.push(bk);
    adj.get(bk)!.push(ak);
  }
  return adj;
}

export function getActiveCellSet(puzzle: Puzzle, edges: readonly EdgeKey[]): Set<CellKey> {
  const active = new Set<CellKey>([coordKey(puzzle.start), coordKey(puzzle.end)]);
  for (const e of edges) {
    const [a, b] = parseEdgeKey(e);
    active.add(coordKey(a));
    active.add(coordKey(b));
  }
  return active;
}

export function traceChainFrom(
  origin: Coord,
  adj: Map<CellKey, CellKey[]>,
  otherEndpoint?: Coord,
): { cells: Coord[]; reachedOther: boolean; hitBranch: boolean } {
  const cells: Coord[] = [origin];
  const visited = new Set<CellKey>([coordKey(origin)]);
  const startNeighbors = adj.get(coordKey(origin)) ?? [];

  if (startNeighbors.length === 0) {
    return { cells, reachedOther: false, hitBranch: false };
  }
  if (startNeighbors.length > 1) {
    return { cells, reachedOther: false, hitBranch: true };
  }

  let prevKey = coordKey(origin);
  let currKey = startNeighbors[0];
  let hitBranch = false;

  while (currKey) {
    if (visited.has(currKey)) break;
    visited.add(currKey);
    const currCoord = parseCellKey(currKey);
    cells.push(currCoord);

    if (otherEndpoint && sameCoord(currCoord, otherEndpoint)) {
      const endDeg = (adj.get(currKey) ?? []).length;
      return { cells, reachedOther: true, hitBranch: endDeg > 1 };
    }

    const neighbors = adj.get(currKey) ?? [];
    if (neighbors.length > 2) {
      hitBranch = true;
      break;
    }

    const nextKey = neighbors.find((n) => n !== prevKey);
    if (!nextKey) break;
    prevKey = currKey;
    currKey = nextKey;
  }

  return { cells, reachedOther: false, hitBranch };
}

export function computeDualEndTray(
  puzzle: Puzzle,
  edges: readonly EdgeKey[],
): DualEndTray {
  const adj = buildAdjacency(edges);
  const totalSlots = puzzle.letters.length;

  const fromStart = traceChainFrom(puzzle.start, adj, puzzle.end);
  const fromEnd = fromStart.reachedOther
    ? { cells: [] as Coord[], reachedOther: true, hitBranch: false }
    : traceChainFrom(puzzle.end, adj, puzzle.start);

  const startLetters = fromStart.cells
    .map((c) => puzzle.grid[c.r][c.c])
    .join("");
  const endLetters = fromEnd.cells
    .slice()
    .reverse()
    .map((c) => puzzle.grid[c.r][c.c])
    .join("");

  // Map each slot to its wordIndex
  const wordIndexForSlot: number[] = [];
  puzzle.wordLengths.forEach((len, wIdx) => {
    for (let i = 0; i < len; i++) {
      wordIndexForSlot.push(wIdx);
    }
  });

  const slots: DualEndTray["slots"] = Array.from({ length: totalSlots }, (_, idx) => ({
    letter: null,
    source: null,
    wordIndex: wordIndexForSlot[idx] ?? 0,
  }));

  if (fromStart.reachedOther && fromStart.cells.length === totalSlots) {
    for (let i = 0; i < totalSlots; i++) {
      slots[i].letter = startLetters[i] ?? null;
      slots[i].source = "both";
    }
  } else {
    for (let i = 0; i < Math.min(fromStart.cells.length, totalSlots); i++) {
      slots[i].letter = startLetters[i];
      slots[i].source = "start";
    }
    for (let i = 0; i < Math.min(fromEnd.cells.length, totalSlots); i++) {
      const slotIdx = totalSlots - 1 - i;
      const cell = fromEnd.cells[i];
      const letter = puzzle.grid[cell.r][cell.c];
      if (slots[slotIdx].source === "start") {
        // Overlap without full connection; keep start slot visible if colliding
        continue;
      }
      slots[slotIdx].letter = letter;
      slots[slotIdx].source = "end";
    }
  }

  return {
    startCells: fromStart.cells,
    startLetters,
    endCells: fromEnd.cells,
    endLetters,
    connected: fromStart.reachedOther && fromStart.cells.length === totalSlots,
    totalSlots,
    slots,
  };
}

export function computeRimStatuses(
  puzzle: Puzzle,
  state: PlayerState,
): { rows: RimLineStatus[]; cols: RimLineStatus[] } {
  const active = getActiveCellSet(puzzle, state.edges);
  const crossed = new Set<CellKey>(state.crossed);
  const size = puzzle.size;

  const evaluate = (target: number, act: number, crs: number): RimLineStatus => {
    const open = size - crs;
    let status: RimLineStatus["status"] = "partial";
    if (act > target) {
      status = "exceeded";
    } else if (open < target) {
      status = "impossible";
    } else if (act === target) {
      status = "satisfied";
    } else if (act === 0) {
      status = "empty";
    }
    return { target, active: act, crossed: crs, open, status };
  };

  const rows: RimLineStatus[] = [];
  for (let r = 0; r < size; r++) {
    let act = 0;
    let crs = 0;
    for (let c = 0; c < size; c++) {
      const k = cellKey(r, c);
      if (active.has(k)) act++;
      if (crossed.has(k)) crs++;
    }
    rows.push(evaluate(puzzle.rowCounts[r], act, crs));
  }

  const cols: RimLineStatus[] = [];
  for (let c = 0; c < size; c++) {
    let act = 0;
    let crs = 0;
    for (let r = 0; r < size; r++) {
      const k = cellKey(r, c);
      if (active.has(k)) act++;
      if (crossed.has(k)) crs++;
    }
    cols.push(evaluate(puzzle.colCounts[c], act, crs));
  }

  return { rows, cols };
}

export function findCycles(edges: readonly EdgeKey[]): Coord[][] {
  const adj = buildAdjacency(edges);
  const visited = new Set<CellKey>();
  const cycles: Coord[][] = [];

  for (const startNode of adj.keys()) {
    if (visited.has(startNode)) continue;
    // BFS/DFS component
    const compNodes: CellKey[] = [];
    const stack: CellKey[] = [startNode];
    visited.add(startNode);
    let edgeDoubleCount = 0;
    while (stack.length > 0) {
      const u = stack.pop()!;
      compNodes.push(u);
      const nbrs = adj.get(u) ?? [];
      edgeDoubleCount += nbrs.length;
      for (const v of nbrs) {
        if (!visited.has(v)) {
          visited.add(v);
          stack.push(v);
        }
      }
    }
    const edgeCount = edgeDoubleCount / 2;
    if (edgeCount >= compNodes.length && compNodes.length >= 3) {
      cycles.push(compNodes.map(parseCellKey));
    }
  }
  return cycles;
}

export function isPuzzleSolved(puzzle: Puzzle, state: PlayerState): boolean {
  const totalLen = puzzle.letters.length;
  if (state.edges.length !== totalLen - 1) return false;

  const adj = buildAdjacency(state.edges);
  // Check degree constraints: start=1, end=1, all others=2
  const startKey = coordKey(puzzle.start);
  const endKey = coordKey(puzzle.end);

  if ((adj.get(startKey)?.length ?? 0) !== 1) return false;
  if ((adj.get(endKey)?.length ?? 0) !== 1) return false;
  if (adj.size !== totalLen) return false;

  for (const [k, nbrs] of adj.entries()) {
    if (k === startKey || k === endKey) {
      if (nbrs.length !== 1) return false;
    } else if (nbrs.length !== 2) {
      return false;
    }
  }

  const traced = traceChainFrom(puzzle.start, adj, puzzle.end);
  if (!traced.reachedOther || traced.cells.length !== totalLen) return false;

  // Verify spelling
  let spelled = "";
  const rowCounts = new Array<number>(puzzle.size).fill(0);
  const colCounts = new Array<number>(puzzle.size).fill(0);
  for (const cell of traced.cells) {
    spelled += puzzle.grid[cell.r][cell.c];
    rowCounts[cell.r]++;
    colCounts[cell.c]++;
  }
  if (spelled !== puzzle.letters) return false;

  // Verify rim counts
  for (let i = 0; i < puzzle.size; i++) {
    if (rowCounts[i] !== puzzle.rowCounts[i]) return false;
    if (colCounts[i] !== puzzle.colCounts[i]) return false;
  }

  return true;
}
