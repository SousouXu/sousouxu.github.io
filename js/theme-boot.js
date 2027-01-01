/*
 * 首屏同步脚本（须在样式渲染前同步加载，避免闪屏）
 * 1. 主题：读取 sousou-theme（白天 / 黑夜 / 自动 / 跟随系统）并写入 <html data-theme data-theme-mode>
 * 2. 背景：读取 sousou-bg / sousou-bg-url，预设写 data-bg，自定义网络图注入 --bg-photo 变量
 * 3. 侧栏：工具集页面默认展开侧边栏（折叠仅本次会话生效，刷新后恢复展开）
 * 站点 index.html、tool.html、office.html 共用本文件，完整交互逻辑见 js/theme.js
 */
(function () {
    'use strict';

    var root = document.documentElement;

    /* ---------- 主题（默认自动：06:00–18:00 白天，其余时间黑夜） ---------- */
    var mode = 'auto';
    var theme = 'dark';
    try {
        var saved = localStorage.getItem('sousou-theme');
        if (saved === 'light' || saved === 'dark' || saved === 'auto' || saved === 'system') {
            mode = saved;
        }
    } catch (e) {
        mode = 'auto';
    }
    if (mode === 'light' || mode === 'dark') {
        theme = mode;
    } else if (mode === 'auto') {
        var h = new Date().getHours();
        theme = (h >= 6 && h < 18) ? 'light' : 'dark';
    } else if (window.matchMedia) {
        theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-theme-mode', mode);

    /* ---------- 背景图 ---------- */
    var bg = 'default';
    var bgUrl = '';
    try {
        var savedBg = localStorage.getItem('sousou-bg');
        if (savedBg === 'wp1' || savedBg === 'wp2' || savedBg === 'wp3') {
            bg = savedBg;
        } else if (savedBg === 'custom') {
            bgUrl = localStorage.getItem('sousou-bg-url') || '';
            bg = bgUrl ? 'custom' : 'default';
        }
    } catch (e) {
        bg = 'default';
    }
    // 首屏路径与 theme.js 的 isValidBgUrl 保持一致：拦截可执行伪协议与非图片 data:
    if (/^\s*(javascript|vbscript|file)\s*:/i.test(bgUrl) ||
        (/^\s*data:/i.test(bgUrl) && !/^\s*data:image\//i.test(bgUrl))) {
        bgUrl = '';
        bg = 'default';
    }
    root.setAttribute('data-bg', bg);
    if (bg === 'custom') {
        var absBgUrl = bgUrl;
        try {
            absBgUrl = new URL(bgUrl, document.baseURI).href;
        } catch (e) {
            absBgUrl = bgUrl;
        }
        root.style.setProperty('--bg-photo', 'url(' + JSON.stringify(absBgUrl) + ')');
        root.style.setProperty('--bg-veil', 'var(--bg-veil-photo)');
    }

})();
