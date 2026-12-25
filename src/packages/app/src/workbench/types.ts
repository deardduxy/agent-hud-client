import type { Session } from "@agent-hud/protocol";

export interface PermissionOption {
  id: string;
  name?: string;
  label?: string;
  default?: boolean;
  neverAsks?: boolean;
  needsConsent?: boolean;
}

export interface ReachableSessionTarget {
  id: string;
  client: string;
  title?: string | null;
  folder?: string | null;
  startFolder?: string | null;
  state?: string;
  reachable?: boolean | string;
  reason?: string | null;
  updatedAt?: string;
  permission?: string | null;
  messageChoices?: { model: boolean; reasoningEffort: boolean };
  permissions?: PermissionOption[];
}

export interface StartOfferTarget {
  client: string;
  folders: string[];
  withoutFolder?: boolean;
  permissions?: PermissionOption[];
}

export interface WorkbenchTargets {
  sessions: ReachableSessionTarget[];
  starts: StartOfferTarget[];
}

export interface ReasoningEffortOption {
  id: string;
  name: string;
  description?: string;
}

export interface ModelOption {
  id: string;
  name: string;
  supportedReasoningEfforts?: ReasoningEffortOption[];
  defaultReasoningEffort?: string | null;
}

export interface ClientModelsRow {
  client: string;
  default?: string | null;
  models?: (ModelOption | string)[];
  aliases?: boolean;
  defaultReasoningEffort?: string | null;
  atStart?: boolean;
  reasoningEffortAtStart?: boolean;
  perMessage?: boolean;
  reason?: string;
}

export interface WorkbenchModels {
  clients: ClientModelsRow[];
}

export interface ExchangeParty {
  client: string;
  sessionId: string;
  title?: string | null;
}

export interface WorkbenchExchange {
  id: string;
  kind: "send" | "start";
  direction?: "outgoing" | "incoming";
  from: ExchangeParty;
  to: ExchangeParty;
  replyTo?: string | null;
  sentAtMs: number;
  endedAtMs?: number | null;
  state: string;
  reason?: string | null;
  answered?: boolean;
  repliedBy?: string | null;
}

export interface QuotaRailItem {
  id: string;
  vendor: string;
  label: string;
  percent: number | null;
  usedPercent?: number | null;
  valueText: string;
  tone: "normal" | "warning" | "critical" | "balance";
  detail: string;
}

export interface SessionTreeNode {
  session: Session;
  children: Session[];
  waitingCount: number;
}

export interface ProjectSessionGroup {
  key: string;
  label: string;
  nodes: SessionTreeNode[];
  latestAt: string;
  folder?: string;
  defaultSource?: string;
}

export interface AttachedImage {
  id: string;
  path: string;
  previewUrl: string;
  name: string;
}


export interface ToolSummaryItem {
  id: string;
  name: string;
  category: "edit" | "command" | "read" | "other";
  target?: string;
  detail?: string;
  added: number;
  removed: number;
}

export interface WorkbenchTask {
  id: string;
  content: string;
  status: "pending" | "in_progress" | "completed" | "cancelled";
}

export interface WorkbenchFileChange {
  path: string;
  added: number;
  removed: number;
  edits: number;
  removedSnippet?: string;
  addedSnippet?: string;
}

export interface WorkbenchTouchedFile {
  path: string;
  operations: string[];
  count: number;
}

export interface TimelineItem {
  id: string;
  timestampMs: number;
  timeText: string;
  kind: "turn" | "user" | "exchange" | "subagent" | "approval" | "cli";
  betweenAgents: boolean;
  branch?: "start" | "reply" | "subagent" | "cli";
  channel?: "hud" | "cli" | "subagent";
  channelDetail?: string;
  targetSessionId?: string;
  failed: boolean;
  source: string;
  title: string;
  subtitle?: string;
  body?: string;
  statusText?: string;
  statusTone?: "info" | "success" | "warning" | "error";
  durationText?: string;
  branchCount?: number;
}
