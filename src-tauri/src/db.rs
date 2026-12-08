use crate::error::AppResult;
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

pub struct DbState {
    pub conn: Mutex<Connection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelCapabilities {
    pub text: bool,
    pub vision: bool,
    pub tools: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelConfig {
    pub id: String,
    pub name: String,
    pub base_url: String,
    pub api_key: String,
    pub model_id: String,
    pub capabilities: ModelCapabilities,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub vault_path: String,
    pub active_model_id: Option<String>,
    pub theme: String,
    pub auto_git_commit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversation {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessageRecord {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    pub attachments_json: String,
    pub changes_json: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingChangeRecord {
    pub id: String,
    pub conversation_id: String,
    pub path: String,
    pub action: String, // create | update | delete
    pub original_content: String,
    pub proposed_content: String,
    pub reason: String,
    pub status: String, // pending | accepted | rejected
    pub created_at: String,
}

impl DbState {
    pub fn open(db_path: &Path) -> AppResult<Self> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(db_path)?;
        let state = Self {
            conn: Mutex::new(conn),
        };
        state.init_schema()?;
        Ok(state)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        let state = Self {
            conn: Mutex::new(conn),
        };
        state.init_schema()?;
        Ok(state)
    }

    fn init_schema(&self) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS models (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                base_url TEXT NOT NULL,
                api_key TEXT NOT NULL,
                model_id TEXT NOT NULL,
                supports_text INTEGER NOT NULL DEFAULT 1,
                supports_vision INTEGER NOT NULL DEFAULT 0,
                supports_tools INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                attachments_json TEXT NOT NULL DEFAULT '[]',
                changes_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS pending_changes (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                path TEXT NOT NULL,
                action TEXT NOT NULL,
                original_content TEXT NOT NULL,
                proposed_content TEXT NOT NULL,
                reason TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                created_at TEXT NOT NULL
            );
            ",
        )?;
        Ok(())
    }

    pub fn get_settings(&self) -> AppResult<AppSettings> {
        let conn = self.conn.lock().unwrap();
        let get_val = |k: &str| -> Option<String> {
            conn.query_row("SELECT value FROM settings WHERE key = ?1", [k], |row| {
                row.get(0)
            })
            .optional()
            .ok()
            .flatten()
        };

        Ok(AppSettings {
            vault_path: get_val("vault_path").unwrap_or_default(),
            active_model_id: get_val("active_model_id").filter(|s| !s.is_empty()),
            theme: get_val("theme").unwrap_or_else(|| "dark".to_string()),
            auto_git_commit: get_val("auto_git_commit")
                .map(|v| v != "false")
                .unwrap_or(true),
        })
    }

    pub fn save_settings(&self, settings: &AppSettings) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        let pairs = [
            ("vault_path", settings.vault_path.clone()),
            (
                "active_model_id",
                settings.active_model_id.clone().unwrap_or_default(),
            ),
            ("theme", settings.theme.clone()),
            (
                "auto_git_commit",
                if settings.auto_git_commit {
                    "true".to_string()
                } else {
                    "false".to_string()
                },
            ),
        ];
        for (k, v) in pairs {
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![k, v],
            )?;
        }
        Ok(())
    }

    pub fn list_models(&self) -> AppResult<Vec<ModelConfig>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, base_url, api_key, model_id, supports_text, supports_vision, supports_tools, created_at FROM models ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(ModelConfig {
                id: row.get(0)?,
                name: row.get(1)?,
                base_url: row.get(2)?,
                api_key: row.get(3)?,
                model_id: row.get(4)?,
                capabilities: ModelCapabilities {
                    text: row.get::<_, i32>(5)? != 0,
                    vision: row.get::<_, i32>(6)? != 0,
                    tools: row.get::<_, i32>(7)? != 0,
                },
                created_at: row.get(8)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn upsert_model(&self, model: &ModelConfig) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO models (id, name, base_url, api_key, model_id, supports_text, supports_vision, supports_tools, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               base_url = excluded.base_url,
               api_key = excluded.api_key,
               model_id = excluded.model_id,
               supports_text = excluded.supports_text,
               supports_vision = excluded.supports_vision,
               supports_tools = excluded.supports_tools",
            params![
                model.id,
                model.name,
                model.base_url,
                model.api_key,
                model.model_id,
                if model.capabilities.text { 1 } else { 0 },
                if model.capabilities.vision { 1 } else { 0 },
                if model.capabilities.tools { 1 } else { 0 },
                model.created_at,
            ],
        )?;
        Ok(())
    }

    pub fn delete_model(&self, id: &str) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM models WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn list_conversations(&self) -> AppResult<Vec<Conversation>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, title, created_at, updated_at FROM conversations ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(Conversation {
                id: row.get(0)?,
                title: row.get(1)?,
                created_at: row.get(2)?,
                updated_at: row.get(3)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn upsert_conversation(&self, conv: &Conversation) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at",
            params![conv.id, conv.title, conv.created_at, conv.updated_at],
        )?;
        Ok(())
    }

    pub fn delete_conversation(&self, id: &str) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM messages WHERE conversation_id = ?1", [id])?;
        conn.execute("DELETE FROM conversations WHERE id = ?1", [id])?;
        Ok(())
    }

    pub fn list_messages(&self, conversation_id: &str) -> AppResult<Vec<ChatMessageRecord>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, conversation_id, role, content, attachments_json, changes_json, created_at
             FROM messages WHERE conversation_id = ?1 ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([conversation_id], |row| {
            Ok(ChatMessageRecord {
                id: row.get(0)?,
                conversation_id: row.get(1)?,
                role: row.get(2)?,
                content: row.get(3)?,
                attachments_json: row.get(4)?,
                changes_json: row.get(5)?,
                created_at: row.get(6)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn save_message(&self, msg: &ChatMessageRecord) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO messages (id, conversation_id, role, content, attachments_json, changes_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET
               content = excluded.content,
               attachments_json = excluded.attachments_json,
               changes_json = excluded.changes_json",
            params![
                msg.id,
                msg.conversation_id,
                msg.role,
                msg.content,
                msg.attachments_json,
                msg.changes_json,
                msg.created_at,
            ],
        )?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE conversations SET updated_at = ?1 WHERE id = ?2",
            params![now, msg.conversation_id],
        )?;
        Ok(())
    }

    pub fn list_pending_changes(&self) -> AppResult<Vec<PendingChangeRecord>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, conversation_id, path, action, original_content, proposed_content, reason, status, created_at
             FROM pending_changes WHERE status = 'pending' ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(PendingChangeRecord {
                id: row.get(0)?,
                conversation_id: row.get(1)?,
                path: row.get(2)?,
                action: row.get(3)?,
                original_content: row.get(4)?,
                proposed_content: row.get(5)?,
                reason: row.get(6)?,
                status: row.get(7)?,
                created_at: row.get(8)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn upsert_pending_change(&self, change: &PendingChangeRecord) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO pending_changes (id, conversation_id, path, action, original_content, proposed_content, reason, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(id) DO UPDATE SET
               proposed_content = excluded.proposed_content,
               reason = excluded.reason,
               status = excluded.status",
            params![
                change.id,
                change.conversation_id,
                change.path,
                change.action,
                change.original_content,
                change.proposed_content,
                change.reason,
                change.status,
                change.created_at,
            ],
        )?;
        Ok(())
    }

    pub fn update_pending_change_status(&self, id: &str, status: &str) -> AppResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE pending_changes SET status = ?1 WHERE id = ?2",
            params![status, id],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_db_models_conversations_and_pending_changes() {
        let db = DbState::open_in_memory().unwrap();

        let model = ModelConfig {
            id: "m1".into(),
            name: "GPT-4o".into(),
            base_url: "https://api.openai.com/v1".into(),
            api_key: "sk-test".into(),
            model_id: "gpt-4o".into(),
            capabilities: ModelCapabilities {
                text: true,
                vision: true,
                tools: true,
            },
            created_at: Utc::now().to_rfc3339(),
        };
        db.upsert_model(&model).unwrap();
        let models = db.list_models().unwrap();
        assert_eq!(models.len(), 1);
        assert!(models[0].capabilities.vision);

        let conv = Conversation {
            id: "c1".into(),
            title: "Test Chat".into(),
            created_at: Utc::now().to_rfc3339(),
            updated_at: Utc::now().to_rfc3339(),
        };
        db.upsert_conversation(&conv).unwrap();
        assert_eq!(db.list_conversations().unwrap().len(), 1);

        let pc = PendingChangeRecord {
            id: "p1".into(),
            conversation_id: "c1".into(),
            path: "notes/a.md".into(),
            action: "create".into(),
            original_content: "".into(),
            proposed_content: "# Hello".into(),
            reason: "New note".into(),
            status: "pending".into(),
            created_at: Utc::now().to_rfc3339(),
        };
        db.upsert_pending_change(&pc).unwrap();
        assert_eq!(db.list_pending_changes().unwrap().len(), 1);

        db.update_pending_change_status("p1", "accepted").unwrap();
        assert_eq!(db.list_pending_changes().unwrap().len(), 0);
    }
}
