/*
 * 首屏同步脚本（须在样式渲染前同步加载，避免闪屏）
 * 1. 主题：读取 sousou-theme（白天 / 黑夜 / 自动 / 跟随系统）并写入 <html data-theme data-theme-mode>
 * 2. 背景：读取 sousou-bg / sousou-bg-url，预设写 data-bg，自定义网络图注入 --bg-photo 变量
 * 3. 侧栏：桌面端读取 sousou-sidebar，折叠状态首屏生效（仅工具集页面有对应样式）
 * 站点 index.html、tool.html、office.html 共用本文件，完整交互逻辑见 js/theme.js
 */
(function () {
    'use strict';

    var root = document.documentElement;

    /* ---------- 主题 ---------- */
    var mode = 'system';
    var theme = 'dark';
    try {
        var saved = localStorage.getItem('sousou-theme');
        if (saved === 'light' || saved === 'dark' || saved === 'auto' || saved === 'system') {
            mode = saved;
        }
        if (mode === 'light' || mode === 'dark') {
            theme = mode;
        } else if (mode === 'auto') {
            var h = new Date().getHours();
            theme = (h >= 6 && h < 18) ? 'light' : 'dark';
        } else if (window.matchMedia) {
            theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
    } catch (e) {
        theme = 'dark';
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

    /* ---------- 侧边栏折叠状态（仅工具集页面生效） ---------- */
    try {
        if (window.matchMedia && window.matchMedia('(min-width: 1024px)').matches &&
            localStorage.getItem('sousou-sidebar') === 'collapsed') {
            root.classList.add('side-collapsed');
        }
    } catch (e) {
        /* 隐私模式读取失败时按展开处理 */
    }
})();
