"use client";

import { createContext, useContext } from "react";

type HubNavigate = (href: string) => void;

const HubNavigationContext = createContext<HubNavigate | null>(null);

export const HubNavigationProvider = HubNavigationContext.Provider;

export function useHubNavigate(): HubNavigate | null {
  return useContext(HubNavigationContext);
}
