import { useState } from "react";
import { Terminal, LayoutDashboard, ArrowRight, Sparkles } from "lucide-react";

/**
 * Lightweight first-time landing screen allowing users to choose between
 * SQL Studio and Declarative Dashboards before loading heavy workspace chunks.
 */
export default function WorkspaceHome({ onSelectMode }) {
  const [rememberChoice, setRememberChoice] = useState(true);

  const handleChoose = (mode) => {
    onSelectMode?.(mode, rememberChoice);
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center min-h-0 overflow-y-auto px-4 py-8 sm:px-6 bg-gradient-to-b from-(--color-bg-primary) via-(--color-bg-primary) to-(--color-bg-secondary)/70 select-none">
      <div className="w-full max-w-3xl flex flex-col items-center text-center">
        {/* Brand Header */}
        <div className="inline-flex items-center gap-2 px-3 py-1 mb-4 rounded-full border border-(--color-border)/70 bg-(--color-bg-secondary)/60 text-[11px] font-medium text-(--color-text-muted)">
          <Sparkles size={12} className="text-(--color-accent)" />
          <span>Choose your workspace</span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-(--color-text-primary) mb-2">
          Welcome to Livy UI
        </h1>
        <p className="text-xs sm:text-sm text-(--color-text-muted) max-w-lg mb-8 leading-relaxed">
          Select how you want to work. Only the modules for your chosen workspace are loaded, and you can switch anytime from the Home icon in the sidebar.
        </p>

        {/* Two Primary Workspace Cards */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5 text-left">
          {/* SQL Studio */}
          <button
            type="button"
            onClick={() => handleChoose("sql")}
            className="group relative flex flex-col justify-between p-6 rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/50 hover:bg-(--color-bg-secondary)/90 hover:border-(--color-accent)/60 shadow-sm hover:shadow-xl transition-all duration-200 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--color-accent)/60"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-(--color-accent)/15 border border-(--color-accent)/30 flex items-center justify-center text-(--color-accent) mb-4 group-hover:scale-105 transition-transform">
                <Terminal size={22} />
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-(--color-text-primary) mb-1.5">
                SQL Studio
              </h2>
              <p className="text-xs sm:text-sm text-(--color-text-muted) leading-relaxed">
                Write and execute SQL against Apache Spark, Apache Doris, or in-browser DuckDB-Wasm with autocomplete, catalog explorer, and query history.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-(--color-accent) group-hover:translate-x-0.5 transition-transform">
              <span>Open SQL Studio</span>
              <ArrowRight size={14} />
            </div>
          </button>

          {/* Declarative Dashboards */}
          <button
            type="button"
            onClick={() => handleChoose("dashboards")}
            className="group relative flex flex-col justify-between p-6 rounded-2xl border border-(--color-border) bg-(--color-bg-secondary)/50 hover:bg-(--color-bg-secondary)/90 hover:border-indigo-400/60 shadow-sm hover:shadow-xl transition-all duration-200 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-400 mb-4 group-hover:scale-105 transition-transform">
                <LayoutDashboard size={22} />
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-(--color-text-primary) mb-1.5">
                Dashboards
              </h2>
              <p className="text-xs sm:text-sm text-(--color-text-muted) leading-relaxed">
                Build and explore interactive declarative <code className="text-[11px] font-mono text-(--color-text-primary)">.dashboard.json</code> analytics powered by REST APIs, file uploads, and cross-filtering.
              </p>
            </div>
            <div className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400 group-hover:translate-x-0.5 transition-transform">
              <span>Open Dashboards</span>
              <ArrowRight size={14} />
            </div>
          </button>
        </div>

        {/* Remember Choice Toggle */}
        <label className="mt-7 inline-flex items-center gap-2 text-xs text-(--color-text-muted) hover:text-(--color-text-primary) cursor-pointer transition-colors">
          <input
            type="checkbox"
            checked={rememberChoice}
            onChange={(e) => setRememberChoice(e.target.checked)}
            className="rounded border-(--color-border) accent-(--color-accent) cursor-pointer"
          />
          <span>Remember my choice on next visit</span>
        </label>
      </div>
    </div>
  );
}
