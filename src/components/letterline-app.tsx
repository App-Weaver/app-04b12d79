"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Calendar,
  Gift,
  Infinity as InfinityIcon,
  Keyboard,
  Lightbulb,
  Play,
  Redo2,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Trophy,
  Undo2,
  X,
} from "lucide-react";
import {
  analyzeHint,
  applyHintAction,
  cellKey,
  computeDualEndTray,
  computeRimStatuses,
  coordKey,
  edgeKey,
  getActiveCellSet,
  getDailyPuzzle,
  getHolidayDaysRemaining,
  getHolidayEventYear,
  getHolidayPuzzle,
  getHolidayPuzzleId,
  getInitialDailyPuzzle,
  getLocalDateString,
  getUnlimitedPuzzle,
  HOLIDAY_PHRASES,
  isHolidayEventActive,
  isPuzzleSolved,
  TIER_CONFIG,
  TIER_ORDER,
  type Coord,
  type HintResult,
  type PlayerState,
  type Puzzle,
  type Tier,
} from "@/engine";
import { LetterlineBoard } from "@/components/letterline-board";
import { PhraseTray } from "@/components/phrase-tray";
import {
  ArchiveDrawer,
  HolidayEventDrawer,
  InstallPromptModal,
  SettingsDrawer,
  StatsDrawer,
  VictorySheet,
  type SessionUserInfo,
} from "@/components/modals";
import { VisualTutorialModal } from "@/components/visual-tutorial";
import type { SolveRecord } from "@/lib/letterline-db";
import {
  computeMetaStats,
  formatDuration,
  getPhraseCollectionProgress,
  getUnlockedPhrases,
  type Milestone,
} from "@/lib/meta";
import {
  computeInstallPromptTarget,
  isIosDevice,
  isRunningStandalone,
  type BeforeInstallPromptEvent,
} from "@/lib/pwa";
import {
  createHubBridge,
  hasHubApiBackend,
  isEmbeddedInHub,
  type HubBridge,
} from "@/lib/hub-bridge";
import {
  buildDailyProgressReports,
  buildDayProgressReports,
} from "@/lib/hub-progress";
import { soundEngine } from "@/lib/sound";
import {
  getOrCreatePlayerId,
  loadBoardState,
  loadPrefs,
  loadSolves,
  mergeSolves,
  saveBoardState,
  savePrefs,
  saveSolves,
  type SavedBoardState,
  type ThemeMode,
} from "@/lib/storage";

interface LetterlineAppProps {
  initialDateStr: string;
  initialArchiveDate?: string | null;
  sessionUser: SessionUserInfo | null;
}

const EMPTY_STATE: PlayerState = { edges: [], crossed: [] };

function isPuzzleAlreadyStarted(
  targetPuzzle: Puzzle,
  saved: SavedBoardState | null,
): boolean {
  if (targetPuzzle.mode === "unlimited" || targetPuzzle.mode === "holiday") {
    return true;
  }
  if (!saved) return false;
  return (
    saved.started === true ||
    saved.solved ||
    saved.elapsedSeconds > 0 ||
    saved.state.edges.length > 0 ||
    saved.state.crossed.length > 0
  );
}

export function LetterlineApp({
  initialDateStr,
  initialArchiveDate,
  sessionUser,
}: LetterlineAppProps) {
  const [todayDateStr, setTodayDateStr] = useState(initialDateStr);
  const [puzzle, setPuzzle] = useState<Puzzle>(() =>
    getInitialDailyPuzzle(initialDateStr, initialArchiveDate),
  );
  const [state, setState] = useState<PlayerState>(EMPTY_STATE);
  const [history, setHistory] = useState<PlayerState[]>([]);
  const [future, setFuture] = useState<PlayerState[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [solved, setSolved] = useState(false);
  const [puzzleStarted, setPuzzleStarted] = useState(false);

  const [activeHint, setActiveHint] = useState<HintResult | null>(null);
  const [aiClue, setAiClue] = useState<{
    text?: string;
    error?: string;
    loading: boolean;
  }>({ loading: false });
  const [shakeKey, setShakeKey] = useState(0);

  const [solves, setSolves] = useState<SolveRecord[]>([]);
  const [syncStatus, setSyncStatus] = useState<
    "idle" | "syncing" | "synced" | "offline"
  >("idle");

  const [theme, setTheme] = useState<ThemeMode>("light");
  const [muted, setMuted] = useState(false);
  const [tipDismissed, setTipDismissed] = useState(false);
  const [tutorialSeen, setTutorialSeen] = useState(true);
  const [firstTimeTutorial, setFirstTimeTutorial] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [newlyUnlockedStamps, setNewlyUnlockedStamps] = useState<Milestone[]>(
    [],
  );
  const [isNewPhraseDiscovery, setIsNewPhraseDiscovery] = useState(false);
  const [installPromptTarget, setInstallPromptTarget] = useState<number | null>(
    null,
  );
  const [installPromptDismissed, setInstallPromptDismissed] = useState(false);
  const [pendingInstallPrompt, setPendingInstallPrompt] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isAppInstalled, setIsAppInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);

  const [modal, setModal] = useState<
    | "none"
    | "victory"
    | "archive"
    | "holiday"
    | "stats"
    | "settings"
    | "tutorial"
    | "install"
  >("none");

  const hydratedRef = useRef(false);
  const hadSavedInstallTargetRef = useRef(false);
  const hubBridgeRef = useRef<HubBridge | null>(null);
  const reportedInProgressPuzzlesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const bridge = createHubBridge();
    hubBridgeRef.current = bridge;
    return () => {
      bridge.destroy();
      hubBridgeRef.current = null;
    };
  }, []);

  // Register minimal PWA service worker & capture native install prompt events
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setIsAppInstalled(isRunningStandalone());
      setIsIos(isIosDevice());
    });

    if (!isEmbeddedInHub() && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Ignore service worker registration failures in restricted environments
      });
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsAppInstalled(true);
      setDeferredInstallPrompt(null);
      setInstallPromptDismissed(true);
      setPendingInstallPrompt(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      cancelled = true;
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallApp = useCallback(async (): Promise<
    "accepted" | "dismissed" | "manual"
  > => {
    if (!deferredInstallPrompt) {
      return "manual";
    }
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      setDeferredInstallPrompt(null);
      if (choice.outcome === "accepted") {
        setIsAppInstalled(true);
        setInstallPromptDismissed(true);
        setPendingInstallPrompt(false);
        return "accepted";
      }
      return "dismissed";
    } catch {
      return "manual";
    }
  }, [deferredInstallPrompt]);

  // Sync local calendar date on mount + load prefs & local solves
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const localToday = getLocalDateString(new Date());
      setTodayDateStr(localToday);
      const initialPuzzle =
        localToday === initialDateStr
          ? puzzle
          : getInitialDailyPuzzle(localToday, initialArchiveDate);
      if (initialPuzzle !== puzzle) {
        setPuzzle(initialPuzzle);
      }

      const prefs = loadPrefs();
      setTheme(prefs.theme);
      setMuted(prefs.muted);
      setTipDismissed(prefs.tipDismissed);
      setTutorialSeen(prefs.tutorialSeen);
      setDisplayName(prefs.displayName || sessionUser?.name || "");
      const activePlayerId = getOrCreatePlayerId();
      setPlayerId(activePlayerId);
      if (!prefs.tutorialSeen && initialPuzzle.mode !== "archive") {
        setFirstTimeTutorial(true);
        setModal("tutorial");
      }
      soundEngine.setMuted(prefs.muted);
      document.documentElement.setAttribute("data-theme", prefs.theme);

      const localSolves = loadSolves();
      setSolves(localSolves);
      hadSavedInstallTargetRef.current = prefs.installPromptTarget !== null;
      setInstallPromptDismissed(prefs.installPromptDismissed);
      setInstallPromptTarget(
        computeInstallPromptTarget(
          localSolves.length,
          prefs.installPromptTarget,
        ),
      );

      const saved = loadBoardState(initialPuzzle.id);
      if (saved) {
        setState(saved.state);
        setElapsedSeconds(saved.elapsedSeconds);
        setHintsUsed(saved.hintsUsed);
        setSolved(saved.solved);
      }
      setPuzzleStarted(isPuzzleAlreadyStarted(initialPuzzle, saved));
      hydratedRef.current = true;

      const initialHubReports = buildDailyProgressReports(localSolves, { days: 14 });
      if (initialHubReports.length > 0) {
        void hubBridgeRef.current?.reportProgress(initialHubReports);
      }

      // Bidirectional DB sync when online (works for both signed-in and guest players)
      const isOnline =
        hasHubApiBackend() &&
        (typeof navigator === "undefined" || navigator.onLine !== false);
      if ((sessionUser || activePlayerId) && isOnline) {
        setSyncStatus("syncing");
        void fetch("/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            playerId: activePlayerId,
            solves: localSolves,
          }),
        })
          .then((r) => r.json())
          .then((data: { synced?: boolean; solves?: SolveRecord[] }) => {
            if (cancelled) return;
            if (data.synced && Array.isArray(data.solves)) {
              const merged = mergeSolves(localSolves, data.solves);
              setSolves(merged);
              saveSolves(merged);
              const syncedReports = buildDailyProgressReports(merged, { days: 14 });
              if (syncedReports.length > 0) {
                void hubBridgeRef.current?.reportProgress(syncedReports);
              }
              if (!hadSavedInstallTargetRef.current) {
                setInstallPromptTarget(
                  computeInstallPromptTarget(merged.length, null),
                );
              }
              setSyncStatus("synced");
            } else {
              setSyncStatus("offline");
            }
          })
          .catch(() => {
            if (!cancelled) setSyncStatus("offline");
          });
      } else if (!isOnline) {
        setSyncStatus("offline");
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync local solves to the database whenever the browser comes back online
  useEffect(() => {
    const handleOnline = () => {
      if (!hasHubApiBackend()) return;
      const activePlayerId = playerId || getOrCreatePlayerId();
      if (!sessionUser && !activePlayerId) return;
      const localSolves = loadSolves();
      setSyncStatus("syncing");
      void fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: activePlayerId,
          solves: localSolves,
        }),
      })
        .then((r) => r.json())
        .then((data: { synced?: boolean; solves?: SolveRecord[] }) => {
          if (data.synced && Array.isArray(data.solves)) {
            const merged = mergeSolves(loadSolves(), data.solves);
            setSolves(merged);
            saveSolves(merged);
            const syncedReports = buildDailyProgressReports(merged, { days: 14 });
            if (syncedReports.length > 0) {
              void hubBridgeRef.current?.reportProgress(syncedReports);
            }
            setSyncStatus("synced");
          } else {
            setSyncStatus("offline");
          }
        })
        .catch(() => {
          setSyncStatus("offline");
        });
    };

    const handleOffline = () => {
      setSyncStatus("offline");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [sessionUser, playerId]);

  // Apply theme attribute whenever it changes
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    if (hydratedRef.current) {
      savePrefs({
        theme,
        muted,
        tipDismissed,
        tutorialSeen,
        displayName,
        installPromptTarget,
        installPromptDismissed,
      });
    }
  }, [
    theme,
    muted,
    tipDismissed,
    tutorialSeen,
    displayName,
    installPromptTarget,
    installPromptDismissed,
  ]);

  // Apply festive red/green holiday palette & holiday sound effects whenever a Holiday Event puzzle is active
  useEffect(() => {
    const isHoliday = puzzle.mode === "holiday";
    soundEngine.setHolidayMode(isHoliday);
    if (isHoliday) {
      document.documentElement.setAttribute("data-holiday", "true");
    } else {
      document.documentElement.removeAttribute("data-holiday");
    }
    return () => {
      soundEngine.setHolidayMode(false);
      document.documentElement.removeAttribute("data-holiday");
    };
  }, [puzzle.mode]);

  // Solve timer (ticks only while actively playing, started, & not solved)
  useEffect(() => {
    if (solved || !puzzleStarted) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [solved, puzzleStarted, puzzle.id]);

  // Auto-save in-progress board state on every move
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (!puzzleStarted && !solved) return;
    saveBoardState(puzzle.id, {
      state,
      elapsedSeconds,
      hintsUsed,
      solved,
      started: puzzleStarted,
      updatedAt: Date.now(),
    });
    const dailyKey = `${puzzle.dateStr}:${puzzle.tier}`;
    if (
      puzzleStarted &&
      !solved &&
      (puzzle.mode === "daily" || puzzle.mode === "archive") &&
      puzzle.dateStr &&
      !reportedInProgressPuzzlesRef.current.has(dailyKey) &&
      !solves.some(
        (s) =>
          (s.mode === "daily" || s.mode === "archive") &&
          s.dateStr === puzzle.dateStr &&
          s.tier === puzzle.tier,
      )
    ) {
      reportedInProgressPuzzlesRef.current.add(dailyKey);
      void hubBridgeRef.current?.reportProgress({
        date: puzzle.dateStr,
        puzzleId: puzzle.tier,
        status: "in-progress",
        summaryNote: "In progress",
        updatedAt: new Date().toISOString(),
      });
    }
  }, [puzzle.id, puzzle.mode, puzzle.dateStr, puzzle.tier, state, elapsedSeconds, hintsUsed, solved, puzzleStarted, solves]);

  const loadPuzzle = useCallback((nextPuzzle: Puzzle) => {
    setPuzzle(nextPuzzle);
    setActiveHint(null);
    setAiClue({ loading: false });
    setHistory([]);
    setFuture([]);
    setNewlyUnlockedStamps([]);
    setIsNewPhraseDiscovery(false);
    setShakeKey(0);
    setModal("none");

    const saved = loadBoardState(nextPuzzle.id);
    if (saved) {
      setState(saved.state);
      setElapsedSeconds(saved.elapsedSeconds);
      setHintsUsed(saved.hintsUsed);
      setSolved(saved.solved);
    } else {
      setState(EMPTY_STATE);
      setElapsedSeconds(0);
      setHintsUsed(0);
      setSolved(false);
    }
    setPuzzleStarted(isPuzzleAlreadyStarted(nextPuzzle, saved));
  }, []);

  const isDailyBlurred =
    puzzle.mode !== "unlimited" &&
    puzzle.mode !== "holiday" &&
    !puzzleStarted &&
    !solved;

  const handleStartPuzzle = useCallback(() => {
    setPuzzleStarted(true);
    soundEngine.playTraceStep(1);
  }, []);

  const rimStatuses = useMemo(
    () => computeRimStatuses(puzzle, state),
    [puzzle, state],
  );
  const tray = useMemo(
    () => computeDualEndTray(puzzle, state.edges),
    [puzzle, state.edges],
  );
  const meta = useMemo(
    () => computeMetaStats(solves, todayDateStr),
    [solves, todayDateStr],
  );
  const phraseProgress = useMemo(
    () => getPhraseCollectionProgress(solves, puzzle.tier, puzzle.category),
    [solves, puzzle.tier, puzzle.category],
  );

  const recordVictory = useCallback(
    (finalSeconds: number, finalHints: number) => {
      const record: SolveRecord = {
        puzzleId: puzzle.id,
        mode: puzzle.mode,
        dateStr: puzzle.dateStr ?? null,
        tier: puzzle.tier,
        phrase: puzzle.phrase,
        solveSeconds: finalSeconds,
        hintsUsed: finalHints,
        solvedAt: new Date().toISOString(),
      };
      setSolves((prev) => {
        const prevUnlockedPhrases = getUnlockedPhrases(prev);
        const isFirstTimePhrase = !prevUnlockedPhrases.has(puzzle.phrase);
        const prevMeta = computeMetaStats(prev, todayDateStr);
        const prevUnlockedIds = new Set(
          prevMeta.milestones.filter((m) => m.unlocked).map((m) => m.id),
        );
        const merged = mergeSolves(prev, [record]);
        const nextMeta = computeMetaStats(merged, todayDateStr);
        const unlockedNow = nextMeta.milestones.filter(
          (m) => m.unlocked && !prevUnlockedIds.has(m.id),
        );
        queueMicrotask(() => setIsNewPhraseDiscovery(isFirstTimePhrase));
        if (unlockedNow.length > 0) {
          queueMicrotask(() => {
            setNewlyUnlockedStamps(unlockedNow);
            window.setTimeout(() => {
              soundEngine.playStampUnlock();
            }, 340);
          });
        } else {
          queueMicrotask(() => setNewlyUnlockedStamps([]));
        }
        if (
          !isEmbeddedInHub() &&
          !isAppInstalled &&
          !installPromptDismissed &&
          installPromptTarget !== null &&
          merged.length >= installPromptTarget
        ) {
          queueMicrotask(() => setPendingInstallPrompt(true));
        }

        saveSolves(merged);
        if (
          (puzzle.mode === "daily" || puzzle.mode === "archive") &&
          puzzle.dateStr
        ) {
          const tierReport = buildDayProgressReports(puzzle.dateStr, [...merged, record])
            .find((report) => report.puzzleId === puzzle.tier);
          if (tierReport) {
            void hubBridgeRef.current?.reportProgress(tierReport);
          }
        }
        const activePlayerId = playerId || getOrCreatePlayerId();
        const isOnline =
          hasHubApiBackend() &&
          (typeof navigator === "undefined" || navigator.onLine !== false);
        if ((sessionUser || activePlayerId) && isOnline) {
          void fetch("/api/progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              playerId: activePlayerId,
              solves: [record],
            }),
          })
            .then((r) => r.json())
            .then((data: { synced?: boolean }) => {
              setSyncStatus(data.synced ? "synced" : "offline");
            })
            .catch(() => {
              setSyncStatus("offline");
            });
        } else if (!isOnline) {
          setSyncStatus("offline");
        }
        const activeName = (displayName || sessionUser?.name || "").trim();
        if (activeName && (sessionUser || activePlayerId) && isOnline) {
          const dailySolvesPayload =
            (puzzle.mode === "daily" || puzzle.mode === "archive") &&
            puzzle.dateStr
              ? [
                  {
                    dateStr: puzzle.dateStr,
                    tier: puzzle.tier,
                    solveSeconds: finalSeconds,
                    hintsUsed: finalHints,
                    solvedAt: record.solvedAt,
                  },
                ]
              : [];
          void fetch("/api/leaderboard", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              playerId: activePlayerId,
              displayName: activeName,
              totalSolved: nextMeta.totalSolved,
              flawlessSolved: nextMeta.flawlessSolved,
              activeDays: nextMeta.activeDays,
              bestWarmupSec: nextMeta.byTier.warmup.bestSeconds,
              bestStandardSec: nextMeta.byTier.standard.bestSeconds,
              bestChallengeSec: nextMeta.byTier.challenge.bestSeconds,
              bestGeniusSec: nextMeta.byTier.genius.bestSeconds,
              dailySolves: dailySolvesPayload,
            }),
          }).catch(() => {});
        }
        return merged;
      });
      void hubBridgeRef.current?.notifyBreakPoint("round_complete").catch(() => {});
    },
    [
      puzzle.id,
      puzzle.mode,
      puzzle.dateStr,
      puzzle.tier,
      puzzle.phrase,
      sessionUser,
      displayName,
      playerId,
      todayDateStr,
      isAppInstalled,
      installPromptDismissed,
      installPromptTarget,
    ],
  );

  const commitState = useCallback(
    (next: PlayerState, feedback?: "trace" | "backtrack" | "cross" | "autocross") => {
      const prevRims = computeRimStatuses(puzzle, state);
      const nextRims = computeRimStatuses(puzzle, next);

      setHistory((h) => [...h.slice(-60), state]);
      setFuture([]);
      setState(next);
      setActiveHint(null);

      // Check victory first
      if (isPuzzleSolved(puzzle, next)) {
        setSolved(true);
        soundEngine.playVictory();
        recordVictory(elapsedSeconds, hintsUsed);
        window.setTimeout(() => setModal("victory"), 380);
        return;
      }

      // Check newly exceeded rim for micro-shake + error feedback
      const newlyExceeded =
        nextRims.rows.some(
          (r, i) => r.status === "exceeded" && prevRims.rows[i].status !== "exceeded",
        ) ||
        nextRims.cols.some(
          (c, i) => c.status === "exceeded" && prevRims.cols[i].status !== "exceeded",
        );

      if (newlyExceeded) {
        soundEngine.playError();
        setShakeKey((k) => k + 1);
        return;
      }

      // Check newly satisfied rim for harmonic chime
      const newlySatisfied =
        nextRims.rows.some(
          (r, i) =>
            r.status === "satisfied" &&
            r.target > 0 &&
            prevRims.rows[i].status !== "satisfied",
        ) ||
        nextRims.cols.some(
          (c, i) =>
            c.status === "satisfied" &&
            c.target > 0 &&
            prevRims.cols[i].status !== "satisfied",
        );

      if (newlySatisfied || feedback === "autocross") {
        soundEngine.playRimSatisfied();
      } else if (feedback === "trace") {
        soundEngine.playTraceStep(next.edges.length);
      } else if (feedback === "backtrack") {
        soundEngine.playBacktrack();
      }
    },
    [puzzle, state, elapsedSeconds, hintsUsed, recordVictory],
  );

  const handleAddEdge = useCallback(
    (a: Coord, b: Coord) => {
      const eKey = edgeKey(a, b);
      if (state.edges.includes(eKey)) return;
      const ak = coordKey(a);
      const bk = coordKey(b);
      const next: PlayerState = {
        edges: [...state.edges, eKey],
        crossed: state.crossed.filter((k) => k !== ak && k !== bk),
      };
      commitState(next, "trace");
    },
    [state, commitState],
  );

  const handleRemoveEdge = useCallback(
    (a: Coord, b: Coord) => {
      const eKey = edgeKey(a, b);
      if (!state.edges.includes(eKey)) return;
      const next: PlayerState = {
        edges: state.edges.filter((e) => e !== eKey),
        crossed: state.crossed,
      };
      commitState(next, "backtrack");
    },
    [state, commitState],
  );

  const handleToggleCross = useCallback(
    (cell: Coord) => {
      const k = coordKey(cell);
      const isCrossed = state.crossed.includes(k);
      // If cell is currently on an active edge, don't cross it
      const active = getActiveCellSet(puzzle, state.edges);
      if (!isCrossed && active.has(k)) return;

      const next: PlayerState = {
        edges: state.edges,
        crossed: isCrossed
          ? state.crossed.filter((c) => c !== k)
          : [...state.crossed, k],
      };
      soundEngine.playCross(!isCrossed);
      commitState(next, "cross");
    },
    [puzzle, state, commitState],
  );

  const handleAutoCrossRow = useCallback(
    (row: number) => {
      const active = getActiveCellSet(puzzle, state.edges);
      const crossed = new Set(state.crossed);
      let added = 0;
      for (let c = 0; c < puzzle.size; c++) {
        const k = cellKey(row, c);
        if (!active.has(k) && !crossed.has(k)) {
          crossed.add(k);
          added++;
        }
      }
      if (added > 0) {
        commitState({ edges: state.edges, crossed: Array.from(crossed) }, "autocross");
      }
    },
    [puzzle, state, commitState],
  );

  const handleAutoCrossCol = useCallback(
    (col: number) => {
      const active = getActiveCellSet(puzzle, state.edges);
      const crossed = new Set(state.crossed);
      let added = 0;
      for (let r = 0; r < puzzle.size; r++) {
        const k = cellKey(r, col);
        if (!active.has(k) && !crossed.has(k)) {
          crossed.add(k);
          added++;
        }
      }
      if (added > 0) {
        commitState({ edges: state.edges, crossed: Array.from(crossed) }, "autocross");
      }
    },
    [puzzle, state, commitState],
  );

  const handleUndo = () => {
    if (history.length === 0 || solved || isDailyBlurred) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [state, ...f]);
    setState(prev);
    setActiveHint(null);
    soundEngine.playBacktrack();
  };

  const handleRedo = () => {
    if (future.length === 0 || solved || isDailyBlurred) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, state]);
    setState(next);
    setActiveHint(null);
    soundEngine.playTraceStep(next.edges.length);
  };

  const handleReset = () => {
    if (isDailyBlurred || (state.edges.length === 0 && state.crossed.length === 0)) return;
    setHistory((h) => [...h, state]);
    setFuture([]);
    setState(EMPTY_STATE);
    setActiveHint(null);
    setSolved(false);
    soundEngine.playBacktrack();
  };

  // 2-Step Smart Hint: 1st tap explains why; 2nd tap applies that guaranteed move
  const handleHint = () => {
    if (solved || isDailyBlurred) return;
    if (activeHint?.applyAction) {
      const next = applyHintAction(state, activeHint.applyAction);
      setHintsUsed((n) => n + 1);
      commitState(
        next,
        activeHint.applyAction.type === "cross_cells" ? "autocross" : "trace",
      );
      return;
    }
    const result = analyzeHint(puzzle, state);
    setActiveHint(result);
    if (result.kind === "contradiction") {
      soundEngine.playError();
      setShakeKey((k) => k + 1);
    }
  };

  const handleAiClue = async () => {
    if (aiClue.loading || isDailyBlurred) return;
    if (!hasHubApiBackend()) {
      setAiClue({
        loading: false,
        error: "AI clues are only available on the web version.",
      });
      return;
    }
    setAiClue({ loading: true });
    try {
      const res = await fetch("/api/ai-clue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "clue",
          phrase: puzzle.phrase,
          category: puzzle.category,
          puzzleId: puzzle.id,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        output?: string;
        message?: string;
      };
      if (data.ok && typeof data.output === "string") {
        setAiClue({ loading: false, text: data.output });
      } else {
        setAiClue({
          loading: false,
          error: data.message || "AI clue unavailable right now.",
        });
      }
    } catch {
      setAiClue({ loading: false, error: "Could not reach AI clue service." });
    }
  };

  const nextTier = useMemo<Tier | null>(() => {
    const idx = TIER_ORDER.indexOf(puzzle.tier);
    return idx >= 0 && idx < TIER_ORDER.length - 1 ? TIER_ORDER[idx + 1] : null;
  }, [puzzle.tier]);

  const activeDateStr = puzzle.dateStr ?? todayDateStr;

  const unlockedStampsCount = useMemo(
    () => meta.milestones.filter((m) => m.unlocked).length,
    [meta.milestones],
  );

  const closestStamp = useMemo(() => {
    const locked = meta.milestones.filter((m) => !m.unlocked);
    if (locked.length === 0) return null;
    return [...locked].sort(
      (a, b) => b.current / b.target - a.current / a.target,
    )[0];
  }, [meta.milestones]);

  const holidayActive = useMemo(
    () => isHolidayEventActive(todayDateStr),
    [todayDateStr],
  );
  const holidayYear = useMemo(
    () => getHolidayEventYear(todayDateStr),
    [todayDateStr],
  );
  const holidayDaysRemaining = useMemo(
    () => getHolidayDaysRemaining(todayDateStr),
    [todayDateStr],
  );
  const holidayProgress = useMemo(() => {
    const solvedIds = new Set<string>();
    for (const rec of solves) {
      if (rec.mode === "holiday") solvedIds.add(rec.puzzleId);
    }
    let solvedCount = 0;
    let nextUnsolvedIndex: number | null = null;
    for (const entry of HOLIDAY_PHRASES) {
      if (solvedIds.has(getHolidayPuzzleId(holidayYear, entry.index))) {
        solvedCount++;
      } else if (nextUnsolvedIndex === null) {
        nextUnsolvedIndex = entry.index;
      }
    }
    return {
      solvedCount,
      totalCount: HOLIDAY_PHRASES.length,
      daysRemaining: holidayDaysRemaining,
      nextUnsolvedIndex,
    };
  }, [solves, holidayYear, holidayDaysRemaining]);

  const openHolidayMode = useCallback(() => {
    if (puzzle.mode === "holiday") {
      setModal("holiday");
      return;
    }
    const targetIdx = holidayProgress.nextUnsolvedIndex ?? 0;
    loadPuzzle(getHolidayPuzzle(holidayYear, targetIdx));
  }, [puzzle.mode, holidayProgress.nextUnsolvedIndex, holidayYear, loadPuzzle]);

  const selectTier = useCallback(
    (tier: Tier) => {
      if (puzzle.mode === "unlimited") {
        loadPuzzle(getUnlimitedPuzzle(tier));
      } else if (puzzle.mode === "holiday") {
        const solvedIds = new Set(
          solves.filter((s) => s.mode === "holiday").map((s) => s.puzzleId),
        );
        const tierEntries = HOLIDAY_PHRASES.filter((p) => p.tier === tier);
        const target =
          tierEntries.find(
            (p) => !solvedIds.has(getHolidayPuzzleId(holidayYear, p.index)),
          ) ?? tierEntries[0];
        if (target) {
          loadPuzzle(getHolidayPuzzle(holidayYear, target.index));
        }
      } else {
        loadPuzzle(getDailyPuzzle(activeDateStr, tier, puzzle.mode));
      }
    },
    [puzzle.mode, activeDateStr, loadPuzzle, solves, holidayYear],
  );

  // Keep desktop keyboard shortcut handlers fresh without re-binding listener
  const shortcutHandlersRef = useRef({
    handleUndo,
    handleRedo,
    handleHint,
    handleReset,
    selectTier,
    loadNewPractice: () => loadPuzzle(getUnlimitedPuzzle(puzzle.tier)),
    closeOverlay: () => {
      if (modal !== "none") setModal("none");
      else if (activeHint) setActiveHint(null);
    },
    modal,
    mode: puzzle.mode,
    solved,
    isDailyBlurred,
  });
  useEffect(() => {
    shortcutHandlersRef.current = {
      handleUndo,
      handleRedo,
      handleHint,
      handleReset,
      selectTier,
      loadNewPractice: () => loadPuzzle(getUnlimitedPuzzle(puzzle.tier)),
      closeOverlay: () => {
        if (modal !== "none") setModal("none");
        else if (activeHint) setActiveHint(null);
      },
      modal,
      mode: puzzle.mode,
      solved,
      isDailyBlurred,
    };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const h = shortcutHandlersRef.current;

      if (e.key === "Escape") {
        h.closeOverlay();
        return;
      }

      if (h.modal !== "none") return;

      const key = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;

      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) h.handleRedo();
        else h.handleUndo();
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        h.handleRedo();
        return;
      }
      if (mod || e.altKey) return;

      if (key === "z" && !h.solved && !h.isDailyBlurred) {
        e.preventDefault();
        h.handleUndo();
      } else if (key === "y" && !h.solved && !h.isDailyBlurred) {
        e.preventDefault();
        h.handleRedo();
      } else if (key === "h" && !h.solved && !h.isDailyBlurred) {
        e.preventDefault();
        h.handleHint();
      } else if (key === "r" && !h.solved && !h.isDailyBlurred) {
        e.preventDefault();
        h.handleReset();
      } else if (key === "n" && h.mode === "unlimited") {
        e.preventDefault();
        h.loadNewPractice();
      } else if (key === "1") {
        e.preventDefault();
        h.selectTier("warmup");
      } else if (key === "2") {
        e.preventDefault();
        h.selectTier("standard");
      } else if (key === "3") {
        e.preventDefault();
        h.selectTier("challenge");
      } else if (key === "4") {
        e.preventDefault();
        h.selectTier("genius");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-between px-3 pt-2.5 pb-4 sm:px-4 sm:pt-4 lg:max-w-5xl lg:justify-start lg:px-8 lg:py-6 xl:max-w-6xl xl:px-10 2xl:max-w-[90rem] 2xl:px-12 2xl:py-8 min-[2560px]:max-w-[96rem]">
      {/* Compact Editorial Top Bar (expands into full desktop header on lg+) */}
      <header className="flex items-center justify-between gap-2 lg:border-b lg:border-[var(--border)] lg:pb-4 2xl:pb-5">
        <div className="flex items-center gap-2 lg:gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--primary)] font-mono text-base font-extrabold text-[var(--primary-ink)] shadow-xs lg:h-10 lg:w-10 lg:text-lg">
            L
          </div>
          <div>
            <h1 className="text-base leading-none font-extrabold tracking-tight text-[var(--foreground)] sm:text-lg lg:text-xl">
              Inkplot
            </h1>
            <p className="mt-0.5 font-mono text-[11px] text-[var(--muted)] lg:text-xs">
              {puzzle.mode === "holiday"
                ? `Holiday Event · #${(puzzle.holidayIndex ?? 0) + 1}/${HOLIDAY_PHRASES.length}`
                : puzzle.mode === "unlimited"
                  ? "Unlimited Practice"
                  : puzzle.dateStr === todayDateStr
                    ? `Daily · ${puzzle.dateStr}`
                    : `Archive · ${puzzle.dateStr}`}{" "}
              · {formatDuration(elapsedSeconds)}
            </p>
          </div>
        </div>

        {/* Inline Mode Switcher on Desktop */}
        <div className="hidden items-center gap-2 lg:flex">
          <div
            role="tablist"
            aria-label="Game mode"
            className={`grid gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/80 p-1 ${
              holidayActive ? "grid-cols-4" : "grid-cols-3"
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={puzzle.mode === "daily"}
              onClick={() =>
                loadPuzzle(getDailyPuzzle(todayDateStr, puzzle.tier, "daily"))
              }
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition active:scale-[0.98] ${
                puzzle.mode === "daily"
                  ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Daily</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={puzzle.mode === "unlimited"}
              onClick={() => loadPuzzle(getUnlimitedPuzzle(puzzle.tier))}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition active:scale-[0.98] ${
                puzzle.mode === "unlimited"
                  ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <InfinityIcon className="h-3.5 w-3.5" />
              <span>Practice</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={puzzle.mode === "archive"}
              onClick={() => setModal("archive")}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition active:scale-[0.98] ${
                puzzle.mode === "archive"
                  ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Archive</span>
            </button>
            {holidayActive && (
              <button
                type="button"
                role="tab"
                aria-selected={puzzle.mode === "holiday"}
                onClick={openHolidayMode}
                className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition active:scale-[0.98] ${
                  puzzle.mode === "holiday"
                    ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                    : "text-[#b91c1c] hover:bg-[#fee2e2]/60 dark:text-[#f87171] dark:hover:bg-[#3d1818]/60"
                }`}
              >
                <Gift className="h-3.5 w-3.5" />
                <span>Holiday</span>
                <span className="font-mono text-[10px] opacity-85">
                  {holidayProgress.solvedCount}/{holidayProgress.totalCount}
                </span>
              </button>
            )}
          </div>

          {puzzle.mode === "unlimited" && (
            <button
              type="button"
              onClick={() => loadPuzzle(getUnlimitedPuzzle(puzzle.tier))}
              aria-label="New practice board"
              title="New practice board (N)"
              className="flex h-[44px] items-center gap-1.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>New Board</span>
              <kbd className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted)]">
                N
              </kbd>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 lg:gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFirstTimeTutorial(false);
              setModal("tutorial");
            }}
            aria-label="Open visual tutorial"
            className="flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 lg:px-3"
          >
            <BookOpen className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span>Tutorial</span>
          </button>
          <button
            type="button"
            onClick={() => setModal("stats")}
            aria-label="Stats, stamps, and leaderboard"
            className="flex h-9 w-9 items-center justify-center gap-1.5 rounded-xl text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 lg:w-auto lg:border lg:border-[var(--border)] lg:bg-[var(--surface)] lg:px-3 lg:text-xs lg:font-bold"
          >
            <Trophy className="h-4 w-4 lg:h-3.5 lg:w-3.5 lg:text-[var(--primary)]" />
            <span className="hidden lg:inline">Stats &amp; Stamps</span>
          </button>
          <button
            type="button"
            onClick={() => setModal("settings")}
            aria-label="Settings and themes"
            className="flex h-9 w-9 items-center justify-center gap-1.5 rounded-xl text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 lg:w-auto lg:border lg:border-[var(--border)] lg:bg-[var(--surface)] lg:px-3 lg:text-xs lg:font-bold"
          >
            <Settings className="h-4 w-4 lg:h-3.5 lg:w-3.5" />
            <span className="hidden lg:inline">Settings</span>
          </button>
        </div>
      </header>

      {/* Mobile Mode Switcher: Daily / Practice / Archive (+ Holiday in Dec) */}
      <div className="mt-2.5 flex items-center gap-1.5 lg:hidden">
        <div
          role="tablist"
          aria-label="Game mode"
          className={`grid flex-1 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/80 p-1 ${
            holidayActive ? "grid-cols-4" : "grid-cols-3"
          }`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={puzzle.mode === "daily"}
            onClick={() =>
              loadPuzzle(getDailyPuzzle(todayDateStr, puzzle.tier, "daily"))
            }
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-1.5 text-xs font-bold transition active:scale-[0.98] ${
              puzzle.mode === "daily"
                ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Sun className="h-3.5 w-3.5 shrink-0" />
            <span>Daily</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={puzzle.mode === "unlimited"}
            onClick={() => loadPuzzle(getUnlimitedPuzzle(puzzle.tier))}
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-1.5 text-xs font-bold transition active:scale-[0.98] ${
              puzzle.mode === "unlimited"
                ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <InfinityIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Practice</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={puzzle.mode === "archive"}
            onClick={() => setModal("archive")}
            className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-1.5 text-xs font-bold transition active:scale-[0.98] ${
              puzzle.mode === "archive"
                ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--foreground)]"
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>Archive</span>
          </button>
          {holidayActive && (
            <button
              type="button"
              role="tab"
              aria-selected={puzzle.mode === "holiday"}
              onClick={openHolidayMode}
              className={`flex min-h-[38px] items-center justify-center gap-1 rounded-xl px-1.5 text-xs font-bold transition active:scale-[0.98] ${
                puzzle.mode === "holiday"
                  ? "bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                  : "text-[#b91c1c] hover:bg-[#fee2e2]/60 dark:text-[#f87171] dark:hover:bg-[#3d1818]/60"
              }`}
            >
              <Gift className="h-3.5 w-3.5 shrink-0" />
              <span>Holiday</span>
            </button>
          )}
        </div>

        {puzzle.mode === "unlimited" && (
          <button
            type="button"
            onClick={() => loadPuzzle(getUnlimitedPuzzle(puzzle.tier))}
            aria-label="New practice board"
            title="New practice board"
            className="flex h-[46px] items-center gap-1 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[var(--primary)]" />
            <span className="hidden sm:inline">New</span>
          </button>
        )}
      </div>

      {/* Mobile Tier Switcher Pills (1-tap switch between 4×4, 5×5, 6×6, 7×7 Genius) */}
      <nav
        aria-label="Difficulty tier"
        className="mt-1.5 grid grid-cols-4 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-1 lg:hidden"
      >
        {TIER_ORDER.map((tier) => {
          const isCurrent = puzzle.tier === tier;
          const isDoneToday =
            puzzle.mode === "holiday"
              ? HOLIDAY_PHRASES.filter((p) => p.tier === tier).every((p) =>
                  solves.some(
                    (s) =>
                      s.mode === "holiday" &&
                      s.puzzleId === getHolidayPuzzleId(holidayYear, p.index),
                  ),
                )
              : puzzle.mode !== "unlimited" &&
                solves.some((s) => s.dateStr === activeDateStr && s.tier === tier);

          return (
            <button
              key={tier}
              type="button"
              onClick={() => selectTier(tier)}
              className={`flex min-h-[40px] flex-col items-center justify-center rounded-xl px-1 py-1 text-[11px] leading-tight font-bold transition active:scale-[0.98] sm:flex-row sm:gap-1 sm:text-xs ${
                isCurrent
                  ? "bg-[var(--surface)] text-[var(--foreground)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              <span>{TIER_CONFIG[tier].label}</span>
              <span className="flex items-center gap-0.5 font-mono text-[10px] opacity-75">
                {TIER_CONFIG[tier].shortLabel}
                {isDoneToday && (
                  <span
                    aria-label="Solved"
                    className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[var(--start-bg)] text-[9px] text-[var(--start-ink)]"
                  >
                    ✓
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Main Workspace: Single-column on Mobile, Two-Column Editorial Desk on Desktop */}
      <div className="my-2.5 flex flex-1 flex-col lg:my-0 lg:grid lg:flex-none lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-8 lg:pt-6 xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-10 2xl:grid-cols-[minmax(0,1fr)_25rem] 2xl:gap-14 2xl:pt-8">
        {/* Left Stage: Holiday Event Banner + Phrase Tray + Mobile Notices + Puzzle Board */}
        <main className="flex flex-1 flex-col items-center justify-center gap-2.5 lg:justify-start lg:gap-4 2xl:gap-5">
          {puzzle.mode === "holiday" && (
            <div className="animate-notice-in flex w-full items-center justify-between gap-2.5 rounded-2xl border border-[var(--primary)]/35 bg-gradient-to-r from-[var(--start-soft)]/80 via-[var(--surface)] to-[var(--primary-soft)]/80 px-3.5 py-2 shadow-xs lg:max-w-[34rem] xl:max-w-[38rem] 2xl:max-w-[44rem] 2xl:px-4 2xl:py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--foreground)]">
                  <Gift className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" />
                  <span className="truncate">
                    Holiday Event · {holidayProgress.solvedCount}/
                    {holidayProgress.totalCount} Phrases
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[var(--start-bg)] to-[var(--primary)] transition-all duration-300 motion-reduce:transition-none"
                      style={{
                        width: `${Math.min(100, Math.round((holidayProgress.solvedCount / holidayProgress.totalCount) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-bold text-[var(--muted)]">
                    {holidayDaysRemaining}d left
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModal("holiday")}
                className="shrink-0 rounded-xl border border-[var(--primary)]/40 bg-[var(--surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--primary)] transition hover:bg-[var(--primary-soft)] active:scale-95"
              >
                All {holidayProgress.totalCount}
              </button>
            </div>
          )}

          <div className="w-full lg:max-w-[34rem] xl:max-w-[38rem] 2xl:max-w-[44rem]">
            <PhraseTray
              tray={tray}
              wordLengths={puzzle.wordLengths}
              category={puzzle.category}
              solved={solved}
              blurred={isDailyBlurred}
            />
          </div>

          {!tipDismissed && !activeHint && !solved && (
            <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3 py-1.5 text-[11px] text-[var(--muted)] lg:hidden">
              <span>
                Drag from <strong>START</strong> or <strong>END</strong> matching row &amp;
                column counts. Tap unused tiles to cross out (×).
              </span>
              <button
                type="button"
                onClick={() => setTipDismissed(true)}
                aria-label="Dismiss tip"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Active 2-Step Hint Banner (Mobile inline; Desktop renders in right rail) */}
          {activeHint && (
            <div
              role="status"
              className={`animate-notice-in flex w-full items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs lg:hidden ${
                activeHint.kind === "contradiction"
                  ? "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]"
                  : "border-[var(--primary)]/40 bg-[var(--primary-soft)] text-[var(--foreground)]"
              }`}
            >
              <div className="min-w-0">
                <div className="font-bold">{activeHint.title}</div>
                <p className="mt-0.5 leading-snug opacity-90">
                  {activeHint.explanation}
                </p>
                {aiClue.text && (
                  <p className="mt-1 font-medium text-[var(--primary)]">
                    AI Clue: “{aiClue.text}”
                  </p>
                )}
                {aiClue.error && (
                  <p className="mt-1 text-[11px] opacity-80">{aiClue.error}</p>
                )}
              </div>
              <div className="flex shrink-0 flex-col gap-1">
                {activeHint.applyAction && (
                  <button
                    type="button"
                    onClick={handleHint}
                    className="rounded-lg bg-[var(--primary)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--primary-ink)] transition active:scale-95"
                  >
                    Apply
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleAiClue()}
                  disabled={aiClue.loading}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[10px] font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] disabled:opacity-60"
                >
                  <Sparkles className="h-3 w-3 text-[var(--primary)]" />
                  {aiClue.loading ? "…" : "AI Clue"}
                </button>
              </div>
            </div>
          )}

          <div className="relative flex w-full items-center justify-center">
            <div
              className={`flex w-full justify-center transition-[filter,opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                isDailyBlurred
                  ? "pointer-events-none scale-[0.985] opacity-85 blur-[10px] select-none"
                  : ""
              }`}
              aria-hidden={isDailyBlurred || undefined}
            >
              <LetterlineBoard
                key={puzzle.id}
                puzzle={puzzle}
                state={state}
                rimStatuses={rimStatuses}
                activeHint={activeHint}
                solved={solved}
                shakeKey={shakeKey}
                onAddEdge={handleAddEdge}
                onRemoveEdge={handleRemoveEdge}
                onToggleCross={handleToggleCross}
                onAutoCrossRow={handleAutoCrossRow}
                onAutoCrossCol={handleAutoCrossCol}
              />
            </div>

            {isDailyBlurred && (
              <div
                role="region"
                aria-label="Start daily puzzle"
                className="animate-sheet-in absolute inset-0 z-10 flex items-center justify-center p-4"
              >
                <div className="flex w-full max-w-[270px] flex-col items-center rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)]/92 px-5 py-5 text-center shadow-lg backdrop-blur-sm lg:max-w-[20rem] 2xl:max-w-[22rem] 2xl:px-6 2xl:py-6">
                  <span className="rounded-full bg-[var(--primary-soft)] px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[var(--primary)] uppercase">
                    {puzzle.mode === "archive"
                      ? `Archive · ${puzzle.dateStr}`
                      : "Daily Puzzle"}{" "}
                    · {TIER_CONFIG[puzzle.tier].shortLabel}
                  </span>
                  <h2 className="mt-2.5 text-base font-extrabold tracking-tight text-[var(--foreground)]">
                    Ready for {TIER_CONFIG[puzzle.tier].label}?
                  </h2>
                  <p className="mt-1 text-xs leading-snug text-[var(--muted)]">
                    The timer begins as soon as you reveal the board.
                  </p>
                  <button
                    type="button"
                    onClick={handleStartPuzzle}
                    className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-5 text-sm font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.97]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Start Puzzle</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Right Desktop Control Rail (lg+ only) */}
        <aside
          aria-label="Desktop puzzle controls and stats"
          className="hidden lg:flex lg:flex-col lg:gap-4 2xl:gap-5"
        >
          {/* Difficulty Tier Selector Card */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[0_1px_2px_rgba(28,27,24,0.05)]">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[11px] font-bold tracking-wider text-[var(--muted)] uppercase">
                Difficulty
              </h2>
              <span className="font-mono text-[10px] text-[var(--muted)]">
                Keys 1–4
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {TIER_ORDER.map((tier, idx) => {
                const isCurrent = puzzle.tier === tier;
                const isDoneToday =
                  puzzle.mode === "holiday"
                    ? HOLIDAY_PHRASES.filter((p) => p.tier === tier).every((p) =>
                        solves.some(
                          (s) =>
                            s.mode === "holiday" &&
                            s.puzzleId === getHolidayPuzzleId(holidayYear, p.index),
                        ),
                      )
                    : puzzle.mode !== "unlimited" &&
                      solves.some(
                        (s) => s.dateStr === activeDateStr && s.tier === tier,
                      );
                const best = meta.byTier[tier].bestSeconds;

                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => selectTier(tier)}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition active:scale-[0.98] ${
                      isCurrent
                        ? "border-[var(--primary)] bg-[var(--primary-soft)]/70 text-[var(--foreground)] shadow-xs"
                        : "border-[var(--border)] bg-[var(--surface-muted)]/40 text-[var(--muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-extrabold">
                        {TIER_CONFIG[tier].label}
                      </span>
                      <span className="flex items-center gap-1 font-mono text-[10px]">
                        {isDoneToday && (
                          <span
                            aria-label="Solved"
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--start-bg)] text-[9px] text-[var(--start-ink)]"
                          >
                            ✓
                          </span>
                        )}
                        <kbd className="rounded bg-[var(--surface)] px-1 text-[9px] text-[var(--muted)]">
                          {idx + 1}
                        </kbd>
                      </span>
                    </div>
                    <div className="mt-0.5 flex w-full items-center justify-between font-mono text-[10px] opacity-80">
                      <span>{TIER_CONFIG[tier].shortLabel}</span>
                      <span>{best !== null ? `Best ${formatDuration(best)}` : "—"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Desktop Actions & Docked Hint Panel */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[0_1px_2px_rgba(28,27,24,0.05)]">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[11px] font-bold tracking-wider text-[var(--muted)] uppercase">
                {solved ? "Puzzle Complete" : "Controls"}
              </h2>
              <span className="font-mono text-[11px] font-semibold text-[var(--foreground)]">
                {formatDuration(elapsedSeconds)}
              </span>
            </div>

            {solved ? (
              <div className="flex flex-col gap-2">
                {puzzle.mode === "holiday" ? (
                  <>
                    {holidayProgress.nextUnsolvedIndex !== null && (
                      <button
                        type="button"
                        onClick={() =>
                          loadPuzzle(
                            getHolidayPuzzle(
                              holidayYear,
                              holidayProgress.nextUnsolvedIndex!,
                            ),
                          )
                        }
                        className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--primary-ink)] shadow-xs transition hover:opacity-95 active:scale-[0.98]"
                      >
                        Next Holiday Phrase (#
                        {holidayProgress.nextUnsolvedIndex + 1})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setModal("holiday")}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--start-bg)]/50 bg-[var(--start-soft)] px-3 text-xs font-bold text-[var(--start-bg)] transition hover:opacity-90 active:scale-[0.98]"
                    >
                      All {holidayProgress.totalCount} Holiday Phrases (
                      {holidayProgress.solvedCount}/{holidayProgress.totalCount})
                    </button>
                  </>
                ) : (
                  <>
                    {nextTier && puzzle.mode !== "unlimited" && (
                      <button
                        type="button"
                        onClick={() =>
                          loadPuzzle(
                            getDailyPuzzle(
                              activeDateStr,
                              nextTier,
                              puzzle.mode === "archive" ? "archive" : "daily",
                            ),
                          )
                        }
                        className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--primary-ink)] shadow-xs transition hover:opacity-95 active:scale-[0.98]"
                      >
                        Harder Daily ({TIER_CONFIG[nextTier].shortLabel})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => loadPuzzle(getUnlimitedPuzzle(puzzle.tier))}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--primary)]/50 bg-[var(--primary-soft)] px-3 text-xs font-bold text-[var(--primary)] transition hover:bg-[var(--primary-soft)]/80 active:scale-[0.98]"
                    >
                      Practice {TIER_CONFIG[puzzle.tier].label}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setModal("victory")}
                  className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-[0.98]"
                >
                  View Summary &amp; Share
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleHint}
                  disabled={isDailyBlurred}
                  className={`flex min-h-[42px] w-full items-center justify-between rounded-xl border px-3.5 text-xs font-bold transition active:scale-[0.98] disabled:opacity-40 ${
                    activeHint
                      ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                      : "border-[var(--primary)]/50 bg-[var(--primary-soft)] text-[var(--primary)] hover:bg-[var(--primary-soft)]/80"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Lightbulb className="h-4 w-4" />
                    <span>{activeHint ? "Apply Suggested Move" : "Smart Logic Hint"}</span>
                  </span>
                  <kbd className="rounded bg-black/10 px-1.5 py-0.5 font-mono text-[10px]">
                    H
                  </kbd>
                </button>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={history.length === 0}
                    className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 disabled:opacity-40"
                    title="Undo (Z or Ctrl+Z)"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Undo</span>
                    <kbd className="ml-0.5 rounded bg-[var(--surface-muted)] px-1 font-mono text-[9px] text-[var(--muted)]">
                      Z
                    </kbd>
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={future.length === 0}
                    className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 disabled:opacity-40"
                    title="Redo (Y or Ctrl+Y)"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                    <span>Redo</span>
                    <kbd className="ml-0.5 rounded bg-[var(--surface-muted)] px-1 font-mono text-[9px] text-[var(--muted)]">
                      Y
                    </kbd>
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={
                      state.edges.length === 0 && state.crossed.length === 0
                    }
                    className="flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 disabled:opacity-40"
                    title="Reset board (R)"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset</span>
                    <kbd className="ml-0.5 rounded bg-[var(--surface-muted)] px-1 font-mono text-[9px] text-[var(--muted)]">
                      R
                    </kbd>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleAiClue()}
                  disabled={aiClue.loading || isDailyBlurred}
                  className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 px-3 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-[0.98] disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--primary)]" />
                  <span>{aiClue.loading ? "Generating AI Clue…" : "Request AI Phrase Clue"}</span>
                </button>
              </div>
            )}

            {/* Docked Hint / AI Clue Display (no vertical board shift on desktop) */}
            {(activeHint || aiClue.text || aiClue.error) && (
              <div
                role="status"
                className={`animate-notice-in mt-3 rounded-xl border px-3 py-2.5 text-xs ${
                  activeHint?.kind === "contradiction"
                    ? "border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]"
                    : "border-[var(--primary)]/35 bg-[var(--primary-soft)]/70 text-[var(--foreground)]"
                }`}
              >
                {activeHint && (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold">{activeHint.title}</span>
                      <button
                        type="button"
                        onClick={() => setActiveHint(null)}
                        aria-label="Dismiss hint"
                        className="rounded-full p-0.5 opacity-70 hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1 leading-snug opacity-90">
                      {activeHint.explanation}
                    </p>
                  </>
                )}
                {aiClue.text && (
                  <p className="mt-1.5 font-medium text-[var(--primary)]">
                    AI Clue: “{aiClue.text}”
                  </p>
                )}
                {aiClue.error && (
                  <p className="mt-1.5 text-[11px] opacity-80">
                    {aiClue.error}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Progress & Closest Stamp Card */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[0_1px_2px_rgba(28,27,24,0.05)]">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="text-[11px] font-bold tracking-wider text-[var(--muted)] uppercase">
                Your Folio
              </h2>
              <button
                type="button"
                onClick={() => setModal("stats")}
                className="text-[11px] font-bold text-[var(--primary)] hover:underline"
              >
                View All
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[var(--surface-muted)]/70 px-2 py-2">
                <div className="font-mono text-base font-extrabold text-[var(--foreground)]">
                  {meta.totalSolved}
                </div>
                <div className="text-[10px] text-[var(--muted)]">Solved</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/70 px-2 py-2">
                <div className="font-mono text-base font-extrabold text-[var(--foreground)]">
                  {meta.activeDays}
                </div>
                <div className="text-[10px] text-[var(--muted)]">Days</div>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/70 px-2 py-2">
                <div className="font-mono text-base font-extrabold text-[var(--foreground)]">
                  {unlockedStampsCount}/{meta.milestones.length}
                </div>
                <div className="text-[10px] text-[var(--muted)]">Stamps</div>
              </div>
            </div>

            {closestStamp && (
              <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/40 p-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-bold text-[var(--foreground)]">
                    {closestStamp.stampIcon} {closestStamp.title}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] font-bold text-[var(--primary)]">
                    {closestStamp.current}/{closestStamp.target}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {closestStamp.subtitle}
                </p>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                  <div
                    className="h-full rounded-full bg-[var(--primary)] transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((closestStamp.current / closestStamp.target) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Desktop Mouse & Keyboard Shortcuts */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/45 p-3 text-[11px] text-[var(--muted)]">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-[var(--foreground)]">
              <Keyboard className="h-3.5 w-3.5 text-[var(--primary)]" />
              <span>Desktop Controls</span>
            </div>
            <ul className="space-y-1">
              <li className="flex items-center justify-between gap-2">
                <span>Trace path</span>
                <span className="font-mono text-[10px]">Drag · Shift+Arrows</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Cross out tile (×)</span>
                <span className="font-mono text-[10px]">Click · Right-click · X</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Auto-cross row/col</span>
                <span className="font-mono text-[10px]">Click rim count</span>
              </li>
            </ul>
          </section>
        </aside>
      </div>

      {/* One-Handed Lower Thumb-Zone Action Bar (Mobile & Tablet only) */}
      <footer className="mt-1 lg:hidden">
        {solved ? (
          <div className="grid grid-cols-2 gap-2">
            {puzzle.mode === "holiday" ? (
              <>
                <button
                  type="button"
                  onClick={() => setModal("holiday")}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-[var(--start-bg)]/50 bg-[var(--start-soft)] px-3 text-xs font-bold text-[var(--start-bg)] transition hover:opacity-90 active:scale-[0.98]"
                >
                  All {holidayProgress.totalCount} ({holidayProgress.solvedCount}/
                  {holidayProgress.totalCount})
                </button>
                {holidayProgress.nextUnsolvedIndex !== null ? (
                  <button
                    type="button"
                    onClick={() =>
                      loadPuzzle(
                        getHolidayPuzzle(
                          holidayYear,
                          holidayProgress.nextUnsolvedIndex!,
                        ),
                      )
                    }
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
                  >
                    Next Holiday (#{holidayProgress.nextUnsolvedIndex + 1})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setModal("victory")}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
                  >
                    View Summary
                  </button>
                )}
              </>
            ) : nextTier && puzzle.mode !== "unlimited" ? (
              <>
                <button
                  type="button"
                  onClick={() => loadPuzzle(getUnlimitedPuzzle(puzzle.tier))}
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl border border-[var(--primary)]/50 bg-[var(--primary-soft)] px-3 text-xs font-bold text-[var(--primary)] transition hover:bg-[var(--primary-soft)]/80 active:scale-[0.98]"
                >
                  Practice {TIER_CONFIG[puzzle.tier].label}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    loadPuzzle(
                      getDailyPuzzle(
                        activeDateStr,
                        nextTier,
                        puzzle.mode === "archive" ? "archive" : "daily",
                      ),
                    )
                  }
                  className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-[var(--primary)] px-3 text-xs font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
                >
                  Harder Daily ({TIER_CONFIG[nextTier].shortLabel})
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setModal("victory")}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-bold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-[0.98]"
                >
                  View Summary
                </button>
                <button
                  type="button"
                  onClick={() => loadPuzzle(getUnlimitedPuzzle(puzzle.tier))}
                  className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[var(--primary)] px-4 text-sm font-bold text-[var(--primary-ink)] shadow-sm transition hover:opacity-95 active:scale-[0.98]"
                >
                  Practice {TIER_CONFIG[puzzle.tier].label}
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              aria-label="Undo"
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
              <span className="text-[10px]">Undo</span>
            </button>

            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              aria-label="Redo"
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 disabled:opacity-40"
            >
              <Redo2 className="h-4 w-4" />
              <span className="text-[10px]">Redo</span>
            </button>

            <button
              type="button"
              onClick={handleHint}
              disabled={isDailyBlurred}
              aria-label={activeHint ? "Apply hint" : "Explain next hint"}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl border text-xs font-bold transition active:scale-95 disabled:opacity-40 ${
                activeHint
                  ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs"
                  : "border-[var(--primary)]/50 bg-[var(--primary-soft)] text-[var(--primary)] hover:bg-[var(--primary-soft)]/80"
              }`}
            >
              <Lightbulb className="h-4 w-4" />
              <span className="text-[10px]">{activeHint ? "Apply" : "Hint"}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={state.edges.length === 0 && state.crossed.length === 0}
              aria-label="Reset board"
              className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] active:scale-95 disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
              <span className="text-[10px]">Reset</span>
            </button>
          </div>
        )}
      </footer>

      {/* Modals & Drawers */}
      {modal === "victory" && (
        <VictorySheet
          puzzle={puzzle}
          solveSeconds={elapsedSeconds}
          hintsUsed={hintsUsed}
          meta={meta}
          newlyUnlockedStamps={newlyUnlockedStamps}
          isNewPhraseDiscovery={isNewPhraseDiscovery}
          phraseProgress={phraseProgress}
          holidayProgress={
            puzzle.mode === "holiday" ? holidayProgress : undefined
          }
          nextTier={nextTier}
          onClose={() => {
            if (pendingInstallPrompt && !isAppInstalled) {
              setPendingInstallPrompt(false);
              setModal("install");
            } else {
              setModal("none");
            }
          }}
          onPlayNextTier={(tier) => {
            const shouldPromptInstall = pendingInstallPrompt && !isAppInstalled;
            loadPuzzle(
              getDailyPuzzle(
                activeDateStr,
                tier,
                puzzle.mode === "archive" ? "archive" : "daily",
              ),
            );
            if (shouldPromptInstall) {
              setPendingInstallPrompt(false);
              setModal("install");
            }
          }}
          onPlayUnlimited={() => {
            const shouldPromptInstall = pendingInstallPrompt && !isAppInstalled;
            loadPuzzle(getUnlimitedPuzzle(puzzle.tier));
            if (shouldPromptInstall) {
              setPendingInstallPrompt(false);
              setModal("install");
            }
          }}
          onPlayHolidayIndex={(idx) => {
            loadPuzzle(getHolidayPuzzle(holidayYear, idx));
          }}
          onOpenHolidayDrawer={() => setModal("holiday")}
        />
      )}

      {modal === "holiday" && holidayActive && (
        <HolidayEventDrawer
          year={holidayYear}
          daysRemaining={holidayDaysRemaining}
          solves={solves}
          activeHolidayIndex={
            puzzle.mode === "holiday" ? (puzzle.holidayIndex ?? null) : null
          }
          onSelectIndex={(idx) =>
            loadPuzzle(getHolidayPuzzle(holidayYear, idx))
          }
          onClose={() => setModal("none")}
        />
      )}

      {modal === "archive" && (
        <ArchiveDrawer
          todayDateStr={todayDateStr}
          selectedDateStr={activeDateStr}
          solves={solves}
          onSelectDateTier={(dateStr, tier) =>
            loadPuzzle(
              getDailyPuzzle(
                dateStr,
                tier,
                dateStr === todayDateStr ? "daily" : "archive",
              ),
            )
          }
          onPlayUnlimited={(tier) => loadPuzzle(getUnlimitedPuzzle(tier))}
          onClose={() => setModal("none")}
        />
      )}

      {modal === "stats" && (
        <StatsDrawer
          meta={meta}
          solves={solves}
          displayName={displayName}
          playerId={playerId}
          sessionUser={sessionUser}
          todayDateStr={todayDateStr}
          activeDateStr={activeDateStr}
          currentTier={puzzle.tier}
          onChangeDisplayName={setDisplayName}
          onStartPracticeCategory={(tier, category) => {
            loadPuzzle(getUnlimitedPuzzle(tier, undefined, category));
          }}
          onClose={() => setModal("none")}
        />
      )}

      {modal === "settings" && (
        <SettingsDrawer
          theme={theme}
          muted={muted}
          onChangeTheme={setTheme}
          onToggleMuted={() => {
            const nextMuted = !muted;
            setMuted(nextMuted);
            soundEngine.setMuted(nextMuted);
          }}
          sessionUser={sessionUser}
          syncStatus={syncStatus}
          isAppInstalled={isAppInstalled}
          canPromptInstall={deferredInstallPrompt !== null}
          isIos={isIos}
          onInstallApp={handleInstallApp}
          onClose={() => setModal("none")}
        />
      )}

      {modal === "install" && (
        <InstallPromptModal
          totalSolved={solves.length}
          canPromptInstall={deferredInstallPrompt !== null}
          isIos={isIos}
          onInstall={handleInstallApp}
          onDismiss={() => {
            setInstallPromptDismissed(true);
            setPendingInstallPrompt(false);
            setModal("none");
          }}
        />
      )}

      {modal === "tutorial" && (
        <VisualTutorialModal
          isFirstTime={firstTimeTutorial}
          onClose={() => {
            setTutorialSeen(true);
            setFirstTimeTutorial(false);
            setModal("none");
          }}
        />
      )}
    </div>
  );
}
