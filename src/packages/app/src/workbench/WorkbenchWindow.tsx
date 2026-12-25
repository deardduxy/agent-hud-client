import {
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
import { ConversationPane } from "./ConversationPane";
import {
  extractQuotaBadges,
  extractWorkbenchInsights,
  groupSessionsByProject,
} from "./extract";
import { workbenchTranslator } from "./i18n";
import { IconRail } from "./IconRail";
import { InspectorPane } from "./InspectorPane";
import { NewSessionModal } from "./NewSessionModal";
import { SessionSidebar } from "./SessionSidebar";
import { useWorkbenchHost } from "./useWorkbenchHost";
import { useWorkbenchWindowState } from "./useWorkbenchWindowState";

type SettingsWindowProps = ComponentProps<typeof SettingsWindow>;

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
    setSidebarOpen,
  } = useWorkbenchWindowState();
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fullHistoryIds, setFullHistoryIds] = useState<Record<string, boolean>>({});

  const wbActive = windowActive && viewMode !== "settings";
  const revision = snapshot?.sessionsRevision ?? 0;
  const timeZone = useMemo(systemTimeZone, []);

  const selectedSource =
    snapshot?.sessions.find((s) => s.id === selectedId)?.source ?? null;
  const host = useWorkbenchHost(wbActive, revision, selectedId, selectedSource);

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
    for (const s of list.page?.items ?? []) map.set(s.id, s);
    for (const s of snapshot?.sessions ?? []) {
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
  }, [list.page?.items, snapshot?.sessions, sourceFilter, search]);

  const approvals = snapshot?.approvals ?? [];
  const groups = useMemo(
    () => groupSessionsByProject(mergedSessions, approvals, t("No project")),
    [mergedSessions, approvals, t],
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
      ),
    [detailState.detail, sessionApprovals, host.exchanges],
  );

  const sources = useMemo(() => {
    const set = new Set<string>();
    for (const src of list.page?.sources ?? []) set.add(src);
    for (const s of snapshot?.sessions ?? []) set.add(s.source);
    return Array.from(set);
  }, [list.page?.sources, snapshot?.sessions]);

  const quotas = useMemo(() => extractQuotaBadges(snapshot), [snapshot]);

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

  const openNewModal = () => {
    host.reloadTargetsAndModels(false);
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
    <div className="wb-shell" data-theme={theme}>
      <WindowCaption />
      <IconRail
        light={light}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onNewSession={openNewModal}
        quotas={quotas}
        selectedSource={sourceFilter}
        onSelectSource={setSourceFilter}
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
        onOpenSettings={() => setViewMode("settings")}
        t={t}
      />

      {sidebarOpen && (
        <SessionSidebar
          hostName={host.hostName}
          light={light}
          sources={sources}
          selectedSource={sourceFilter}
          onSelectSource={setSourceFilter}
          search={search}
          onSearch={setSearch}
          groups={groups}
          selectedSessionId={selectedSession?.id ?? null}
          onSelectSession={(s) => setSelectedId(s.id)}
          onNewSession={openNewModal}
          onOpenSettings={() => setViewMode("settings")}
          hasMore={list.page?.nextOffset != null}
          loadingMore={list.loadingMore}
          onLoadMore={() => void list.loadMore()}
          onRefresh={() => {
            void refresh();
            list.retry();
            host.reloadTargetsAndModels(true);
          }}
          t={t}
        />
      )}

      <ConversationPane
        light={light}
        session={selectedSession}
        detail={detailState.detail}
        loading={detailState.loading}
        error={detailState.error}
        approvals={sessionApprovals}
        targetInfo={findTarget(selectedSession)}
        modelRow={
          selectedSession
            ? (host.modelsByClient[selectedSession.source] ?? null)
            : null
        }
        inspectorOpen={inspectorOpen}
        onToggleInspector={() => setInspectorOpen((v) => !v)}
        onSelectSession={(s) => setSelectedId(s.id)}
        onOpenNativeSession={(id) => {
          void act("open_session", { id }).catch((err) =>
            toast.error(String(err)),
          );
        }}
        onOpenStatistics={(sessionId) => {
          if (isTauri()) void invoke("open_statistics", { sessionId });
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

      {inspectorOpen && (
        <InspectorPane
          light={light}
          timeline={insights.timeline}
          tasks={insights.tasks}
          changes={insights.changes}
          files={insights.files}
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
            if (sid) setSelectedId(sid);
            void refresh();
            list.retry();
            return true;
          }}
          t={t}
        />
      )}

      <Toaster theme={theme} position="bottom-right" />
    </div>
  );
}
