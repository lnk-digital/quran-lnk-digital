import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type FontSizeScale = "small" | "medium" | "large";

interface ThemeContextValue {
  darkMode: boolean;
  toggleDarkMode: () => void;
  fontSize: FontSizeScale;
  setFontSize: (size: FontSizeScale) => void;
}

const DARK_MODE_KEY = "quran_dark_mode";
const FONT_SIZE_KEY = "quran_font_size";

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem(DARK_MODE_KEY);
    return saved === "true";
  });

  const [fontSize, setFontSizeState] = useState<FontSizeScale>(() => {
    const saved = localStorage.getItem(FONT_SIZE_KEY);
    if (saved === "small" || saved === "medium" || saved === "large") {
      return saved;
    }
    return "medium";
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem(DARK_MODE_KEY, String(darkMode));
  }, [darkMode]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("font-size-small", "font-size-medium", "font-size-large");
    root.classList.add(`font-size-${fontSize}`);
    localStorage.setItem(FONT_SIZE_KEY, fontSize);
  }, [fontSize]);

  const toggleDarkMode = () => setDarkMode((prev) => !prev);
  const setFontSize = (size: FontSizeScale) => setFontSizeState(size);

  return (
    <ThemeContext.Provider
      value={{ darkMode, toggleDarkMode, fontSize, setFontSize }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
