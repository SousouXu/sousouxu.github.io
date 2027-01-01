//! 开源扩展插件：兼容油猴 / Violentmonkey 的用户脚本（.user.js）
//! - 支持从 GitHub 等开源源搜索、按 URL / 本地文件安装、开关、更新、删除
//! - 通过 WebView2 AddScriptToExecuteOnDocumentCreated 注入，按 @match/@include/@exclude 生效
//! - 内置轻量 GM_* API（GM_getValue / GM_setValue / GM_deleteValue / GM_addStyle / GM_info）

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const MAX_SCRIPT_BYTES: usize = 2 * 1024 * 1024;
const UA: &str = "SousouBrowser/0.2.0 (+https://github.com/SousouXu/sousouxu.github.io)";

#[derive(Clone, Serialize, Deserialize)]
pub struct Extension {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub source_url: String,
    #[serde(default)]
    pub matches: Vec<String>,
    #[serde(default)]
    pub excludes: Vec<String>,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub installed_at: u64,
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
        .join("extensions.json")
}

pub fn load(app: &AppHandle) -> Vec<Extension> {
    std::fs::read_to_string(file(app))
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| serde_json::from_value::<Vec<Extension>>(v).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, items: &[Extension]) -> Result<(), String> {
    let path = file(app);
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    std::fs::write(path, serde_json::to_string_pretty(items).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}

fn payload(items: Vec<Extension>, extra: Value) -> Value {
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

fn fnv1a(s: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

/// 极简 HTTP GET：复用系统 curl，避免引入额外网络库，保持客户端体积轻量
fn http_get(url: &str, max_bytes: usize) -> Result<String, String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("仅支持 http/https 链接".to_string());
    }
    let bin = if cfg!(windows) { "curl.exe" } else { "curl" };
    let output = std::process::Command::new(bin)
        .args([
            "-sSL",
            "--fail",
            "--connect-timeout",
            "6",
            "--max-time",
            "15",
            "-A",
            UA,
            url,
        ])
        .output()
        .map_err(|e| format!("无法调用 curl：{e}"))?;
    if !output.status.success() {
        return Err(format!("下载失败（HTTP 或网络错误）：{}", url));
    }
    let mut bytes = output.stdout;
    if bytes.len() > max_bytes {
        bytes.truncate(max_bytes);
    }
    String::from_utf8(bytes).map_err(|e| format!("内容不是有效的 UTF-8 文本：{e}"))
}

/// 解析 // ==UserScript== 元数据块
fn parse_metadata(code: &str) -> (std::collections::BTreeMap<String, Vec<String>>, String) {
    let mut meta: std::collections::BTreeMap<String, Vec<String>> = Default::default();
    let mut in_block = false;
    let mut body = String::new();
    for line in code.lines() {
        let t = line.trim();
        if !in_block {
            if t.starts_with("==UserScript==") {
                in_block = true;
            }
            body.push_str(line);
            body.push('\n');
            continue;
        }
        if t.starts_with("==/UserScript==") {
            in_block = false;
            continue;
        }
        if let Some(rest) = t.strip_prefix("//") {
            let rest = rest.trim();
            if let Some(after_at) = rest.strip_prefix('@') {
                if let Some(sp) = after_at.find(|c: char| c.is_whitespace()) {
                    let key = after_at[..sp].trim().to_ascii_lowercase();
                    let val = after_at[sp..].trim().to_string();
                    if !val.is_empty() {
                        meta.entry(key).or_default().push(val);
                    }
                }
            }
        }
    }
    (meta, body)
}

fn first<'a>(meta: &'a std::collections::BTreeMap<String, Vec<String>>, keys: &[&str]) -> &'a str {
    for k in keys {
        if let Some(v) = meta.get(*k) {
            if let Some(s) = v.first() {
                return s.as_str();
            }
        }
    }
    ""
}

fn make_extension(code: &str, source_url: &str, fallback_name: &str) -> Extension {
    let (meta, body) = parse_metadata(code);
    let name = first(
        &meta,
        &["name:zh-cn", "name:zh", "name", "description:zh-cn", "description"],
    );
    let name = if name.is_empty() {
        fallback_name.to_string()
    } else {
        name.to_string()
    };
    let description = first(&meta, &["description:zh-cn", "description", "description:en"]);
    let matches = meta.get("match").cloned().unwrap_or_default();
    let includes = meta.get("include").cloned().unwrap_or_default();
    let mut all_matches = matches;
    all_matches.extend(includes);
    if all_matches.is_empty() {
        all_matches.push("*://*/*".to_string());
    }
    Extension {
        id: fnv1a(if source_url.is_empty() { &name } else { source_url }),
        name,
        version: first(&meta, &["version"]).to_string(),
        description: description.to_string(),
        author: first(&meta, &["author"]).to_string(),
        source_url: source_url.to_string(),
        matches: all_matches,
        excludes: meta.get("exclude").cloned().unwrap_or_default(),
        enabled: true,
        code: body,
        installed_at: now_ms(),
    }
}

fn escape_js(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string())
}

/// 编译 @match / @include / @exclude 通配符为正则字面量（* → .*）
fn pattern_to_regex(pattern: &str) -> String {
    let mut out = String::from("^");
    for ch in pattern.chars() {
        match ch {
            '*' => out.push_str(".*"),
            '?' => out.push('.'),
            _ => {
                for c in regex_escape_char(ch) {
                    out.push(c);
                }
            }
        }
    }
    out.push('$');
    out
}

fn regex_escape_char(ch: char) -> Vec<char> {
    if "\\.+^${}()|[]".contains(ch) {
        vec!['\\', ch]
    } else {
        vec![ch]
    }
}

/// 生成注入所有已启用插件的引导脚本
pub fn build_injection_script(exts: &[Extension]) -> String {
    let mut out = String::from("/* Sousou Browser Extensions Runtime */\n");
    for ext in exts.iter().filter(|e| e.enabled && !e.code.trim().is_empty()) {
        let match_re: Vec<String> = ext.matches.iter().map(|p| pattern_to_regex(p)).collect();
        let exclude_re: Vec<String> = ext.excludes.iter().map(|p| pattern_to_regex(p)).collect();
        out.push_str(&format!(
            "(function(){{\n  var __meta = {{ name: {}, version: {}, author: {}, description: {} }};\n  var __match = {};\n  var __exclude = {};\n  function __hit(list) {{ for (var i=0;i<list.length;i++) {{ try {{ if (new RegExp(list[i], 'i').test(location.href)) return true; }} catch(e) {{}} }} return false; }}\n  if (!__hit(__match) || __hit(__exclude)) return;\n  var GM_info = {{ script: __meta, scriptHandler: 'Sousou Browser' }};\n  var __prefix = '__sousou_gm__' + location.origin + '::';\n  var GM_getValue = function(k, d) {{ try {{ var v = localStorage.getItem(__prefix + k); return v === null ? d : JSON.parse(v); }} catch(e) {{ return d; }} }};\n  var GM_setValue = function(k, v) {{ try {{ localStorage.setItem(__prefix + k, JSON.stringify(v)); }} catch(e) {{}} }};\n  var GM_deleteValue = function(k) {{ try {{ localStorage.removeItem(__prefix + k); }} catch(e) {{}} }};\n  var GM_listValues = function() {{ var a=[]; try {{ for (var i=0;i<localStorage.length;i++) {{ var k=localStorage.key(i); if (k && k.indexOf(__prefix)===0) a.push(k.slice(__prefix.length)); }} }} catch(e) {{}} return a; }};\n  var GM_addStyle = function(css) {{ var s=document.createElement('style'); s.textContent=css; (document.head || document.documentElement).appendChild(s); return s; }};\n  var GM_log = function(m) {{ console.log('[SousouExt] ' + __meta.name + ': ' + m); }};\n  function __run() {{ try {{\n",
            escape_js(&ext.name),
            escape_js(&ext.version),
            escape_js(&ext.author),
            escape_js(&ext.description),
            serde_json::to_string(&match_re).unwrap_or_else(|_| "[]".to_string()),
            serde_json::to_string(&exclude_re).unwrap_or_else(|_| "[]".to_string()),
        ));
        out.push_str(&ext.code);
        out.push_str("\n  } catch(e) { console.warn('[SousouExt] script error:', __meta.name, e); } }\n");
        out.push_str("  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', __run, { once: true }); else __run();\n})();\n");
    }
    out
}

/// 将插件引导脚本绑定到 WebView2 核心；如已有旧脚本则先移除，返回新脚本 ID
#[cfg(windows)]
pub fn attach_extension_scripts(
    webview: &tauri::Webview,
    script: &str,
    old_id: Option<String>,
) -> Option<String> {
    use webview2_com::AddScriptToExecuteOnDocumentCreatedCompletedHandler;
    use webview2_com::CoTaskMemPWSTR;
    use windows::core::HSTRING;

    let script = script.to_string();
    let result = std::sync::Arc::new(std::sync::Mutex::new(None::<String>));
    let result_cb = result.clone();
    let _ = webview.with_webview(move |platform_webview| unsafe {
        let controller = platform_webview.controller();
        let Ok(core) = controller.CoreWebView2() else { return };
        if let Some(id) = old_id {
            if !id.is_empty() {
                let _ = core.RemoveScriptToExecuteOnDocumentCreated(&HSTRING::from(id.as_str()));
            }
        }
        let _ = AddScriptToExecuteOnDocumentCreatedCompletedHandler::wait_for_async_operation(
            Box::new(move |handler| {
                let js = CoTaskMemPWSTR::from(script.as_str());
                core.AddScriptToExecuteOnDocumentCreated(*js.as_ref().as_pcwstr(), &handler)
                    .map_err(webview2_com::Error::WindowsError)
            }),
            Box::new(move |code, id| {
                if !id.is_empty() {
                    if let Ok(mut slot) = result_cb.lock() {
                        *slot = Some(id);
                    }
                }
                code
            }),
        );
    });
    result.lock().ok().and_then(|g| g.clone())
}

#[cfg(not(windows))]
pub fn attach_extension_scripts(
    _webview: &tauri::Webview,
    _script: &str,
    _old_id: Option<String>,
) -> Option<String> {
    None
}

/// 内置精选开源用户脚本（XIU2/UserScript，MIT/GPL 开源仓库）
fn curated_extensions() -> Vec<Value> {
    let base = "https://raw.githubusercontent.com/XIU2/UserScript/master/";
    let items = [
        ("DarkMode.user.js", "护眼模式 / 全网暗黑模式", "为几乎所有网站提供护眼深色模式，可排除指定站点"),
        ("Autopage.user.js", "自动翻页", "论坛、图库等页面自动翻页浏览"),
        ("TargetBlank.user.js", "外链新标签打开", "站内链接保持当前页，站外链接自动新标签打开"),
        ("RightClick_ScrollBar_BackToTop.user.js", "右键滚动条回到顶部", "在滚动条上右键快速回到页面顶部"),
        ("HTML5Volume.user.js", "HTML5 音量增强", "突破网页播放器 100% 音量限制"),
        ("GithubEnhanced-High-Speed-Download.user.js", "GitHub 高速下载", "为 GitHub Release/文件下载提供加速"),
        ("Zhihu-Enhanced.user.js", "知乎增强", "去广告、优化知乎阅读体验"),
        ("V2ex-Enhanced.user.js", "V2EX 增强", "优化 V2EX 浏览与回复体验"),
        ("52pojie-Enhanced.user.js", "吾爱破解增强", "优化论坛浏览体验"),
        ("DuckDuckGo-Enhanced.user.js", "DuckDuckGo 增强", "优化搜索结果展示"),
        ("SteamWorkshopImageRepair.user.js", "Steam 创意工坊图片修复", "修复创意工坊图片加载失败"),
    ];
    items
        .iter()
        .map(|(file, name, desc)| {
            json!({
                "name": name,
                "description": desc,
                "url": format!("{base}{file}"),
                "source": "开源精选 · XIU2/UserScript",
                "stars": 0,
                "repo": "XIU2/UserScript",
            })
        })
        .collect()
}

#[tauri::command]
pub fn search_extensions(app: AppHandle, query: String) -> Result<Value, String> {
    let q = query.trim().to_lowercase();
    let mut results = curated_extensions();
    if !q.is_empty() {
        results.retain(|r| {
            let text = format!(
                "{} {} {} {}",
                r["name"].as_str().unwrap_or(""),
                r["description"].as_str().unwrap_or(""),
                r["repo"].as_str().unwrap_or(""),
                r["source"].as_str().unwrap_or("")
            )
            .to_lowercase();
            text.contains(&q)
        });
    }

    // 联网搜索 GitHub 开源 userscript 仓库（失败时仍返回内置精选）
    let gh_query = if q.is_empty() {
        "userscript".to_string()
    } else {
        format!("{query} userscript")
    };
    let encoded = urlencode(&gh_query);
    let api = format!(
        "https://api.github.com/search/repositories?q={encoded}+in:name,description&sort=stars&per_page=5"
    );
    if let Ok(text) = http_get(&api, 512 * 1024) {
        if let Ok(data) = serde_json::from_str::<Value>(&text) {
            if let Some(items) = data.get("items").and_then(|v| v.as_array()) {
                let mut seen: std::collections::HashSet<String> = results
                    .iter()
                    .filter_map(|r| r["url"].as_str().map(|s| s.to_string()))
                    .collect();
                for repo in items.iter().take(5) {
                    let full = repo["full_name"].as_str().unwrap_or("");
                    let branch = repo["default_branch"].as_str().unwrap_or("master");
                    let stars = repo["stargazers_count"].as_u64().unwrap_or(0);
                    let desc = repo["description"].as_str().unwrap_or("");
                    if full.is_empty() {
                        continue;
                    }
                    let contents_url = format!(
                        "https://api.github.com/repos/{full}/contents?ref={branch}"
                    );
                    if let Ok(ct) = http_get(&contents_url, 512 * 1024) {
                        if let Ok(list) = serde_json::from_str::<Value>(&ct) {
                            if let Some(files) = list.as_array() {
                                for f in files.iter().filter(|f| {
                                    f["name"]
                                        .as_str()
                                        .map(|n| n.ends_with(".user.js"))
                                        .unwrap_or(false)
                                }).take(2) {
                                    if let Some(raw) = f["download_url"].as_str() {
                                        if seen.insert(raw.to_string()) {
                                            let fname = f["name"].as_str().unwrap_or("脚本");
                                            results.push(json!({
                                                "name": fname.trim_end_matches(".user.js"),
                                                "description": desc,
                                                "url": raw,
                                                "source": format!("GitHub · {full}"),
                                                "stars": stars,
                                                "repo": full,
                                            }));
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    let count = results.len();
    let installed = load(&app);
    Ok(json!({ "results": results, "count": count, "installedUrls": installed.iter().map(|e| &e.source_url).collect::<Vec<_>>() }))
}

fn urlencode(s: &str) -> String {
    let mut out = String::new();
    for b in s.as_bytes() {
        if b.is_ascii_alphanumeric() || *b == b'-' || *b == b'_' || *b == b'.' || *b == b'~' {
            out.push(*b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn install_from_code(app: &AppHandle, code: &str, source_url: &str, fallback_name: &str) -> Result<Value, String> {
    if code.trim().is_empty() {
        return Err("脚本内容为空".to_string());
    }
    let ext = make_extension(code, source_url, fallback_name);
    let mut items = load(app);
    if let Some(old) = items.iter_mut().find(|e| e.id == ext.id) {
        old.name = ext.name.clone();
        old.version = ext.version.clone();
        old.description = ext.description.clone();
        old.author = ext.author.clone();
        old.matches = ext.matches.clone();
        old.excludes = ext.excludes.clone();
        old.code = ext.code.clone();
        old.enabled = true;
        old.installed_at = now_ms();
    } else {
        items.push(ext);
    }
    save(app, &items)?;
    let installed = ext_name(&items, source_url);
    Ok(payload(items, json!({ "installed": installed })))
}

fn ext_name(items: &[Extension], source_url: &str) -> String {
    items
        .iter()
        .find(|e| e.source_url == source_url)
        .map(|e| e.name.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn install_extension(
    app: AppHandle,
    input: String,
    from_url: bool,
) -> Result<Value, String> {
    let input = input.trim().to_string();
    if from_url {
        let code = http_get(&input, MAX_SCRIPT_BYTES)?;
        let fallback = input.rsplit('/').next().unwrap_or("用户脚本").trim_end_matches(".user.js");
        install_from_code(&app, &code, &input, fallback)
    } else {
        install_from_code(&app, &input, "", "自定义脚本")
    }
}

#[tauri::command]
pub fn remove_extension(app: AppHandle, id: String) -> Result<Value, String> {
    let mut items = load(&app);
    items.retain(|e| e.id != id);
    save(&app, &items)?;
    Ok(payload(items, json!({})))
}

#[tauri::command]
pub fn set_extension_enabled(
    app: AppHandle,
    id: String,
    enabled: bool,
) -> Result<Value, String> {
    let mut items = load(&app);
    if let Some(e) = items.iter_mut().find(|e| e.id == id) {
        e.enabled = enabled;
        save(&app, &items)?;
    }
    Ok(payload(items, json!({})))
}

#[tauri::command]
pub fn update_extension(app: AppHandle, id: String) -> Result<Value, String> {
    let source = load(&app)
        .iter()
        .find(|e| e.id == id)
        .map(|e| e.source_url.clone())
        .ok_or_else(|| "插件不存在".to_string())?;
    if source.is_empty() {
        return Err("本地导入的脚本无法在线更新".to_string());
    }
    let code = http_get(&source, MAX_SCRIPT_BYTES)?;
    let fallback = source.rsplit('/').next().unwrap_or("用户脚本").trim_end_matches(".user.js");
    install_from_code(&app, &code, &source, fallback)
}

#[tauri::command]
pub fn get_extensions(app: AppHandle) -> Result<Value, String> {
    Ok(payload(load(&app), json!({})))
}
