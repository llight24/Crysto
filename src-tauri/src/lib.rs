mod db;
mod error;
mod git;
mod http_proxy;
mod scraper;
mod vault;

use db::{AppSettings, ChatMessageRecord, Conversation, DbState, ModelConfig, PendingChangeRecord};
use error::AppResult;
use git::{GitCommitInfo, GitStatusInfo};
use http_proxy::{HttpProxyRequest, HttpProxyResponse};
use scraper::ScrapedPage;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, State,
};
use vault::{FileNode, SearchHit, VaultIndexEntry};

#[tauri::command]
fn get_settings(db: State<'_, DbState>) -> AppResult<AppSettings> {
    db.get_settings()
}

#[tauri::command]
fn save_settings(db: State<'_, DbState>, settings: AppSettings) -> AppResult<()> {
    db.save_settings(&settings)
}

#[tauri::command]
fn list_models(db: State<'_, DbState>) -> AppResult<Vec<ModelConfig>> {
    db.list_models()
}

#[tauri::command]
fn upsert_model(db: State<'_, DbState>, model: ModelConfig) -> AppResult<()> {
    db.upsert_model(&model)
}

#[tauri::command]
fn delete_model(db: State<'_, DbState>, id: String) -> AppResult<()> {
    db.delete_model(&id)
}

#[tauri::command]
fn list_conversations(db: State<'_, DbState>) -> AppResult<Vec<Conversation>> {
    db.list_conversations()
}

#[tauri::command]
fn upsert_conversation(db: State<'_, DbState>, conv: Conversation) -> AppResult<()> {
    db.upsert_conversation(&conv)
}

#[tauri::command]
fn delete_conversation(db: State<'_, DbState>, id: String) -> AppResult<()> {
    db.delete_conversation(&id)
}

#[tauri::command]
fn list_messages(
    db: State<'_, DbState>,
    conversation_id: String,
) -> AppResult<Vec<ChatMessageRecord>> {
    db.list_messages(&conversation_id)
}

#[tauri::command]
fn save_message(db: State<'_, DbState>, msg: ChatMessageRecord) -> AppResult<()> {
    db.save_message(&msg)
}

#[tauri::command]
fn list_pending_changes(db: State<'_, DbState>) -> AppResult<Vec<PendingChangeRecord>> {
    db.list_pending_changes()
}

#[tauri::command]
fn upsert_pending_change(db: State<'_, DbState>, change: PendingChangeRecord) -> AppResult<()> {
    db.upsert_pending_change(&change)
}

#[tauri::command]
fn update_pending_change_status(
    db: State<'_, DbState>,
    id: String,
    status: String,
) -> AppResult<()> {
    db.update_pending_change_status(&id, &status)
}

// Vault commands
#[tauri::command]
fn scan_vault(vault_path: String) -> AppResult<Vec<FileNode>> {
    vault::scan_vault_impl(&vault_path)
}

#[tauri::command]
fn get_vault_index(vault_path: String) -> AppResult<Vec<VaultIndexEntry>> {
    vault::get_vault_index_impl(&vault_path)
}

#[tauri::command]
fn read_note(vault_path: String, rel_path: String) -> AppResult<String> {
    vault::read_note_impl(&vault_path, &rel_path)
}

#[tauri::command]
fn search_notes(vault_path: String, query: String) -> AppResult<Vec<SearchHit>> {
    vault::search_notes_impl(&vault_path, &query)
}

#[tauri::command]
fn apply_note_change(
    vault_path: String,
    rel_path: String,
    action: String,
    content: String,
    commit_message: Option<String>,
    auto_commit: Option<bool>,
) -> AppResult<String> {
    // If auto_commit is enabled and git repo has dirty manual edits, snapshot them first
    let should_commit = auto_commit.unwrap_or(false);
    if should_commit {
        if let Ok(status) = git::git_status_impl(&vault_path) {
            if status.git_available && status.is_repo && status.dirty_count > 0 {
                let _ = git::git_commit_snapshot_impl(
                    &vault_path,
                    "chore: manual edits before AI apply",
                    None,
                );
            }
        }
    }

    let normalized = vault::apply_note_change_impl(&vault_path, &rel_path, &action, &content)?;

    if should_commit {
        let msg = commit_message.unwrap_or_else(|| format!("ai: {} {}", action, normalized));
        let _ = git::git_commit_snapshot_impl(&vault_path, &msg, Some(vec![normalized.clone()]));
    }

    Ok(normalized)
}

#[tauri::command]
fn move_note(
    vault_path: String,
    from_rel_path: String,
    to_rel_path: String,
    auto_commit: Option<bool>,
) -> AppResult<String> {
    let (norm_from, norm_to) = vault::move_note_impl(&vault_path, &from_rel_path, &to_rel_path)?;

    if auto_commit.unwrap_or(false) && norm_from != norm_to {
        let msg = format!("move: {} -> {}", norm_from, norm_to);
        let _ = git::git_commit_snapshot_impl(
            &vault_path,
            &msg,
            Some(vec![norm_from, norm_to.clone()]),
        );
    }

    Ok(norm_to)
}

// Scraper command
#[tauri::command]
async fn fetch_url_as_markdown(url: String) -> AppResult<ScrapedPage> {
    scraper::fetch_url_as_markdown_impl(&url).await
}

// HTTP proxy command for LLM API calls (bypasses WebView CORS / Cloudflare preflight blocks)
#[tauri::command]
async fn http_request(request: HttpProxyRequest) -> AppResult<HttpProxyResponse> {
    http_proxy::http_request_impl(request).await
}

// Git commands
#[tauri::command]
fn git_status(vault_path: String) -> AppResult<GitStatusInfo> {
    git::git_status_impl(&vault_path)
}

#[tauri::command]
fn git_init(vault_path: String) -> AppResult<GitStatusInfo> {
    git::git_init_impl(&vault_path)
}

#[tauri::command]
fn git_commit_snapshot(
    vault_path: String,
    message: String,
    paths: Option<Vec<String>>,
) -> AppResult<Option<String>> {
    git::git_commit_snapshot_impl(&vault_path, &message, paths)
}

#[tauri::command]
fn git_log(
    vault_path: String,
    rel_path: Option<String>,
    limit: Option<usize>,
) -> AppResult<Vec<GitCommitInfo>> {
    git::git_log_impl(&vault_path, rel_path, limit)
}

#[tauri::command]
fn git_get_file_at_commit(
    vault_path: String,
    commit_ref: String,
    rel_path: String,
) -> AppResult<Option<String>> {
    git::git_get_file_at_commit_impl(&vault_path, &commit_ref, &rel_path)
}

#[tauri::command]
fn git_restore_file(
    vault_path: String,
    commit_hash: String,
    rel_path: String,
) -> AppResult<String> {
    git::git_restore_file_impl(&vault_path, &commit_hash, &rel_path)
}

#[tauri::command]
fn git_restore_vault(vault_path: String, commit_hash: String) -> AppResult<String> {
    git::git_restore_vault_impl(&vault_path, &commit_hash)
}

#[tauri::command]
fn list_system_fonts() -> Vec<String> {
    use std::collections::BTreeSet;
    use std::process::Command;

    #[cfg(target_os = "windows")]
    let output = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
    };

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("fc-list").args([":", "family"]).output();

    let mut set = BTreeSet::new();
    if let Ok(out) = output {
        if out.status.success() {
            let stdout = String::from_utf8_lossy(&out.stdout);
            for line in stdout.lines() {
                for part in line.split(',') {
                    let trimmed = part.trim();
                    if !trimmed.is_empty() && !trimmed.starts_with('@') {
                        set.insert(trimmed.to_string());
                    }
                }
            }
        }
    }

    set.into_iter().collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let db_path = app_data_dir.join("crysto.db");
            let db_state = DbState::open(&db_path)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))?;
            app.manage(db_state);

            // System tray icon using the app icon generated from icon/app_icon.svg
            let show_item = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出 Crysto", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&tray_menu)
                .tooltip("Crysto — 本地优先的 AI 笔记库")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            tray_builder.build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            list_models,
            upsert_model,
            delete_model,
            list_conversations,
            upsert_conversation,
            delete_conversation,
            list_messages,
            save_message,
            list_pending_changes,
            upsert_pending_change,
            update_pending_change_status,
            scan_vault,
            get_vault_index,
            read_note,
            search_notes,
            apply_note_change,
            move_note,
            fetch_url_as_markdown,
            http_request,
            git_status,
            git_init,
            git_commit_snapshot,
            git_log,
            git_get_file_at_commit,
            git_restore_file,
            git_restore_vault,
            list_system_fonts,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Crysto Tauri application");
}
