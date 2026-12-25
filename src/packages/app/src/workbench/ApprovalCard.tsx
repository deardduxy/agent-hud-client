import { useState } from "react";
import { Check, X } from "lucide-react";
import type { Approval, RequestDecision } from "@agent-hud/protocol";

export function ApprovalCard({
  approval,
  onAnswer,
  t,
}: {
  approval: Approval;
  onAnswer: (id: string, decision: RequestDecision) => Promise<void>;
  t: (key: string) => string;
}) {
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<
    Record<string, { selected: string[]; custom: string }>
  >({});

  const submit = async (decision: RequestDecision) => {
    setBusy(true);
    try {
      await onAnswer(approval.id, decision);
    } finally {
      setBusy(false);
    }
  };

  if (approval.kind === "question" && approval.questions?.length) {
    return (
      <div className="wb-approval-card">
        <div className="wb-approval-head">
          <span className="wb-tool-tag">Question</span>
          <span>{approval.title || t("Question")}</span>
        </div>
        {approval.questions.map((q) => {
          const entry = answers[q.answerKey] ?? { selected: [], custom: "" };
          const toggle = (label: string) => {
            setAnswers((prev) => {
              const cur = prev[q.answerKey] ?? { selected: [], custom: "" };
              const next = q.multiSelect
                ? cur.selected.includes(label)
                  ? cur.selected.filter((x) => x !== label)
                  : [...cur.selected, label]
                : [label];
              return { ...prev, [q.answerKey]: { ...cur, selected: next } };
            });
          };
          return (
            <div key={q.answerKey} style={{ display: "grid", gap: 6 }}>
              <div style={{ fontSize: 12.5, fontWeight: 500 }}>{q.question}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {q.options.map((opt) => {
                  const chosen = entry.selected.includes(opt.label);
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      className={`wb-pill ${chosen ? "is-selected" : ""}`}
                      style={{ height: "auto", padding: "5px 10px" }}
                      onClick={() => toggle(opt.label)}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                className="wb-search"
                style={{ paddingLeft: 10 }}
                placeholder={t("Or type a custom answer…")}
                value={entry.custom}
                onChange={(event) =>
                  setAnswers((prev) => ({
                    ...prev,
                    [q.answerKey]: {
                      ...(prev[q.answerKey] ?? { selected: [], custom: "" }),
                      custom: event.target.value,
                    },
                  }))
                }
              />
            </div>
          );
        })}
        {approval.answerNote && (
          <div style={{ fontSize: 11.5, color: "var(--wb-text-secondary)" }}>
            {approval.answerNote}
          </div>
        )}
        <div className="wb-approval-actions">
          <button
            type="button"
            className="wb-btn-deny"
            disabled={busy}
            onClick={() => void submit({ kind: "leave" })}
          >
            <X size={14} /> {t("Dismiss")}
          </button>
          <button
            type="button"
            className="wb-btn-allow"
            disabled={busy || approval.answersQuestion === false}
            onClick={() => {
              const payload: Record<
                string,
                { selected: string[]; custom?: string | null }
              > = {};
              for (const q of approval.questions ?? []) {
                const entry = answers[q.answerKey] ?? {
                  selected: [],
                  custom: "",
                };
                payload[q.answerKey] = {
                  selected: entry.selected,
                  custom: entry.custom.trim() || null,
                };
              }
              void submit({ kind: "answer", answers: payload });
            }}
          >
            <Check size={14} /> {t("Submit")}
          </button>
        </div>
      </div>
    );
  }

  if (approval.kind === "plan") {
    return (
      <div className="wb-approval-card">
        <div className="wb-approval-head">
          <span className="wb-tool-tag">Plan</span>
          <span>{approval.title || t("Review plan")}</span>
        </div>
        {approval.plan && <div className="wb-code-box">{approval.plan}</div>}
        <div className="wb-approval-actions">
          <button
            type="button"
            className="wb-btn-deny"
            disabled={busy}
            onClick={() => void submit({ kind: "keep_planning" })}
          >
            <X size={14} /> {t("Keep planning")}
          </button>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="wb-btn-secondary"
              disabled={busy || approval.answersPlan === false}
              onClick={() =>
                void submit({ kind: "approve_plan", acceptEdits: true })
              }
            >
              {t("Approve & accept edits")}
            </button>
            <button
              type="button"
              className="wb-btn-allow"
              disabled={busy || approval.answersPlan === false}
              onClick={() =>
                void submit({ kind: "approve_plan", acceptEdits: false })
              }
            >
              <Check size={14} /> {t("Approve plan")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wb-approval-card">
      <div className="wb-approval-head">
        <span className="wb-tool-tag">
          {approval.toolName || approval.badge || "Tool"}
        </span>
        <span>{approval.summary || approval.title}</span>
      </div>

      {(approval.input || approval.path || approval.detail) && (
        <div className="wb-code-box">
          {approval.input || approval.detail || approval.path}
        </div>
      )}

      {(approval.removed || approval.added) && (
        <div className="wb-code-box">
          {approval.removed && (
            <div className="wb-diff-del">
              {approval.removed
                .split("\n")
                .map((line) => `- ${line}`)
                .join("\n")}
            </div>
          )}
          {approval.added && (
            <div className="wb-diff-add">
              {approval.added
                .split("\n")
                .map((line) => `+ ${line}`)
                .join("\n")}
            </div>
          )}
        </div>
      )}

      <div className="wb-approval-actions">
        <button
          type="button"
          className="wb-btn-deny"
          disabled={busy}
          onClick={() => void submit({ kind: "deny" })}
        >
          <X size={14} /> {t("Deny")}
        </button>

        <div style={{ display: "flex", gap: 8 }}>
          {approval.allowsAlways && (
            <button
              type="button"
              className="wb-btn-secondary"
              disabled={busy}
              title={approval.alwaysAllowRule ?? undefined}
              onClick={() =>
                void submit({
                  kind: "always",
                  suggestion: approval.suggestions?.[0],
                })
              }
            >
              {t("Always allow")}
            </button>
          )}
          <button
            type="button"
            className="wb-btn-allow"
            disabled={busy}
            onClick={() => void submit({ kind: "allow" })}
          >
            <Check size={14} /> {approval.allowLabel || t("Allow")}
          </button>
        </div>
      </div>
    </div>
  );
}
