//! One session in full: its head, totals, turns and calls, and where its
//! transcript is.
use super::log_session;
use crate::l10n::tr;
use crate::*;

impl AgentHudCore {
    pub(crate) fn titled_session(
        &self,
        log: &LogHead,
        now: i64,
        child: Option<i64>,
        family: &session_breakdown::Family,
        currency: Option<&str>,
    ) -> Value {
        let mut value = self.presentation(now).session(log, child);
        Self::session_totals(&mut value, log, family, currency);
        if let Some(proj) = self.usage_projection.as_ref() {
            if let Some(title) = proj.titles.get(&log.id) {
                value["title"] = json!(title);
            }
            if let Some(pct) = proj.context_percents.get(&log.id) {
                value["contextPercent"] = json!(*pct);
            }
        }
        value
    }

    pub(crate) fn session_detail(&mut self, params: Value) -> Result<Value, String> {
        let id = params["id"].as_str().ok_or("Session ID is required")?;
        let now = Utc::now().timestamp_millis();
        self.refresh_sessions_revision(now);
        // The selected logs once: the listed ones are among them. Each look
        // maps every selected path, thousands of them (2026-12-07: most of
        // the product worker's pass).
        let every = self.selected();
        let logs = match &self.usage_projection {
            Some(projection) => every
                .iter()
                .copied()
                .filter(|head| projection.lists(head))
                .collect(),
            None => self.listed_sessions(),
        };
        // An archived one is read as it was, until it is restored.
        let put_away = |log: &&LogHead| {
            let projection = self.usage_projection.as_ref();
            log.id == id && projection.is_some_and(|kept| kept.archived(log))
        };
        let selected = logs.iter().copied().find(|log| log.id == id);
        let archived = selected.is_none();
        let selected = selected.or_else(|| every.iter().copied().find(put_away));
        let Some(selected) = selected else {
            if let Some(detail) = self.claude_project_detail(id, now) {
                return Ok(detail);
            }
            let existing = self.known_sessions();
            let session = self
                .hook_events
                .extra_sessions(now, 30, &existing)
                .into_iter()
                .find(|session| {
                    session["id"] == id
                        && self
                            .enabled
                            .get(session["source"].as_str().unwrap_or(""))
                            .copied()
                            .unwrap_or(true)
                })
                .ok_or("Session was not found; refresh first")?;
            let session = self.protect_claude_project_extra(session);
            return Ok(
                json!({"session":session,"usage":Usage::default().json(),"turns":[],"calls":[],"parent":null,"children":[]}),
            );
        };
        let child_activity = Self::active_subagents(&logs, now);
        let source = selected.source.clone();
        let path = selected.path.clone();
        let family = session_breakdown::Family::new(&every);
        let currency = self.deepseek_account_currency();
        let subagents = family.descendants(&source, id);
        // The session's own logs: each segment of a session Codex split
        // across several rollouts, earliest first, else its one log.
        let segments = family.own(selected);
        let breakdown = match &self.database {
            Some(db) => {
                Self::session_breakdown(db, &segments, &subagents, params["turn"].as_str())?
            }
            None => None,
        };
        let mut totals = json!({});
        Self::session_totals(&mut totals, selected, &family, currency.as_deref());
        // The sub-agents' part of the session's tokens (agent-hud-native-open's
        // "含子 agent" note) and Codex's auto-reviews' apart, from the same
        // logs as the total.
        let (_, helped) = family.usage(selected);
        let (subagent_usage, reviews) = family.parts(selected);
        let tokens = crate::session_usage::tokens_json;
        // The session's own logs apart from the logs under it, which `usage` adds.
        let own = helped.map(|_| tokens(family.own_usage(selected)));
        let reviews = reviews.map(|(count, usage)| json!({"count":count,"tokens":tokens(usage)}));
        // A split session began when its first segment did.
        let started_at = segments
            .first()
            .filter(|first| first.path != path)
            .and_then(|first| first.live.started_at());
        let own_paths = segments
            .iter()
            .map(|log| log.path.to_string_lossy().into_owned())
            .collect::<Vec<_>>();
        // Read messages from the available segments, ending at the selected one.
        let earlier = segments
            .iter()
            .filter(|log| !log.gone && log.path != path)
            .map(|log| log.path.clone())
            .collect::<Vec<_>>();
        let credits = self.session_credits(id);
        let parent = selected
            .live
            .parent_id
            .as_deref()
            .and_then(|id| {
                logs.iter()
                    .copied()
                    .find(|log| log.id == id && log.source == source)
            })
            .map(|log| {
                self.titled_session(
                    log,
                    now,
                    child_activity
                        .get(&(log.source.as_str(), log.id.as_str()))
                        .copied(),
                    &family,
                    currency.as_deref(),
                )
            });
        let mut children = logs
            .iter()
            .copied()
            .filter(|log| log.source == source && log.live.parent_id.as_deref() == Some(id))
            .map(|log| {
                self.titled_session(
                    log,
                    now,
                    child_activity
                        .get(&(log.source.as_str(), log.id.as_str()))
                        .copied(),
                    &family,
                    currency.as_deref(),
                )
            })
            .collect::<Vec<_>>();
        children.sort_unstable_by(|a, b| {
            b["updatedAt"]
                .as_str()
                .cmp(&a["updatedAt"].as_str())
                .then_with(|| a["source"].as_str().cmp(&b["source"].as_str()))
                .then_with(|| a["id"].as_str().cmp(&b["id"].as_str()))
        });
        let child = child_activity.get(&(source.as_str(), id)).copied();
        let title = self
            .usage_projection
            .as_ref()
            .and_then(|p| p.titles.get(id))
            .cloned();
        // Where an archived one is archived; a sub-agent goes with its session.
        let mut place = json!({});
        let kept = self.usage_projection.as_ref();
        if let Some(kept) = kept.filter(|_| archived && selected.live.parent_id.is_none()) {
            self.say_where(selected, kept.directory.state(&path), &mut place);
        }
        let (log, bytes) = self.load_parser(&path)?;
        let mut session = log_session(&log, now, child);
        // Only the selected thread, in the Codex home that owns this rollout.
        if source == "codex" {
            let home = self
                .provider_roots
                .iter()
                .find(|(root, provider)| *provider == "codex" && path.starts_with(root))
                .and_then(|(root, _)| root.parent());
            if let Some((model, effort)) = home.and_then(|home| codex_settings(home, id)) {
                session["currentModel"] = json!(model);
                session["reasoningEffort"] = json!(effort);
            }
        }
        self.presentation(now).overlay(
            &mut session,
            metering::date_ms(&log.updated),
            log.client.as_deref(),
            &log.prompts,
        );
        let origin = log.live.claude_project_origin.as_ref();
        self.client_sessions().overlay_project(&mut session, origin);
        if let Some(title) = title {
            session["title"] = json!(title);
        }
        for (key, value) in totals.as_object().unwrap() {
            session[key] = value.clone();
        }
        if archived {
            session["archived"] = json!(true);
            for (key, value) in place.as_object().unwrap() {
                session[key] = value.clone();
            }
        }
        session["startedAt"] = started_at
            .or_else(|| log.live.started_at())
            .and_then(DateTime::<Utc>::from_timestamp_millis)
            .map(|at| json!(at.to_rfc3339()))
            .unwrap_or(Value::Null);
        let cursor = params
            .get("messageCursor")
            .map(|v| {
                v.as_u64()
                    .ok_or("messageCursor must be a nonnegative byte offset")
            })
            .transpose()?
            .unwrap_or(0);
        let limit = params
            .get("messageLimit")
            .map(|v| {
                v.as_u64()
                    .filter(|n| *n > 0)
                    .ok_or("messageLimit must be positive")
            })
            .transpose()?
            .unwrap_or(100)
            .min(200) as usize;
        let paths = earlier
            .iter()
            .map(PathBuf::as_path)
            .chain([log.origin_path.as_deref().unwrap_or(&path)])
            .collect::<Vec<_>>();
        let page = conversation::segmented_page(
            &paths,
            &source,
            &log.id,
            cursor,
            limit,
            params["messageTail"] == true,
            &mut self.conversations,
            &mut self.conversation_context,
        );
        let usage = session["usage"].clone();
        let mut result = json!({"session":session,"usage":usage,"own":own,"subagents":subagent_usage.map(tokens),"reviews":reviews,"turns":log.turns,"calls":[],"parent":parent,"children":children,"credits":credits});
        // The ledger's breakdown replaces the parser's recent usage entries.
        if let Some(breakdown) = breakdown {
            for (key, value) in breakdown.as_object().unwrap() {
                result[key] = value.clone();
            }
        }
        match page {
            Ok(page) => {
                for (key, value) in page.as_object().unwrap() {
                    result[key] = value.clone();
                }
                if source == agent_hud_agents::qoder::QODER.id
                    && agent_hud_agents::qoder::events::session_id(&path).is_some()
                {
                    result["messageNotice"] = json!(tr!(
                        "Qoder's runtime log contains prompt previews but no reply text."
                    ));
                }
            }
            Err(error) => {
                result["messages"] = json!([]);
                result["messageNotice"] = json!(error);
            }
        }
        if let Some(database) = &self.database {
            let offset = params
                .get("callOffset")
                .map(|v| v.as_u64().ok_or("callOffset must be nonnegative"))
                .transpose()?
                .unwrap_or(0)
                .min(i64::MAX as u64);
            let limit = params
                .get("callLimit")
                .map(|v| {
                    v.as_u64()
                        .filter(|n| *n > 0)
                        .ok_or("callLimit must be positive")
                })
                .transpose()?
                .unwrap_or(200)
                .min(500);
            let (total, calls) =
                metering::session_calls(database, &own_paths, &source, offset, limit)?;
            let next = offset + calls.len() as u64;
            result["calls"] = json!(calls);
            result["callsTotal"] = json!(total);
            result["nextCallOffset"] = json!((next < total).then_some(next));
        }
        self.parser_cache.insert(log, bytes);
        Ok(result)
    }
}

impl crate::AgentHudCore {
    pub fn transcript_path(&self, id: &str) -> Result<PathBuf, String> {
        // A split session reveals its newest segment still on disk.
        let log = self
            .selected()
            .into_iter()
            .filter(|log| log.id == id && !log.gone)
            .max_by_key(|log| crate::usage::segment(log))
            .ok_or_else(|| tr!("Session was not found; refresh first"))?;
        let path = log
            .origin_path
            .as_ref()
            .unwrap_or(&log.path)
            .canonicalize()
            .map_err(|e| e.to_string())?;
        let allowed = self
            .provider_roots
            .iter()
            .filter_map(|(root, _)| root.canonicalize().ok())
            .any(|root| path.starts_with(root));
        if !allowed {
            return Err(tr!(
                "Transcript no longer belongs to an enabled local provider directory"
            ));
        }
        Ok(path)
    }
}

// The session log identifies the last response, which can precede a model change.
// Older versions and busy databases simply leave these optional fields unknown.
fn codex_settings(home: &std::path::Path, id: &str) -> Option<(Option<String>, Option<String>)> {
    use rusqlite::{Connection, OpenFlags};
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let db = Connection::open_with_flags(home.join("state_5.sqlite"), flags).ok()?;
    db.busy_timeout(std::time::Duration::ZERO).ok()?;
    db.query_row(
        "SELECT model, reasoning_effort FROM threads WHERE id = ?1",
        [id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .ok()
}

#[test]
fn codex_settings_only_read_the_selected_thread() {
    let home = tempfile::tempdir().unwrap();
    let file = home.path().join("state_5.sqlite");
    assert_eq!(codex_settings(home.path(), "one"), None);
    assert!(!file.exists());
    let db = rusqlite::Connection::open(file).unwrap();
    db.execute_batch(
        "CREATE TABLE threads(id TEXT PRIMARY KEY, model TEXT, reasoning_effort TEXT);
         INSERT INTO threads VALUES ('one','m1','high'), ('two','m2',NULL);",
    )
    .unwrap();
    assert_eq!(
        codex_settings(home.path(), "one"),
        Some((Some("m1".into()), Some("high".into())))
    );
    assert_eq!(
        codex_settings(home.path(), "two"),
        Some((Some("m2".into()), None))
    );
    assert_eq!(codex_settings(home.path(), "missing"), None);
}
