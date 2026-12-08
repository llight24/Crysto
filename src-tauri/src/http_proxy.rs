use std::collections::HashMap;
use std::str::FromStr;
use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderName, HeaderValue, USER_AGENT};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use url::Url;

use crate::error::{AppError, AppResult};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpProxyRequest {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
    pub timeout_seconds: Option<u64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpProxyResponse {
    pub status: u16,
    pub body: String,
}

pub async fn http_request_impl(req: HttpProxyRequest) -> AppResult<HttpProxyResponse> {
    let parsed = Url::parse(req.url.trim())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err(AppError::Custom(
            "仅支持 http:// 或 https:// 协议".to_string(),
        ));
    }

    let method = Method::from_str(&req.method.trim().to_uppercase())
        .map_err(|e| AppError::Custom(format!("不支持的 HTTP 方法: {}", e)))?;

    let timeout = Duration::from_secs(req.timeout_seconds.unwrap_or(120).clamp(5, 600));
    let client = reqwest::Client::builder()
        .timeout(timeout)
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()?;

    let mut header_map = HeaderMap::new();
    let mut has_ua = false;
    for (k, v) in &req.headers {
        let key_trimmed = k.trim();
        if key_trimmed.is_empty() {
            continue;
        }
        if key_trimmed.eq_ignore_ascii_case("user-agent") {
            has_ua = true;
        }
        let name = HeaderName::from_bytes(key_trimmed.as_bytes())
            .map_err(|e| AppError::Custom(format!("无效请求头名称 '{}': {}", key_trimmed, e)))?;
        let val = HeaderValue::from_str(v.trim())
            .map_err(|e| AppError::Custom(format!("无效请求头值 '{}': {}", key_trimmed, e)))?;
        header_map.insert(name, val);
    }
    if !has_ua {
        header_map.insert(USER_AGENT, HeaderValue::from_static("Crysto/0.1.0"));
    }

    let mut builder = client.request(method, parsed).headers(header_map);
    if let Some(body) = req.body {
        builder = builder.body(body);
    }

    let resp = builder.send().await?;

    let status = resp.status().as_u16();
    let body = resp.text().await?;

    Ok(HttpProxyResponse { status, body })
}
