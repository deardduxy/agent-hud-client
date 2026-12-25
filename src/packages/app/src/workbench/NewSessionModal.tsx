import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { agentDisplayName } from "./extract";
import type {
  ClientModelsRow,
  ModelOption,
  PermissionOption,
  StartOfferTarget,
} from "./types";

function matchFolder(folders: string[], desired?: string): string | undefined {
  if (!desired) return undefined;
  const normalize = (value: string) => value.replace(/[\\/]+$/, "");
  const exact = folders.find((folder) => normalize(folder) === normalize(desired));
  if (exact) return exact;
  const basename = normalize(desired).split(/[\\/]/).pop();
  return basename ? folders.find((folder) => normalize(folder).split(/[\\/]/).pop() === basename) : undefined;
}

function normalizeModel(entry: ModelOption | string): ModelOption {
  return typeof entry === "string" ? { id: entry, name: entry } : entry;
}

function permissionLabel(
  opt: PermissionOption,
  t: (key: string) => string,
): string {
  const base = opt.name || opt.label || opt.id;
  if (opt.neverAsks) return `${base} (${t("Auto · never asks")})`;
  if (opt.needsConsent) return `${base} (${t("Needs confirmation")})`;
  return base;
}

export function NewSessionModal({
  starts,
  modelsByClient,
  onClose,
  onStart,
  t,
  initialFolder,
  initialClient,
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
  initialFolder?: string;
  initialClient?: string;
}) {
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [client, setClient] = useState(initialClient && starts.some((s) => s.client === initialClient) ? initialClient : starts[0]?.client ?? "claude");
  const [userEdited, setUserEdited] = useState(false);
  const currentOffer =
    starts.find((item) => item.client === client) ?? starts[0];
  const [folder, setFolder] = useState(matchFolder(currentOffer?.folders ?? [], initialFolder) ?? currentOffer?.folders[0] ?? "");
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("");
  const [permission, setPermission] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  useEffect(() => {
    if (!userEdited && starts.length > 0) {
      const preferred = initialClient && starts.some((s) => s.client === initialClient)
        ? starts.find((s) => s.client === initialClient)!
        : starts.find((s) => matchFolder(s.folders, initialFolder)) ?? starts[0];
      setClient(preferred.client);
      setFolder(matchFolder(preferred.folders, initialFolder) ?? preferred.folders[0] ?? "");
    }
  }, [starts, userEdited, initialClient, initialFolder]);

  useEffect(() => {
    promptRef.current?.focus();
  }, []);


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
                  <option value="">{t("Default effort")}</option>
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
                    <option value="">{t("Default permission")}</option>
                    {currentOffer.permissions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {permissionLabel(opt, t)}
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
              ref={promptRef}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  void submit();
                }
              }}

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
