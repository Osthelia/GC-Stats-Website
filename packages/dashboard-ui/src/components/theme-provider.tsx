"use client";

import * as React from "react";

import { THEME_STORAGE_KEY, type Theme } from "@osthelia/dashboard-ui/lib/theme";

type ThemeContextValue = { theme: Theme; setTheme: (theme: Theme) => void };

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

/**
 * Owns the `dark` class and the `data-ui` marker on <html> while mounted. On unmount, <html> goes back to what the host
 * app had (the public site always runs with `dark`), so pages outside the provider keep their own look.
 */
function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Only read by closed menus during SSR, so the server/client difference never reaches the markup.
  const [theme, setThemeState] = React.useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  });

  React.useEffect(() => {
    const root = document.documentElement;
    root.dataset.ui = "dashboard";
    return () => {
      delete root.dataset.ui;
      root.classList.add("dark");
    };
  }, []);

  React.useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const query = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [theme]);

  const setTheme = React.useCallback((next: Theme) => {
    localStorage.setItem(THEME_STORAGE_KEY, next);
    setThemeState(next);
  }, []);

  const value = React.useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

function useTheme() {
  const context = React.useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
}

export { ThemeProvider, useTheme };
