import { useState, useEffect } from "react";
import { ThemeContext } from "./ThemeContext";

const STORAGE_KEY = "theme-preference";

function getInitialTheme() {
  const saved = localStorage.getItem(STORAGE_KEY);

  if (saved === "light" || saved === "dark") {
    return saved;
  }

  const prefersDark = window.matchMedia(
    "(prefers-color-scheme: dark)"
  ).matches;

  return prefersDark ? "dark" : "light";
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);
  const [hasManualPreference, setHasManualPreference] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark";
  });

  useEffect(() => {
    const root = document.documentElement;

    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    if (hasManualPreference) return undefined;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handlePreferenceChange = (event) => {
      setTheme(event.matches ? "dark" : "light");
    };

    mediaQuery.addEventListener("change", handlePreferenceChange);
    return () => {
      mediaQuery.removeEventListener("change", handlePreferenceChange);
    };
  }, [hasManualPreference]);

  const updateTheme = (nextTheme) => {
    const resolvedTheme =
      typeof nextTheme === "function" ? nextTheme(theme) : nextTheme;
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;

    localStorage.setItem(STORAGE_KEY, resolvedTheme);
    setHasManualPreference(true);
    setTheme(resolvedTheme);
  };

  const toggleTheme = () => {
    updateTheme(theme === "dark" ? "light" : "dark");
  };

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme: updateTheme, toggleTheme, isDark: theme === "dark" }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
