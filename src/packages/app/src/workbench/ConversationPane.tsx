import { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GitBranch,
  PanelRight,
  Plus,
} from "lucide-react";
import { HUDArtwork } from "@agent-hud/hud/HUDArtwork";
import type {
  Approval,
  RequestDecision,
  Session,
  SessionDetail,
} from "@agent-hud/protocol";
import { ApprovalCard } from "./ApprovalCard";
import { buildConversationBlocks } from "./blocks";
import { ComposerBar } from "./ComposerBar";
import {
  agentDisplayName,
  formatShortTime,
  shortProjectName,
} from "./extract";
import { MarkdownContent } from "./MarkdownContent";
import type { ClientModelsRow, ReachableSessionTarget } from "./types";

export function ConversationPane({
  light,
  session,
  detail,
  loading,
  error,
  approvals,
  targetInfo,
  modelRow,
  inspectorOpen,
  onToggleInspector,
  onSelectSession,
  onOpenNativeSession,
  onOpenStatistics,
  onOpenLink,
  onNewSession,
  onLoadMoreMessages,
  onLoadEarlierMessages,
  loadingMessages,
  onAnswerApproval,
  onSend,
  t,
}: {
  light: boolean;
  session: Session | null;
  detail: SessionDetail | null;
  loading: boolean;
  error: string | null;
  approvals: Approval[];
  targetInfo: ReachableSessionTarget | null;
  modelRow: ClientModelsRow | null;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onSelectSession: (session: Session) => void;
  onOpenNativeSession: (id: string) => void;
  onOpenStatistics: (sessionId: string) => void;
  onOpenLink: (url: string) => void;
  onNewSession: () => void;
  onLoadMoreMessages: () => void;
  onLoadEarlierMessages?: () => void;
  loadingMessages: boolean;
  onAnswerApproval: (id: string, decision: RequestDecision) => Promise<void>;
  onSend: (opts: {
    text: string;
    model?: string;
    reasoningEffort?: string;
    permission?: string;
  }) => Promise<boolean>;
  t: (key: string, params?: Record<string, unknown>) => string;
}) {
  const [showSubagents, setShowSubagents] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>(
    {},
  );
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const pinnedSessionRef = useRef<string | null>(null);

  useEffect(() => {
    setShowSubagents(false);
    pinnedSessionRef.current = null;
  }, [session?.id]);

  const blocks = useMemo(
    () => buildConversationBlocks(detail?.messages ?? []),
    [detail?.messages],
  );

  // Jump straight to the newest message once a session's messages render, and
  // keep following new messages if the user is already near the bottom.
  useEffect(() => {
    const el = messagesRef.current;
    if (!el || !session || loading) return;
    if (pinnedSessionRef.current !== session.id) {
      if (detail?.session.id === session.id) {
        pinnedSessionRef.current = session.id;
        el.scrollTop = el.scrollHeight;
      }
      return;
    }
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distance < 160) {
      el.scrollTop = el.scrollHeight;
    }
  }, [session?.id, detail?.session.id, loading, blocks.length, approvals.length]);

  if (!session) {
    return (
      <main className="wb-main">
        <div className="wb-main-header" data-tauri-drag-region>
          <span className="wb-main-title">Agent HUD</span>
          <div className="wb-header-actions">
            <button
              type="button"
              className="wb-btn-secondary"
              onClick={onNewSession}
            >
              <Plus size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
              {t("New session")}
            </button>
          </div>
        </div>
        <div className="wb-empty">
          <div style={{ fontSize: 15, fontWeight: 600, color: "var(--wb-text)" }}>
            {t("Select a session to open")}
          </div>
          <div style={{ fontSize: 12.5, maxWidth: 340 }}>
            {t(
              "Pick any conversation on the left to inspect messages, approve tool calls, or send a follow-up.",
            )}
          </div>
          <button
            type="button"
            className="wb-btn-allow"
            style={{ marginTop: 4 }}
            onClick={onNewSession}
          >
            <Plus size={14} /> {t("New session")}
          </button>
        </div>
      </main>
    );
  }

  const project = shortProjectName(session.project, session.cwd);
  const children = detail?.children ?? [];
  const pendingApprovals = approvals.filter((a) => !a.answered);

  return (
    <main className="wb-main">
      <header className="wb-main-header" data-tauri-drag-region>
        <div className="wb-main-title-wrap">
          <HUDArtwork source={session.source} size={22} light={light} />
          <div style={{ minWidth: 0 }}>
            <div className="wb-main-title">
              {session.title || session.id.slice(0, 12)}
            </div>
            <div className="wb-main-subtitle">
              {agentDisplayName(session.source)}
              {project ? ` · ${project}` : ""}
              {session.modelName || session.model
                ? ` · ${session.modelName || session.model}`
                : ""}
            </div>
          </div>
        </div>

        <div className="wb-header-actions">
          {pendingApprovals.length > 0 && (
            <span className="wb-status-badge is-warning">
              {t("Needs approval")}
            </span>
          )}
          {pendingApprovals.length === 0 && session.state === "running" && (
            <span className="wb-status-badge is-running">{t("Running")}</span>
          )}
          <button
            type="button"
            className="wb-rail-btn"
            style={{ width: 28, height: 28 }}
            title={t("Return to session")}
            onClick={() => onOpenNativeSession(session.id)}
          >
            <ExternalLink size={14} />
          </button>
          <button
            type="button"
            className="wb-rail-btn"
            style={{ width: 28, height: 28 }}
            title={t("Statistics")}
            onClick={() => onOpenStatistics(session.id)}
          >
            <BarChart2 size={15} />
          </button>
          <button
            type="button"
            className={`wb-rail-btn ${inspectorOpen ? "is-active" : ""}`}
            style={{ width: 28, height: 28 }}
            title={t("Toggle timeline")}
            onClick={onToggleInspector}
          >
            <PanelRight size={15} />
          </button>
        </div>
      </header>

      {children.length > 0 && (
        <div>
          <button
            type="button"
            className="wb-subagents-bar"
            onClick={() => setShowSubagents((v) => !v)}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <GitBranch size={13} />
              <span>
                {t("Sub-agents")} {children.length}
              </span>
            </span>
            {showSubagents ? (
              <ChevronDown size={14} />
            ) : (
              <ChevronRight size={14} />
            )}
          </button>
          {showSubagents && (
            <div
              style={{
                padding: "6px 14px",
                borderBottom: "1px solid var(--wb-border)",
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
              }}
            >
              {children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  className="wb-pill"
                  onClick={() => onSelectSession(child)}
                >
                  <HUDArtwork source={child.source} size={13} light={light} />
                  <span style={{ marginLeft: 5 }}>
                    {child.title || child.id.slice(0, 10)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="wb-messages" ref={messagesRef}>
        {(detail?.messagesTruncatedBefore || detail?.messagesTrimmedByLimit) && (
          <div style={{ alignSelf: "center", display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "var(--wb-text-muted)", padding: "3px 10px", borderRadius: 999, background: "var(--wb-surface)" }}>
            <span>{t("Showing latest messages")}</span>
            {onLoadEarlierMessages && (
              <button
                type="button"
                className="wb-btn-secondary"
                style={{ height: 22, padding: "0 8px", fontSize: 11 }}
                disabled={loading}
                onClick={onLoadEarlierMessages}
              >
                加载早期消息
              </button>
            )}
          </div>
        )}

        {loading && blocks.length === 0 && (
          <div className="wb-empty">
            <span>{t("Loading conversation…")}</span>
          </div>
        )}

        {error && (
          <div style={{ color: "var(--wb-red)", fontSize: 12 }}>{error}</div>
        )}

        {!loading && blocks.length === 0 && pendingApprovals.length === 0 && (
          <div className="wb-empty">
            <span>
              {detail?.messageNotice ||
                t("No transcript messages recorded for this session yet.")}
            </span>
          </div>
        )}

        {blocks.map((block) => {
          if (block.kind === "user") {
            return (
              <div className="wb-msg-user-row" key={block.id}>
                <div className="wb-msg-user-bubble">{block.text}</div>
              </div>
            );
          }

          if (block.kind === "thinking") {
            const open = Boolean(expandedTools[block.id]);
            return (
              <div key={block.id} style={{ display: "grid", gap: 6 }}>
                <button
                  type="button"
                  className="wb-tool-summary"
                  onClick={() =>
                    setExpandedTools((prev) => ({
                      ...prev,
                      [block.id]: !prev[block.id],
                    }))
                  }
                >
                  <span>{t("Thinking")}</span>
                  {open ? (
                    <ChevronDown size={13} />
                  ) : (
                    <ChevronRight size={13} />
                  )}
                </button>
                {open && (
                  <div
                    className="wb-code-box"
                    style={{
                      fontFamily: "inherit",
                      color: "var(--wb-text-secondary)",
                    }}
                  >
                    {block.text}
                  </div>
                )}
              </div>
            );
          }

          if (block.kind === "tools" && block.tools) {
            const edits = block.tools.filter((x) => x.category === "edit").length;
            const cmds = block.tools.filter((x) => x.category === "command").length;
            const reads = block.tools.filter((x) => x.category === "read").length;
            const others = block.tools.length - edits - cmds - reads;
            const added = block.tools.reduce((s, x) => s + x.added, 0);
            const removed = block.tools.reduce((s, x) => s + x.removed, 0);
            const parts: string[] = [];
            if (edits) parts.push(`${edits} edits`);
            if (cmds) parts.push(`${cmds} commands`);
            if (reads) parts.push(`${reads} reads`);
            if (others) parts.push(`${others} tools`);
            const open = Boolean(expandedTools[block.id]);

            return (
              <div key={block.id} style={{ display: "grid", gap: 6 }}>
                <button
                  type="button"
                  className="wb-tool-summary"
                  onClick={() =>
                    setExpandedTools((prev) => ({
                      ...prev,
                      [block.id]: !prev[block.id],
                    }))
                  }
                >
                  <span>{parts.join(" · ")}</span>
                  {added > 0 && <span className="wb-diff-add">+{added}</span>}
                  {removed > 0 && (
                    <span className="wb-diff-del">-{removed}</span>
                  )}
                  {open ? (
                    <ChevronDown size={13} />
                  ) : (
                    <ChevronRight size={13} />
                  )}
                </button>
                {open && (
                  <div className="wb-code-box">
                    {block.tools.map((item) => (
                      <div key={item.id} style={{ marginBottom: 4 }}>
                        <strong>{item.name}</strong>
                        {item.target ? `: ${item.target}` : ""}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className="wb-msg-agent" key={block.id}>
              <div className="wb-msg-agent-meta">
                <HUDArtwork source={session.source} size={15} light={light} />
                <span>{formatShortTime(block.timestamp)}</span>
              </div>
              <div className="wb-msg-agent-body">
                <MarkdownContent
                  text={block.text ?? ""}
                  onOpenLink={onOpenLink}
                />
              </div>
            </div>
          );
        })}

        {!detail?.messagesTruncatedBefore &&
          detail?.nextMessageCursor != null &&
          !detail?.messagesComplete && (
            <button
              type="button"
              className="wb-btn-secondary"
              style={{ alignSelf: "center" }}
              disabled={loadingMessages}
              onClick={onLoadMoreMessages}
            >
              {loadingMessages ? t("Loading…") : t("Load more messages")}
            </button>
          )}

        {pendingApprovals.map((approval) => (
          <ApprovalCard
            key={approval.id}
            approval={approval}
            onAnswer={onAnswerApproval}
            t={t}
          />
        ))}
      </div>

      <ComposerBar
        sessionId={session.id}
        source={session.source}
        targetInfo={targetInfo}
        modelRow={modelRow}
        onSend={onSend}
        t={t}
      />
    </main>
  );
}
