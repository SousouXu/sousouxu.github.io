/*
 * 外观设置：主题模式（白天 / 黑夜 / 自动 / 跟随系统）+ 背景图切换（本地预设 / 网络图片）
 * - 主题与背景设置保存在 localStorage，首屏由 js/theme-boot.js 同步应用，避免闪屏
 * - 默认（未设置过时）使用「自动」模式：06:00–18:00 白天，其余时间黑夜
 * - 白天 / 黑夜：强制对应主题
 * - 跟随系统：响应系统浅色 / 深色设置并实时跟随变化
 * - 背景图：可选默认或 3 张原创生成壁纸，也可粘贴任意网络图片链接（http/https 或 data:image）
 */
(function () {
    var STORAGE_KEY = 'sousou-theme';
    var STORAGE_BG = 'sousou-bg';
    var STORAGE_BG_URL = 'sousou-bg-url';
    var THEME_COLORS = { light: '#eef0f7', dark: '#111116' };
    var PRESET_BGS = ['default', 'wp1', 'wp2', 'wp3'];
    var root = document.documentElement;
    var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
    var colorMeta = document.getElementById('themeColor');
    var buttons = Array.prototype.slice.call(document.querySelectorAll('.theme-btn'));
    var bgButtons = Array.prototype.slice.call(document.querySelectorAll('.bg-btn'));
    var bgUrlRow = document.getElementById('bgUrlRow');
    var bgUrlInput = document.getElementById('bgUrlInput');
    var bgUrlApply = document.getElementById('bgUrlApply');
    var bgUrlHint = document.getElementById('bgUrlHint');
    var BG_HINT_DEFAULT = bgUrlHint ? bgUrlHint.textContent : '';

    /* ---------- 主题模式 ---------- */
    function getMode() {
        var saved = null;
        try {
            saved = localStorage.getItem(STORAGE_KEY);
        } catch (e) {
            saved = null;
        }
        if (saved === 'light' || saved === 'dark' || saved === 'auto' || saved === 'system') {
            return saved;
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
        return (media && media.matches) ? 'light' : 'dark';
    }

    function apply(mode) {
        var theme = resolveTheme(mode);
        root.setAttribute('data-theme', theme);
        root.setAttribute('data-theme-mode', mode);
        if (colorMeta) {
            colorMeta.setAttribute('content', THEME_COLORS[theme]);
        }
        buttons.forEach(function (btn) {
            var active = btn.getAttribute('data-mode') === mode;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    function save(mode) {
        try {
            localStorage.setItem(STORAGE_KEY, mode);
        } catch (e) {
            /* 隐私模式下无法写入时忽略，仅本次会话生效 */
        }
    }

    buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
            var mode = btn.getAttribute('data-mode');
            if (!mode) {
                return;
            }
            save(mode);
            apply(mode);
        });
    });

    /* ---------- 背景图 ---------- */
    function readBgFromStorage() {
        var bg = 'default';
        var url = '';
        try {
            var saved = localStorage.getItem(STORAGE_BG);
            url = localStorage.getItem(STORAGE_BG_URL) || '';
            if (PRESET_BGS.indexOf(saved) > -1) {
                bg = saved;
            } else if (saved === 'custom' && url) {
                bg = 'custom';
            }
        } catch (e) {
            bg = 'default';
        }
        return { bg: bg, url: url };
    }

    function readBgUrlInput() {
        return bgUrlInput ? bgUrlInput.value.trim() : '';
    }

    function isValidBgUrl(url) {
        if (!url) {
            return false;
        }
        // 拦截可执行脚本伪协议；其余允许 http(s)、data:image 或本地相对路径
        if (/^\s*(javascript|vbscript|file)\s*:/i.test(url)) {
            return false;
        }
        if (/^\s*data:/i.test(url) && !/^\s*data:image\//i.test(url)) {
            return false;
        }
        return true;
    }

    function setHint(text, isError) {
        if (!bgUrlHint) {
            return;
        }
        bgUrlHint.textContent = text;
        bgUrlHint.classList.toggle('is-error', !!isError);
    }

    function resolveBgUrl(url) {
        // 相对路径需转为绝对地址：CSS 变量在样式表中参与计算，相对 url() 会按 css 文件目录解析
        try {
            return new URL(url, document.baseURI).href;
        } catch (e) {
            return url;
        }
    }

    function applyBg(bg, url) {
        if (bg === 'custom' && isValidBgUrl(url)) {
            root.setAttribute('data-bg', 'custom');
            root.style.setProperty('--bg-photo', 'url(' + JSON.stringify(resolveBgUrl(url)) + ')');
            root.style.setProperty('--bg-veil', 'var(--bg-veil-photo)');
        } else {
            bg = PRESET_BGS.indexOf(bg) > -1 ? bg : 'default';
            root.style.removeProperty('--bg-photo');
            root.style.removeProperty('--bg-veil');
            root.setAttribute('data-bg', bg);
            if (bgUrlInput) {
                bgUrlInput.value = '';
            }
        }
        bgButtons.forEach(function (btn) {
            var active = btn.getAttribute('data-bg') === bg;
            btn.classList.toggle('is-active', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        if (bgUrlRow) {
            bgUrlRow.classList.toggle('is-active', bg === 'custom');
        }
        setHint(BG_HINT_DEFAULT, false);
    }

    function saveBg(bg, url) {
        try {
            localStorage.setItem(STORAGE_BG, bg);
            if (typeof url === 'string' && url) {
                localStorage.setItem(STORAGE_BG_URL, url);
            } else {
                // 切回预设背景时清掉旧的自定义链接，避免下次进入设置面板仍回填过期地址
                localStorage.removeItem(STORAGE_BG_URL);
            }
        } catch (e) {
            /* 隐私模式下无法写入时忽略 */
        }
    }

    function applyStoredBg() {
        var data = readBgFromStorage();
        applyBg(data.bg, data.url);
        if (bgUrlInput && data.bg === 'custom') {
            bgUrlInput.value = data.url;
        }
    }

    bgButtons.forEach(function (btn) {
        btn.addEventListener('click', function () {
            var bg = btn.getAttribute('data-bg');
            if (PRESET_BGS.indexOf(bg) < 0) {
                return;
            }
            saveBg(bg);
            applyBg(bg);
            setSettingsOpen(false);
        });
    });

    function applyCustomFromInput() {
        var url = readBgUrlInput();
        if (!isValidBgUrl(url)) {
            setHint('请输入有效的图片链接（http/https，或 data:image 开头的图片数据）', true);
            if (bgUrlInput) {
                bgUrlInput.focus();
            }
            return;
        }
        saveBg('custom', url);
        applyBg('custom', url);
        setSettingsOpen(false);
    }

    if (bgUrlApply && bgUrlInput) {
        bgUrlApply.addEventListener('click', applyCustomFromInput);
        bgUrlInput.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                applyCustomFromInput();
            } else if (e.key === 'Escape') {
                e.stopPropagation();
            }
        });
        bgUrlInput.addEventListener('input', function () {
            if (bgUrlHint && bgUrlHint.classList.contains('is-error')) {
                setHint(BG_HINT_DEFAULT, false);
            }
        });
    }

    /* ---------- 设置面板展开 / 收起 ---------- */
    var settingsToggle = document.getElementById('settingsToggle');
    var settingsPanel = document.getElementById('settingsPanel');

    function setSettingsOpen(open) {
        if (!settingsToggle || !settingsPanel) {
            return;
        }
        settingsPanel.hidden = !open;
        settingsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (settingsToggle && settingsPanel) {
        settingsToggle.addEventListener('click', function (e) {
            e.stopPropagation();
            setSettingsOpen(settingsPanel.hidden);
            setToolMenuOpen(false);
        });

        document.addEventListener('click', function (e) {
            if (!settingsPanel.hidden && !settingsPanel.contains(e.target) && !settingsToggle.contains(e.target)) {
                setSettingsOpen(false);
            }
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && !settingsPanel.hidden) {
                setSettingsOpen(false);
                settingsToggle.focus();
            }
        });

        // 选择主题后自动收起面板
        buttons.forEach(function (btn) {
            btn.addEventListener('click', function () {
                setSettingsOpen(false);
            });
        });
    }

    /* ---------- Angus工具集下拉菜单 ---------- */
    var toolMenu = document.getElementById('toolMenu');
    var toolToggle = document.getElementById('toolMenuToggle');
    var toolPanel = document.getElementById('toolMenuPanel');
    var toolItems = toolPanel ? Array.prototype.slice.call(toolPanel.querySelectorAll('.tool-menu-item')) : [];
    var toolGroups = toolPanel ? Array.prototype.slice.call(toolPanel.querySelectorAll('.tool-menu-group')) : [];

    function isToolMenuOpen() {
        return !!(toolPanel && !toolPanel.hidden);
    }

    function setToolMenuOpen(open, returnFocus) {
        if (!toolToggle || !toolPanel) {
            return;
        }
        toolPanel.hidden = !open;
        toolToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (!open) {
            // 收起主面板时一并重置二级子菜单
            toolGroups.forEach(function (group) {
                var sub = group.querySelector('.tool-submenu');
                var trigger = group.querySelector('.tool-menu-item');
                if (sub) {
                    sub.hidden = true;
                }
                if (trigger) {
                    trigger.setAttribute('aria-expanded', 'false');
                }
                group.classList.remove('is-open');
            });
        }
        if (open) {
            setSettingsOpen(false);
        } else if (returnFocus) {
            toolToggle.focus();
        }
    }

    if (toolToggle && toolPanel) {
        var toolMenuCloseTimer = null;
        var toolMenuByHover = false;

        function cancelToolMenuClose() {
            if (toolMenuCloseTimer) {
                clearTimeout(toolMenuCloseTimer);
                toolMenuCloseTimer = null;
            }
        }

        function scheduleToolMenuClose() {
            // 已有收起计时则不重置：鼠标持续在菜单外移动时也会按时收起
            if (toolMenuCloseTimer) {
                return;
            }
            toolMenuCloseTimer = setTimeout(function () {
                toolMenuCloseTimer = null;
                if (isToolMenuOpen()) {
                    toolMenuByHover = false;
                    setToolMenuOpen(false);
                }
            }, 260);
        }

        function closeToolMenuNow() {
            cancelToolMenuClose();
            if (isToolMenuOpen()) {
                toolMenuByHover = false;
                setToolMenuOpen(false);
            }
        }

        // 鼠标移入即自动展开；悬停期间不收起（触屏不处理，避免干扰点击）
        if (toolMenu) {
            toolMenu.addEventListener('pointerenter', function (e) {
                if (e.pointerType === 'touch') {
                    return;
                }
                cancelToolMenuClose();
                if (!isToolMenuOpen()) {
                    toolMenuByHover = true;
                    setToolMenuOpen(true);
                }
            });

            toolMenu.addEventListener('pointerleave', function (e) {
                if (e.pointerType === 'touch') {
                    return;
                }
                scheduleToolMenuClose();
            });
        }

        // 鼠标移到弹出面板上时保持展开（面板在触发器下方，中间有间隙）
        toolPanel.addEventListener('pointerenter', function (e) {
            if (e.pointerType === 'touch') {
                return;
            }
            cancelToolMenuClose();
        });

        // 兜底：鼠标只要在菜单外移动就收起（覆盖 pointerleave 丢失的情况：
        // 从菜单直接移出窗口、点击链接打开新标签导致焦点切换等）
        document.addEventListener('pointermove', function (e) {
            if (e.pointerType === 'touch' || !isToolMenuOpen()) {
                return;
            }
            if (toolMenu && toolMenu.contains(e.target)) {
                cancelToolMenuClose();
                return;
            }
            scheduleToolMenuClose();
        });

        // 鼠标离开页面 / 窗口失焦时立即收起，避免菜单残留
        document.documentElement.addEventListener('mouseleave', closeToolMenuNow);
        window.addEventListener('blur', closeToolMenuNow);

        // 二级子菜单：悬停 / 聚焦「电子工具集 / 办公工具集」时展开其下的具体工具
        function setToolSubOpen(group, open) {
            var sub = group.querySelector('.tool-submenu');
            var trigger = group.querySelector('.tool-menu-item');
            if (!sub || !trigger) {
                return;
            }
            sub.hidden = !open;
            trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
            group.classList.toggle('is-open', open);
        }

        function closeOtherSubs(current) {
            toolGroups.forEach(function (g) {
                if (g !== current) {
                    setToolSubOpen(g, false);
                }
            });
        }

        toolGroups.forEach(function (group) {
            var sub = group.querySelector('.tool-submenu');
            var trigger = group.querySelector('.tool-menu-item');
            if (!sub || !trigger) {
                return;
            }
            var subCloseTimer = null;
            var subLinks = Array.prototype.slice.call(sub.querySelectorAll('.tool-submenu-link'));

            function cancelSubClose() {
                if (subCloseTimer) {
                    clearTimeout(subCloseTimer);
                    subCloseTimer = null;
                }
            }

            function scheduleSubClose() {
                cancelSubClose();
                subCloseTimer = setTimeout(function () {
                    subCloseTimer = null;
                    setToolSubOpen(group, false);
                }, 220);
            }

            group.addEventListener('pointerenter', function (e) {
                if (e.pointerType === 'touch') {
                    return;
                }
                cancelSubClose();
                closeOtherSubs(group);
                setToolSubOpen(group, true);
            });

            group.addEventListener('pointerleave', function (e) {
                if (e.pointerType === 'touch') {
                    return;
                }
                scheduleSubClose();
            });

            // 键盘聚焦到父项时同步展开子菜单；→ 进入子菜单首项
            trigger.addEventListener('focus', function () {
                cancelSubClose();
                closeOtherSubs(group);
                setToolSubOpen(group, true);
            });

            trigger.addEventListener('keydown', function (e) {
                if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelSubClose();
                    closeOtherSubs(group);
                    setToolSubOpen(group, true);
                    if (subLinks.length) {
                        subLinks[0].focus();
                    }
                }
            });

            // 子菜单内：↑/↓ 移动，← 返回父项
            sub.addEventListener('keydown', function (e) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!subLinks.length) {
                        return;
                    }
                    var idx = subLinks.indexOf(document.activeElement);
                    var next = e.key === 'ArrowDown'
                        ? (idx + 1) % subLinks.length
                        : (idx <= 0 ? subLinks.length - 1 : idx - 1);
                    subLinks[next].focus();
                } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    e.stopPropagation();
                    setToolSubOpen(group, false);
                    trigger.focus();
                }
            });

            // 点击具体工具项后收起整个面板
            subLinks.forEach(function (link) {
                link.addEventListener('click', function () {
                    setToolMenuOpen(false);
                });
            });
        });

        // 点击展开 / 收起；悬停展开状态下点击保持展开，再次点击才收起
        toolToggle.addEventListener('click', function (e) {
            e.stopPropagation();
            cancelToolMenuClose();
            if (!isToolMenuOpen()) {
                toolMenuByHover = false;
                setToolMenuOpen(true);
            } else if (toolMenuByHover) {
                toolMenuByHover = false;
            } else {
                setToolMenuOpen(false);
            }
        });

        // 键盘：↑/↓ 直接进入菜单并聚焦首 / 末项
        toolToggle.addEventListener('keydown', function (e) {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
                return;
            }
            e.preventDefault();
            if (!toolItems.length) {
                return;
            }
            setToolMenuOpen(true);
            toolItems[e.key === 'ArrowDown' ? 0 : toolItems.length - 1].focus();
        });

        // 菜单内：↑/↓ 循环移动，Home/End 到首末项，Esc 收起并回到按钮
        toolPanel.addEventListener('keydown', function (e) {
            var idx = toolItems.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                toolItems[(idx + 1) % toolItems.length].focus();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (idx <= 0) {
                    toolToggle.focus();
                } else {
                    toolItems[idx - 1].focus();
                }
            } else if (e.key === 'Home') {
                e.preventDefault();
                toolItems[0].focus();
            } else if (e.key === 'End') {
                e.preventDefault();
                toolItems[toolItems.length - 1].focus();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setToolMenuOpen(false, true);
            } else if (e.key === 'Tab' && !e.shiftKey && idx === toolItems.length - 1) {
                setToolMenuOpen(false);
            }
        });

        // 点击菜单项（新标签打开）后收起菜单
        toolItems.forEach(function (item) {
            item.addEventListener('click', function () {
                setToolMenuOpen(false);
            });
        });

        // 点击外部区域收起
        document.addEventListener('click', function (e) {
            if (isToolMenuOpen() && toolMenu && !toolMenu.contains(e.target)) {
                setToolMenuOpen(false);
            }
        });

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && isToolMenuOpen()) {
                setToolMenuOpen(false, true);
            }
        });
    }

    if (media) {
        var onSystemChange = function () {
            if (getMode() === 'system') {
                apply('system');
            }
        };
        if (media.addEventListener) {
            media.addEventListener('change', onSystemChange);
        } else if (media.addListener) {
            media.addListener(onSystemChange);
        }
    }

    // “自动”模式：每分钟检查一次是否跨过 06:00 / 18:00 边界
    setInterval(function () {
        if (root.getAttribute('data-theme-mode') === 'auto') {
            var theme = resolveTheme('auto');
            if (root.getAttribute('data-theme') !== theme) {
                apply('auto');
            }
        }
    }, 60000);

    // 多个标签页之间保持主题与背景一致
    window.addEventListener('storage', function (e) {
        if (e.key === STORAGE_KEY) {
            apply(getMode());
        } else if (e.key === STORAGE_BG || e.key === STORAGE_BG_URL) {
            applyStoredBg();
        }
    });

    apply(getMode());
    applyStoredBg();
})();
