"use client";

export const HUB_BRIDGE_CHANNEL = "GAME_HUB_BRIDGE_V1" as const;
export const HUB_LIFECYCLE_CHANNEL = "GAME_HUB_LIFECYCLE_V1" as const;

export type RewardedPlacement = "hint" | "undo" | "extra_try" | "archive_unlock";
export type BreakPointReason = "round_complete" | "game_over" | "return_to_menu";
export type LifecycleEventType = "pause" | "resume";

export interface Entitlements {
  adFree: boolean;
}

export interface RewardedAdResult {
  granted: boolean;
  reason?: "completed" | "dismissed" | "unavailable" | "offline" | "timeout";
}

export interface BreakPointResult {
  shown: boolean;
}

export interface HubBridge {
  readonly isEmbedded: boolean;
  getEntitlements(): Promise<Entitlements>;
  isRewardedAdReady(placement: RewardedPlacement): Promise<boolean>;
  requestRewardedAd(placement: RewardedPlacement): Promise<RewardedAdResult>;
  notifyBreakPoint(reason: BreakPointReason): Promise<BreakPointResult>;
  exitToHub(): void;
  onLifecycle(listener: (event: LifecycleEventType) => void): () => void;
  destroy(): void;
}

export function isEmbeddedInHub(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.self === window.top) return false;
    return new URLSearchParams(window.location.search).get("hub") === "1";
  } catch {
    return false;
  }
}

export function createHubBridge(): HubBridge {
  const embedded = isEmbeddedInHub();
  const lifecycleListeners = new Set<(event: LifecycleEventType) => void>();

  if (!embedded) {
    return {
      isEmbedded: false,
      getEntitlements: () => Promise.resolve({ adFree: false }),
      isRewardedAdReady: () => Promise.resolve(false),
      requestRewardedAd: () => Promise.resolve({ granted: false, reason: "unavailable" }),
      notifyBreakPoint: () => Promise.resolve({ shown: false }),
      exitToHub: () => {},
      onLifecycle(listener) {
        lifecycleListeners.add(listener);
        return () => {
          lifecycleListeners.delete(listener);
        };
      },
      destroy() {
        lifecycleListeners.clear();
      },
    };
  }

  const targetOrigin = window.location.origin;
  let seq = 0;
  const pending = new Map<
    string,
    { resolve: (value: unknown) => void; reject: (err: Error) => void; timer: number }
  >();

  const handleMessage = (event: MessageEvent) => {
    if (event.origin !== targetOrigin) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object") return;

    if (data.channel === HUB_LIFECYCLE_CHANNEL) {
      const evt = data.event;
      if (evt === "pause" || evt === "resume") {
        for (const listener of lifecycleListeners) {
          listener(evt);
        }
      }
      return;
    }

    if (data.channel === HUB_BRIDGE_CHANNEL && typeof data.requestId === "string") {
      const entry = pending.get(data.requestId);
      if (!entry) return;
      pending.delete(data.requestId);
      window.clearTimeout(entry.timer);
      if (data.ok === true) {
        entry.resolve(data.result);
      } else {
        entry.reject(new Error(typeof data.error === "string" ? data.error : "Bridge error"));
      }
    }
  };

  window.addEventListener("message", handleMessage);

  function call<T>(type: string, payload?: unknown, timeoutMs = 30_000): Promise<T> {
    const requestId = `hub_${Date.now()}_${++seq}`;
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`Hub bridge timeout for ${type}`));
      }, timeoutMs);

      pending.set(requestId, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });

      window.parent.postMessage(
        {
          channel: HUB_BRIDGE_CHANNEL,
          requestId,
          type,
          ...(payload !== undefined ? { payload } : {}),
        },
        targetOrigin,
      );
    });
  }

  return {
    isEmbedded: true,
    getEntitlements: () => call<Entitlements>("getEntitlements"),
    isRewardedAdReady: (placement) => call<boolean>("isRewardedAdReady", { placement }),
    requestRewardedAd: (placement) =>
      call<RewardedAdResult>("requestRewardedAd", { placement }, 90_000).catch(() => ({
        granted: false,
        reason: "timeout",
      })),
    notifyBreakPoint: (reason) => call<BreakPointResult>("notifyBreakPoint", { reason }),
    exitToHub: () => {
      void call("exitToHub").catch(() => {});
    },
    onLifecycle(listener) {
      lifecycleListeners.add(listener);
      return () => {
        lifecycleListeners.delete(listener);
      };
    },
    destroy() {
      window.removeEventListener("message", handleMessage);
      for (const entry of pending.values()) {
        window.clearTimeout(entry.timer);
      }
      pending.clear();
      lifecycleListeners.clear();
    },
  };
}
