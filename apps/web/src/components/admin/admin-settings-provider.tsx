/**
 * GC-Stats - admin-settings-provider
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DENSITY_STORAGE_KEY, SIDEBAR_DENSITY_STORAGE_KEY, type Density } from "@osthelia/dashboard-ui/lib/density";

type SettingsContextValue = {
  density: Density;
  setDensity: (density: Density) => void;
  sidebarDensity: Density;
  setSidebarDensity: (density: Density) => void;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

/** Display density of the admin, kept per browser. The init script sets the attributes before the first paint. */
export function AdminSettingsProvider({ children }: { children: React.ReactNode }) {
  // Read after mount, so the server and first client render agree.
  const [density, setDensityState] = useState<Density>("normal");
  const [sidebarDensity, setSidebarDensityState] = useState<Density>("normal");

  useEffect(() => {
    setDensityState(localStorage.getItem(DENSITY_STORAGE_KEY) === "compact" ? "compact" : "normal");
    setSidebarDensityState(localStorage.getItem(SIDEBAR_DENSITY_STORAGE_KEY) === "compact" ? "compact" : "normal");
    // The attributes must not leak to the public site.
    return () => {
      delete document.documentElement.dataset.density;
      delete document.documentElement.dataset.sidebarDensity;
    };
  }, []);

  const setDensity = useCallback((next: Density) => {
    localStorage.setItem(DENSITY_STORAGE_KEY, next);
    if (next === "compact") document.documentElement.dataset.density = "compact";
    else delete document.documentElement.dataset.density;
    setDensityState(next);
  }, []);

  const setSidebarDensity = useCallback((next: Density) => {
    localStorage.setItem(SIDEBAR_DENSITY_STORAGE_KEY, next);
    if (next === "compact") document.documentElement.dataset.sidebarDensity = "compact";
    else delete document.documentElement.dataset.sidebarDensity;
    setSidebarDensityState(next);
  }, []);

  const value = useMemo(() => ({ density, setDensity, sidebarDensity, setSidebarDensity }), [density, setDensity, sidebarDensity, setSidebarDensity]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useAdminSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error("useAdminSettings must be used within AdminSettingsProvider");
  return context;
}
