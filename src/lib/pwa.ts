export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

/**
 * Determines the total solve count at which the user should be invited
 * to install Letterline as a PWA:
 * - New/under-10 players: right after completing their 10th puzzle (target = 10)
 * - Players who already had 10+ solves when this shipped: after 10 MORE solves
 */
export function computeInstallPromptTarget(
  currentSolves: number,
  existingTarget: number | null,
): number {
  if (existingTarget !== null && existingTarget > 0) {
    return existingTarget;
  }
  const safeCount = Math.max(0, Math.floor(currentSolves));
  return safeCount < 10 ? 10 : safeCount + 10;
}

export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const mediaMatch =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
    true;
  return mediaMatch || iosStandalone;
}

export function isIosDevice(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIosUa = /iPad|iPhone|iPod/.test(ua);
  const isIpadOs =
    window.navigator.platform === "MacIntel" &&
    window.navigator.maxTouchPoints > 1;
  return isIosUa || isIpadOs;
}
