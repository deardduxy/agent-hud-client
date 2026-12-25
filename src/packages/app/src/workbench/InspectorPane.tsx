import { useState } from "react";
import { ProjectFiles } from "./ProjectFiles";
import {
  CheckCircle2,
  Circle,
  Clock,
  FileCode2,
  FileText,
  ExternalLink,
  GitBranch,
  Terminal,
  User,
  X,
} from "lucide-react";
import { HUDArtwork } from "@agent-hud/hud/HUDArtwork";
import type {
  TimelineItem,
  WorkbenchFileChange,
  WorkbenchTask,
  WorkbenchTouchedFile,
} from "./types";

type Tab = "browser" | "timeline" | "tasks" | "changes" | "files";
type TimelineFilter = "all" | "between" | "failed";

export function InspectorPane({
  projectRoot,
  light,
  timeline,
  tasks,
  changes,
  files,
  onSelectSessionId,
  onClose,
  t,
}: {
  projectRoot: string | null;
  light: boolean;
  timeline: TimelineItem[];
  tasks: WorkbenchTask[];
  changes: WorkbenchFileChange[];
  files: WorkbenchTouchedFile[];
  onSelectSessionId?: (sessionId: string) => void;
  onClose: () => void;
  t: (key: string) => string;
}) {
  const [tab, setTab] = useState<Tab>("timeline");
  const [filter, setFilter] = useState<TimelineFilter>("all");
  const [openChange, setOpenChange] = useState<Record<string, boolean>>({});

  const betweenCount = timeline.filter((item) => item.betweenAgents).length;
  const failedCount = timeline.filter((item) => item.failed).length;
  const shownTimeline = timeline.filter((item) => {
    if (filter === "between") return item.betweenAgents;
    if (filter === "failed") return item.failed;
    return true;
  });

  return (
    <aside className="wb-inspector">
      <div className="wb-inspector-tabs" data-tauri-drag-region>
        <div className="wb-tab-list">
          {(
            [
              ["timeline", t("Timeline")],
              ["browser", t("Files")],
              ["tasks", t("Tasks")],
              ["changes", t("Changes")],
              ["files", t("Touched")],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`wb-tab ${tab === id ? "is-active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="wb-rail-btn"
          style={{ width: 26, height: 26 }}
          title={t("Close")}
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>

      <div className={`wb-inspector-body${tab === "browser" ? " is-browser" : ""}`}>
        {tab === "browser" && <ProjectFiles key={projectRoot} root={projectRoot} t={t} />}
        {tab === "timeline" && (
          <>
            <div className="wb-timeline-filters">
              <button
                type="button"
                className={`wb-timeline-filter ${filter === "all" ? "is-active" : ""}`}
                onClick={() => setFilter("all")}
              >
                {t("All")} {timeline.length}
              </button>
              <button
                type="button"
                className={`wb-timeline-filter ${filter === "between" ? "is-active" : ""}`}
                onClick={() => setFilter("between")}
              >
                {t("Between agents")} {betweenCount}
              </button>
              <button
                type="button"
                className={`wb-timeline-filter ${filter === "failed" ? "is-active" : ""}`}
                onClick={() => setFilter("failed")}
              >
                {t("Failed")} {failedCount}
              </button>
            </div>

            {shownTimeline.length === 0 ? (
              <div className="wb-empty" style={{ padding: "36px 12px" }}>
                <span style={{ fontSize: 12 }}>{t("No timeline events yet")}</span>
              </div>
            ) : (
              <div>
                {shownTimeline.map((item) => {
                  const isUser = item.kind === "user";
                  const channelLabel =
                    item.channel === "hud"
                      ? t("HUD MCP")
                      : item.channel === "cli"
                        ? t("CLI")
                        : item.channel === "subagent"
                          ? t("Sub-agent")
                          : null;
                  return (
                  <div className={`wb-tl-row ${item.branch ? `is-branch is-${item.branch}` : ""}`} key={item.id}>
                    <div className="wb-tl-rail">
                      <span
                        className={`wb-tl-node ${
                          isUser
                            ? "is-user"
                            : item.kind === "exchange" || item.kind === "cli"
                              ? "is-exchange"
                              : item.statusTone === "warning"
                                ? "is-warning"
                                : ""
                        }`}
                      >
                        {isUser ? (
                          <User size={12} />
                        ) : (
                          <HUDArtwork
                            source={item.source}
                            size={12}
                            light={light}
                          />
                        )}
                      </span>
                      {item.branch ? (
                        <svg className="wb-tl-branch-svg" width="24" height="44" viewBox="0 0 24 44" aria-hidden>
                          <line x1="10" y1="0" x2="10" y2="44" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1.5" />
                          <path
                            d="M10 4 C19 4, 21 14, 21 22 C21 30, 19 40, 10 40"
                            fill="none"
                            stroke={item.channel === "cli" ? "#3b82f6" : "#22c55e"}
                            strokeWidth="1.8"
                            strokeLinecap="round"
                          />
                        </svg>
                      ) : (
                        <span className="wb-tl-line" />
                      )}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="wb-tl-card-head">
                        <span className="wb-tl-title-wrap">
                          <span className="wb-tl-title">{isUser ? t("You") : item.title}</span>
                          {channelLabel && (
                            <span className={`wb-tl-channel-badge is-${item.channel}`}>
                              {item.channel === "cli" ? <Terminal size={10} /> : <GitBranch size={10} />}
                              {channelLabel}
                            </span>
                          )}
                        </span>
                        <span className="wb-tl-time">{item.timeText}</span>
                      </div>
                      {item.subtitle && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: "var(--wb-text-muted)",
                            marginTop: 1,
                          }}
                        >
                          {item.subtitle === "CLI delegation" ? t("CLI delegation") : item.subtitle}
                          {item.channelDetail ? ` · ${item.channelDetail}` : ""}
                        </div>
                      )}
                      {item.body && (
                        <div className="wb-tl-body">{item.body}</div>
                      )}
                      {item.statusText && (
                        <div className={`wb-tl-status is-${item.statusTone ?? "info"}`}>
                          {item.statusText}
                        </div>
                      )}
                      {item.branch && (item.durationText || item.targetSessionId) && (
                        <div className={`wb-tl-branch wb-tl-branch-${item.branch}`}>
                          {item.durationText && <span className="wb-tl-dur-pill">{item.durationText}</span>}
                          {item.targetSessionId && onSelectSessionId && (
                            <button
                              type="button"
                              className="wb-tl-view-link"
                              onClick={() => onSelectSessionId(item.targetSessionId!)}
                            >
                              <ExternalLink size={11} /> {t("View session")}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === "tasks" && (
          <div style={{ display: "grid", gap: 8 }}>
            {tasks.length === 0 ? (
              <div className="wb-empty" style={{ padding: "36px 12px" }}>
                <span style={{ fontSize: 12 }}>
                  {t("No tasks recorded in this session")}
                </span>
              </div>
            ) : (
              tasks.map((task) => (
                <div
                  key={task.id}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "var(--wb-surface)",
                    border: "1px solid var(--wb-border)",
                  }}
                >
                  {task.status === "completed" ? (
                    <CheckCircle2
                      size={15}
                      style={{ color: "var(--wb-green)", flexShrink: 0, marginTop: 1 }}
                    />
                  ) : task.status === "in_progress" ? (
                    <Clock
                      size={15}
                      style={{ color: "var(--wb-amber)", flexShrink: 0, marginTop: 1 }}
                    />
                  ) : (
                    <Circle
                      size={15}
                      style={{ color: "var(--wb-text-muted)", flexShrink: 0, marginTop: 1 }}
                    />
                  )}
                  <span
                    style={{
                      fontSize: 12.5,
                      lineHeight: 1.45,
                      textDecoration:
                        task.status === "completed" ? "line-through" : "none",
                      color:
                        task.status === "completed"
                          ? "var(--wb-text-secondary)"
                          : "var(--wb-text)",
                    }}
                  >
                    {task.content}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "changes" && (
          <div style={{ display: "grid", gap: 8 }}>
            {changes.length === 0 ? (
              <div className="wb-empty" style={{ padding: "36px 12px" }}>
                <span style={{ fontSize: 12 }}>
                  {t("No file edits recorded in this session")}
                </span>
              </div>
            ) : (
              changes.map((chg) => {
                const open = Boolean(openChange[chg.path]);
                const base = chg.path.split(/[\\/]/).pop() ?? chg.path;
                return (
                  <div
                    key={chg.path}
                    style={{
                      borderRadius: 8,
                      background: "var(--wb-surface)",
                      border: "1px solid var(--wb-border)",
                      overflow: "hidden",
                    }}
                  >
                    <button
                      type="button"
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "8px 10px",
                        border: "none",
                        background: "transparent",
                        color: "var(--wb-text)",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                      title={chg.path}
                      onClick={() =>
                        setOpenChange((prev) => ({
                          ...prev,
                          [chg.path]: !prev[chg.path],
                        }))
                      }
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          minWidth: 0,
                        }}
                      >
                        <FileCode2 size={14} style={{ flexShrink: 0 }} />
                        <span className="wb-session-title">{base}</span>
                      </span>
                      <span style={{ display: "inline-flex", gap: 5, fontSize: 11.5 }}>
                        <span className="wb-diff-add">+{chg.added}</span>
                        <span className="wb-diff-del">-{chg.removed}</span>
                      </span>
                    </button>
                    {open && (chg.removedSnippet || chg.addedSnippet) && (
                      <div className="wb-code-box" style={{ borderRadius: 0 }}>
                        {chg.removedSnippet && (
                          <div className="wb-diff-del">
                            {chg.removedSnippet}
                          </div>
                        )}
                        {chg.addedSnippet && (
                          <div className="wb-diff-add">{chg.addedSnippet}</div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === "files" && (
          <div style={{ display: "grid", gap: 6 }}>
            {files.length === 0 ? (
              <div className="wb-empty" style={{ padding: "36px 12px" }}>
                <span style={{ fontSize: 12 }}>
                  {t("No files touched in this session")}
                </span>
              </div>
            ) : (
              files.map((file) => {
                const base = file.path.split(/[\\/]/).pop() ?? file.path;
                return (
                  <div
                    key={file.path}
                    title={file.path}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "7px 10px",
                      borderRadius: 8,
                      background: "var(--wb-surface)",
                      border: "1px solid var(--wb-border)",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        minWidth: 0,
                      }}
                    >
                      <FileText size={13} style={{ flexShrink: 0 }} />
                      <span className="wb-session-title">{base}</span>
                    </span>
                    <span style={{ fontSize: 11, color: "var(--wb-text-muted)" }}>
                      {file.operations.join(", ")}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
