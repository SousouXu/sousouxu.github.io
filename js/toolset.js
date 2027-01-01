/*
 * Angus工具集 · 通用工作台引擎（电子工具集 / 办公工具集共用）
 * - 页面通过 <body data-toolset="ee|office"> 指定工具集，工具清单与图标集中在本文件维护
 * - 左侧菜单切换工具，右侧 iframe 载入对应工具页（带 ?embed=1，隐藏工具页自带标题）
 * - 工具按需创建并缓存，切换不重复加载；普通模式下自动撑开 iframe 高度，
 *   body.toolset-fill 铺满模式下 iframe 撑满工作区（如鼠绘板）
 * - 支持 ?tool=xxx 深链：地址栏随当前工具更新（replaceState），刷新 / 分享保持当前工具，
 *   但不会因切换工具反复堆叠浏览历史，浏览器「返回」可直接退出工具集回到导航页
 * - 切换工具时回到页面顶部、新面板淡入过渡、焦点移到工具标题，操作更连贯
 * - 侧边栏：桌面端可隐藏并记忆状态（localStorage: sousou-sidebar），移动端为抽屉菜单
 * - 主题与站点共用 localStorage 键 sousou-theme，白天 / 黑夜 / 自动 / 跟随系统保持一致
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'sousou-theme';
    var SIDEBAR_KEY = 'sousou-sidebar';
    var TOOL_QUERY_PREFIX = '?embed=1';

    /* ---------- 图标 ---------- */
    var ICONS = {
        paint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.8 2.4a2 2 0 0 1 2.8 0l2 2a2 2 0 0 1 0 2.8L9.5 19.3 3 21l1.7-6.5L16.8 2.4z"/><path d="M5.6 15.1l-.8 3 3-.8 10-10-2.2-2.2-10 10z"/></svg>',
        chip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/></svg>',
        thermo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0Z"/><path d="M12 10v6"/></svg>',
        battery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="17" height="10" rx="2.5"/><path d="M22 10.5v3"/><path d="M5.5 10.5v3M9 10.5v3M12.5 10.5v3"/></svg>',
        flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c.6 3.2 4.5 4.9 4.5 9.2a4.5 4.5 0 0 1-9 0C7.5 9.4 9 8 9.9 6.1c.8 1 1.4 1.8 2.1 2.3.3-1.5.2-3.5 0-5.4Z"/><path d="M12 21a3 3 0 0 0 3-3c0-1.6-1.5-2.6-3-4.5-1.5 1.9-3 2.9-3 4.5a3 3 0 0 0 3 3Z"/></svg>',
        lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"/><path d="M12 14.6v2.4"/></svg>',
        image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4.5 17 4.3-4.1a1.5 1.5 0 0 1 2 0l3.1 2.9 1.8-1.7a1.5 1.5 0 0 1 2 0l2.8 2.7"/></svg>',
        diff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="7.5" height="15" rx="1.8"/><rect x="13.5" y="4.5" width="7.5" height="15" rx="1.8"/><path d="M5.6 9.2h2.4M5.6 12.2h2.4M16 12.2h2.4M16 15.2h2.4"/></svg>'
    };

    /* ---------- 工具集注册表：新增工具 / 调整顺序只改这里 ---------- */
    var SETS = {
        ee: {
            name: '电子工具集',
            defaultTool: 'power',
            tools: [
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
            ]
        },
        office: {
            name: '办公工具集',
            defaultTool: 'paint',
            tools: [
                {
                    id: 'paint',
                    name: '鼠绘板',
                    desc: '在线手绘涂鸦板：画笔 / 橡皮擦，导出 PNG。',
                    tag: '绘图',
                    icon: 'paint',
                    file: 'tool/鼠绘板.html',
                    keywords: '鼠绘 画板 画笔 橡皮擦 涂鸦 绘图 手绘 画画 png 触屏'
                },
                {
                    id: 'cipher',
                    name: '文字加密工具',
                    desc: '用密码加密 / 解密文字，本地完成不上传。',
                    tag: '安全',
                    icon: 'lock',
                    file: 'tool/文字加密工具.html',
                    keywords: '加密 解密 密码 文字 文本 aes 隐私 安全 锁 cipher encrypt decrypt'
                },
                {
                    id: 'image',
                    name: '图片压缩 / 格式转换',
                    desc: '批量压缩、缩放图片，支持 JPG / PNG / WebP 互转。',
                    tag: '图片',
                    icon: 'image',
                    file: 'tool/图片压缩转换工具.html',
                    keywords: '图片 压缩 格式 转换 缩放 尺寸 jpg jpeg png webp 批量 大小 体积'
                },
                {
                    id: 'diff',
                    name: '文本对比工具',
                    desc: '并排对比两段文本，高亮新增、删除与修改。',
                    tag: '文本',
                    icon: 'diff',
                    file: 'tool/文本对比工具.html',
                    keywords: '文本 对比 比较 diff 差异 代码 合同 修改 新增 删除 行内'
                }
            ]
        }
    };

    var body = document.body;
    var root = document.documentElement;
    var SET = SETS[body.getAttribute('data-toolset')] || SETS.ee;
    var TOOLS = SET.tools;
    var DEFAULT_TOOL = SET.defaultTool;
    var FILL_MODE = body.classList.contains('toolset-fill');

    var scrim = document.getElementById('scrim');
    var menuBtn = document.getElementById('menuBtn');
    var sideClose = document.getElementById('sideClose');
    var searchBox = document.getElementById('searchBox');
    var searchInput = document.getElementById('toolSearch');
    var searchClear = document.getElementById('searchClear');
    var menuEl = document.getElementById('toolMenu');
    var menuEmpty = document.getElementById('menuEmpty');
    var menuCount = document.getElementById('menuCount');
    var currentBox = document.querySelector('.current');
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
            /* 隐私模式读取失败时按默认「自动」处理 */
        }
        return 'auto';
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
        TOOLS.forEach(function (tool) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tool-item';
            btn.setAttribute('data-tool', tool.id);
            btn.setAttribute('aria-current', 'false');
            btn.innerHTML =
                '<span class="tool-ico">' + (ICONS[tool.icon] || '') + '</span>' +
                '<span class="tool-info"><span class="tool-name"></span><span class="tool-desc"></span></span>';
            btn.querySelector('.tool-name').textContent = tool.name;
            btn.querySelector('.tool-desc').textContent = tool.desc;
            btn.setAttribute('aria-label', tool.name + '：' + tool.desc);
            btn.title = tool.name;

            btn.addEventListener('click', function () {
                // 先收起移动端抽屉，再切换工具并回到顶部，避免抽屉遮挡切换动画
                closeMenu();
                selectTool(tool.id, { user: true });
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

    // 仅同步地址栏，不新增历史记录：切换工具不污染浏览器「返回」栈
    function syncToolUrl(id) {
        var url = '?tool=' + encodeURIComponent(id);
        try {
            window.history.replaceState({ tool: id }, '', url);
        } catch (e) {
            /* file:// 等环境可能禁止改写地址，忽略即可 */
        }
    }

    function resetScroll() {
        try {
            window.scrollTo(0, 0);
        } catch (e) {
            root.scrollTop = 0;
            body.scrollTop = 0;
        }
    }

    // 重新触发一次入场动画（先移除类并强制回流，保证连续切换也能重播）
    function replayAnimation(el, className) {
        if (!el) {
            return;
        }
        el.classList.remove(className);
        void el.offsetWidth;
        el.classList.add(className);
    }

    function focusTitle() {
        if (!currentTitle) {
            return;
        }
        try {
            currentTitle.focus({ preventScroll: true });
        } catch (e) {
            currentTitle.focus();
        }
    }

    function selectTool(id, opts) {
        opts = opts || {};
        var tool = findTool(id) || findTool(DEFAULT_TOOL);
        if (!tool) {
            return;
        }

        // 重复点击当前工具：不重复切换，也不重复入栈
        if (currentId === tool.id && frames[tool.id]) {
            return;
        }

        var prevId = currentId;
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
        document.title = tool.name + ' | ' + SET.name + ' · Angus';

        ensureFrame(tool);
        var activeRec = frames[tool.id];

        Object.keys(frames).forEach(function (key) {
            var rec = frames[key];
            if (key === tool.id) {
                rec.wrap.hidden = false;
                fitFrame(rec);
            } else {
                rec.wrap.hidden = true;
            }
        });

        syncToolUrl(tool.id);

        // 真正的「切换」（非首次加载）：回到顶部 → 内容淡入 → 焦点移到新标题
        if (prevId && prevId !== tool.id) {
            resetScroll();
            replayAnimation(activeRec.wrap, 'is-entering');
            replayAnimation(currentBox, 'is-swapping');
            if (opts.user || opts.focus) {
                focusTitle();
            }
        } else if (opts.user) {
            focusTitle();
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
        loading.innerHTML = '<span class="spinner" aria-hidden="true"></span><span></span>';
        loading.lastChild.textContent = '正在加载' + tool.name + '…';

        var frame = document.createElement('iframe');
        frame.src = tool.file + TOOL_QUERY_PREFIX;
        frame.title = tool.name;
        frame.setAttribute('loading', 'eager');
        frame.setAttribute('allowfullscreen', 'false');

        wrap.addEventListener('animationend', function (e) {
            if (e.target === wrap) {
                wrap.classList.remove('is-entering');
            }
        });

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
            if (!FILL_MODE) {
                try {
                    enhanceEmbedDoc(rec);
                } catch (e) {
                    /* file:// 下无法访问 iframe 文档时忽略 */
                }
                fitFrame(rec);
                window.setTimeout(function () { fitFrame(rec); }, 150);
                window.setTimeout(function () { fitFrame(rec); }, 700);
                observeFrame(rec);
            }
        });

        // 加载超时保护：即使 load 未触发，也撤掉遮罩避免一直转圈
        window.setTimeout(function () {
            if (!rec.ready) {
                wrap.classList.add('is-ready');
            }
        }, 8000);

        return rec;
    }

    // 兜底处理：确保被嵌入的计算类工具页处于“嵌入模式”（隐藏其自带标题）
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
        if (FILL_MODE || rec.wrap.hidden) {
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
        if (FILL_MODE || rec.ro || !window.ResizeObserver) {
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

    // 首屏空闲时逐个错峰预载其余工具：
    // 既能在切换时免等待，又避免多个工具页同时加载抢占主线程导致首次交互卡顿
    function preloadOthers() {
        var pending = TOOLS.filter(function (tool) {
            return !frames[tool.id];
        });
        (function next() {
            if (!pending.length) {
                return;
            }
            ensureFrame(pending.shift());
            window.setTimeout(next, 320);
        })();
    }

    if (document.readyState === 'complete') {
        window.setTimeout(preloadOthers, 400);
    } else {
        window.addEventListener('load', function () {
            window.setTimeout(preloadOthers, 400);
        });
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

    /* ---------- 历史记录（兼容旧版本推送过的 ?tool= 历史条目） ---------- */
    window.addEventListener('popstate', function (e) {
        var id = (e.state && e.state.tool) || getToolFromUrl() || DEFAULT_TOOL;
        selectTool(id, { focus: true });
    });

    /* ---------- 初始化 ---------- */
    renderMenu();
    filterMenu();
    applyTheme(getMode());
    syncMenuBtn();
    if (currentBox) {
        currentBox.addEventListener('animationend', function (e) {
            if (e.target === currentBox) {
                currentBox.classList.remove('is-swapping');
            }
        });
    }

    var initial = getToolFromUrl();
    selectTool(findTool(initial) ? initial : DEFAULT_TOOL);
})();
