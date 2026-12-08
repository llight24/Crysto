use crate::error::{AppError, AppResult};
use chrono::Utc;
use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use url::Url;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrapedPage {
    pub url: String,
    pub title: String,
    pub excerpt: String,
    pub markdown: String,
    pub fetched_at: String,
}

fn extract_clean_html_and_title(html: &str) -> (String, String) {
    let document = Html::parse_document(html);

    let title = Selector::parse("title")
        .ok()
        .and_then(|sel| document.select(&sel).next())
        .map(|el| el.text().collect::<String>().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Untitled Web Page".to_string());

    // Pick best main content container
    let content_selectors = [
        "article",
        "main",
        "[role='main']",
        ".post-content",
        ".article-content",
        ".markdown-body",
        "body",
    ];

    let mut target_html = String::new();
    for sel_str in content_selectors {
        if let Ok(sel) = Selector::parse(sel_str) {
            if let Some(el) = document.select(&sel).next() {
                let text_len = el.text().collect::<String>().trim().len();
                if text_len > 120 || sel_str == "body" {
                    target_html = el.inner_html();
                    break;
                }
            }
        }
    }

    if target_html.is_empty() {
        target_html = html.to_string();
    }

    (title, target_html)
}

pub fn html_to_markdown(url_str: &str, html: &str) -> AppResult<ScrapedPage> {
    let (title, content_html) = extract_clean_html_and_title(html);

    let converter = htmd::HtmlToMarkdown::builder()
        .skip_tags(vec![
            "script", "style", "noscript", "nav", "footer", "aside", "svg", "iframe", "form",
        ])
        .build();

    let raw_md = converter
        .convert(&content_html)
        .map_err(|e| AppError::Custom(format!("HTML 转换 Markdown 失败: {}", e)))?;

    // Collapse excessive blank lines
    let mut cleaned_lines: Vec<&str> = Vec::new();
    let mut blank_streak = 0;
    for line in raw_md.lines() {
        if line.trim().is_empty() {
            blank_streak += 1;
            if blank_streak <= 2 {
                cleaned_lines.push("");
            }
        } else {
            blank_streak = 0;
            cleaned_lines.push(line);
        }
    }
    let body_md = cleaned_lines.join("\n").trim().to_string();

    let fetched_at = Utc::now().to_rfc3339();
    let excerpt: String = body_md
        .lines()
        .filter(|l| !l.trim().is_empty() && !l.trim().starts_with('#'))
        .take(3)
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(200)
        .collect();

    let full_markdown = format!(
        "# {}\n\n> 来源: {}\n> 抓取时间: {}\n\n{}",
        title, url_str, fetched_at, body_md
    );

    Ok(ScrapedPage {
        url: url_str.to_string(),
        title,
        excerpt,
        markdown: full_markdown,
        fetched_at,
    })
}

pub async fn fetch_url_as_markdown_impl(url_str: &str) -> AppResult<ScrapedPage> {
    let parsed = Url::parse(url_str.trim())?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err(AppError::Custom("仅支持 http:// 或 https:// 链接".into()));
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()?;

    let resp = client.get(parsed.as_str()).send().await?;
    if !resp.status().is_success() {
        return Err(AppError::Custom(format!(
            "网页请求失败，HTTP 状态码: {}",
            resp.status()
        )));
    }

    let html = resp.text().await?;
    html_to_markdown(parsed.as_str(), &html)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_html_to_markdown_strips_noise() {
        let html = r#"
        <html>
          <head><title>Rust Async Guide</title><style>body{color:red}</style></head>
          <body>
            <nav>Home | About</nav>
            <article>
              <h1>Async in Rust</h1>
              <p>Tokio is an asynchronous runtime for Rust.</p>
              <script>alert('xss')</script>
            </article>
            <footer>Copyright 2026</footer>
          </body>
        </html>
        "#;

        let page = html_to_markdown("https://example.com/rust", html).unwrap();
        assert_eq!(page.title, "Rust Async Guide");
        assert!(page.markdown.contains("Tokio is an asynchronous runtime"));
        assert!(!page.markdown.contains("alert('xss')"));
        assert!(!page.markdown.contains("Copyright 2026"));
    }
}
