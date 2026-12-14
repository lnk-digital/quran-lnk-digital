import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export interface DashboardTab {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: number | string;
}

interface DashboardShellProps {
  title: string;
  subtitle: string;
  tabs: DashboardTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  banner?: { type: "success" | "error"; text: string } | null;
  onDismissBanner?: () => void;
  children: ReactNode;
}

export function DashboardShell({
  title,
  subtitle,
  tabs,
  activeTab,
  onTabChange,
  banner,
  onDismissBanner,
  children,
}: DashboardShellProps) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      <div className="mb-6 rounded-2xl bg-gradient-to-l from-emerald-900 to-emerald-800 text-white p-6 shadow-md relative overflow-hidden">
        <div className="relative z-10">
          <h2 className="font-quran text-2xl sm:text-3xl font-bold text-amber-300">
            {title}
          </h2>
          <p className="text-emerald-100 text-sm mt-1">{subtitle}</p>
        </div>
      </div>

      {banner && (
        <div
          className={`mb-5 rounded-xl px-4 py-3 text-sm flex items-center justify-between border ${
            banner.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200"
          }`}
        >
          <span>{banner.text}</span>
          {onDismissBanner && (
            <button
              type="button"
              onClick={onDismissBanner}
              className="text-xs underline font-semibold mr-3"
            >
              إغلاق
            </button>
          )}
        </div>
      )}

      {/* Navigation Pills */}
      <div className="flex flex-wrap gap-2 mb-6">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition border ${
                active
                  ? "bg-emerald-800 text-white border-emerald-800 shadow-sm"
                  : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-600/40"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && Number(tab.badge) > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[11px] rounded-full ${
                    active
                      ? "bg-amber-400 text-emerald-950 font-bold"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="space-y-6">{children}</div>
    </div>
  );
}
