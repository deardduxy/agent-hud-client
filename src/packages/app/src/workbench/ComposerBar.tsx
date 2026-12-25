import { useRef, useState } from "react";
import { ArrowUp, Image as ImageIcon, X } from "lucide-react";
import { agentDisplayName } from "./extract";
import type { Session } from "@agent-hud/protocol";
import { composerChoices, ComposerChoice } from "./ComposerChoices";
import type {
  AttachedImage,
  ClientModelsRow,
  PermissionOption,
  ReachableSessionTarget,
} from "./types";

function permissionLabel(
  opt: PermissionOption,
  t: (key: string) => string,
): string {
  const base = opt.name || opt.label || opt.id;
  if (opt.neverAsks) return `${base} (${t("Auto · never asks")})`;
  if (opt.needsConsent) return `${base} (${t("Needs confirmation")})`;
  return base;
}

export interface ComposerPrefs {
  model: string;
  effort: string;
  startedModel?: string;
  startedEffort?: string;
  permission?: string;
}

export function ComposerBar({
  session,
  modelsLoading,
  targetInfo,
  modelRow,
  draft,
  onDraftChange,
  prefs,
  onPrefsChange,
  onSend,
  saveImage,
  attachedImages,
  onAttachedImagesChange,
  t,
}: {
  session: Session;
  modelsLoading: boolean;
  targetInfo: ReachableSessionTarget | null;
  modelRow: ClientModelsRow | null;
  draft: string;
  onDraftChange: (sessionKey: string, value: string) => void;
  prefs?: ComposerPrefs;
  onPrefsChange: (sessionKey: string, next: ComposerPrefs) => void;
  onSend: (opts: {
    text: string;
    model?: string;
    reasoningEffort?: string;
    permission?: string;
  }) => Promise<boolean>;
  saveImage: (file: File) => Promise<AttachedImage | null>;
  attachedImages: AttachedImage[];
  onAttachedImagesChange: (update: (images: AttachedImage[]) => AttachedImage[]) => void;
  t: (key: string) => string;
}) {
  const { source, id: sessionId } = session;
  const sessionKey = `${source}:${sessionId}`;
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const {model, effort} = composerChoices(session, prefs, targetInfo, modelRow, modelsLoading, t);
  const update = (patch: Partial<ComposerPrefs>) =>
    onPrefsChange(sessionKey, { model: "", effort: "", ...prefs, ...patch });
  const permission = prefs?.permission ?? targetInfo?.permission ?? "";

  const sending = sendingKey === sessionKey;
  const reachable = targetInfo ? targetInfo.reachable !== false : true;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const addFiles = async (files: FileList | File[]) => {
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) continue;
      const added = await saveImage(file);
      if (added) onAttachedImagesChange((current) => [...current, added]);
    }
  };

  const submit = async () => {
    const text = draft.trim();
    if ((!text && attachedImages.length === 0) || sending) return;
    const outgoing =
      attachedImages.length === 0
        ? text
        : text
          ? `${text}\n\n[Attached images — please read these local image files]:\n${attachedImages.map((image) => `- ${image.path}`).join("\n")}`
          : `Please inspect these attached image files:\n${attachedImages.map((image) => `- ${image.path}`).join("\n")}`;
    const keyAtSend = sessionKey;
    setSendingKey(keyAtSend);
    try {
      const ok = await onSend({
        text: outgoing,
        model: model.value || undefined,
        reasoningEffort: effort.value || undefined,
        permission: permission || undefined,
      });
      if (ok) {
        onDraftChange(keyAtSend, "");
        onAttachedImagesChange((current) => current.filter((image) => !attachedImages.includes(image)));
      }
    } finally {
      setSendingKey((cur) => (cur === keyAtSend ? null : cur));
    }
  };

  return (
    <div className="wb-composer-wrap">
      <div className="wb-composer" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void addFiles(event.dataTransfer.files); }}>
        {attachedImages.length > 0 && (
          <div className="wb-composer-images">
            {attachedImages.map((image) => (
              <span className="wb-image-chip" key={image.id}>
                <img src={image.previewUrl} alt={image.name} />
                <button
                  type="button"
                  aria-label={t("Remove image")}
                  onClick={() => {
                    onAttachedImagesChange((current) =>
                      current.filter((item) => item.id !== image.id),
                    );
                  }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <textarea
          value={draft}
          onChange={(event) => {
            onDraftChange(sessionKey, event.target.value);
          }}
          onPaste={(event) => {
            const files = Array.from(event.clipboardData.items).map((item) => item.type.startsWith("image/") ? item.getAsFile() : null).filter((file): file is File => Boolean(file));
            if (files.length > 0) { event.preventDefault(); void addFiles(files); }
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
            <button
              type="button"
              className="wb-rail-btn wb-attach-btn"
              title={t("Attach image")}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImageIcon size={15} />
            </button>
            <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={(event) => { if (event.target.files) void addFiles(event.target.files); event.currentTarget.value = ""; }} />
            <ComposerChoice kind="Model" choice={model} t={t}
              onChange={(value) => update({ model: value, effort: "" })} />
            <ComposerChoice kind="Reasoning effort" choice={effort} t={t}
              onChange={(value) => update({ effort: value })} />

            {targetInfo?.permissions && targetInfo.permissions.length > 0 && (
              <select
                className="wb-select"
                value={permission}
                onChange={(event) => update({ permission: event.target.value })}
                title={t("Permission mode")}
              >
                <option value="">{t("Its own setting")}</option>
                {targetInfo.permissions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {permissionLabel(opt, t)}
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
            disabled={sending || (!draft.trim() && attachedImages.length === 0)}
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
