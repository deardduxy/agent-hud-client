import type { SessionMessage } from "@agent-hud/protocol";
import type { ToolSummaryItem } from "./types";

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function parsePatchStats(raw: string): {
  path?: string;
  added: number;
  removed: number;
} {
  let path: string | undefined;
  let added = 0;
  let removed = 0;
  for (const line of raw.split(/\r?\n/)) {
    const fileMatch = /^\*\*\*\s+(?:Update|Add|Delete)\s+File:\s+(.+)$/.exec(
      line,
    );
    if (fileMatch && !path) path = fileMatch[1].trim();
    else if (line.startsWith("+") && !line.startsWith("+++")) added += 1;
    else if (line.startsWith("-") && !line.startsWith("---")) removed += 1;
  }
  return { path, added, removed };
}

export function countLines(text: string): number {
  if (!text) return 0;
  return text.split("\n").length;
}

export function parseToolCall(message: SessionMessage): ToolSummaryItem | null {
  const rec = asRecord(message.toolCall);
  if (!rec) return null;
  const name = String(
    rec.name ?? rec.tool ?? rec.toolName ?? rec.type ?? "Tool",
  );
  const rawInput = rec.input ?? rec.arguments ?? rec.params;
  const input = asRecord(rawInput) ?? rec;
  const lower = name.toLowerCase();
  const patchText =
    typeof rawInput === "string" && rawInput.includes("*** ")
      ? rawInput
      : typeof input?.patch === "string"
        ? input.patch
        : "";
  const patchInfo = patchText ? parsePatchStats(patchText) : null;
  const path = String(
    input?.file_path ??
      input?.filePath ??
      input?.path ??
      input?.notebook_path ??
      patchInfo?.path ??
      "",
  );
  const command = String(
    input?.command ??
      input?.cmd ??
      (Array.isArray(input?.cmd) ? input.cmd.join(" ") : ""),
  );
  let added = 0;
  let removed = 0;
  let category: ToolSummaryItem["category"] = "other";

  if (/edit|write|patch|replace/.test(lower)) {
    category = "edit";
    if (patchInfo && (patchInfo.added > 0 || patchInfo.removed > 0)) {
      added = patchInfo.added;
      removed = patchInfo.removed;
    } else {
      removed = countLines(
        String(input?.old_string ?? input?.oldString ?? input?.target ?? ""),
      );
      added = countLines(
        String(
          input?.new_string ??
            input?.newString ??
            input?.replacement ??
            input?.content ??
            "",
        ),
      );
    }
  } else if (/bash|shell|exec|command|terminal/.test(lower)) {
    category = "command";
  } else if (/read|grep|glob|search|list|find/.test(lower)) {
    category = "read";
  }

  return {
    id: message.toolCallId || message.id,
    name,
    category,
    target: path || command || undefined,
    detail: command || path || undefined,
    added,
    removed,
  };
}
