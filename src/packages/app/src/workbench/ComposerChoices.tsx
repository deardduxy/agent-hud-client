import { Brain, ChevronDown, Cpu, LockKeyhole } from "lucide-react";
import type { Session } from "@agent-hud/protocol";
import type {
  ClientModelsRow,
  ModelOption,
  ReachableSessionTarget,
} from "./types";
import type { ComposerPrefs } from "./ComposerBar";

type Translate = (key: string) => string;
const levels = new Map([
  ["none", "No reasoning"],
  ["minimal", "Minimal"],
  ["low", "Low"],
  ["medium", "Medium"],
  ["high", "High"],
  ["xhigh", "Extra high"],
  ["max", "Max"],
  ["ultra", "Ultra"],
]);

export function composerChoices(
  session: Session,
  prefs: ComposerPrefs | undefined,
  target: ReachableSessionTarget | null,
  row: ClientModelsRow | null,
  loading: boolean,
  t: Translate,
) {
  const models: ModelOption[] = (row?.models ?? []).map((m) =>
    typeof m === "string" ? { id: m, name: m } : m,
  );
  const current =
    session.currentModel || session.model || prefs?.startedModel || "";
  const display =
    session.currentModel || session.modelName || current || t("Not reported");
  const agy = session.source === "antigravity";
  const choices = target?.messageChoices;
  const unavailable =
    target?.reachable === false
      ? target.reason || t("No session controls available")
      : !choices
        ? t("No session controls available")
        : "";
  const missing = loading
    ? t("Loading…")
    : row?.reason || t("Model list unavailable");
  const locked = t("Change in the original client or start a new session");
  const modelReason =
    unavailable ||
    (agy && row?.perMessage === false && row.atStart
      ? t("Choose a model when starting a session")
      : !choices?.model || (agy && !row?.perMessage)
        ? locked
        : !models.length
          ? missing
          : "");
  // Validate saved choices again on each render. The transport or catalog can
  // change while the same session is open.
  const picked = !modelReason
    ? models.find((m) => m.id === prefs?.model)
    : undefined;
  const active =
    picked ??
    models.find((m) => m.id === current || m.name === current) ??
    (row?.aliases
      ? models.find((m) => current.toLowerCase().split("-").includes(m.id))
      : undefined);
  const options = active?.supportedReasoningEfforts ?? [];
  const effortReason =
    unavailable ||
    (agy
      ? t("Effort is part of the model")
      : !choices?.reasoningEffort
        ? locked
        : !models.length
          ? missing
          : !active
            ? t("Choose a model first")
            : !options.length
              ? t("No effort options for this model")
              : "");
  const effort = !effortReason
    ? options.find((e) => e.id === prefs?.effort)
    : undefined;
  const effortName = (id: string, name?: string) => {
    const key = levels.get(id.toLowerCase());
    return key ? t(key) : name || id || t("Not reported");
  };
  const suffix =
    agy &&
    /[-_](minimal|low|medium|high|xhigh|max|ultra)$/i.exec(
      picked?.id || current,
    );
  const changed = picked && picked.id !== current;
  const reported =
    session.reasoningEffort ||
    (suffix && suffix[1]) ||
    (!prefs?.startedModel || current === prefs.startedModel
      ? prefs?.startedEffort
      : undefined);
  const currentEffort = changed
    ? suffix
      ? effortName(suffix[1])
      : picked.defaultReasoningEffort
        ? t("Default") + " · " + effortName(picked.defaultReasoningEffort)
        : t("Default effort")
    : effortName(reported || "");
  return {
    model: {
      value: picked?.id || "",
      current: display,
      options: models,
      reason: modelReason,
    },
    effort: {
      value: effort?.id || "",
      current: currentEffort,
      reason: effortReason,
      options: options.map(({ id, name }) => ({
        id,
        name: effortName(id, name),
      })),
    },
  };
}

export function ComposerChoice({
  kind,
  choice,
  onChange,
  t,
}: {
  kind: "Model" | "Reasoning effort";
  choice: {
    value: string;
    current: string;
    options: { id: string; name: string }[];
    reason: string;
  };
  onChange: (value: string) => void;
  t: Translate;
}) {
  const { current, value, options, reason } = choice;
  const Icon = kind === "Model" ? Cpu : Brain;
  const selected =
    options.find((o) => o.id === value)?.name || value || current;
  const label =
    selected === t("Not reported") ? t(kind) + " · " + selected : selected;
  const tip = [t(kind), label, reason || t("Applies to the next message")].join(
    " · ",
  );
  return (
    <span
      className="wb-choice"
      title={reason ? undefined : tip}
      data-tip={reason ? tip : undefined}
      aria-disabled={!!reason}
      role={reason ? "group" : undefined}
      aria-label={reason ? tip : undefined}
      tabIndex={reason ? 0 : undefined}
    >
      <Icon size={14} aria-hidden />
      <span>{label}</span>
      {reason ? (
        <LockKeyhole size={11} aria-hidden />
      ) : (
        <>
          <ChevronDown size={12} aria-hidden />
          <select
            aria-label={t(kind)}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="">
              {t("Its own setting")} · {current}
            </option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name || o.id}
              </option>
            ))}
          </select>
        </>
      )}
    </span>
  );
}
