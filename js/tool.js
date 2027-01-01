/*
 * 电子工具集 · 统一工作台逻辑
 * - 左侧菜单切换工具，右侧 iframe 载入对应工具页（带 ?embed=1，隐藏工具页自带标题）
 * - 工具按需创建并缓存，切换不重复加载；自动撑开 iframe 高度，避免内部滚动条
 * - 支持 ?tool=power|ntc|battery|heater 深链与浏览器前进/后退
 * - 主题与站点共用 localStorage 键 sousou-theme，白天 / 黑夜 / 自动 / 跟随系统保持一致
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'sousou-theme';
    var DEFAULT_TOOL = 'power';

    var ICONS = {
        bolt: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4.5 13.2c-.3.4 0 .9.5.9H11l-1 7.9c-.1.6.7.9 1 .4l8.5-11.2c.3-.4 0-.9-.5-.9H13l1-7.9c.1-.6-.7-.9-1-.4Z"/></svg>',
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/></svg>',
        close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
        menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
        home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.8 12 4l8 6.8V20a1 1 0 0 1-1 1h-4.2v-6H9.2v6H5a1 1 0 0 1-1-1Z"/></svg>',
        external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
        moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z"/></svg>',
        sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
        chip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>',
        thermo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0Z"/><path d="M12 10v6"/></svg>',
        battery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="17" height="10" rx="2.5"/><path d="M22 10.5v3"/><path d="M5.5 10.5v3M9 10.5v3M12.5 10.5v3"/></svg>',
        flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c.6 3.2 4.5 4.9 4.5 9.2a4.5 4.5 0 0 1-9 0C7.5 9.4 9 8 9.9 6.1c.8 1 1.4 1.8 2.1 2.3.3-1.5.2-3.5 0-5.4Z"/><path d="M12 21a3 3 0 0 0 3-3c0-1.6-1.5-2.6-3-4.5-1.5 1.9-3 2.9-3 4.5a3 3 0 0 0 3 3Z"/></svg>'
    };

    var TOOLS = [
        {
            id: 'power',
            name: '电源IC电压计算工具',
            desc: '开关电源反馈分压网络：反馈电压 / 输出电压 / 分压电阻互算。',
            tag: '电源',
            icon: 'chip',
            file: 'tool/电源IC电压计算工具.html',
            keywords: '电源 ic 芯片 电压 反馈 fb 分压 电阻 vout vfb 稳压 开关电源'
        },
        {
            id: 'ntc',
            name: 'NTC热敏电阻计算器',
            desc: '由 B 值 / 温度 / 阻值相互换算，覆盖 NTC 常用计算场景。',
            tag: '元件',
            icon: 'thermo',
            file: 'tool/NTC热敏电阻计算器.html',
            keywords: 'ntc 热敏 电阻 温度 阻值 b值 r25 测温'
        },
        {
            id: 'battery',
            name: '电池续航计算工具',
            desc: '根据电池容量、设备功耗与转换损耗，预估设备可用时长。',
            tag: '电源',
            icon: 'battery',
            file: 'tool/电池续航计算工具.html',
            keywords: '电池 续航 容量 功耗 电流 mah 充电 放电 时长'
        },
        {
            id: 'heater',
            name: '发热片温升计算工具',
            desc: '根据电功率、发热面积与材质，预估发热片的稳态温升。',
            tag: '热设计',
            icon: 'flame',
            file: 'tool/发热片温升计算工具.html',
            keywords: '发热片 发热 温升 温度 功率 面积 材质 散热 加热'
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
    var stage = document.getElementById('toolStage');
    var colorMeta = document.getElementById('themeColor');

    var items = {};
    var frames = {};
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

        // 通知已嵌入的工具页立即同步（同标签页内 storage 事件不会触发）
        Object.keys(frames).forEach(function (key) {
            try {
                var win = frames[key].frame && frames[key].frame.contentWindow;
                if (win && typeof win.sousouSyncToolTheme === 'function') {
                    win.sousouSyncToolTheme();
                }
            } catch (e) {
                /* 跨域或尚未就绪时忽略，工具页自身会跟随父页面属性 */
            }
        });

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
                selectTool(tool.id, { push: true });
                closeMenu();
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
    function getToolFromUrl() {
        try {
            return new URLSearchParams(window.location.search).get('tool');
        } catch (e) {
            return null;
        }
    }

    function pushToolUrl(id, replace) {
        var url = '?tool=' + encodeURIComponent(id);
        try {
            if (replace) {
                window.history.replaceState({ tool: id }, '', url);
            } else {
                window.history.pushState({ tool: id }, '', url);
            }
        } catch (e) {
            /* file:// 等环境可能禁止改写地址，忽略即可 */
        }
    }

    function selectTool(id, opts) {
        opts = opts || {};
        var tool = findTool(id);
        if (!tool) {
            tool = findTool(DEFAULT_TOOL);
        }

        // 重复点击当前工具：不重复入栈
        if (currentId === tool.id && frames[tool.id]) {
            return;
        }
        if (opts.push && currentId === tool.id) {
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
        document.title = tool.name + ' | 电子工具集 · Angus';

        ensureFrame(tool);

        Object.keys(frames).forEach(function (key) {
            var rec = frames[key];
            if (key === tool.id) {
                rec.wrap.hidden = false;
                fitFrame(rec);
            } else {
                rec.wrap.hidden = true;
            }
        });

        if (opts.replace) {
            pushToolUrl(tool.id, true);
        } else if (opts.push) {
            pushToolUrl(tool.id, false);
        }
    }

    /* ---------- iframe 管理 ---------- */
    function ensureFrame(tool) {
        if (frames[tool.id]) {
            return frames[tool.id];
        }

        var wrap = document.createElement('div');
        wrap.className = 'frame-wrap';
        wrap.setAttribute('data-tool', tool.id);
        wrap.hidden = true;

        var loading = document.createElement('div');
        loading.className = 'frame-loading';
        loading.setAttribute('role', 'status');
        loading.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>正在加载工具…</span>';

        var frame = document.createElement('iframe');
        frame.src = tool.file + '?embed=1';
        frame.title = tool.name;
        frame.setAttribute('loading', 'eager');
        frame.setAttribute('allowfullscreen', 'false');

        wrap.appendChild(loading);
        wrap.appendChild(frame);
        stage.appendChild(wrap);

        var rec = {
            id: tool.id,
            wrap: wrap,
            frame: frame,
            ready: false,
            ro: null,
            raf: 0
        };
        frames[tool.id] = rec;

        frame.addEventListener('load', function () {
            rec.ready = true;
            wrap.classList.add('is-ready');
            try {
                enhanceEmbedDoc(rec);
            } catch (e) {
                /* file:// 下无法访问 iframe 文档时忽略 */
            }
            fitFrame(rec);
            window.setTimeout(function () { fitFrame(rec); }, 150);
            window.setTimeout(function () { fitFrame(rec); }, 700);
            observeFrame(rec);
        });

        // 加载超时保护：即使 load 未触发，也撤掉遮罩避免一直转圈
        window.setTimeout(function () {
            if (!rec.ready) {
                wrap.classList.add('is-ready');
            }
        }, 8000);

        return rec;
    }

    // 兜底处理：确保被嵌入的工具页处于“嵌入模式”（隐藏其自带标题）
    function enhanceEmbedDoc(rec) {
        var doc = rec.frame.contentDocument;
        if (!doc || !doc.documentElement) {
            return;
        }
        doc.documentElement.classList.add('is-embed');
        if (!doc.getElementById('tool-embed-style')) {
            var style = doc.createElement('style');
            style.id = 'tool-embed-style';
            style.textContent =
                'html.is-embed body{min-height:0!important}' +
                'html.is-embed .container{padding-top:1.25rem!important}' +
                'html.is-embed .container>header{display:none!important}';
            (doc.head || doc.documentElement).appendChild(style);
        }
    }

    function scheduleFit(rec) {
        if (rec.raf) {
            return;
        }
        rec.raf = window.requestAnimationFrame(function () {
            rec.raf = 0;
            fitFrame(rec);
        });
    }

    function fitFrame(rec) {
        if (rec.wrap.hidden) {
            return;
        }
        try {
            var doc = rec.frame.contentDocument;
            if (!doc || !doc.body) {
                return;
            }
            var bodyH = Math.max(doc.body.scrollHeight, doc.body.offsetHeight || 0);
            var htmlH = doc.documentElement.scrollHeight || 0;
            // body 去掉了 min-height，用 body 高度即可反映真实内容高度；极端情况取较大值
            var contentH = Math.max(bodyH, 0);
            if (contentH <= 0) {
                contentH = htmlH;
            }
            var next = Math.max(560, Math.ceil(contentH) + 2);
            var prev = parseInt(rec.frame.style.height, 10) || 0;
            if (Math.abs(prev - next) > 1) {
                rec.frame.style.height = next + 'px';
            }
        } catch (e) {
            /* 跨域或尚未就绪：回退到 CSS 默认高度 */
        }
    }

    function observeFrame(rec) {
        if (rec.ro || !window.ResizeObserver) {
            return;
        }
        try {
            var doc = rec.frame.contentDocument;
            if (!doc || !doc.body) {
                return;
            }
            rec.ro = new ResizeObserver(function () {
                scheduleFit(rec);
            });
            rec.ro.observe(doc.body);
            rec.ro.observe(doc.documentElement);
        } catch (e) {
            /* 忽略 */
        }
    }

    // 首屏空闲时预载其余工具，切换时无需等待
    function preloadOthers() {
        TOOLS.forEach(function (tool) {
            if (!frames[tool.id]) {
                ensureFrame(tool);
            }
        });
    }

    if (document.readyState === 'complete') {
        window.setTimeout(preloadOthers, 500);
    } else {
        window.addEventListener('load', function () {
            window.setTimeout(preloadOthers, 500);
        });
    }

    /* ---------- 侧边栏：桌面端可隐藏（记忆状态），移动端为抽屉菜单 ---------- */
    var SIDEBAR_KEY = 'sousou-sidebar';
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

    /* ---------- 历史记录 ---------- */
    window.addEventListener('popstate', function (e) {
        var id = (e.state && e.state.tool) || getToolFromUrl() || DEFAULT_TOOL;
        selectTool(id);
    });

    /* ---------- 初始化 ---------- */
    renderMenu();
    filterMenu();
    applyTheme(getMode());
    syncMenuBtn();

    var initial = getToolFromUrl();
    selectTool(findTool(initial) ? initial : DEFAULT_TOOL, { replace: true });
})();
