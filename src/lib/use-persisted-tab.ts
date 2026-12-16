"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function readUrlParam(key: string): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(key);
}

export function updateUrlParams(
  updates: Record<string, string | null | undefined>,
  replace = false,
): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [key, val] of Object.entries(updates)) {
    if (val === null || val === undefined || val === "") {
      url.searchParams.delete(key);
    } else {
      url.searchParams.set(key, val);
    }
  }
  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  if (replace) {
    window.history.replaceState(null, "", nextUrl);
  } else {
    window.history.pushState(null, "", nextUrl);
  }
}

/**
 * Syncs a portal's active tab with the `?tab=` URL query parameter so browser refresh (F5/Ctrl+R)
 * and Back/Forward navigation preserve the active sub-page instead of resetting to the main dashboard.
 */
export function usePersistedTab(
  defaultTab: string,
  validTabs: readonly string[],
): [string, (nextTab: string) => void] {
  const [activeTab, setActiveTabState] = useState(defaultTab);
  const validRef = useRef(validTabs);
  validRef.current = validTabs;

  useEffect(() => {
    function syncFromLocation() {
      const tab = readUrlParam("tab");
      if (tab && validRef.current.includes(tab)) {
        setActiveTabState(tab);
      } else {
        setActiveTabState(defaultTab);
      }
    }
    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, [defaultTab]);

  const setActiveTab = useCallback(
    (nextTab: string) => {
      setActiveTabState(nextTab);
      updateUrlParams({ tab: nextTab }, false);
    },
    [],
  );

  return [activeTab, setActiveTab];
}
