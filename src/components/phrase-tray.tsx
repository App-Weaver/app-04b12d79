"use client";

import type { DualEndTray } from "@/engine/types";

interface PhraseTrayProps {
  tray: DualEndTray;
  wordLengths: number[];
  category: string;
  solved: boolean;
}

export function PhraseTray({
  tray,
  wordLengths,
  category,
  solved,
}: PhraseTrayProps) {
  const wordGroups = wordLengths.reduce<
    Array<{
      wIdx: number;
      slots: Array<DualEndTray["slots"][number] & { globalIdx: number }>;
    }>
  >((acc, len, wIdx) => {
    const startIdx = acc.reduce((sum, g) => sum + g.slots.length, 0);
    acc.push({
      wIdx,
      slots: tray.slots.slice(startIdx, startIdx + len).map((slot, i) => ({
        ...slot,
        globalIdx: startIdx + i,
      })),
    });
    return acc;
  }, []);

  const compact = tray.totalSlots >= 17;

  return (
    <section
      aria-label="Hidden phrase progress"
      className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 shadow-[0_1px_2px_rgba(28,27,24,0.05)] transition-colors"
    >
      <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium tracking-wide text-[var(--muted)]">
        <span className="uppercase">
          {solved ? "Phrase Revealed" : `Hidden Phrase · ${tray.totalSlots} letters`}
        </span>
        <span className="rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          {category}
        </span>
      </div>

      <div
        className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5"
        role="status"
        aria-live="polite"
      >
        {wordGroups.map((group) => (
          <div
            key={group.wIdx}
            className="flex items-center gap-[3px]"
            aria-label={`Word ${group.wIdx + 1}, ${group.slots.length} letters`}
          >
            {group.slots.map((slot) => {
              const isStart = slot.source === "start";
              const isEnd = slot.source === "end";
              const isBoth = slot.source === "both";

              let boxStyle =
                "border-[var(--border-strong)]/60 bg-[var(--background)] text-[var(--muted)]";
              if (isBoth || solved) {
                boxStyle =
                  "border-[var(--primary)] bg-[var(--primary)] text-[var(--primary-ink)] shadow-xs";
              } else if (isStart) {
                boxStyle =
                  "border-[var(--path-start)] bg-[var(--primary-soft)] text-[var(--foreground)]";
              } else if (isEnd) {
                boxStyle =
                  "border-[var(--path-end)] bg-[var(--end-soft)] text-[var(--foreground)]";
              }

              return (
                <span
                  key={slot.globalIdx}
                  className={`inline-flex items-center justify-center rounded-md border font-mono font-bold transition-all duration-150 ${
                    compact
                      ? "h-6 w-5 text-xs sm:h-7 sm:w-6 sm:text-sm"
                      : "h-7 w-6 text-sm sm:h-8 sm:w-7 sm:text-base"
                  } ${boxStyle} ${slot.letter ? "animate-pop-spring" : ""}`}
                >
                  {slot.letter ?? ""}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
