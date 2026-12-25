import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { agentDisplayName } from "./extract";
import type {
  ClientModelsRow,
  ModelOption,
  PermissionOption,
  StartOfferTarget,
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

export function NewSessionModal({
  starts,
  modelsByClient,
  onClose,
  onStart,
  t,
}: {
  starts: StartOfferTarget[];
  modelsByClient: Record<string, ClientModelsRow>;
  onClose: () => void;
  onStart: (opts: {
    client: string;
    folder: string;
    text: string;
    model?: string;
    reasoningEffort?: string;
    permission?: string;
  }) => Promise<boolean>;
  t: (key: string) => string;
}) {
  const [client, setClient] = useState(starts[0]?.client ?? "claude");
  const [userEdited, setUserEdited] = useState(false);
  const currentOffer =
    starts.find((item) => item.client === client) ?? starts[0];
  const [folder, setFolder] = useState(currentOffer?.folders[0] ?? "");
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");
  const [permission, setPermission] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (userEdited || starts.length === 0) return;
    setClient(starts[0].client);
    setFolder(starts[0].folders[0] ?? "");
  }, [starts, userEdited]);

  const modelRow = modelsByClient[client];
  const canPickModelAtStart = modelRow?.atStart !== false;
  const canPickEffortAtStart = modelRow?.reasoningEffortAtStart !== false;
  const normalizedModels = useMemo(
    () => (modelRow?.models ?? []).map(normalizeModel),
    [modelRow?.models],
  );
  const defaultModelName =
    normalizedModels.find((m) => m.id === modelRow?.default)?.name ??
    modelRow?.default ??
    null;
  const activeModel =
    normalizedModels.find((m) => m.id === model) ??
    normalizedModels.find((m) => m.id === modelRow?.default) ??
    null;
  const effortOptions = activeModel?.supportedReasoningEfforts ?? [];

  const handleClientChange = (nextClient: string) => {
    setUserEdited(true);
    setClient(nextClient);
    const offer = starts.find((item) => item.client === nextClient);
    if (offer && !offer.folders.includes(folder)) {
      setFolder(offer.folders[0] ?? "");
    }
    setModel("");
    setEffort("");
    setPermission("");
  };

  const submit = async () => {
    if (!text.trim() || busy || starts.length === 0) return;
    setBusy(true);
    try {
      const ok = await onStart({
        client,
        folder,
        text: text.trim(),
        model: canPickModelAtStart && model ? model : undefined,
        reasoningEffort:
          canPickEffortAtStart && effortOptions.length > 0 && effort
            ? effort
            : undefined,
        permission: permission || undefined,
      });
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wb-modal-backdrop" onClick={onClose}>
      <div className="wb-modal" onClick={(event) => event.stopPropagation()}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <strong style={{ fontSize: 14 }}>{t("New session")}</strong>
          <button
            type="button"
            className="wb-rail-btn"
            style={{ width: 26, height: 26 }}
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>

        {starts.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--wb-text-secondary)" }}>
            {t(
              "No agents are currently available to start a new session. Enable an agent in Settings first.",
            )}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              <span style={{ color: "var(--wb-text-secondary)" }}>Agent</span>
              <select
                className="wb-search"
                style={{ paddingLeft: 10, height: 32 }}
                value={client}
                onChange={(event) => handleClientChange(event.target.value)}
              >
                {starts.map((item) => (
                  <option key={item.client} value={item.client}>
                    {agentDisplayName(item.client)}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
              <span style={{ color: "var(--wb-text-secondary)" }}>
                {t("Project folder")}
              </span>
              <select
                className="wb-search"
                style={{ paddingLeft: 10, height: 32 }}
                value={folder}
                onChange={(event) => {
                  setUserEdited(true);
                  setFolder(event.target.value);
                }}
              >
                {currentOffer?.withoutFolder && (
                  <option value="">{t("No folder (scratch)")}</option>
                )}
                {(currentOffer?.folders ?? []).map((dir) => (
                  <option key={dir} value={dir}>
                    {dir}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {canPickModelAtStart && normalizedModels.length > 0 && (
                <select
                  className="wb-select"
                  style={{ border: "1px solid var(--wb-border)", flex: 1 }}
                  value={model}
                  onChange={(event) => {
                    setUserEdited(true);
                    setModel(event.target.value);
                    setEffort("");
                  }}
                >
                  <option value="">
                    {defaultModelName
                      ? `默认 (${defaultModelName})`
                      : "默认模型"}
                  </option>
                  {normalizedModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name || m.id}
                    </option>
                  ))}
                </select>
              )}

              {canPickEffortAtStart && effortOptions.length > 0 && (
                <select
                  className="wb-select"
                  style={{ border: "1px solid var(--wb-border)" }}
                  value={effort}
                  onChange={(event) => {
                    setUserEdited(true);
                    setEffort(event.target.value);
                  }}
                >
                  <option value="">默认思考强度</option>
                  {effortOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name || opt.id}
                    </option>
                  ))}
                </select>
              )}

              {currentOffer?.permissions &&
                currentOffer.permissions.length > 0 && (
                  <select
                    className="wb-select"
                    style={{ border: "1px solid var(--wb-border)" }}
                    value={permission}
                    onChange={(event) => setPermission(event.target.value)}
                  >
                    <option value="">默认权限</option>
                    {currentOffer.permissions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {permissionLabel(opt)}
                      </option>
                    ))}
                  </select>
                )}
            </div>

            <textarea
              className="wb-code-box"
              style={{
                minHeight: 96,
                fontFamily: "inherit",
                color: "var(--wb-text)",
                outline: "none",
              }}
              placeholder={t("What should this agent work on?")}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="wb-btn-secondary" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button
            type="button"
            className="wb-btn-allow"
            disabled={busy || !text.trim() || starts.length === 0}
            onClick={() => void submit()}
          >
            {busy ? t("Starting…") : t("Start session")}
          </button>
        </div>
      </div>
    </div>
  );
}
