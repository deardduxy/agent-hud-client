import { isChinese, type Language } from "@agent-hud/ui/format";

const ZH_MAP: Record<string, string> = {
  "Back to Workbench": "返回工作台",
  "Toggle sidebar": "收起/展开侧边栏",
  "New session": "新建会话",
  Statistics: "统计",
  "Switch language": "切换语言",
  "Switch appearance": "切换深浅外观",
  Settings: "设置",
  Refresh: "刷新",
  All: "全部",
  "Search sessions…": "搜索会话…",
  "No sessions found": "暂无会话",
  "No project": "无项目",
  "Loading…": "加载中…",
  "Load more": "加载更多",
  "Load more messages": "加载更多消息",
  "Load earlier messages": "加载更多消息",
  "Select a session to open": "选择一个会话开始查看",
  "Pick any conversation on the left to inspect messages, approve tool calls, or send a follow-up.":
    "从左侧选择任意会话，查看对话记录、审批工具调用或继续发送回复。",
  "Needs approval": "待审批",
  Running: "运行中",
  "Return to session": "回到原客户端会话",
  "Toggle timeline": "收起/展开时间线",
  "Loading conversation…": "正在加载对话记录…",
  "No transcript messages recorded for this session yet.":
    "该会话暂未记录可显示的对话内容。",
  Model: "模型",
  "Default model": "默认模型",
  "Reasoning effort": "思考强度",
  "Default effort": "默认思考强度",
  "Permission mode": "权限模式",
  "Its own setting": "沿用会话设置",
  Send: "发送",
  Timeline: "时间线",
  Tasks: "任务",
  Changes: "改动",
  Files: "文件",
  Close: "关闭",
  "Between agents": "Agent 往来",
  Failed: "失败",
  "No timeline events yet": "暂无时间线事件",
  "No tasks recorded in this session": "该会话暂无任务记录",
  "No file edits recorded in this session": "该会话暂无文件改动记录",
  "No files touched in this session": "该会话暂未涉及文件",
  Question: "提问",
  "Or type a custom answer…": "或输入自定义回答…",
  Dismiss: "忽略",
  Submit: "提交",
  "Review plan": "审阅计划",
  "Keep planning": "继续规划",
  "Approve plan": "批准计划",
  Deny: "拒绝",
  Allow: "允许",
  "Always allow": "始终允许",
  "Project folder": "项目目录",
  "No folder (scratch)": "不绑定目录（临时任务）",
  "What should this agent work on?": "输入你想让这个 Agent 处理的任务…",
  Cancel: "取消",
  "Starting…": "启动中…",
  "Start session": "启动会话",
  "No agents are currently available to start a new session. Enable an agent in Settings first.":
    "当前没有可用于新建会话的 Agent，请先在「设置 → 智能体」中开启。",
  "Response sent": "已发送审批结果",
  "Sending messages requires the native desktop client.":
    "发送消息需要在原生桌面客户端中运行。",
  "Message was not delivered": "消息未能送达",
  "Message sent": "消息已发送",
  "Starting sessions requires the native desktop client.":
    "新建会话需要在原生桌面客户端中运行。",
  "Could not start session": "无法启动新会话",
  "Session started": "新会话已启动",
  Thinking: "思考过程",
  waiting: "待处理",
  "Sub-agents": "子会话",
  Reply: "回复",
  Default: "默认",
  "Showing latest messages": "当前显示最新对话记录",
};

export function workbenchTranslator(
  language: Language,
  fallback: (key: string, params?: Record<string, unknown>) => string,
) {
  const zh = isChinese(language);
  return (key: string, params?: Record<string, unknown>): string => {
    if (zh && key in ZH_MAP) return ZH_MAP[key];
    return fallback(key, params);
  };
}
