#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! 飕飕浏览器 PC 版
//! 超轻量化外壳：不自带浏览器内核，直接复用系统 Microsoft Edge WebView2（开源 Chromium 内核）。
//! 功能：多标签、地址栏 / 必应搜索、广告与追踪域名拦截、书签收藏与导入、主题随导航页同步、
//! 开源用户脚本插件（搜索 / 安装 / 管理）、会话恢复、内置飕飕导航与 Angus 工具集。

mod bookmarks;
mod extensions;

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, Webview, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

const APP_DISPLAY_NAME: &str = "飕飕浏览器";
const CHROME_HEIGHT: f64 = 84.0; // 标签栏 40 + 工具栏 44，需与 chrome.css 一致
const APP_BASE: &str = "http://tauri.localhost/site/";
const APP_BASE_HTTPS: &str = "https://tauri.localhost/site/";
const REPO_URL: &str = "https://github.com/SousouXu/sousouxu.github.io";
const SEARCH_URL: &str = "https://cn.bing.com/search?q=";

// ---------------------------------------------------------------------------
// 广告拦截：内嵌域名表 + 匹配缓存（无锁访问，供 WebView2 请求回调直接使用）
// ---------------------------------------------------------------------------

static ADBLOCK_ON: AtomicBool = AtomicBool::new(true);

static BLOCKLIST: LazyLock<HashSet<&'static str>> = LazyLock::new(|| {
    include_str!("../assets/blocklist.txt")
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .collect()
});

static HOST_CACHE: LazyLock<Mutex<HashMap<String, bool>>> = LazyLock::new(|| Mutex::new(HashMap::new()));

static LAST_BLOCK_EMIT: LazyLock<Mutex<Instant>> =
    LazyLock::new(|| Mutex::new(Instant::now() - Duration::from_secs(10)));

fn is_blocked_url(url: &str) -> bool {
    if !ADBLOCK_ON.load(Ordering::Relaxed) {
        return false;
    }
    let Ok(parsed) = Url::parse(url) else { return false };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let Some(host) = parsed.host_str() else { return false };
    let host = host.to_ascii_lowercase();
    if host.parse::<std::net::IpAddr>().is_ok() {
        return false;
    }
    if let Some(hit) = HOST_CACHE.lock().unwrap().get(&host).copied() {
        return hit;
    }
    let mut blocked = false;
    let mut cursor = host.as_str();
    loop {
        if BLOCKLIST.contains(cursor) {
            blocked = true;
            break;
        }
        match cursor.find('.') {
            Some(dot) => {
                cursor = &cursor[dot + 1..];
                if !cursor.contains('.') {
                    break;
                }
            }
            None => break,
        }
    }
    let mut cache = HOST_CACHE.lock().unwrap();
    if cache.len() > 5000 {
        cache.clear();
    }
    cache.insert(host, blocked);
    blocked
}

// ---------------------------------------------------------------------------
// 状态
// ---------------------------------------------------------------------------

struct Tab {
    id: u32,
    webview: Webview,
    url: String,
    title: String,
    title_from_page: bool,
    loading: bool,
    blocked: u32,
    history: Vec<String>,
    hist_idx: usize,
    ext_script_id: Option<String>,
}

struct Inner {
    tabs: Vec<Tab>,
    active_id: Option<u32>,
    next_id: u32,
    closed_stack: Vec<String>,
    overlay: bool,
    adblock: bool,
    theme: String,
    data_dir: PathBuf,
    win_w: f64,
    win_h: f64,
    initial_urls: Vec<String>,
    initial_active: usize,
}

#[derive(Clone)]
struct BrowserState(Arc<Mutex<Inner>>);

impl Inner {
    fn save_settings(&self) {
        let payload = json!({
            "adblock": self.adblock,
            "theme": self.theme,
            "window": { "width": self.win_w, "height": self.win_h },
        });
        let _ = std::fs::write(self.data_dir.join("settings.json"), payload.to_string());
    }

    fn save_session(&self) {
        let urls: Vec<String> = self
            .tabs
            .iter()
            .map(|t| t.url.clone())
            .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
            .collect();
        let active_index = self
            .active_id
            .and_then(|id| self.tabs.iter().position(|t| t.id == id))
            .unwrap_or(0);
        let payload = json!({ "urls": urls, "activeIndex": active_index });
        let _ = std::fs::write(self.data_dir.join("session.json"), payload.to_string());
    }
}

fn is_internal_url(url: &str) -> bool {
    url.starts_with(APP_BASE) || url.starts_with(APP_BASE_HTTPS)
}

fn start_url() -> String {
    format!("{APP_BASE}index.html")
}

fn title_for_url(url: &str) -> String {
    if is_internal_url(url) {
        if url.ends_with("/tool.html") || url.ends_with("/tool.html?") {
            return "电子工具集".to_string();
        }
        if url.ends_with("/office.html") {
            return "办公工具集".to_string();
        }
        return "飕飕导航".to_string();
    }
    Url::parse(url)
        .ok()
        .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
        .filter(|h| !h.is_empty())
        .unwrap_or_else(|| "新标签页".to_string())
}

// ---------------------------------------------------------------------------
// 地址栏解析
// ---------------------------------------------------------------------------

fn looks_like_url(input: &str) -> bool {
    if input.chars().any(|c| c.is_whitespace()) {
        return false;
    }
    let host_part = input.split(['/', '?', '#']).next().unwrap_or("");
    if host_part.contains('@') {
        return false;
    }
    let host_no_port = host_part.split(':').next().unwrap_or("");
    if host_no_port.eq_ignore_ascii_case("localhost") {
        return true;
    }
    let labels: Vec<&str> = host_no_port.split('.').collect();
    if labels.len() == 4 && labels.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit())) {
        return true;
    }
    if labels.len() >= 2 && labels.iter().all(|p| !p.is_empty()) {
        let tld = labels[labels.len() - 1];
        if tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic()) {
            return true;
        }
    }
    false
}

fn normalize_input(raw: &str) -> Option<String> {
    let input = raw.trim();
    if input.is_empty() {
        return None;
    }
    if let Some(idx) = input.find(':') {
        let scheme = input[..idx].to_ascii_lowercase();
        if !scheme.is_empty()
            && scheme
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '-' || c == '.')
        {
            if matches!(scheme.as_str(), "http" | "https" | "file" | "mailto" | "tel") {
                return Some(input.to_string());
            }
            // 其它协议（javascript:、data: 等）一律当搜索词，避免地址栏执行脚本
        }
    }
    if looks_like_url(input) {
        return Some(format!("https://{input}"));
    }
    Some(format!("{SEARCH_URL}{}", urlencode(input)))
}

fn urlencode(text: &str) -> String {
    let mut out = String::new();
    for byte in text.as_bytes() {
        let c = *byte as char;
        if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '~') {
            out.push(c);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

fn open_external(url: &str) {
    #[cfg(windows)]
    {
        let _ = std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }
}

// ---------------------------------------------------------------------------
// 状态快照与广播
// ---------------------------------------------------------------------------

fn state_json(inner: &Inner) -> Value {
    let tabs: Vec<Value> = inner
        .tabs
        .iter()
        .map(|t| {
            json!({
                "id": t.id,
                "title": if t.title.is_empty() { "新标签页".to_string() } else { t.title.clone() },
                "url": t.url,
                "isStart": is_internal_url(&t.url),
                "loading": t.loading,
                "blocked": t.blocked,
                "active": Some(t.id) == inner.active_id,
            })
        })
        .collect();
    let active = inner.tabs.iter().find(|t| Some(t.id) == inner.active_id);
    json!({
        "tabs": tabs,
        "activeId": inner.active_id,
        "isLoading": active.map(|t| t.loading).unwrap_or(false),
        "canBack": active.map(|t| t.hist_idx > 0).unwrap_or(false),
        "canForward": active.map(|t| t.hist_idx + 1 < t.history.len()).unwrap_or(false),
        "adblock": inner.adblock,
        "theme": inner.theme,
        "activeBlocked": active.map(|t| t.blocked).unwrap_or(0),
        "version": env!("CARGO_PKG_VERSION"),
    })
}

fn emit_state(app: &AppHandle) {
    let payload = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        state_json(&g)
    };
    let _ = app.emit("state", payload);
}

fn emit_blocked_throttled(app: &AppHandle) {
    {
        let mut last = LAST_BLOCK_EMIT.lock().unwrap();
        let now = Instant::now();
        if now.duration_since(*last) < Duration::from_millis(120) {
            return;
        }
        *last = now;
    }
    emit_state(app);
}

fn update_window_title(app: &AppHandle) {
    let title = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        g.tabs
            .iter()
            .find(|t| Some(t.id) == g.active_id)
            .map(|t| t.title.clone())
            .unwrap_or_default()
    };
    if let Some(win) = app.get_webview_window("main") {
        let text = if title.is_empty() {
            APP_DISPLAY_NAME.to_string()
        } else {
            format!("{title} — {APP_DISPLAY_NAME}")
        };
        let _ = win.set_title(&text);
    }
}

// ---------------------------------------------------------------------------
// 布局与标签激活
// ---------------------------------------------------------------------------

fn layout_active(app: &AppHandle) {
    let (webview_opt, width, height) = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        if g.overlay {
            return;
        }
        let wv = g
            .active_id
            .and_then(|id| g.tabs.iter().find(|t| t.id == id).map(|t| t.webview.clone()));
        (wv, g.win_w, g.win_h)
    };
    if let Some(webview) = webview_opt {
        let _ = webview.set_position(LogicalPosition::new(0.0, CHROME_HEIGHT));
        let _ = webview.set_size(LogicalSize::new(
            width.max(1.0),
            (height - CHROME_HEIGHT).max(1.0),
        ));
    }
}

fn active_webview(app: &AppHandle) -> Option<Webview> {
    let st = app.state::<BrowserState>();
    let g = st.0.lock().unwrap();
    g.active_id.and_then(|id| g.tabs.iter().find(|t| t.id == id).map(|t| t.webview.clone()))
}

fn activate_tab_internal(app: &AppHandle, id: u32) {
    let (prev, next, overlay) = {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        if !g.tabs.iter().any(|t| t.id == id) {
            return;
        }
        let prev = g
            .active_id
            .and_then(|pid| g.tabs.iter().find(|t| t.id == pid).map(|t| t.webview.clone()));
        g.active_id = Some(id);
        let next = g.tabs.iter().find(|t| t.id == id).map(|t| t.webview.clone());
        let overlay = g.overlay;
        (prev, next, overlay)
    };
    if let Some(prev_wv) = prev {
        if prev_wv.label() != format!("tab-{id}") {
            let _ = prev_wv.hide();
        }
    }
    if let Some(next_wv) = next {
        if !overlay {
            let _ = next_wv.show();
            layout_active(app);
            let _ = next_wv.set_focus();
        }
    }
    update_window_title(app);
    emit_state(app);
    let st = app.state::<BrowserState>();
    let g = st.0.lock().unwrap();
    g.save_session();
}

// ---------------------------------------------------------------------------
// 创建 / 关闭标签
// ---------------------------------------------------------------------------

fn webview_url_for(target: &str) -> WebviewUrl {
    if let Some(path) = target.strip_prefix(APP_BASE) {
        WebviewUrl::App(format!("site/{path}").into())
    } else if let Some(path) = target.strip_prefix(APP_BASE_HTTPS) {
        WebviewUrl::App(format!("site/{path}").into())
    } else {
        WebviewUrl::External(target.parse().unwrap_or_else(|_| "about:blank".parse().unwrap()))
    }
}

fn create_tab(app: &AppHandle, url: Option<String>, activate: bool) -> Result<u32, String> {
    let state = app.state::<BrowserState>();
    let id = {
        let mut g = state.0.lock().unwrap();
        g.next_id += 1;
        (g.next_id, g.win_w, g.win_h, g.theme.clone())
    };
    let (id, win_w, win_h, theme) = (id.0, id.1, id.2, id.3);
    let label = format!("tab-{id}");
    let target = url.unwrap_or_else(start_url);
    let initial = webview_url_for(&target);

    let app_nav = app.clone();
    let app_title = app.clone();
    let app_load = app.clone();
    let app_new = app.clone();

    let builder = WebviewBuilder::new(label.clone(), initial)
        .on_navigation(move |u| {
            on_navigation(&app_nav, id, u.as_str());
            true
        })
        .on_document_title_changed(move |_wv, title| {
            on_title(&app_title, id, title);
        })
        .on_page_load(move |_wv, payload| {
            on_page_load(&app_load, id, payload.event(), payload.url().as_str());
        })
        .on_new_window(move |u, _features| {
            let app2 = app_new.clone();
            let s = u.to_string();
            std::thread::spawn(move || {
                if let Ok(()) = check_popup_allowed(&s) {
                    let _ = create_tab(&app2, Some(s), true);
                }
            });
            NewWindowResponse::Deny
        })
        .background_color(if theme == "light" {
            tauri::window::Color(238, 240, 247, 255)
        } else {
            tauri::window::Color(10, 10, 15, 255)
        });

    let mut builder = builder;
    if let Ok(args) = std::env::var("SOUSOU_DEBUG_BROWSER") {
        if !args.trim().is_empty() {
            builder = builder.additional_browser_args(&args);
        }
    }

    let window = app.get_window("main").ok_or_else(|| "主窗口不存在".to_string())?;
    let webview = window
        .add_child(
            builder,
            LogicalPosition::new(0.0, CHROME_HEIGHT),
            LogicalSize::new(win_w.max(1.0), (win_h - CHROME_HEIGHT).max(1.0)),
        )
        .map_err(|e| e.to_string())?;
    let _ = webview.hide();

    attach_adblock(app, &webview, id);
    let ext_script_id = attach_extensions(app, &webview, None);

    {
        let mut g = state.0.lock().unwrap();
        g.tabs.push(Tab {
            id,
            webview: webview.clone(),
            url: target.clone(),
            title: title_for_url(&target),
            title_from_page: false,
            loading: true,
            blocked: 0,
            history: vec![target.clone()],
            hist_idx: 0,
            ext_script_id,
        });
        if activate {
            g.active_id = Some(id);
            let _ = g.save_settings();
        }
    }

    if activate {
        let _ = webview.show();
        layout_active(app);
        let _ = webview.set_focus();
        update_window_title(app);
        emit_state(app);
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        g.save_session();
    } else {
        emit_state(app);
    }
    Ok(id)
}

fn check_popup_allowed(url: &str) -> Result<(), ()> {
    if !(url.starts_with("http://") || url.starts_with("https://") || url.starts_with("http://tauri.localhost")) {
        return Err(());
    }
    if !url.starts_with("http://tauri.localhost") && is_blocked_url(url) {
        return Err(());
    }
    Ok(())
}

fn close_tab_internal(app: &AppHandle, id: u32) {
    let (removed, neighbor_id) = {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        let Some(index) = g.tabs.iter().position(|t| t.id == id) else {
            return;
        };
        let tab = g.tabs.remove(index);
        if tab.url.starts_with("http://") || tab.url.starts_with("https://") {
            if g.closed_stack.last().map(|s| s.as_str()) != Some(tab.url.as_str()) {
                g.closed_stack.push(tab.url.clone());
                if g.closed_stack.len() > 20 {
                    g.closed_stack.remove(0);
                }
            }
        }
        let was_active = g.active_id == Some(id);
        if was_active {
            g.active_id = None;
        }
        let neighbor = if g.tabs.is_empty() {
            None
        } else {
            let next_index = index.min(g.tabs.len() - 1);
            Some((g.tabs[next_index].id, was_active))
        };
        (tab, neighbor)
    };

    let _ = removed.webview.close();

    match neighbor_id {
        None => {
            let _ = create_tab(app, None, true);
        }
        Some((next_id, was_active)) => {
            if was_active {
                activate_tab_internal(app, next_id);
            } else {
                emit_state(app);
                let st = app.state::<BrowserState>();
                let g = st.0.lock().unwrap();
                g.save_session();
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 页面事件回调
// ---------------------------------------------------------------------------

fn on_navigation(app: &AppHandle, id: u32, url: &str) {
    let mut changed = false;
    {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        if let Some(tab) = g.tabs.iter_mut().find(|t| t.id == id) {
            if tab.url != url {
                // 维护前进/后退历史，用于驱动工具栏按钮状态
                if tab.hist_idx > 0 && tab.history.get(tab.hist_idx - 1).map(|s| s.as_str()) == Some(url) {
                    tab.hist_idx -= 1;
                } else if tab.history.get(tab.hist_idx + 1).map(|s| s.as_str()) == Some(url) {
                    tab.hist_idx += 1;
                } else {
                    tab.history.truncate(tab.hist_idx + 1);
                    if tab.history.last().map(|s| s.as_str()) != Some(url) {
                        tab.history.push(url.to_string());
                    }
                    tab.hist_idx = tab.history.len().saturating_sub(1);
                }
                tab.url = url.to_string();
                tab.title_from_page = false;
                tab.title = title_for_url(url);
            }
            tab.loading = true;
            tab.blocked = 0;
            changed = true;
        }
    }
    if changed {
        update_window_title(app);
        emit_state(app);
    }
}

fn on_title(app: &AppHandle, id: u32, title: String) {
    let title = title.trim().to_string();
    if title.is_empty() {
        return;
    }
    {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        if let Some(tab) = g.tabs.iter_mut().find(|t| t.id == id) {
            tab.title = title.chars().take(160).collect();
            tab.title_from_page = true;
        }
    }
    update_window_title(app);
    emit_state(app);
}

fn on_page_load(app: &AppHandle, id: u32, event: PageLoadEvent, url: &str) {
    if std::env::var("SOUSOU_DEBUG_LOG").is_ok() {
        eprintln!("[tab-{id}] page-load {:?} {url}", event);
    }
    let finished = matches!(event, PageLoadEvent::Finished);
    {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        if let Some(tab) = g.tabs.iter_mut().find(|t| t.id == id) {
            tab.loading = !finished;
            if finished || !url.is_empty() {
                tab.url = url.to_string();
            }
        }
    }
    if finished && url.starts_with(APP_BASE) && url.ends_with("index.html") {
        // 内置导航页加载完成
    }
    update_window_title(app);
    emit_state(app);
    if finished {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        g.save_session();
    }
}

// ---------------------------------------------------------------------------
// 广告拦截（WebView2 WebResourceRequested）
// ---------------------------------------------------------------------------

#[cfg(windows)]
fn attach_adblock(app: &AppHandle, webview: &Webview, tab_id: u32) {
    use webview2_com::Microsoft::Web::WebView2::Win32::*;
    use webview2_com::WebResourceRequestedEventHandler;
    use windows::core::{HSTRING, PWSTR};
    use windows::Win32::System::Com::{CoTaskMemFree, IStream};

    let app_handle = app.clone();
    let result = webview.with_webview(move |platform_webview| unsafe {
        let controller = platform_webview.controller();
        let env = platform_webview.environment();
        let Ok(core) = controller.CoreWebView2() else { return };

        // 监听全部 HTTP(S) 子资源请求
        if core
            .AddWebResourceRequestedFilter(&HSTRING::from("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)
            .is_err()
        {
            return;
        }

        let env_cb = env.clone();
        let app_cb = app_handle.clone();
        let handler = WebResourceRequestedEventHandler::create(Box::new(move |_sender, args| {
            let Some(args) = args else { return Ok(()) };

            // 主文档导航不拦截，交给用户自主决定
            let mut ctx = COREWEBVIEW2_WEB_RESOURCE_CONTEXT(0);
            if args.ResourceContext(&mut ctx).is_ok()
                && ctx == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT
            {
                return Ok(());
            }

            let request = args.Request()?;
            let mut uri_ptr = PWSTR::null();
            request.Uri(&mut uri_ptr)?;
            let uri = if uri_ptr.is_null() {
                String::new()
            } else {
                let ptr = uri_ptr.0;
                let mut len = 0usize;
                while *ptr.add(len) != 0 {
                    len += 1;
                }
                let text = String::from_utf16_lossy(std::slice::from_raw_parts(ptr, len));
                CoTaskMemFree(Some(ptr as *const std::ffi::c_void));
                text
            };

            if !uri.starts_with("http://tauri.localhost") && is_blocked_url(&uri) {
                {
                    let st = app_cb.state::<BrowserState>();
                    let mut g = st.0.lock().unwrap();
                    if let Some(tab) = g.tabs.iter_mut().find(|t| t.id == tab_id) {
                        tab.blocked += 1;
                    }
                }
                emit_blocked_throttled(&app_cb);

                let response = env_cb.CreateWebResourceResponse(
                    Option::<&IStream>::None,
                    403,
                    &HSTRING::from("Blocked"),
                    &HSTRING::from("Blocked by Sousou Browser adblock"),
                )?;
                let _ = args.SetResponse(&response);
            }
            Ok(())
        }));

        let mut token = 0i64;
        let _ = core.add_WebResourceRequested(&handler, &mut token);
    });
    if let Err(err) = result {
        eprintln!("[adblock] 挂载拦截器失败：{err}");
    }
}

#[cfg(not(windows))]
fn attach_adblock(_app: &AppHandle, _webview: &Webview, _tab_id: u32) {}

// ---------------------------------------------------------------------------
// 开源插件注入（WebView2 文档创建时执行）
// ---------------------------------------------------------------------------

fn attach_extensions(app: &AppHandle, webview: &Webview, old_id: Option<String>) -> Option<String> {
    let script = extensions::build_injection_script(&extensions::load(app));
    if script.trim().is_empty() {
        return None;
    }
    extensions::attach_extension_scripts(webview, &script, old_id)
}

fn refresh_extension_scripts(app: &AppHandle) {
    let script = extensions::build_injection_script(&extensions::load(app));
    let targets = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        g.tabs
            .iter()
            .map(|t| (t.id, t.webview.clone(), t.ext_script_id.clone()))
            .collect::<Vec<_>>()
    };
    for (tab_id, webview, old_id) in targets {
        let new_id = extensions::attach_extension_scripts(&webview, &script, old_id);
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        if let Some(tab) = g.tabs.iter_mut().find(|t| t.id == tab_id) {
            tab.ext_script_id = new_id;
        }
    }
}

// ---------------------------------------------------------------------------
// 命令
// ---------------------------------------------------------------------------

#[tauri::command]
async fn get_state(app: AppHandle) -> Result<Value, String> {
    // 同步单页应用（pushState）变更后的地址
    let snapshot: Vec<(u32, Webview, String)> = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        g.tabs
            .iter()
            .map(|t| (t.id, t.webview.clone(), t.url.clone()))
            .collect()
    };
    let mut updates: Vec<(u32, String)> = Vec::new();
    for (id, webview, stored) in snapshot {
        if let Ok(url) = webview.url() {
            let current = url.to_string();
            if current != stored {
                updates.push((id, current));
            }
        }
    }
    if !updates.is_empty() {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        for (id, url) in updates {
            if let Some(tab) = g.tabs.iter_mut().find(|t| t.id == id) {
                tab.url = url;
            }
        }
    }
    let st = app.state::<BrowserState>();
    let g = st.0.lock().unwrap();
    Ok(state_json(&g))
}

#[tauri::command]
async fn new_tab(app: AppHandle) -> Result<bool, String> {
    create_tab(&app, None, true)?;
    Ok(true)
}

#[tauri::command]
async fn close_tab(app: AppHandle, id: u32) -> Result<bool, String> {
    close_tab_internal(&app, id);
    Ok(true)
}

#[tauri::command]
async fn activate_tab(app: AppHandle, id: u32) -> Result<bool, String> {
    activate_tab_internal(&app, id);
    Ok(true)
}

#[tauri::command]
async fn close_other_tabs(app: AppHandle, id: u32) -> Result<bool, String> {
    let others: Vec<u32> = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        if !g.tabs.iter().any(|t| t.id == id) {
            return Ok(true);
        }
        g.tabs.iter().map(|t| t.id).filter(|tid| *tid != id).collect()
    };
    for other in others {
        close_tab_internal(&app, other);
    }
    activate_tab_internal(&app, id);
    Ok(true)
}

#[tauri::command]
async fn close_right_tabs(app: AppHandle, id: u32) -> Result<bool, String> {
    let targets: Vec<u32> = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        let Some(index) = g.tabs.iter().position(|t| t.id == id) else {
            return Ok(true);
        };
        g.tabs.iter().skip(index + 1).map(|t| t.id).collect()
    };
    for target in targets {
        close_tab_internal(&app, target);
    }
    Ok(true)
}

#[tauri::command]
async fn navigate(app: AppHandle, text: String) -> Result<bool, String> {
    let Some(target) = normalize_input(&text) else {
        return Ok(false);
    };
    if target.starts_with("mailto:") || target.starts_with("tel:") {
        open_external(&target);
        return Ok(true);
    }
    let Ok(url) = Url::parse(&target) else {
        return Ok(false);
    };
    match active_webview(&app) {
        Some(webview) => {
            let _ = webview.navigate(url);
            let _ = webview.set_focus();
        }
        None => {
            let _ = create_tab(&app, Some(target), true);
        }
    }
    Ok(true)
}

#[tauri::command]
async fn nav_back(app: AppHandle) -> Result<bool, String> {
    if let Some(webview) = active_webview(&app) {
        let _ = webview.eval("history.back()");
    }
    Ok(true)
}

#[tauri::command]
async fn nav_forward(app: AppHandle) -> Result<bool, String> {
    if let Some(webview) = active_webview(&app) {
        let _ = webview.eval("history.forward()");
    }
    Ok(true)
}

#[tauri::command]
async fn nav_reload(app: AppHandle) -> Result<bool, String> {
    if let Some(webview) = active_webview(&app) {
        let _ = webview.reload();
    }
    Ok(true)
}

#[tauri::command]
async fn nav_stop(app: AppHandle) -> Result<bool, String> {
    if let Some(webview) = active_webview(&app) {
        let _ = webview.eval("window.stop()");
    }
    Ok(true)
}

#[tauri::command]
async fn nav_home(app: AppHandle) -> Result<bool, String> {
    let url = Url::parse(&start_url()).map_err(|e| e.to_string())?;
    match active_webview(&app) {
        Some(webview) => {
            let _ = webview.navigate(url);
            let _ = webview.set_focus();
        }
        None => {
            create_tab(&app, None, true)?;
        }
    }
    Ok(true)
}

#[tauri::command]
async fn focus_content(app: AppHandle) -> Result<bool, String> {
    if let Some(webview) = active_webview(&app) {
        let _ = webview.set_focus();
    }
    Ok(true)
}

#[tauri::command]
async fn reopen_tab(app: AppHandle) -> Result<bool, String> {
    let url = {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        g.closed_stack.pop()
    };
    if let Some(url) = url {
        create_tab(&app, Some(url), true)?;
    }
    Ok(true)
}

#[tauri::command]
async fn cycle_tab(app: AppHandle, delta: i32) -> Result<bool, String> {
    let next = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        if g.tabs.len() < 2 {
            None
        } else {
            let len = g.tabs.len() as i32;
            let current = g
                .active_id
                .and_then(|id| g.tabs.iter().position(|t| t.id == id))
                .unwrap_or(0) as i32;
            let target = (current + delta).rem_euclid(len) as usize;
            Some(g.tabs[target].id)
        }
    };
    if let Some(id) = next {
        activate_tab_internal(&app, id);
    }
    Ok(true)
}

#[tauri::command]
async fn select_tab(app: AppHandle, index: i32) -> Result<bool, String> {
    let target = {
        let st = app.state::<BrowserState>();
        let g = st.0.lock().unwrap();
        if g.tabs.is_empty() {
            None
        } else if index < 0 {
            g.tabs.last().map(|t| t.id)
        } else {
            g.tabs.get(index as usize).map(|t| t.id)
        }
    };
    if let Some(id) = target {
        activate_tab_internal(&app, id);
    }
    Ok(true)
}

#[tauri::command]
async fn toggle_adblock(app: AppHandle) -> Result<bool, String> {
    let enabled = {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        g.adblock = !g.adblock;
        ADBLOCK_ON.store(g.adblock, Ordering::Relaxed);
        HOST_CACHE.lock().unwrap().clear();
        g.save_settings();
        g.adblock
    };
    emit_state(&app);
    Ok(enabled)
}

#[tauri::command]
async fn set_overlay(app: AppHandle, show: bool) -> Result<bool, String> {
    let target = {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        g.overlay = show;
        g.active_id
            .and_then(|id| g.tabs.iter().find(|t| t.id == id).map(|t| t.webview.clone()))
    };
    if let Some(webview) = target {
        if show {
            let _ = webview.hide();
        } else {
            let _ = webview.show();
            layout_active(&app);
            let _ = webview.set_focus();
        }
    }
    Ok(true)
}

#[tauri::command]
async fn sync_theme(app: AppHandle, theme: String) -> Result<bool, String> {
    let theme = if theme == "light" { "light" } else { "dark" }.to_string();
    let changed = {
        let st = app.state::<BrowserState>();
        let mut g = st.0.lock().unwrap();
        if g.theme != theme {
            g.theme = theme.clone();
            g.save_settings();
            true
        } else {
            false
        }
    };
    if changed {
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.set_background_color(Some(tauri::window::Color(
                if theme == "light" { 238 } else { 10 },
                if theme == "light" { 240 } else { 10 },
                if theme == "light" { 247 } else { 15 },
                255,
            )));
        }
        emit_state(&app);
    }
    Ok(changed)
}

#[tauri::command]
async fn refresh_extensions(app: AppHandle) -> Result<bool, String> {
    refresh_extension_scripts(&app);
    emit_state(&app);
    Ok(true)
}

#[tauri::command]
async fn open_repo() -> Result<bool, String> {
    open_external(REPO_URL);
    Ok(true)
}

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------

fn main() {
    if std::env::var("SOUSOU_DEBUG_LOG").is_ok() {
        eprintln!("[boot] start, data dir check");
    }
    tauri::Builder::default()
        .setup(|app| {
            if std::env::var("SOUSOU_DEBUG_LOG").is_ok() {
                eprintln!("[boot] setup entered");
            }
            let handle = app.handle().clone();
            let data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("sousou-browser"));
            let _ = std::fs::create_dir_all(&data_dir);

            // 读取设置
            let settings: Value = std::fs::read_to_string(data_dir.join("settings.json"))
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(Value::Null);
            let adblock = settings
                .get("adblock")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            ADBLOCK_ON.store(adblock, Ordering::Relaxed);
            let theme = settings
                .get("theme")
                .and_then(|v| v.as_str())
                .map(|s| if s == "light" { "light" } else { "dark" }.to_string())
                .unwrap_or_else(|| "dark".to_string());
            let win_w = settings
                .pointer("/window/width")
                .and_then(|v| v.as_f64())
                .map(|v| v.clamp(900.0, 2560.0))
                .unwrap_or(1280.0);
            let win_h = settings
                .pointer("/window/height")
                .and_then(|v| v.as_f64())
                .map(|v| v.clamp(560.0, 1600.0))
                .unwrap_or(840.0);

            // 读取上次会话
            let session: Value = std::fs::read_to_string(data_dir.join("session.json"))
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or(Value::Null);
            let initial_urls: Vec<String> = session
                .get("urls")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(|s| s.to_string()))
                        .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
                        .take(20)
                        .collect()
                })
                .unwrap_or_default();
            let initial_active = session
                .get("activeIndex")
                .and_then(|v| v.as_u64())
                .unwrap_or(0) as usize;

            app.manage(BrowserState(Arc::new(Mutex::new(Inner {
                tabs: Vec::new(),
                active_id: None,
                next_id: 0,
                closed_stack: Vec::new(),
                overlay: false,
                adblock,
                theme,
                data_dir: data_dir.clone(),
                win_w,
                win_h,
                initial_urls,
                initial_active,
            }))));

            let mut main_builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("chrome.html".into()))
                .title(APP_DISPLAY_NAME)
                .inner_size(win_w, win_h)
                .min_inner_size(900.0, 560.0)
                .decorations(false)
                .background_color(tauri::window::Color(10, 10, 15, 255));
            if let Ok(args) = std::env::var("SOUSOU_DEBUG_BROWSER") {
                main_builder = main_builder.additional_browser_args(&args);
            }
            if std::env::var("SOUSOU_DEBUG_LOG").is_ok() {
                main_builder = main_builder.on_page_load(|_win, payload| {
                    eprintln!("[main-page] {:?} {}", payload.event(), payload.url());
                });
            }
            if std::env::var("SOUSOU_DEBUG_LOG").is_ok() {
                eprintln!("[boot] building main window (chrome.html)");
            }
            let win = main_builder.build()?;
            if std::env::var("SOUSOU_DEBUG_LOG").is_ok() {
                eprintln!("[boot] main window built");
            }

            // 恢复会话或打开内置导航页
            let (urls, active_idx) = {
                let st = handle.state::<BrowserState>();
                let mut g = st.0.lock().unwrap();
                (
                    std::mem::take(&mut g.initial_urls),
                    g.initial_active,
                )
            };
            if urls.is_empty() {
                match create_tab(&handle, None, true) {
                    Ok(id) => { if std::env::var("SOUSOU_DEBUG_LOG").is_ok() { eprintln!("[boot] first tab created: {id}"); } }
                    Err(e) => eprintln!("[boot] create_tab failed: {e}"),
                }
            } else {
                let mut created_ids = Vec::new();
                for url in urls {
                    if let Ok(id) = create_tab(&handle, Some(url), false) {
                        created_ids.push(id);
                    }
                }
                if created_ids.is_empty() {
                    let _ = create_tab(&handle, None, true);
                } else {
                    let idx = active_idx.min(created_ids.len() - 1);
                    activate_tab_internal(&handle, created_ids[idx]);
                }
            }

            win.show()?;
            if std::env::var("SOUSOU_DEBUG_LOG").is_ok() {
                eprintln!("[boot] window shown");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            let app = window.app_handle().clone();
            match event {
                WindowEvent::Resized(size) => {
                    let scale = window.scale_factor().unwrap_or(1.0);
                    let logical = size.to_logical::<f64>(scale);
                    {
                        let st = app.state::<BrowserState>();
                        let mut g = st.0.lock().unwrap();
                        g.win_w = logical.width;
                        g.win_h = logical.height;
                    }
                    layout_active(&app);
                }
                WindowEvent::CloseRequested { .. } => {
                    let st = app.state::<BrowserState>();
                    let g = st.0.lock().unwrap();
                    g.save_session();
                    g.save_settings();
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            new_tab,
            close_tab,
            activate_tab,
            close_other_tabs,
            close_right_tabs,
            navigate,
            nav_back,
            nav_forward,
            nav_reload,
            nav_stop,
            nav_home,
            focus_content,
            reopen_tab,
            cycle_tab,
            select_tab,
            toggle_adblock,
            set_overlay,
            sync_theme,
            refresh_extensions,
            open_repo,
            bookmarks::get_bookmarks,
            bookmarks::is_bookmarked,
            bookmarks::add_bookmark,
            bookmarks::remove_bookmark,
            bookmarks::update_bookmark,
            bookmarks::import_bookmarks_html,
            bookmarks::export_bookmarks_html,
            extensions::get_extensions,
            extensions::install_extension,
            extensions::remove_extension,
            extensions::set_extension_enabled,
            extensions::update_extension,
            extensions::search_extensions
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

// 保留未使用导入告警的最小化处理
#[allow(dead_code)]
fn _unused(_: WebviewWindow) {}
