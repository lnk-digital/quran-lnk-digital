import { BookOpen, LogOut, Moon, Sun, Type } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme, type FontSizeScale } from "@/context/ThemeContext";

const ROLE_LABELS: Record<string, string> = {
  student: "طالب",
  teacher: "معلم",
  supervisor: "مشرف",
  admin: "مدير المنصة",
};

export function Navbar() {
  const { user, logout } = useAuth();
  const { darkMode, toggleDarkMode, fontSize, setFontSize } = useTheme();

  const sizeButtons: Array<{ key: FontSizeScale; label: string }> = [
    { key: "small", label: "صغير" },
    { key: "medium", label: "متوسط" },
    { key: "large", label: "كبير" },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-emerald-900/10 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shadow-sm">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-quran text-lg sm:text-xl font-bold text-emerald-900 dark:text-emerald-300 leading-tight">
              منصة تحفيظ القرآن الكريم
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
              حلقات التلاوة والحفظ والإتقان
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Font size controls */}
          <div
            className="hidden md:flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-1"
            title="حجم الخط"
          >
            <Type className="w-4 h-4 text-slate-500 dark:text-slate-400 mx-1" />
            {sizeButtons.map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() => setFontSize(btn.key)}
                className={`px-2 py-0.5 text-xs rounded-md transition ${
                  fontSize === btn.key
                    ? "bg-emerald-700 text-white font-semibold"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* Dark mode toggle */}
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="تبديل الوضع الليلي"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user && (
            <div className="flex items-center gap-2.5 border-r border-slate-200 dark:border-slate-700 pr-2 sm:pr-3">
              {user.avatar_url && (
                <img
                  src={user.avatar_url}
                  alt={user.name}
                  className="w-8 h-8 rounded-full object-cover border border-emerald-700/30 hidden sm:block"
                />
              )}
              <div className="text-right hidden sm:block">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                  {user.name}
                </p>
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                  {ROLE_LABELS[user.role] ?? user.role}
                </p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile font size bar */}
      <div className="flex md:hidden items-center justify-center gap-2 px-4 py-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70">
        <span className="text-xs text-slate-500 dark:text-slate-400">حجم الخط:</span>
        {sizeButtons.map((btn) => (
          <button
            key={btn.key}
            type="button"
            onClick={() => setFontSize(btn.key)}
            className={`px-2 py-0.5 text-xs rounded-md transition ${
              fontSize === btn.key
                ? "bg-emerald-700 text-white font-semibold"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            {btn.label}
          </button>
        ))}
      </div>
    </header>
  );
}
