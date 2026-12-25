import { useState } from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  FileCode2,
  FileText,
  X,
} from "lucide-react";
import { HUDArtwork } from "@agent-hud/hud/HUDArtwork";
import type {
  TimelineItem,
  WorkbenchFileChange,
  WorkbenchTask,
  WorkbenchTouchedFile,
} from "./types";

type Tab = "timeline" | "tasks" | "changes" | "files";
type TimelineFilter = "all" | "between" | "failed";

export function InspectorPane({
  light,
  timeline,
  tasks,
  changes,
  files,
  onClose,
  t,
}: {
  light: boolean;
  timeline: TimelineItem[];
  tasks: WorkbenchTask[];
  changes: WorkbenchFileChange[];
  files: WorkbenchTouchedFile[];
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
              ["tasks", t("Tasks")],
              ["changes", t("Changes")],
              ["files", t("Files")],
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

      <div className="wb-inspector-body">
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
                {shownTimeline.map((item) => (
                  <div className="wb-tl-row" key={item.id}>
                    <div className="wb-tl-rail">
                      <span
                        className={`wb-tl-node ${
                          item.kind === "exchange"
                            ? "is-exchange"
                            : item.statusTone === "warning"
                              ? "is-warning"
                              : ""
                        }`}
                      >
                        <HUDArtwork
                          source={item.source}
                          size={12}
                          light={light}
                        />
                      </span>
                      <span className="wb-tl-line" />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="wb-tl-card-head">
                        <span className="wb-tl-title">{item.title}</span>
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
                          {item.subtitle}
                        </div>
                      )}
                      {item.body && (
                        <div className="wb-tl-body">{item.body}</div>
                      )}
                      {item.statusText && (
                        <div
                          className={`wb-tl-status is-${item.statusTone ?? "info"}`}
                        >
                          {item.statusText}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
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
