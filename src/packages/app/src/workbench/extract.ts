import type {
  Approval,
  Session,
  SessionDetail,
  Snapshot,
} from "@agent-hud/protocol";
import { asRecord, countLines, parseToolCall } from "./tool-parse";
export { parseToolCall } from "./tool-parse";
import type {
  ProjectSessionGroup,
  QuotaRailItem,
  SessionTreeNode,
  TimelineItem,
  WorkbenchExchange,
  WorkbenchFileChange,
  WorkbenchTask,
  WorkbenchTouchedFile,
} from "./types";

const AGENT_NAMES: Record<string, string> = {
  claude: "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
  deepseek: "DeepSeek Harness",
  cursor: "Cursor",
  gemini: "Gemini Desktop",
  opencode: "OpenCode",
  kimi: "Kimi",
  pi: "Pi",
  copilot: "GitHub Copilot",
  qoder: "Qoder",
  trae: "TRAE",
  zcode: "ZCode",
  devin: "Devin",
  qwen: "Qwen Code",
};

export function agentDisplayName(source: string): string {
  return (
    AGENT_NAMES[source] ??
    (source ? source.charAt(0).toUpperCase() + source.slice(1) : "Agent")
  );
}

export function shortProjectName(
  project?: string | null,
  cwd?: string | null,
): string {
  const raw = (project || cwd || "").trim().replace(/\/+$/, "");
  if (!raw || raw === "__unassigned__") return "";
  const parts = raw.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? raw;
}

export function formatShortTime(isoOrMs: string | number | null | undefined): string {
  if (isoOrMs == null) return "";
  const date = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hours}h ${rem}m` : `${hours}h`;
}

export function groupSessionsByProject(
  sessions: Session[],
  approvals: Approval[],
  noProjectLabel: string,
): ProjectSessionGroup[] {
  const waitingBySession = new Map<string, number>();
  for (const approval of approvals) {
    if (approval.answered || !approval.sessionId) continue;
    waitingBySession.set(
      approval.sessionId,
      (waitingBySession.get(approval.sessionId) ?? 0) + 1,
    );
  }
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const childrenByParent = new Map<string, Session[]>();
  const roots: Session[] = [];
  for (const session of sessions) {
    if (session.parentId && byId.has(session.parentId)) {
      const list = childrenByParent.get(session.parentId) ?? [];
      list.push(session);
      childrenByParent.set(session.parentId, list);
    } else {
      roots.push(session);
    }
  }
  const groups = new Map<string, ProjectSessionGroup>();
  for (const root of roots) {
    const label = shortProjectName(root.project, root.cwd) || noProjectLabel;
    const key = label === noProjectLabel ? "__no_project__" : label;
    const children = childrenByParent.get(root.id) ?? [];
    const waitingCount =
      (waitingBySession.get(root.id) ?? 0) +
      children.reduce((sum, child) => sum + (waitingBySession.get(child.id) ?? 0), 0);
    const node: SessionTreeNode = { session: root, children, waitingCount };
    const existing = groups.get(key);
    const latestAt = root.lastMessageAt || root.updatedAt || "";
    const rootPath = [root.cwd, root.project].find(
      (value): value is string =>
        typeof value === "string" &&
        value.trim().length > 0 &&
        value !== "__unassigned__" &&
        /^(?:[A-Za-z]:[\\/]|\/)/.test(value.trim()),
    );
    if (existing) {
      existing.nodes.push(node);
      if (latestAt > existing.latestAt) {
        existing.latestAt = latestAt;
        existing.defaultSource = root.source;
      }
      if (!existing.folder && rootPath) existing.folder = rootPath;
    } else {
      groups.set(key, {
        key,
        label,
        nodes: [node],
        latestAt,
        folder: rootPath,
        defaultSource: root.source,
      });
    }
  }
  return Array.from(groups.values()).sort((a, b) => {
    if (a.key === "__no_project__") return 1;
    if (b.key === "__no_project__") return -1;
    const aWait = a.nodes.some((n) => n.waitingCount > 0) ? 1 : 0;
    const bWait = b.nodes.some((n) => n.waitingCount > 0) ? 1 : 0;
    if (aWait !== bWait) return bWait - aWait;
    return b.latestAt.localeCompare(a.latestAt);
  });
}

// Vendor strings may combine a model family with a limit and an English
// “Remaining” suffix. The user preference determines the actual percentage.
function quotaNameZh(name: string) {
  return (name || "Quota")
    .replace(/\s+remaining$/i, "")
    .replace(/current session/gi, "当前会话")
    .replace(/all models/gi, "全部模型")
    .replace(/Claude and GPT models/gi, "Claude 和 GPT 模型")
    .replace(/Gemini models/gi, "Gemini 模型")
    .replace(/five hour/gi, "5 小时")
    .replace(/(\d+)(?:h\b|-hour)/gi, "$1 小时")
    .replace(/(\d+)(?:d\b|-day)/gi, "$1 天")
    .replace(/(\d+)(?:m\b|-minute)/gi, "$1 分钟")
    .replace(/daily/gi, "每日").replace(/weekly/gi, "每周")
    .replace(/monthly/gi, "每月").replace(/annual/gi, "年度")
    .replace(/secondary usage limit/gi, "次级额度")
    .replace(/\s*\b(?:usage limit|limit|quota)\b/gi, "额度")
    .replace(/\bcredits\b/gi, "点数")
    .replace(/Luna Reserve/g, "Luna 备用额度");
}

export function extractQuotaBadges(snapshot: Snapshot | null, language = "en"): QuotaRailItem[] {
  const zh = language.startsWith("zh");
  if (!snapshot) return [];
  const remaining = snapshot.settings?.quotaDisplay === "remaining";
  const byVendor = new Map<string, QuotaRailItem>();
  for (const quota of snapshot.quotas ?? []) {
    if (quota.usedPercent == null || !Number.isFinite(quota.usedPercent)) continue;
    const vendor = quota.vendor;
    const used = Math.max(0, Math.min(100, quota.usedPercent));
    const prev = byVendor.get(vendor);
    const prevUsed = prev?.usedPercent ?? -1;
    if (used >= prevUsed) {
      const shown = Math.round(remaining ? 100 - used : used);
      const tone: QuotaRailItem["tone"] =
        used >= 90 ? "critical" : used >= 70 ? "warning" : "normal";
      byVendor.set(vendor, {
        id: `quota:${vendor}`,
        vendor,
        label: agentDisplayName(vendor),
        percent: shown,
        usedPercent: used,
        valueText: `${shown}%`,
        tone,
        detail: zh
          ? `${agentDisplayName(vendor)} · ${quotaNameZh(quota.name)} · ${remaining ? "剩余" : "已用"} ${shown}%`
          : `${agentDisplayName(vendor)} · ${quota.name ?? ""} ${shown}%`,
      });
    }
  }
  for (const bill of snapshot.billing ?? []) {
    if (byVendor.has(bill.vendor)) continue;
    if (!Number.isFinite(bill.amount)) continue;
    const num = bill.amount;
    const valueText = num >= 100 ? String(Math.round(num)) : num.toFixed(1);
    byVendor.set(bill.vendor, {
      id: `bill:${bill.vendor}`,
      vendor: bill.vendor,
      label: agentDisplayName(bill.vendor),
      percent: null,
      valueText,
      tone: "balance",
      detail: `${agentDisplayName(bill.vendor)} · ${zh ? "余额 " : ""}${bill.currency} ${bill.amount}`,
    });
  }
  return Array.from(byVendor.values());
}

const CLI_AGENTS: { pattern: RegExp; client: string }[] = [
  { pattern: /(?:^|[;&|]\s*|\s)(?:\/[^\s]*\/)?claude(?:\s|$)/, client: "claude" },
  { pattern: /(?:^|[;&|]\s*|\s)(?:\/[^\s]*\/)?codex(?:\s|$)/, client: "codex" },
  { pattern: /(?:^|[;&|]\s*|\s)(?:\/[^\s]*\/)?agy(?:\s|$)/, client: "antigravity" },
  { pattern: /(?:^|[;&|]\s*|\s)(?:\/[^\s]*\/)?kimi(?:\s|$)/, client: "kimi" },
  { pattern: /(?:^|[;&|]\s*|\s)(?:\/[^\s]*\/)?opencode(?:\s|$)/, client: "opencode" },
];

function detectCliDelegation(
  cmd: string,
): { client: string; summary: string } | null {
  const trimmed = cmd.trim();
  if (!trimmed) return null;
  // Ignore plain read-only checks like `which claude`, `claude --version`, `ps aux | grep claude`
  if (
    /^(?:which|ls|cat|grep|rg|find|ps|git|head|tail|echo)\b/.test(trimmed) ||
    /--version|--help\b/.test(trimmed)
  ) {
    return null;
  }
  for (const { pattern, client } of CLI_AGENTS) {
    if (!pattern.test(trimmed)) continue;
    // Extract quoted prompt if present (e.g. claude -p "..." or codex exec "...")
    const quoted = trimmed.match(/["']([^"']{8,})["']/);
    const summary = quoted?.[1]?.replace(/\s+/g, " ").trim() || trimmed.replace(/\s+/g, " ");
    return {
      client,
      summary: summary.length > 140 ? `${summary.slice(0, 139)}…` : summary,
    };
  }
  return null;
}

export function extractWorkbenchInsights(
  detail: SessionDetail | null,
  approvals: Approval[],
  exchanges: WorkbenchExchange[],
  allSessions: Session[] = [],
) {
  const tasks: WorkbenchTask[] = [];
  const changeMap = new Map<string, WorkbenchFileChange>();
  const fileMap = new Map<string, { ops: Set<string>; count: number }>();

  const recordFile = (path: string, op: string) => {
    if (!path) return;
    const entry = fileMap.get(path) ?? { ops: new Set<string>(), count: 0 };
    entry.ops.add(op);
    entry.count += 1;
    fileMap.set(path, entry);
  };

  for (const msg of detail?.messages ?? []) {
    const rec = asRecord(msg.toolCall);
    if (!rec) continue;
    const name = String(rec.name ?? rec.tool ?? rec.toolName ?? "");
    const lower = name.toLowerCase();
    const input =
      asRecord(rec.input) ??
      asRecord(rec.arguments) ??
      asRecord(rec.params) ??
      rec;

    // Tasks extraction (TodoWrite / update_plan / TaskCreate)
    if (
      lower.includes("todowrite") ||
      lower.includes("update_plan") ||
      lower.includes("task")
    ) {
      const list =
        (Array.isArray(input?.todos) ? input.todos : null) ??
        (Array.isArray(input?.plan) ? input.plan : null) ??
        (Array.isArray(input?.steps) ? input.steps : null);
      if (list) {
        tasks.length = 0;
        list.forEach((raw, idx) => {
          const item = asRecord(raw);
          if (!item) return;
          const content = String(
            item.content ?? item.step ?? item.title ?? item.subject ?? "",
          ).trim();
          if (!content) return;
          const st = String(item.status ?? "pending").toLowerCase();
          const status: WorkbenchTask["status"] =
            st === "completed" || st === "done"
              ? "completed"
              : st === "in_progress" || st === "running"
                ? "in_progress"
                : st === "cancelled" || st === "skipped"
                  ? "cancelled"
                  : "pending";
          tasks.push({ id: String(item.id ?? idx), content, status });
        });
      } else if (input?.subject || input?.title) {
        tasks.push({
          id: msg.id,
          content: String(input.subject ?? input.title),
          status: "in_progress",
        });
      }
    }

    const path = String(
      input?.file_path ??
        input?.filePath ??
        input?.path ??
        input?.notebook_path ??
        "",
    );
    const parsed = parseToolCall(msg);
    if (path && parsed) {
      recordFile(
        path,
        parsed.category === "edit"
          ? "Edit"
          : parsed.category === "read"
            ? "Read"
            : parsed.name,
      );
      if (parsed.category === "edit") {
        const oldStr = String(
          input?.old_string ?? input?.oldString ?? input?.target ?? "",
        );
        const newStr = String(
          input?.new_string ??
            input?.newString ??
            input?.replacement ??
            input?.content ??
            "",
        );
        const existing = changeMap.get(path);
        if (existing) {
          existing.added += parsed.added;
          existing.removed += parsed.removed;
          existing.edits += 1;
          if (oldStr) existing.removedSnippet = oldStr.slice(0, 800);
          if (newStr) existing.addedSnippet = newStr.slice(0, 800);
        } else {
          changeMap.set(path, {
            path,
            added: parsed.added,
            removed: parsed.removed,
            edits: 1,
            removedSnippet: oldStr ? oldStr.slice(0, 800) : undefined,
            addedSnippet: newStr ? newStr.slice(0, 800) : undefined,
          });
        }
      }
    }
  }

  for (const approval of approvals) {
    if (approval.path) {
      recordFile(approval.path, approval.toolName || "Pending");
      if (approval.added || approval.removed) {
        const existing = changeMap.get(approval.path);
        const added = countLines(approval.added ?? "");
        const removed = countLines(approval.removed ?? "");
        if (!existing) {
          changeMap.set(approval.path, {
            path: approval.path,
            added,
            removed,
            edits: 1,
            removedSnippet: approval.removed ?? undefined,
            addedSnippet: approval.added ?? undefined,
          });
        }
      }
    }
  }

  // Build unified Timeline
  const timeline: TimelineItem[] = [];
  const sessionSource = detail?.session.source ?? "claude";
  const currentProject = shortProjectName(
    detail?.session.project,
    detail?.session.cwd,
  );
  const preview = (value: string | null | undefined, max = 140) => {
    const text = (value ?? "").replace(/\s+/g, " ").trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  };
  const assistantReplies: { ts: number; text: string }[] = [];
  for (const message of detail?.messages ?? []) {
    const ts = Date.parse(message.timestamp ?? "") || 0;
    if (message.isPrompt && message.text?.trim()) {
      timeline.push({
        id: `user:${message.id}`,
        timestampMs: ts,
        timeText: formatShortTime(message.timestamp),
        kind: "user",
        betweenAgents: false,
        failed: false,
        source: "user",
        title: "You",
        body: preview(message.text),
        statusTone: "info",
      });
      continue;
    }
    // Collect assistant visible text replies to enrich turn previews
    const role = (message.role || "").toLowerCase();
    if (
      (role === "assistant" || role === "model") &&
      message.kind !== "thinking" &&
      message.kind !== "tool" &&
      !message.toolCall &&
      !message.toolCallId &&
      message.text?.trim()
    ) {
      assistantReplies.push({ ts, text: preview(message.text) });
    }
    // Detect CLI agent delegations from command tool calls
    const rec = asRecord(message.toolCall);
    if (rec) {
      const parsed = parseToolCall(message);
      if (parsed?.category === "command") {
        const input =
          asRecord(rec.input) ??
          asRecord(rec.arguments) ??
          asRecord(rec.params) ??
          rec;
        const cmd = String(
          input?.CommandLine ?? input?.command ?? input?.cmd ?? "",
        );
        const cli = detectCliDelegation(cmd);
        if (cli) {
          // Try to locate a matching sibling session started near this timestamp
          const matched = allSessions.find((s) => {
            if (s.source !== cli.client || s.id === detail?.session.id) return false;
            const sTs = Date.parse(s.startedAt || s.updatedAt || "") || 0;
            const sameProj =
              !currentProject ||
              shortProjectName(s.project, s.cwd) === currentProject;
            return sameProj && Math.abs(sTs - ts) < 10 * 60_000;
          });
          timeline.push({
            id: `cli:${message.id}`,
            timestampMs: ts,
            timeText: formatShortTime(message.timestamp),
            kind: "cli",
            betweenAgents: true,
            branch: "cli",
            channel: "cli",
            channelDetail: preview(cmd, 90),
            targetSessionId: matched?.id,
            failed: false,
            source: cli.client,
            title: agentDisplayName(cli.client),
            subtitle: matched?.title || "CLI delegation",
            body: cli.summary,
            statusTone: "info",
          });
        }
      }
    }
  }
  for (const turn of detail?.turns ?? []) {
    const ts = Date.parse(turn.timestamp) || 0;
    const endTs = turn.end ? Date.parse(turn.end) : 0;
    const durationText =
      endTs > ts ? formatDuration(endTs - ts) : undefined;
    const replyMatch = assistantReplies.find(
      (r) =>
        r.ts >= ts - 5000 &&
        (endTs > ts ? r.ts <= endTs + 15000 : r.ts <= ts + 180_000),
    );
    timeline.push({
      id: `turn:${turn.id}`,
      timestampMs: ts,
      timeText: formatShortTime(turn.timestamp),
      kind: turn.subagent ? "subagent" : "turn",
      betweenAgents: false,
      failed: false,
      source: sessionSource,
      title: turn.subagent ? "Sub-agent" : agentDisplayName(sessionSource),
      body: preview(turn.message) || replyMatch?.text || `Turn #${turn.index + 1}`,
      durationText,
      statusText: turn.callCount ? `${turn.callCount} calls` : undefined,
      statusTone: "info",
    });
  }

  for (const child of detail?.children ?? []) {
    const ts = Date.parse(child.startedAt || child.updatedAt) || 0;
    timeline.push({
      id: `child:${child.id}`,
      timestampMs: ts,
      timeText: formatShortTime(ts),
      kind: "subagent",
      betweenAgents: true,
      branch: "subagent",
      channel: "subagent",
      targetSessionId: child.id,
      failed: child.liveFacts?.outcome === "failed",
      source: child.source,
      title: agentDisplayName(child.source),
      subtitle: child.title || child.id.slice(0, 8),
      statusText:
        child.state === "running"
          ? "In progress"
          : child.state === "waiting"
            ? "Waiting"
            : undefined,
      statusTone: child.state === "running" ? "success" : "warning",
    });
  }

  const currentId = detail?.session.id ?? "";
  for (const ex of exchanges) {
    const outgoing = ex.direction
      ? ex.direction === "outgoing"
      : ex.from.sessionId === currentId;
    const peer = outgoing ? ex.to : ex.from;
    const failed = ex.state === "refused" || ex.state === "expired";
    const dur =
      ex.endedAtMs && ex.endedAtMs > ex.sentAtMs
        ? formatDuration(ex.endedAtMs - ex.sentAtMs)
        : undefined;
    timeline.push({
      id: `ex:${ex.id}`,
      timestampMs: ex.sentAtMs,
      timeText: formatShortTime(ex.sentAtMs),
      kind: "exchange",
      betweenAgents: true,
      branch: outgoing ? "start" : "reply",
      channel: "hud",
      channelDetail: ex.kind === "start" ? "start_session" : "send_message",
      targetSessionId: peer.sessionId,
      failed,
      source: peer.client || sessionSource,
      title: outgoing
        ? `To ${agentDisplayName(peer.client)}`
        : `${agentDisplayName(peer.client)} replied`,
      subtitle: peer.title || undefined,
      body: ex.reason || undefined,
      durationText: dur,
      statusText: failed
        ? ex.state
        : ex.answered
          ? dur
            ? `Replied in ${dur}`
            : "Replied"
          : "Waiting for a reply",
      statusTone: failed ? "error" : ex.answered ? "success" : "warning",
    });
  }

  for (const approval of approvals) {
    if (approval.answered) continue;
    const ts = Date.parse(approval.createdAt) || Date.now();
    timeline.push({
      id: `app:${approval.id}`,
      timestampMs: ts,
      timeText: formatShortTime(approval.createdAt),
      kind: "approval",
      betweenAgents: false,
      failed: false,
      source: approval.source || sessionSource,
      title: agentDisplayName(approval.source || sessionSource),
      body: approval.title || approval.summary || approval.toolName,
      statusText: "Needs approval",
      statusTone: "warning",
    });
  }

  timeline.sort((a, b) => a.timestampMs - b.timestampMs);

  const files: WorkbenchTouchedFile[] = Array.from(fileMap.entries()).map(
    ([path, info]) => ({
      path,
      operations: Array.from(info.ops),
      count: info.count,
    }),
  );

  return {
    tasks,
    changes: Array.from(changeMap.values()),
    files,
    timeline,
  };
}
