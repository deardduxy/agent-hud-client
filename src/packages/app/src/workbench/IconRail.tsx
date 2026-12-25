import {
  BarChart3,
  Languages,
  Moon,
  PanelLeft,
  Plus,
  Settings,
  Sun,
} from "lucide-react";
import { HUDArtwork } from "@agent-hud/hud/HUDArtwork";
import type { QuotaRailItem } from "./types";

function ringColor(tone: QuotaRailItem["tone"]): string {
  if (tone === "critical") return "#ef4444";
  if (tone === "warning") return "#f59e0b";
  if (tone === "balance") return "#38bdf8";
  return "#22c55e";
}

export function IconRail({
  light,
  sidebarOpen,
  onToggleSidebar,
  onNewSession,
  quotas,
  selectedSource,
  onSelectSource,
  onOpenStatistics,
  onToggleLanguage,
  onToggleTheme,
  onOpenSettings,
  t,
}: {
  light: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onNewSession: () => void;
  quotas: QuotaRailItem[];
  selectedSource: string | null;
  onSelectSource: (vendor: string | null) => void;
  onOpenStatistics: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  t: (key: string) => string;
}) {
  return (
    <aside className="wb-rail" data-tauri-drag-region>
      <div className="wb-rail-top">
        <button
          type="button"
          className={`wb-rail-btn ${sidebarOpen ? "is-active" : ""}`}
          title={t("Toggle sidebar")}
          onClick={onToggleSidebar}
        >
          <PanelLeft size={17} />
        </button>
        <button
          type="button"
          className="wb-rail-btn"
          title={t("New session")}
          onClick={onNewSession}
        >
          <Plus size={18} />
        </button>
      </div>

      <div className="wb-rail-bottom">
        {quotas.length > 0 && (
          <div className="wb-rail-quotas">
            {quotas.slice(0, 6).map((item) => {
              const color = ringColor(item.tone);
              const radius = 12.5;
              const circumference = 2 * Math.PI * radius;
              const ratio =
                item.percent == null
                  ? 0.72
                  : Math.max(0.06, Math.min(1, item.percent / 100));
              const dashOffset = circumference * (1 - ratio);
              const active = selectedSource === item.vendor;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="wb-quota-item"
                  title={item.detail}
                  onClick={() => onSelectSource(active ? null : item.vendor)}
                >
                  <span className="wb-quota-ring">
                    <svg width="30" height="30" viewBox="0 0 30 30">
                      <circle
                        cx="15"
                        cy="15"
                        r={radius}
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity={0.14}
                        strokeWidth="2.2"
                      />
                      <circle
                        cx="15"
                        cy="15"
                        r={radius}
                        fill="none"
                        stroke={color}
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                      />
                    </svg>
                    <HUDArtwork source={item.vendor} size={14} light={light} />
                  </span>
                  <span className="wb-quota-val" style={{ color }}>
                    {item.valueText}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          className="wb-rail-btn"
          title={t("Statistics")}
          onClick={onOpenStatistics}
        >
          <BarChart3 size={16} />
        </button>
        <button
          type="button"
          className="wb-rail-btn"
          title={t("Switch language")}
          onClick={onToggleLanguage}
        >
          <Languages size={16} />
        </button>
        <button
          type="button"
          className="wb-rail-btn"
          title={t("Switch appearance")}
          onClick={onToggleTheme}
        >
          {light ? <Moon size={16} /> : <Sun size={16} />}
        </button>
        <button
          type="button"
          className="wb-rail-btn"
          title={t("Settings")}
          onClick={onOpenSettings}
        >
          <Settings size={17} />
        </button>
      </div>
    </aside>
  );
}
