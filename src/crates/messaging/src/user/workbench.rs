//! Desktop workbench & workflow helper queries on `Messaging`.
use super::*;

/// Structured outcome when probing a user-sent prompt's turn in a session.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UserTurnProbe {
    pub done: bool,
    pub answer: Option<String>,
    pub outcome: Option<String>,
    pub turn_id: Option<String>,
    pub turn_cursor: u64,
}

/// Normalizes a client delivery session ID into Core's canonical session ID.
pub fn canonical_session_id(client: &str, session_id: &str, snapshot: &Value) -> String {
    let trimmed = session_id.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Some(found) = find_in(snapshot, client, trimmed) {
        if let Some(id) = found["id"].as_str().filter(|s| !s.is_empty()) {
            return id.to_owned();
        }
    }
    let prefixed = matches!(
        client,
        "antigravity"
            | "deepseek"
            | "cursor"
            | "trae"
            | "trae-cn"
            | "workbuddy"
            | "codebuddy"
            | "zcode"
            | "qoder"
            | "qoder-cn"
            | "qoder-work"
            | "kimi"
            | "opencode"
    );
    let prefix = format!("{client}:");
    if prefixed && !trimmed.starts_with(&prefix) {
        format!("{prefix}{trimmed}")
    } else {
        trimmed.to_owned()
    }
}

impl Messaging {
    /// Normalizes a raw delivery session ID to Core's canonical session ID.
    pub fn canonical_session_id(&self, client: &str, session_id: &str, host: &Host<'_>) -> String {
        canonical_session_id(client, session_id, host.snapshot)
    }

    /// Where `session_id`'s transcript currently ends (byte offset), if readable.
    pub fn user_transcript_end(
        &self,
        client: &str,
        session_id: &str,
        host: &Host<'_>,
    ) -> Option<u64> {
        let canonical = canonical_session_id(client, session_id, host.snapshot);
        transcript::end(host.query, &canonical)
    }

    /// Checks whether a user-sent prompt to `(client, session_id)` has finished
    /// its turn and returns structured probe metadata when found.
    #[allow(clippy::too_many_arguments)]
    pub fn user_turn_answer(
        &self,
        client: &str,
        session_id: &str,
        prompt: &str,
        cursor: Option<u64>,
        saved_turn_id: Option<&str>,
        sent_at_ms: i64,
        host: &Host<'_>,
    ) -> Option<UserTurnProbe> {
        let canonical = canonical_session_id(client, session_id, host.snapshot);
        let turn = saved_turn_id.map(|id| journal::Turn {
            id: Some(id.to_owned()),
            cursor: cursor.unwrap_or(0),
        });
        let probe = journal::Message {
            id: "workflow-probe".into(),
            kind: journal::Kind::Send,
            chain: "workflow-probe".into(),
            count: 1,
            from: journal::Party {
                client: AGENT_HUD.into(),
                session_id: String::new(),
                title: None,
            },
            to: journal::Party {
                client: client.to_owned(),
                session_id: canonical,
                title: None,
            },
            form: PromptForm::Own,
            reply_to: None,
            request_id: "workflow-probe".into(),
            sent_at_ms,
            cursor,
            fingerprint: transcript::fingerprint(prompt),
            state: "started".into(),
            reason: None,
            code: None,
            turn,
            answered: false,
            replied_by: None,
            steered_into: None,
            call: None,
            asked: false,
            ended_at_ms: None,
            checked: false,
            followed: false,
            follows: None,
            pick_up: false,
        };
        transcript::answer(host, &probe).map(|found| UserTurnProbe {
            done: found.done,
            answer: found.answer,
            outcome: found.outcome,
            turn_id: found.turn.id,
            turn_cursor: found.turn.cursor,
        })
    }

    /// Models each client offers for starting or continuing sessions in the
    /// native desktop workbench.
    pub fn user_models(&self, host: &Host<'_>) -> Result<Value> {
        self.models(&Value::Null, language(host.snapshot))
    }

    /// Cross-agent messages in the journal involving `(client, session_id)`, oldest first.
    pub fn user_exchanges(&self, client: Option<&str>, session_id: &str) -> Value {
        let matches_party = |party: &Party| match client {
            Some(c) if !c.is_empty() => {
                same_identity((&party.client, &party.session_id), (c, session_id))
            }
            _ => same_session(&party.session_id, session_id),
        };
        let rows = self
            .journal
            .messages()
            .filter(|message| matches_party(&message.from) || matches_party(&message.to))
            .map(|message| {
                let direction = if matches_party(&message.from) {
                    "outgoing"
                } else {
                    "incoming"
                };
                json!({
                    "id": message.id,
                    "kind": message.kind,
                    "direction": direction,
                    "from": message.from,
                    "to": message.to,
                    "replyTo": message.reply_to,
                    "sentAtMs": message.sent_at_ms,
                    "endedAtMs": message.ended_at_ms,
                    "state": message.state,
                    "reason": message.reason,
                    "answered": message.answered,
                    "repliedBy": message.replied_by,
                })
            })
            .collect::<Vec<_>>();
        json!({ "exchanges": rows })
    }
}
