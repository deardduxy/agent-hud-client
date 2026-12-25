import type { SessionMessage } from "@agent-hud/protocol";
import { parseToolCall } from "./extract";
import type { ToolSummaryItem } from "./types";

export interface DisplayBlock {
  id: string;
  kind: "user" | "agent" | "thinking" | "tools";
  timestamp?: string | null;
  text?: string;
  tools?: ToolSummaryItem[];
}

function isThinkingMessage(msg: SessionMessage): boolean {
  return (
    msg.kind === "thinking" ||
    msg.id.endsWith(":thinking") ||
    msg.role.toLowerCase() === "thinking"
  );
}

function isNonConversationRole(role: string): boolean {
  return (
    role === "tool" ||
    role === "toolresult" ||
    role === "tool_result" ||
    role === "system" ||
    role === "developer"
  );
}

export function buildConversationBlocks(
  messages: SessionMessage[],
): DisplayBlock[] {
  const blocks: DisplayBlock[] = [];
  for (const msg of messages) {
    const role = (msg.role || "").toLowerCase();
    // Only genuine user prompts (never system/context injections with isPrompt=false).
    if (msg.isPrompt && msg.text?.trim()) {
      blocks.push({
        id: msg.id,
        kind: "user",
        timestamp: msg.timestamp,
        text: msg.text.trim(),
      });
      continue;
    }
    if (role === "user" || role === "human") {
      continue;
    }
    const tool = parseToolCall(msg);
    if (tool) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "tools" && prev.tools) {
        prev.tools.push(tool);
      } else {
        blocks.push({
          id: `tools:${msg.id}`,
          kind: "tools",
          timestamp: msg.timestamp,
          tools: [tool],
        });
      }
      continue;
    }
    // Skip raw tool results & system/developer prompts.
    if (
      msg.kind === "tool" ||
      isNonConversationRole(role) ||
      Boolean(msg.toolCallId)
    ) {
      continue;
    }
    // Collapse model internal thinking/reasoning (often written in English)
    // instead of showing it as a regular reply.
    if (isThinkingMessage(msg)) {
      const text = msg.text?.trim();
      if (!text) continue;
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "thinking") {
        prev.text = `${prev.text}\n\n${text}`;
      } else {
        blocks.push({
          id: `think:${msg.id}`,
          kind: "thinking",
          timestamp: msg.timestamp,
          text,
        });
      }
      continue;
    }
    if (msg.text?.trim()) {
      blocks.push({
        id: msg.id,
        kind: "agent",
        timestamp: msg.timestamp,
        text: msg.text.trim(),
      });
    }
  }
  return blocks;
}
