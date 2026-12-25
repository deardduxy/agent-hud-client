import { useEffect, useMemo, useState } from "react";
import { ArrowUp } from "lucide-react";
import { agentDisplayName } from "./extract";
import type {
  ClientModelsRow,
  ModelOption,
  PermissionOption,
  ReachableSessionTarget,
} from "./types";

function normalizeModel(entry: ModelOption | string): ModelOption {
  return typeof entry === "string" ? { id: entry, name: entry } : entry;
}

function permissionLabel(opt: PermissionOption): string {
  const base = opt.name || opt.label || opt.id;
  if (opt.neverAsks) return `${base}（全自动·不询问）`;
  if (opt.needsConsent) return `${base}（需确认）`;
  return base;
}

export function ComposerBar({
  sessionId,
  source,
  targetInfo,
  modelRow,
  onSend,
  t,
}: {
  sessionId: string;
  source: string;
  targetInfo: ReachableSessionTarget | null;
  modelRow: ClientModelsRow | null;
  onSend: (opts: {
    text: string;
    model?: string;
    reasoningEffort?: string;
    permission?: string;
  }) => Promise<boolean>;
  t: (key: string) => string;
}) {
  const sessionKey = `${source}:${sessionId}`;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");
  const [permission, setPermission] = useState("");

  useEffect(() => {
    setModel("");
    setEffort("");
    setPermission(targetInfo?.permission ?? "");
  }, [sessionKey, targetInfo?.permission]);

  const draft = drafts[sessionKey] ?? "";
  const sending = sendingKey === sessionKey;
  const reachable = targetInfo ? targetInfo.reachable !== false : true;
  const canPickModelPerMessage = modelRow?.perMessage !== false;
  const normalizedModels = useMemo(
    () => (modelRow?.models ?? []).map(normalizeModel),
    [modelRow?.models],
  );
  const activeModel =
    normalizedModels.find((m) => m.id === model) ??
    normalizedModels.find((m) => m.id === modelRow?.default) ??
    null;
  const effortOptions = activeModel?.supportedReasoningEfforts ?? [];
  const defaultModelName =
    normalizedModels.find((m) => m.id === modelRow?.default)?.name ??
    modelRow?.default ??
    null;

  const submit = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    const keyAtSend = sessionKey;
    setSendingKey(keyAtSend);
    try {
      const ok = await onSend({
        text,
        model: canPickModelPerMessage && model ? model : undefined,
        reasoningEffort:
          effortOptions.length > 0 && effort ? effort : undefined,
        permission: permission || undefined,
      });
      if (ok) {
        setDrafts((prev) => ({ ...prev, [keyAtSend]: "" }));
      }
    } finally {
      setSendingKey((cur) => (cur === keyAtSend ? null : cur));
    }
  };

  return (
    <div className="wb-composer-wrap">
      <div className="wb-composer">
        <textarea
          value={draft}
          onChange={(event) => {
            const val = event.target.value;
            setDrafts((prev) => ({ ...prev, [sessionKey]: val }));
          }}
          placeholder={
            reachable
              ? `${t("Reply")} ${agentDisplayName(source)}…`
              : targetInfo?.reason || `${t("Reply")} ${agentDisplayName(source)}…`
          }
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <div className="wb-composer-bar">
          <div className="wb-composer-controls">
            {canPickModelPerMessage && normalizedModels.length > 0 && (
              <select
                className="wb-select"
                value={model}
                onChange={(event) => {
                  setModel(event.target.value);
                  setEffort("");
                }}
                title={t("Model")}
              >
                <option value="">
                  {defaultModelName
                    ? `${t("Default")} (${defaultModelName})`
                    : t("Default model")}
                </option>
                {normalizedModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.id}
                  </option>
                ))}
              </select>
            )}

            {canPickModelPerMessage && effortOptions.length > 0 && (
              <select
                className="wb-select"
                value={effort}
                onChange={(event) => setEffort(event.target.value)}
                title={t("Reasoning effort")}
              >
                <option value="">
                  {activeModel?.defaultReasoningEffort ||
                  modelRow?.defaultReasoningEffort
                    ? `${t("Default")} (${activeModel?.defaultReasoningEffort || modelRow?.defaultReasoningEffort})`
                    : t("Default effort")}
                </option>
                {effortOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name || opt.id}
                  </option>
                ))}
              </select>
            )}

            {targetInfo?.permissions && targetInfo.permissions.length > 0 && (
              <select
                className="wb-select"
                value={permission}
                onChange={(event) => setPermission(event.target.value)}
                title={t("Permission mode")}
              >
                <option value="">{t("Its own setting")}</option>
                {targetInfo.permissions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {permissionLabel(opt)}
                  </option>
                ))}
              </select>
            )}

            {!reachable && targetInfo?.reason && (
              <span style={{ fontSize: 11, color: "var(--wb-amber)" }}>
                {targetInfo.reason}
              </span>
            )}
          </div>

          <button
            type="button"
            className="wb-send-btn"
            disabled={sending || !draft.trim()}
            title={t("Send")}
            onClick={() => void submit()}
          >
            <ArrowUp size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
