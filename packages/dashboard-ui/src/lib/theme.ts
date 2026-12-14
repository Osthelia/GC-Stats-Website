export type Theme = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "osthelia-theme";

/** Inline script run before hydration, so the first paint already has the right theme. Also opts <html> in to the dashboard tokens. */
export const themeInitScript = `try{document.documentElement.dataset.ui="dashboard";var h=document.documentElement.classList;h.remove("dark");var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="dark"||((!t||t==="system")&&matchMedia("(prefers-color-scheme: dark)").matches))h.add("dark")}catch(e){}`;
