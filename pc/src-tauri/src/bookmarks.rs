//! 书签管理：持久化、收藏、文件夹、Netscape HTML 导入导出（兼容 Chrome/Edge/Firefox/Via 等）

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

#[derive(Clone, Serialize, Deserialize)]
pub struct Bookmark {
    pub id: String,
    pub title: String,
    pub url: String,
    #[serde(default)]
    pub folder: String,
    #[serde(default)]
    pub created: u64,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn file(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("sousou-browser"))
        .join("bookmarks.json")
}

pub fn load(app: &AppHandle) -> Vec<Bookmark> {
    std::fs::read_to_string(file(app))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| serde_json::from_value::<Vec<Bookmark>>(v).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, items: &[Bookmark]) -> Result<(), String> {
    let path = file(app);
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    std::fs::write(path, serde_json::to_string_pretty(items).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}

fn payload(items: Vec<Bookmark>, extra: Value) -> Value {
    let count = items.len();
    let mut out = json!({ "items": items, "count": count });
    if let Some(obj) = out.as_object_mut() {
        if let Some(map) = extra.as_object() {
            for (k, v) in map {
                obj.insert(k.clone(), v.clone());
            }
        }
    }
    out
}

fn clean_url(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.starts_with("http://") || s.starts_with("https://") {
        Some(s.to_string())
    } else {
        None
    }
}

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn html_unescape(s: &str) -> String {
    s.replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
}

fn extract_attr(tag: &str, name: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let needle = format!("{name}=");
    let mut from = 0;
    while let Some(rel) = lower[from..].find(&needle) {
        let idx = from + rel;
        let before = if idx == 0 { ' ' } else { lower.as_bytes()[idx - 1] as char };
        if !before.is_whitespace() {
            from = idx + needle.len();
            continue;
        }
        let val_start = idx + needle.len();
        let rest = tag.get(val_start..)?;
        let quote = rest.chars().next()?;
        if quote == '"' || quote == '\'' {
            let end = rest[1..].find(quote)? + 1;
            return Some(html_unescape(&rest[1..end]));
        }
        let end = rest
            .find(|c: char| c.is_whitespace() || c == '>')
            .unwrap_or(rest.len());
        return Some(html_unescape(&rest[..end]));
    }
    None
}

/// 解析 Netscape Bookmark File Format（Chrome / Edge / Firefox / Via / Brave 导出格式）
fn parse_netscape(html: &str) -> Vec<(String, String, String)> {
    let lower = html.to_ascii_lowercase();
    let mut out = Vec::new();
    let mut stack: Vec<String> = Vec::new();
    let mut pending_folder: Option<String> = None;
    let mut pos = 0usize;

    while let Some(rel) = lower[pos..].find('<') {
        let start = pos + rel;
        let end = match lower[start..].find('>') {
            Some(e) => start + e + 1,
            None => break,
        };
        let tag = &lower[start..end];
        pos = end;

        if tag.starts_with("<h3") {
            if let Some(close_rel) = lower[pos..].find("</h3>") {
                let inner = html[pos..pos + close_rel].trim();
                pending_folder = Some(html_unescape(inner).trim().to_string());
                pos += close_rel + 5;
            }
        } else if tag == "<dl>" || tag.starts_with("<dl ") {
            let folder = pending_folder.take().unwrap_or_default();
            stack.push(folder);
        } else if tag.starts_with("</dl") {
            stack.pop();
        } else if tag.starts_with("<a ") {
            if let Some(href) = extract_attr(&html[start..end], "href") {
                if let Some(close_rel) = lower[pos..].find("</a>") {
                    let title = html_unescape(html[pos..pos + close_rel].trim())
                        .trim()
                        .to_string();
                    pos += close_rel + 4;
                    if let Some(url) = clean_url(&href) {
                        let folder = stack
                            .iter()
                            .filter(|s| !s.is_empty())
                            .cloned()
                            .collect::<Vec<_>>()
                            .join("/");
                        out.push((
                            if title.is_empty() { url.clone() } else { title },
                            url,
                            folder,
                        ));
                    }
                }
            }
        }
    }
    out
}

fn export_html(items: &[Bookmark]) -> String {
    let mut groups: BTreeMap<String, Vec<&Bookmark>> = BTreeMap::new();
    for item in items {
        groups.entry(item.folder.clone()).or_default().push(item);
    }
    let mut html = String::from(
        "<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<!-- This is an automatically generated file.\n     It will be read and overwritten.\n     DO NOT EDIT! -->\n<META HTTP-EQUIV=\"Content-Type\" CONTENT=\"text/html; charset=UTF-8\">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n",
    );
    for (folder, list) in groups {
        if !folder.is_empty() {
            html.push_str(&format!("    <DT><H3>{}</H3>\n    <DL><p>\n", html_escape(&folder)));
        }
        for b in list {
            html.push_str(&format!(
                "        <DT><A HREF=\"{}\" ADD_DATE=\"{}\">{}</A>\n",
                html_escape(&b.url),
                b.created / 1000,
                html_escape(&b.title)
            ));
        }
        if !folder.is_empty() {
            html.push_str("    </DL><p>\n");
        }
    }
    html.push_str("</DL><p>\n");
    html
}

#[tauri::command]
pub fn get_bookmarks(app: AppHandle) -> Result<Value, String> {
    Ok(payload(load(&app), json!({})))
}

#[tauri::command]
pub fn is_bookmarked(app: AppHandle, url: String) -> Result<bool, String> {
    let Some(target) = clean_url(&url) else { return Ok(false) };
    Ok(load(&app).iter().any(|b| b.url == target))
}

#[tauri::command]
pub fn add_bookmark(
    app: AppHandle,
    title: String,
    url: String,
    folder: Option<String>,
) -> Result<Value, String> {
    let url = clean_url(&url).ok_or_else(|| "只能收藏 http/https 网页".to_string())?;
    let folder = folder.unwrap_or_default().trim().to_string();
    let title = title.trim().to_string();
    let title = if title.is_empty() { url.clone() } else { title };
    let mut items = load(&app);
    let exists = items.iter().any(|b| b.url == url && b.folder == folder);
    if !exists {
        items.push(Bookmark {
            id: format!("bm-{}-{}", now_ms(), &url[..url.len().min(24)]),
            title,
            url,
            folder,
            created: now_ms(),
        });
        save(&app, &items)?;
    }
    Ok(payload(items, json!({ "added": !exists })))
}

#[tauri::command]
pub fn remove_bookmark(app: AppHandle, id: String) -> Result<Value, String> {
    let mut items = load(&app);
    let before = items.len();
    items.retain(|b| b.id != id);
    let removed = before - items.len();
    if removed > 0 {
        save(&app, &items)?;
    }
    Ok(payload(items, json!({ "removed": removed })))
}

#[tauri::command]
pub fn update_bookmark(
    app: AppHandle,
    id: String,
    title: String,
    url: String,
    folder: Option<String>,
) -> Result<Value, String> {
    let url = clean_url(&url).ok_or_else(|| "无效的网址".to_string())?;
    let folder = folder.unwrap_or_default().trim().to_string();
    let title = title.trim().to_string();
    let title = if title.is_empty() { url.clone() } else { title };
    let mut items = load(&app);
    if let Some(bm) = items.iter_mut().find(|b| b.id == id) {
        bm.title = title;
        bm.url = url;
        bm.folder = folder;
        save(&app, &items)?;
    }
    Ok(payload(items, json!({})))
}

#[tauri::command]
pub fn import_bookmarks_html(app: AppHandle, html: String) -> Result<Value, String> {
    let parsed = parse_netscape(&html);
    let mut items = load(&app);
    let mut seen: std::collections::HashSet<(String, String)> = items
        .iter()
        .map(|b| (b.url.clone(), b.folder.clone()))
        .collect();
    let mut imported = 0usize;
    for (title, url, folder) in parsed {
        if seen.insert((url.clone(), folder.clone())) {
            items.push(Bookmark {
                id: format!("bm-{}-{}", now_ms() + imported as u64, imported),
                title,
                url,
                folder,
                created: now_ms(),
            });
            imported += 1;
        }
    }
    if imported > 0 {
        save(&app, &items)?;
    }
    Ok(payload(items, json!({ "imported": imported })))
}

#[tauri::command]
pub fn export_bookmarks_html(app: AppHandle) -> Result<String, String> {
    Ok(export_html(&load(&app)))
}
