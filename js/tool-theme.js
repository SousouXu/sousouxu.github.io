/*
 * 工具页主题同步
 * - 被电子工具集工作台 iframe（?embed=1）嵌入时：实时跟随父页面 documentElement[data-theme]
 *   同标签页内切换主题不会触发 storage 事件，因此用 MutationObserver 监听父页面属性
 * - 独立访问时：读取站点 localStorage(sousou-theme)，与导航页主题（含自动 / 跟随系统）一致
 * 只负责在 <html> 上维护 data-theme="light|dark"，具体配色见 css/tool-theme.css
 */
(function () {
    'use strict';

    var STORAGE_KEY = 'sousou-theme';
    var root = document.documentElement;
    var parentWin = null;
    var parentObserver = null;

    try {
        if (window.parent && window.parent !== window && window.parent.document &&
            window.parent.document.documentElement) {
            parentWin = window.parent;
        }
    } catch (e) {
        parentWin = null;
    }

    function getMode() {
        try {
            var saved = localStorage.getItem(STORAGE_KEY);
            if (saved === 'light' || saved === 'dark' || saved === 'auto' || saved === 'system') {
                return saved;
            }
        } catch (e) {
            /* 隐私模式或 file:// 读取失败时按默认「自动」处理 */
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

    function apply(theme) {
        if (theme !== 'light' && theme !== 'dark') {
            theme = 'light';
        }
        if (root.getAttribute('data-theme') !== theme) {
            root.setAttribute('data-theme', theme);
        }
    }

    function readParentTheme() {
        if (!parentWin) {
            return null;
        }
        try {
            var theme = parentWin.document.documentElement.getAttribute('data-theme');
            return (theme === 'light' || theme === 'dark') ? theme : null;
        } catch (e) {
            parentWin = null;
            return null;
        }
    }

    function sync() {
        var parentTheme = readParentTheme();
        if (parentTheme) {
            apply(parentTheme);
        } else {
            apply(resolveTheme(getMode()));
        }
    }

    function watchParent() {
        if (!parentWin || parentObserver || !window.MutationObserver) {
            return;
        }
        try {
            parentObserver = new MutationObserver(sync);
            parentObserver.observe(parentWin.document.documentElement, {
                attributes: true,
                attributeFilter: ['data-theme']
            });
        } catch (e) {
            parentObserver = null;
        }
    }

    watchParent();
    sync();

    // 跨标签页 / 同页其他脚本修改 localStorage 时同步（独立访问时生效）
    window.addEventListener('storage', function (e) {
        if (e.key === STORAGE_KEY || e.key === null) {
            sync();
        }
    });

    // 跟随系统 / 自动模式：系统外观变化或跨过 06:00、18:00 边界时重新判定
    if (window.matchMedia) {
        var lightMedia = window.matchMedia('(prefers-color-scheme: light)');
        var onMediaChange = function () {
            sync();
        };
        if (lightMedia.addEventListener) {
            lightMedia.addEventListener('change', onMediaChange);
        } else if (lightMedia.addListener) {
            lightMedia.addListener(onMediaChange);
        }
    }

    setInterval(sync, 60000);

    // 供父页面或外部脚本主动触发同步
    window.sousouSyncToolTheme = sync;
})();
