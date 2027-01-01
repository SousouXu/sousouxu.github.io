/*
 * 办公工具集 · 统一工作台逻辑（与电子工具集 js/tool.js 同一套界面与交互）
 * - 左侧菜单切换工具，右侧 iframe 铺满工作区载入工具页（?embed=1）
 * - 侧边栏：桌面端可隐藏并记忆状态（localStorage: sousou-sidebar），移动端为抽屉菜单
 * - 主题与站点共用 localStorage 键 sousou-theme，白天 / 黑夜 / 自动 / 跟随系统保持一致
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'sousou-theme';
    var SIDEBAR_KEY = 'sousou-sidebar';
    var SET_NAME = '办公工具集';
    var DEFAULT_TOOL = 'paint';

    var ICONS = {
        paint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.8 2.4a2 2 0 0 1 2.8 0l2 2a2 2 0 0 1 0 2.8L9.5 19.3 3 21l1.7-6.5L16.8 2.4z"/><path d="M5.6 15.1l-.8 3 3-.8 10-10-2.2-2.2-10 10z"/></svg>',
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
        home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.8 12 4l8 6.8V20a1 1 0 0 1-1 1h-4.2v-6H9.2v6H5a1 1 0 0 1-1-1Z"/></svg>',
        external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
        moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z"/></svg>',
        sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>'
    };

    var TOOLS = [
        {
            id: 'paint',
            name: '鼠绘板',
            desc: '在线手绘涂鸦板：画笔 / 橡皮擦，导出 PNG。',
            tag: '绘图',
            icon: 'paint',
            file: 'tool/鼠绘板.html',
            keywords: '鼠绘 画板 画笔 橡皮擦 涂鸦 绘图 手绘 画画 png 触屏'
        }
    ];

    var root = document.documentElement;
    var body = document.body;

    var sidebar = document.getElementById('sidebar');
    var scrim = document.getElementById('scrim');
    var menuBtn = document.getElementById('menuBtn');
    var sideClose = document.getElementById('sideClose');
    var searchBox = document.getElementById('searchBox');
    var searchInput = document.getElementById('toolSearch');
    var searchClear = document.getElementById('searchClear');
    var menuEl = document.getElementById('toolMenu');
    var menuEmpty = document.getElementById('menuEmpty');
    var menuCount = document.getElementById('menuCount');
    var currentKicker = document.getElementById('currentKicker');
    var currentTitle = document.getElementById('currentTitle');
    var currentDesc = document.getElementById('currentDesc');
    var openExternal = document.getElementById('openExternal');
    var frame = document.getElementById('paintFrame');
    var frameWrap = document.getElementById('paintWrap');
    var colorMeta = document.getElementById('themeColor');

    var items = {};
    var currentId = null;

    /* ---------- 工具函数 ---------- */
    function findTool(id) {
        for (var i = 0; i < TOOLS.length; i++) {
            if (TOOLS[i].id === id) {
                return TOOLS[i];
            }
        }
        return null;
    }

    function pad2(n) {
        return n < 10 ? '0' + n : '' + n;
    }

    /* ---------- 主题（与站点共用 sousou-theme） ---------- */
    function getMode() {
        try {
            var saved = localStorage.getItem(STORAGE_KEY);
            if (saved === 'light' || saved === 'dark' || saved === 'auto' || saved === 'system') {
                return saved;
            }
        } catch (e) {
            /* 隐私模式读取失败时按跟随系统处理 */
        }
        return 'system';
    }

    function resolveTheme(mode) {
        if (mode === 'light' || mode === 'dark') {
            return mode;
        }
        if (mode === 'auto') {
            var h = new Date().getHours();
            return (h >= 6 && h < 18) ? 'light' : 'dark';
        }
        var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
        return (mq && mq.matches) ? 'light' : 'dark';
    }

    function applyTheme(mode) {
        var theme = resolveTheme(mode);
        var isLight = theme === 'light';
        root.setAttribute('data-theme', theme);
        root.setAttribute('data-theme-mode', mode);
        if (colorMeta) {
            colorMeta.setAttribute('content', isLight ? '#eef0f7' : '#111116');
        }

        var action = isLight ? '切换到黑夜模式' : '切换到白天模式';
        var toggles = document.querySelectorAll('[data-theme-toggle]');
        Array.prototype.forEach.call(toggles, function (btn) {
            btn.setAttribute('aria-label', action);
            btn.setAttribute('title', action);
        });
        var label = document.getElementById('sideThemeLabel');
        if (label) {
            label.textContent = action;
        }
    }

    function saveTheme(mode) {
        try {
            localStorage.setItem(STORAGE_KEY, mode);
        } catch (e) {
            /* 写入失败时仅本次会话生效 */
        }
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-theme-toggle]'), function (btn) {
        btn.addEventListener('click', function () {
            var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
            saveTheme(next);
            applyTheme(next);
        });
    });

    // 跟随系统 / 自动模式：与站点 theme.js 保持一致的实时切换
    if (window.matchMedia) {
        var systemMedia = window.matchMedia('(prefers-color-scheme: light)');
        var onSystemChange = function () {
            if (getMode() === 'system') {
                applyTheme('system');
            }
        };
        if (systemMedia.addEventListener) {
            systemMedia.addEventListener('change', onSystemChange);
        } else if (systemMedia.addListener) {
            systemMedia.addListener(onSystemChange);
        }
    }

    setInterval(function () {
        if (root.getAttribute('data-theme-mode') === 'auto') {
            var theme = resolveTheme('auto');
            if (root.getAttribute('data-theme') !== theme) {
                applyTheme('auto');
            }
        }
    }, 60000);

    window.addEventListener('storage', function (e) {
        if (e.key === STORAGE_KEY || e.key === null) {
            applyTheme(getMode());
        }
    });

    /* ---------- 渲染工具菜单 ---------- */
    function renderMenu() {
        TOOLS.forEach(function (tool, index) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tool-item';
            btn.setAttribute('data-tool', tool.id);
            btn.setAttribute('aria-current', 'false');
            btn.innerHTML =
                '<span class="tool-ico">' + ICONS[tool.icon] + '</span>' +
                '<span class="tool-info"><span class="tool-name"></span><span class="tool-desc"></span></span>';
            btn.querySelector('.tool-name').textContent = tool.name;
            btn.querySelector('.tool-desc').textContent = tool.desc;
            btn.setAttribute('aria-label', tool.name + '：' + tool.desc);
            btn.title = tool.name;

            btn.addEventListener('click', function () {
                selectTool(tool.id);
                if (!isDesktopLayout()) {
                    closeMenu();
                }
            });

            menuEl.appendChild(btn);
            items[tool.id] = btn;
        });
        menuCount.textContent = TOOLS.length + ' 个工具';
    }

    /* ---------- 搜索过滤 ---------- */
    function filterMenu() {
        var raw = searchInput.value.trim();
        var keyword = raw.toLowerCase();
        searchBox.classList.toggle('has-value', !!raw);

        var visible = 0;
        TOOLS.forEach(function (tool) {
            var haystack = (tool.name + ' ' + tool.desc + ' ' + tool.tag + ' ' + tool.keywords).toLowerCase();
            var match = !keyword || haystack.indexOf(keyword) > -1;
            items[tool.id].hidden = !match;
            if (match) {
                visible++;
            }
        });

        menuEmpty.hidden = visible > 0;
        menuEmpty.textContent = raw ? '未找到包含「' + raw + '」的工具，换个关键词试试' : '';
        menuCount.textContent = keyword ? visible + ' / ' + TOOLS.length + ' 个工具' : TOOLS.length + ' 个工具';
    }

    searchInput.addEventListener('input', filterMenu);

    searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            var first = menuEl.querySelector('.tool-item:not([hidden])');
            if (first) {
                first.click();
            }
        } else if (e.key === 'Escape' && searchInput.value) {
            e.stopPropagation();
            searchInput.value = '';
            filterMenu();
        }
    });

    searchClear.addEventListener('click', function () {
        searchInput.value = '';
        filterMenu();
        searchInput.focus();
    });

    /* ---------- 工具切换 ---------- */
    function selectTool(id) {
        var tool = findTool(id) || findTool(DEFAULT_TOOL);
        if (!tool) {
            return;
        }
        currentId = tool.id;
        var index = TOOLS.indexOf(tool);

        TOOLS.forEach(function (t) {
            var active = t.id === tool.id;
            items[t.id].classList.toggle('is-active', active);
            items[t.id].setAttribute('aria-current', active ? 'page' : 'false');
        });

        currentKicker.textContent = tool.tag + ' · 工具 ' + pad2(index + 1);
        currentTitle.textContent = tool.name;
        currentDesc.textContent = tool.desc;
        openExternal.href = tool.file;
        openExternal.setAttribute('aria-label', '在新窗口打开「' + tool.name + '」');
        document.title = tool.name + ' | ' + SET_NAME + ' · Angus';
    }

    /* ---------- iframe 加载状态 ---------- */
    if (frame && frameWrap) {
        var markReady = function () {
            frameWrap.classList.add('is-ready');
        };
        frame.addEventListener('load', function () {
            markReady();
            window.setTimeout(markReady, 1200);
        });
        window.setTimeout(markReady, 8000);
    }

    /* ---------- 侧边栏：桌面端可隐藏（记忆状态），移动端为抽屉菜单 ---------- */
    var desktopMedia = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;

    function isDesktopLayout() {
        return !desktopMedia || desktopMedia.matches;
    }

    function isDrawerOpen() {
        return body.classList.contains('menu-open');
    }

    function isSideCollapsed() {
        return root.classList.contains('side-collapsed');
    }

    function syncMenuBtn() {
        var expanded;
        var label;
        if (isDesktopLayout()) {
            expanded = !isSideCollapsed();
            label = expanded ? '隐藏工具菜单' : '显示工具菜单';
        } else {
            expanded = isDrawerOpen();
            label = expanded ? '关闭工具菜单' : '打开工具菜单';
        }
        menuBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        menuBtn.setAttribute('aria-label', label);
        menuBtn.title = label;
    }

    function openMenu() {
        body.classList.add('menu-open');
        syncMenuBtn();
    }

    function closeMenu() {
        body.classList.remove('menu-open');
        syncMenuBtn();
    }

    function setCollapsed(collapsed, persist) {
        root.classList.toggle('side-collapsed', collapsed);
        if (persist) {
            try {
                localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'open');
            } catch (e) {
                /* 写入失败时仅本次会话生效 */
            }
        }
        syncMenuBtn();
    }

    menuBtn.addEventListener('click', function () {
        if (isDesktopLayout()) {
            setCollapsed(!isSideCollapsed(), true);
        } else if (isDrawerOpen()) {
            closeMenu();
        } else {
            openMenu();
        }
    });

    sideClose.addEventListener('click', function () {
        if (isDesktopLayout()) {
            setCollapsed(true, true);
        } else {
            closeMenu();
        }
    });

    scrim.addEventListener('click', closeMenu);

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && isDrawerOpen()) {
            closeMenu();
            menuBtn.focus();
        }
    });

    if (desktopMedia) {
        var onDesktopChange = function () {
            if (desktopMedia.matches) {
                closeMenu();
            }
            syncMenuBtn();
        };
        if (desktopMedia.addEventListener) {
            desktopMedia.addEventListener('change', onDesktopChange);
        } else if (desktopMedia.addListener) {
            desktopMedia.addListener(onDesktopChange);
        }
    }

    /* ---------- 初始化 ---------- */
    renderMenu();
    filterMenu();
    applyTheme(getMode());
    syncMenuBtn();
    selectTool(DEFAULT_TOOL);
})();
