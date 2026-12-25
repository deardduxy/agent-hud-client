import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Folder,
  Plus,
  RefreshCw,
  Search,
  Settings,
} from "lucide-react";
import { HUDArtwork } from "@agent-hud/hud/HUDArtwork";
import type { Session } from "@agent-hud/protocol";
import { agentDisplayName } from "./extract";
import type { ProjectSessionGroup } from "./types";

export function SessionSidebar({
  hostName,
  light,
  sources,
  selectedSource,
  onSelectSource,
  search,
  onSearch,
  groups,
  selectedSessionId,
  onSelectSession,
  onNewSession,
  onOpenSettings,
  hasMore,
  loadingMore,
  onLoadMore,
  onRefresh,
  t,
}: {
  hostName: string;
  light: boolean;
  sources: string[];
  selectedSource: string | null;
  onSelectSource: (source: string | null) => void;
  search: string;
  onSearch: (query: string) => void;
  groups: ProjectSessionGroup[];
  selectedSessionId: string | null;
  onSelectSession: (session: Session) => void;
  onNewSession: () => void;
  onOpenSettings: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onRefresh: () => void;
  t: (key: string, params?: Record<string, unknown>) => string;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const toggleGroup = (key: string) =>
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <aside className="wb-sidebar">
      <div className="wb-sidebar-header" data-tauri-drag-region>
        <span className="wb-host-title" title={hostName}>
          {hostName}
        </span>
        <div style={{ display: "flex", gap: 4 }}>
          <button
            type="button"
            className="wb-rail-btn"
            style={{ width: 26, height: 26 }}
            title={t("New session")}
            onClick={onNewSession}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="wb-rail-btn"
            style={{ width: 26, height: 26 }}
            title={t("Refresh")}
            onClick={onRefresh}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      <div className="wb-sidebar-filters">
        <div className="wb-search-wrap">
          <Search size={13} className="wb-search-icon" />
          <input
            type="search"
            className="wb-search"
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={t("Search sessions…")}
          />
        </div>

        <div className="wb-agent-pills">
          <button
            type="button"
            className={`wb-pill ${selectedSource === null ? "is-selected" : ""}`}
            onClick={() => onSelectSource(null)}
          >
            {t("All")}
          </button>
          {sources.map((src) => (
            <button
              key={src}
              type="button"
              className={`wb-pill is-icon ${selectedSource === src ? "is-selected" : ""}`}
              title={agentDisplayName(src)}
              onClick={() =>
                onSelectSource(selectedSource === src ? null : src)
              }
            >
              <HUDArtwork source={src} size={15} light={light} />
            </button>
          ))}
        </div>
      </div>

      <div className="wb-session-tree">
        {groups.length === 0 ? (
          <div className="wb-empty" style={{ padding: "28px 14px" }}>
            <span style={{ fontSize: 12 }}>{t("No sessions found")}</span>
          </div>
        ) : (
          groups.map((group) => {
            const isClosed = Boolean(collapsed[group.key]);
            return (
              <div className="wb-project-group" key={group.key}>
                <button
                  type="button"
                  className="wb-project-header"
                  onClick={() => toggleGroup(group.key)}
                >
                  {isClosed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <Folder size={13} />
                  <span className="wb-session-title">{group.label}</span>
                </button>

                {!isClosed &&
                  group.nodes.map((node) => {
                    const { session, children, waitingCount } = node;
                    const active = selectedSessionId === session.id;
                    return (
                      <div key={session.id}>
                        <button
                          type="button"
                          className={`wb-session-row ${active ? "is-selected" : ""}`}
                          onClick={() => onSelectSession(session)}
                        >
                          <HUDArtwork source={session.source} size={16} light={light} />
                          <span className="wb-session-title">
                            {session.title || session.id.slice(0, 12)}
                          </span>
                          {waitingCount > 0 ? (
                            <span className="wb-waiting-pill">
                              {waitingCount} {t("waiting")}
                            </span>
                          ) : session.state === "running" ? (
                            <span className="wb-live-dot" />
                          ) : null}
                        </button>

                        {children.map((child) => {
                          const childActive = selectedSessionId === child.id;
                          return (
                            <button
                              key={child.id}
                              type="button"
                              className={`wb-session-row is-child ${childActive ? "is-selected" : ""}`}
                              onClick={() => onSelectSession(child)}
                            >
                              <CornerDownRight size={12} />
                              <HUDArtwork source={child.source} size={14} light={light} />
                              <span className="wb-session-title">
                                {child.title || child.id.slice(0, 12)}
                              </span>
                              {child.state === "running" && (
                                <span className="wb-live-dot" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
              </div>
            );
          })
        )}

        {hasMore && (
          <button
            type="button"
            className="wb-btn-secondary"
            style={{ width: "100%", marginTop: 6 }}
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? t("Loading…") : t("Load more")}
          </button>
        )}
      </div>

      <div className="wb-sidebar-footer">
        <button
          type="button"
          className="wb-sidebar-settings-btn"
          onClick={onOpenSettings}
        >
          <Settings size={14} />
          <span>{t("Settings")}</span>
        </button>
      </div>
    </aside>
  );
}
