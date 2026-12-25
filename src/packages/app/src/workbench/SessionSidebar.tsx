import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  Folder,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Trash2,
  BarChart3,
  Languages,
  Moon,
  Sun,
} from "lucide-react";
import { HUDArtwork } from "@agent-hud/hud/HUDArtwork";
import type { Session } from "@agent-hud/protocol";
import { agentDisplayName } from "./extract";
import type { ProjectSessionGroup } from "./types";

export type ProjectSortMode = "recent" | "name" | "custom";

export function SessionSidebar({
  light,
  onToggleSidebar,
  onOpenStatistics,
  onToggleLanguage,
  onToggleTheme,
  sources,
  selectedSource,
  onSelectSource,
  search,
  onSearch,
  groups,
  selectedSessionId,
  onSelectSession,
  onArchiveSession,
  projectSortMode,
  onChangeProjectSortMode,
  onReorderProjects,
  onNewSession,
  onNewSessionInProject,
  onOpenSettings,
  hasMore,
  loadingMore,
  onLoadMore,
  t,
}: {
  light: boolean;
  onToggleSidebar: () => void;
  onOpenStatistics: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  sources: string[];
  selectedSource: string | null;
  onSelectSource: (source: string | null) => void;
  search: string;
  onSearch: (query: string) => void;
  groups: ProjectSessionGroup[];
  selectedSessionId: string | null;
  onSelectSession: (session: Session) => void;
  onArchiveSession: (session: Session) => void;
  projectSortMode: ProjectSortMode;
  onChangeProjectSortMode: (mode: ProjectSortMode) => void;
  onReorderProjects: (fromKey: string, toKey: string) => void;
  onNewSession: () => void;
  onNewSessionInProject?: (group: ProjectSessionGroup) => void;
  onOpenSettings: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  t: (key: string, params?: Record<string, unknown>) => string;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const toggleGroup = (key: string) =>
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  const cycleSort = () => {
    const order: ProjectSortMode[] = ["recent", "name", "custom"];
    const next = order[(order.indexOf(projectSortMode) + 1) % order.length];
    onChangeProjectSortMode(next);
  };
  const sortLabel =
    projectSortMode === "name"
      ? t("Name A–Z")
      : projectSortMode === "custom"
        ? t("Custom order")
        : t("Recent activity");

  return (
    <aside className="wb-sidebar">
      <div className="wb-sidebar-header" data-tauri-drag-region>
        <button type="button" className="wb-rail-btn" title={t("Toggle sidebar")} onClick={onToggleSidebar}>
          <PanelLeft size={16} />
        </button>
      </div>
      <div className="wb-sidebar-actions">
        <button type="button" className="wb-sidebar-new-btn" onClick={onNewSession}>
          <Plus size={15} /> <span>{t("New session")}</span>
        </button>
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

        <div className="wb-agent-pills-row">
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
          <button
            type="button"
            className={`wb-sort-btn ${projectSortMode !== "recent" ? "is-active" : ""}`}
            title={`${t("Sort projects")}: ${sortLabel}`}
            onClick={cycleSort}
          >
            <ArrowUpDown size={12} />
          </button>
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
            const canMove = group.key !== "__no_project__";
            const movableGroups = groups.filter((g) => g.key !== "__no_project__");
            const movableIdx = movableGroups.findIndex((g) => g.key === group.key);
            return (
              <div
                className={`wb-project-group ${dragOverKey === group.key ? "is-drag-over" : ""}`}
                key={group.key}
                draggable={canMove}
                onDragStart={() => canMove && setDragKey(group.key)}
                onDragOver={(event) => {
                  if (!canMove || !dragKey || dragKey === group.key) return;
                  event.preventDefault();
                  setDragOverKey(group.key);
                }}
                onDragLeave={() => {
                  if (dragOverKey === group.key) setDragOverKey(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (canMove && dragKey && dragKey !== group.key) {
                    onReorderProjects(dragKey, group.key);
                  }
                  setDragKey(null);
                  setDragOverKey(null);
                }}
                onDragEnd={() => {
                  setDragKey(null);
                  setDragOverKey(null);
                }}
              >
                <div className="wb-project-header-wrap">
                  <button
                    type="button"
                    className="wb-project-header"
                    onClick={() => toggleGroup(group.key)}
                  >
                    {isClosed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    <Folder size={13} />
                    <span className="wb-session-title">{group.label}</span>
                  </button>
                  {(canMove || onNewSessionInProject) && (
                    <div className="wb-project-controls">
                      {onNewSessionInProject && canMove && (
                        <button
                          type="button"
                          className="wb-mini-action wb-project-add-btn"
                          title={t("New session in this project")}
                          onClick={(event) => {
                            event.stopPropagation();
                            onNewSessionInProject(group);
                          }}
                        >
                          <Plus size={12} />
                        </button>
                      )}
                      {canMove && movableGroups.length > 1 && movableIdx > 0 && (
                        <button
                          type="button"
                          className="wb-mini-action"
                          title={t("Move up")}
                          onClick={(event) => {
                            event.stopPropagation();
                            onReorderProjects(group.key, movableGroups[movableIdx - 1].key);
                          }}
                        >
                          <ArrowUp size={11} />
                        </button>
                      )}
                      {canMove && movableGroups.length > 1 && movableIdx < movableGroups.length - 1 && (
                        <button
                          type="button"
                          className="wb-mini-action"
                          title={t("Move down")}
                          onClick={(event) => {
                            event.stopPropagation();
                            onReorderProjects(group.key, movableGroups[movableIdx + 1].key);
                          }}
                        >
                          <ArrowDown size={11} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {!isClosed &&
                  group.nodes.map((node) => {
                    const { session, children, waitingCount } = node;
                    const active = selectedSessionId === session.id;
                    return (
                      <div key={session.id}>
                        <div className="wb-session-row-wrap">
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
                          <button
                            type="button"
                            className="wb-session-delete-btn"
                            title={t("Archive session")}
                            onClick={(event) => {
                              event.stopPropagation();
                              onArchiveSession(session);
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>

                        {children.map((child) => {
                          const childActive = selectedSessionId === child.id;
                          return (
                            <div className="wb-session-row-wrap" key={child.id}>
                              <button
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
                              <button
                                type="button"
                                className="wb-session-delete-btn"
                                title={t("Archive session")}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  onArchiveSession(child);
                                }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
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
        <div className="wb-sidebar-footer-row">
          <button type="button" className="wb-sidebar-settings-btn" onClick={onOpenSettings}><Settings size={14} /><span>{t("Settings")}</span></button>
          <div className="wb-sidebar-utility">
            <button type="button" className="wb-rail-btn" title={t("Statistics")} onClick={onOpenStatistics}><BarChart3 size={15} /></button>
            <button type="button" className="wb-rail-btn" title={t("Switch language")} onClick={onToggleLanguage}><Languages size={15} /></button>
            <button type="button" className="wb-rail-btn" title={t("Switch appearance")} onClick={onToggleTheme}>{light ? <Moon size={15} /> : <Sun size={15} />}</button>
          </div>
        </div>
      </div>
    </aside>
  );
}
