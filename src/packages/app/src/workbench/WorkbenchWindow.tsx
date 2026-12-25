import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
} from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { Toaster, toast } from "sonner";
import type {
  NativeMethod,
  RequestDecision,
  Session,
  SessionsQuery,
} from "@agent-hud/protocol";
import { systemTimeZone } from "@agent-hud/ui/format";
import { useFormat, useT } from "@agent-hud/ui/format-context";
import { useSessionDetail, useSessions } from "../lib/use-sessions";
import { SettingsWindow } from "../settings/SettingsWindow";
import { WindowCaption } from "../window-caption/WindowCaption";
import type { ComposerPrefs } from "./ComposerBar";
import { ConversationPane } from "./ConversationPane";
import {
  extractQuotaBadges,
  extractWorkbenchInsights,
  groupSessionsByProject,
} from "./extract";
import { workbenchTranslator } from "./i18n";
import { PaneDivider, usePaneSize } from "./PaneDivider";
import { InspectorPane } from "./InspectorPane";
import { NewSessionModal } from "./NewSessionModal";
import { SessionSidebar, type ProjectSortMode } from "./SessionSidebar";
import { useWorkbenchHost } from "./useWorkbenchHost";
import { useWorkbenchWindowState } from "./useWorkbenchWindowState";

type SettingsWindowProps = ComponentProps<typeof SettingsWindow>;

const DRAFTS_STORAGE_KEY = "agent-hud:workbench:drafts:v1";
const PROJECT_SORT_STORAGE_KEY = "agent-hud:workbench:project-sort:v1";
const PROJECT_ORDER_STORAGE_KEY = "agent-hud:workbench:project-order:v1";

function loadProjectSortMode(): ProjectSortMode {
  try {
    const val = window.localStorage.getItem(PROJECT_SORT_STORAGE_KEY);
    if (val === "name" || val === "custom" || val === "recent") return val;
  } catch {
    // ignore
  }
  return "recent";
}

function loadProjectOrder(): string[] {
  try {
    const raw = window.localStorage.getItem(PROJECT_ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function loadStoredDrafts(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.length > 0) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

function saveStoredDrafts(drafts: Record<string, string>) {
  try {
    const compact: Record<string, string> = {};
    for (const [key, value] of Object.entries(drafts)) {
      if (value.length > 0) compact[key] = value;
    }
    if (Object.keys(compact).length === 0) {
      window.localStorage.removeItem(DRAFTS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(compact));
    }
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

export function WorkbenchWindow({
  act,
  windowActive,
  ...settingsProps
}: SettingsWindowProps & {
  act: (
    method: NativeMethod,
    params?: Record<string, unknown>,
  ) => Promise<unknown>;
  windowActive: boolean;
}) {
  const { snapshot, theme, refresh } = settingsProps;
  const light = theme === "light";
  const baseT = useT();
  const { language } = useFormat();
  const t = useMemo(
    () => workbenchTranslator(language, baseT),
    [language, baseT],
  );

  const {
    viewMode,
    setViewMode,
    settingsPage,
    setSettingsPage,
    sidebarOpen,
    winWidth,
    setSidebarOpen,
  } = useWorkbenchWindowState();
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const space = Math.max(470, winWidth - 440);
  const left = usePaneSize("left", 210, Math.min(480, space - (inspectorOpen ? 260 : 0)));
  const right = usePaneSize("right", 260, Math.min(680, space - (sidebarOpen ? left.width : 0)));
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newModalPreset, setNewModalPreset] = useState<{ folder?: string; client?: string } | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fullHistoryIds, setFullHistoryIds] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>(loadStoredDrafts);
  const [composerPrefs, setComposerPrefs] = useState<Record<string, ComposerPrefs>>({});
  const [attachedImages, setAttachedImages] = useState<Record<string, import("./types").AttachedImage[]>>({});
  const [hiddenSessionIds, setHiddenSessionIds] = useState<Record<string, boolean>>({});
  const [projectSortMode, setProjectSortMode] = useState<ProjectSortMode>(loadProjectSortMode);
  const [projectOrder, setProjectOrder] = useState<string[]>(loadProjectOrder);

  const handleChangeProjectSortMode = useCallback((mode: ProjectSortMode) => {
    setProjectSortMode(mode);
    try {
      window.localStorage.setItem(PROJECT_SORT_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  const handleDraftChange = useCallback((sessionKey: string, value: string) => {
    setDrafts((prev) => {
      const next = { ...prev };
      if (value.length > 0) next[sessionKey] = value;
      else delete next[sessionKey];
      saveStoredDrafts(next);
      return next;
    });
  }, []);

  const handleComposerPrefsChange = useCallback(
    (sessionKey: string, nextPrefs: ComposerPrefs) => {
      setComposerPrefs((prev) => ({ ...prev, [sessionKey]: nextPrefs }));
    },
    [],
  );

  const wbActive = windowActive && viewMode !== "settings";
  const revision = snapshot?.sessionsRevision ?? 0;
  const timeZone = useMemo(systemTimeZone, []);

  const listQuery = useMemo<Omit<SessionsQuery, "offset" | "limit">>(
    () => ({
      scope: "recent",
      rootsOnly: false,
      ...(sourceFilter ? { source: sourceFilter } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
      timeZone,
    }),
    [sourceFilter, search, timeZone],
  );

  const list = useSessions(listQuery, revision, wbActive, act);

  const mergedSessions = useMemo(() => {
    const map = new Map<string, Session>();
    for (const s of list.page?.items ?? []) {
      if (!hiddenSessionIds[s.id]) map.set(s.id, s);
    }
    for (const s of snapshot?.sessions ?? []) {
      if (hiddenSessionIds[s.id]) continue;
      if (sourceFilter && s.source !== sourceFilter) continue;
      if (
        search.trim() &&
        !(s.title || "").toLowerCase().includes(search.trim().toLowerCase()) &&
        !(s.project || "").toLowerCase().includes(search.trim().toLowerCase())
      ) {
        continue;
      }
      if (!map.has(s.id)) map.set(s.id, s);
    }
    return Array.from(map.values()).sort((a, b) =>
      (b.lastMessageAt || b.updatedAt || "").localeCompare(
        a.lastMessageAt || a.updatedAt || "",
      ),
    );
  }, [list.page?.items, snapshot?.sessions, sourceFilter, search, hiddenSessionIds]);

  const approvals = snapshot?.approvals ?? [];
  const rawGroups = useMemo(
    () => groupSessionsByProject(mergedSessions, approvals, t("No project")),
    [mergedSessions, approvals, t],
  );
  const groups = useMemo(() => {
    if (projectSortMode === "recent") return rawGroups;
    const copy = [...rawGroups];
    if (projectSortMode === "name") {
      return copy.sort((a, b) => {
        if (a.key === "__no_project__") return 1;
        if (b.key === "__no_project__") return -1;
        return a.label.localeCompare(b.label);
      });
    }
    const orderIndex = new Map(projectOrder.map((k, idx) => [k, idx]));
    return copy.sort((a, b) => {
      if (a.key === "__no_project__") return 1;
      if (b.key === "__no_project__") return -1;
      const ai = orderIndex.get(a.key);
      const bi = orderIndex.get(b.key);
      if (ai != null && bi != null) return ai - bi;
      if (ai != null) return -1;
      if (bi != null) return 1;
      return b.latestAt.localeCompare(a.latestAt);
    });
  }, [rawGroups, projectSortMode, projectOrder]);

  const handleReorderProjects = useCallback(
    (fromKey: string, toKey: string) => {
      const keys = groups
        .map((g) => g.key)
        .filter((k) => k !== "__no_project__");
      const fromIdx = keys.indexOf(fromKey);
      const toIdx = keys.indexOf(toKey);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
      const next = [...keys];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      setProjectOrder(next);
      setProjectSortMode("custom");
      try {
        window.localStorage.setItem(PROJECT_ORDER_STORAGE_KEY, JSON.stringify(next));
        window.localStorage.setItem(PROJECT_SORT_STORAGE_KEY, "custom");
      } catch {
        // ignore
      }
    },
    [groups],
  );

  const handleArchiveSession = useCallback(
    async (session: Session) => {
      setHiddenSessionIds((prev) => ({ ...prev, [session.id]: true }));
      try {
        await act("session_action", {
          action: "archive",
          sessions: [{ source: session.source, id: session.id }],
          hereOnly: true,
        });
        toast.success(t("Session archived"), {
          action: {
            label: t("Undo"),
            onClick: () => {
              setHiddenSessionIds((prev) => {
                const next = { ...prev };
                delete next[session.id];
                return next;
              });
              void act("session_action", {
                action: "restore",
                sessions: [{ source: session.source, id: session.id }],
              }).then(() => {
                toast.success(t("Session restored"));
                void refresh();
                list.retry();
              });
            },
          },
        });
        void refresh();
        list.retry();
      } catch (failure) {
        setHiddenSessionIds((prev) => {
          const next = { ...prev };
          delete next[session.id];
          return next;
        });
        toast.error(String(failure));
      }
    },
    [act, list, refresh, t],
  );

  useEffect(() => {
    if (selectedId && mergedSessions.some((s) => s.id === selectedId)) return;
    const first = groups[0]?.nodes[0]?.session;
    if (first) setSelectedId(first.id);
  }, [selectedId, mergedSessions, groups]);

  const selectedSession = useMemo(
    () => mergedSessions.find((s) => s.id === selectedId) ?? null,
    [mergedSessions, selectedId],
  );
  const host = useWorkbenchHost(wbActive, revision, selectedId, selectedSession?.source ?? null);
  const currentSessionKey = selectedSession ? `${selectedSession.source}:${selectedSession.id}` : "";

  const useTail = selectedSession ? !fullHistoryIds[selectedSession.id] : true;
  const detailState = useSessionDetail(
    selectedSession?.id ?? null,
    selectedSession,
    wbActive,
    act,
    null,
    snapshot?.archived?.revision,
    useTail,
  );

  const sessionApprovals = useMemo(() => {
    if (!selectedSession) return [];
    const childIds = new Set(
      (detailState.detail?.children ?? []).map((c) => c.id),
    );
    return approvals.filter(
      (a) =>
        !a.answered &&
        (a.sessionId === selectedSession.id ||
          (a.sessionId != null && childIds.has(a.sessionId))),
    );
  }, [approvals, selectedSession, detailState.detail?.children]);

  const insights = useMemo(
    () =>
      extractWorkbenchInsights(
        detailState.detail,
        sessionApprovals,
        host.exchanges,
        mergedSessions,
      ),
    [detailState.detail, sessionApprovals, host.exchanges, mergedSessions],
  );

  const sources = useMemo(() => {
    const set = new Set<string>();
    for (const src of list.page?.sources ?? []) set.add(src);
    for (const s of snapshot?.sessions ?? []) set.add(s.source);
    return Array.from(set);
  }, [list.page?.sources, snapshot?.sessions]);

  const quotas = useMemo(() => extractQuotaBadges(snapshot, language), [snapshot, language]);

  const handleAnswerApproval = async (
    id: string,
    decision: RequestDecision,
  ) => {
    try {
      await act("answer_request", { id, decision });
      toast.success(t("Response sent"));
    } catch (failure) {
      toast.error(String(failure));
    }
  };

  const openLink = (url: string) =>
    void act("open_link", { url }).catch((err) =>
      toast.error(`无法打开链接：${String(err)}`),
    );

  const openNewModal = (preset?: { folder?: string; client?: string }) => {
    host.reloadTargetsAndModels(false);
    setNewModalPreset(preset ?? (selectedSession ? { folder: selectedSession.cwd || selectedSession.project || undefined, client: selectedSession.source } : null));
    setNewModalOpen(true);
  };

  const findTarget = (s: Session | null) =>
    s
      ? (host.targets.sessions.find(
          (r) => r.id === s.id && r.client === s.source,
        ) ?? null)
      : null;

  if (viewMode === "settings") {
    return (
      <SettingsWindow
        {...settingsProps}
        initialPage={settingsPage}
        onBackToWorkbench={() => {
          setSettingsPage(null);
          setViewMode("workbench");
        }}
      />
    );
  }

  return (
    <div className="wb-shell" data-theme={theme} style={{
      "--wb-left-width": left.width + "px",
      "--wb-right-width": right.width + "px",
    } as React.CSSProperties}>
      <WindowCaption />
      {sidebarOpen && (
        <SessionSidebar
          light={light}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onOpenStatistics={() => {
            if (isTauri()) void invoke("open_statistics", {});
          }}
          onToggleLanguage={() =>
            void act("set_setting", {
              key: "language",
              value: language.startsWith("zh") ? "en" : "zh-Hans",
            })
          }
          onToggleTheme={() =>
            void act("set_setting", {
              key: "appearance",
              value: light ? "dark" : "light",
            })
          }
          sources={sources}
          selectedSource={sourceFilter}
          onSelectSource={setSourceFilter}
          search={search}
          onSearch={setSearch}
          groups={groups}
          selectedSessionId={selectedSession?.id ?? null}
          onSelectSession={(s) => setSelectedId(s.id)}
          onArchiveSession={(s) => void handleArchiveSession(s)}
          projectSortMode={projectSortMode}
          onChangeProjectSortMode={handleChangeProjectSortMode}
          onReorderProjects={handleReorderProjects}
          onNewSession={openNewModal}
          onNewSessionInProject={(group) => openNewModal({ folder: group.folder, client: group.defaultSource })}
          onOpenSettings={() => setViewMode("settings")}
          hasMore={list.page?.nextOffset != null}
          loadingMore={list.loadingMore}
          onLoadMore={() => void list.loadMore()}
          t={t}
        />
      )}

      {sidebarOpen && <PaneDivider pane={left} label={t("Resize sidebar")} />}
      <ConversationPane
        light={light}
        session={selectedSession}
        detail={detailState.detail}
        loading={detailState.loading}
        error={detailState.error}
        approvals={sessionApprovals}
        targetInfo={findTarget(selectedSession)}
        modelsLoading={host.modelsLoading}
        modelRow={
          selectedSession
            ? (host.modelsByClient[selectedSession.source] ?? null)
            : null
        }
        quotas={quotas}
        selectedSource={sourceFilter}
        onSelectSource={setSourceFilter}
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((v) => !v)}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onSelectSession={(s) => setSelectedId(s.id)}
        onOpenNativeSession={(id) => {
          void act("open_session", { id }).catch((err) =>
            toast.error(String(err)),
          );
        }}
        onOpenLink={openLink}
        onNewSession={openNewModal}
        onLoadMoreMessages={() => void detailState.loadMessages()}
        onLoadEarlierMessages={() => {
          if (!selectedSession) return;
          setFullHistoryIds((prev) => ({ ...prev, [selectedSession.id]: true }));
        }}
        loadingMessages={detailState.loadingMessages}
        onAnswerApproval={handleAnswerApproval}
        draft={
          selectedSession
            ? (drafts[`${selectedSession.source}:${selectedSession.id}`] ?? "")
            : ""
        }
        onDraftChange={handleDraftChange}
        composerPrefs={
          selectedSession
            ? composerPrefs[`${selectedSession.source}:${selectedSession.id}`]
            : undefined
        }
        onComposerPrefsChange={handleComposerPrefsChange}
        saveImage={host.saveImage}
        attachedImages={currentSessionKey ? (attachedImages[currentSessionKey] ?? []) : []}
        onAttachedImagesChange={(update) => {
          if (currentSessionKey) setAttachedImages((prev) => ({
            ...prev, [currentSessionKey]: update(prev[currentSessionKey] ?? []),
          }));
        }}
        onSend={async (opts) => {
          if (!selectedSession) return false;
          const ok = await host.sendToSession(
            selectedSession.source,
            selectedSession.id,
            opts,
          );
          if (ok) void detailState.retry();
          return ok;
        }}
        t={t}
      />

      {inspectorOpen && <PaneDivider pane={right} label={t("Resize file panel")} />}
      {inspectorOpen && (
        <InspectorPane
          projectRoot={selectedSession?.cwd || selectedSession?.project || findTarget(selectedSession)?.folder || null}
          light={light}
          timeline={insights.timeline}
          tasks={insights.tasks}
          changes={insights.changes}
          files={insights.files}
          onSelectSessionId={(id) => setSelectedId(id)}
          onClose={() => setInspectorOpen(false)}
          t={t}
        />
      )}

      {newModalOpen && (
        <NewSessionModal
          starts={host.targets.starts}
          modelsByClient={host.modelsByClient}
          onClose={() => setNewModalOpen(false)}
          onStart={async (opts) => {
            const sid = await host.startSession(opts);
            if (sid == null) return false;
            if (sid) {
              setSelectedId(sid);
              handleComposerPrefsChange(`${opts.client}:${sid}`, {
                model: "", effort: "", startedModel: opts.model, startedEffort: opts.reasoningEffort,
              });
            }
            void refresh();
            list.retry();
            return true;
          }}
          t={t}
          initialFolder={newModalPreset?.folder}
          initialClient={newModalPreset?.client}
        />
      )}

      <Toaster theme={theme} position="bottom-right" />
    </div>
  );
}
