use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileNode {
    pub name: String,
    pub path: String, // relative POSIX path inside vault
    pub is_dir: bool,
    pub children: Option<Vec<FileNode>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultIndexEntry {
    pub path: String,
    pub title: String,
    pub tags: Vec<String>,
    pub excerpt: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub path: String,
    pub line_number: usize,
    pub snippet: String,
}

const IGNORED_DIRS: &[&str] = &[".git", ".obsidian", "node_modules", ".trash", "target"];

fn is_ignored_name(name: &str) -> bool {
    IGNORED_DIRS.contains(&name) || name.starts_with('.')
}

/// Normalize a relative path inside the vault and block any path traversal (`..`, absolute, or prefix).
pub fn resolve_safe_path(vault_path: &str, rel_path: &str) -> AppResult<(PathBuf, String)> {
    let vault_root = PathBuf::from(vault_path);
    if !vault_root.exists() || !vault_root.is_dir() {
        return Err(AppError::Custom(format!(
            "笔记库目录不存在或不是有效文件夹: {}",
            vault_path
        )));
    }

    let cleaned = rel_path.trim().replace('\\', "/");
    let trimmed = cleaned.trim_start_matches("./");
    if trimmed.is_empty() {
        return Err(AppError::Custom("文件路径不能为空".into()));
    }

    let rel = Path::new(trimmed);
    let mut normalized_parts: Vec<String> = Vec::new();
    for comp in rel.components() {
        match comp {
            Component::Normal(os) => {
                let s = os.to_string_lossy().to_string();
                if s == ".git" || s.contains('\0') {
                    return Err(AppError::Custom("不允许访问 .git 或非法路径".into()));
                }
                normalized_parts.push(s);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::Custom(format!(
                    "检测到不安全的路径穿越请求: {}",
                    rel_path
                )));
            }
        }
    }

    if normalized_parts.is_empty() {
        return Err(AppError::Custom("无效的相对路径".into()));
    }

    let normalized_posix = normalized_parts.join("/");
    let full_path = vault_root.join(PathBuf::from(&normalized_posix));
    Ok((full_path, normalized_posix))
}

#[derive(Default)]
struct DirTreeBuilder {
    dirs: BTreeMap<String, DirTreeBuilder>,
    files: BTreeMap<String, String>,
}

impl DirTreeBuilder {
    fn insert(&mut self, parts: &[&str], full_rel: &str) {
        if parts.is_empty() {
            return;
        }
        if parts.len() == 1 {
            self.files
                .insert(parts[0].to_string(), full_rel.to_string());
        } else {
            let entry = self.dirs.entry(parts[0].to_string()).or_default();
            entry.insert(&parts[1..], full_rel);
        }
    }

    fn into_nodes(self, prefix: &str) -> Vec<FileNode> {
        let mut nodes = Vec::new();
        for (dir_name, child_builder) in self.dirs {
            let dir_path = if prefix.is_empty() {
                dir_name.clone()
            } else {
                format!("{}/{}", prefix, dir_name)
            };
            let children = child_builder.into_nodes(&dir_path);
            nodes.push(FileNode {
                name: dir_name,
                path: dir_path,
                is_dir: true,
                children: Some(children),
            });
        }
        for (file_name, rel_path) in self.files {
            nodes.push(FileNode {
                name: file_name,
                path: rel_path,
                is_dir: false,
                children: None,
            });
        }
        nodes
    }
}

pub fn scan_vault_impl(vault_path: &str) -> AppResult<Vec<FileNode>> {
    let root = PathBuf::from(vault_path);
    if !root.exists() || !root.is_dir() {
        return Err(AppError::Custom(format!(
            "笔记库目录不存在: {}",
            vault_path
        )));
    }

    let mut builder = DirTreeBuilder::default();

    for entry in WalkDir::new(&root)
        .min_depth(1)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !is_ignored_name(&name)
        })
    {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if entry.file_type().is_file() {
            let path = entry.path();
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if ext == "md" || ext == "markdown" || ext == "txt" {
                if let Ok(rel) = path.strip_prefix(&root) {
                    let rel_posix = rel
                        .components()
                        .map(|c| c.as_os_str().to_string_lossy().to_string())
                        .collect::<Vec<_>>()
                        .join("/");
                    let parts: Vec<&str> = rel_posix.split('/').collect();
                    builder.insert(&parts, &rel_posix);
                }
            }
        }
    }

    Ok(builder.into_nodes(""))
}

fn extract_title_tags_excerpt(rel_path: &str, content: &str) -> (String, Vec<String>, String) {
    let mut title = Path::new(rel_path)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| rel_path.to_string());
    let mut tags: Vec<String> = Vec::new();
    let mut body_lines: Vec<&str> = Vec::new();

    let lines: Vec<&str> = content.lines().collect();
    let mut idx = 0;

    // Parse simple YAML frontmatter if present
    if lines.first().map(|l| l.trim()) == Some("---") {
        idx = 1;
        while idx < lines.len() && lines[idx].trim() != "---" {
            let line = lines[idx].trim();
            if let Some(rest) = line.strip_prefix("title:") {
                let t = rest.trim().trim_matches('"').trim_matches('\'');
                if !t.is_empty() {
                    title = t.to_string();
                }
            } else if let Some(rest) = line.strip_prefix("tags:") {
                let cleaned = rest.trim().trim_start_matches('[').trim_end_matches(']');
                for tag in cleaned.split(',') {
                    let t = tag.trim().trim_matches('"').trim_matches('\'');
                    if !t.is_empty() {
                        tags.push(t.to_string());
                    }
                }
            }
            idx += 1;
        }
        if idx < lines.len() {
            idx += 1;
        }
    }

    let mut found_h1 = false;
    for &line in &lines[idx..] {
        let trimmed = line.trim();
        if !found_h1 && trimmed.starts_with("# ") {
            title = trimmed.trim_start_matches("# ").trim().to_string();
            found_h1 = true;
            continue;
        }
        if !trimmed.is_empty() {
            body_lines.push(trimmed);
        }
        if body_lines.len() >= 6 {
            break;
        }
    }

    let excerpt: String = body_lines.join(" ").chars().take(180).collect();
    (title, tags, excerpt)
}

pub fn get_vault_index_impl(vault_path: &str) -> AppResult<Vec<VaultIndexEntry>> {
    let root = PathBuf::from(vault_path);
    if !root.exists() || !root.is_dir() {
        return Err(AppError::Custom(format!(
            "笔记库目录不存在: {}",
            vault_path
        )));
    }

    let mut entries = Vec::new();
    for entry in WalkDir::new(&root)
        .min_depth(1)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !is_ignored_name(&name)
        })
    {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if ext != "md" && ext != "markdown" {
            continue;
        }
        let rel_posix = match path.strip_prefix(&root) {
            Ok(rel) => rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().to_string())
                .collect::<Vec<_>>()
                .join("/"),
            Err(_) => continue,
        };
        let meta = fs::metadata(path).ok();
        let size_bytes = meta.map(|m| m.len()).unwrap_or(0);
        let content = fs::read_to_string(path).unwrap_or_default();
        let (title, tags, excerpt) = extract_title_tags_excerpt(&rel_posix, &content);
        entries.push(VaultIndexEntry {
            path: rel_posix,
            title,
            tags,
            excerpt,
            size_bytes,
        });
    }

    entries.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(entries)
}

pub fn read_note_impl(vault_path: &str, rel_path: &str) -> AppResult<String> {
    let (full_path, _) = resolve_safe_path(vault_path, rel_path)?;
    if !full_path.exists() {
        return Err(AppError::Custom(format!("笔记文件不存在: {}", rel_path)));
    }
    Ok(fs::read_to_string(full_path)?)
}

pub fn search_notes_impl(vault_path: &str, query: &str) -> AppResult<Vec<SearchHit>> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let root = PathBuf::from(vault_path);
    if !root.exists() || !root.is_dir() {
        return Err(AppError::Custom(format!(
            "笔记库目录不存在: {}",
            vault_path
        )));
    }

    let mut hits = Vec::new();
    for entry in WalkDir::new(&root)
        .min_depth(1)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !is_ignored_name(&name)
        })
    {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();
        if ext != "md" && ext != "markdown" && ext != "txt" {
            continue;
        }
        let rel_posix = match path.strip_prefix(&root) {
            Ok(rel) => rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().to_string())
                .collect::<Vec<_>>()
                .join("/"),
            Err(_) => continue,
        };
        if let Ok(content) = fs::read_to_string(path) {
            for (idx, line) in content.lines().enumerate() {
                if line.to_lowercase().contains(&q) {
                    hits.push(SearchHit {
                        path: rel_posix.clone(),
                        line_number: idx + 1,
                        snippet: line.chars().take(160).collect(),
                    });
                    if hits.len() >= 50 {
                        return Ok(hits);
                    }
                }
            }
        }
    }

    Ok(hits)
}

pub fn apply_note_change_impl(
    vault_path: &str,
    rel_path: &str,
    action: &str,
    content: &str,
) -> AppResult<String> {
    let (full_path, normalized_rel) = resolve_safe_path(vault_path, rel_path)?;
    match action {
        "create" | "update" => {
            if let Some(parent) = full_path.parent() {
                fs::create_dir_all(parent)?;
            }
            let tmp_name = format!(
                ".{}.crysto.tmp",
                full_path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| "note".to_string())
            );
            let tmp_path = full_path.with_file_name(tmp_name);
            fs::write(&tmp_path, content)?;
            // On Windows fs::rename fails if destination exists; remove destination first or copy/rename
            if full_path.exists() {
                fs::remove_file(&full_path)?;
            }
            fs::rename(&tmp_path, &full_path)?;
            Ok(normalized_rel)
        }
        "delete" => {
            if full_path.exists() {
                fs::remove_file(&full_path)?;
            }
            Ok(normalized_rel)
        }
        other => Err(AppError::Custom(format!("未知操作类型: {}", other))),
    }
}

pub fn move_note_impl(
    vault_path: &str,
    from_rel_path: &str,
    to_rel_path: &str,
) -> AppResult<(String, String)> {
    let (from_full, norm_from) = resolve_safe_path(vault_path, from_rel_path)?;
    let (to_full, norm_to) = resolve_safe_path(vault_path, to_rel_path)?;

    if !from_full.exists() || !from_full.is_file() {
        return Err(AppError::Custom(format!(
            "源笔记文件不存在: {}",
            norm_from
        )));
    }

    if norm_from == norm_to {
        return Ok((norm_from, norm_to));
    }

    if to_full.exists() {
        return Err(AppError::Custom(format!(
            "目标目录已存在同名笔记: {}",
            norm_to
        )));
    }

    if let Some(parent) = to_full.parent() {
        fs::create_dir_all(parent)?;
    }

    fs::rename(&from_full, &to_full)?;
    Ok((norm_from, norm_to))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn test_path_traversal_blocked() {
        let dir = tempdir().unwrap();
        let vp = dir.path().to_str().unwrap();
        assert!(resolve_safe_path(vp, "../secret.md").is_err());
        assert!(resolve_safe_path(vp, "notes/../../secret.md").is_err());
        assert!(resolve_safe_path(vp, "/etc/passwd").is_err());
        assert!(resolve_safe_path(vp, ".git/config").is_err());
        assert!(resolve_safe_path(vp, "tech/rust.md").is_ok());
    }

    #[test]
    fn test_vault_crud_scan_and_index() {
        let dir = tempdir().unwrap();
        let vp = dir.path().to_str().unwrap();

        apply_note_change_impl(
            vp,
            "tech/rust.md",
            "create",
            "---\ntags: [rust, systems]\n---\n# Rust Ownership\nBorrow checker rules.",
        )
        .unwrap();

        let content = read_note_impl(vp, "tech/rust.md").unwrap();
        assert!(content.contains("Borrow checker"));

        let tree = scan_vault_impl(vp).unwrap();
        assert_eq!(tree.len(), 1);
        assert_eq!(tree[0].name, "tech");
        assert!(tree[0].is_dir);

        let index = get_vault_index_impl(vp).unwrap();
        assert_eq!(index.len(), 1);
        assert_eq!(index[0].title, "Rust Ownership");
        assert_eq!(index[0].tags, vec!["rust", "systems"]);

        let hits = search_notes_impl(vp, "borrow").unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].path, "tech/rust.md");

        apply_note_change_impl(vp, "tech/rust.md", "delete", "").unwrap();
        assert!(read_note_impl(vp, "tech/rust.md").is_err());
    }
}
