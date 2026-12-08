use crate::error::{AppError, AppResult};
use crate::vault::resolve_safe_path;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatusInfo {
    pub git_available: bool,
    pub is_repo: bool,
    pub branch: String,
    pub dirty_count: usize,
    pub has_commits: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitFile {
    pub status: String, // A, M, D, R
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitInfo {
    pub hash: String,
    pub short_hash: String,
    pub message: String,
    pub author: String,
    pub date: String,
    pub files: Vec<GitCommitFile>,
}

fn run_git(vault_path: &str, args: &[&str]) -> AppResult<String> {
    let mut cmd = Command::new("git");
    cmd.current_dir(vault_path)
        .args(["-c", "core.quotepath=false"])
        .args(args);
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = cmd.output().map_err(|e| {
        AppError::Custom(format!("无法执行 git 命令（请确认已安装 Git）: {}", e))
    })?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(AppError::Custom(if !stderr.is_empty() {
            stderr
        } else {
            stdout
        }))
    }
}

fn check_git_binary() -> bool {
    let mut cmd = Command::new("git");
    cmd.arg("--version");
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

fn ensure_local_identity(vault_path: &str) {
    if run_git(vault_path, &["config", "user.name"])
        .map(|s| s.trim().is_empty())
        .unwrap_or(true)
    {
        let _ = run_git(vault_path, &["config", "user.name", "Crysto"]);
    }
    if run_git(vault_path, &["config", "user.email"])
        .map(|s| s.trim().is_empty())
        .unwrap_or(true)
    {
        let _ = run_git(vault_path, &["config", "user.email", "crysto@local"]);
    }
}

pub fn git_status_impl(vault_path: &str) -> AppResult<GitStatusInfo> {
    let git_available = check_git_binary();
    if !git_available {
        return Ok(GitStatusInfo {
            git_available: false,
            is_repo: false,
            branch: String::new(),
            dirty_count: 0,
            has_commits: false,
        });
    }

    let git_dir = Path::new(vault_path).join(".git");
    if !git_dir.exists() {
        return Ok(GitStatusInfo {
            git_available: true,
            is_repo: false,
            branch: String::new(),
            dirty_count: 0,
            has_commits: false,
        });
    }

    let branch = run_git(vault_path, &["rev-parse", "--abbrev-ref", "HEAD"])
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|_| "main".to_string());

    let has_commits = run_git(vault_path, &["rev-parse", "--verify", "HEAD"]).is_ok();

    let porcelain = run_git(vault_path, &["status", "--porcelain"]).unwrap_or_default();
    let dirty_count = porcelain.lines().filter(|l| !l.trim().is_empty()).count();

    Ok(GitStatusInfo {
        git_available: true,
        is_repo: true,
        branch,
        dirty_count,
        has_commits,
    })
}

pub fn git_init_impl(vault_path: &str) -> AppResult<GitStatusInfo> {
    let root = Path::new(vault_path);
    if !root.exists() || !root.is_dir() {
        return Err(AppError::Custom("笔记库目录不存在".into()));
    }

    if !root.join(".git").exists() {
        run_git(vault_path, &["init", "-b", "main"])
            .or_else(|_| run_git(vault_path, &["init"]))?;
    }

    ensure_local_identity(vault_path);

    let gitignore_path = root.join(".gitignore");
    if !gitignore_path.exists() {
        fs::write(
            &gitignore_path,
            ".DS_Store\nThumbs.db\n*.crysto.tmp\n.trash/\n",
        )?;
    }

    // Create initial commit if no commits exist yet
    if run_git(vault_path, &["rev-parse", "--verify", "HEAD"]).is_err() {
        let _ = run_git(vault_path, &["add", "-A"]);
        let _ = run_git(
            vault_path,
            &["commit", "--allow-empty", "-m", "chore: initial vault snapshot"],
        );
    }

    git_status_impl(vault_path)
}

pub fn git_commit_snapshot_impl(
    vault_path: &str,
    message: &str,
    paths: Option<Vec<String>>,
) -> AppResult<Option<String>> {
    let status = git_status_impl(vault_path)?;
    if !status.git_available || !status.is_repo {
        return Ok(None);
    }

    ensure_local_identity(vault_path);

    if let Some(rel_paths) = paths {
        if !rel_paths.is_empty() {
            let mut add_args = vec!["add", "--"];
            let mut owned: Vec<String> = Vec::new();
            for p in rel_paths {
                let (_, norm) = resolve_safe_path(vault_path, &p)?;
                owned.push(norm);
            }
            for s in &owned {
                add_args.push(s.as_str());
            }
            run_git(vault_path, &add_args)?;
        } else {
            run_git(vault_path, &["add", "-A"])?;
        }
    } else {
        run_git(vault_path, &["add", "-A"])?;
    }

    // Check if there are staged changes
    let diff_cached = run_git(vault_path, &["diff", "--cached", "--name-only"])?;
    if diff_cached.trim().is_empty() {
        return Ok(None);
    }

    let safe_msg = if message.trim().is_empty() {
        "chore: vault snapshot"
    } else {
        message.trim()
    };
    run_git(vault_path, &["commit", "-m", safe_msg])?;
    let hash = run_git(vault_path, &["rev-parse", "--short", "HEAD"])?
        .trim()
        .to_string();
    Ok(Some(hash))
}

pub fn git_log_impl(
    vault_path: &str,
    rel_path: Option<String>,
    limit: Option<usize>,
) -> AppResult<Vec<GitCommitInfo>> {
    let status = git_status_impl(vault_path)?;
    if !status.git_available || !status.is_repo || !status.has_commits {
        return Ok(Vec::new());
    }

    let max_count = limit.unwrap_or(50).min(200);
    let max_flag = format!("-n{}", max_count);
    let mut args = vec![
        "log",
        &max_flag,
        "--name-status",
        "--date=iso-strict",
        "--pretty=format:===COMMIT===%n%H%n%h%n%an%n%ad%n%s",
    ];

    let normalized_path;
    if let Some(rp) = rel_path {
        if !rp.trim().is_empty() {
            let (_, norm) = resolve_safe_path(vault_path, &rp)?;
            normalized_path = norm;
            args.push("--");
            args.push(&normalized_path);
        }
    }

    let raw = run_git(vault_path, &args)?;
    let mut commits = Vec::new();

    for block in raw.split("===COMMIT===") {
        let block = block.trim();
        if block.is_empty() {
            continue;
        }
        let mut lines = block.lines();
        let hash = match lines.next() {
            Some(v) => v.trim().to_string(),
            None => continue,
        };
        let short_hash = lines.next().unwrap_or("").trim().to_string();
        let author = lines.next().unwrap_or("").trim().to_string();
        let date = lines.next().unwrap_or("").trim().to_string();
        let message = lines.next().unwrap_or("").trim().to_string();

        let mut files = Vec::new();
        for line in lines {
            let l = line.trim();
            if l.is_empty() {
                continue;
            }
            let mut parts = l.split('\t');
            if let (Some(st), Some(p1)) = (parts.next(), parts.next()) {
                let path = if st.starts_with('R') {
                    parts.next().unwrap_or(p1).to_string()
                } else {
                    p1.to_string()
                };
                files.push(GitCommitFile {
                    status: st.chars().next().unwrap_or('M').to_string(),
                    path,
                });
            }
        }

        commits.push(GitCommitInfo {
            hash,
            short_hash,
            message,
            author,
            date,
            files,
        });
    }

    Ok(commits)
}

pub fn git_get_file_at_commit_impl(
    vault_path: &str,
    commit_ref: &str,
    rel_path: &str,
) -> AppResult<Option<String>> {
    let (_, norm) = resolve_safe_path(vault_path, rel_path)?;
    let spec = format!("{}:{}", commit_ref.trim(), norm);
    match run_git(vault_path, &["show", &spec]) {
        Ok(content) => Ok(Some(content)),
        Err(_) => Ok(None),
    }
}

/// Non-destructive single-file restore: restores file content to `commit_hash` and creates a new commit.
pub fn git_restore_file_impl(
    vault_path: &str,
    commit_hash: &str,
    rel_path: &str,
) -> AppResult<String> {
    let (full_path, norm) = resolve_safe_path(vault_path, rel_path)?;
    ensure_local_identity(vault_path);

    // Save any dirty manual edits before rolling back
    let _ = git_commit_snapshot_impl(vault_path, "chore: auto-snapshot before file restore", None);

    let short = commit_hash.chars().take(7).collect::<String>();
    match git_get_file_at_commit_impl(vault_path, commit_hash, &norm)? {
        Some(content) => {
            if let Some(parent) = full_path.parent() {
                fs::create_dir_all(parent)?;
            }
            fs::write(&full_path, content)?;
        }
        None => {
            // File did not exist at that commit -> remove it
            if full_path.exists() {
                fs::remove_file(&full_path)?;
            }
        }
    }

    let msg = format!("revert: restore {} to {}", norm, short);
    let new_hash = git_commit_snapshot_impl(vault_path, &msg, Some(vec![norm]))?
        .unwrap_or_else(|| short);
    Ok(new_hash)
}

/// Non-destructive full-vault restore: restores working tree to `commit_hash` tree and commits a new snapshot.
pub fn git_restore_vault_impl(vault_path: &str, commit_hash: &str) -> AppResult<String> {
    ensure_local_identity(vault_path);

    // Save any dirty manual edits first
    let _ = git_commit_snapshot_impl(vault_path, "chore: auto-snapshot before vault restore", None);

    let short = commit_hash.chars().take(7).collect::<String>();
    // Replace index and working tree with the target commit's tree without moving HEAD
    run_git(vault_path, &["rm", "-rf", "--ignore-unmatch", "."])?;
    run_git(vault_path, &["checkout", commit_hash, "--", "."])?;

    let msg = format!("revert: restore vault to {}", short);
    let new_hash =
        git_commit_snapshot_impl(vault_path, &msg, None)?.unwrap_or_else(|| short);
    Ok(new_hash)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::{apply_note_change_impl, read_note_impl};
    use tempfile::tempdir;

    #[test]
    fn test_git_init_snapshot_and_nondestructive_restore() {
        let dir = tempdir().unwrap();
        let vp = dir.path().to_str().unwrap();

        let status = git_init_impl(vp).unwrap();
        assert!(status.is_repo);
        assert!(status.has_commits);

        apply_note_change_impl(vp, "note.md", "create", "# Version 1\nHello").unwrap();
        let c1 = git_commit_snapshot_impl(vp, "ai: create note v1", None)
            .unwrap()
            .unwrap();

        apply_note_change_impl(vp, "note.md", "update", "# Version 2\nUpdated").unwrap();
        let _c2 = git_commit_snapshot_impl(vp, "ai: update note v2", None)
            .unwrap()
            .unwrap();

        let logs = git_log_impl(vp, None, Some(10)).unwrap();
        assert!(logs.len() >= 3);

        let old_content = git_get_file_at_commit_impl(vp, &c1, "note.md")
            .unwrap()
            .unwrap();
        assert!(old_content.contains("Version 1"));

        // Restore single file non-destructively
        git_restore_file_impl(vp, &c1, "note.md").unwrap();
        let restored = read_note_impl(vp, "note.md").unwrap();
        assert!(restored.contains("Version 1"));

        // History should have grown rather than been destroyed
        let logs_after = git_log_impl(vp, None, Some(10)).unwrap();
        assert!(logs_after.len() > logs.len());
        assert!(logs_after[0].message.contains("revert: restore note.md"));
    }
}
