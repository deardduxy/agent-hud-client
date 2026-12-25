import type { SessionMessage } from "@agent-hud/protocol";
import { parseToolCall } from "./extract";
import type { ToolSummaryItem } from "./types";

export interface ActivityStep {
  id: string;
  kind: "thinking" | "tools";
  text?: string;
  tools?: ToolSummaryItem[];
  timestamp?: string | null;
}

export interface DisplayBlock {
  id: string;
  kind: "user" | "agent" | "activity";
  timestamp?: string | null;
  text?: string;
  steps?: ActivityStep[];
  thoughtCount?: number;
  tools?: ToolSummaryItem[];
}

function isThinkingMessage(msg: SessionMessage): boolean {
  return msg.kind === "thinking" || msg.id.endsWith(":thinking") || msg.role.toLowerCase() === "thinking";
}
function isNonConversationRole(role: string): boolean {
  return role === "tool" || role === "toolresult" || role === "tool_result" || role === "system" || role === "developer";
}

export function buildConversationBlocks(messages: SessionMessage[]): DisplayBlock[] {
  const blocks: DisplayBlock[] = [];
  for (const msg of messages) {
    const role = (msg.role || "").toLowerCase();
    if (msg.isPrompt && msg.text?.trim()) {
      blocks.push({ id: msg.id, kind: "user", timestamp: msg.timestamp, text: msg.text.trim() });
      continue;
    }
    if (role === "user" || role === "human") continue;
    const tool = parseToolCall(msg);
    if (tool) {
      const prev = blocks[blocks.length - 1];
      if (prev?.kind === "activity") {
        const last = prev.steps?.[prev.steps.length - 1];
        if (last?.kind === "tools") last.tools = [...(last.tools ?? []), tool];
        else prev.steps = [...(prev.steps ?? []), { id: `tools:${msg.id}`, kind: "tools", timestamp: msg.timestamp, tools: [tool] }];
        prev.tools = [...(prev.tools ?? []), tool];
      } else {
        blocks.push({ id: `activity:${msg.id}`, kind: "activity", timestamp: msg.timestamp, steps: [{ id: `tools:${msg.id}`, kind: "tools", timestamp: msg.timestamp, tools: [tool] }], thoughtCount: 0, tools: [tool] });
      }
      continue;
    }
    if (msg.kind === "tool" || isNonConversationRole(role) || Boolean(msg.toolCallId)) continue;
    if (isThinkingMessage(msg)) {
      const text = msg.text?.trim();
      if (!text) continue;
      const prev = blocks[blocks.length - 1];
      if (prev?.kind === "activity") {
        prev.steps = [...(prev.steps ?? []), { id: `think:${msg.id}`, kind: "thinking", timestamp: msg.timestamp, text }];
        prev.thoughtCount = (prev.thoughtCount ?? 0) + 1;
      } else {
        blocks.push({ id: `activity:${msg.id}`, kind: "activity", timestamp: msg.timestamp, steps: [{ id: `think:${msg.id}`, kind: "thinking", timestamp: msg.timestamp, text }], thoughtCount: 1, tools: [] });
      }
      continue;
    }
    if (msg.text?.trim()) blocks.push({ id: msg.id, kind: "agent", timestamp: msg.timestamp, text: msg.text.trim() });
  }
  return blocks;
}
